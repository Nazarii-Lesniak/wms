"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useIdleVisibilityGate } from "@/shared/polling";
import { Button, EmptyState, ErrorAlert, MetricCard, PageSkeleton, StatusBadge } from "@/shared/ui";
import {
  type AuditorOverviewResponse,
  type FloorOverviewResponse,
  type FloorRoleQueue,
  type ManagementOverviewResponse,
  type OperationalOverviewResponse,
  OVERVIEW_IDLE_TIMEOUT_MS,
  OVERVIEW_POLL_INTERVAL_MS,
} from "../domain";

export function resolveOverviewRefetchInterval(isPollingActive: boolean): number | false {
  return isPollingActive ? OVERVIEW_POLL_INTERVAL_MS : false;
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
          value={data.stockSummary.occupiedStorageBinCount}
          tone="success"
          href={`/${locale}/w/${data.warehouseId}/topology`}
        />
        <MetricCard
          label={t("overview.frozenBins")}
          value={data.frozenBins.totalFrozenCount}
          tone={data.frozenBins.totalFrozenCount > 0 ? "warning" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/topology`}
        />
        <MetricCard
          label={t("overview.shortPickFreezes")}
          value={data.frozenBins.byOrigin.shortPick}
          tone={data.frozenBins.byOrigin.shortPick > 0 ? "warning" : "neutral"}
        />
        <MetricCard
          label={t("overview.pendingAdjustments")}
          value={data.pendingDiscrepancyAdjustmentCount}
          tone={data.pendingDiscrepancyAdjustmentCount > 0 ? "warning" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/audit`}
        />
        <MetricCard
          label={t("overview.shortageAlerts")}
          value={totalOpenShortages}
          tone={totalOpenShortages > 0 ? "danger" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/outbound`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--color-ink)]">
            {t("overview.activeTasks")}
          </h2>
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

        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--color-ink)]">
            {t("overview.documentProgress")}
          </h2>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[var(--color-ink-muted)]">
                {t("overview.asnProgressLabel")}
              </span>
              <span className="font-semibold text-[var(--color-ink)] tabular-nums">
                {data.documentProgress.asns.draft}/{data.documentProgress.asns.expected}/
                {data.documentProgress.asns.inReceiving}/{data.documentProgress.asns.discrepancy}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--color-ink-muted)]">
                {t("overview.outboundProgressLabel")}
              </span>
              <span className="font-semibold text-[var(--color-ink)] tabular-nums">
                {data.documentProgress.outboundOrders.new}/
                {data.documentProgress.outboundOrders.allocated}/
                {data.documentProgress.outboundOrders.inPicking}/
                {data.documentProgress.outboundOrders.picked}/
                {data.documentProgress.outboundOrders.checked}/
                {data.documentProgress.outboundOrders.packed}
              </span>
            </div>
            <div className="flex flex-wrap gap-3 text-xs text-[var(--color-ink-muted)]">
              <span>
                {t("overview.outboundOnHold", {
                  count: data.documentProgress.outboundOrders.onHoldCount,
                })}
              </span>
              <span>
                {t("overview.outboundVipOpen", {
                  count: data.documentProgress.outboundOrders.vipOpenCount,
                })}
              </span>
              <span>
                {t("overview.shortShipped30d", {
                  count: data.shortageAlerts.shortShippedLast30DaysCount,
                })}
              </span>
            </div>
            <div className="flex flex-wrap gap-3 text-xs text-[var(--color-ink-muted)]">
              <span>
                {t("overview.freezeOriginManual", { count: data.frozenBins.byOrigin.manual })}
              </span>
              <span>
                {t("overview.freezeOriginCycleCount", {
                  count: data.frozenBins.byOrigin.cycleCount,
                })}
              </span>
              <span>
                {t("overview.freezeOriginShortPick", {
                  count: data.frozenBins.byOrigin.shortPick,
                })}
              </span>
            </div>
          </div>

          {data.frozenBins.shortPickReasons.length > 0 ? (
            <div className="mt-4 border-t border-[var(--color-border)] pt-3">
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

function FloorOverviewView({
  locale,
  data,
}: {
  readonly locale: string;
  readonly data: FloorOverviewResponse;
}) {
  const t = useTranslations();
  const entries = getFloorQueueEntries(data.roleQueue);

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

      {entries.length === 0 ? (
        <EmptyState title={t("overview.title")} description={t("overview.noActiveWork")} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
        {data.shortcuts.map((shortcut) => (
          <Link
            key={shortcut.key}
            href={`/${locale}${shortcut.href}`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-white hover:opacity-90"
          >
            {t(`overview.actionLabels.${shortcut.key}`)}
          </Link>
        ))}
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
      <h2 className="text-base font-semibold text-[var(--color-ink)]">
        {t("overview.auditorTitle")}
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <MetricCard
          label={t("overview.auditorQueued")}
          value={data.recountQueue.openBlindRecountCount}
          tone="info"
          href={`/${locale}/w/${data.warehouseId}/audit`}
        />
        <MetricCard
          label={t("overview.auditorInProgress")}
          value={data.recountQueue.myInProgressRecountTaskId ? 1 : 0}
          tone={data.recountQueue.hasActiveWork ? "warning" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/audit`}
        />
      </div>

      {data.recountQueue.myInProgressRecountBinBarcode ? (
        <p className="text-xs text-[var(--color-ink-muted)]">
          {t("overview.auditorActiveBin", {
            barcode: data.recountQueue.myInProgressRecountBinBarcode,
          })}
        </p>
      ) : null}

      {data.recountQueue.myInProgressRecountTaskId ? (
        <Link
          href={`/${locale}/w/${data.warehouseId}/audit/recounts/${data.recountQueue.myInProgressRecountTaskId}`}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-white hover:opacity-90"
        >
          {t("overview.resumeRecount")}
        </Link>
      ) : null}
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
            {isPollingActive ? t("overview.pollingActive") : t("overview.pollingPaused")}
          </StatusBadge>
          <StatusBadge variant="info">{t(`roles.${initialData.activeRole}`)}</StatusBadge>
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
