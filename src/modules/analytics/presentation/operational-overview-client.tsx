"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useIdleVisibilityGate } from "@/shared/polling";
import { EmptyState, ErrorAlert, MetricCard, PageSkeleton, StatusBadge } from "@/shared/ui";
import {
  type AuditorOverviewResponse,
  type FloorOverviewResponse,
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

function quickActionHref(locale: string, warehouseId: string, actionId: string): string {
  switch (actionId) {
    case "review_adjustments":
      return `/${locale}/w/${warehouseId}/audit`;
    case "launch_cycle_count":
      return `/${locale}/w/${warehouseId}/audit`;
    case "manage_freeze_holds":
      return `/${locale}/w/${warehouseId}/topology`;
    case "manage_staff":
      return `/${locale}/w/${warehouseId}/staff`;
    case "warehouse_settings":
      return `/${locale}/w/${warehouseId}/settings`;
    default:
      return `/${locale}/w/${warehouseId}/analytics`;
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

  return (
    <div className="space-y-6">
      {data.showSandboxAgeNudge && data.sandboxAgeDays !== null ? (
        <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              {t("sandbox.ageNudgeTitle", { days: data.sandboxAgeDays })}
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
          value={data.stockedActiveSkusCount}
          tone="info"
          href={`/${locale}/w/${data.warehouseId}/catalog`}
        />
        <MetricCard
          label={t("overview.occupiedBins")}
          value={data.stockedActiveBinsCount}
          tone="success"
          href={`/${locale}/w/${data.warehouseId}/topology`}
        />
        <MetricCard
          label={t("overview.frozenBins")}
          value={data.frozenBinsCount}
          tone={data.frozenBinsCount > 0 ? "warning" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/topology`}
        />
        <MetricCard
          label={t("overview.shortPickFreezes")}
          value={data.shortPickFreezeCount}
          tone={data.shortPickFreezeCount > 0 ? "warning" : "neutral"}
        />
        <MetricCard
          label={t("overview.pendingAdjustments")}
          value={data.pendingAdjustmentsCount}
          tone={data.pendingAdjustmentsCount > 0 ? "warning" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/audit`}
        />
        <MetricCard
          label={t("overview.shortageAlerts")}
          value={data.outboundShortageAlertsCount}
          tone={data.outboundShortageAlertsCount > 0 ? "danger" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/outbound`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--color-ink)]">
            {t("overview.activeTasks")}
          </h2>
          {data.activeTaskCounts.length === 0 ? (
            <p className="text-xs text-[var(--color-ink-muted)]">{t("overview.noActiveWork")}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.activeTaskCounts.map((item) => (
                <li
                  key={`${item.taskType}:${item.status}`}
                  className="flex items-center justify-between"
                >
                  <span className="text-[var(--color-ink-muted)]">
                    {item.taskType} ({item.status})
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
            {t("overview.quickActions")}
          </h2>
          <div className="flex flex-wrap gap-2">
            {data.allowedQuickActions.map((actionId) => (
              <Link
                key={actionId}
                href={quickActionHref(locale, data.warehouseId, actionId)}
                className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
              >
                {actionId.replaceAll("_", " ")}
              </Link>
            ))}
          </div>
        </section>
      </div>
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
  const entries = Object.entries(data.queues);

  return (
    <div className="space-y-6">
      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
        <h2 className="mb-2 text-sm font-semibold text-[var(--color-ink)]">
          {t("overview.myActiveWork")}
        </h2>
        {data.activeTaskOrCart.hasActiveWork ? (
          <p className="text-sm text-[var(--color-ink)]">
            {data.activeTaskOrCart.taskType} ({data.activeTaskOrCart.status})
          </p>
        ) : (
          <p className="text-xs text-[var(--color-ink-muted)]">{t("overview.noActiveWork")}</p>
        )}
      </section>

      {entries.length === 0 ? (
        <EmptyState title={t("overview.title")} description={t("overview.noActiveWork")} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map(([key, value]) => (
            <MetricCard
              key={key}
              label={key.replace(/([A-Z])/g, " $1").trim()}
              value={value}
              tone={value > 0 ? "info" : "neutral"}
            />
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {data.shortcuts.map((shortcut) => (
          <Link
            key={shortcut.id}
            href={`/${locale}${shortcut.href}`}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-white hover:opacity-90"
          >
            {shortcut.id.replaceAll("_", " ")}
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
          value={data.blindRecountQueues.queuedCount}
          tone="info"
          href={`/${locale}/w/${data.warehouseId}/audit`}
        />
        <MetricCard
          label={t("overview.auditorInProgress")}
          value={data.blindRecountQueues.inProgressByMeCount}
          tone={data.blindRecountQueues.inProgressByMeCount > 0 ? "warning" : "neutral"}
          href={`/${locale}/w/${data.warehouseId}/audit`}
        />
      </div>

      {data.activeRecountTaskId ? (
        <Link
          href={`/${locale}/w/${data.warehouseId}/audit/recounts/${data.activeRecountTaskId}`}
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

      {query.isError ? <ErrorAlert variant="error" message={t("errors.INTERNAL_ERROR")} /> : null}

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
