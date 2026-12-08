"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { AuthCard, Button, ErrorAlert, TextField } from "@/shared/ui";
import { createCustomWarehouseAction, type WarehouseActionState } from "./onboarding-actions";

export interface OnboardingFormProps {
  readonly locale: string;
  readonly notice?: string | null;
}

export function OnboardingForm({ locale, notice }: OnboardingFormProps) {
  const t = useTranslations();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [timezone, setTimezone] = useState("Europe/Kyiv");
  const [state, setState] = useState<WarehouseActionState>({ ok: true });
  const [isPending, startTransition] = useTransition();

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
        <Link
          href={`/${locale}/account`}
          className="inline-flex min-h-9 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("shell.accountSettings")}
        </Link>
      }
    >
      {notice ? <ErrorAlert variant="info" message={notice} /> : null}
      {state.errorKey ? (
        <ErrorAlert
          variant={state.errorKey.includes("quota") ? "warning" : "error"}
          message={t(state.errorKey)}
        />
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <TextField
          label={t("onboarding.nameLabel")}
          name="name"
          placeholder={t("onboarding.namePlaceholder")}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={state.fieldErrors?.name?.[0] ? t("errors.VALIDATION_ERROR") : undefined}
        />
        <TextField
          label={`${t("onboarding.addressLabel")} (${t("common.optional")})`}
          name="address"
          placeholder={t("onboarding.addressPlaceholder")}
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
        <TextField
          label={t("onboarding.timezoneLabel")}
          name="timezone"
          value={timezone}
          onChange={(event) => setTimezone(event.target.value)}
        />
        <Button type="submit" fullWidth pending={isPending} pendingLabel={t("common.saving")}>
          {t("onboarding.createWarehouseCta")}
        </Button>
      </form>
    </AuthCard>
  );
}
