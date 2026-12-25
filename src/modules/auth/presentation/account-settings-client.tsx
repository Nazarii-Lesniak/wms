"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button, ErrorAlert, StatusBadge, TextField, Toast } from "@/shared/ui";
import { RackLoopLogo } from "@/shared/ui/rackloop-logo";
import {
  type AuthActionState,
  signOutAction,
  updatePasswordAction,
  updateProfileAction,
} from "./actions";

export interface AccountSettingsClientProps {
  readonly locale: string;
  readonly email: string;
  readonly initialDisplayName: string;
  readonly initialUsername: string;
  readonly hasCredentialProvider: boolean;
  readonly hasGoogleProvider: boolean;
  readonly ownedWarehousesCount: number;
  readonly ownedWarehousesLimit: number;
  readonly backHref: string;
  readonly initialOAuthErrorKey?: string | null;
}

export function AccountSettingsClient({
  locale,
  email,
  initialDisplayName,
  initialUsername,
  hasCredentialProvider,
  hasGoogleProvider,
  ownedWarehousesCount,
  ownedWarehousesLimit,
  backHref,
  initialOAuthErrorKey,
}: AccountSettingsClientProps) {
  const router = useRouter();
  const t = useTranslations();
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [username, setUsername] = useState(initialUsername);
  const [credentialLinked, setCredentialLinked] = useState(hasCredentialProvider);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [profileState, setProfileState] = useState<AuthActionState>({ ok: true });
  const [passwordState, setPasswordState] = useState<AuthActionState>(
    initialOAuthErrorKey ? { ok: false, errorKey: initialOAuthErrorKey } : { ok: true },
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleProfileSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateProfileAction({ displayName, username });
      setProfileState(result);
      if (result.ok) {
        setToastMessage(t("account.profileSaved"));
      }
    });
  }

  function handlePasswordSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await updatePasswordAction({
        currentPassword: credentialLinked ? currentPassword : undefined,
        newPassword,
      });
      setPasswordState(result);
      if (result.ok) {
        setCredentialLinked(true);
        setCurrentPassword("");
        setNewPassword("");
        setToastMessage(t("account.passwordSaved"));
        router.refresh();
      }
    });
  }

  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <RackLoopLogo variant="static" size="sm" showWordmark />
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
            {t("account.title")}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{email}</p>
        </div>
        <Link
          href={backHref}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3.5 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("invite.goToDashboard")}
        </Link>
      </div>

      <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
        <h2 className="text-base font-semibold text-[var(--color-ink)]">
          {t("account.profileSection")}
        </h2>
        {profileState.errorKey ? (
          <ErrorAlert variant="error" message={t(profileState.errorKey)} />
        ) : null}
        <form onSubmit={handleProfileSubmit} className="space-y-4" noValidate>
          <TextField
            label={t("auth.displayNameLabel")}
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            error={
              profileState.fieldErrors?.displayName?.[0]
                ? t(profileState.fieldErrors.displayName[0])
                : undefined
            }
          />
          <TextField
            label={t("auth.usernameLabel")}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            error={
              profileState.fieldErrors?.username?.[0]
                ? t(profileState.fieldErrors.username[0])
                : undefined
            }
          />
          <Button type="submit" pending={isPending} pendingLabel={t("common.saving")}>
            {t("common.save")}
          </Button>
        </form>
      </section>

      <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
        <h2 className="text-base font-semibold text-[var(--color-ink)]">
          {t("account.securitySection")}
        </h2>
        {passwordState.errorKey ? (
          <ErrorAlert variant="error" message={t(passwordState.errorKey)} />
        ) : null}
        <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
          {credentialLinked ? (
            <TextField
              label={t("account.currentPasswordLabel")}
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              error={
                passwordState.fieldErrors?.currentPassword?.[0]
                  ? t(passwordState.fieldErrors.currentPassword[0])
                  : undefined
              }
              passwordToggleLabels={{ show: t("common.show"), hide: t("common.hide") }}
            />
          ) : null}
          <TextField
            label={t("account.newPasswordLabel")}
            type="password"
            hint={t("auth.passwordHint")}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            error={
              passwordState.fieldErrors?.newPassword?.[0]
                ? t(passwordState.fieldErrors.newPassword[0])
                : undefined
            }
            passwordToggleLabels={{ show: t("common.show"), hide: t("common.hide") }}
          />
          <Button type="submit" pending={isPending} pendingLabel={t("common.saving")}>
            {credentialLinked ? t("account.changePasswordButton") : t("account.setPasswordButton")}
          </Button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4">
          <div className="space-y-1">
            <p className="text-sm font-medium text-[var(--color-ink)]">
              {t("account.googleSection")}
            </p>
            <StatusBadge variant={hasGoogleProvider ? "success" : "neutral"}>
              {hasGoogleProvider ? t("account.googleConnected") : t("account.googleNotConnected")}
            </StatusBadge>
          </div>
          {!hasGoogleProvider ? (
            <Button
              variant="secondary"
              disabled={isPending}
              onClick={() => {
                startTransition(async () => {
                  try {
                    const response = await fetch("/api/auth/link-social", {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        provider: "google",
                        callbackURL: `/${locale}/account`,
                        errorCallbackURL: `/${locale}/account`,
                      }),
                    });
                    if (response.status >= 200 && response.status < 300) {
                      const payload = (await response.json()) as { url?: string };
                      if (payload.url) {
                        window.location.assign(payload.url);
                        return;
                      }
                    }
                    setPasswordState({
                      ok: false,
                      errorKey:
                        response.status === 401 ? "errors.UNAUTHORIZED" : "errors.INTERNAL_ERROR",
                    });
                  } catch {
                    setPasswordState({ ok: false, errorKey: "errors.INTERNAL_ERROR" });
                  }
                });
              }}
            >
              {t("account.linkGoogleButton")}
            </Button>
          ) : null}
        </div>
      </section>

      <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--color-ink)]">
            {t("account.quotasSection")}
          </h2>
          <StatusBadge variant="info">{t("common.freeTier")}</StatusBadge>
        </div>
        <p className="text-sm text-[var(--color-ink-muted)] tabular-nums">
          {t("account.ownedWarehousesQuota", {
            used: ownedWarehousesCount,
            limit: ownedWarehousesLimit,
          })}
        </p>
        <Link
          href={`/${locale}/pricing`}
          className="inline-flex min-h-9 items-center text-xs font-medium text-[var(--color-accent-text)] hover:underline"
        >
          {t("account.pricingLink")}
        </Link>
      </section>

      <div className="flex justify-end">
        <Button
          variant="danger"
          onClick={() => {
            startTransition(async () => {
              await signOutAction(locale);
            });
          }}
        >
          {t("shell.signOut")}
        </Button>
      </div>

      <Toast
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
        closeLabel={t("common.close")}
      />
    </main>
  );
}
