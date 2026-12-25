export const ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS = 5;
export const OVERVIEW_POLL_INTERVAL_MS = 9_000;
export const OVERVIEW_IDLE_TIMEOUT_MS = 90_000;

export const ALLOWED_PERIOD_DAYS = [7, 30, 90] as const;
export const ALLOWED_DEAD_STOCK_DAYS = [30, 60, 90] as const;

export type AllowedPeriodDays = (typeof ALLOWED_PERIOD_DAYS)[number];
export type AllowedDeadStockDays = (typeof ALLOWED_DEAD_STOCK_DAYS)[number];
