import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  CATALOG_ERROR_REASONS,
  canWriteCatalog,
  createCatalogConflictError,
  createCatalogNotFoundError,
  normalizeBatchNumber,
  normalizeOptionalIsoDate,
  validateBatchDateOrder,
} from "../domain";
import type { BatchDto, CatalogAppPorts } from "./ports";

export interface CreateBatchInput {
  readonly batchNumber: string;
  readonly manufacturedDate?: string | null;
  readonly expiryDate?: string | null;
}

export interface UpdateBatchDatesInput {
  readonly manufacturedDate?: string | null;
  readonly expiryDate?: string | null;
}

export function createBatchUseCases(ports: CatalogAppPorts) {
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
    async createBatch(
      userId: string,
      warehouseId: string,
      skuId: string,
      input: CreateBatchInput,
    ): Promise<Result<BatchDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      const batchNumberResult = normalizeBatchNumber(input.batchNumber);
      if (!batchNumberResult.ok) {
        return batchNumberResult;
      }
      const mfgResult = normalizeOptionalIsoDate(
        input.manufacturedDate,
        "manufactured_date",
        "Manufacturing date",
      );
      if (!mfgResult.ok) {
        return mfgResult;
      }
      const expiryResult = normalizeOptionalIsoDate(input.expiryDate, "expiry_date", "Expiry date");
      if (!expiryResult.ok) {
        return expiryResult;
      }
      const orderResult = validateBatchDateOrder(mfgResult.value, expiryResult.value);
      if (!orderResult.ok) {
        return orderResult;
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
              "Parent SKU must be active to register a new Batch.",
            ),
          );
        }
        if (!parentSku.trackBatches) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.SKU_BATCH_TRACKING_DISABLED,
              "Enable batch tracking on the SKU before registering a Batch.",
            ),
          );
        }
        if (parentSku.requiresExpiry && !expiryResult.value) {
          return err(
            createAppError(
              "VALIDATION_ERROR",
              "Expiry date is required when the SKU requires expiry tracking.",
              {
                reason: CATALOG_ERROR_REASONS.BATCH_EXPIRY_REQUIRED,
                field: "expiry_date",
                fieldErrors: {
                  expiry_date: "Expiry date is required when the SKU requires expiry tracking.",
                },
              },
            ),
          );
        }

        const duplicateLot = await ports.batches.existsByBatchNumberInTx(
          transaction,
          warehouseId,
          skuId,
          batchNumberResult.value,
        );
        if (duplicateLot) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.BATCH_NUMBER_DUPLICATE,
              "This batch number already exists for this SKU in the warehouse.",
            ),
          );
        }

        const created = await ports.batches.insertBatch(transaction, {
          id: ports.generateId(),
          warehouseId,
          skuId,
          batchNumber: batchNumberResult.value,
          manufacturedDate: mfgResult.value,
          expiryDate: expiryResult.value,
        });
        return ok(created);
      });
    },

    async updateBatchDates(
      userId: string,
      warehouseId: string,
      batchId: string,
      input: UpdateBatchDatesInput,
    ): Promise<Result<BatchDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      const mfgResult = normalizeOptionalIsoDate(
        input.manufacturedDate,
        "manufactured_date",
        "Manufacturing date",
      );
      if (!mfgResult.ok) {
        return mfgResult;
      }
      const expiryResult = normalizeOptionalIsoDate(input.expiryDate, "expiry_date", "Expiry date");
      if (!expiryResult.ok) {
        return expiryResult;
      }
      const orderResult = validateBatchDateOrder(mfgResult.value, expiryResult.value);
      if (!orderResult.ok) {
        return orderResult;
      }

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.batches.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          batchId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("Batch"));
        }

        const parentSku = await ports.skus.findByIdInTx(transaction, warehouseId, existing.skuId);
        if (parentSku?.requiresExpiry && !expiryResult.value) {
          return err(
            createAppError(
              "VALIDATION_ERROR",
              "Expiry date is required when the SKU requires expiry tracking.",
              {
                reason: CATALOG_ERROR_REASONS.BATCH_EXPIRY_REQUIRED,
                field: "expiry_date",
                fieldErrors: {
                  expiry_date: "Expiry date is required when the SKU requires expiry tracking.",
                },
              },
            ),
          );
        }

        const [hasHoldHistory, usage] = await Promise.all([
          ports.batchHoldEvents.hasHoldHistory(transaction, warehouseId, batchId),
          ports.usageProvider.inspectBatchUsage(transaction, warehouseId, batchId),
        ]);

        if (hasHoldHistory || usage.hasStockOrLedgerReferences || usage.hasDocumentReferences) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.BATCH_POST_USE_IMMUTABLE,
              "Batches with stock, documents, or hold history cannot be edited.",
            ),
          );
        }

        const updated = await ports.batches.updateBatchDates(transaction, warehouseId, batchId, {
          manufacturedDate: mfgResult.value,
          expiryDate: expiryResult.value,
        });
        return updated ? ok(updated) : err(createCatalogNotFoundError("Batch"));
      });
    },

    async deleteBatch(
      userId: string,
      warehouseId: string,
      batchId: string,
    ): Promise<Result<{ readonly deleted: true }, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.batches.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          batchId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("Batch"));
        }

        const [hasHoldHistory, usage] = await Promise.all([
          ports.batchHoldEvents.hasHoldHistory(transaction, warehouseId, batchId),
          ports.usageProvider.inspectBatchUsage(transaction, warehouseId, batchId),
        ]);

        if (hasHoldHistory || usage.hasStockOrLedgerReferences || usage.hasDocumentReferences) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.BATCH_POST_USE_IMMUTABLE,
              "Batches with stock, documents, or hold history cannot be deleted.",
            ),
          );
        }

        await ports.batches.deleteBatch(transaction, warehouseId, batchId);
        return ok({ deleted: true });
      });
    },
  };
}
