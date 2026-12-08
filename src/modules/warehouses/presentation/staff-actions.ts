"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/modules/auth";
import { normalizeLocale } from "@/shared/i18n/routing";
import type { OperationalRole } from "../domain";
import {
  createPendingInvitation,
  deleteWarehouseInDangerZone,
  directAddWarehouseMember,
  leaveWarehouse,
  removeWarehouseMember,
  resolvePostLoginLanding,
  revokePendingInvitation,
  updateMemberRoles,
  updateWarehouseMetadata,
} from "../service";
import { resolveWarehouseErrorKey } from "./error-mapping";
import { buildInvitationSharePath } from "./settings-posture";

export interface StaffActionResult {
  readonly ok: boolean;
  readonly errorKey?: string;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
  readonly invitePath?: string;
}

async function redirectIfWarehouseAccessLost(
  safeLocale: "uk" | "en",
  userId: string,
  error: {
    readonly code: string;
    readonly message: string;
    readonly details?: Record<string, unknown>;
  },
): Promise<void> {
  if (error.code === "NOT_FOUND" && error.message === "Warehouse not found.") {
    const landing = await resolvePostLoginLanding(userId, null);
    if (landing.nextWarehouseId) {
      redirect(`/${safeLocale}/w/${landing.nextWarehouseId}?notice=access_removed`);
    }
    redirect(`/${safeLocale}/onboarding?notice=access_removed`);
  }
}

export async function createPendingInvitationAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly grantedRoles: readonly OperationalRole[];
}): Promise<StaffActionResult> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }

  const outcome = await createPendingInvitation(auth.value.user.id, input.warehouseId, {
    grantedRoles: input.grantedRoles,
  });
  if (!outcome.ok) {
    await redirectIfWarehouseAccessLost(safeLocale, auth.value.user.id, outcome.error);
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}`, "layout");
  return {
    ok: true,
    invitePath: buildInvitationSharePath(safeLocale, outcome.value.rawToken),
  };
}

export async function revokePendingInvitationAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly invitationId: string;
}): Promise<StaffActionResult> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }

  const outcome = await revokePendingInvitation(
    auth.value.user.id,
    input.warehouseId,
    input.invitationId,
  );
  if (!outcome.ok) {
    await redirectIfWarehouseAccessLost(safeLocale, auth.value.user.id, outcome.error);
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}`, "layout");
  return { ok: true };
}

export async function directAddWarehouseMemberAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly identifier: string;
  readonly grantedRoles: readonly OperationalRole[];
}): Promise<StaffActionResult> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }

  const outcome = await directAddWarehouseMember(auth.value.user.id, input.warehouseId, {
    identifier: input.identifier,
    grantedRoles: input.grantedRoles,
  });
  if (!outcome.ok) {
    await redirectIfWarehouseAccessLost(safeLocale, auth.value.user.id, outcome.error);
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}`, "layout");
  return { ok: true };
}

export async function updateMemberRolesAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly membershipId: string;
  readonly grantedRoles: readonly OperationalRole[];
}): Promise<StaffActionResult> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }

  const outcome = await updateMemberRoles(
    auth.value.user.id,
    input.warehouseId,
    input.membershipId,
    { grantedRoles: input.grantedRoles },
  );
  if (!outcome.ok) {
    await redirectIfWarehouseAccessLost(safeLocale, auth.value.user.id, outcome.error);
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}`, "layout");
  return { ok: true };
}

export async function removeWarehouseMemberAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly membershipId: string;
}): Promise<StaffActionResult> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }

  const outcome = await removeWarehouseMember(
    auth.value.user.id,
    input.warehouseId,
    input.membershipId,
  );
  if (!outcome.ok) {
    await redirectIfWarehouseAccessLost(safeLocale, auth.value.user.id, outcome.error);
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}`, "layout");
  return { ok: true };
}

export async function updateWarehouseMetadataAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly name: string;
  readonly address?: string;
  readonly timezone?: string;
}): Promise<StaffActionResult> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }

  const outcome = await updateWarehouseMetadata(auth.value.user.id, input.warehouseId, {
    name: input.name,
    address: input.address ?? null,
    timezone: input.timezone || "Europe/Kyiv",
  });
  if (!outcome.ok) {
    await redirectIfWarehouseAccessLost(safeLocale, auth.value.user.id, outcome.error);
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}`, "layout");
  return { ok: true };
}

export async function deleteWarehouseInDangerZoneAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly confirmationName: string;
}): Promise<StaffActionResult> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }

  const outcome = await deleteWarehouseInDangerZone(auth.value.user.id, input.warehouseId, {
    confirmationName: input.confirmationName,
  });
  if (!outcome.ok) {
    await redirectIfWarehouseAccessLost(safeLocale, auth.value.user.id, outcome.error);
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }

  if (outcome.value.nextWarehouseId) {
    redirect(`/${safeLocale}/w/${outcome.value.nextWarehouseId}?notice=warehouse_deleted`);
  }
  redirect(`/${safeLocale}/onboarding?notice=warehouse_deleted`);
}

export async function leaveWarehouseAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
}): Promise<StaffActionResult> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }

  const outcome = await leaveWarehouse(auth.value.user.id, input.warehouseId);
  if (!outcome.ok) {
    await redirectIfWarehouseAccessLost(safeLocale, auth.value.user.id, outcome.error);
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }

  if (outcome.value.nextWarehouseId) {
    redirect(`/${safeLocale}/w/${outcome.value.nextWarehouseId}?notice=warehouse_left`);
  }
  redirect(`/${safeLocale}/onboarding?notice=warehouse_left`);
}
