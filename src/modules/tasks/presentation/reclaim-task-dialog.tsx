"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { FormDialog, SelectField, TextAreaField } from "@/shared/ui";
import { PUTAWAY_RECLAIM_REASON_CODES } from "../domain";
import { reclaimPutawayTaskAction } from "./actions";

export interface ReclaimTaskDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly warehouseId: string;
  readonly taskId: string;
  readonly onSuccess: () => void;
}

export function ReclaimTaskDialog({
  open,
  onOpenChange,
  warehouseId,
  taskId,
  onSuccess,
}: ReclaimTaskDialogProps) {
  const t = useTranslations("tasks");
  const [reasonCode, setReasonCode] = useState<string>(PUTAWAY_RECLAIM_REASON_CODES[0]);
  const [reasonExplanation, setReasonExplanation] = useState("");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await reclaimPutawayTaskAction({
        warehouseId,
        taskId,
        reasonCode,
        reasonExplanation: reasonExplanation.trim() || null,
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage ?? "Failed to reclaim task.");
        return;
      }
      setReasonExplanation("");
      onOpenChange(false);
      onSuccess();
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("reclaim")}
      description="Atomically returns any cart stock to the source zone, releases expected capacity, and re-queues the task."
      errorMessage={errorMessage}
      cancelLabel="Cancel"
      submitLabel={t("reclaim")}
      submitVariant="danger"
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="space-y-4">
        <SelectField
          label="Reclaim Reason Code"
          value={reasonCode}
          onChange={(event) => setReasonCode(event.target.value)}
          options={PUTAWAY_RECLAIM_REASON_CODES.map((code) => ({ value: code, label: code }))}
        />
        {reasonCode === "other" ? (
          <TextAreaField
            label="Explanation"
            value={reasonExplanation}
            onChange={(event) => setReasonExplanation(event.target.value)}
            rows={2}
          />
        ) : null}
      </div>
    </FormDialog>
  );
}
