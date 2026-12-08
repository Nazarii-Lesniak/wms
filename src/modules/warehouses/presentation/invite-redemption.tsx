"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { AuthCard, Button, ErrorAlert, StatusBadge } from "@/shared/ui";
import type { OperationalRole } from "../domain";
import {
  redeemPendingInvitationAction,
  switchAccountForInviteAction,
  type WarehouseActionState,
} from "./onboarding-actions";

export interface InviteRedemptionClientProps {
  readonly locale: string;
  readonly token: string;
  readonly valid: boolean;
  readonly warehouseId?: string;
  readonly warehouseName?: string;
  readonly grantedRoles?: readonly OperationalRole[];
  readonly expiresAtIso?: string;
  readonly alreadyMember?: boolean;
  readonly signedInUserEmail?: string | null;
}

export function InviteRedemptionClient({
  locale,
  token,
  valid,
  warehouseId,
  warehouseName,
  grantedRoles = [],
  expiresAtIso,
  alreadyMember = false,
  signedInUserEmail = null,
}: InviteRedemptionClientProps) {
  const t = useTranslations();
  const [state, setState] = useState<WarehouseActionState>({ ok: true });
  const [isPending, startTransition] = useTransition();

  const otherLocale = locale === "uk" ? "en" : "uk";

  const localeSwitch = (
    <Link
      href={`/${otherLocale}/invite/${encodeURIComponent(token)}`}
      className="inline-flex min-h-9 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
    >
      {otherLocale.toUpperCase()}
    </Link>
  );

  if (!valid) {
    return (
      <AuthCard title={t("invite.invalidTitle")} headerAction={localeSwitch}>
        <ErrorAlert variant="error" message={t("invite.invalidDescription")} />
        <Link
          href={`/${locale}`}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)]"
        >
          {t("invite.goToDashboard")}
        </Link>
      </AuthCard>
    );
  }

  if (alreadyMember && warehouseId) {
    return (
      <AuthCard title={t("invite.alreadyMemberTitle")} headerAction={localeSwitch}>
        <ErrorAlert variant="info" message={t("invite.alreadyMemberDescription")} />
        <Link
          href={`/${locale}/w/${warehouseId}`}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)]"
        >
          {t("invite.openWarehouse")}
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={t("invite.title")}
      subtitle={`${t("invite.invitedTo")}: ${warehouseName ?? ""}`}
      headerAction={localeSwitch}
    >
      {state.errorKey ? <ErrorAlert variant="error" message={t(state.errorKey)} /> : null}

      <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3.5">
        <p className="text-xs font-medium text-[var(--color-ink-muted)]">
          {t("invite.grantedRolesLabel")}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {grantedRoles.map((role) => (
            <StatusBadge key={role} variant="info">
              {t(`roles.${role}`)}
            </StatusBadge>
          ))}
        </div>
        {expiresAtIso ? (
          <p className="text-xs text-[var(--color-ink-muted)]">
            {t("invite.expiresLabel")}: {new Date(expiresAtIso).toLocaleDateString(locale)}
          </p>
        ) : null}
      </div>

      {signedInUserEmail ? (
        <div className="space-y-3">
          <p className="text-xs text-[var(--color-ink-muted)]">{signedInUserEmail}</p>
          <Button
            fullWidth
            pending={isPending}
            pendingLabel={t("common.loading")}
            onClick={() => {
              startTransition(async () => {
                const result = await redeemPendingInvitationAction({ locale, token });
                if (result) {
                  setState(result);
                }
              });
            }}
          >
            {t("invite.joinButton")}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            disabled={isPending}
            onClick={() => {
              startTransition(async () => {
                await switchAccountForInviteAction({ locale, token });
              });
            }}
          >
            {t("invite.switchAccount")}
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <Link
            href={`/${locale}/sign-in?invite=${encodeURIComponent(token)}`}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)]"
          >
            {t("invite.signInToJoin")}
          </Link>
          <Link
            href={`/${locale}/sign-up?invite=${encodeURIComponent(token)}`}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("invite.createAccountToJoin")}
          </Link>
        </div>
      )}
    </AuthCard>
  );
}
