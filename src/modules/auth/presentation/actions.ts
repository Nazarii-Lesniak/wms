"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { normalizeLocale } from "@/shared/i18n/routing";
import {
  requireAuth,
  signInWithCredentials,
  signOutCurrentSession,
  signUpWithPassword,
  updateCurrentAccountPassword,
  updateCurrentAccountProfile,
} from "../service";
import { resolveAuthErrorReasonKey } from "./error-mapping";

export interface AuthActionState {
  readonly ok: boolean;
  readonly errorKey?: string;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
  readonly saved?: boolean;
}

async function resolveClientIp(): Promise<string> {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "127.0.0.1";
  }
  return requestHeaders.get("x-real-ip") ?? "127.0.0.1";
}

export async function signInAction(input: {
  readonly locale: string;
  readonly identifier: string;
  readonly password: string;
  readonly inviteToken?: string | null;
}): Promise<AuthActionState> {
  const sourceIp = await resolveClientIp();
  const outcome = await signInWithCredentials({
    identifier: input.identifier,
    password: input.password,
    sourceIp,
  });

  if (!outcome.ok) {
    return {
      ok: false,
      errorKey: resolveAuthErrorReasonKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }

  const safeLocale = normalizeLocale(input.locale);
  if (input.inviteToken) {
    redirect(`/${safeLocale}/invite/${encodeURIComponent(input.inviteToken)}`);
  }
  redirect(`/${safeLocale}`);
}

export async function signUpAction(input: {
  readonly locale: string;
  readonly email: string;
  readonly password: string;
  readonly confirmPassword: string;
  readonly inviteToken?: string | null;
}): Promise<AuthActionState> {
  const sourceIp = await resolveClientIp();
  const outcome = await signUpWithPassword({
    email: input.email,
    password: input.password,
    confirmPassword: input.confirmPassword,
    sourceIp,
  });

  if (!outcome.ok) {
    return {
      ok: false,
      errorKey: resolveAuthErrorReasonKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }

  const safeLocale = normalizeLocale(input.locale);
  if (input.inviteToken) {
    redirect(`/${safeLocale}/invite/${encodeURIComponent(input.inviteToken)}`);
  }
  redirect(`/${safeLocale}/onboarding`);
}

export async function signOutAction(locale: string): Promise<void> {
  const safeLocale = normalizeLocale(locale);
  await signOutCurrentSession();
  redirect(`/${safeLocale}/sign-in`);
}

export async function updateProfileAction(input: {
  readonly displayName: string;
  readonly username: string;
}): Promise<AuthActionState> {
  const auth = await requireAuth();
  if (!auth.ok) {
    return { ok: false, errorKey: "errors.UNAUTHORIZED" };
  }

  const outcome = await updateCurrentAccountProfile(auth.value.user.id, input);
  if (!outcome.ok) {
    return {
      ok: false,
      errorKey: resolveAuthErrorReasonKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }
  revalidatePath("/[locale]/account", "page");
  revalidatePath("/[locale]/w/[warehouseId]", "layout");
  return { ok: true, saved: true };
}

export async function updatePasswordAction(input: {
  readonly currentPassword?: string;
  readonly newPassword: string;
}): Promise<AuthActionState> {
  const auth = await requireAuth();
  if (!auth.ok) {
    return { ok: false, errorKey: "errors.UNAUTHORIZED" };
  }

  const outcome = await updateCurrentAccountPassword(auth.value.user.id, input);
  if (!outcome.ok) {
    return {
      ok: false,
      errorKey: resolveAuthErrorReasonKey(outcome.error),
      fieldErrors: outcome.error.details?.fieldErrors as
        | Readonly<Record<string, readonly string[]>>
        | undefined,
    };
  }
  revalidatePath("/[locale]/account", "page");
  revalidatePath("/[locale]/w/[warehouseId]", "layout");
  return { ok: true, saved: true };
}
