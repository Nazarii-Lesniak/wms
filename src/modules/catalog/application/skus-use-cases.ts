import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { inspectAndValidateRasterThumbnail } from "@/shared/storage";
import {
  type BaseUom,
  CATALOG_ERROR_REASONS,
  canWriteCatalog,
  createCatalogConflictError,
  createCatalogNotFoundError,
  createSkuQuotaExceededError,
  normalizeCatalogBarcode,
  normalizeDisplayName,
  normalizeOptionalMetric,
  normalizeOptionalText,
  normalizeSkuCode,
  resolveActiveSkuCap,
  validateBaseUom,
  validateSkuExpiryPolicy,
} from "../domain";
import type { CatalogAppPorts, SkuDto } from "./ports";

export interface ThumbnailUploadPayload {
  readonly bytes: Uint8Array;
  readonly mimeType?: string;
}

export interface CreateSkuInput {
  readonly categoryId?: string | null;
  readonly skuCode: string;
  readonly name: string;
  readonly description?: string | null;
  readonly baseUom: string;
  readonly barcode?: string | null;
  readonly weightKg?: string | number | null;
  readonly lengthCm?: string | number | null;
  readonly widthCm?: string | number | null;
  readonly heightCm?: string | number | null;
  readonly trackBatches: boolean;
  readonly requiresExpiry: boolean;
  readonly thumbnailUpload?: ThumbnailUploadPayload | null;
}

export interface UpdateSkuInput {
  readonly categoryId?: string | null;
  readonly name: string;
  readonly description?: string | null;
  readonly baseUom: string;
  readonly barcode?: string | null;
  readonly weightKg?: string | number | null;
  readonly lengthCm?: string | number | null;
  readonly widthCm?: string | number | null;
  readonly heightCm?: string | number | null;
  readonly trackBatches: boolean;
  readonly requiresExpiry: boolean;
  readonly removeThumbnail?: boolean;
  readonly thumbnailUpload?: ThumbnailUploadPayload | null;
}

export function createSkuUseCases(ports: CatalogAppPorts) {
  async function requireOperator(
    userId: string,
    warehouseId: string,
  ): Promise<Result<void, AppError>> {
    const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
    if (!memberResult.ok) {
      return memberResult;
    }
    if (!canWriteCatalog(memberResult.value.activeRole)) {
      return err(
        createAppError("FORBIDDEN", "WMS Operator role is required for catalog modifications.", {
          reason: CATALOG_ERROR_REASONS.OPERATOR_REQUIRED,
        }),
      );
    }
    return ok(undefined);
  }

  async function uploadValidatedThumbnailOutsideTx(
    userId: string,
    warehouseId: string,
    payload: ThumbnailUploadPayload,
  ): Promise<Result<string, AppError>> {
    const inspected = inspectAndValidateRasterThumbnail(payload.bytes, payload.mimeType);
    if (!inspected.ok) {
      return inspected;
    }

    const rateDecision = await ports.uploadRateLimit.consumeUploadAttempt(userId);
    if (!rateDecision.allowed) {
      return err(
        createAppError(
          "RATE_LIMITED",
          `Thumbnail upload rate limit reached (15/min). Wait ${rateDecision.retryAfterSeconds} seconds.`,
          {
            reason: CATALOG_ERROR_REASONS.UPLOAD_RATE_LIMITED,
            retryAfterSeconds: rateDecision.retryAfterSeconds,
          },
        ),
      );
    }

    const uploaded = await ports.storage.uploadObject({
      warehouseId,
      objectId: ports.generateId(),
      bytes: payload.bytes,
      mimeType: inspected.value.mimeType,
    });
    if (!uploaded.ok) {
      return uploaded;
    }
    return ok(uploaded.value.key);
  }

  return {
    async createSku(
      userId: string,
      warehouseId: string,
      input: CreateSkuInput,
    ): Promise<Result<SkuDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      const codeResult = normalizeSkuCode(input.skuCode);
      if (!codeResult.ok) {
        return codeResult;
      }
      const nameResult = normalizeDisplayName(input.name, {
        field: "name",
        maxLength: 120,
        label: "SKU name",
      });
      if (!nameResult.ok) {
        return nameResult;
      }
      const descriptionResult = normalizeOptionalText(input.description, {
        field: "description",
        maxLength: 1000,
        label: "Description",
      });
      if (!descriptionResult.ok) {
        return descriptionResult;
      }
      const uomResult = validateBaseUom(input.baseUom);
      if (!uomResult.ok) {
        return uomResult;
      }
      const barcodeResult = normalizeCatalogBarcode(input.barcode);
      if (!barcodeResult.ok) {
        return barcodeResult;
      }
      const expiryPolicyResult = validateSkuExpiryPolicy(input.trackBatches, input.requiresExpiry);
      if (!expiryPolicyResult.ok) {
        return expiryPolicyResult;
      }

      const weightResult = normalizeOptionalMetric(input.weightKg, "weight_kg", "Weight", 8);
      if (!weightResult.ok) {
        return weightResult;
      }
      const lengthResult = normalizeOptionalMetric(input.lengthCm, "length_cm", "Length", 6);
      if (!lengthResult.ok) {
        return lengthResult;
      }
      const widthResult = normalizeOptionalMetric(input.widthCm, "width_cm", "Width", 6);
      if (!widthResult.ok) {
        return widthResult;
      }
      const heightResult = normalizeOptionalMetric(input.heightCm, "height_cm", "Height", 6);
      if (!heightResult.ok) {
        return heightResult;
      }

      let uploadedThumbnailKey: string | null = null;
      if (input.thumbnailUpload) {
        const uploadResult = await uploadValidatedThumbnailOutsideTx(
          userId,
          warehouseId,
          input.thumbnailUpload,
        );
        if (!uploadResult.ok) {
          return uploadResult;
        }
        uploadedThumbnailKey = uploadResult.value;
      }

      let dbResult: Result<SkuDto, AppError>;
      try {
        dbResult = await ports.runInTransaction(async (transaction) => {
          const warehouseLock = await ports.lockWarehouseForUpdate(transaction, warehouseId);
          if (!warehouseLock) {
            return err(createCatalogNotFoundError("Warehouse"));
          }

          const activeCount = await ports.skus.countActiveSkusInTx(transaction, warehouseId);
          if (activeCount >= resolveActiveSkuCap(warehouseLock.isSandbox)) {
            return err(
              createSkuQuotaExceededError({
                isSandbox: warehouseLock.isSandbox,
                activeSkuCount: activeCount,
              }),
            );
          }

          const categoryId =
            input.categoryId && input.categoryId.trim().length > 0 ? input.categoryId : null;
          if (categoryId) {
            const category = await ports.categories.findByIdInTx(
              transaction,
              warehouseId,
              categoryId,
            );
            if (!category) {
              return err(createCatalogNotFoundError("SKU Category"));
            }
            if (!category.isActive) {
              return err(
                createCatalogConflictError(
                  CATALOG_ERROR_REASONS.CATEGORY_INACTIVE,
                  "Inactive SKU Categories cannot accept new SKU assignments.",
                ),
              );
            }
          }

          if (await ports.skus.existsBySkuCodeInTx(transaction, warehouseId, codeResult.value)) {
            return err(
              createCatalogConflictError(
                CATALOG_ERROR_REASONS.SKU_CODE_DUPLICATE,
                "A SKU with this code already exists in the warehouse.",
              ),
            );
          }

          if (barcodeResult.value) {
            if (
              await ports.hasBinCanonicalAddressInTx(transaction, warehouseId, barcodeResult.value)
            ) {
              return err(
                createCatalogConflictError(
                  CATALOG_ERROR_REASONS.BARCODE_BIN_COLLISION,
                  "Barcode matches an existing Bin canonical address in this warehouse.",
                ),
              );
            }
            if (
              await ports.skus.existsCatalogBarcodeInTx(
                transaction,
                warehouseId,
                barcodeResult.value,
              )
            ) {
              return err(
                createCatalogConflictError(
                  CATALOG_ERROR_REASONS.BARCODE_DUPLICATE,
                  "This barcode is already used by another SKU or packaging tier.",
                ),
              );
            }
          }

          const created = await ports.skus.insertSku(transaction, {
            id: ports.generateId(),
            warehouseId,
            categoryId,
            skuCode: codeResult.value,
            name: nameResult.value,
            description: descriptionResult.value,
            baseUom: uomResult.value,
            barcode: barcodeResult.value,
            weightKg: weightResult.value,
            lengthCm: lengthResult.value,
            widthCm: widthResult.value,
            heightCm: heightResult.value,
            trackBatches: input.trackBatches,
            requiresExpiry: input.requiresExpiry,
            thumbnailKey: uploadedThumbnailKey,
          });
          return ok(created);
        });
      } catch (error) {
        if (uploadedThumbnailKey) {
          await ports.storage.deleteObject(uploadedThumbnailKey);
        }
        throw error;
      }

      if (!dbResult.ok && uploadedThumbnailKey) {
        await ports.storage.deleteObject(uploadedThumbnailKey);
      }

      return dbResult;
    },

    async updateSku(
      userId: string,
      warehouseId: string,
      skuId: string,
      input: UpdateSkuInput,
    ): Promise<Result<SkuDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      const nameResult = normalizeDisplayName(input.name, {
        field: "name",
        maxLength: 120,
        label: "SKU name",
      });
      if (!nameResult.ok) {
        return nameResult;
      }
      const descriptionResult = normalizeOptionalText(input.description, {
        field: "description",
        maxLength: 1000,
        label: "Description",
      });
      if (!descriptionResult.ok) {
        return descriptionResult;
      }
      const uomResult = validateBaseUom(input.baseUom);
      if (!uomResult.ok) {
        return uomResult;
      }
      const barcodeResult = normalizeCatalogBarcode(input.barcode);
      if (!barcodeResult.ok) {
        return barcodeResult;
      }
      const expiryPolicyResult = validateSkuExpiryPolicy(input.trackBatches, input.requiresExpiry);
      if (!expiryPolicyResult.ok) {
        return expiryPolicyResult;
      }
      const weightResult = normalizeOptionalMetric(input.weightKg, "weight_kg", "Weight", 8);
      if (!weightResult.ok) {
        return weightResult;
      }
      const lengthResult = normalizeOptionalMetric(input.lengthCm, "length_cm", "Length", 6);
      if (!lengthResult.ok) {
        return lengthResult;
      }
      const widthResult = normalizeOptionalMetric(input.widthCm, "width_cm", "Width", 6);
      if (!widthResult.ok) {
        return widthResult;
      }
      const heightResult = normalizeOptionalMetric(input.heightCm, "height_cm", "Height", 6);
      if (!heightResult.ok) {
        return heightResult;
      }

      let uploadedThumbnailKey: string | null = null;
      if (input.thumbnailUpload) {
        const uploadResult = await uploadValidatedThumbnailOutsideTx(
          userId,
          warehouseId,
          input.thumbnailUpload,
        );
        if (!uploadResult.ok) {
          return uploadResult;
        }
        uploadedThumbnailKey = uploadResult.value;
      }

      let supersededThumbnailKey: string | null = null;
      let dbResult: Result<SkuDto, AppError>;
      try {
        dbResult = await ports.runInTransaction(async (transaction) => {
          await ports.lockWarehouseForUpdate(transaction, warehouseId);
          const existing = await ports.skus.findByIdInTxForUpdate(transaction, warehouseId, skuId);
          if (!existing) {
            return err(createCatalogNotFoundError("SKU"));
          }

          const nextCategoryId =
            input.categoryId && input.categoryId.trim().length > 0 ? input.categoryId : null;
          if (nextCategoryId && nextCategoryId !== existing.categoryId) {
            const category = await ports.categories.findByIdInTx(
              transaction,
              warehouseId,
              nextCategoryId,
            );
            if (!category) {
              return err(createCatalogNotFoundError("SKU Category"));
            }
            if (!category.isActive) {
              return err(
                createCatalogConflictError(
                  CATALOG_ERROR_REASONS.CATEGORY_INACTIVE,
                  "Inactive SKU Categories cannot accept new SKU assignments.",
                ),
              );
            }
          }

          const [childCounts, usage] = await Promise.all([
            ports.skus.getChildCountsInTx(transaction, warehouseId, skuId),
            ports.usageProvider.inspectSkuUsage(transaction, warehouseId, skuId),
          ]);

          if (
            uomResult.value !== existing.baseUom &&
            (childCounts.packagingCount > 0 ||
              childCounts.batchCount > 0 ||
              usage.hasStockOrLedgerReferences ||
              usage.hasDocumentReferences)
          ) {
            return err(
              createCatalogConflictError(
                CATALOG_ERROR_REASONS.SKU_BASE_UOM_IMMUTABLE,
                "Base UoM cannot change after packaging, batches, stock, or documents exist. Create a replacement SKU instead.",
              ),
            );
          }

          if (
            (input.trackBatches !== existing.trackBatches ||
              input.requiresExpiry !== existing.requiresExpiry) &&
            (childCounts.batchCount > 0 ||
              usage.hasStockOrLedgerReferences ||
              usage.hasDocumentReferences)
          ) {
            return err(
              createCatalogConflictError(
                CATALOG_ERROR_REASONS.SKU_TRACKING_FLAGS_IMMUTABLE,
                "Batch and expiry tracking flags cannot change after batches, stock, or documents exist.",
              ),
            );
          }

          if (
            barcodeResult.value !== existing.barcode &&
            (usage.hasStockOrLedgerReferences || usage.hasDocumentReferences)
          ) {
            return err(
              createCatalogConflictError(
                CATALOG_ERROR_REASONS.SKU_BARCODE_IMMUTABLE,
                "Barcode cannot be changed once stock or operational documents reference this SKU.",
              ),
            );
          }

          if (barcodeResult.value && barcodeResult.value !== existing.barcode) {
            if (
              await ports.hasBinCanonicalAddressInTx(transaction, warehouseId, barcodeResult.value)
            ) {
              return err(
                createCatalogConflictError(
                  CATALOG_ERROR_REASONS.BARCODE_BIN_COLLISION,
                  "Barcode matches an existing Bin canonical address in this warehouse.",
                ),
              );
            }
            if (
              await ports.skus.existsCatalogBarcodeInTx(
                transaction,
                warehouseId,
                barcodeResult.value,
                { skuId },
              )
            ) {
              return err(
                createCatalogConflictError(
                  CATALOG_ERROR_REASONS.BARCODE_DUPLICATE,
                  "This barcode is already used by another SKU or packaging tier.",
                ),
              );
            }
          }

          const metricsCheck = await ports.usageProvider.validateSkuMetricsUpdateInTx?.(
            transaction,
            warehouseId,
            skuId,
            {
              weightKg: weightResult.value === null ? null : Number(weightResult.value),
              lengthCm: lengthResult.value === null ? null : Number(lengthResult.value),
              widthCm: widthResult.value === null ? null : Number(widthResult.value),
              heightCm: heightResult.value === null ? null : Number(heightResult.value),
            },
          );
          if (metricsCheck && !metricsCheck.valid) {
            return err(
              createCatalogConflictError(
                CATALOG_ERROR_REASONS.SKU_HAS_STOCK_OR_DOCUMENTS,
                metricsCheck.reason ??
                  "Updated SKU metrics exceed remaining capacity on an occupied physical Bin.",
                metricsCheck.conflictingBinAddress
                  ? { conflictingBinAddress: metricsCheck.conflictingBinAddress }
                  : undefined,
              ),
            );
          }

          let nextThumbnailKey = existing.thumbnailKey;
          if (uploadedThumbnailKey) {
            nextThumbnailKey = uploadedThumbnailKey;
            if (existing.thumbnailKey) {
              supersededThumbnailKey = existing.thumbnailKey;
            }
          } else if (input.removeThumbnail && existing.thumbnailKey) {
            nextThumbnailKey = null;
            supersededThumbnailKey = existing.thumbnailKey;
          }

          const updated = await ports.skus.updateSku(transaction, warehouseId, skuId, {
            categoryId: nextCategoryId,
            name: nameResult.value,
            description: descriptionResult.value,
            baseUom: uomResult.value as BaseUom,
            barcode: barcodeResult.value,
            weightKg: weightResult.value,
            lengthCm: lengthResult.value,
            widthCm: widthResult.value,
            heightCm: heightResult.value,
            trackBatches: input.trackBatches,
            requiresExpiry: input.requiresExpiry,
            thumbnailKey: nextThumbnailKey,
          });

          return updated ? ok(updated) : err(createCatalogNotFoundError("SKU"));
        });
      } catch (error) {
        if (uploadedThumbnailKey) {
          await ports.storage.deleteObject(uploadedThumbnailKey);
        }
        throw error;
      }

      if (!dbResult.ok && uploadedThumbnailKey) {
        await ports.storage.deleteObject(uploadedThumbnailKey);
      } else if (dbResult.ok && supersededThumbnailKey) {
        await ports.storage.deleteObject(supersededThumbnailKey);
      }

      return dbResult;
    },

    async deactivateSku(
      userId: string,
      warehouseId: string,
      skuId: string,
    ): Promise<Result<SkuDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.skus.findByIdInTxForUpdate(transaction, warehouseId, skuId);
        if (!existing) {
          return err(createCatalogNotFoundError("SKU"));
        }

        const usage = await ports.usageProvider.inspectSkuUsage(transaction, warehouseId, skuId);
        if (usage.hasActiveStock || usage.hasOpenDocuments || usage.hasPutawayRuleReferences) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.SKU_HAS_STOCK_OR_DOCUMENTS,
              "SKUs with active stock, open documents, or putaway rule references cannot be deactivated.",
            ),
          );
        }

        const updated = await ports.skus.updateSkuActiveState(
          transaction,
          warehouseId,
          skuId,
          false,
        );
        return updated ? ok(updated) : err(createCatalogNotFoundError("SKU"));
      });
    },

    async reactivateSku(
      userId: string,
      warehouseId: string,
      skuId: string,
    ): Promise<Result<SkuDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        const warehouseLock = await ports.lockWarehouseForUpdate(transaction, warehouseId);
        if (!warehouseLock) {
          return err(createCatalogNotFoundError("Warehouse"));
        }

        const existing = await ports.skus.findByIdInTxForUpdate(transaction, warehouseId, skuId);
        if (!existing) {
          return err(createCatalogNotFoundError("SKU"));
        }

        if (!existing.isActive) {
          const activeCount = await ports.skus.countActiveSkusInTx(transaction, warehouseId);
          if (activeCount >= resolveActiveSkuCap(warehouseLock.isSandbox)) {
            return err(
              createSkuQuotaExceededError({
                isSandbox: warehouseLock.isSandbox,
                activeSkuCount: activeCount,
              }),
            );
          }

          if (existing.categoryId) {
            const category = await ports.categories.findByIdInTx(
              transaction,
              warehouseId,
              existing.categoryId,
            );
            if (category && !category.isActive) {
              return err(
                createCatalogConflictError(
                  CATALOG_ERROR_REASONS.CATEGORY_INACTIVE,
                  "Cannot reactivate a SKU assigned to an inactive category.",
                ),
              );
            }
          }
        }

        const updated = await ports.skus.updateSkuActiveState(
          transaction,
          warehouseId,
          skuId,
          true,
        );
        return updated ? ok(updated) : err(createCatalogNotFoundError("SKU"));
      });
    },

    async deleteSku(
      userId: string,
      warehouseId: string,
      skuId: string,
    ): Promise<Result<{ readonly deleted: true }, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      let removedThumbnailKey: string | null = null;
      const dbResult = await ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.skus.findByIdInTxForUpdate(transaction, warehouseId, skuId);
        if (!existing) {
          return err(createCatalogNotFoundError("SKU"));
        }

        const [childCounts, usage] = await Promise.all([
          ports.skus.getChildCountsInTx(transaction, warehouseId, skuId),
          ports.usageProvider.inspectSkuUsage(transaction, warehouseId, skuId),
        ]);

        if (
          childCounts.packagingCount > 0 ||
          childCounts.batchCount > 0 ||
          usage.hasStockOrLedgerReferences ||
          usage.hasDocumentReferences
        ) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.SKU_REFERENCED,
              "Remove unused packaging tiers and batches first, or softly deactivate this SKU.",
            ),
          );
        }

        removedThumbnailKey = existing.thumbnailKey;
        await ports.skus.deleteSku(transaction, warehouseId, skuId);
        return ok({ deleted: true as const });
      });

      if (dbResult.ok && removedThumbnailKey) {
        await ports.storage.deleteObject(removedThumbnailKey);
      }

      return dbResult;
    },
  };
}
