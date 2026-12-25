"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormDialog, SelectField, TextAreaField } from "@/shared/ui";
import { AUDIT_TASK_RECLAIM_REASON_CODES, type AuditTaskReclaimReasonCode } from "../domain";
import { reclaimBlindRecountTaskAction } from "./actions";
import { resolveAuditError } from "./error-mapping";

export function buildReclaimRecountPayload(input: {
  readonly reasonCode: AuditTaskReclaimReasonCode;
  readonly reasonExplanation?: string | null;
}):
  | {
      readonly ok: true;
      readonly payload: {
        readonly reasonCode: AuditTaskReclaimReasonCode;
        readonly reasonExplanation: string | null;
      };
    }
  | { readonly ok: false; readonly messageKey: string; readonly message: string } {
  const trimmed = input.reasonExplanation?.trim() ?? "";
  if (input.reasonCode === "other" && trimmed.length === 0) {
    return {
      ok: false,
      messageKey: "audit.validation.reclaimExplanationRequired",
      message: "Explanation is required when reason code is other.",
    };
  }
  return {
    ok: true,
    payload: {
      reasonCode: input.reasonCode,
      reasonExplanation: trimmed.length > 0 ? trimmed : null,
    },
  };
}

export interface ReclaimRecountDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly warehouseId: string;
  readonly taskId: string;
  readonly binCanonicalAddress: string;
  readonly onSuccess?: () => void;
}

export function ReclaimRecountDialog({
  open,
  onOpenChange,
  warehouseId,
  taskId,
  binCanonicalAddress,
  onSuccess,
}: ReclaimRecountDialogProps) {
  const t = useTranslations();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [reasonCode, setReasonCode] = useState<AuditTaskReclaimReasonCode>("stalled_recount");
  const [reasonExplanation, setReasonExplanation] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    const built = buildReclaimRecountPayload({ reasonCode, reasonExplanation });
    if (!built.ok) {
      setErrorMessage(t(built.messageKey));
      return;
    }

    startTransition(async () => {
      const res = await reclaimBlindRecountTaskAction(warehouseId, taskId, built.payload);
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
      title={`${t("audit.recounts.reclaimButton")} · ${binCanonicalAddress}`}
      description={t("audit.recounts.reclaimDescription")}
      errorMessage={errorMessage}
      cancelLabel={t("audit.common.cancel")}
      submitLabel={t("audit.recounts.reclaimButton")}
      submitVariant="danger"
      pending={isPending}
      onSubmit={handleSubmit}
    >
      <div className="space-y-3">
        <SelectField
          label={t("audit.common.reasonCode")}
          value={reasonCode}
          options={AUDIT_TASK_RECLAIM_REASON_CODES.map((code) => ({
            value: code,
            label: t(`audit.reasons.${code}`),
          }))}
          onChange={(event) => setReasonCode(event.target.value as AuditTaskReclaimReasonCode)}
        />
        <TextAreaField
          label={t("audit.common.explanation", { count: reasonExplanation.length })}
          value={reasonExplanation}
          maxLength={500}
          onChange={(event) => setReasonExplanation(event.target.value)}
        />
      </div>
    </FormDialog>
  );
}
