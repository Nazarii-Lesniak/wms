"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { z } from "zod";
import { requireAuth } from "@/modules/auth";
import type { AppError } from "@/shared/errors";
import { normalizeLocale } from "@/shared/i18n/routing";
import { isValidUuid } from "@/shared/ids";
import type { ExcludedAllocationLot, FefoFifoSelectionOutcome } from "../domain";
import {
  createLostAndFoundAdjustment,
  createManualStockMove,
  createPutawayRule,
  deletePutawayRule,
  type PutawayRuleRecord,
  previewFefoFifoAllocation,
  type StockMutationOutcome,
  updatePutawayRule,
} from "../service";
import { mapInventoryZodFieldToTranslationKey, resolveInventoryError } from "./error-mapping";
import {
  fefoPreviewSchema,
  lostAndFoundAdjustmentSchema,
  manualStockMoveSchema,
  putawayRuleCreateSchema,
  putawayRuleUpdateSchema,
} from "./schemas";

export interface InventoryActionResult<TData = undefined> {
  readonly ok: boolean;
  readonly data?: TData;
  readonly errorKey?: string;
  readonly errorParams?: Readonly<Record<string, string | number>>;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
  readonly excludedReasons?: readonly ExcludedAllocationLot[];
}

function invalidUuidFailure<TData>(): InventoryActionResult<TData> {
  return {
    ok: false,
    errorKey: "inventory.errors.resourceNotFound",
  };
}

async function zodErrorToActionFailure<TData>(
  locale: string,
  issues: readonly z.core.$ZodIssue[],
): Promise<InventoryActionResult<TData>> {
  const safeLocale = normalizeLocale(locale);
  const t = await getTranslations({ locale: safeLocale });
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const fieldName = issue.path[0] ? String(issue.path[0]) : "form";
    const key = mapInventoryZodFieldToTranslationKey(fieldName);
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

async function domainErrorToActionFailure<TData>(
  locale: string,
  error: AppError,
): Promise<InventoryActionResult<TData>> {
  const resolved = resolveInventoryError(error);
  if (!resolved.fieldErrors) {
    return {
      ok: false,
      errorKey: resolved.errorKey,
      errorParams: resolved.errorParams,
      excludedReasons: resolved.excludedReasons,
    };
  }
  const safeLocale = normalizeLocale(locale);
  const t = await getTranslations({ locale: safeLocale });
  const localizedFieldErrors: Record<string, readonly string[]> = {};
  for (const [field, keys] of Object.entries(resolved.fieldErrors)) {
    localizedFieldErrors[field] = keys.map((key) => t(key, resolved.errorParams));
  }
  return {
    ok: false,
    errorKey: resolved.errorKey,
    errorParams: resolved.errorParams,
    fieldErrors: localizedFieldErrors,
    excludedReasons: resolved.excludedReasons,
  };
}

async function requireAuthenticatedUserId(locale: string): Promise<string> {
  const safeLocale = normalizeLocale(locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  return auth.value.user.id;
}

function revalidateInventoryPaths(locale: string, warehouseId: string): void {
  const safeLocale = normalizeLocale(locale);
  revalidatePath(`/${safeLocale}/w/${warehouseId}/inventory`);
  revalidatePath(`/${safeLocale}/w/${warehouseId}/inventory/ledger`);
  revalidatePath(`/${safeLocale}/w/${warehouseId}/inventory/putaway-rules`);
}

export async function createPutawayRuleAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly input: unknown;
}): Promise<InventoryActionResult<PutawayRuleRecord>> {
  if (!isValidUuid(params.warehouseId)) {
    return invalidUuidFailure();
  }
  const parsed = putawayRuleCreateSchema.safeParse(params.input);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues);
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await createPutawayRule(userId, params.warehouseId, parsed.data);
  if (!result.ok) {
    return domainErrorToActionFailure(params.locale, result.error);
  }
  revalidateInventoryPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function updatePutawayRuleAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly ruleId: string;
  readonly input: unknown;
}): Promise<InventoryActionResult<PutawayRuleRecord>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.ruleId)) {
    return invalidUuidFailure();
  }
  const parsed = putawayRuleUpdateSchema.safeParse(params.input);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues);
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await updatePutawayRule(userId, params.warehouseId, params.ruleId, parsed.data);
  if (!result.ok) {
    return domainErrorToActionFailure(params.locale, result.error);
  }
  revalidateInventoryPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function deletePutawayRuleAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly ruleId: string;
}): Promise<InventoryActionResult<{ readonly deleted: true; readonly ruleId: string }>> {
  if (!isValidUuid(params.warehouseId) || !isValidUuid(params.ruleId)) {
    return invalidUuidFailure();
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await deletePutawayRule(userId, params.warehouseId, params.ruleId);
  if (!result.ok) {
    return domainErrorToActionFailure(params.locale, result.error);
  }
  revalidateInventoryPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function createLostAndFoundAdjustmentAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly input: unknown;
}): Promise<InventoryActionResult<StockMutationOutcome>> {
  if (!isValidUuid(params.warehouseId)) {
    return invalidUuidFailure();
  }
  const parsed = lostAndFoundAdjustmentSchema.safeParse(params.input);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues);
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await createLostAndFoundAdjustment(userId, params.warehouseId, parsed.data);
  if (!result.ok) {
    return domainErrorToActionFailure(params.locale, result.error);
  }
  revalidateInventoryPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function createManualStockMoveAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly input: unknown;
}): Promise<InventoryActionResult<StockMutationOutcome>> {
  if (!isValidUuid(params.warehouseId)) {
    return invalidUuidFailure();
  }
  const parsed = manualStockMoveSchema.safeParse(params.input);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues);
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await createManualStockMove(userId, params.warehouseId, parsed.data);
  if (!result.ok) {
    return domainErrorToActionFailure(params.locale, result.error);
  }
  revalidateInventoryPaths(params.locale, params.warehouseId);
  return { ok: true, data: result.value };
}

export async function previewFefoFifoAllocationAction(params: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly input: unknown;
}): Promise<InventoryActionResult<FefoFifoSelectionOutcome>> {
  if (!isValidUuid(params.warehouseId)) {
    return invalidUuidFailure();
  }
  const parsed = fefoPreviewSchema.safeParse(params.input);
  if (!parsed.success) {
    return zodErrorToActionFailure(params.locale, parsed.error.issues);
  }
  const userId = await requireAuthenticatedUserId(params.locale);
  const result = await previewFefoFifoAllocation(userId, params.warehouseId, parsed.data);
  if (!result.ok) {
    return domainErrorToActionFailure(params.locale, result.error);
  }
  return { ok: true, data: result.value };
}
