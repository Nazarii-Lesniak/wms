---
slug: outbound-fulfillment
date: 2026-12-28
triage: regression
acs: [AC-15]
commit: 8fbe63b
recurrence_of: none
---

# Fix: outbound_write rate-limit integration test fails across UTC minute boundary

## Symptom

Running `pnpm test:integration` (`src/modules/outbound/application/outbound-concurrency.integration.test.ts:904`) when the 65-attempt `createOutboundOrder` loop straddles a `:00` UTC minute rollover, expected `hitRateLimit` to be `true` (`RATE_LIMITED` returned after exceeding 60 writes/min), got `false` (`AssertionError: expected false to be true`).

Scope: CI `main` push run `51921327733` (`895f871`, 2026-12-26) and any local/CI run whose burst loop happens to cross a clock-aligned minute boundary (occurred at `2026-12-26T08:24:59.38Z` → `08:25:00.44Z`).

## Root cause

`AuthRateLimitRepository` (`src/modules/auth/infrastructure/rate-limit-repository.ts:25-29`) intentionally implements PostgreSQL fixed-window buckets aligned to `windowSeconds` clock boundaries per `auth-warehouses-shell` ADR-0005 (`outbound_write`: `maxAttempts = 60`, `windowSeconds = 60`). The test loop at `src/modules/outbound/application/outbound-concurrency.integration.test.ts:893-904` capped attempts at `65`. When the ~1-second loop straddled `:00`, ~38 calls landed in the `08:24:00Z` bucket and ~27 calls landed in the `08:25:00Z` bucket, so neither bucket exceeded `60` and `RATE_LIMITED` was never returned. Increasing the upper bound to `RATE_LIMIT_POLICIES.outbound_write.maxAttempts * 2 + 1` (`121`) guarantees exceeding `60` in at least one of at most two adjacent 60-second buckets by the pigeonhole principle while still breaking immediately on the first `RATE_LIMITED` response, and asserting `res.ok === true` on non-rate-limited attempts prevents silent unrelated errors from masking the loop.

## The pinning test

- Integration failure reproduced in CI run `51921327733` (`src/modules/outbound/application/outbound-concurrency.integration.test.ts:904`):
  > `AssertionError: expected false to be true // Object.is equality` (`❯ src/modules/outbound/application/outbound-concurrency.integration.test.ts:904:28`)
- Added boundary-rollover unit invariant in `src/modules/auth/infrastructure/auth-infra.test.ts` (`aligns fixed rate-limit windows cleanly to windowSeconds boundaries`) pinning `computeRateLimitWindowStart` across `2026-12-26T08:24:59.999Z` → `2026-12-26T08:25:00.000Z`, and updated `src/modules/outbound/application/outbound-concurrency.integration.test.ts` to bound the burst at `2 * maxAttempts + 1` (`121`) with `expect(res.ok).toBe(true)` on allowed attempts.

## Spec patch

none — spec was right; `AC-15` and `spec.md` §6.1 (`≤ 60 write requests per minute per (Account Holder, warehouse)` backed by `auth-warehouses-shell` ADR-0005 fixed-window buckets) re-verified.

## Follow-ups

- Consider evaluating sliding-window semantics if future threat modeling requires eliminating 2× fixed-window boundary bursts across `:00` boundaries (currently an explicit trade-off accepted in `auth-warehouses-shell` ADR-0005).
- Audit `src/modules/auth/auth.integration.test.ts` and `src/modules/auth/infrastructure/auth-infra.integration.test.ts` to optionally inject a deterministic `now` into `consumeAttempt` so 60s/900s fixed-window tests can never straddle a clock boundary.
