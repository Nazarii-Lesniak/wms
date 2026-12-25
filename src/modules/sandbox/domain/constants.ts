export const SANDBOX_RESET_SHORT_COOLDOWN_SECONDS = 60;
export const SANDBOX_RESET_DAILY_LIMIT = 10;
export const SANDBOX_RESET_DAILY_WINDOW_SECONDS = 86_400;
export const SANDBOX_AGE_NUDGE_THRESHOLD_DAYS = 14;
export const SANDBOX_MAX_FOOTPRINT_BYTES = 512_000;

/**
 * Fixed 32-bit namespace used with warehouseId hash in pg_try_advisory_xact_lock /
 * pg_advisory_xact_lock_shared to serialize Sandbox Reset against floor mutations.
 */
export const SANDBOX_ADVISORY_LOCK_NAMESPACE = 0x53425831;
