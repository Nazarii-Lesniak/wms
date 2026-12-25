"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button, FormDialog, SelectField, StatusBadge, TextAreaField } from "@/shared/ui";
import {
  AUDIT_FREEZE_RELEASE_REASON_CODES,
  type AuditFreezeReleaseReasonCode,
  MANUAL_FREEZE_REASON_CODES,
  type ManualFreezeReasonCode,
} from "../domain";
import { layerManualFreezeHoldAction, releaseManualFreezeHoldAction } from "./actions";
import { getFreezeHoldOriginBadgeVariant } from "./audit-badges";
import { resolveAuditError } from "./error-mapping";

export interface BinFreezeHoldItem {
  readonly id: string;
  readonly holdOrigin: string;
  readonly reasonCode: string;
  readonly isActive: boolean;
}

export function hasCoexistingAuditHold(holds: readonly BinFreezeHoldItem[]): boolean {
  return holds.some(
    (hold) =>
      hold.isActive && (hold.holdOrigin === "cycle_count" || hold.holdOrigin === "short_pick"),
  );
}

export function buildLayerManualHoldPayload(input: {
  readonly reasonCode: ManualFreezeReasonCode;
  readonly note?: string | null;
}):
  | {
      readonly ok: true;
      readonly payload: {
        readonly reasonCode: ManualFreezeReasonCode;
        readonly note: string | null;
      };
    }
  | { readonly ok: false; readonly messageKey: string; readonly message: string } {
  const trimmed = input.note?.trim() ?? "";
  if (input.reasonCode === "other" && trimmed.length === 0) {
    return {
      ok: false,
      messageKey: "audit.validation.manualHoldNoteRequired",
      message: "Note is required when reason code is other.",
    };
  }
  return {
    ok: true,
    payload: {
      reasonCode: input.reasonCode,
      note: trimmed.length > 0 ? trimmed : null,
    },
  };
}

export function buildReleaseHoldPayload(input: {
  readonly mode: "manual_only" | "full_unblock";
  readonly releaseReasonCode: AuditFreezeReleaseReasonCode;
  readonly releaseNote?: string | null;
}):
  | {
      readonly ok: true;
      readonly payload: {
        readonly mode: "manual_only" | "full_unblock";
        readonly releaseReasonCode: AuditFreezeReleaseReasonCode;
        readonly releaseNote: string | null;
      };
    }
  | { readonly ok: false; readonly messageKey: string; readonly message: string } {
  const trimmed = input.releaseNote?.trim() ?? "";
  if (input.releaseReasonCode === "other" && trimmed.length === 0) {
    return {
      ok: false,
      messageKey: "audit.validation.releaseHoldNoteRequired",
      message: "Release note is required when release reason code is other.",
    };
  }
  return {
    ok: true,
    payload: {
      mode: input.mode,
      releaseReasonCode: input.releaseReasonCode,
      releaseNote: trimmed.length > 0 ? trimmed : null,
    },
  };
}

export interface FreezeHoldDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly warehouseId: string;
  readonly binId: string;
  readonly binCanonicalAddress: string;
  readonly holds: readonly BinFreezeHoldItem[];
  readonly onSuccess?: () => void;
}

export function FreezeHoldDialog({
  open,
  onOpenChange,
  warehouseId,
  binId,
  binCanonicalAddress,
  holds,
  onSuccess,
}: FreezeHoldDialogProps) {
  const t = useTranslations();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [manualReasonCode, setManualReasonCode] = useState<ManualFreezeReasonCode>(
    "damaged_rack_safety_hazard",
  );
  const [manualNote, setManualNote] = useState("");

  const [releaseMode, setReleaseMode] = useState<"manual_only" | "full_unblock">("manual_only");
  const [releaseReasonCode, setReleaseReasonCode] =
    useState<AuditFreezeReleaseReasonCode>("issue_resolved_repaired");
  const [releaseNote, setReleaseNote] = useState("");

  const activeHolds = holds.filter((hold) => hold.isActive);
  const activeManualHold = activeHolds.find((hold) => hold.holdOrigin === "manual");
  const auditHoldActive = hasCoexistingAuditHold(activeHolds);

  const handleLayerManual = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    const built = buildLayerManualHoldPayload({ reasonCode: manualReasonCode, note: manualNote });
    if (!built.ok) {
      setErrorMessage(t(built.messageKey));
      return;
    }

    startTransition(async () => {
      const res = await layerManualFreezeHoldAction(warehouseId, binId, built.payload);
      if (!res.ok) {
        setErrorMessage(resolveAuditError(res.error).message);
        return;
      }
      onOpenChange(false);
      onSuccess?.();
      router.refresh();
    });
  };

  const handleRelease = (holdId: string) => {
    setErrorMessage(null);
    const built = buildReleaseHoldPayload({
      mode: releaseMode,
      releaseReasonCode,
      releaseNote,
    });
    if (!built.ok) {
      setErrorMessage(t(built.messageKey));
      return;
    }

    startTransition(async () => {
      const res = await releaseManualFreezeHoldAction(warehouseId, binId, holdId, built.payload);
      if (!res.ok) {
        setErrorMessage(resolveAuditError(res.error).message);
        return;
      }
      onOpenChange(false);
      onSuccess?.();
      router.refresh();
    });
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${t("audit.freezeHolds.title")} · ${binCanonicalAddress}`}
      errorMessage={errorMessage}
      cancelLabel={t("audit.common.close")}
      submitLabel={t("audit.freezeHolds.layerManual")}
      pending={isPending}
      submitDisabled={Boolean(activeManualHold)}
      onSubmit={handleLayerManual}
    >
      <div className="space-y-4">
        {activeHolds.length > 0 ? (
          <div className="space-y-2 rounded border border-[var(--color-border)] p-3">
            <p className="text-xs font-semibold uppercase text-[var(--color-ink-muted)]">
              {t("audit.freezeHolds.activeHoldsLabel")}
            </p>
            <div className="flex flex-wrap gap-2">
              {activeHolds.map((hold) => (
                <StatusBadge
                  key={hold.id}
                  variant={getFreezeHoldOriginBadgeVariant(hold.holdOrigin)}
                >
                  {t(`audit.freezeHolds.origins.${hold.holdOrigin}`)}
                </StatusBadge>
              ))}
            </div>
          </div>
        ) : null}

        {!activeManualHold ? (
          <div className="space-y-3">
            <SelectField
              label={t("audit.freezeHolds.manualReasonLabel")}
              value={manualReasonCode}
              options={MANUAL_FREEZE_REASON_CODES.map((code) => ({
                value: code,
                label: t(`audit.reasons.${code}`),
              }))}
              onChange={(event) =>
                setManualReasonCode(event.target.value as ManualFreezeReasonCode)
              }
            />
            <TextAreaField
              label={t("audit.freezeHolds.noteLabel", { count: manualNote.length })}
              value={manualNote}
              maxLength={500}
              onChange={(event) => setManualNote(event.target.value)}
            />
          </div>
        ) : (
          <div className="space-y-3 rounded border border-[var(--color-border)] p-3">
            <SelectField
              label={t("audit.freezeHolds.releaseModeLabel")}
              value={releaseMode}
              options={[
                { value: "manual_only", label: t("audit.freezeHolds.releaseManual") },
                { value: "full_unblock", label: t("audit.freezeHolds.fullUnblock") },
              ]}
              onChange={(event) =>
                setReleaseMode(event.target.value as "manual_only" | "full_unblock")
              }
            />
            {auditHoldActive && releaseMode === "full_unblock" ? (
              <p className="text-xs text-[var(--color-warning)]">
                {t("audit.freezeHolds.fullUnblockBlockedHint")}
              </p>
            ) : null}
            <SelectField
              label={t("audit.freezeHolds.releaseReasonLabel")}
              value={releaseReasonCode}
              options={AUDIT_FREEZE_RELEASE_REASON_CODES.map((code) => ({
                value: code,
                label: t(`audit.reasons.${code}`),
              }))}
              onChange={(event) =>
                setReleaseReasonCode(event.target.value as AuditFreezeReleaseReasonCode)
              }
            />
            <TextAreaField
              label={t("audit.freezeHolds.releaseNoteLabel", { count: releaseNote.length })}
              value={releaseNote}
              maxLength={500}
              onChange={(event) => setReleaseNote(event.target.value)}
            />
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={isPending}
              onClick={() => handleRelease(activeManualHold.id)}
            >
              {releaseMode === "manual_only"
                ? t("audit.freezeHolds.releaseManual")
                : t("audit.freezeHolds.fullUnblock")}
            </Button>
          </div>
        )}
      </div>
    </FormDialog>
  );
}

export interface BinFreezeHoldTriggerProps {
  readonly warehouseId: string;
  readonly binId: string;
  readonly binCanonicalAddress: string;
  readonly holds: readonly BinFreezeHoldItem[];
}

export function BinFreezeHoldTrigger({
  warehouseId,
  binId,
  binCanonicalAddress,
  holds,
}: BinFreezeHoldTriggerProps) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" variant="secondary" className="min-h-11" onClick={() => setOpen(true)}>
        {t("audit.freezeHolds.manageButton")}
      </Button>
      <FreezeHoldDialog
        open={open}
        onOpenChange={setOpen}
        warehouseId={warehouseId}
        binId={binId}
        binCanonicalAddress={binCanonicalAddress}
        holds={holds}
      />
    </>
  );
}
