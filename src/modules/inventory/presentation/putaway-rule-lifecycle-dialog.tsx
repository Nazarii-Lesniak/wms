"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button, ConfirmDialog, ErrorAlert, StatusBadge } from "@/shared/ui";
import type { PutawayRuleDirectoryItem } from "../service";
import { deletePutawayRuleAction, updatePutawayRuleAction } from "./actions";

export type PutawayLifecycleMode = "deactivate" | "reactivate" | "delete";

export interface PutawayRuleLifecycleDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly locale: string;
  readonly warehouseId: string;
  readonly rule: PutawayRuleDirectoryItem;
  readonly mode: PutawayLifecycleMode;
  readonly initialConflictFallback?: boolean;
  readonly onSwitchToDeactivate?: () => void;
  readonly onSuccess: (message: string) => void;
}

export function PutawayRuleLifecycleDialog({
  open,
  onOpenChange,
  locale,
  warehouseId,
  rule,
  mode,
  initialConflictFallback = false,
  onSwitchToDeactivate,
  onSuccess,
}: PutawayRuleLifecycleDialogProps) {
  const t = useTranslations();

  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialConflictFallback ? t("inventory.dialogs.deleteRuleFallbackNotice") : null,
  );
  const [conflictFallback, setConflictFallback] = useState(initialConflictFallback);

  const title =
    mode === "delete"
      ? t("inventory.dialogs.deleteRuleTitle")
      : mode === "deactivate"
        ? t("inventory.dialogs.deactivateRuleTitle")
        : t("inventory.dialogs.reactivateRuleTitle");

  const confirmLabel =
    mode === "delete"
      ? t("inventory.actions.deleteRule")
      : mode === "deactivate"
        ? t("inventory.actions.deactivateRule")
        : t("inventory.actions.reactivateRule");

  async function handleConfirm() {
    setPending(true);
    setErrorMessage(null);
    try {
      if (mode === "delete") {
        const result = await deletePutawayRuleAction({
          locale,
          warehouseId,
          ruleId: rule.id,
        });
        if (!result.ok) {
          const isReferenced = result.errorKey === "inventory.errors.putawayRuleReferenced";
          setConflictFallback(isReferenced);
          setErrorMessage(
            result.errorKey ? t(result.errorKey, result.errorParams) : t("errors.INTERNAL_ERROR"),
          );
          return;
        }
        onOpenChange(false);
        onSuccess(t("inventory.notices.ruleDeleted"));
        return;
      }

      const nextActive = mode === "reactivate";
      const result = await updatePutawayRuleAction({
        locale,
        warehouseId,
        ruleId: rule.id,
        input: { isActive: nextActive },
      });
      if (!result.ok) {
        setErrorMessage(
          result.errorKey ? t(result.errorKey, result.errorParams) : t("errors.INTERNAL_ERROR"),
        );
        return;
      }
      onOpenChange(false);
      onSuccess(
        nextActive
          ? t("inventory.notices.ruleReactivated")
          : t("inventory.notices.ruleDeactivated"),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      confirmLabel={confirmLabel}
      cancelLabel={t("common.cancel")}
      confirmVariant={mode === "delete" ? "danger" : "primary"}
      pending={pending}
      onConfirm={handleConfirm}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusBadge variant={rule.isActive ? "success" : "neutral"}>
            {rule.isActive
              ? t("inventory.statusLabels.active")
              : t("inventory.statusLabels.inactive")}
          </StatusBadge>
          <span className="font-medium">
            {t(`inventory.ruleKinds.${rule.ruleKind}`)} · #{rule.priorityRank}
          </span>
        </div>

        {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

        {mode === "delete" && conflictFallback && onSwitchToDeactivate ? (
          <div className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] p-3">
            <p className="text-xs text-[var(--color-ink-muted)]">
              {t("inventory.dialogs.deleteRuleFallbackNotice")}
            </p>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setErrorMessage(null);
                setConflictFallback(false);
                onSwitchToDeactivate();
              }}
            >
              {t("inventory.actions.deactivateRule")}
            </Button>
          </div>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
