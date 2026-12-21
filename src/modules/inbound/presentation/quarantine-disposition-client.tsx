"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import {
  Button,
  DataTable,
  EmptyState,
  ErrorAlert,
  SelectField,
  StatusBadge,
  TextField,
  Toast,
} from "@/shared/ui";
import {
  QUARANTINE_DISPOSITION_ACTIONS,
  QUARANTINE_DISPOSITION_REASON_CODES,
  type QuarantineDispositionAction,
} from "../domain";
import type { QuarantineDispositionDirectoryItem } from "../infrastructure";
import { createQuarantineDispositionAction } from "./actions";

export interface QuarantineStockOption {
  readonly key: string;
  readonly binId: string;
  readonly binAddress: string;
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly batchId: string | null;
  readonly batchNumber?: string | null;
  readonly batchExpiryDate?: string | null;
  readonly isBatchHeld?: boolean;
  readonly isBinFrozen?: boolean;
  readonly qualityStatus: "defect" | "quarantine";
  readonly quantityAvailable: number;
}

export interface QuarantineDispositionClientProps {
  readonly warehouseId: string;
  readonly dispositions: readonly QuarantineDispositionDirectoryItem[];
  readonly quarantineStock: readonly QuarantineStockOption[];
  readonly warehouseLocalDate?: string;
}

export function QuarantineDispositionClient({
  warehouseId,
  dispositions,
  quarantineStock,
  warehouseLocalDate,
}: QuarantineDispositionClientProps) {
  const t = useTranslations("inbound");
  const router = useRouter();

  const [selectedKey, setSelectedKey] = useState(quarantineStock[0]?.key ?? "");
  const [action, setAction] = useState<QuarantineDispositionAction>("release_to_good");
  const [quantityInput, setQuantityInput] = useState("1");
  const [reasonCode, setReasonCode] = useState("");
  const [reasonExplanation, setReasonExplanation] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!quarantineStock.some((item) => item.key === selectedKey)) {
      setSelectedKey(quarantineStock[0]?.key ?? "");
    }
  }, [quarantineStock, selectedKey]);

  const selectedStock = quarantineStock.find((item) => item.key === selectedKey) ?? null;
  const todayLocal =
    warehouseLocalDate ?? new Intl.DateTimeFormat("en-CA").format(new Date());

  function mapErrorMessage(errorCode?: string): string {
    if (
      errorCode &&
      [
        "UNAUTHORIZED",
        "FORBIDDEN",
        "NOT_FOUND",
        "CONFLICT",
        "LOCATION_FROZEN",
        "INSUFFICIENT_STOCK",
        "RATE_LIMITED",
        "VALIDATION_ERROR",
      ].includes(errorCode)
    ) {
      return t(`errors.${errorCode}` as "errors.GENERIC");
    }
    return t("errors.GENERIC");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedStock) {
      return;
    }
    setErrorMessage(null);
    setFieldErrors({});
    setPending(true);
    try {
      const result = await createQuarantineDispositionAction({
        warehouseId,
        quarantineBinId: selectedStock.binId,
        skuId: selectedStock.skuId,
        batchId: selectedStock.batchId,
        sourceQualityStatus: selectedStock.qualityStatus,
        action,
        quantity: Number(quantityInput),
        reasonCode,
        reasonExplanation: reasonExplanation.trim() || null,
      });
      if (!result.ok) {
        if ("fieldErrors" in result && result.fieldErrors) {
          const localized: Record<string, string> = {};
          for (const [key, code] of Object.entries(result.fieldErrors)) {
            localized[key] = mapErrorMessage(code);
          }
          setFieldErrors(localized);
        }
        setErrorMessage(mapErrorMessage(result.errorCode));
        return;
      }
      setToastMessage(t("dispositionRecorded"));
      setQuantityInput("1");
      setReasonCode("");
      setReasonExplanation("");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--color-ink)]">{t("quarantineTitle")}</h1>
      </div>

      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

      <div className="space-y-2">
        <h2 className="text-base font-semibold text-[var(--color-ink)]">
          {t("quarantineQuantsTitle")}
        </h2>
        <DataTable
          rows={quarantineStock}
          getRowKey={(row) => row.key}
          emptyState={
            <EmptyState title={t("quarantineQuantsTitle")} description={t("emptyQuarantine")} />
          }
          columns={[
            { key: "bin", header: t("columns.bin"), renderCell: (row) => row.binAddress },
            {
              key: "sku",
              header: t("columns.sku"),
              renderCell: (row) => `${row.skuCode} — ${row.skuName}`,
            },
            {
              key: "batch",
              header: t("columns.batch"),
              renderCell: (row) => row.batchNumber ?? "—",
            },
            {
              key: "quality",
              header: t("columns.quality"),
              renderCell: (row) => (
                <StatusBadge variant="danger">{t(`quality.${row.qualityStatus}`)}</StatusBadge>
              ),
            },
            {
              key: "flags",
              header: t("columns.flags"),
              renderCell: (row) => {
                const isExpired = Boolean(row.batchExpiryDate && row.batchExpiryDate < todayLocal);
                return (
                  <div className="flex flex-wrap gap-1">
                    {row.isBatchHeld ? (
                      <StatusBadge variant="warning">{t("holdBadge")}</StatusBadge>
                    ) : null}
                    {isExpired ? (
                      <StatusBadge variant="danger">{t("expiredBadge")}</StatusBadge>
                    ) : null}
                    {row.isBinFrozen ? (
                      <StatusBadge variant="warning">{t("frozenBadge")}</StatusBadge>
                    ) : null}
                    {!row.isBatchHeld && !isExpired && !row.isBinFrozen ? "—" : null}
                  </div>
                );
              },
            },
            {
              key: "quantity",
              header: t("columns.quantity"),
              align: "right",
              renderCell: (row) => <span className="tabular-nums">{row.quantityAvailable}</span>,
            },
          ]}
          renderMobileCard={(row) => (
            <div className="space-y-1 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm">
              <div className="font-medium">
                {row.binAddress} · {row.skuCode}
              </div>
              <div className="text-xs tabular-nums text-[var(--color-ink-muted)]">
                {t(`quality.${row.qualityStatus}`)} · {row.quantityAvailable}
              </div>
            </div>
          )}
        />
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
      >
        <SelectField
          label={t("stockBatchLabel")}
          value={selectedKey}
          placeholderOption={t("selectStock")}
          onChange={(event) => setSelectedKey(event.target.value)}
          options={quarantineStock.map((item) => ({
            value: item.key,
            label: `${item.binAddress} · ${item.skuCode} (${t(`quality.${item.qualityStatus}`)}) — ${item.quantityAvailable}`,
          }))}
        />

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <SelectField
            label={t("dispositionActionLabel")}
            value={action}
            onChange={(event) => setAction(event.target.value as QuarantineDispositionAction)}
            options={QUARANTINE_DISPOSITION_ACTIONS.map((value) => ({
              value,
              label: t(`dispositionActions.${value}`),
            }))}
          />
          <TextField
            label={t("dispositionQuantityLabel")}
            type="number"
            min={1}
            max={selectedStock?.quantityAvailable ?? 1}
            value={quantityInput}
            error={fieldErrors.quantity}
            onChange={(event) => setQuantityInput(event.target.value)}
          />
          <SelectField
            label={t("dispositionReasonLabel")}
            value={reasonCode}
            placeholderOption={t("selectReason")}
            error={fieldErrors.reasonCode}
            onChange={(event) => setReasonCode(event.target.value)}
            options={QUARANTINE_DISPOSITION_REASON_CODES.map((code) => ({
              value: code,
              label: t(`reasons.${code}`),
            }))}
          />
        </div>

        <TextField
          label={t("reasonExplanationLabel")}
          value={reasonExplanation}
          error={fieldErrors.reasonExplanation}
          onChange={(event) => setReasonExplanation(event.target.value)}
        />

        <Button type="submit" disabled={pending || !selectedStock}>
          {t("submitDisposition")}
        </Button>
      </form>

      <div className="space-y-2">
        <h2 className="text-base font-semibold text-[var(--color-ink)]">
          {t("dispositionHistoryTitle")}
        </h2>
        <DataTable
          rows={dispositions}
          getRowKey={(row) => row.id}
          columns={[
            { key: "bin", header: t("columns.bin"), renderCell: (row) => row.binAddress },
            {
              key: "sku",
              header: t("columns.sku"),
              renderCell: (row) => `${row.skuCode} — ${row.skuName}`,
            },
            {
              key: "action",
              header: t("columns.action"),
              renderCell: (row) =>
                t(`dispositionActions.${row.action as QuarantineDispositionAction}`),
            },
            {
              key: "quantity",
              header: t("columns.quantity"),
              align: "right",
              renderCell: (row) => <span className="tabular-nums">{row.quantity}</span>,
            },
            {
              key: "reason",
              header: t("columns.reason"),
              renderCell: (row) => t(`reasons.${row.reasonCode}`),
            },
          ]}
          renderMobileCard={(row) => (
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm">
              {row.binAddress} · {row.skuCode} · {row.quantity}
            </div>
          )}
        />
      </div>

      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
