import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  CATALOG_ERROR_REASONS,
  canWriteCatalog,
  createCatalogConflictError,
  createCatalogNotFoundError,
  normalizeDisplayName,
} from "../domain";
import type { CatalogAppPorts, SkuCategoryDto } from "./ports";

export function createCategoryUseCases(ports: CatalogAppPorts) {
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
    async createSkuCategory(
      userId: string,
      warehouseId: string,
      input: { readonly name: string },
    ): Promise<Result<SkuCategoryDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      const nameResult = normalizeDisplayName(input.name, {
        field: "name",
        maxLength: 80,
        label: "Category name",
      });
      if (!nameResult.ok) {
        return nameResult;
      }

      return ports.runInTransaction(async (transaction) => {
        const duplicate = await ports.categories.existsByNameCaseInsensitiveInTx(
          transaction,
          warehouseId,
          nameResult.value,
        );
        if (duplicate) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.CATEGORY_NAME_DUPLICATE,
              "A SKU Category with this name already exists in the warehouse.",
            ),
          );
        }

        const created = await ports.categories.insertCategory(transaction, {
          id: ports.generateId(),
          warehouseId,
          name: nameResult.value,
        });
        return ok(created);
      });
    },

    async updateSkuCategory(
      userId: string,
      warehouseId: string,
      categoryId: string,
      input: { readonly name: string },
    ): Promise<Result<SkuCategoryDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      const nameResult = normalizeDisplayName(input.name, {
        field: "name",
        maxLength: 80,
        label: "Category name",
      });
      if (!nameResult.ok) {
        return nameResult;
      }

      return ports.runInTransaction(async (transaction) => {
        const existing = await ports.categories.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          categoryId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("SKU Category"));
        }

        const duplicate = await ports.categories.existsByNameCaseInsensitiveInTx(
          transaction,
          warehouseId,
          nameResult.value,
          categoryId,
        );
        if (duplicate) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.CATEGORY_NAME_DUPLICATE,
              "A SKU Category with this name already exists in the warehouse.",
            ),
          );
        }

        const updated = await ports.categories.updateCategoryName(
          transaction,
          warehouseId,
          categoryId,
          nameResult.value,
        );
        return updated ? ok(updated) : err(createCatalogNotFoundError("SKU Category"));
      });
    },

    async deactivateSkuCategory(
      userId: string,
      warehouseId: string,
      categoryId: string,
    ): Promise<Result<SkuCategoryDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        const existing = await ports.categories.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          categoryId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("SKU Category"));
        }

        const catUsage = await ports.usageProvider.inspectCategoryUsageInTx?.(
          transaction,
          warehouseId,
          categoryId,
        );
        if (catUsage?.hasPutawayRuleReferences) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.CATEGORY_REFERENCED_BY_SKUS,
              "Cannot deactivate a SKU Category referenced by an active or historical Putaway Rule.",
            ),
          );
        }

        const updated = await ports.categories.updateCategoryActiveState(
          transaction,
          warehouseId,
          categoryId,
          false,
        );
        return updated ? ok(updated) : err(createCatalogNotFoundError("SKU Category"));
      });
    },

    async reactivateSkuCategory(
      userId: string,
      warehouseId: string,
      categoryId: string,
    ): Promise<Result<SkuCategoryDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        const existing = await ports.categories.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          categoryId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("SKU Category"));
        }

        const catUsage = await ports.usageProvider.inspectCategoryUsageInTx?.(
          transaction,
          warehouseId,
          categoryId,
        );
        if (catUsage?.hasPutawayRuleReferences) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.CATEGORY_REFERENCED_BY_SKUS,
              "Cannot deactivate a SKU Category referenced by an active or historical Putaway Rule.",
            ),
          );
        }

        const updated = await ports.categories.updateCategoryActiveState(
          transaction,
          warehouseId,
          categoryId,
          true,
        );
        return updated ? ok(updated) : err(createCatalogNotFoundError("SKU Category"));
      });
    },

    async deleteSkuCategory(
      userId: string,
      warehouseId: string,
      categoryId: string,
    ): Promise<Result<{ readonly deleted: true }, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        const existing = await ports.categories.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          categoryId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("SKU Category"));
        }

        const skuCount = await ports.categories.countSkusInCategoryInTx(
          transaction,
          warehouseId,
          categoryId,
        );
        if (skuCount > 0) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.CATEGORY_REFERENCED_BY_SKUS,
              "Reassign existing SKUs before deleting this category.",
              { skuCount },
            ),
          );
        }

        const catUsage = await ports.usageProvider.inspectCategoryUsageInTx?.(
          transaction,
          warehouseId,
          categoryId,
        );
        if (catUsage?.hasPutawayRuleReferences) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.CATEGORY_REFERENCED_BY_SKUS,
              "Cannot delete a SKU Category referenced by a Putaway Rule.",
            ),
          );
        }

        await ports.categories.deleteCategory(transaction, warehouseId, categoryId);
        return ok({ deleted: true });
      });
    },
  };
}
