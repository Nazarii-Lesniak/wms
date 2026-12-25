---
id: T6
title: "Extend audit balance-view logger with 10-minute conditional upsert"
layer: "infra"
deps: []
blocks: ["T14"]
acs: ["AC-20"]
files_hint: ["src/modules/audit/infrastructure/balance-view-log-repository.ts", "src/modules/audit/service.ts", "src/modules/audit/index.ts"]
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "S"
status: "done"
step: "COMMIT"
---

# T6 — Extend `audit` balance-view logger with 10-minute conditional upsert

## Place in the sequence

- **Blocked by:** — · **Blocks:** T14 — Wire hooks, lifted provider, nav access, and i18n · **Wave:** 1 (runs in parallel with T1, T4, T5, T7, T15).
- **Lane:** Own lane (`src/modules/audit` — zero overlap with other Step 9 tasks).

## Why (user story)

> **As an** Account Holder, Inventory Auditor, or Warehouse Manager / Supervisor
> **I want** non-members hidden from warehouse metrics, non-management roles blocked from the Analytical Dashboard, non-redacted balance views logged accurately when management loads stock-bearing dashboards, and prior role dashboard state cleared immediately upon switching roles
> **So that** tenant isolation, role boundaries, and blind-count integrity hold end-to-end across direct navigation and `Role Switcher` transitions.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task adds the PostgreSQL conditional upsert variant (`minIntervalMinutes`) so 9-second Operational Overview polling writes `audit_balance_view_logs` at most once per 10 minutes per `(warehouse, user)` strictly for management roles.

## Inlined context

> Conditional upsert `ON CONFLICT (warehouse_id, user_id) DO UPDATE SET last_viewed_at = EXCLUDED.last_viewed_at WHERE audit_balance_view_logs.last_viewed_at < EXCLUDED.last_viewed_at - INTERVAL '10 minutes'` invoked exclusively for `warehouse_manager` and `system_administrator`. Preserved untouched across `Sandbox Reset` (`AC-04`).
>
> — `data-model.md §Entities, audit_balance_view_logs, abridged` · full text: [data-model.md](../data-model.md)

> **Hard rule:** Deduplicate reliably across concurrent serverless instances in PostgreSQL — never rely on in-memory throttle maps (`ADR-0005`). Never record rows for `inventory_auditor` or floor roles viewing redacted/omitted Overview DTOs.
>
> — `adr/0005-enforce-server-side-auditor-redaction-and-deduped-balance-view-hook.md §Considered options & Decision outcome, abridged` · full text: [ADR-0005](../adr/0005-enforce-server-side-auditor-redaction-and-deduped-balance-view-hook.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [data-model.md](../data-model.md) · [ADR-0005](../adr/0005-enforce-server-side-auditor-redaction-and-deduped-balance-view-hook.md)) and follow it. Do not guess.

## Data delta

| Column | Type | Constraints | Change |
|---|---|---|---|
| `warehouse_id`, `user_id` | `UUID` | composite PK, FK | read-only (existing `0050`) |
| `last_viewed_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | conditional upsert (`WHERE last_viewed_at < EXCLUDED.last_viewed_at - interval`) |

— `data-model.md §Entities, table audit_balance_view_logs, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface (`# internal-side-effect`).

## Acceptance criteria

### AC-20 — cross-context

> **Given** a `Warehouse Manager / Supervisor` or `System Administrator` views balance-bearing Operational Overview or Analytical Dashboard data and subsequently switches active role to `Inventory Auditor` via `Role Switcher`
> **When** the role transition completes and the actor later views Operational Overview or submits a `Blind Recount Task` within the existing 24-hour audit lookback window
> **Then** the system immediately clears cached dashboard data from the previous role so manager metrics never flash inside the `Inventory Auditor` view, logs non-redacted balance views exclusively for `Warehouse Manager / Supervisor` and `System Administrator` (deduplicated to at most one recorded view per actor and warehouse every 10 minutes during automatic Overview refreshes, and never logged for `Inventory Auditor` or other floor roles), and preserves the earlier non-redacted balance-view timestamp so the submitted blind count carries the *"expected stock may have been viewed"* notice for supervisor review.
>
> — `spec.md §5, AC-20, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add optional `minIntervalMinutes?: number` support to `BalanceViewLogRepository.upsertLastViewedAt` (`src/modules/audit/infrastructure/balance-view-log-repository.ts`) using Drizzle `setWhere` / `sql` conditional conflict update.
- [ ] Export `recordManagementDashboardBalanceView` from `src/modules/audit/service.ts` and `src/modules/audit/index.ts`, returning early for any role other than `warehouse_manager` or `system_administrator`.
- [ ] Add integration/unit test covering first insert, repeat inside 10 min (timestamp unchanged), repeat after 10 min (updated), and no-op for `inventory_auditor` / `picker`.

## Edge cases

| Case | Behaviour |
|---|---|
| Two concurrent Overview polls hit DB on minute 0 | `ON CONFLICT DO UPDATE` inserts once; second sees `last_viewed_at` within 10 min and leaves timestamp untouched. |
| Role is `picker` or `inventory_auditor` | Returns immediately without issuing a DB write. |
| Existing `recordNonRedactedBalanceViewInTx` callers (Steps 6–8) | Behavior unchanged when `minIntervalMinutes` is omitted. |

## Definition of Done

- [ ] Conditional 10-minute upsert works atomically in PostgreSQL 18 without touching existing Steps 6–8 callers.
- [ ] Only `warehouse_manager` and `system_administrator` write rows via the new helper.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
