"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useState, useTransition } from "react";
import { AuthCard, Button, ErrorAlert, TextField } from "@/shared/ui";
import { resolveWorkspaceNoticeKey } from "./error-mapping";
import {
  createCustomWarehouseAction,
  signOutFromOnboardingAction,
  type WarehouseActionState,
} from "./onboarding-actions";

export interface OnboardingFormProps {
  readonly locale: string;
  readonly notice?: string | null;
  readonly sandboxSlot?: ReactNode;
}

export function OnboardingForm({ locale, notice, sandboxSlot }: OnboardingFormProps) {
  const t = useTranslations();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [timezone, setTimezone] = useState("Europe/Kyiv");
  const [state, setState] = useState<WarehouseActionState>({ ok: true });
  const [isPending, startTransition] = useTransition();

  const otherLocale = locale === "uk" ? "en" : "uk";
  const noticeKey = resolveWorkspaceNoticeKey(notice);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await createCustomWarehouseAction({
        locale,
        name,
        address,
        timezone,
      });
      if (result) {
        setState(result);
      }
    });
  }

  return (
    <AuthCard
      title={t("onboarding.title")}
      subtitle={t("onboarding.subtitle")}
      headerAction={
        <div className="flex items-center gap-1.5">
          <Link
            href={`/${otherLocale}/onboarding`}
            aria-label={t("common.language")}
            className="inline-flex min-h-9 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {otherLocale.toUpperCase()}
          </Link>
          <Link
            href={`/${locale}/account`}
            className="inline-flex min-h-9 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("shell.accountSettings")}
          </Link>
        </div>
      }
      footer={
        <Button
          variant="ghost"
          disabled={isPending}
          onClick={() => {
            startTransition(async () => {
              await signOutFromOnboardingAction(locale);
            });
          }}
        >
          {t("shell.signOut")}
        </Button>
      }
    >
      {noticeKey ? <ErrorAlert variant="info" message={t(noticeKey)} /> : null}
      {state.errorKey ? (
        <ErrorAlert
          variant={state.errorKey.includes("quota") ? "warning" : "error"}
          message={t(state.errorKey)}
        />
      ) : null}

      {sandboxSlot}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <TextField
          label={t("onboarding.nameLabel")}
          name="name"
          placeholder={t("onboarding.namePlaceholder")}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={state.fieldErrors?.name?.[0] ? t(state.fieldErrors.name[0]) : undefined}
        />
        <TextField
          label={`${t("onboarding.addressLabel")} (${t("common.optional")})`}
          name="address"
          placeholder={t("onboarding.addressPlaceholder")}
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          error={state.fieldErrors?.address?.[0] ? t(state.fieldErrors.address[0]) : undefined}
        />
        <TextField
          label={t("onboarding.timezoneLabel")}
          name="timezone"
          value={timezone}
          onChange={(event) => setTimezone(event.target.value)}
          error={state.fieldErrors?.timezone?.[0] ? t("errors.VALIDATION_ERROR") : undefined}
        />
        <Button type="submit" fullWidth pending={isPending} pendingLabel={t("common.saving")}>
          {t("onboarding.createWarehouseCta")}
        </Button>
      </form>
    </AuthCard>
  );
}
