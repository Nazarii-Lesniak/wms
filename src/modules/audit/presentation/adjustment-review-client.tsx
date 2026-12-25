"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  Button,
  DataTable,
  EmptyState,
  ErrorAlert,
  FormDialog,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
  Toast,
} from "@/shared/ui";
import { REJECTION_REASON_CODES, SELF_APPROVAL_REASON_CODES } from "../domain";
import {
  approveDiscrepancyAdjustmentAction,
  rejectDiscrepancyAdjustmentAction,
  relinkUnmatchedFindingAction,
} from "./actions";
import { getAdjustmentStatusBadgeVariant, getOutcomeTagBadgeVariant } from "./audit-badges";
import { resolveAuditError } from "./error-mapping";

export function buildApproveAdjustmentPayload(input: {
  readonly defaultQuarantineBinId?: string | null;
  readonly lineQuarantineBinOverrides?: readonly {
    readonly lineId: string;
    readonly targetQuarantineBinId: string;
  }[];
  readonly findingQuarantineBinOverrides?: readonly {
    readonly findingId: string;
    readonly targetQuarantineBinId: string;
  }[];
  readonly selfApprovalReasonCode?: string | null;
  readonly selfApprovalExplanation?: string | null;
}) {
  return {
    defaultQuarantineBinId: input.defaultQuarantineBinId || null,
    lineQuarantineBinOverrides: input.lineQuarantineBinOverrides ?? [],
    findingQuarantineBinOverrides: input.findingQuarantineBinOverrides ?? [],
    selfApprovalReasonCode: input.selfApprovalReasonCode || null,
    selfApprovalExplanation: input.selfApprovalExplanation?.trim() || null,
  };
}

export function buildRejectAdjustmentPayload(input: {
  readonly rejectionReasonCode: string;
  readonly rejectionReasonExplanation?: string | null;
}):
  | {
      readonly ok: true;
      readonly payload: {
        readonly rejectionReasonCode: string;
        readonly rejectionReasonExplanation: string | null;
      };
    }
  | { readonly ok: false; readonly messageKey: string; readonly message: string } {
  const trimmed = input.rejectionReasonExplanation?.trim() ?? "";
  if (input.rejectionReasonCode === "other" && trimmed.length === 0) {
    return {
      ok: false,
      messageKey: "audit.validation.rejectionExplanationRequired",
      message: "Explanation is required when rejection reason is other.",
    };
  }
  return {
    ok: true,
    payload: {
      rejectionReasonCode: input.rejectionReasonCode,
      rejectionReasonExplanation: trimmed.length > 0 ? trimmed : null,
    },
  };
}

export interface AdjustmentDetailView {
  readonly id: string;
  readonly binId: string;
  readonly attemptNumber: number;
  readonly status: string;
  readonly countedByUserId?: string;
  readonly countedAt: string | Date;
  readonly confirmedEmptyBin: boolean;
  readonly priorBalanceViewedFlag?: boolean;
  readonly sameAuditorRecountBadge?: boolean;
  readonly selfApprovalBadge?: string | null;
  readonly staticBinWarning?: boolean;
  readonly weightLimitWarning?: boolean;
  readonly lines?: readonly {
    readonly id: string;
    readonly skuId: string;
    readonly batchId: string | null;
    readonly qualityStatus: string;
    readonly expectedQuantity: number;
    readonly countedQuantity: number;
    readonly varianceQuantity: number;
    readonly outcomeTag: string;
  }[];
  readonly submittedLines?: readonly {
    readonly id: string;
    readonly skuId: string;
    readonly batchId: string | null;
    readonly qualityStatus: string;
    readonly countedQuantity: number;
  }[];
  readonly unmatchedFindings: readonly {
    readonly id: string;
    readonly findingKind: string;
    readonly scannedSkuCode: string | null;
    readonly scannedBatchCode: string | null;
    readonly quantity: number;
    readonly note: string | null;
    readonly linkedSkuId?: string | null;
    readonly linkedBatchId?: string | null;
  }[];
}

export interface AdjustmentReviewClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly activeRole: string;
  readonly currentUserId: string;
  readonly detail: AdjustmentDetailView;
  readonly quarantineBins: readonly { readonly id: string; readonly canonicalAddress: string }[];
}

export function AdjustmentReviewClient({
  warehouseId,
  locale,
  activeRole,
  currentUserId,
  detail,
  quarantineBins,
}: AdjustmentReviewClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [defaultQuarantineBinId, setDefaultQuarantineBinId] = useState(quarantineBins[0]?.id ?? "");
  const [lineQuarantineOverrides, setLineQuarantineOverrides] = useState<Record<string, string>>(
    {},
  );
  const [findingQuarantineOverrides, setFindingQuarantineOverrides] = useState<
    Record<string, string>
  >({});
  const [selfApprovalReasonCode, setSelfApprovalReasonCode] = useState<string>("");
  const [selfApprovalExplanation, setSelfApprovalExplanation] = useState("");

  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectionReasonCode, setRejectionReasonCode] = useState<string>("count_suspected_error");
  const [rejectionReasonExplanation, setRejectionReasonExplanation] = useState("");

  const [relinkFindingId, setRelinkFindingId] = useState<string | null>(null);
  const [relinkSkuId, setRelinkSkuId] = useState("");
  const [relinkBatchId, setRelinkBatchId] = useState("");

  const isAuditor = activeRole === "inventory_auditor";
  const isSupervisor = activeRole === "warehouse_manager";
  const isSelfCount = Boolean(detail.countedByUserId && detail.countedByUserId === currentUserId);

  const handleApprove = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const payload = buildApproveAdjustmentPayload({
        defaultQuarantineBinId,
        lineQuarantineBinOverrides: Object.entries(lineQuarantineOverrides)
          .filter(([, targetQuarantineBinId]) => Boolean(targetQuarantineBinId))
          .map(([lineId, targetQuarantineBinId]) => ({ lineId, targetQuarantineBinId })),
        findingQuarantineBinOverrides: Object.entries(findingQuarantineOverrides)
          .filter(([, targetQuarantineBinId]) => Boolean(targetQuarantineBinId))
          .map(([findingId, targetQuarantineBinId]) => ({ findingId, targetQuarantineBinId })),
        selfApprovalReasonCode: isSelfCount ? selfApprovalReasonCode : null,
        selfApprovalExplanation: isSelfCount ? selfApprovalExplanation : null,
      });
      const res = await approveDiscrepancyAdjustmentAction(warehouseId, detail.id, payload);
      if (!res.ok) {
        setErrorMsg(resolveAuditError(res.error).message);
        return;
      }
      setToastMsg(t("audit.adjustments.approvedToast"));
      router.refresh();
    });
  };

  const handleRejectSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMsg(null);
    const built = buildRejectAdjustmentPayload({
      rejectionReasonCode,
      rejectionReasonExplanation,
    });
    if (!built.ok) {
      setErrorMsg(t(built.messageKey));
      return;
    }
    startTransition(async () => {
      const res = await rejectDiscrepancyAdjustmentAction(warehouseId, detail.id, built.payload);
      if (!res.ok) {
        setErrorMsg(resolveAuditError(res.error).message);
        return;
      }
      setRejectOpen(false);
      setToastMsg(t("audit.adjustments.rejectedToast"));
      router.refresh();
    });
  };

  const handleRelinkSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!relinkFindingId) return;
    setErrorMsg(null);
    startTransition(async () => {
      const res = await relinkUnmatchedFindingAction(warehouseId, detail.id, relinkFindingId, {
        linkedSkuId: relinkSkuId.trim(),
        linkedBatchId: relinkBatchId.trim() || null,
      });
      if (!res.ok) {
        setErrorMsg(resolveAuditError(res.error).message);
        return;
      }
      setRelinkFindingId(null);
      setRelinkSkuId("");
      setRelinkBatchId("");
      setToastMsg(t("audit.adjustments.relinkedToast"));
      router.refresh();
    });
  };

  const canConfigureQuarantineOverrides =
    isSupervisor && detail.status === "pending_review" && quarantineBins.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href={`/${locale}/w/${warehouseId}/audit/adjustments`}
            className="text-sm text-[var(--color-primary)] hover:underline"
          >
            ← {t("audit.adjustments.title")}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-[var(--color-ink)]">
              {t("audit.adjustments.detailHeading", {
                id: detail.id.slice(0, 8),
                attempt: detail.attemptNumber,
              })}
            </h1>
            <StatusBadge variant={getAdjustmentStatusBadgeVariant(detail.status)}>
              {t(`audit.adjustments.statuses.${detail.status}`)}
            </StatusBadge>
            {!isAuditor && detail.priorBalanceViewedFlag ? (
              <StatusBadge variant="warning">
                {t("audit.adjustments.priorBalanceViewedBadge")}
              </StatusBadge>
            ) : null}
            {!isAuditor && detail.selfApprovalBadge === "sole_supervisor_self_approved" ? (
              <StatusBadge variant="warning">
                {t("audit.adjustments.soleSupervisorBadge")}
              </StatusBadge>
            ) : null}
            {!isAuditor && detail.selfApprovalBadge === "sandbox_self_approved" ? (
              <StatusBadge variant="info">
                {t("audit.adjustments.sandboxSelfApprovedBadge")}
              </StatusBadge>
            ) : null}
          </div>
        </div>
      </div>

      {!isAuditor && detail.staticBinWarning ? (
        <ErrorAlert variant="warning" message={t("audit.adjustments.staticBinAdvisory")} />
      ) : null}
      {!isAuditor && detail.weightLimitWarning ? (
        <ErrorAlert variant="warning" message={t("audit.adjustments.weightLimitAdvisory")} />
      ) : null}
      {errorMsg ? <ErrorAlert variant="error" message={errorMsg} /> : null}
      {toastMsg ? (
        <Toast variant="success" message={toastMsg} onDismiss={() => setToastMsg(null)} />
      ) : null}

      {isAuditor ? (
        <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
          <h2 className="text-base font-semibold text-[var(--color-ink)]">
            {t("audit.adjustments.submittedLinesTitle")}
          </h2>
          {(detail.submittedLines ?? []).length === 0 ? (
            <p className="text-sm text-[var(--color-ink-muted)]">
              {t("audit.adjustments.emptyBinConfirmed", {
                answer: detail.confirmedEmptyBin ? t("audit.common.yes") : t("audit.common.no"),
              })}
            </p>
          ) : (
            <ul className="space-y-2 text-sm">
              {(detail.submittedLines ?? []).map((line) => (
                <li
                  key={line.id}
                  className="flex items-center justify-between rounded border border-[var(--color-border)] px-3 py-2"
                >
                  <span>
                    SKU {line.skuId.slice(0, 8)} (
                    {t(`audit.adjustments.qualityStatuses.${line.qualityStatus}`)})
                  </span>
                  <span className="font-medium">
                    {t("audit.adjustments.columnCountedQty")}: {line.countedQuantity}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <DataTable
            rows={detail.lines ?? []}
            getRowKey={(line) => line.id}
            emptyState={
              <EmptyState
                title={t("audit.adjustments.title")}
                description={t("audit.adjustments.emptyDescription")}
              />
            }
            columns={[
              {
                key: "sku",
                header: t("audit.adjustments.columnSkuBatch"),
                renderCell: (line) => (
                  <span>
                    {line.skuId.slice(0, 8)}
                    {line.batchId ? ` / ${line.batchId.slice(0, 8)}` : ""}
                  </span>
                ),
              },
              {
                key: "quality",
                header: t("audit.adjustments.columnQuality"),
                renderCell: (line) => t(`audit.adjustments.qualityStatuses.${line.qualityStatus}`),
              },
              {
                key: "expected",
                header: t("audit.adjustments.columnExpected"),
                align: "right",
                renderCell: (line) => <span className="tabular-nums">{line.expectedQuantity}</span>,
              },
              {
                key: "counted",
                header: t("audit.adjustments.columnCountedQty"),
                align: "right",
                renderCell: (line) => <span className="tabular-nums">{line.countedQuantity}</span>,
              },
              {
                key: "variance",
                header: t("audit.adjustments.columnVariance"),
                align: "right",
                renderCell: (line) => (
                  <span className="font-medium tabular-nums">{line.varianceQuantity}</span>
                ),
              },
              {
                key: "outcome",
                header: t("audit.adjustments.columnOutcome"),
                renderCell: (line) => (
                  <StatusBadge variant={getOutcomeTagBadgeVariant(line.outcomeTag)}>
                    {t(`audit.adjustments.outcomes.${line.outcomeTag}`)}
                  </StatusBadge>
                ),
              },
              ...(canConfigureQuarantineOverrides
                ? [
                    {
                      key: "quarantineOverride",
                      header: t("audit.adjustments.columnQuarantineOverride"),
                      renderCell: (line: NonNullable<AdjustmentDetailView["lines"]>[number]) => (
                        <SelectField
                          label={t("audit.adjustments.columnQuarantineOverride")}
                          value={lineQuarantineOverrides[line.id] ?? ""}
                          options={[
                            { value: "", label: t("audit.adjustments.useDefaultQuarantine") },
                            ...quarantineBins.map((bin) => ({
                              value: bin.id,
                              label: bin.canonicalAddress,
                            })),
                          ]}
                          onChange={(event) =>
                            setLineQuarantineOverrides((prev) => ({
                              ...prev,
                              [line.id]: event.target.value,
                            }))
                          }
                        />
                      ),
                    },
                  ]
                : []),
            ]}
            renderMobileCard={(line) => (
              <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-medium">
                    {line.skuId.slice(0, 8)}
                    {line.batchId ? ` / ${line.batchId.slice(0, 8)}` : ""}
                  </span>
                  <StatusBadge variant={getOutcomeTagBadgeVariant(line.outcomeTag)}>
                    {t(`audit.adjustments.outcomes.${line.outcomeTag}`)}
                  </StatusBadge>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs tabular-nums text-[var(--color-ink-muted)]">
                  <span>
                    {t("audit.adjustments.columnExpected")}: {line.expectedQuantity}
                  </span>
                  <span>
                    {t("audit.adjustments.columnCountedQty")}: {line.countedQuantity}
                  </span>
                  <span className="font-medium text-[var(--color-ink)]">
                    {t("audit.adjustments.columnVariance")}: {line.varianceQuantity}
                  </span>
                </div>
                {canConfigureQuarantineOverrides ? (
                  <SelectField
                    label={t("audit.adjustments.columnQuarantineOverride")}
                    value={lineQuarantineOverrides[line.id] ?? ""}
                    options={[
                      { value: "", label: t("audit.adjustments.useDefaultQuarantine") },
                      ...quarantineBins.map((bin) => ({
                        value: bin.id,
                        label: bin.canonicalAddress,
                      })),
                    ]}
                    onChange={(event) =>
                      setLineQuarantineOverrides((prev) => ({
                        ...prev,
                        [line.id]: event.target.value,
                      }))
                    }
                  />
                ) : null}
              </div>
            )}
          />

          {detail.unmatchedFindings.length > 0 ? (
            <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
              <h2 className="text-base font-semibold text-[var(--color-ink)]">
                {t("audit.adjustments.unmatchedFindingsTitle")}
              </h2>
              {detail.unmatchedFindings.map((finding) => (
                <div
                  key={finding.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--color-border)] p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {t(`audit.recounts.findingKinds.${finding.findingKind}`)} ·{" "}
                      {t("audit.common.quantity")}: {finding.quantity}
                    </p>
                    <p className="text-[var(--color-ink-muted)]">
                      {t("audit.adjustments.scannedSkuSummary", {
                        sku: finding.scannedSkuCode ?? "—",
                        batch: finding.scannedBatchCode ?? "—",
                        linked: finding.linkedSkuId
                          ? finding.linkedSkuId.slice(0, 8)
                          : t("audit.adjustments.unlinkedLabel"),
                      })}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canConfigureQuarantineOverrides ? (
                      <SelectField
                        label={t("audit.adjustments.columnQuarantineOverride")}
                        value={findingQuarantineOverrides[finding.id] ?? ""}
                        options={[
                          { value: "", label: t("audit.adjustments.useDefaultQuarantine") },
                          ...quarantineBins.map((bin) => ({
                            value: bin.id,
                            label: bin.canonicalAddress,
                          })),
                        ]}
                        onChange={(event) =>
                          setFindingQuarantineOverrides((prev) => ({
                            ...prev,
                            [finding.id]: event.target.value,
                          }))
                        }
                      />
                    ) : null}
                    {isSupervisor && detail.status === "pending_review" ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className="min-h-11"
                        onClick={() => {
                          setRelinkFindingId(finding.id);
                          setRelinkSkuId(finding.linkedSkuId ?? "");
                          setRelinkBatchId(finding.linkedBatchId ?? "");
                        }}
                      >
                        {t("audit.adjustments.relinkButton")}
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {isSupervisor && detail.status === "pending_review" ? (
            <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
              <SelectField
                label={t("audit.adjustments.defaultQuarantineBin")}
                value={defaultQuarantineBinId}
                options={[
                  { value: "", label: t("audit.common.none") },
                  ...quarantineBins.map((bin) => ({
                    value: bin.id,
                    label: bin.canonicalAddress,
                  })),
                ]}
                onChange={(event) => setDefaultQuarantineBinId(event.target.value)}
              />

              {isSelfCount ? (
                <div className="space-y-3 rounded border border-[var(--color-warning)]/30 bg-[var(--color-warning-surface)] p-3">
                  <SelectField
                    label={t("audit.adjustments.selfApprovalReasonLabel")}
                    value={selfApprovalReasonCode}
                    options={[
                      { value: "", label: t("audit.common.selectReason") },
                      ...SELF_APPROVAL_REASON_CODES.map((code) => ({
                        value: code,
                        label: t(`audit.reasons.${code}`),
                      })),
                    ]}
                    onChange={(event) => setSelfApprovalReasonCode(event.target.value)}
                  />
                  <TextAreaField
                    label={t("audit.adjustments.selfApprovalExplanationLabel")}
                    value={selfApprovalExplanation}
                    maxLength={500}
                    onChange={(event) => setSelfApprovalExplanation(event.target.value)}
                  />
                </div>
              ) : null}

              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-11"
                  disabled={isPending}
                  onClick={handleApprove}
                >
                  {t("audit.adjustments.approveButton")}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  className="min-h-11"
                  disabled={isPending}
                  onClick={() => setRejectOpen(true)}
                >
                  {t("audit.adjustments.rejectButton")}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      <FormDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title={t("audit.adjustments.rejectButton")}
        cancelLabel={t("audit.common.cancel")}
        submitLabel={t("audit.adjustments.rejectButton")}
        submitVariant="danger"
        pending={isPending}
        onSubmit={handleRejectSubmit}
      >
        <div className="space-y-3">
          <SelectField
            label={t("audit.adjustments.rejectionReasonLabel")}
            value={rejectionReasonCode}
            options={REJECTION_REASON_CODES.map((code) => ({
              value: code,
              label: t(`audit.reasons.${code}`),
            }))}
            onChange={(event) => setRejectionReasonCode(event.target.value)}
          />
          <TextAreaField
            label={t("audit.common.explanation", { count: rejectionReasonExplanation.length })}
            value={rejectionReasonExplanation}
            maxLength={500}
            onChange={(event) => setRejectionReasonExplanation(event.target.value)}
          />
        </div>
      </FormDialog>

      <FormDialog
        open={Boolean(relinkFindingId)}
        onOpenChange={(open) => {
          if (!open) setRelinkFindingId(null);
        }}
        title={t("audit.adjustments.relinkButton")}
        cancelLabel={t("audit.common.cancel")}
        submitLabel={t("audit.adjustments.relinkButton")}
        pending={isPending}
        onSubmit={handleRelinkSubmit}
      >
        <div className="space-y-3">
          <TextField
            label={t("audit.adjustments.linkedSkuIdLabel")}
            value={relinkSkuId}
            onChange={(event) => setRelinkSkuId(event.target.value)}
            required
          />
          <TextField
            label={t("audit.adjustments.linkedBatchIdLabel")}
            value={relinkBatchId}
            onChange={(event) => setRelinkBatchId(event.target.value)}
          />
        </div>
      </FormDialog>
    </div>
  );
}
