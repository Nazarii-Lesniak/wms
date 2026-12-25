"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  AbcParetoChart,
  Button,
  DailyFlowChart,
  ErrorAlert,
  MetricCard,
  PageSkeleton,
  SelectField,
  StatusBadge,
  ZoneFillBarChart,
} from "@/shared/ui";
import {
  ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS,
  type AnalyticalDashboardResponse,
} from "../domain";

export const ANALYTICAL_DASHBOARD_QUERY_OPTIONS = {
  refetchInterval: false as const,
  refetchOnWindowFocus: false as const,
};

export interface AnalyticalDashboardClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly initialData: AnalyticalDashboardResponse | null;
  readonly initialErrorKey?: string | null;
  readonly accessDenied?: boolean;
}

export function AnalyticalDashboardClient({
  locale,
  warehouseId,
  initialData,
  initialErrorKey = null,
  accessDenied = false,
}: AnalyticalDashboardClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  const [periodDays, setPeriodDays] = useState<number>(initialData?.filters.periodDays ?? 30);
  const [deadStockDays, setDeadStockDays] = useState<number>(
    initialData?.filters.deadStockDays ?? 30,
  );
  const [baseUom, setBaseUom] = useState<string>(initialData?.filters.baseUom ?? "piece");
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [errorKey, setErrorKey] = useState<string | null>(initialErrorKey);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (cooldownSeconds <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const queryKey = [
    "analytics",
    "dashboard",
    warehouseId,
    periodDays,
    deadStockDays,
    baseUom,
  ] as const;

  const query = useQuery<AnalyticalDashboardResponse | null>({
    queryKey,
    initialData: initialData ?? undefined,
    enabled: !accessDenied && !initialErrorKey,
    ...ANALYTICAL_DASHBOARD_QUERY_OPTIONS,
    queryFn: async () => {
      const params = new URLSearchParams({
        periodDays: String(periodDays),
        deadStockDays: String(deadStockDays),
        baseUom,
        refresh: "false",
      });
      const response = await fetch(
        `/api/w/${warehouseId}/analytics/dashboard?${params.toString()}`,
        { cache: "no-store" },
      );
      if (response.status === 400) {
        setErrorKey("errors.reasons.analytics_unsupported_filter");
        return null;
      }
      if (response.status === 403) {
        setErrorKey("errors.reasons.analytics_management_role_required");
        return null;
      }
      if (response.status !== 200) {
        setErrorKey("errors.INTERNAL_ERROR");
        return null;
      }
      setErrorKey(null);
      return (await response.json()) as AnalyticalDashboardResponse;
    },
  });

  if (accessDenied) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
          {t("analytics.accessDeniedTitle")}
        </h1>
        <ErrorAlert variant="warning" message={t("analytics.accessDeniedDescription")} />
      </div>
    );
  }

  function applyFilterUrl(nextPeriod: number, nextDeadStock: number, nextUom: string) {
    setErrorKey(null);
    setPeriodDays(nextPeriod);
    setDeadStockDays(nextDeadStock);
    setBaseUom(nextUom);
    const params = new URLSearchParams({
      periodDays: String(nextPeriod),
      deadStockDays: String(nextDeadStock),
      baseUom: nextUom,
    });
    router.replace(`${pathname}?${params.toString()}`);
  }

  async function handleManualRefresh() {
    if (cooldownSeconds > 0 || refreshing) {
      return;
    }
    setRefreshing(true);
    setErrorKey(null);
    try {
      const params = new URLSearchParams({
        periodDays: String(periodDays),
        deadStockDays: String(deadStockDays),
        baseUom,
        refresh: "true",
      });
      const response = await fetch(
        `/api/w/${warehouseId}/analytics/dashboard?${params.toString()}`,
        { cache: "no-store" },
      );
      if (response.status === 429) {
        const retryHeader = Number(response.headers.get("Retry-After") ?? "5");
        const seconds = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 5;
        setCooldownSeconds(seconds);
        setErrorKey("errors.reasons.analytics_refresh_cooldown_active");
        return;
      }
      if (response.status === 400) {
        setErrorKey("errors.reasons.analytics_unsupported_filter");
        return;
      }
      if (response.status !== 200) {
        setErrorKey("errors.INTERNAL_ERROR");
        return;
      }
      const nextData = (await response.json()) as AnalyticalDashboardResponse;
      queryClient.setQueryData(queryKey, nextData);
      setCooldownSeconds(ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS);
    } catch {
      setErrorKey("errors.INTERNAL_ERROR");
    } finally {
      setRefreshing(false);
    }
  }

  const data = query.data ?? initialData;
  const availableUoms = data?.filters.availableBaseUoms ?? [baseUom];

  return (
    <div className="space-y-6" data-locale={locale}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
            {t("analytics.title")}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("analytics.subtitle")}</p>
        </div>
        <Button
          variant="secondary"
          disabled={cooldownSeconds > 0 || refreshing}
          pending={refreshing}
          onClick={handleManualRefresh}
        >
          <RefreshCw className="h-4 w-4" />
          <span>
            {cooldownSeconds > 0
              ? t("analytics.refreshCooldown", { seconds: cooldownSeconds })
              : t("analytics.refreshButton")}
          </span>
        </Button>
      </div>

      {errorKey ? <ErrorAlert variant="error" message={t(errorKey)} /> : null}

      <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4 sm:grid-cols-3">
        <SelectField
          label={t("analytics.periodLabel")}
          value={String(periodDays)}
          onChange={(event) => applyFilterUrl(Number(event.target.value), deadStockDays, baseUom)}
          options={[7, 30, 90].map((days) => ({
            value: String(days),
            label: t("analytics.daysOption", { days }),
          }))}
        />
        <SelectField
          label={t("analytics.deadStockLabel")}
          value={String(deadStockDays)}
          onChange={(event) => applyFilterUrl(periodDays, Number(event.target.value), baseUom)}
          options={[30, 60, 90].map((days) => ({
            value: String(days),
            label: t("analytics.daysOption", { days }),
          }))}
        />
        <SelectField
          label={t("analytics.baseUomLabel")}
          value={baseUom}
          onChange={(event) => applyFilterUrl(periodDays, deadStockDays, event.target.value)}
          options={availableUoms.map((uom) => ({
            value: uom,
            label: uom,
          }))}
        />
      </div>

      {!data ? (
        query.isLoading ? (
          <PageSkeleton lines={6} loadingLabel={t("common.loading")} />
        ) : null
      ) : (
        <div className="space-y-6">
          {data.history.isShortHistory ? (
            <ErrorAlert
              variant="info"
              message={t("analytics.shortHistoryCaveat", {
                recorded: data.history.recordedDays,
                selected: Math.max(data.filters.periodDays, data.filters.deadStockDays),
              })}
            />
          ) : null}

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
            <h2 className="text-base font-semibold text-[var(--color-ink)]">
              {t("analytics.spaceUtilization")}
            </h2>
            <ZoneFillBarChart
              zones={data.spaceUtilization.zones}
              frozenLabel={(count) => t("analytics.softFreezeCount", { count })}
              noCapacityLabel={t("analytics.noCapacityDash")}
            />
          </section>

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--color-ink)]">
                {t("analytics.abcClassification")}
              </h2>
              <span className="text-xs text-[var(--color-ink-muted)]">
                {t("analytics.zeroVolumeSkus", {
                  count: data.abcClassification.zeroVolumeActiveSkusCount,
                })}
              </span>
            </div>
            <AbcParetoChart
              items={data.abcClassification.items}
              emptyLabel={t("analytics.noShippedVolume")}
            />
          </section>

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
            <h2 className="text-base font-semibold text-[var(--color-ink)]">
              {t("analytics.deadStockTitle")}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <MetricCard
                label={t("analytics.actionableDeadStock")}
                value={data.deadStock.actionableCount}
                tone={data.deadStock.actionableCount > 0 ? "warning" : "success"}
              />
              <MetricCard
                label={t("analytics.heldOrExpiredDeadStock")}
                value={data.deadStock.heldOrExpiredCount}
                tone={data.deadStock.heldOrExpiredCount > 0 ? "danger" : "neutral"}
              />
            </div>
            {data.deadStock.actionableLots.length === 0 &&
            data.deadStock.heldOrExpiredLots.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-muted)]">{t("analytics.noDeadStock")}</p>
            ) : null}
          </section>

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
            <h2 className="text-base font-semibold text-[var(--color-ink)]">
              {t("analytics.flowTrendsTitle")}
            </h2>
            <DailyFlowChart
              days={data.flowTrends.days}
              inboundLabel={t("analytics.inboundSeries")}
              outboundLabel={t("analytics.outboundSeries")}
              returnToSupplierLabel={t("analytics.returnToSupplierSeries")}
            />
          </section>

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--color-ink)]">
                {t("analytics.exceptionsTitle")}
              </h2>
              {data.cycleCountAccuracy.selfApprovedCount > 0 ? (
                <StatusBadge variant="info">{t("analytics.selfApprovedBadge")}</StatusBadge>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label={t("analytics.checkerDiscrepancies")}
                value={data.exceptions.checkerDiscrepancyLinesCount}
                tone="warning"
              />
              <MetricCard
                label={t("analytics.shortPickEvents")}
                value={data.exceptions.distinctShortPickFreezeCount}
                tone="warning"
              />
              <MetricCard
                label={t("analytics.cycleCountAccuracy")}
                value={
                  data.cycleCountAccuracy.accuracyPercent === null
                    ? "—"
                    : `${data.cycleCountAccuracy.accuracyPercent}%`
                }
                tone="info"
              />
              <MetricCard
                label={t("analytics.pendingReviewCount")}
                value={data.cycleCountAccuracy.pendingReviewCount}
                tone="neutral"
              />
            </div>
          </section>

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--color-ink)]">
                {t("analytics.shrinkageTitle")}
              </h2>
              {data.shrinkageAndSurplus.selfApprovedCount > 0 ? (
                <StatusBadge variant="info">{t("analytics.selfApprovedBadge")}</StatusBadge>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <MetricCard
                label={t("analytics.totalWriteOff")}
                value={data.shrinkageAndSurplus.totalWriteOffQuantity}
                tone="danger"
              />
              <MetricCard
                label={t("analytics.quarantineWriteOff")}
                value={data.shrinkageAndSurplus.quarantineWriteOffQuantity}
                tone="warning"
              />
              <MetricCard
                label={t("analytics.totalSurplus")}
                value={data.shrinkageAndSurplus.totalSurplusQuantity}
                tone="success"
              />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
