"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { z } from "zod";
import { requireAuth } from "@/modules/auth";
import { normalizeLocale } from "@/shared/i18n/routing";
import { isValidUuid } from "@/shared/ids";
import {
  type BatchDto,
  type BatchHoldTransitionResult,
  createBatch,
  createPartner,
  createSku,
  createSkuCategory,
  createSkuPackaging,
  deactivatePartner,
  deactivateSku,
  deactivateSkuCategory,
  deactivateSkuPackaging,
  deleteBatch,
  deletePartner,
  deleteSku,
  deleteSkuCategory,
  deleteSkuPackaging,
  type PartnerDto,
  placeBatchHold,
  reactivatePartner,
  reactivateSku,
  reactivateSkuCategory,
  reactivateSkuPackaging,
  releaseBatchHold,
  type SkuCategoryDto,
  type SkuDto,
  type SkuPackagingDto,
  type ThumbnailUploadPayload,
  updateBatchDates,
  updatePartner,
  updateSku,
  updateSkuCategory,
  updateSkuPackaging,
} from "../service";
import { mapCatalogZodFieldToTranslationKey, resolveCatalogError } from "./error-mapping";
import {
  batchCreateSchema,
  batchHoldSchema,
  batchReleaseSchema,
  batchUpdateDatesSchema,
  categorySaveSchema,
  packagingSaveSchema,
  partnerCreateSchema,
  partnerUpdateSchema,
  skuFormSchema,
  skuUpdateFormSchema,
} from "./schemas";

export interface CatalogActionResult<TData = undefined> {
  readonly ok: boolean;
  readonly data?: TData;
  readonly errorKey?: string;
  readonly errorParams?: Readonly<Record<string, string | number>>;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
}

function invalidUuidFailure<TData>(): CatalogActionResult<TData> {
  return {
    ok: false,
    errorKey: "catalog.errors.resourceNotFound",
  };
}

async function zodErrorToActionFailure<TData>(
  locale: string,
  issues: readonly z.core.$ZodIssue[],
  schemaContext?: "category" | "sku" | "partner",
): Promise<CatalogActionResult<TData>> {
  const safeLocale = normalizeLocale(locale);
  const t = await getTranslations({ locale: safeLocale });
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const fieldName = issue.path[0] ? String(issue.path[0]) : "form";
    const key = mapCatalogZodFieldToTranslationKey(fieldName, schemaContext);
    const existing = fieldErrors[fieldName] ?? [];
    existing.push(t(key));
    fieldErrors[fieldName] = existing;
  }
  return {
    ok: false,
    errorKey: "errors.VALIDATION_ERROR",
    fieldErrors,
  };
}

function revalidateCatalogPaths(locale: string, warehouseId: string, skuId?: string) {
  const safeLocale = normalizeLocale(locale);
  revalidatePath(`/${safeLocale}/w/${warehouseId}/catalog`);
  if (skuId) {
    revalidatePath(`/${safeLocale}/w/${warehouseId}/catalog/${skuId}`);
  }
}

function revalidatePartnerPaths(locale: string, warehouseId: string) {
  const safeLocale = normalizeLocale(locale);
  revalidatePath(`/${safeLocale}/w/${warehouseId}/partners`);
}

async function extractThumbnailUpload(
  formData: FormData,
): Promise<ThumbnailUploadPayload | undefined> {
  const entry = formData.get("thumbnail");
  if (!(entry instanceof File) || entry.size === 0) {
    return undefined;
  }
  const buffer = await entry.arrayBuffer();
  return {
    bytes: new Uint8Array(buffer),
    mimeType: entry.type || undefined,
  };
}

function readOptionalString(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") {
    return null;
  }
  return value.trim().length > 0 ? value : null;
}

async function requireAuthenticatedUserId(locale: string): Promise<string> {
  const safeLocale = normalizeLocale(locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  return auth.value.user.id;
}

function readBoolean(formData: FormData, key: string): boolean {
  const value = formData.get(key);
  return value === "true" || value === "on" || value === "1";
}

export async function createSkuCategoryAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly name: string;
}): Promise<CatalogActionResult<SkuCategoryDto>> {
  if (!isValidUuid(params.warehouseId)) {
    return invalidUuidFailure();
  }
  const parsed = categorySaveSchema.safeParse({ name: params.name });
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues, "category");
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await createSkuCategory(userId, params.warehouseId, parsed.data);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function updateSkuCategoryAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly categoryId: string;
  readonly name: string;
}): Promise<CatalogActionResult<SkuCategoryDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.categoryId)) {
    return invalidUuidFailure();
  }
  const parsed = categorySaveSchema.safeParse({ name: params.name });
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues, "category");
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await updateSkuCategory(
    userId,
    params.warehouseId,
    params.categoryId,
    parsed.data,
  );
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function deactivateSkuCategoryAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly categoryId: string;
}): Promise<CatalogActionResult<SkuCategoryDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.categoryId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await deactivateSkuCategory(userId, params.warehouseId, params.categoryId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function reactivateSkuCategoryAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly categoryId: string;
}): Promise<CatalogActionResult<SkuCategoryDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.categoryId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await reactivateSkuCategory(userId, params.warehouseId, params.categoryId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function deleteSkuCategoryAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly categoryId: string;
}): Promise<CatalogActionResult<{ readonly deleted: true }>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.categoryId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await deleteSkuCategory(userId, params.warehouseId, params.categoryId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function createSkuFormAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly formData: FormData;
}): Promise<CatalogActionResult<SkuDto>> {
  if (!isValidUuid(params.warehouseId)) {
    return invalidUuidFailure();
  }
  const parsed = skuFormSchema.safeParse({
    categoryId: readOptionalString(params.formData, "categoryId"),
    skuCode: String(params.formData.get("skuCode") ?? ""),
    name: String(params.formData.get("name") ?? ""),
    description: readOptionalString(params.formData, "description"),
    baseUom: String(params.formData.get("baseUom") ?? ""),
    barcode: readOptionalString(params.formData, "barcode"),
    weightKg: readOptionalString(params.formData, "weightKg"),
    lengthCm: readOptionalString(params.formData, "lengthCm"),
    widthCm: readOptionalString(params.formData, "widthCm"),
    heightCm: readOptionalString(params.formData, "heightCm"),
    trackBatches: readBoolean(params.formData, "trackBatches"),
    requiresExpiry: readBoolean(params.formData, "requiresExpiry"),
  });
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues, "sku");
  }

  const thumbnailUpload = await extractThumbnailUpload(params.formData);
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await createSku(userId, params.warehouseId, {
    ...parsed.data,
    thumbnailUpload,
  });
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, result.value.id);
  return { ok: true, data: result.value };
}

export async function updateSkuFormAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly formData: FormData;
}): Promise<CatalogActionResult<SkuDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.skuId)) {
    return invalidUuidFailure();
  }
  const parsed = skuUpdateFormSchema.safeParse({
    categoryId: readOptionalString(params.formData, "categoryId"),
    name: String(params.formData.get("name") ?? ""),
    description: readOptionalString(params.formData, "description"),
    baseUom: String(params.formData.get("baseUom") ?? ""),
    barcode: readOptionalString(params.formData, "barcode"),
    weightKg: readOptionalString(params.formData, "weightKg"),
    lengthCm: readOptionalString(params.formData, "lengthCm"),
    widthCm: readOptionalString(params.formData, "widthCm"),
    heightCm: readOptionalString(params.formData, "heightCm"),
    trackBatches: readBoolean(params.formData, "trackBatches"),
    requiresExpiry: readBoolean(params.formData, "requiresExpiry"),
  });
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues, "sku");
  }

  const thumbnailUpload = await extractThumbnailUpload(params.formData);
  const removeThumbnail = readBoolean(params.formData, "removeThumbnail");
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await updateSku(userId, params.warehouseId, params.skuId, {
    ...parsed.data,
    removeThumbnail,
    thumbnailUpload,
  });
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function deactivateSkuAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
}): Promise<CatalogActionResult<SkuDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.skuId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await deactivateSku(userId, params.warehouseId, params.skuId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function reactivateSkuAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
}): Promise<CatalogActionResult<SkuDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.skuId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await reactivateSku(userId, params.warehouseId, params.skuId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function deleteSkuAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
}): Promise<CatalogActionResult<{ readonly deleted: true }>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.skuId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await deleteSku(userId, params.warehouseId, params.skuId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function createSkuPackagingAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly tierName: string;
  readonly baseUomMultiplier: number;
  readonly barcode?: string | null;
  readonly weightKg?: string | null;
  readonly lengthCm?: string | null;
  readonly widthCm?: string | null;
  readonly heightCm?: string | null;
}): Promise<CatalogActionResult<SkuPackagingDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.skuId)) {
    return invalidUuidFailure();
  }
  const parsed = packagingSaveSchema.safeParse(params);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues);
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await createSkuPackaging(userId, params.warehouseId, params.skuId, parsed.data);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function updateSkuPackagingAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly packagingId: string;
  readonly tierName: string;
  readonly baseUomMultiplier: number;
  readonly barcode?: string | null;
  readonly weightKg?: string | null;
  readonly lengthCm?: string | null;
  readonly widthCm?: string | null;
  readonly heightCm?: string | null;
}): Promise<CatalogActionResult<SkuPackagingDto>> {
  if (
    !isValidUuid(params.warehouseId) ||
    !isValidUuid(params.skuId) ||
    !isValidUuid(params.packagingId)
  ) {
    return invalidUuidFailure();
  }
  const parsed = packagingSaveSchema.safeParse(params);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues);
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await updateSkuPackaging(
    userId,
    params.warehouseId,
    params.packagingId,
    parsed.data,
  );
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function deactivateSkuPackagingAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly packagingId: string;
}): Promise<CatalogActionResult<SkuPackagingDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.packagingId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await deactivateSkuPackaging(userId, params.warehouseId, params.packagingId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function reactivateSkuPackagingAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly packagingId: string;
}): Promise<CatalogActionResult<SkuPackagingDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.packagingId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await reactivateSkuPackaging(userId, params.warehouseId, params.packagingId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function deleteSkuPackagingAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly packagingId: string;
}): Promise<CatalogActionResult<{ readonly deleted: true }>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.packagingId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await deleteSkuPackaging(userId, params.warehouseId, params.packagingId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function createBatchAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batchNumber: string;
  readonly manufacturedDate?: string | null;
  readonly expiryDate?: string | null;
}): Promise<CatalogActionResult<BatchDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.skuId)) {
    return invalidUuidFailure();
  }
  const parsed = batchCreateSchema.safeParse(params);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues);
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await createBatch(userId, params.warehouseId, params.skuId, parsed.data);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function updateBatchDatesAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batchId: string;
  readonly manufacturedDate?: string | null;
  readonly expiryDate?: string | null;
}): Promise<CatalogActionResult<BatchDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.batchId)) {
    return invalidUuidFailure();
  }
  const parsed = batchUpdateDatesSchema.safeParse(params);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues);
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await updateBatchDates(userId, params.warehouseId, params.batchId, parsed.data);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function deleteBatchAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batchId: string;
}): Promise<CatalogActionResult<{ readonly deleted: true }>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.batchId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await deleteBatch(userId, params.warehouseId, params.batchId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function placeBatchHoldAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batchId: string;
  readonly reasonCode: string;
  readonly note?: string | null;
}): Promise<CatalogActionResult<BatchHoldTransitionResult>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.batchId)) {
    return invalidUuidFailure();
  }
  const parsed = batchHoldSchema.safeParse(params);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues);
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await placeBatchHold(userId, params.warehouseId, params.batchId, parsed.data);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function releaseBatchHoldAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batchId: string;
  readonly reasonCode: string;
  readonly note?: string | null;
}): Promise<CatalogActionResult<BatchHoldTransitionResult>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.batchId)) {
    return invalidUuidFailure();
  }
  const parsed = batchReleaseSchema.safeParse(params);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues);
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await releaseBatchHold(userId, params.warehouseId, params.batchId, parsed.data);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidateCatalogPaths(params.locale, params.warehouseId, params.skuId);
  return { ok: true, data: result.value };
}

export async function createPartnerAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly partnerCode: string;
  readonly name: string;
  readonly roleType: string;
  readonly contactName?: string | null;
  readonly workEmail?: string | null;
  readonly businessPhone?: string | null;
}): Promise<CatalogActionResult<PartnerDto>> {
  if (!isValidUuid(params.warehouseId)) {
    return invalidUuidFailure();
  }
  const parsed = partnerCreateSchema.safeParse(params);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues, "partner");
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await createPartner(userId, params.warehouseId, parsed.data);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidatePartnerPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function updatePartnerAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly partnerId: string;
  readonly name: string;
  readonly roleType: string;
  readonly contactName?: string | null;
  readonly workEmail?: string | null;
  readonly businessPhone?: string | null;
}): Promise<CatalogActionResult<PartnerDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.partnerId)) {
    return invalidUuidFailure();
  }
  const parsed = partnerUpdateSchema.safeParse(params);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues, "partner");
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await updatePartner(userId, params.warehouseId, params.partnerId, parsed.data);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidatePartnerPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function deactivatePartnerAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly partnerId: string;
}): Promise<CatalogActionResult<PartnerDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.partnerId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await deactivatePartner(userId, params.warehouseId, params.partnerId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidatePartnerPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function reactivatePartnerAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly partnerId: string;
}): Promise<CatalogActionResult<PartnerDto>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.partnerId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await reactivatePartner(userId, params.warehouseId, params.partnerId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidatePartnerPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function deletePartnerAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly partnerId: string;
}): Promise<CatalogActionResult<{ readonly deleted: true }>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.partnerId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await deletePartner(userId, params.warehouseId, params.partnerId);
  if (!result.ok) {
    return { ok: false, ...resolveCatalogError(result.error) };
  }
  revalidatePartnerPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}
