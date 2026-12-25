export const ANALYTICS_MODULE_NAME = "analytics" as const;
export * from "./domain";
export {
  OperationalOverviewClient,
  type OperationalOverviewClientProps,
  resolveOverviewRefetchInterval,
} from "./presentation/operational-overview-client";
export * from "./service";
