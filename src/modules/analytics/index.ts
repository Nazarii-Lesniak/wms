export const ANALYTICS_MODULE_NAME = "analytics" as const;
export * from "./domain";
export {
  ANALYTICAL_DASHBOARD_QUERY_OPTIONS,
  AnalyticalDashboardClient,
  type AnalyticalDashboardClientProps,
} from "./presentation/analytical-dashboard-client";
export {
  OperationalOverviewClient,
  type OperationalOverviewClientProps,
  resolveOverviewRefetchInterval,
} from "./presentation/operational-overview-client";
export * from "./service";
