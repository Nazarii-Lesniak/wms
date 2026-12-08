"use server";

import { redirect } from "next/navigation";
import { requireAuth, signOutCurrentSession } from "@/modules/auth";
import { normalizeLocale } from "@/shared/i18n/routing";
import { createCustomWarehouse, redeemPendingInvitation } from "../service";
import { resolveWarehouseErrorKey } from "./error-mapping";

export interface WarehouseActionState {
  readonly ok: boolean;
  readonly errorKey?: string;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
}

export async function createCustomWarehouseAction(input: {
  readonly locale: string;
  readonly name: string;
  readonly address?: string;
  readonly timezone?: string;
}): Promise<WarehouseActionState> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in`);
  }

  const outcome = await createCustomWarehouse(auth.value.user.id, {
    name: input.name,
    address: input.address ?? null,
    timezone: input.timezone || "Europe/Kyiv",
  });

  if (!outcome.ok) {
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }

  redirect(`/${safeLocale}/w/${outcome.value.id}`);
}

export async function redeemPendingInvitationAction(input: {
  readonly locale: string;
  readonly token: string;
}): Promise<WarehouseActionState> {
  const safeLocale = normalizeLocale(input.locale);
  const auth = await requireAuth();
  if (!auth.ok) {
    redirect(`/${safeLocale}/sign-in?invite=${encodeURIComponent(input.token)}`);
  }

  const outcome = await redeemPendingInvitation(auth.value.user.id, input.token);
  if (!outcome.ok) {
    return {
      ok: false,
      errorKey: resolveWarehouseErrorKey(outcome.error),
    };
  }

  redirect(`/${safeLocale}/w/${outcome.value.warehouseId}`);
}

export async function switchAccountForInviteAction(input: {
  readonly locale: string;
  readonly token: string;
}): Promise<void> {
  const safeLocale = normalizeLocale(input.locale);
  await signOutCurrentSession();
  redirect(`/${safeLocale}/sign-in?invite=${encodeURIComponent(input.token)}`);
}

export async function signOutFromOnboardingAction(locale: string): Promise<void> {
  const safeLocale = normalizeLocale(locale);
  await signOutCurrentSession();
  redirect(`/${safeLocale}/sign-in`);
}
