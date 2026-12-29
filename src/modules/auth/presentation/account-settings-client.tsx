"use client";

import { Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useEffect, useState, useTransition } from "react";
import {
  Button,
  ErrorAlert,
  SettingsSectionCard,
  StatusBadge,
  TextField,
  Toast,
} from "@/shared/ui";
import { RackLoopLogo } from "@/shared/ui/rackloop-logo";
import {
  type AuthActionState,
  signOutAction,
  updatePasswordAction,
  updateProfileAction,
} from "./actions";

export interface AccountSettingsClientProps {
  readonly locale: string;
  readonly mode?: "embedded" | "standalone";
  readonly warehouseId?: string;
  readonly email: string;
  readonly initialDisplayName: string;
  readonly initialUsername: string;
  readonly hasCredentialProvider: boolean;
  readonly hasGoogleProvider: boolean;
  readonly ownedWarehousesCount: number;
  readonly ownedWarehousesLimit: number;
  readonly backHref?: string;
  readonly initialOAuthErrorKey?: string | null;
}

export function AccountSettingsClient({
  locale,
  mode = "standalone",
  warehouseId,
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
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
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

  useEffect(() => {
    setMounted(true);
  }, []);

  const isEmbedded = mode === "embedded" && Boolean(warehouseId);
  const callbackPath = isEmbedded ? `/${locale}/w/${warehouseId}/account` : `/${locale}/account`;
  const otherLocale = locale === "uk" ? "en" : "uk";
  const otherLocaleHref = isEmbedded
    ? `/${otherLocale}/w/${warehouseId}/account`
    : `/${otherLocale}/account`;
  const isDark = mounted && resolvedTheme === "dark";

  function handleProfileSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateProfileAction({ displayName, username });
      setProfileState(result);
      if (result.ok) {
        setToastMessage(t("account.profileSaved"));
        router.refresh();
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

  const content = (
    <div
      className={
        isEmbedded ? "max-w-3xl space-y-6" : "mx-auto w-full max-w-2xl space-y-6 px-4 py-8"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          {!isEmbedded ? <RackLoopLogo variant="static" size="sm" showWordmark /> : null}
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
            {t("account.title")}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{email}</p>
        </div>
        {!isEmbedded && backHref ? (
          <Link
            href={backHref}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3.5 text-sm font-medium text-[var(--color-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)]"
          >
            {t("account.backToOnboarding")}
          </Link>
        ) : null}
      </div>

      <form onSubmit={handleProfileSubmit} noValidate>
        <SettingsSectionCard
          title={t("account.profileSection")}
          description={t("account.profileDescription")}
          footerGuidance={t("account.profileFooterGuidance")}
          footerAction={
            <Button type="submit" pending={isPending} pendingLabel={t("common.saving")}>
              {t("common.save")}
            </Button>
          }
        >
          {profileState.errorKey ? (
            <ErrorAlert variant="error" message={t(profileState.errorKey)} />
          ) : null}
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
        </SettingsSectionCard>
      </form>

      <SettingsSectionCard
        title={t("account.appearanceSection")}
        description={t("account.appearanceDescription")}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <p className="text-sm font-medium text-[var(--color-ink)]">{t("common.theme")}</p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant={!isDark ? "primary" : "secondary"}
                onClick={() => setTheme("light")}
                className="flex-1"
              >
                <Sun className="h-4 w-4" aria-hidden="true" />
                <span>{t("account.themeLight")}</span>
              </Button>
              <Button
                type="button"
                variant={isDark ? "primary" : "secondary"}
                onClick={() => setTheme("dark")}
                className="flex-1"
              >
                <Moon className="h-4 w-4" aria-hidden="true" />
                <span>{t("account.themeDark")}</span>
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-[var(--color-ink)]">{t("common.language")}</p>
            <div className="flex gap-2">
              <Link
                href={locale === "uk" ? callbackPath : otherLocaleHref}
                aria-current={locale === "uk" ? "page" : undefined}
                className={`inline-flex min-h-11 flex-1 items-center justify-center rounded-[var(--radius-md)] border px-3 text-sm font-medium transition-colors motion-reduce:transition-none ${
                  locale === "uk"
                    ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                }`}
              >
                Українська (UK)
              </Link>
              <Link
                href={locale === "en" ? callbackPath : otherLocaleHref}
                aria-current={locale === "en" ? "page" : undefined}
                className={`inline-flex min-h-11 flex-1 items-center justify-center rounded-[var(--radius-md)] border px-3 text-sm font-medium transition-colors motion-reduce:transition-none ${
                  locale === "en"
                    ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                }`}
              >
                English (EN)
              </Link>
            </div>
          </div>
        </div>
      </SettingsSectionCard>

      <form onSubmit={handlePasswordSubmit} noValidate>
        <SettingsSectionCard
          title={t("account.securitySection")}
          description={t("account.securityDescription")}
          footerGuidance={t("auth.passwordHint")}
          footerAction={
            <Button type="submit" pending={isPending} pendingLabel={t("common.saving")}>
              {credentialLinked
                ? t("account.changePasswordButton")
                : t("account.setPasswordButton")}
            </Button>
          }
        >
          {passwordState.errorKey ? (
            <ErrorAlert variant="error" message={t(passwordState.errorKey)} />
          ) : null}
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
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            error={
              passwordState.fieldErrors?.newPassword?.[0]
                ? t(passwordState.fieldErrors.newPassword[0])
                : undefined
            }
            passwordToggleLabels={{ show: t("common.show"), hide: t("common.hide") }}
          />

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
                type="button"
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
                          callbackURL: callbackPath,
                          errorCallbackURL: callbackPath,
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
        </SettingsSectionCard>
      </form>

      <SettingsSectionCard
        title={t("account.quotasSection")}
        description={t("account.quotasDescription")}
        footerGuidance={
          <span className="tabular-nums">
            {t("account.ownedWarehousesQuota", {
              used: ownedWarehousesCount,
              limit: ownedWarehousesLimit,
            })}
          </span>
        }
        footerAction={
          <Link
            href={`/${locale}/pricing`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 text-xs font-medium text-[var(--color-accent-text)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)]"
          >
            {t("account.pricingLink")}
          </Link>
        }
      >
        <div>
          <StatusBadge variant="info">{t("common.freeTier")}</StatusBadge>
        </div>
      </SettingsSectionCard>

      {!isEmbedded ? (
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
      ) : null}

      <Toast
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
        closeLabel={t("common.close")}
      />
    </div>
  );

  return isEmbedded ? content : <main>{content}</main>;
}
