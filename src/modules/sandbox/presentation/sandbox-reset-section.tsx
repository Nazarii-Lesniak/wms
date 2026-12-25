"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/shared/ui";
import { SandboxResetDialog } from "./sandbox-reset-dialog";

export interface SandboxResetSectionProps {
  readonly warehouseId: string;
  readonly locale: string;
}

export function SandboxResetSection({ warehouseId, locale }: SandboxResetSectionProps) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);

  return (
    <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
      <h2 className="text-base font-semibold text-[var(--color-ink)]">
        {t("sandbox.resetButton")}
      </h2>
      <p className="text-sm text-[var(--color-ink-muted)]">{t("sandbox.resetDialogDescription")}</p>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <RotateCcw className="h-4 w-4" />
        <span>{t("sandbox.resetButton")}</span>
      </Button>
      <SandboxResetDialog
        open={open}
        onOpenChange={setOpen}
        warehouseId={warehouseId}
        locale={locale}
      />
    </section>
  );
}
