"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, RefreshCw, ScanBarcode } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { useIdleVisibilityGate } from "@/shared/polling";
import {
  BarcodeScanInput,
  Button,
  DataTable,
  type DataTableColumn,
  EmptyState,
  ErrorAlert,
  LocalTimestamp,
  MetricCard,
  PageSkeleton,
  StatusBadge,
} from "@/shared/ui";
import {
  type AuditorOverviewResponse,
  type FloorOrderQueueItem,
  type FloorOverviewResponse,
  type FloorRoleQueue,
  type ManagementOverviewResponse,
  type OperationalOverviewResponse,
  OVERVIEW_IDLE_TIMEOUT_MS,
  OVERVIEW_POLL_INTERVAL_MS,
  type OverviewScanResponse,
} from "../domain";

export function resolveOverviewRefetchInterval(isPollingActive: boolean): number | false {
  return isPollingActive ? OVERVIEW_POLL_INTERVAL_MS : false;
}

export function formatOccupiedBinsMetric(occupied: number, total: number): string {
  const percent = total > 0 ? Math.round((occupied / total) * 100) : 0;
  return `${occupied} / ${total} · ${percent}%`;
}

export interface OperationalOverviewClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly warehouseName: string;
  readonly initialData: OperationalOverviewResponse;
  readonly sandboxResetSlot?: ReactNode;
}

function getFloorQueueEntries(
  roleQueue: FloorRoleQueue,
): readonly { readonly key: string; readonly value: number }[] {
  switch (roleQueue.queueRole) {
    case "wms_operator":
      return [
        { key: "draftAsnCount", value: roleQueue.draftAsnCount },
        { key: "expectedAsnCount", value: roleQueue.expectedAsnCount },
        { key: "discrepancyAsnCount", value: roleQueue.discrepancyAsnCount },
        { key: "newOrderCount", value: roleQueue.newOrderCount },
        { key: "allocatedOrderCount", value: roleQueue.allocatedOrderCount },
        { key: "unassignedTaskCount", value: roleQueue.unassignedTaskCount },
      ];
    case "receiver":
      return [
        { key: "expectedAsnCount", value: roleQueue.expectedAsnCount },
        { key: "inReceivingAsnCount", value: roleQueue.inReceivingAsnCount },
        { key: "openDockTaskCount", value: roleQueue.openDockTaskCount },
      ];
    case "picker":
      return [
        { key: "openPutawayTaskCount", value: roleQueue.openPutawayTaskCount },
        { key: "openPutbackTaskCount", value: roleQueue.openPutbackTaskCount },
        { key: "openPickTaskCount", value: roleQueue.openPickTaskCount },
        { key: "needsTargetBinCount", value: roleQueue.needsTargetBinCount },
      ];
    case "checker":
      return [{ key: "pickedOrderCount", value: roleQueue.pickedOrderCount }];
    case "packer":
      return [{ key: "checkedOrderCount", value: roleQueue.checkedOrderCount }];
    case "loader":
      return [{ key: "packedOrderCount", value: roleQueue.packedOrderCount }];
  }
}

function ManagementOverviewView({
  locale,
  data,
  sandboxResetSlot,
}: {
  readonly locale: string;
  readonly data: ManagementOverviewResponse;
  readonly sandboxResetSlot?: ReactNode;
}) {
  const t = useTranslations();
  const totalOpenShortages =
    data.shortageAlerts.openOutboundShortageCount + data.shortageAlerts.openOutboundDamagedCount;

  const inboundStages = [
    { key: "draft", count: data.documentProgress.asns.draft, status: "draft" },
    { key: "expected", count: data.documentProgress.asns.expected, status: "expected" },
    {
      key: "inReceiving",
      count: data.documentProgress.asns.inReceiving,
      status: "in_receiving",
    },
    {
      key: "discrepancy",
      count: data.documentProgress.asns.discrepancy,
      status: "discrepancy",
    },
  ] as const;

  const outboundStages = [
    { key: "new", count: data.documentProgress.outboundOrders.new, status: "new" },
    {
      key: "allocated",
      count: data.documentProgress.outboundOrders.allocated,
      status: "allocated",
    },
    {
      key: "inPicking",
      count: data.documentProgress.outboundOrders.inPicking,
      status: "in_picking",
    },
    { key: "picked", count: data.documentProgress.outboundOrders.picked, status: "picked" },
    { key: "checked", count: data.documentProgress.outboundOrders.checked, status: "checked" },
    { key: "packed", count: data.documentProgress.outboundOrders.packed, status: "packed" },
  ] as const;

  return (
    <div className="space-y-6">
      {data.sandboxAgeNotice ? (
        <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              {t("sandbox.ageNudgeTitle", { days: data.sandboxAgeNotice.ageDays })}
            </p>
            <p className="text-xs text-[var(--color-ink-muted)]">
              {t("sandbox.ageNudgeDescription")}
            </p>
          </div>
          {sandboxResetSlot ? <div className="shrink-0">{sandboxResetSlot}</div> : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          label={t("overview.stockedSkus")}
          value={data.stockSummary.stockedActiveSkuCount}
          tone="info"
          href={`/${locale}/w/${data.warehouseId}/catalog`}
        />
        <MetricCard
          label={t("overview.occupiedBins")}
          value={formatOccupiedBinsMetric(
            data.stockSummary.occupiedStorageBinCount,
            data.stockSummary.activeStorageBinCount,
          )}
          tone="success"
          href={`/${locale}/w/${data.warehouseId}/topology`}
        />
        <MetricCard
          label={t("overview.frozenBins")}
          value={data.frozenBins.totalFrozenCount}
          tone={data.frozenBins.totalFrozenCount > 0 ? "warning" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/topology?frozen=true`}
        />
        <MetricCard
          label={t("overview.shortPickFreezes")}
          value={data.frozenBins.byOrigin.shortPick}
          tone={data.frozenBins.byOrigin.shortPick > 0 ? "warning" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/topology?frozen=true`}
        />
        <MetricCard
          label={t("overview.pendingAdjustments")}
          value={data.pendingDiscrepancyAdjustmentCount}
          tone={data.pendingDiscrepancyAdjustmentCount > 0 ? "warning" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/audit?tab=adjustments`}
        />
        <MetricCard
          label={t("overview.shortageAlerts")}
          value={totalOpenShortages}
          tone={totalOpenShortages > 0 ? "danger" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/outbound`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            {t("overview.activeTasks")}
          </h2>

          <div
            data-shift-activity="true"
            className="grid grid-cols-3 gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)]/60 p-3 text-center"
          >
            <div>
              <p className="text-lg font-semibold text-[var(--color-ink)] tabular-nums">
                {data.shiftActivity.activeFloorWorkerCount}
              </p>
              <p className="text-xs text-[var(--color-ink-muted)]">{t("overview.shiftWorkers")}</p>
            </div>
            <div>
              <p className="text-lg font-semibold text-[var(--color-ink)] tabular-nums">
                {data.shiftActivity.activeCartCount}
              </p>
              <p className="text-xs text-[var(--color-ink-muted)]">{t("overview.shiftCarts")}</p>
            </div>
            <div>
              <p className="text-lg font-semibold text-[var(--color-ink)] tabular-nums">
                {data.shiftActivity.activeTaskCount}
              </p>
              <p className="text-xs text-[var(--color-ink-muted)]">{t("overview.shiftTasks")}</p>
            </div>
          </div>

          {data.taskCounts.byTypeAndStatus.length === 0 ? (
            <p className="text-xs text-[var(--color-ink-muted)]">{t("overview.noActiveWork")}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.taskCounts.byTypeAndStatus.map((item) => (
                <li
                  key={`${item.taskType}:${item.status}`}
                  className="flex items-center justify-between"
                >
                  <span className="text-[var(--color-ink-muted)]">
                    {t(`overview.taskTypes.${item.taskType}`)} (
                    {t(`overview.taskStatuses.${item.status}`)})
                  </span>
                  <span className="font-semibold text-[var(--color-ink)] tabular-nums">
                    {item.count}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            {t("overview.documentProgress")}
          </h2>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--color-ink-muted)]">
                {t("overview.inboundFunnelTitle")}
              </p>
              <div data-document-funnel="inbound" className="flex flex-wrap items-center gap-1.5">
                {inboundStages.map((stage) => (
                  <Link
                    key={stage.key}
                    href={`/${locale}/w/${data.warehouseId}/inbound?status=${stage.status}`}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-md)] border px-2.5 py-1 text-xs font-medium transition-colors hover:border-[var(--color-accent)] ${
                      stage.key === "discrepancy" && stage.count > 0
                        ? "border-[var(--color-warning)]/40 bg-[var(--color-warning-surface)] text-[var(--color-warning)]"
                        : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)]"
                    }`}
                  >
                    <span>{t(`overview.stages.${stage.key}`)}</span>
                    <span className="font-semibold tabular-nums">{stage.count}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--color-ink-muted)]">
                {t("overview.outboundFunnelTitle")}
              </p>
              <div data-document-funnel="outbound" className="flex flex-wrap items-center gap-1.5">
                {outboundStages.map((stage) => (
                  <Link
                    key={stage.key}
                    href={`/${locale}/w/${data.warehouseId}/outbound?status=${stage.status}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-xs font-medium text-[var(--color-ink)] transition-colors hover:border-[var(--color-accent)]"
                  >
                    <span>{t(`overview.stages.${stage.key}`)}</span>
                    <span className="font-semibold tabular-nums">{stage.count}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <StatusBadge
                variant={
                  data.documentProgress.outboundOrders.onHoldCount > 0 ? "warning" : "neutral"
                }
              >
                {t("overview.outboundOnHold", {
                  count: data.documentProgress.outboundOrders.onHoldCount,
                })}
              </StatusBadge>
              <StatusBadge
                variant={data.documentProgress.outboundOrders.vipOpenCount > 0 ? "info" : "neutral"}
              >
                {t("overview.outboundVipOpen", {
                  count: data.documentProgress.outboundOrders.vipOpenCount,
                })}
              </StatusBadge>
              <StatusBadge
                variant={data.shortageAlerts.shortShippedLast30DaysCount > 0 ? "danger" : "neutral"}
              >
                {t("overview.shortShipped30d", {
                  count: data.shortageAlerts.shortShippedLast30DaysCount,
                })}
              </StatusBadge>
            </div>
          </div>

          {data.frozenBins.shortPickReasons.length > 0 ? (
            <div className="border-t border-[var(--color-border)] pt-3">
              <h3 className="mb-2 text-xs font-semibold text-[var(--color-ink)]">
                {t("overview.frozenReasonsTitle")}
              </h3>
              <ul className="space-y-1 text-xs">
                {data.frozenBins.shortPickReasons.map((reason) => (
                  <li key={reason.reasonCode} className="flex items-center justify-between">
                    <span className="text-[var(--color-ink-muted)]">
                      {t(`overview.freezeReasons.${reason.reasonCode}`)}
                    </span>
                    <span className="font-semibold text-[var(--color-ink)] tabular-nums">
                      {reason.count}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </div>

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        <h2 className="mb-3 text-sm font-semibold text-[var(--color-ink)]">
          {t("overview.quickActions")}
        </h2>
        <div className="flex flex-wrap gap-2">
          {data.quickActions.map((action) => (
            <Link
              key={action.key}
              href={`/${locale}${action.href}`}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              {t(`overview.actionLabels.${action.key}`)}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function InstantScanStagePanel({
  locale,
  warehouseId,
  role,
  nextOrders,
  completedTodayCount,
}: {
  readonly locale: string;
  readonly warehouseId: string;
  readonly role: "checker" | "packer" | "loader";
  readonly nextOrders: readonly FloorOrderQueueItem[];
  readonly completedTodayCount: number;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [scanError, setScanError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const stageSegment = role === "checker" ? "verify" : role === "packer" ? "pack" : "ship";

  async function submitScanCode(rawCode: string) {
    const trimmed = rawCode.trim();
    if (!trimmed) {
      setScanError(t("overview.instantScanErrorEmpty"));
      return;
    }

    setScanError(null);
    setSubmitting(true);
    try {
      const response = await fetch(`/api/w/${warehouseId}/analytics/overview/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: trimmed }),
      });

      if (response.status === 200) {
        const payload = (await response.json()) as OverviewScanResponse;
        router.push(`/${locale}${payload.redirectPath}`);
        return;
      }

      if (response.status === 400) {
        setScanError(t("overview.instantScanErrorEmpty"));
        return;
      }

      setScanError(t("overview.instantScanErrorNotFound"));
    } catch {
      setScanError(t("errors.INTERNAL_ERROR"));
    } finally {
      setSubmitting(false);
    }
  }

  const scanOptions = nextOrders.map((order) => ({
    id: order.orderId,
    label: order.orderNumber,
  }));

  const orderColumns: readonly DataTableColumn<FloorOrderQueueItem>[] = [
    {
      key: "order",
      header: t("overview.orderColumn"),
      renderCell: (order) => (
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-ink)]">
          <span>{order.orderNumber}</span>
          {order.isVip ? <StatusBadge variant="warning">VIP</StatusBadge> : null}
        </span>
      ),
    },
    {
      key: "partner",
      header: t("overview.partnerColumn"),
      renderCell: (order) => (
        <span className="text-[var(--color-ink-muted)]">{order.partnerName || "—"}</span>
      ),
    },
    {
      key: "lines",
      header: t("overview.linesColumn"),
      align: "right",
      renderCell: (order) => <span className="tabular-nums">{order.lineCount}</span>,
    },
    ...(role === "loader"
      ? [
          {
            key: "parcels",
            header: t("overview.parcelsColumn"),
            align: "right" as const,
            renderCell: (order: FloorOrderQueueItem) => (
              <span className="tabular-nums">{order.parcelCount}</span>
            ),
          },
        ]
      : []),
    {
      key: "created",
      header: t("overview.createdColumn"),
      renderCell: (order) => <LocalTimestamp value={order.createdAt} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      compactActions: true,
      renderCell: (order) => (
        <Link
          href={`/${locale}/w/${warehouseId}/outbound/${order.orderId}/${stageSegment}`}
          className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-ink)] hover:border-[var(--color-accent)] hover:bg-[var(--color-surface-muted)]"
        >
          <span>{t("overview.openOrderAction")}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section
          data-instant-scan="true"
          aria-busy={submitting}
          className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4 lg:col-span-2"
        >
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--color-ink)]">
            <ScanBarcode className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
            <span>{t("overview.instantScanTitle")}</span>
          </h2>
          <BarcodeScanInput
            label={t("overview.instantScanTitle")}
            placeholder={t("overview.instantScanPlaceholder")}
            scanLabel={t("overview.instantScanButton")}
            cameraLabel={t("overview.instantScanCamera")}
            simulateLabel={t("overview.instantScanSimulate")}
            matchedLabel={(code) => t("overview.instantScanMatched", { code })}
            notFoundLabel={t("overview.instantScanErrorNotFound")}
            options={scanOptions}
            value={selectedOrderId}
            onSelectId={(orderId) => {
              setSelectedOrderId(orderId);
              const matched = nextOrders.find((order) => order.orderId === orderId);
              if (matched) {
                void submitScanCode(matched.orderNumber);
              }
            }}
            onRawScan={(rawCode) => {
              void submitScanCode(rawCode);
              return true;
            }}
          />
          {scanError ? (
            <p role="alert" className="mt-2 text-xs font-medium text-[var(--color-danger)]">
              {scanError}
            </p>
          ) : null}
        </section>

        <MetricCard
          label={t("overview.completedTodayLabel")}
          value={completedTodayCount}
          tone={completedTodayCount > 0 ? "success" : "neutral"}
        />
      </div>

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        <h2 className="mb-3 text-sm font-semibold text-[var(--color-ink)]">
          {t("overview.nextOrdersTitle")}
        </h2>
        <DataTable
          columns={orderColumns}
          rows={nextOrders}
          getRowKey={(order) => order.orderId}
          emptyState={
            <EmptyState
              title={t("overview.nextOrdersTitle")}
              description={t("overview.nextOrdersEmpty")}
            />
          }
          renderMobileCard={(order) => (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-ink)]">
                  <span>{order.orderNumber}</span>
                  {order.isVip ? <StatusBadge variant="warning">VIP</StatusBadge> : null}
                </span>
                <LocalTimestamp value={order.createdAt} />
              </div>
              <p className="text-xs text-[var(--color-ink-muted)]">
                {order.partnerName || "—"} · {t("overview.linesColumn")}: {order.lineCount}
                {role === "loader" ? ` · ${t("overview.parcelsColumn")}: ${order.parcelCount}` : ""}
              </p>
              <Link
                href={`/${locale}/w/${warehouseId}/outbound/${order.orderId}/${stageSegment}`}
                className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-ink)] hover:border-[var(--color-accent)] hover:bg-[var(--color-surface-muted)]"
              >
                <span>{t("overview.openOrderAction")}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        />
      </section>
    </div>
  );
}

function FloorOverviewView({
  locale,
  data,
}: {
  readonly locale: string;
  readonly data: FloorOverviewResponse;
}) {
  const t = useTranslations();
  const entries = getFloorQueueEntries(data.roleQueue);
  const isScanStageRole =
    data.roleQueue.queueRole === "checker" ||
    data.roleQueue.queueRole === "packer" ||
    data.roleQueue.queueRole === "loader";

  const metricGridClass =
    data.roleQueue.queueRole === "picker"
      ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      : "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3";

  return (
    <div className="space-y-6">
      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        <h2 className="mb-2 text-sm font-semibold text-[var(--color-ink)]">
          {t("overview.myActiveWork")}
        </h2>
        {data.activeWork.hasActiveWork ? (
          <div className="space-y-1 text-sm text-[var(--color-ink)]">
            {data.activeWork.activeTaskType && data.activeWork.activeTaskStatus ? (
              <p>
                {t(`overview.taskTypes.${data.activeWork.activeTaskType}`)} (
                {t(`overview.taskStatuses.${data.activeWork.activeTaskStatus}`)})
              </p>
            ) : null}
            {data.activeWork.cartItemCount > 0 ? (
              <p className="text-xs text-[var(--color-ink-muted)]">
                {t("overview.cartItemsSummary", { count: data.activeWork.cartItemCount })}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-[var(--color-ink-muted)]">{t("overview.noActiveWork")}</p>
        )}
      </section>

      {isScanStageRole &&
      (data.roleQueue.queueRole === "checker" ||
        data.roleQueue.queueRole === "packer" ||
        data.roleQueue.queueRole === "loader") ? (
        <InstantScanStagePanel
          locale={locale}
          warehouseId={data.warehouseId}
          role={data.roleQueue.queueRole}
          nextOrders={data.roleQueue.nextOrders}
          completedTodayCount={data.roleQueue.completedTodayCount}
        />
      ) : entries.length === 0 ? (
        <EmptyState title={t("overview.title")} description={t("overview.noActiveWork")} />
      ) : (
        <div className={metricGridClass}>
          {entries.map((entry) => (
            <MetricCard
              key={entry.key}
              label={t(`overview.queueLabels.${entry.key}`)}
              value={entry.value}
              tone={entry.value > 0 ? "info" : "neutral"}
            />
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {data.shortcuts.map((shortcut, index) => {
          const isPrimary = index === 0;
          return (
            <Link
              key={shortcut.key}
              href={`/${locale}${shortcut.href}`}
              data-cta-tier={isPrimary ? "primary" : "secondary"}
              className={
                isPrimary
                  ? "inline-flex min-h-11 items-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)]"
                  : "inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
              }
            >
              {t(`overview.actionLabels.${shortcut.key}`)}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function AuditorOverviewView({
  locale,
  data,
}: {
  readonly locale: string;
  readonly data: AuditorOverviewResponse;
}) {
  const t = useTranslations();

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <MetricCard
          label={t("overview.auditorQueued")}
          value={data.recountQueue.openBlindRecountCount}
          tone="info"
          href={`/${locale}/w/${data.warehouseId}/audit?tab=recounts`}
        />
        <MetricCard
          label={t("overview.auditorInProgress")}
          value={data.recountQueue.myInProgressRecountTaskId ? 1 : 0}
          tone={data.recountQueue.hasActiveWork ? "warning" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/audit?tab=recounts`}
        />
      </div>

      {data.recountQueue.myInProgressRecountBinBarcode ? (
        <p className="text-xs text-[var(--color-ink-muted)]">
          {t("overview.auditorActiveBin", {
            barcode: data.recountQueue.myInProgressRecountBinBarcode,
          })}
        </p>
      ) : null}

      {data.recountQueue.assignedBins.length > 0 ? (
        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--color-ink)]">
            {t("overview.assignedBinsTitle")}
          </h2>
          <ul className="divide-y divide-[var(--color-border)] text-sm">
            {data.recountQueue.assignedBins.map((bin) => (
              <li key={bin.taskId} className="flex items-center justify-between gap-2 py-2">
                <span className="font-mono font-medium text-[var(--color-ink)]">
                  {bin.binBarcode}
                </span>
                <div className="flex items-center gap-2">
                  <StatusBadge variant={bin.status === "in_progress" ? "warning" : "info"}>
                    {t(`overview.taskStatuses.${bin.status}`)}
                  </StatusBadge>
                  <Link
                    href={`/${locale}/w/${data.warehouseId}/audit/recounts/${bin.taskId}`}
                    className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                  >
                    <span>{t("overview.openOrderAction")}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Link
          href={`/${locale}/w/${data.warehouseId}/audit?tab=recounts`}
          data-cta-tier="primary"
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)]"
        >
          {t("overview.actionLabels.open_recount_queue")}
        </Link>
        {data.recountQueue.myInProgressRecountTaskId ? (
          <Link
            href={`/${locale}/w/${data.warehouseId}/audit/recounts/${data.recountQueue.myInProgressRecountTaskId}`}
            data-cta-tier="secondary"
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("overview.resumeRecount")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export function OperationalOverviewClient({
  locale,
  warehouseId,
  warehouseName,
  initialData,
  sandboxResetSlot,
}: OperationalOverviewClientProps) {
  const t = useTranslations();
  const { isPollingActive } = useIdleVisibilityGate(OVERVIEW_IDLE_TIMEOUT_MS);

  const query = useQuery<OperationalOverviewResponse>({
    queryKey: ["analytics", "overview", warehouseId, initialData.activeRole],
    initialData,
    refetchInterval: resolveOverviewRefetchInterval(isPollingActive),
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const response = await fetch(`/api/w/${warehouseId}/analytics/overview`, {
        cache: "no-store",
      });
      if (response.status !== 200) {
        throw new Error(`Overview fetch failed with status ${response.status}`);
      }
      return (await response.json()) as OperationalOverviewResponse;
    },
  });

  const data = query.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
            {warehouseName}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("overview.subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge variant={isPollingActive ? "success" : "neutral"}>
            {isPollingActive
              ? t("overview.pollingActiveUpdatedJustNow")
              : t("overview.pollingPaused")}
          </StatusBadge>
          <button
            type="button"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            aria-label={t("overview.refreshManual")}
            title={t("overview.refreshManual")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {query.isError ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <ErrorAlert variant="error" message={t("errors.INTERNAL_ERROR")} />
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t("overview.retry")}
          </Button>
        </div>
      ) : null}

      {!data ? (
        <PageSkeleton lines={5} loadingLabel={t("common.loading")} />
      ) : data.viewKind === "management" ? (
        <ManagementOverviewView locale={locale} data={data} sandboxResetSlot={sandboxResetSlot} />
      ) : data.viewKind === "auditor" ? (
        <AuditorOverviewView locale={locale} data={data} />
      ) : (
        <FloorOverviewView locale={locale} data={data} />
      )}
    </div>
  );
}
