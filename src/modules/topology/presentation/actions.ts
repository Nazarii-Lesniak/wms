"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { requireAuth } from "@/modules/auth";
import { normalizeLocale } from "@/shared/i18n/routing";
import { isValidUuid } from "@/shared/ids";
import type { ZoneType } from "../domain";
import {
  type BinDeactivateResult,
  type BinDto,
  type BinFreezeMutationResult,
  type BinReactivateResult,
  type BinUnblockMutationResult,
  type BulkGenerateBinsResult,
  createBin,
  createZone,
  type DeleteBinResult,
  deactivateBin,
  deleteBin,
  deleteZone,
  executeBulkGenerateBinsAfterPreflight,
  preflightBulkGenerateBins,
  reactivateBin,
  softFreezeBin,
  unblockBin,
  updateBin,
  updateZone,
  type ZoneDto,
} from "../service";
import { resolveTopologyError } from "./error-mapping";
import {
  binCreateSchema,
  binUpdateSchema,
  bulkGenerateBinsSchema,
  manualSoftFreezeSchema,
  unblockBinSchema,
  zoneCreateSchema,
  zoneUpdateSchema,
} from "./schemas";

export interface TopologyActionResult<TData = undefined> {
  readonly ok: boolean;
  readonly data?: TData;
  readonly errorKey?: string;
  readonly errorParams?: Readonly<Record<string, string | number>>;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
  readonly readinessWarningZoneType?: ZoneType;
}

function invalidUuidFailure<TData>(): TopologyActionResult<TData> {
  return {
    ok: false,
    errorKey: "errors.reasons.topology_resource_not_found",
  };
}

function zodErrorToActionFailure<TData>(
  issues: readonly z.core.$ZodIssue[],
): TopologyActionResult<TData> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const fieldName = issue.path[0] ? String(issue.path[0]) : "_form";
    const list = fieldErrors[fieldName] ?? [];
    list.push(issue.message);
    fieldErrors[fieldName] = list;
  }
  return {
    ok: false,
    errorKey: "errors.reasons.topology_validation_failed",
    fieldErrors,
  };
}

export async function createZoneAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly code: string;
  readonly displayName: string;
  readonly zoneType: string;
}): Promise<TopologyActionResult<ZoneDto>> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  if (!isValidUuid(input.warehouseId)) {
    return invalidUuidFailure();
  }

  const parsed = zoneCreateSchema.safeParse({
    code: input.code,
    displayName: input.displayName,
    zoneType: input.zoneType,
  });
  if (!parsed.success) {
    return zodErrorToActionFailure(parsed.error.issues);
  }

  const outcome = await createZone(auth.value.user.id, input.warehouseId, parsed.data);
  if (!outcome.ok) {
    return { ok: false, ...resolveTopologyError(outcome.error) };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}/topology`, "layout");
  return { ok: true, data: outcome.value };
}

export async function updateZoneAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly zoneId: string;
  readonly code?: string;
  readonly displayName: string;
  readonly zoneType?: string;
}): Promise<TopologyActionResult<ZoneDto>> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.zoneId)) {
    return invalidUuidFailure();
  }

  const parsed = zoneUpdateSchema.safeParse({
    code: input.code,
    displayName: input.displayName,
    zoneType: input.zoneType,
  });
  if (!parsed.success) {
    return zodErrorToActionFailure(parsed.error.issues);
  }

  const outcome = await updateZone(
    auth.value.user.id,
    input.warehouseId,
    input.zoneId,
    parsed.data,
  );
  if (!outcome.ok) {
    return { ok: false, ...resolveTopologyError(outcome.error) };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}/topology`, "layout");
  return { ok: true, data: outcome.value };
}

export async function deleteZoneAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly zoneId: string;
}): Promise<TopologyActionResult<{ readonly deletedZoneId: string }>> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.zoneId)) {
    return invalidUuidFailure();
  }

  const outcome = await deleteZone(auth.value.user.id, input.warehouseId, input.zoneId);
  if (!outcome.ok) {
    return { ok: false, ...resolveTopologyError(outcome.error) };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}/topology`, "layout");
  return { ok: true, data: outcome.value };
}

export async function createBinAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly zoneId: string;
  readonly aisle: string;
  readonly rack: string;
  readonly tier: number;
  readonly slot: string;
  readonly storageMode: string;
  readonly pickSequence: number | null;
  readonly maxWeightKg: number | null;
  readonly maxLengthCm: number | null;
  readonly maxWidthCm: number | null;
  readonly maxHeightCm: number | null;
}): Promise<TopologyActionResult<BinDto>> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  if (!isValidUuid(input.warehouseId)) {
    return invalidUuidFailure();
  }

  const parsed = binCreateSchema.safeParse(input);
  if (!parsed.success) {
    return zodErrorToActionFailure(parsed.error.issues);
  }

  const outcome = await createBin(auth.value.user.id, input.warehouseId, parsed.data);
  if (!outcome.ok) {
    return { ok: false, ...resolveTopologyError(outcome.error) };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}/topology`, "layout");
  return { ok: true, data: outcome.value };
}

export async function updateBinAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly storageMode: string;
  readonly pickSequence: number | null;
  readonly maxWeightKg: number | null;
  readonly maxLengthCm: number | null;
  readonly maxWidthCm: number | null;
  readonly maxHeightCm: number | null;
}): Promise<TopologyActionResult<BinDto>> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.binId)) {
    return invalidUuidFailure();
  }

  const parsed = binUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return zodErrorToActionFailure(parsed.error.issues);
  }

  const outcome = await updateBin(auth.value.user.id, input.warehouseId, input.binId, parsed.data);
  if (!outcome.ok) {
    return { ok: false, ...resolveTopologyError(outcome.error) };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}/topology`, "layout");
  return { ok: true, data: outcome.value };
}

export async function bulkGenerateBinsAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly zoneId: string;
  readonly aisleFrom: number;
  readonly aisleTo: number;
  readonly rackFrom: number;
  readonly rackTo: number;
  readonly tierFrom: number;
  readonly tierTo: number;
  readonly slotType: "numeric" | "alpha";
  readonly slotFrom: string;
  readonly slotTo: string;
  readonly storageMode: string;
  readonly maxWeightKg: number | null;
  readonly maxLengthCm: number | null;
  readonly maxWidthCm: number | null;
  readonly maxHeightCm: number | null;
}): Promise<TopologyActionResult<BulkGenerateBinsResult>> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  if (!isValidUuid(input.warehouseId)) {
    return invalidUuidFailure();
  }

  const preflight = await preflightBulkGenerateBins(auth.value.user.id, input.warehouseId);
  if (!preflight.ok) {
    return { ok: false, ...resolveTopologyError(preflight.error) };
  }

  const parsed = bulkGenerateBinsSchema.safeParse(input);
  if (!parsed.success) {
    return zodErrorToActionFailure(parsed.error.issues);
  }

  const outcome = await executeBulkGenerateBinsAfterPreflight(
    auth.value.user.id,
    input.warehouseId,
    parsed.data,
  );
  if (!outcome.ok) {
    return { ok: false, ...resolveTopologyError(outcome.error) };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}/topology`, "layout");
  return { ok: true, data: outcome.value };
}

export async function deactivateBinAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly binId: string;
}): Promise<TopologyActionResult<BinDeactivateResult>> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.binId)) {
    return invalidUuidFailure();
  }

  const outcome = await deactivateBin(auth.value.user.id, input.warehouseId, input.binId);
  if (!outcome.ok) {
    return { ok: false, ...resolveTopologyError(outcome.error) };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}/topology`, "layout");
  return {
    ok: true,
    data: outcome.value,
    readinessWarningZoneType: outcome.value.zoneTypeReadinessWarning
      ? outcome.value.zoneType
      : undefined,
  };
}

export async function reactivateBinAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly binId: string;
}): Promise<TopologyActionResult<BinReactivateResult>> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.binId)) {
    return invalidUuidFailure();
  }

  const outcome = await reactivateBin(auth.value.user.id, input.warehouseId, input.binId);
  if (!outcome.ok) {
    return { ok: false, ...resolveTopologyError(outcome.error) };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}/topology`, "layout");
  return { ok: true, data: outcome.value };
}

export async function deleteBinAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly binId: string;
}): Promise<TopologyActionResult<DeleteBinResult>> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.binId)) {
    return invalidUuidFailure();
  }

  const outcome = await deleteBin(auth.value.user.id, input.warehouseId, input.binId);
  if (!outcome.ok) {
    return { ok: false, ...resolveTopologyError(outcome.error) };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}/topology`, "layout");
  return {
    ok: true,
    data: outcome.value,
    readinessWarningZoneType: outcome.value.zoneTypeReadinessWarning
      ? outcome.value.zoneType
      : undefined,
  };
}

export async function softFreezeBinAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly reasonCode: string;
  readonly note?: string | null;
}): Promise<TopologyActionResult<BinFreezeMutationResult>> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.binId)) {
    return invalidUuidFailure();
  }

  const parsed = manualSoftFreezeSchema.safeParse({
    reasonCode: input.reasonCode,
    note: input.note,
  });
  if (!parsed.success) {
    return zodErrorToActionFailure(parsed.error.issues);
  }

  const outcome = await softFreezeBin(
    auth.value.user.id,
    input.warehouseId,
    input.binId,
    parsed.data,
  );
  if (!outcome.ok) {
    return { ok: false, ...resolveTopologyError(outcome.error) };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}/topology`, "layout");
  return {
    ok: true,
    data: outcome.value,
    readinessWarningZoneType: outcome.value.zoneTypeReadinessWarning
      ? outcome.value.zoneType
      : undefined,
  };
}

export async function unblockBinAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly reasonCode: string;
  readonly note?: string | null;
}): Promise<TopologyActionResult<BinUnblockMutationResult>> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.binId)) {
    return invalidUuidFailure();
  }

  const parsed = unblockBinSchema.safeParse({
    reasonCode: input.reasonCode,
    note: input.note,
  });
  if (!parsed.success) {
    return zodErrorToActionFailure(parsed.error.issues);
  }

  const outcome = await unblockBin(auth.value.user.id, input.warehouseId, input.binId, parsed.data);
  if (!outcome.ok) {
    return { ok: false, ...resolveTopologyError(outcome.error) };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}/topology`, "layout");
  return { ok: true, data: outcome.value };
}
