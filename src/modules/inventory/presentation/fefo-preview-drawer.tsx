"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import {
  DataTable,
  EmptyState,
  FormDialog,
  PageSkeleton,
  SelectField,
  StatusBadge,
  TextField,
} from "@/shared/ui";
import {
  ALLOCATION_MODES,
  type AllocationMode,
  type AllocationSlice,
  type ExcludedAllocationLot,
  type FefoFifoSelectionOutcome,
} from "../domain";
import { previewFefoFifoAllocationAction } from "./actions";
import type { InventorySelectItem } from "./types";

export interface FefoPreviewDrawerProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly locale: string;
  readonly warehouseId: string;
  readonly skus: readonly InventorySelectItem[];
  readonly batches?: readonly InventorySelectItem[];
  readonly binLabels?: Readonly<Record<string, string>>;
  readonly initialOutcome?: FefoFifoSelectionOutcome | null;
  readonly initialExcludedReasons?: readonly ExcludedAllocationLot[];
  readonly initialError?: string | null;
  readonly initialFieldErrors?: Readonly<Record<string, readonly string[]>>;
}

export function FefoPreviewDrawer({
  open,
  onOpenChange,
  locale,
  warehouseId,
  skus,
  batches = [],
  binLabels = {},
  initialOutcome = null,
  initialExcludedReasons = [],
  initialError = null,
  initialFieldErrors = {},
}: FefoPreviewDrawerProps) {
  const t = useTranslations();

  const [skuId, setSkuId] = useState(skus[0]?.id ?? "");
  const [quantity, setQuantity] = useState("1");
  const [mode, setMode] = useState<AllocationMode>("all_or_nothing");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [fieldErrors, setFieldErrors] =
    useState<Readonly<Record<string, readonly string[]>>>(initialFieldErrors);
  const [outcome, setOutcome] = useState<FefoFifoSelectionOutcome | null>(initialOutcome);
  const [excludedReasonsOnError, setExcludedReasonsOnError] =
    useState<readonly ExcludedAllocationLot[]>(initialExcludedReasons);

  const batchById = new Map<string, InventorySelectItem>();
  for (const batch of batches) {
    batchById.set(batch.id, batch);
  }

  async function handleSimulate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrorMessage(null);
    setFieldErrors({});
    setExcludedReasonsOnError([]);
    try {
      const result = await previewFefoFifoAllocationAction({
        locale,
        warehouseId,
        input: {
          skuId,
          quantity: Number(quantity),
          mode,
        },
      });
      if (!result.ok) {
        setOutcome(null);
        setExcludedReasonsOnError(result.excludedReasons ?? []);
        setErrorMessage(
          result.errorKey ? t(result.errorKey, result.errorParams) : t("errors.INTERNAL_ERROR"),
        );
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      setOutcome(result.data ?? null);
      setExcludedReasonsOnError([]);
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("inventory.dialogs.fefoPreviewTitle")}
      errorMessage={errorMessage}
      cancelLabel={t("common.close")}
      submitLabel={t("inventory.actions.runSimulation")}
      pendingLabel={t("common.loading")}
      pending={pending}
      onSubmit={handleSimulate}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField
          label={t("inventory.fields.sku")}
          value={skuId}
          onChange={(e) => setSkuId(e.target.value)}
          options={skus.map((s) => ({ value: s.id, label: s.label }))}
          error={fieldErrors.skuId?.[0]}
        />
        <TextField
          label={t("inventory.fields.quantity")}
          type="number"
          min={1}
          step={1}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          error={fieldErrors.quantity?.[0]}
        />
        <SelectField
          label={t("inventory.fields.allocationMode")}
          value={mode}
          onChange={(e) => setMode(e.target.value as AllocationMode)}
          options={ALLOCATION_MODES.map((m) => ({
            value: m,
            label: t(`inventory.allocationModes.${m}`),
          }))}
        />
      </div>

      {pending ? (
        <PageSkeleton variant="table" loadingLabel={t("common.loading")} />
      ) : outcome || excludedReasonsOnError.length > 0 ? (
        <div className="space-y-3 pt-2">
          {outcome ? (
            <>
              <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums text-[var(--color-ink-muted)]">
                <span>
                  {t("inventory.fields.allocated")}:{" "}
                  <strong className="text-[var(--color-ink)]">{outcome.allocatedQuantity}</strong>
                </span>
                <span>
                  {t("inventory.preview.shortfallLabel", { shortfall: outcome.shortfall })}
                </span>
              </div>

              <DataTable<AllocationSlice>
                rows={outcome.slices}
                getRowKey={(row) => `${row.binId}:${row.batchId ?? "none"}:${row.qualityStatus}`}
                columns={[
                  {
                    key: "bin",
                    header: t("inventory.fields.bin"),
                    renderCell: (row) => binLabels[row.binId] ?? row.binId,
                  },
                  {
                    key: "batch",
                    header: t("inventory.fields.batch"),
                    renderCell: (row) =>
                      row.batchId ? (batchById.get(row.batchId)?.label ?? "—") : "—",
                  },
                  {
                    key: "expiry",
                    header: t("inventory.fields.expiry"),
                    renderCell: (row) =>
                      row.batchId ? (batchById.get(row.batchId)?.expiryDate ?? "—") : "—",
                  },
                  {
                    key: "quality",
                    header: t("inventory.fields.qualityStatus"),
                    renderCell: (row) => (
                      <StatusBadge variant="success">
                        {t(`inventory.qualityStatuses.${row.qualityStatus}`)}
                      </StatusBadge>
                    ),
                  },
                  {
                    key: "quantity",
                    header: t("inventory.fields.quantity"),
                    align: "right",
                    renderCell: (row) => <span className="tabular-nums">{row.quantity}</span>,
                  },
                ]}
                renderMobileCard={(row) => {
                  const batch = row.batchId ? batchById.get(row.batchId) : undefined;
                  return (
                    <div className="space-y-1 text-sm">
                      <div className="flex items-center justify-between">
                        <span>{binLabels[row.binId] ?? row.binId}</span>
                        <span className="font-semibold tabular-nums">{row.quantity}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-ink-muted)]">
                        <span>
                          {t("inventory.fields.batch")}: {batch?.label ?? "—"}
                        </span>
                        <span>
                          {t("inventory.fields.expiry")}: {batch?.expiryDate ?? "—"}
                        </span>
                        <StatusBadge variant="success">
                          {t(`inventory.qualityStatuses.${row.qualityStatus}`)}
                        </StatusBadge>
                      </div>
                    </div>
                  );
                }}
                emptyState={
                  <EmptyState
                    title={t("inventory.emptyStates.previewEmptyTitle")}
                    description={t("inventory.emptyStates.previewEmptyDescription")}
                  />
                }
              />
            </>
          ) : null}

          {(outcome ? outcome.excludedReasons : excludedReasonsOnError).length > 0 ? (
            <DataTable<ExcludedAllocationLot>
              rows={outcome ? outcome.excludedReasons : excludedReasonsOnError}
              getRowKey={(row) => `${row.binId}:${row.batchId ?? "none"}:${row.reason}`}
              columns={[
                {
                  key: "bin",
                  header: t("inventory.fields.bin"),
                  renderCell: (row) => binLabels[row.binId] ?? row.binId,
                },
                {
                  key: "batch",
                  header: t("inventory.fields.batch"),
                  renderCell: (row) =>
                    row.batchId ? (batchById.get(row.batchId)?.label ?? "—") : "—",
                },
                {
                  key: "reason",
                  header: t("inventory.fields.reasonCode"),
                  renderCell: (row) => (
                    <StatusBadge variant="warning">
                      {t(`inventory.exclusionReasons.${row.reason}`)}
                    </StatusBadge>
                  ),
                },
              ]}
              renderMobileCard={(row) => (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span>
                    {binLabels[row.binId] ?? row.binId} (
                    {row.batchId ? (batchById.get(row.batchId)?.label ?? "—") : "—"})
                  </span>
                  <StatusBadge variant="warning">
                    {t(`inventory.exclusionReasons.${row.reason}`)}
                  </StatusBadge>
                </div>
              )}
              emptyState={null}
            />
          ) : null}
        </div>
      ) : null}
    </FormDialog>
  );
}
