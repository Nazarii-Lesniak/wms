"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { AuthCard, Button, ErrorAlert, TextField } from "@/shared/ui";
import { type AuthActionState, signInAction } from "./actions";

export interface SignInFormProps {
  readonly locale: string;
  readonly inviteToken?: string | null;
  readonly initialErrorKey?: string | null;
}

export function SignInForm({ locale, inviteToken, initialErrorKey }: SignInFormProps) {
  const t = useTranslations();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<AuthActionState>({
    ok: true,
    errorKey: initialErrorKey ?? undefined,
  });
  const [isPending, startTransition] = useTransition();

  const otherLocale = locale === "uk" ? "en" : "uk";
  const querySuffix = inviteToken ? `?invite=${encodeURIComponent(inviteToken)}` : "";

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await signInAction({
        locale,
        identifier,
        password,
        inviteToken,
      });
      if (result) {
        setState(result);
      }
    });
  }

  function handleGoogleSignIn() {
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

  const identifierErrorKey = state.fieldErrors?.identifier?.[0];
  const passwordErrorKey = state.fieldErrors?.password?.[0];

  return (
    <AuthCard
      title={t("auth.signInTitle")}
      backHref={`/${locale}`}
      backLabel={t("auth.backToHome")}
      headerAction={
        <Link
          href={`/${otherLocale}/sign-in${querySuffix}`}
          className="inline-flex min-h-9 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)]"
        >
          {otherLocale.toUpperCase()}
        </Link>
      }
      footer={
        <span>
          {t("auth.noAccountPrompt")}{" "}
          <Link
            href={`/${locale}/sign-up${querySuffix}`}
            className="font-medium text-[var(--color-accent)] hover:underline"
          >
            {t("auth.createAccountLink")}
          </Link>
        </span>
      }
    >
      {inviteToken ? (
        <ErrorAlert variant="info" message={t("auth.pendingInviteBannerSignIn")} />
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
          label={t("auth.identifierLabel")}
          name="identifier"
          autoComplete="username"
          placeholder={t("auth.identifierPlaceholder")}
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          error={identifierErrorKey ? t(identifierErrorKey) : undefined}
        />
        <TextField
          label={t("auth.passwordLabel")}
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder={t("auth.passwordPlaceholder")}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={passwordErrorKey ? t(passwordErrorKey) : undefined}
          passwordToggleLabels={{ show: t("common.show"), hide: t("common.hide") }}
        />
        <Button type="submit" fullWidth pending={isPending} pendingLabel={t("common.loading")}>
          {t("auth.signInSubmit")}
        </Button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[var(--color-border)]" />
        <span className="mx-3 text-xs uppercase text-[var(--color-ink-muted)]">
          {t("auth.orDivider")}
        </span>
        <div className="flex-grow border-t border-[var(--color-border)]" />
      </div>

      <Button variant="secondary" fullWidth onClick={handleGoogleSignIn} disabled={isPending}>
        {t("auth.continueWithGoogle")}
      </Button>
    </AuthCard>
  );
}
