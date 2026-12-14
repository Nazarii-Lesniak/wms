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
  readonly binLabels?: Readonly<Record<string, string>>;
  readonly initialOutcome?: FefoFifoSelectionOutcome | null;
  readonly initialError?: string | null;
}

export function FefoPreviewDrawer({
  open,
  onOpenChange,
  locale,
  warehouseId,
  skus,
  binLabels = {},
  initialOutcome = null,
  initialError = null,
}: FefoPreviewDrawerProps) {
  const t = useTranslations();

  const [skuId, setSkuId] = useState(skus[0]?.id ?? "");
  const [quantity, setQuantity] = useState("1");
  const [mode, setMode] = useState<AllocationMode>("all_or_nothing");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [outcome, setOutcome] = useState<FefoFifoSelectionOutcome | null>(initialOutcome);

  async function handleSimulate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrorMessage(null);
    try {
      const result = await previewFefoFifoAllocationAction({
        locale,
        warehouseId,
        input: {
          skuId,
          quantity: Number.parseInt(quantity, 10),
          mode,
        },
      });
      if (!result.ok) {
        setOutcome(null);
        setErrorMessage(
          result.errorKey ? t(result.errorKey, result.errorParams) : t("errors.INTERNAL_ERROR"),
        );
        return;
      }
      setOutcome(result.data ?? null);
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
        />
        <TextField
          label={t("inventory.fields.quantity")}
          type="number"
          min={1}
          step={1}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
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
        <PageSkeleton variant="table" />
      ) : outcome ? (
        <div className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums text-[var(--color-ink-muted)]">
            <span>
              {t("inventory.fields.allocated")}:{" "}
              <strong className="text-[var(--color-ink)]">{outcome.allocatedQuantity}</strong>
            </span>
            <span>
              Shortfall: <strong className="text-[var(--color-ink)]">{outcome.shortfall}</strong>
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
                renderCell: (row) => row.batchId ?? "—",
              },
              {
                key: "quantity",
                header: t("inventory.fields.quantity"),
                align: "right",
                renderCell: (row) => <span className="tabular-nums">{row.quantity}</span>,
              },
            ]}
            renderMobileCard={(row) => (
              <div className="flex items-center justify-between text-sm">
                <span>{binLabels[row.binId] ?? row.binId}</span>
                <span className="font-semibold tabular-nums">{row.quantity}</span>
              </div>
            )}
            emptyState={
              <EmptyState
                title={t("inventory.emptyStates.previewEmptyTitle")}
                description={t("inventory.emptyStates.previewEmptyDescription")}
              />
            }
          />

          {outcome.excludedReasons.length > 0 ? (
            <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] p-3">
              {outcome.excludedReasons.map((excluded) => (
                <div
                  key={`${excluded.binId}:${excluded.batchId ?? "none"}:${excluded.reason}`}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span>{binLabels[excluded.binId] ?? excluded.binId}</span>
                  <StatusBadge variant="warning">{excluded.reason}</StatusBadge>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </FormDialog>
  );
}
