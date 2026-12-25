"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  AbcParetoChart,
  Button,
  DailyFlowChart,
  DataTable,
  ErrorAlert,
  MetricCard,
  PageSkeleton,
  SelectField,
  StatusBadge,
  Toast,
  ZoneFillBarChart,
} from "@/shared/ui";
import {
  ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS,
  type AnalyticalDashboardResponse,
  type DeadStockLotItem,
  type ShrinkageReasonBreakdown,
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
  const [baseUom, setBaseUom] = useState<string>(initialData?.filters.selectedBaseUom ?? "piece");
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [errorKey, setErrorKey] = useState<string | null>(initialErrorKey);
  const [refreshing, setRefreshing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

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
    enabled: !accessDenied && !errorKey,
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
    setToastMessage(null);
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
      setToastMessage(t("analytics.refreshSuccess"));
    } catch {
      setErrorKey("errors.INTERNAL_ERROR");
    } finally {
      setRefreshing(false);
    }
  }

  const data = query.data ?? initialData;
  const availableUoms = data?.filters.availableBaseUoms.map((u) => u.baseUom) ?? [baseUom];

  const renderDeadStockColumns = (showStatusBadge: boolean) => [
    {
      key: "sku",
      header: t("analytics.colSku"),
      renderCell: (row: DeadStockLotItem) => (
        <span className="font-medium text-[var(--color-ink)]">
          {row.skuCode} — {row.skuName}
        </span>
      ),
    },
    {
      key: "bin",
      header: t("analytics.colBin"),
      renderCell: (row: DeadStockLotItem) => (
        <span className="font-mono text-xs">{row.binCanonicalAddress}</span>
      ),
    },
    {
      key: "batch",
      header: t("analytics.colBatch"),
      renderCell: (row: DeadStockLotItem) => row.batchNumber ?? "—",
    },
    {
      key: "quantity",
      header: t("analytics.colQuantity"),
      align: "right" as const,
      renderCell: (row: DeadStockLotItem) => `${row.quantityOnHand} ${row.baseUom}`,
    },
    {
      key: "age",
      header: t("analytics.colAgeDays"),
      align: "right" as const,
      renderCell: (row: DeadStockLotItem) => row.ageDays,
    },
    ...(showStatusBadge
      ? [
          {
            key: "status",
            header: t("analytics.colStatus"),
            renderCell: (row: DeadStockLotItem) => (
              <div className="flex flex-wrap gap-1">
                {row.isBatchOnHold ? (
                  <StatusBadge variant="warning">{t("analytics.batchHoldBadge")}</StatusBadge>
                ) : null}
                {row.isExpired ? (
                  <StatusBadge variant="danger">{t("analytics.expiredBadge")}</StatusBadge>
                ) : null}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6" data-locale={locale}>
      {toastMessage ? <Toast message={toastMessage} variant="success" /> : null}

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

      {errorKey ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <ErrorAlert variant="error" message={t(errorKey)} />
          {errorKey === "errors.reasons.analytics_unsupported_filter" ? (
            <Button
              variant="secondary"
              onClick={() => applyFilterUrl(30, 30, availableUoms[0] ?? "piece")}
            >
              {t("analytics.resetFilters")}
            </Button>
          ) : null}
        </div>
      ) : null}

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
          {data.history.isShortForPeriod || data.history.isShortForDeadStock ? (
            <ErrorAlert
              variant="info"
              message={t("analytics.shortHistoryCaveat", {
                recorded: data.history.recordedCalendarDays,
                selected: Math.max(data.filters.periodDays, data.filters.deadStockDays),
              })}
            />
          ) : null}

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
            <h2 className="text-base font-semibold text-[var(--color-ink)]">
              {t("analytics.spaceUtilization")}
            </h2>
            <ZoneFillBarChart
              zones={data.spaceUtilization.zones.map((z) => ({
                zoneId: z.zoneId,
                zoneCode: z.zoneCode,
                zoneName: z.zoneDisplayName,
                activeBinsCount: z.activeStorageBinCount,
                occupiedBinsCount: z.occupiedStorageBinCount,
                frozenBinsCount: z.softFrozenBinCount,
                fillRatePercent: z.fillRatePercent,
              }))}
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
                  count: data.abcClassification.zeroVolumeActiveSkuCount,
                })}
              </span>
            </div>
            <AbcParetoChart
              items={data.abcClassification.items.map((item) => ({
                skuId: item.skuId,
                skuCode: item.skuCode,
                skuName: item.skuName,
                shippedQuantity: item.dispatchedQuantity,
                sharePercent: item.sharePercent,
                cumulativePercent: item.cumulativeSharePercent,
                abcClass: item.classification,
              }))}
              emptyLabel={t("analytics.noShippedVolume")}
            />
          </section>

          <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
            <h2 className="text-base font-semibold text-[var(--color-ink)]">
              {t("analytics.deadStockTitle")}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <MetricCard
                label={t("analytics.actionableDeadStock")}
                value={data.deadStock.actionableLotCount}
                tone={data.deadStock.actionableLotCount > 0 ? "warning" : "success"}
              />
              <MetricCard
                label={t("analytics.heldOrExpiredDeadStock")}
                value={data.deadStock.excludedHeldOrExpiredLotCount}
                tone={data.deadStock.excludedHeldOrExpiredLotCount > 0 ? "danger" : "neutral"}
              />
            </div>

            {data.deadStock.actionableLots.length === 0 &&
            data.deadStock.excludedLots.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-muted)]">{t("analytics.noDeadStock")}</p>
            ) : (
              <div className="space-y-4">
                {data.deadStock.actionableLots.length > 0 ? (
                  <DataTable
                    rows={data.deadStock.actionableLots}
                    getRowKey={(row) => `${row.binId}:${row.skuId}:${row.batchId ?? "none"}`}
                    columns={renderDeadStockColumns(false)}
                    renderMobileCard={(row) => (
                      <div className="space-y-1 text-sm">
                        <p className="font-semibold text-[var(--color-ink)]">
                          {row.skuCode} — {row.skuName}
                        </p>
                        <p className="text-xs text-[var(--color-ink-muted)]">
                          {row.binCanonicalAddress} · {row.quantityOnHand} {row.baseUom} ·{" "}
                          {row.ageDays}d
                        </p>
                      </div>
                    )}
                  />
                ) : null}

                {data.deadStock.excludedLots.length > 0 ? (
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-[var(--color-ink)]">
                      {t("analytics.heldOrExpiredDeadStock")}
                    </h3>
                    <DataTable
                      rows={data.deadStock.excludedLots}
                      getRowKey={(row) =>
                        `excluded:${row.binId}:${row.skuId}:${row.batchId ?? "none"}`
                      }
                      columns={renderDeadStockColumns(true)}
                      renderMobileCard={(row) => (
                        <div className="space-y-1 text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-semibold text-[var(--color-ink)]">
                              {row.skuCode} — {row.skuName}
                            </p>
                            {row.isBatchOnHold ? (
                              <StatusBadge variant="warning">
                                {t("analytics.batchHoldBadge")}
                              </StatusBadge>
                            ) : null}
                            {row.isExpired ? (
                              <StatusBadge variant="danger">
                                {t("analytics.expiredBadge")}
                              </StatusBadge>
                            ) : null}
                          </div>
                          <p className="text-xs text-[var(--color-ink-muted)]">
                            {row.binCanonicalAddress} · {row.quantityOnHand} {row.baseUom} ·{" "}
                            {row.ageDays}d
                          </p>
                        </div>
                      )}
                    />
                  </div>
                ) : null}
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
            <h2 className="text-base font-semibold text-[var(--color-ink)]">
              {t("analytics.flowTrendsTitle")}
            </h2>
            <DailyFlowChart
              days={data.flowTrends.points.map((point) => ({
                day: point.date,
                inboundQuantity: point.inboundSupplierReceiptQuantity,
                outboundQuantity: point.outboundDispatchQuantity,
                returnToSupplierQuantity: point.quarantineReturnToSupplierQuantity,
                isPartialToday: point.isPartialCurrentDay,
              }))}
              inboundLabel={t("analytics.inboundSeries")}
              outboundLabel={t("analytics.outboundSeries")}
              returnToSupplierLabel={t("analytics.returnToSupplierSeries")}
              partialTodayLabel={t("analytics.partialTodayLabel")}
            />
          </section>

          <section className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--color-ink)]">
                {t("analytics.exceptionsTitle")}
              </h2>
              {data.selfApprovals.totalSelfApprovedCount > 0 ? (
                <StatusBadge variant="info">{t("analytics.selfApprovedBadge")}</StatusBadge>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label={t("analytics.checkerDiscrepancies")}
                value={data.exceptions.checkerDiscrepancyLineCount}
                tone="warning"
              />
              <MetricCard
                label={t("analytics.shortPickEvents")}
                value={data.exceptions.distinctShortPickFreezeHoldCount}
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

            {data.exceptions.nonDoubleCountCaveat ? (
              <ErrorAlert variant="info" message={t("analytics.nonDoubleCountCaveat")} />
            ) : null}

            {data.selfApprovals.records.length > 0 ? (
              <div className="space-y-2 pt-2">
                <h3 className="text-sm font-semibold text-[var(--color-ink)]">
                  {t("analytics.selfApprovalsTitle")}
                </h3>
                <ul className="space-y-2 text-sm">
                  {data.selfApprovals.records.map((record) => (
                    <li
                      key={record.adjustmentId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs">{record.binCanonicalAddress}</span>
                        <StatusBadge variant="info">
                          {record.selfApprovalBadge === "sandbox_self_approved"
                            ? t("analytics.selfApprovalSandboxBadge")
                            : t("analytics.selfApprovalSoleSupervisorBadge")}
                        </StatusBadge>
                      </div>
                      <Link
                        href={`/${locale}/w/${warehouseId}${record.reviewPath}`}
                        className="text-xs font-medium text-[var(--color-accent)] hover:underline"
                      >
                        {t("analytics.openAuditRecord")}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--color-ink)]">
                {t("analytics.shrinkageTitle")}
              </h2>
              {data.selfApprovals.totalSelfApprovedCount > 0 ? (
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
                value={data.shrinkageAndSurplus.quarantineScrapQuantity}
                tone="warning"
              />
              <MetricCard
                label={t("analytics.totalSurplus")}
                value={data.shrinkageAndSurplus.totalSurplusQuantity}
                tone="success"
              />
            </div>

            {data.shrinkageAndSurplus.byReasonCode.length > 0 ? (
              <DataTable
                rows={data.shrinkageAndSurplus.byReasonCode}
                getRowKey={(row: ShrinkageReasonBreakdown) => `${row.reasonCode}:${row.direction}`}
                columns={[
                  {
                    key: "reasonCode",
                    header: t("analytics.colReasonCode"),
                    renderCell: (row: ShrinkageReasonBreakdown) => row.reasonCode,
                  },
                  {
                    key: "direction",
                    header: t("analytics.colDirection"),
                    renderCell: (row: ShrinkageReasonBreakdown) =>
                      t(`analytics.directions.${row.direction}`),
                  },
                  {
                    key: "quantity",
                    header: t("analytics.colQuantity"),
                    align: "right",
                    renderCell: (row: ShrinkageReasonBreakdown) => row.quantity,
                  },
                ]}
                renderMobileCard={(row: ShrinkageReasonBreakdown) => (
                  <div className="flex items-center justify-between text-sm">
                    <span>
                      {row.reasonCode} ({t(`analytics.directions.${row.direction}`)})
                    </span>
                    <span className="font-semibold tabular-nums">{row.quantity}</span>
                  </div>
                )}
              />
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
