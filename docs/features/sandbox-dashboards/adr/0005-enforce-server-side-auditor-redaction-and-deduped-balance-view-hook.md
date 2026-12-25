---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
ticket: "Step 9 — sandbox-dashboards"
---

# 0005 — Enforce server-side auditor redaction and deduped balance-view hook

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Architect, Nazarii Lesniak

## Context

`AC-09`, `AC-10`, `AC-19`, and `AC-20` require strict role-based data boundaries on dashboards: `Inventory Auditor` must never receive expected stock balances, `SKU` lists, pending `Discrepancy Adjustment` counts, `Short-Pick` freeze counts/reasons, or outbound shortage alerts on Operational Overview; the 6 floor/operator roles must not receive management stock metrics; Analytical Dashboard is restricted strictly to `Warehouse Manager / Supervisor` and `System Administrator`; and non-redacted balance views must be recorded in `audit_balance_view_logs` exclusively for those two management roles—deduplicated to at most 1 write per actor and warehouse per 10 minutes during 9-second Overview polling so Neon Free write budgets are not exhausted.

## Decision drivers

- `AC-10` and `AC-20` blind-count secrecy and 24-hour audit lookback (`PRIOR_VIEW_LOOKBACK_HOURS = 24`).
- `spec.md` §6.1 security requirement: redaction and omission must happen server-side, never merely hidden in the UI.
- Existing codebase pattern: `src/instrumentation.ts` already registers `setBalanceViewLogger` on `inventory`, `inbound`, and `outbound` to avoid coupling modules directly to `audit`.
- `$0` Neon Free compute/I/O ceiling (avoiding a database write every 9 seconds per active manager tab).

## Considered options

1. **Role-discriminated server DTO builders in `analytics` + `src/instrumentation.ts` hook with DB-level 10-minute conditional upsert** — Construct distinct response shapes by role (`management` / `floor` / `auditor`) in `analytics`, and register `audit`'s balance-view logger via `src/instrumentation.ts` using an atomic conditional upsert (`WHERE audit_balance_view_logs.last_viewed_at < EXCLUDED.last_viewed_at - INTERVAL '10 minutes'`) invoked exclusively for `warehouse_manager` and `system_administrator`.
2. **Direct import of `@/modules/audit` from `src/modules/analytics/application`** — Call `recordNonRedactedBalanceViewInTx` directly instead of registering through `src/instrumentation.ts`.
3. **In-memory per-instance 10-minute throttle map in `analytics`** — Skip DB writes in memory for 10 minutes per serverless instance before calling `recordNonRedactedBalanceViewInTx`.

## Decision outcome

**Chosen:** Option 1. Role-discriminated DTOs guarantee restricted fields are never serialized to floor or `Inventory Auditor` clients, `src/instrumentation.ts` matches the exact cross-module wiring convention already established in Steps 6–8, and a PostgreSQL conditional upsert deduplicates reliably across concurrent serverless instances and cold starts with zero extra tables or memory state.

## Consequences

**Positive**
- Zero possibility of `Inventory Auditor` seeing expected stock balances via browser DevTools or network inspection.
- At most 1 `audit_balance_view_logs` write per manager per warehouse every 10 minutes during 9-second Overview polling, even across multiple serverless instances.
- Preserves the exact 24-hour lookback timestamp across role switches to `Inventory Auditor` and across `Sandbox Reset`.

**Negative**
- Adds a small conditional-upsert variant (`minIntervalMinutes`) to `src/modules/audit`'s balance-view logger and one extra registration line in `src/instrumentation.ts`.

**Neutral**
- Analytical Dashboard (manual refresh only) can invoke the same logger hook with immediate or 10-minute dedup semantics without any extra write pressure.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5, §8
- Related ADR: [[0002-use-hybrid-rsc-tanstack-query-and-zero-dep-svg-charts]]
