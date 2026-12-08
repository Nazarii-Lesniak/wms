"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth, signOutCurrentSession } from "@/modules/auth";
import type { OperationalRole } from "../domain";
import { switchActiveRole } from "../service";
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
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${input.locale}/sign-in`);
  }

  const outcome = await switchActiveRole(auth.value.user.id, input.warehouseId, {
    targetRole: input.targetRole,
  });

  if (!outcome.ok) {
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
    };
  }

  revalidatePath(`/${input.locale}/w/${input.warehouseId}`, "layout");
  return { ok: true };
}

export async function signOutFromShellAction(locale: string): Promise<void> {
  await signOutCurrentSession();
  redirect(`/${locale}/sign-in`);
}
