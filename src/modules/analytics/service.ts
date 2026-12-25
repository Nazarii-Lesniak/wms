import type { AppError, Result } from "@/shared/errors";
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

let balanceViewLogger: AnalyticsBalanceViewLogger = async () => {};

export function setAnalyticsBalanceViewLogger(logger: AnalyticsBalanceViewLogger): void {
  balanceViewLogger = logger;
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
    recordManagementBalanceView: (input) => balanceViewLogger(input),
    readOverviewData: (warehouseId, userId, timezone, now) =>
      readRepo.readOverviewData(warehouseId, userId, timezone, now),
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
