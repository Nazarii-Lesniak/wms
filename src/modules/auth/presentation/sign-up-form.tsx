"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { AuthCard, Button, ErrorAlert, TextField } from "@/shared/ui";
import { type AuthActionState, signUpAction } from "./actions";

export interface SignUpFormProps {
  readonly locale: string;
  readonly inviteToken?: string | null;
}

export function SignUpForm({ locale, inviteToken }: SignUpFormProps) {
  const t = useTranslations();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [state, setState] = useState<AuthActionState>({ ok: true });
  const [isPending, startTransition] = useTransition();

  const otherLocale = locale === "uk" ? "en" : "uk";
  const querySuffix = inviteToken ? `?invite=${encodeURIComponent(inviteToken)}` : "";

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await signUpAction({
        locale,
        email,
        password,
        confirmPassword,
        inviteToken,
      });
      if (result) {
        setState(result);
      }
    });
  }

  function handleGoogleSignUp() {
    const callbackURL = inviteToken
      ? `/${locale}/invite/${encodeURIComponent(inviteToken)}`
      : `/${locale}`;
    const errorCallbackURL = `/${locale}/sign-in${querySuffix}`;
    startTransition(async () => {
      try {
        const response = await fetch("/api/auth/sign-in/social", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            provider: "google",
            callbackURL,
            errorCallbackURL,
          }),
        });
        if (response.status >= 200 && response.status < 300) {
          const payload = (await response.json()) as { url?: string };
          if (payload.url) {
            window.location.assign(payload.url);
            return;
          }
        }
        setState({ ok: false, errorKey: "errors.INTERNAL_ERROR" });
      } catch {
        setState({ ok: false, errorKey: "errors.INTERNAL_ERROR" });
      }
    });
  }

  const emailError = state.fieldErrors?.email?.[0];
  const passwordError = state.fieldErrors?.password?.[0];
  const confirmPasswordError = state.fieldErrors?.confirmPassword?.[0];

  return (
    <AuthCard
      title={t("auth.signUpTitle")}
      backHref={`/${locale}`}
      backLabel={t("auth.backToHome")}
      headerAction={
        <Link
          href={`/${otherLocale}/sign-up${querySuffix}`}
          className="inline-flex min-h-9 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)]"
        >
          {otherLocale.toUpperCase()}
        </Link>
      }
      footer={
        <span>
          {t("auth.haveAccountPrompt")}{" "}
          <Link
            href={`/${locale}/sign-in${querySuffix}`}
            className="font-medium text-[var(--color-accent)] hover:underline"
          >
            {t("auth.signInLink")}
          </Link>
        </span>
      }
    >
      {inviteToken ? (
        <ErrorAlert variant="info" message={t("auth.pendingInviteBannerSignUp")} />
      ) : null}

      {state.errorKey ? (
        <ErrorAlert
          variant={
            state.errorKey.includes("rate_limited") || state.errorKey.includes("collision")
              ? "warning"
              : "error"
          }
          message={t(state.errorKey)}
        />
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <TextField
          label={t("auth.emailLabel")}
          name="email"
          type="email"
          autoComplete="email"
          placeholder={t("auth.emailPlaceholder")}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={emailError ? t(emailError) : undefined}
        />
        <TextField
          label={t("auth.passwordLabel")}
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder={t("auth.passwordPlaceholder")}
          hint={t("auth.passwordHint")}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={passwordError ? t(passwordError) : undefined}
          passwordToggleLabels={{ show: t("common.show"), hide: t("common.hide") }}
        />
        <TextField
          label={t("auth.confirmPasswordLabel")}
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          placeholder={t("auth.confirmPasswordPlaceholder")}
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          error={confirmPasswordError ? t(confirmPasswordError) : undefined}
          passwordToggleLabels={{ show: t("common.show"), hide: t("common.hide") }}
        />
        <Button type="submit" fullWidth pending={isPending} pendingLabel={t("common.loading")}>
          {t("auth.signUpSubmit")}
        </Button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[var(--color-border)]" />
        <span className="mx-3 text-xs uppercase text-[var(--color-ink-muted)]">
          {t("auth.orDivider")}
        </span>
        <div className="flex-grow border-t border-[var(--color-border)]" />
      </div>

      <Button variant="secondary" fullWidth onClick={handleGoogleSignUp} disabled={isPending}>
        {t("auth.continueWithGoogle")}
      </Button>
    </AuthCard>
  );
}
