"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { Button, DataTable, ErrorAlert, SelectField, StatusBadge, TextField } from "@/shared/ui";
import { CLOSURE_REASON_CODES } from "../domain";
import type { AsnDetailView } from "../infrastructure";
import { closeDiscrepancyAsnAction, reopenDiscrepancyAsnAction } from "./actions";

export interface SpawnedTaskSummaryRow {
  readonly id: string;
  readonly skuCode: string;
  readonly sourceBinAddress: string;
  readonly targetBinAddress: string | null;
  readonly quantity: number;
  readonly status: string;
}

export interface DiscrepancyReviewClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly asn: AsnDetailView;
  readonly spawnedTasks?: readonly SpawnedTaskSummaryRow[];
}

export function DiscrepancyReviewClient({
  warehouseId,
  locale,
  asn,
  spawnedTasks = [],
}: DiscrepancyReviewClientProps) {
  const t = useTranslations("inbound");
  const tTasks = useTranslations("tasks");
  const router = useRouter();

  const [closureReasonCode, setClosureReasonCode] = useState("");
  const [closureExplanation, setClosureExplanation] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [pending, setPending] = useState(false);

  function mapErrorMessage(errorCode?: string): string {
    if (
      errorCode &&
      [
        "UNAUTHORIZED",
        "FORBIDDEN",
        "NOT_FOUND",
        "CONFLICT",
        "RATE_LIMITED",
        "VALIDATION_ERROR",
      ].includes(errorCode)
    ) {
      return t(`errors.${errorCode}` as "errors.GENERIC");
    }
    return t("errors.GENERIC");
  }

  async function handleReopen() {
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await reopenDiscrepancyAsnAction(warehouseId, asn.id);
      if (!result.ok) {
        setErrorMessage(mapErrorMessage(result.errorCode));
        return;
      }
      router.push(`/${locale}/w/${warehouseId}/inbound`);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleClose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});
    setPending(true);
    try {
      const result = await closeDiscrepancyAsnAction({
        warehouseId,
        asnId: asn.id,
        closureReasonCode,
        closureReasonExplanation: closureExplanation.trim() || null,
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
      router.push(`/${locale}/w/${warehouseId}/inbound`);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--color-ink)]">
            {t("discrepancyTitle")} — {asn.asnNumber}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{asn.partnerName}</p>
          {asn.discrepancyReasonCode ? (
            <p className="text-xs text-[var(--color-ink-muted)]">
              {t("discrepancyHeaderReason", {
                reason: t(`reasons.${asn.discrepancyReasonCode}`),
              })}
            </p>
          ) : null}
        </div>
        <Link
          href={`/${locale}/w/${warehouseId}/inbound`}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("backToAsns")}
        </Link>
      </div>

      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

      <DataTable
        rows={asn.lines}
        getRowKey={(row) => row.id}
        columns={[
          {
            key: "sku",
            header: t("columns.sku"),
            renderCell: (row) => `${row.skuCode} — ${row.skuName}`,
          },
          {
            key: "expected",
            header: t("columns.expected"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.expectedQuantity}</span>,
          },
          {
            key: "good",
            header: t("columns.good"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.goodQuantity}</span>,
          },
          {
            key: "defect",
            header: t("columns.defect"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.defectQuantity}</span>,
          },
          {
            key: "quarantine",
            header: t("columns.quarantine"),
            align: "right",
            renderCell: (row) => <span className="tabular-nums">{row.quarantineQuantity}</span>,
          },
          {
            key: "delta",
            header: t("columns.delta"),
            align: "right",
            renderCell: (row) => {
              const total = row.goodQuantity + row.defectQuantity + row.quarantineQuantity;
              const delta = total - row.expectedQuantity;
              return (
                <StatusBadge variant={delta === 0 ? "success" : "warning"}>
                  <span className="tabular-nums">{delta > 0 ? `+${delta}` : delta}</span>
                </StatusBadge>
              );
            },
          },
        ]}
        renderMobileCard={(row) => {
          const total = row.goodQuantity + row.defectQuantity + row.quarantineQuantity;
          const delta = total - row.expectedQuantity;
          return (
            <div className="space-y-1 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm">
              <div className="font-medium">
                {row.skuCode} — {row.skuName}
              </div>
              <div className="text-xs tabular-nums text-[var(--color-ink-muted)]">
                {t("columns.expected")}: {row.expectedQuantity} · {t("columns.delta")}:{" "}
                {delta > 0 ? `+${delta}` : delta}
              </div>
            </div>
          );
        }}
      />

      {asn.receiptBatches.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-base font-semibold text-[var(--color-ink)]">
            {t("receiptAuditTitle")}
          </h2>
          <DataTable
            rows={asn.receiptBatches}
            getRowKey={(row) => row.id}
            columns={[
              {
                key: "quality",
                header: t("columns.quality"),
                renderCell: (row) => (
                  <StatusBadge variant={row.qualityStatus === "good" ? "success" : "warning"}>
                    {t(`quality.${row.qualityStatus}`)}
                  </StatusBadge>
                ),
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
                renderCell: (row) => (row.reasonCode ? t(`reasons.${row.reasonCode}`) : "—"),
              },
            ]}
            renderMobileCard={(row) => (
              <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm">
                <StatusBadge variant={row.qualityStatus === "good" ? "success" : "warning"}>
                  {t(`quality.${row.qualityStatus}`)}
                </StatusBadge>{" "}
                <span className="tabular-nums">{row.quantity}</span>
              </div>
            )}
          />
        </div>
      ) : null}

      {spawnedTasks.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-base font-semibold text-[var(--color-ink)]">
            {t("spawnedTasksTitle")}
          </h2>
          <DataTable
            rows={spawnedTasks}
            getRowKey={(row) => row.id}
            columns={[
              { key: "sku", header: t("columns.sku"), renderCell: (row) => row.skuCode },
              {
                key: "source",
                header: tTasks("columns.source"),
                renderCell: (row) => row.sourceBinAddress,
              },
              {
                key: "target",
                header: tTasks("columns.target"),
                renderCell: (row) => row.targetBinAddress ?? tTasks("unassignedTarget"),
              },
              {
                key: "quantity",
                header: t("columns.quantity"),
                align: "right",
                renderCell: (row) => <span className="tabular-nums">{row.quantity}</span>,
              },
              {
                key: "status",
                header: t("columns.status"),
                renderCell: (row) => tTasks(`statuses.${row.status}`),
              },
            ]}
            renderMobileCard={(row) => (
              <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm">
                {row.skuCode}: {row.sourceBinAddress} →{" "}
                {row.targetBinAddress ?? tTasks("unassignedTarget")} ({row.quantity})
              </div>
            )}
          />
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex items-end justify-start rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
          <Button type="button" variant="secondary" disabled={pending} onClick={handleReopen}>
            {t("reopenForReceiving")}
          </Button>
        </div>

        <form
          onSubmit={handleClose}
          className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
        >
          <SelectField
            label={t("closureReasonLabel")}
            value={closureReasonCode}
            placeholderOption={t("selectReason")}
            error={fieldErrors.closureReasonCode}
            onChange={(event) => setClosureReasonCode(event.target.value)}
            options={CLOSURE_REASON_CODES.map((code) => ({
              value: code,
              label: t(`reasons.${code}`),
            }))}
          />
          <TextField
            label={t("reasonExplanationLabel")}
            value={closureExplanation}
            error={fieldErrors.reasonExplanation}
            onChange={(event) => setClosureExplanation(event.target.value)}
          />
          <Button type="submit" disabled={pending}>
            {t("closeDiscrepancy")}
          </Button>
        </form>
      </div>
    </div>
  );
}
