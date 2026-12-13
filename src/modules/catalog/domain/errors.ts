import { type AppError, createAppError, err, type Result } from "@/shared/errors";

export const CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT = 200;
export const SANDBOX_WAREHOUSE_ACTIVE_SKU_LIMIT = 500;
export const THUMBNAIL_UPLOAD_RATE_LIMIT_MAX_ATTEMPTS = 15;
export const THUMBNAIL_UPLOAD_RATE_LIMIT_WINDOW_SECONDS = 60;
export const THUMBNAIL_MAX_SIZE_BYTES = 2 * 1024 * 1024;

export const CATALOG_ERROR_REASONS = {
  VALIDATION_FAILED: "catalog.validation_failed",
  OPERATOR_REQUIRED: "catalog.operator_required",
  SUPERVISOR_REQUIRED: "catalog.supervisor_required",
  RESOURCE_NOT_FOUND: "catalog.resource_not_found",
  CATEGORY_NAME_DUPLICATE: "catalog.category_name_duplicate",
  CATEGORY_REFERENCED_BY_SKUS: "catalog.category_referenced_by_skus",
  CATEGORY_INACTIVE: "catalog.category_inactive",
  SKU_CODE_DUPLICATE: "catalog.sku_code_duplicate",
  BARCODE_DUPLICATE: "catalog.barcode_duplicate",
  BARCODE_BIN_COLLISION: "catalog.barcode_bin_collision",
  SKU_REFERENCED: "catalog.sku_referenced",
  SKU_HAS_STOCK_OR_DOCUMENTS: "catalog.sku_has_stock_or_documents",
  SKU_BASE_UOM_IMMUTABLE: "catalog.sku_base_uom_immutable",
  SKU_TRACKING_FLAGS_IMMUTABLE: "catalog.sku_tracking_flags_immutable",
  SKU_BARCODE_IMMUTABLE: "catalog.sku_barcode_immutable",
  CUSTOM_SKU_QUOTA_EXCEEDED: "catalog.custom_sku_quota_exceeded",
  SANDBOX_SKU_QUOTA_EXCEEDED: "catalog.sandbox_sku_quota_exceeded",
  THUMBNAIL_INVALID_TYPE: "catalog.thumbnail_invalid_type",
  THUMBNAIL_TOO_LARGE: "catalog.thumbnail_too_large",
  UPLOAD_RATE_LIMITED: "catalog.upload_rate_limited",
  PARENT_SKU_INACTIVE: "catalog.parent_sku_inactive",
  PACKAGING_TIER_NAME_DUPLICATE: "catalog.packaging_tier_name_duplicate",
  PACKAGING_REFERENCED: "catalog.packaging_referenced",
  PACKAGING_MULTIPLIER_IMMUTABLE: "catalog.packaging_multiplier_immutable",
  PACKAGING_BARCODE_IMMUTABLE: "catalog.packaging_barcode_immutable",
  SKU_BATCH_TRACKING_DISABLED: "catalog.sku_batch_tracking_disabled",
  BATCH_EXPIRY_REQUIRED: "catalog.batch_expiry_required",
  BATCH_NUMBER_DUPLICATE: "catalog.batch_number_duplicate",
  BATCH_POST_USE_IMMUTABLE: "catalog.batch_post_use_immutable",
  BATCH_ALREADY_HELD: "catalog.batch_already_held",
  BATCH_NOT_HELD: "catalog.batch_not_held",
  OTHER_REASON_NOTE_REQUIRED: "catalog.other_reason_note_required",
  PARTNER_CODE_DUPLICATE: "catalog.partner_code_duplicate",
  PARTNER_REFERENCED: "catalog.partner_referenced",
  PARTNER_ROLE_NARROWING_BLOCKED: "catalog.partner_role_narrowing_blocked",
} as const;

export type CatalogErrorReason = (typeof CATALOG_ERROR_REASONS)[keyof typeof CATALOG_ERROR_REASONS];

export function resolveActiveSkuCap(isSandbox: boolean): 200 | 500 {
  return isSandbox ? SANDBOX_WAREHOUSE_ACTIVE_SKU_LIMIT : CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT;
}

export function validationFieldError<T = never>(
  field: string,
  message: string,
  reason: CatalogErrorReason = CATALOG_ERROR_REASONS.VALIDATION_FAILED,
): Result<T, AppError> {
  return err(
    createAppError("VALIDATION_ERROR", message, {
      reason,
      field,
      fieldErrors: { [field]: message },
    }),
  );
}

export function createSkuQuotaExceededError(params: {
  readonly isSandbox: boolean;
  readonly activeSkuCount: number;
}): AppError {
  const limit = resolveActiveSkuCap(params.isSandbox);
  const reason = params.isSandbox
    ? CATALOG_ERROR_REASONS.SANDBOX_SKU_QUOTA_EXCEEDED
    : CATALOG_ERROR_REASONS.CUSTOM_SKU_QUOTA_EXCEEDED;
  const message = params.isSandbox
    ? `Sandbox warehouse active SKU limit (${limit}) reached (${params.activeSkuCount}/${limit}). Deactivate unused SKUs or reset the Sandbox.`
    : `Custom warehouse active SKU limit (${limit}) reached (${params.activeSkuCount}/${limit}). Deactivate unused SKUs to free quota.`;

  return createAppError("QUOTA_EXCEEDED", message, {
    reason,
    limit,
    activeSkuCount: params.activeSkuCount,
  });
}

export function createCatalogNotFoundError(resourceName = "Catalog resource"): AppError {
  return createAppError("NOT_FOUND", `${resourceName} not found.`, {
    reason: CATALOG_ERROR_REASONS.RESOURCE_NOT_FOUND,
  });
}

export function createCatalogConflictError(
  reason: CatalogErrorReason,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): AppError {
  return createAppError("CONFLICT", message, {
    reason,
    ...details,
  });
}
