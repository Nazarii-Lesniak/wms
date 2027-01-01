import type { AppError, Result } from "@/shared/errors";
import {
  CROSS_MODULE_PROVIDER_KEYS,
  getCrossModuleProviderOrDefault,
  setCrossModuleProvider,
} from "@/shared/runtime";
import {
  type AnalyticalDashboardQueryInput,
  createAnalyticsUseCases,
} from "./application/analytics-use-cases";
import type { AnalyticsPorts } from "./application/ports";
import { AnalyticsReadRepository, AnalyticsRefreshCooldownRepository } from "./infrastructure";

export type AnalyticsBalanceViewLogger = (input: {
  readonly warehouseId: string;
  readonly userId: string;
  readonly activeRole: "warehouse_manager" | "system_administrator";
}) => Promise<void>;

const noopAnalyticsBalanceViewLogger: AnalyticsBalanceViewLogger = async () => {};

export function setAnalyticsBalanceViewLogger(logger: AnalyticsBalanceViewLogger): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.ANALYTICS_BALANCE_VIEW_LOGGER, logger);
}

function withAnalyticsLog<T>(
  operation: string,
  warehouseId: string,
  actorUserId: string,
  fn: () => Promise<Result<T, AppError>>,
): Promise<Result<T, AppError>> {
  const startedAt = Date.now();
  return fn().then((result) => {
    console.info(
      JSON.stringify({
        module: "analytics",
        operation,
        warehouseId,
        actorUserId,
        durationMs: Date.now() - startedAt,
        outcome: result.ok ? "ok" : result.error.code,
      }),
    );
    return result;
  });
}

function buildDefaultAnalyticsPorts(): AnalyticsPorts {
  const readRepo = new AnalyticsReadRepository();
  const cooldownRepo = new AnalyticsRefreshCooldownRepository();

  return {
    now: () => new Date(),
    findMembership: (warehouseId, userId) => readRepo.findMembership(warehouseId, userId),
    recordManagementBalanceView: (input) =>
      getCrossModuleProviderOrDefault<AnalyticsBalanceViewLogger>(
        CROSS_MODULE_PROVIDER_KEYS.ANALYTICS_BALANCE_VIEW_LOGGER,
        noopAnalyticsBalanceViewLogger,
      )(input),
    readOverviewData: (warehouseId, userId, now) =>
      readRepo.readOverviewData(warehouseId, userId, now),
    findOverviewScanTarget: (input) => readRepo.findOverviewScanTarget(input),
    readAvailableBaseUoms: (warehouseId) => readRepo.readAvailableBaseUoms(warehouseId),
    consumeManualRefreshCooldown: (warehouseId, userId, now) =>
      cooldownRepo.consumeManualRefresh(warehouseId, userId, now),
    readDashboardData: (input) => readRepo.readDashboardData(input),
  };
}

export async function getOperationalOverview(warehouseId: string, userId: string) {
  return withAnalyticsLog("getOperationalOverview", warehouseId, userId, () =>
    createAnalyticsUseCases(buildDefaultAnalyticsPorts()).getOperationalOverview(
      warehouseId,
      userId,
    ),
  );
}

export async function resolveOverviewScanTarget(
  warehouseId: string,
  userId: string,
  code: unknown,
) {
  return withAnalyticsLog("resolveOverviewScanTarget", warehouseId, userId, () =>
    createAnalyticsUseCases(buildDefaultAnalyticsPorts()).resolveOverviewScanTarget(
      warehouseId,
      userId,
      code,
    ),
  );
}

export async function getAnalyticalDashboard(
  warehouseId: string,
  userId: string,
  query: AnalyticalDashboardQueryInput = {},
) {
  return withAnalyticsLog("getAnalyticalDashboard", warehouseId, userId, () =>
    createAnalyticsUseCases(buildDefaultAnalyticsPorts()).getAnalyticalDashboard(
      warehouseId,
      userId,
      query,
    ),
  );
}

export type { AnalyticalDashboardQueryInput } from "./application/analytics-use-cases";
