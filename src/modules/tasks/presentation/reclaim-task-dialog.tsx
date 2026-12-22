"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { ErrorAlert, FormDialog, SelectField, TextField } from "@/shared/ui";
import { PUTAWAY_RECLAIM_REASON_CODES } from "../domain";
import { reclaimOutboundTaskAction, reclaimPutawayTaskAction } from "./actions";

export interface ReclaimTaskDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly warehouseId: string;
  readonly taskId: string | null;
  readonly taskType?: string;
  readonly assignedToName?: string | null;
  readonly cartQuantity?: number;
  readonly onReclaimed?: () => void;
}

export function ReclaimTaskDialog({
  open,
  onOpenChange,
  warehouseId,
  taskId,
  taskType = "putaway",
  assignedToName = null,
  cartQuantity = 0,
  onReclaimed,
}: ReclaimTaskDialogProps) {
  const t = useTranslations("tasks");

  const [reclaimMode, setReclaimMode] = useState<
    "release_open" | "cart_recovery" | "post_pick_cancel"
  >(cartQuantity > 0 ? "cart_recovery" : "release_open");
  const [reasonCode, setReasonCode] = useState("");
  const [reasonExplanation, setReasonExplanation] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (open) {
      setReclaimMode(cartQuantity > 0 ? "cart_recovery" : "release_open");
      setReasonCode("");
      setReasonExplanation("");
      setErrorMessage(null);
      setFieldErrors({});
    }
  }, [open, cartQuantity]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!taskId) {
      return;
    }
    setErrorMessage(null);
    setFieldErrors({});
    setPending(true);
    try {
      const result =
        taskType === "pick"
          ? await reclaimOutboundTaskAction(warehouseId, taskId, {
              mode: reclaimMode,
              reasonCode,
              reasonExplanation: reasonExplanation.trim() || null,
            })
          : await reclaimPutawayTaskAction({
              warehouseId,
              taskId,
              reasonCode,
              reasonExplanation: reasonExplanation.trim() || null,
            });
      if (!result.ok) {
        if ("fieldErrors" in result && result.fieldErrors) {
          const localized: Record<string, string> = {};
          for (const [key] of Object.entries(result.fieldErrors)) {
            localized[key] = t("errors.VALIDATION_ERROR");
          }
          setFieldErrors(localized);
        }
        const errorKey =
          result.errorCode &&
          [
            "UNAUTHORIZED",
            "FORBIDDEN",
            "NOT_FOUND",
            "CONFLICT",
            "RATE_LIMITED",
            "VALIDATION_ERROR",
          ].includes(result.errorCode)
            ? `errors.${result.errorCode}`
            : "errors.GENERIC";
        setErrorMessage(t(errorKey as "errors.GENERIC"));
        return;
      }
      onOpenChange(false);
      onReclaimed?.();
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("reclaimTitle")}
      description={t("reclaimDescription")}
      onSubmit={handleSubmit}
      submitLabel={t("confirmReclaim")}
      pendingLabel={t("reclaiming")}
      cancelLabel={t("cancel")}
      pending={pending}
    >
      <div className="space-y-4">
        <ErrorAlert
          variant="info"
          message={t("reclaimWorkerInfo", {
            worker: assignedToName ?? "—",
            cartQuantity,
          })}
        />
        {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}
        {taskType === "pick" ? (
          <SelectField
            label={t("reclaimTitle")}
            value={reclaimMode}
            onChange={(event) =>
              setReclaimMode(
                event.target.value as "release_open" | "cart_recovery" | "post_pick_cancel",
              )
            }
            options={[
              { value: "release_open", label: t("reclaimModes.release_open") },
              { value: "cart_recovery", label: t("reclaimModes.cart_recovery") },
              { value: "post_pick_cancel", label: t("reclaimModes.post_pick_cancel") },
            ]}
          />
        ) : null}
        <SelectField
          label={t("reclaimReasonLabel")}
          value={reasonCode}
          placeholderOption={t("selectReason")}
          error={fieldErrors.reasonCode}
          onChange={(event) => setReasonCode(event.target.value)}
          options={PUTAWAY_RECLAIM_REASON_CODES.map((code) => ({
            value: code,
            label: t(`reasons.${code}`),
          }))}
        />
        <TextField
          label={t("reasonExplanationLabel")}
          value={reasonExplanation}
          error={fieldErrors.reasonExplanation}
          onChange={(event) => setReasonExplanation(event.target.value)}
        />
      </div>
    </FormDialog>
  );
}
