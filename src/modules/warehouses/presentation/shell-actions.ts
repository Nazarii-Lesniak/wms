"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth, signOutCurrentSession } from "@/modules/auth";
import { normalizeLocale } from "@/shared/i18n/routing";
import type { OperationalRole } from "../domain";
import { resolvePostLoginLanding, switchActiveRole } from "../service";
import { resolveWarehouseErrorKey } from "./error-mapping";

export interface SwitchRoleActionState {
  readonly ok: boolean;
  readonly errorKey?: string;
}

export async function switchActiveRoleAction(input: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly targetRole: OperationalRole;
}): Promise<SwitchRoleActionState> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }

  const outcome = await switchActiveRole(auth.value.user.id, input.warehouseId, {
    targetRole: input.targetRole,
  });

  if (!outcome.ok) {
    if (outcome.error.code === "NOT_FOUND") {
      const landing = await resolvePostLoginLanding(auth.value.user.id, null);
      if (landing.nextWarehouseId) {
        redirect(`/${safeLocale}/w/${landing.nextWarehouseId}?notice=access_removed`);
      }
      redirect(`/${safeLocale}/onboarding?notice=access_removed`);
    }
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
    };
  }

  revalidatePath(`/${safeLocale}/w/${input.warehouseId}`, "layout");
  return { ok: true };
}

export async function signOutFromShellAction(locale: string): Promise<void> {
  const safeLocale = normalizeLocale(locale);
  await signOutCurrentSession();
  redirect(`/${safeLocale}/sign-in`);
}
