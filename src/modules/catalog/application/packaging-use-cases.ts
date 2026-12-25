import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  CATALOG_ERROR_REASONS,
  canWriteCatalog,
  createCatalogConflictError,
  createCatalogNotFoundError,
  normalizeCatalogBarcode,
  normalizeDisplayName,
  normalizeOptionalMetric,
  validatePackagingMultiplier,
} from "../domain";
import type { CatalogAppPorts, SkuPackagingDto } from "./ports";

export interface SaveSkuPackagingInput {
  readonly tierName: string;
  readonly baseUomMultiplier: number;
  readonly barcode?: string | null;
  readonly weightKg?: string | number | null;
  readonly lengthCm?: string | number | null;
  readonly widthCm?: string | number | null;
  readonly heightCm?: string | number | null;
}

export function createPackagingUseCases(ports: CatalogAppPorts) {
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

  return {
    async createSkuPackaging(
      userId: string,
      warehouseId: string,
      skuId: string,
      input: SaveSkuPackagingInput,
    ): Promise<Result<SkuPackagingDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      const tierNameResult = normalizeDisplayName(input.tierName, {
        field: "tier_name",
        maxLength: 80,
        label: "Packaging tier name",
      });
      if (!tierNameResult.ok) {
        return tierNameResult;
      }
      const multiplierResult = validatePackagingMultiplier(input.baseUomMultiplier);
      if (!multiplierResult.ok) {
        return multiplierResult;
      }
      const barcodeResult = normalizeCatalogBarcode(input.barcode);
      if (!barcodeResult.ok) {
        return barcodeResult;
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

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const parentSku = await ports.skus.findByIdInTx(transaction, warehouseId, skuId);
        if (!parentSku) {
          return err(createCatalogNotFoundError("SKU"));
        }
        if (!parentSku.isActive) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.PARENT_SKU_INACTIVE,
              "Parent SKU must be active to add a new packaging tier.",
            ),
          );
        }

        const duplicateName = await ports.packaging.existsTierNameCaseInsensitiveInTx(
          transaction,
          warehouseId,
          skuId,
          tierNameResult.value,
        );
        if (duplicateName) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.PACKAGING_TIER_NAME_DUPLICATE,
              "Packaging tier name already exists on this SKU.",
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
            await ports.skus.existsCatalogBarcodeInTx(transaction, warehouseId, barcodeResult.value)
          ) {
            return err(
              createCatalogConflictError(
                CATALOG_ERROR_REASONS.BARCODE_DUPLICATE,
                "This barcode is already used by another SKU or packaging tier.",
              ),
            );
          }
        }

        const created = await ports.packaging.insertPackaging(transaction, {
          id: ports.generateId(),
          warehouseId,
          skuId,
          tierName: tierNameResult.value,
          baseUomMultiplier: multiplierResult.value,
          barcode: barcodeResult.value,
          weightKg: weightResult.value,
          lengthCm: lengthResult.value,
          widthCm: widthResult.value,
          heightCm: heightResult.value,
        });
        return ok(created);
      });
    },

    async updateSkuPackaging(
      userId: string,
      warehouseId: string,
      packagingId: string,
      input: SaveSkuPackagingInput,
    ): Promise<Result<SkuPackagingDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      const tierNameResult = normalizeDisplayName(input.tierName, {
        field: "tier_name",
        maxLength: 80,
        label: "Packaging tier name",
      });
      if (!tierNameResult.ok) {
        return tierNameResult;
      }
      const multiplierResult = validatePackagingMultiplier(input.baseUomMultiplier);
      if (!multiplierResult.ok) {
        return multiplierResult;
      }
      const barcodeResult = normalizeCatalogBarcode(input.barcode);
      if (!barcodeResult.ok) {
        return barcodeResult;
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

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.packaging.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          packagingId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("SKU Packaging"));
        }

        const usage = await ports.usageProvider.inspectPackagingUsage(
          transaction,
          warehouseId,
          packagingId,
        );
        const isReferenced = usage.hasStockOrLedgerReferences || usage.hasDocumentReferences;

        if (isReferenced && multiplierResult.value !== existing.baseUomMultiplier) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.PACKAGING_MULTIPLIER_IMMUTABLE,
              "Multiplier is immutable after use. Deactivate this tier and add a new packaging tier instead.",
            ),
          );
        }

        if (isReferenced && barcodeResult.value !== existing.barcode) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.PACKAGING_BARCODE_IMMUTABLE,
              "Packaging barcode cannot change once referenced by stock or documents.",
            ),
          );
        }

        const duplicateName = await ports.packaging.existsTierNameCaseInsensitiveInTx(
          transaction,
          warehouseId,
          existing.skuId,
          tierNameResult.value,
          packagingId,
        );
        if (duplicateName) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.PACKAGING_TIER_NAME_DUPLICATE,
              "Packaging tier name already exists on this SKU.",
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
              { skuPackagingId: packagingId },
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

        const updated = await ports.packaging.updatePackaging(
          transaction,
          warehouseId,
          packagingId,
          {
            tierName: tierNameResult.value,
            baseUomMultiplier: multiplierResult.value,
            barcode: barcodeResult.value,
            weightKg: weightResult.value,
            lengthCm: lengthResult.value,
            widthCm: widthResult.value,
            heightCm: heightResult.value,
          },
        );
        return updated ? ok(updated) : err(createCatalogNotFoundError("SKU Packaging"));
      });
    },

    async deactivateSkuPackaging(
      userId: string,
      warehouseId: string,
      packagingId: string,
    ): Promise<Result<SkuPackagingDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.packaging.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          packagingId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("SKU Packaging"));
        }

        const updated = await ports.packaging.updatePackagingActiveState(
          transaction,
          warehouseId,
          packagingId,
          false,
        );
        return updated ? ok(updated) : err(createCatalogNotFoundError("SKU Packaging"));
      });
    },

    async reactivateSkuPackaging(
      userId: string,
      warehouseId: string,
      packagingId: string,
    ): Promise<Result<SkuPackagingDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.packaging.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          packagingId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("SKU Packaging"));
        }

        const updated = await ports.packaging.updatePackagingActiveState(
          transaction,
          warehouseId,
          packagingId,
          true,
        );
        return updated ? ok(updated) : err(createCatalogNotFoundError("SKU Packaging"));
      });
    },

    async deleteSkuPackaging(
      userId: string,
      warehouseId: string,
      packagingId: string,
    ): Promise<Result<{ readonly deleted: true }, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.packaging.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          packagingId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("SKU Packaging"));
        }

        const usage = await ports.usageProvider.inspectPackagingUsage(
          transaction,
          warehouseId,
          packagingId,
        );
        if (usage.hasStockOrLedgerReferences || usage.hasDocumentReferences) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.PACKAGING_REFERENCED,
              "Referenced packaging tiers cannot be deleted. Softly deactivate instead.",
            ),
          );
        }

        await ports.packaging.deletePackaging(transaction, warehouseId, packagingId);
        return ok({ deleted: true });
      });
    },
  };
}
