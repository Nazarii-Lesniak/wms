import type { AppError } from "@/shared/errors";
import { CATALOG_ERROR_REASONS } from "../domain";

const REASON_TO_MESSAGE_KEY: Readonly<Record<string, string>> = {
  [CATALOG_ERROR_REASONS.OPERATOR_REQUIRED]: "catalog.errors.operatorRequired",
  [CATALOG_ERROR_REASONS.SUPERVISOR_REQUIRED]: "catalog.errors.supervisorRequired",
  [CATALOG_ERROR_REASONS.RESOURCE_NOT_FOUND]: "catalog.errors.resourceNotFound",
  [CATALOG_ERROR_REASONS.CATEGORY_NAME_DUPLICATE]: "catalog.errors.categoryDuplicate",
  [CATALOG_ERROR_REASONS.CATEGORY_REFERENCED_BY_SKUS]: "catalog.errors.categoryReferenced",
  [CATALOG_ERROR_REASONS.CATEGORY_INACTIVE]: "catalog.errors.categoryInactive",
  [CATALOG_ERROR_REASONS.SKU_CODE_DUPLICATE]: "catalog.errors.skuCodeDuplicate",
  [CATALOG_ERROR_REASONS.BARCODE_DUPLICATE]: "catalog.errors.barcodeDuplicate",
  [CATALOG_ERROR_REASONS.BARCODE_BIN_COLLISION]: "catalog.errors.barcodeBinCollision",
  [CATALOG_ERROR_REASONS.SKU_REFERENCED]: "catalog.errors.skuReferenced",
  [CATALOG_ERROR_REASONS.SKU_HAS_STOCK_OR_DOCUMENTS]: "catalog.errors.skuHasStockOrDocuments",
  [CATALOG_ERROR_REASONS.SKU_BASE_UOM_IMMUTABLE]: "catalog.errors.baseUomImmutable",
  [CATALOG_ERROR_REASONS.SKU_TRACKING_FLAGS_IMMUTABLE]: "catalog.errors.trackingFlagsImmutable",
  [CATALOG_ERROR_REASONS.SKU_BARCODE_IMMUTABLE]: "catalog.errors.barcodeImmutable",
  [CATALOG_ERROR_REASONS.CUSTOM_SKU_QUOTA_EXCEEDED]: "catalog.errors.customQuotaExceeded",
  [CATALOG_ERROR_REASONS.SANDBOX_SKU_QUOTA_EXCEEDED]: "catalog.errors.sandboxQuotaExceeded",
  [CATALOG_ERROR_REASONS.THUMBNAIL_INVALID_TYPE]: "catalog.errors.thumbnailInvalidType",
  [CATALOG_ERROR_REASONS.THUMBNAIL_TOO_LARGE]: "catalog.errors.thumbnailTooLarge",
  [CATALOG_ERROR_REASONS.UPLOAD_RATE_LIMITED]: "catalog.errors.uploadRateLimited",
  [CATALOG_ERROR_REASONS.PARENT_SKU_INACTIVE]: "catalog.errors.parentSkuInactive",
  [CATALOG_ERROR_REASONS.PACKAGING_TIER_NAME_DUPLICATE]: "catalog.errors.packagingNameDuplicate",
  [CATALOG_ERROR_REASONS.PACKAGING_REFERENCED]: "catalog.errors.packagingReferenced",
  [CATALOG_ERROR_REASONS.PACKAGING_MULTIPLIER_IMMUTABLE]:
    "catalog.errors.packagingMultiplierImmutable",
  [CATALOG_ERROR_REASONS.PACKAGING_BARCODE_IMMUTABLE]: "catalog.errors.barcodeImmutable",
  [CATALOG_ERROR_REASONS.SKU_BATCH_TRACKING_DISABLED]: "catalog.errors.batchTrackingDisabled",
  [CATALOG_ERROR_REASONS.BATCH_EXPIRY_REQUIRED]: "catalog.errors.batchExpiryRequired",
  [CATALOG_ERROR_REASONS.BATCH_NUMBER_DUPLICATE]: "catalog.errors.batchNumberDuplicate",
  [CATALOG_ERROR_REASONS.BATCH_POST_USE_IMMUTABLE]: "catalog.errors.batchPostUseImmutable",
  [CATALOG_ERROR_REASONS.BATCH_ALREADY_HELD]: "catalog.errors.batchAlreadyHeld",
  [CATALOG_ERROR_REASONS.BATCH_NOT_HELD]: "catalog.errors.batchNotHeld",
  [CATALOG_ERROR_REASONS.OTHER_REASON_NOTE_REQUIRED]: "catalog.errors.otherNoteRequired",
  [CATALOG_ERROR_REASONS.PARTNER_CODE_DUPLICATE]: "partners.errors.partnerCodeDuplicate",
  [CATALOG_ERROR_REASONS.PARTNER_REFERENCED]: "partners.errors.partnerReferenced",
  [CATALOG_ERROR_REASONS.PARTNER_ROLE_NARROWING_BLOCKED]: "partners.errors.roleNarrowingBlocked",
};

export interface ResolvedCatalogError {
  readonly errorKey: string;
  readonly errorParams?: Readonly<Record<string, string | number>>;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
}

export function resolveCatalogError(error: AppError): ResolvedCatalogError {
  const details = error.details;
  const reason = typeof details?.reason === "string" ? details.reason : null;
  const errorKey =
    reason && REASON_TO_MESSAGE_KEY[reason]
      ? REASON_TO_MESSAGE_KEY[reason]
      : `errors.${error.code}`;

  const errorParams: Record<string, string | number> = {};
  if (typeof details?.retryAfterSeconds === "number") {
    errorParams.seconds = details.retryAfterSeconds;
  }

  let fieldErrors: Record<string, readonly string[]> | undefined;
  if (details?.fieldErrors && typeof details.fieldErrors === "object") {
    fieldErrors = {};
    for (const [field, value] of Object.entries(details.fieldErrors as Record<string, unknown>)) {
      if (typeof value === "string") {
        fieldErrors[field] = [value];
      } else if (Array.isArray(value)) {
        fieldErrors[field] = value.filter((item): item is string => typeof item === "string");
      }
    }
  }

  return {
    errorKey,
    errorParams: Object.keys(errorParams).length > 0 ? errorParams : undefined,
    fieldErrors,
  };
}

const ZOD_FIELD_TO_KEY: Readonly<Record<string, string>> = {
  skuCode: "catalog.validation.skuCodeInvalid",
  requiresExpiry: "catalog.validation.requiresExpiryInvalid",
  tierName: "catalog.validation.packagingTierNameInvalid",
  baseUomMultiplier: "catalog.validation.packagingMultiplierInvalid",
  batchNumber: "catalog.validation.batchNumberInvalid",
  note: "catalog.errors.otherNoteRequired",
  partnerCode: "catalog.validation.partnerCodeInvalid",
};

export function mapCatalogZodFieldToTranslationKey(
  fieldName: string,
  schemaContext?: "category" | "sku" | "partner",
): string {
  if (fieldName === "name") {
    if (schemaContext === "category") return "catalog.validation.categoryNameInvalid";
    if (schemaContext === "partner") return "catalog.validation.partnerNameInvalid";
    return "catalog.validation.skuNameInvalid";
  }
  return ZOD_FIELD_TO_KEY[fieldName] ?? "catalog.validation.genericInvalid";
}
