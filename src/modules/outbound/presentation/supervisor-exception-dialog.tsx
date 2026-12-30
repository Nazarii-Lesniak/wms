"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  CheckboxField,
  DataTable,
  FormDialog,
  SelectField,
  TextAreaField,
  TextField,
} from "@/shared/ui";
import type { OutboundOrderDirectoryItem } from "../application/types";
import {
  OUTBOUND_CANCEL_REASON_CODES,
  type OutboundHoldResolutionAction,
  SUPERVISOR_HOLD_RESOLUTION_REASON_CODES,
} from "../domain";
import {
  cancelOutboundOrderAction,
  reassignCartPutbackTaskAction,
  reclaimOutboundTaskAction,
  resolveOutboundSupervisorHoldAction,
} from "./actions";
import { mapOutboundActionError } from "./outbound-error-mapper";

const PUTAWAY_RECLAIM_REASON_CODES = [
  "worker_off_shift",
  "lost_device",
  "role_changed",
  "stalled_cart",
  "other",
] as const;

export type SupervisorDialogMode =
  | OutboundHoldResolutionAction
  | "post_pick_cancel"
  | "reclaim_pick_task"
  | "reassign_cart_putback";

export interface SupervisorExceptionDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly warehouseId: string;
  readonly order: OutboundOrderDirectoryItem | null;
  readonly quarantineBins?: readonly { readonly id: string; readonly code: string }[];
  readonly activeTasks?: readonly { readonly id: string; readonly label: string }[];
  readonly freeWorkers?: readonly { readonly id: string; readonly label: string }[];
  readonly affectedLines?: readonly {
    readonly id: string;
    readonly skuCode: string;
    readonly quantity: number;
    readonly status: string;
  }[];
  readonly initialMode?: SupervisorDialogMode;
  readonly onResolved: () => void;
}

const MODES: readonly SupervisorDialogMode[] = [
  "reallocated_resumed",
  "approved_short_ship",
  "cancelled",
  "post_pick_cancel",
  "reclaim_pick_task",
  "reassign_cart_putback",
];

const RECLAIM_MODES = ["release_open", "cart_recovery", "post_pick_cancel"] as const;

const EMPTY_QUARANTINE_BINS: readonly { readonly id: string; readonly code: string }[] = [];
const EMPTY_ACTIVE_TASKS: readonly { readonly id: string; readonly label: string }[] = [];
const EMPTY_FREE_WORKERS: readonly { readonly id: string; readonly label: string }[] = [];
const EMPTY_AFFECTED_LINES: readonly {
  readonly id: string;
  readonly skuCode: string;
  readonly quantity: number;
  readonly status: string;
}[] = [];

export function SupervisorExceptionDialog({
  open,
  onOpenChange,
  warehouseId,
  order,
  quarantineBins = EMPTY_QUARANTINE_BINS,
  activeTasks = EMPTY_ACTIVE_TASKS,
  freeWorkers = EMPTY_FREE_WORKERS,
  affectedLines = EMPTY_AFFECTED_LINES,
  initialMode = "reallocated_resumed",
  onResolved,
}: SupervisorExceptionDialogProps) {
  const t = useTranslations("outbound");
  const tTasks = useTranslations("tasks");
  const [mode, setMode] = useState<SupervisorDialogMode>(initialMode);
  const [reclaimMode, setReclaimMode] = useState<
    "release_open" | "cart_recovery" | "post_pick_cancel"
  >("cart_recovery");
  const [reasonCode, setReasonCode] = useState<string>(
    SUPERVISOR_HOLD_RESOLUTION_REASON_CODES[0] ?? "bin_unfrozen_resumed",
  );
  const [reclaimReasonCode, setReclaimReasonCode] = useState<string>(
    PUTAWAY_RECLAIM_REASON_CODES[0] ?? "worker_off_shift",
  );
  const [cancelReasonCode, setCancelReasonCode] = useState<string>(
    OUTBOUND_CANCEL_REASON_CODES[0] ?? "customer_cancelled",
  );
  const [quarantineBinId, setQuarantineBinId] = useState<string>(quarantineBins[0]?.id ?? "");
  const [reasonExplanation, setReasonExplanation] = useState("");
  const [taskId, setTaskId] = useState(activeTasks[0]?.id ?? "");
  const [targetWorkerId, setTargetWorkerId] = useState(freeWorkers[0]?.id ?? "");
  const [confirmCartReassignment, setConfirmCartReassignment] = useState(false);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadedTasks, setLoadedTasks] = useState<
    readonly { readonly id: string; readonly label: string }[]
  >([]);
  const [loadedLines, setLoadedLines] = useState<
    readonly {
      readonly id: string;
      readonly skuCode: string;
      readonly quantity: number;
      readonly status: string;
    }[]
  >([]);

  const effectiveActiveTasks = activeTasks.length > 0 ? activeTasks : loadedTasks;
  const effectiveAffectedLines = affectedLines.length > 0 ? affectedLines : loadedLines;

  const orderId = order?.id ?? null;
  const orderHoldKind = order?.holdKind ?? null;
  const orderStatus = order?.status ?? "";
  const firstQuarantineBinId = quarantineBins[0]?.id ?? "";
  const firstActiveTaskId = activeTasks[0]?.id ?? "";
  const firstFreeWorkerId = freeWorkers[0]?.id ?? "";

  useEffect(() => {
    if (!open || !orderId) {
      setLoadedTasks([]);
      setLoadedLines([]);
      return;
    }
    if (activeTasks.length > 0 && affectedLines.length > 0) {
      return;
    }
    setLoadedTasks([]);
    setLoadedLines([]);
    let cancelled = false;
    void fetch(`/api/w/${warehouseId}/outbound/orders/${orderId}`, { cache: "no-store" })
      .then(async (response) => {
        if (response.status < 200 || response.status >= 300) return;
        const payload = (await response.json()) as {
          readonly lines?: readonly {
            readonly id: string;
            readonly skuCode: string;
            readonly requestedQuantity: number;
          }[];
          readonly discrepancies?: readonly {
            readonly id: string;
            readonly outboundOrderLineId: string;
            readonly discrepancyKind: string;
            readonly quantity: number;
            readonly resolvedAt: string | null;
          }[];
          readonly tasks?: readonly {
            readonly id: string;
            readonly taskType: string;
            readonly status: string;
          }[];
        };
        if (cancelled) return;
        const nextTasks = (payload.tasks ?? [])
          .filter((task) => task.status === "in_progress" || task.status === "bound_pending")
          .map((task) => ({
            id: task.id,
            label: `${task.taskType} (${task.status}) · ${task.id.slice(0, 8)}`,
          }));
        setLoadedTasks(nextTasks);
        const firstTask = nextTasks[0];
        if (firstTask && activeTasks.length === 0) {
          setTaskId((prev) => prev || firstTask.id);
        }
        const lineById = new Map((payload.lines ?? []).map((line) => [line.id, line]));
        const openDiscrepancies = (payload.discrepancies ?? []).filter((d) => !d.resolvedAt);
        const nextLines =
          openDiscrepancies.length > 0
            ? openDiscrepancies.map((d) => ({
                id: d.id,
                skuCode: lineById.get(d.outboundOrderLineId)?.skuCode ?? d.outboundOrderLineId,
                quantity: d.quantity,
                status: d.discrepancyKind,
              }))
            : (payload.lines ?? []).map((line) => ({
                id: line.id,
                skuCode: line.skuCode,
                quantity: line.requestedQuantity,
                status: orderHoldKind ?? orderStatus,
              }));
        setLoadedLines(nextLines);
      })
      .catch(() => {
        // Non-blocking fallback to manual entry if detail fetch fails.
      });
    return () => {
      cancelled = true;
    };
  }, [
    open,
    orderId,
    orderHoldKind,
    orderStatus,
    warehouseId,
    activeTasks.length,
    affectedLines.length,
  ]);

  const orderHoldKindRef = useRef(orderHoldKind);
  orderHoldKindRef.current = orderHoldKind;
  const firstQuarantineBinIdRef = useRef(firstQuarantineBinId);
  firstQuarantineBinIdRef.current = firstQuarantineBinId;
  const firstActiveTaskIdRef = useRef(firstActiveTaskId);
  firstActiveTaskIdRef.current = firstActiveTaskId;
  const firstFreeWorkerIdRef = useRef(firstFreeWorkerId);
  firstFreeWorkerIdRef.current = firstFreeWorkerId;

  useEffect(() => {
    if (!open || !orderId) return;
    const defaultMode: SupervisorDialogMode = orderHoldKindRef.current
      ? initialMode
      : "post_pick_cancel";
    setMode(defaultMode);
    setReclaimMode("cart_recovery");
    setReasonCode(SUPERVISOR_HOLD_RESOLUTION_REASON_CODES[0] ?? "bin_unfrozen_resumed");
    setReclaimReasonCode(PUTAWAY_RECLAIM_REASON_CODES[0] ?? "worker_off_shift");
    setCancelReasonCode(OUTBOUND_CANCEL_REASON_CODES[0] ?? "customer_cancelled");
    setQuarantineBinId(firstQuarantineBinIdRef.current);
    setReasonExplanation("");
    setTaskId(firstActiveTaskIdRef.current);
    setTargetWorkerId(firstFreeWorkerIdRef.current);
    setConfirmCartReassignment(false);
    setErrorMessage(null);
  }, [open, orderId, initialMode]);

  useEffect(() => {
    if (!open || !firstQuarantineBinId) return;
    setQuarantineBinId((previous) => previous || firstQuarantineBinId);
  }, [open, firstQuarantineBinId]);

  useEffect(() => {
    if (!open || !firstActiveTaskId) return;
    setTaskId((previous) => previous || firstActiveTaskId);
  }, [open, firstActiveTaskId]);

  useEffect(() => {
    if (!open || !firstFreeWorkerId) return;
    setTargetWorkerId((previous) => previous || firstFreeWorkerId);
  }, [open, firstFreeWorkerId]);

  const isPostPickCancel = mode === "post_pick_cancel";
  const isTaskReclaim = mode === "reclaim_pick_task";
  const requiresCartConfirm = mode === "reassign_cart_putback";
  const isHoldResolution = !isPostPickCancel && !isTaskReclaim && !requiresCartConfirm;

  const submitDisabled =
    pending ||
    !order ||
    (isTaskReclaim && taskId.trim().length === 0) ||
    (requiresCartConfirm &&
      (!confirmCartReassignment ||
        taskId.trim().length === 0 ||
        targetWorkerId.trim().length === 0));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order) return;

    setPending(true);
    setErrorMessage(null);
    try {
      if (isPostPickCancel) {
        const result = await cancelOutboundOrderAction(warehouseId, order.id, {
          reasonCode: cancelReasonCode,
          reasonExplanation: reasonExplanation.trim() || null,
        });
        if (!result.ok) {
          setErrorMessage(mapOutboundActionError(t as never, result));
          return;
        }
      } else if (isTaskReclaim) {
        const result = await reclaimOutboundTaskAction(warehouseId, taskId.trim(), {
          mode: reclaimMode,
          reasonCode: reclaimReasonCode,
          reasonExplanation: reasonExplanation.trim() || null,
        });
        if (!result.ok) {
          setErrorMessage(mapOutboundActionError(t as never, result));
          return;
        }
      } else if (requiresCartConfirm) {
        const result = await reassignCartPutbackTaskAction(
          warehouseId,
          taskId.trim(),
          targetWorkerId.trim(),
          confirmCartReassignment,
        );
        if (!result.ok) {
          setErrorMessage(mapOutboundActionError(t as never, result));
          return;
        }
      } else {
        const result = await resolveOutboundSupervisorHoldAction(warehouseId, order.id, {
          action: mode,
          reasonCode,
          reasonExplanation: reasonExplanation.trim() || null,
          quarantineBinId: quarantineBinId || null,
          cancelReasonCode: mode === "cancelled" ? cancelReasonCode : null,
        });
        if (!result.ok) {
          setErrorMessage(mapOutboundActionError(t as never, result));
          return;
        }
      }
      onOpenChange(false);
      onResolved();
    } catch {
      setErrorMessage(t("errors.saveFailed"));
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={order ? `${t("supervisor.title")} — ${order.orderNumber}` : t("supervisor.title")}
      description={t("supervisor.description")}
      errorMessage={errorMessage}
      cancelLabel={t("supervisor.cancel")}
      submitLabel={t("supervisor.submit")}
      pending={pending}
      submitDisabled={submitDisabled}
      submitVariant={mode === "cancelled" || mode === "post_pick_cancel" ? "danger" : "primary"}
      onSubmit={handleSubmit}
    >
      <div className="space-y-3" data-testid="supervisor-exception-dialog">
        <SelectField
          label={t("supervisor.modeLabel")}
          value={mode}
          onChange={(event) => {
            setMode(event.target.value as SupervisorDialogMode);
            setConfirmCartReassignment(false);
          }}
          options={MODES.map((item) => ({
            value: item,
            label: t(`supervisor.modes.${item}`),
          }))}
          className="min-h-11"
        />

        {isTaskReclaim ? (
          <SelectField
            label={t("supervisor.reclaimModeLabel")}
            value={reclaimMode}
            onChange={(event) =>
              setReclaimMode(
                event.target.value as "release_open" | "cart_recovery" | "post_pick_cancel",
              )
            }
            options={RECLAIM_MODES.map((item) => ({
              value: item,
              label: t(`supervisor.reclaimModes.${item}`),
            }))}
            className="min-h-11"
          />
        ) : null}

        {effectiveAffectedLines.length > 0 ? (
          <div className="space-y-1">
            <span className="text-xs font-medium text-[var(--color-ink-muted)]">
              {t("supervisor.affectedLinesTitle")}
            </span>
            <DataTable
              rows={effectiveAffectedLines}
              getRowKey={(row) => row.id}
              columns={[
                { key: "sku", header: t("form.skuLabel"), renderCell: (row) => row.skuCode },
                {
                  key: "quantity",
                  header: t("columns.requestedQuantity"),
                  align: "right",
                  renderCell: (row) => <span className="tabular-nums">{row.quantity}</span>,
                },
                { key: "status", header: t("columns.status"), renderCell: (row) => row.status },
              ]}
              renderMobileCard={(row) => (
                <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-border)] p-2 text-xs">
                  <span className="font-mono font-medium">{row.skuCode}</span>
                  <span className="tabular-nums">
                    {row.quantity} · {row.status}
                  </span>
                </div>
              )}
            />
          </div>
        ) : null}

        {isPostPickCancel || mode === "cancelled" ? (
          <SelectField
            label={t("supervisor.cancelReasonCodeLabel")}
            value={cancelReasonCode}
            onChange={(event) => setCancelReasonCode(event.target.value)}
            options={OUTBOUND_CANCEL_REASON_CODES.map((code) => ({
              value: code,
              label: t(`reasonCodes.${code}`),
            }))}
            className="min-h-11"
          />
        ) : null}

        {isHoldResolution ? (
          <SelectField
            label={t("supervisor.reasonCodeLabel")}
            value={reasonCode}
            onChange={(event) => setReasonCode(event.target.value)}
            options={SUPERVISOR_HOLD_RESOLUTION_REASON_CODES.map((code) => ({
              value: code,
              label: t(`reasonCodes.${code}`),
            }))}
            className="min-h-11"
          />
        ) : null}

        {isTaskReclaim ? (
          <SelectField
            label={t("supervisor.reasonCodeLabel")}
            value={reclaimReasonCode}
            onChange={(event) => setReclaimReasonCode(event.target.value)}
            options={PUTAWAY_RECLAIM_REASON_CODES.map((code) => ({
              value: code,
              label: tTasks(`reasons.${code}`),
            }))}
            className="min-h-11"
          />
        ) : null}

        {isHoldResolution && quarantineBins.length > 0 ? (
          <SelectField
            label={t("supervisor.quarantineBinLabel")}
            value={quarantineBinId}
            onChange={(event) => setQuarantineBinId(event.target.value)}
            options={quarantineBins.map((bin) => ({
              value: bin.id,
              label: bin.code,
            }))}
            className="min-h-11"
          />
        ) : null}

        {isTaskReclaim || requiresCartConfirm ? (
          effectiveActiveTasks.length > 0 ? (
            <SelectField
              label={t("supervisor.taskIdLabel")}
              value={taskId}
              onChange={(event) => setTaskId(event.target.value)}
              options={effectiveActiveTasks.map((task) => ({ value: task.id, label: task.label }))}
              className="min-h-11"
            />
          ) : (
            <TextField
              label={t("supervisor.taskIdLabel")}
              value={taskId}
              onChange={(event) => setTaskId(event.target.value)}
              placeholder="0194f0b0-0000-7000-8000-..."
              className="min-h-11"
            />
          )
        ) : null}

        {requiresCartConfirm ? (
          <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-surface)] p-3">
            {freeWorkers.length > 0 ? (
              <SelectField
                label={t("supervisor.targetWorkerLabel")}
                value={targetWorkerId}
                onChange={(event) => setTargetWorkerId(event.target.value)}
                options={freeWorkers.map((worker) => ({ value: worker.id, label: worker.label }))}
                className="min-h-11"
              />
            ) : (
              <TextField
                label={t("supervisor.targetWorkerLabel")}
                value={targetWorkerId}
                onChange={(event) => setTargetWorkerId(event.target.value)}
                placeholder="0194f0b0-0000-7000-8000-..."
                className="min-h-11"
              />
            )}
            <CheckboxField
              label={t("supervisor.confirmCartReassignmentLabel")}
              checked={confirmCartReassignment}
              onCheckedChange={setConfirmCartReassignment}
            />
          </div>
        ) : null}

        <TextAreaField
          label={t("supervisor.notesLabel")}
          value={reasonExplanation}
          onChange={(event) => setReasonExplanation(event.target.value)}
          rows={3}
        />
      </div>
    </FormDialog>
  );
}
