"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "./button";
import { ErrorAlert } from "./error-alert";
import { StatusBadge } from "./status-badge";

export type SimulatedUpgradeStep = "disclose" | "confirmed";

export function reduceSimulatedUpgradeStep(
  _current: SimulatedUpgradeStep,
  action: "confirm" | "reset",
): SimulatedUpgradeStep {
  return action === "confirm" ? "confirmed" : "disclose";
}

export interface SimulatedUpgradeDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly locale: string;
  readonly workspaceHref?: string | null;
}

export function SimulatedUpgradeDialog({
  open,
  onOpenChange,
  locale,
  workspaceHref,
}: SimulatedUpgradeDialogProps) {
  const t = useTranslations();
  const [step, setStep] = useState<SimulatedUpgradeStep>("disclose");

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setStep((current) => reduceSimulatedUpgradeStep(current, "reset"));
    }
    onOpenChange(nextOpen);
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-xl">
          <div className="mb-3 flex items-center justify-between gap-2">
            <StatusBadge variant={step === "disclose" ? "info" : "success"}>
              {step === "disclose"
                ? t("simulatedUpgrade.badgeDisclose")
                : t("simulatedUpgrade.badgeConfirmed")}
            </StatusBadge>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t("common.close")}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <Dialog.Title className="font-display text-lg font-semibold text-[var(--color-ink)]">
            {step === "disclose"
              ? t("simulatedUpgrade.titleDisclose")
              : t("simulatedUpgrade.titleConfirmed")}
          </Dialog.Title>

          <div className="mt-4">
            <ErrorAlert
              variant={step === "disclose" ? "info" : "warning"}
              message={
                step === "disclose"
                  ? t("simulatedUpgrade.noticeDisclose")
                  : t("simulatedUpgrade.noticeConfirmed")
              }
            />
          </div>

          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {step === "disclose" ? (
              <>
                <Button variant="secondary" onClick={() => handleOpenChange(false)}>
                  {t("simulatedUpgrade.cancel")}
                </Button>
                <Button
                  variant="primary"
                  onClick={() =>
                    setStep((current) => reduceSimulatedUpgradeStep(current, "confirm"))
                  }
                >
                  {t("simulatedUpgrade.confirm")}
                </Button>
              </>
            ) : (
              <>
                <Button variant="secondary" onClick={() => handleOpenChange(false)}>
                  {t("simulatedUpgrade.close")}
                </Button>
                <Link
                  href={(workspaceHref ?? `/${locale}/sign-up`) as Route}
                  onClick={() => handleOpenChange(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)]"
                >
                  {workspaceHref
                    ? t("simulatedUpgrade.returnWorkspace")
                    : t("simulatedUpgrade.createAccount")}
                </Link>
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
