"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ErrorAlert } from "./error-alert";

export type SimulatedUpgradeStep = "disclose";

export function reduceSimulatedUpgradeStep(
  _current: SimulatedUpgradeStep,
  _action: "confirm" | "reset",
): SimulatedUpgradeStep {
  return "disclose";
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

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-xl focus:outline-none">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="font-display text-lg font-semibold text-[var(--color-ink)]">
              {t("simulatedUpgrade.titleDisclose")}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t("common.close")}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="mt-4">
            <ErrorAlert variant="info" message={t("simulatedUpgrade.noticeDisclose")} />
          </div>

          <div className="mt-6">
            <Link
              href={(workspaceHref ?? `/${locale}/sign-up`) as Route}
              onClick={() => onOpenChange(false)}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-accent-hover)]"
            >
              {workspaceHref
                ? t("simulatedUpgrade.returnWorkspace")
                : t("simulatedUpgrade.createAccount")}
            </Link>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
