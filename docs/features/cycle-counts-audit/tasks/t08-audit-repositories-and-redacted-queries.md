---
id: T8
title: "Build audit Drizzle repositories, redacted queries, and test fixtures"
layer: "infra"
deps: ["T2", "T3"]
blocks: ["T9", "T10"]
acs: ["AC-01", "AC-04", "AC-06", "AC-11"]
files_hint:
  - "src/modules/audit/infrastructure/campaign-repository.ts"
  - "src/modules/audit/infrastructure/adjustment-repository.ts"
  - "src/modules/audit/infrastructure/balance-view-log-repository.ts"
  - "src/modules/audit/infrastructure/audit-query-repository.ts"
  - "src/modules/audit/infrastructure/rate-limit-adapter.ts"
  - "src/modules/audit/infrastructure/index.ts"
  - "src/modules/audit/infrastructure/audit-repos.test.ts"
  - "src/modules/audit/testing/fixtures.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T8 — Build audit Drizzle repositories, redacted queries, and test fixtures

## Place in the sequence

- **Blocked by:** T2 — Promote audit schema migrations and Drizzle definitions, T3 — Implement audit domain rules, reason codes, and Zod schemas · **Blocks:** T9 — Implement campaign launch/cancel and blind recount use cases, T10 — Implement adjustment settlement, freeze-hold facades, and audit service · **Wave:** 3 (parallel with T4/T5/T6/T7 if already done).
- **Lane:** own lane (`src/modules/audit/infrastructure/` & `src/modules/audit/testing/`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, search, and filter tenant-scoped `Cycle Count Campaign`, `Blind Recount Task`, and `Discrepancy Adjustment` records in `uk` (default) or `en` across mobile and desktop with idle/visibility-gated auto-refresh (redacting campaign target-`SKU` filters/labels, expected quantities, and all variance numbers whenever the active role is `Inventory Auditor`)
> **So that** every operational role has accurate audit visibility without exposing blind-count answers or exhausting free-tier compute limits.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

Implements Drizzle persistence for all 6 `audit` tables, reuses the shared persistent write rate limiter, enforces cursor-paginated server-side `Inventory Auditor` DTO & SQL search redaction, and adds `build*` test fixture builders.

## Inlined context

> **Chosen:** Option 1. When `activeRole === "inventory_auditor"`, query repositories omit sensitive columns from DTOs and exclude redacted columns from SQL `WHERE` search predicates; non-redacted balance-bearing views upsert `last_viewed_at` per `(warehouse_id, user_id)`.
>
> — `adr/0005-server-side-auditor-redaction-and-coarse-prior-view-ledger.md §Decision outcome, abridged` · full text: [adr/0005](../adr/0005-server-side-auditor-redaction-and-coarse-prior-view-ledger.md)

> Repo convention: pure TypeScript factory builders (`build*` helpers in unit/integration test suites, never placed in `migrations/`). PII guard: all fixture identities use synthetic `example.test` emails.
>
> — `data-model.md §Test fixtures, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/0005](../adr/0005-server-side-auditor-redaction-and-coarse-prior-view-ledger.md)) and follow it. Do not guess.

## Data delta

Reads/writes `cycle_count_campaigns`, `cycle_count_campaign_bins`, `discrepancy_adjustments`, `discrepancy_adjustment_lines`, `unmatched_findings`, and `audit_balance_view_logs` strictly scoped by `warehouse_id`. Uses indexes `idx_cycle_count_campaigns_warehouse_status_created`, `idx_cycle_count_campaign_bins_warehouse_campaign_status`, `idx_cycle_count_campaign_bins_warehouse_task`, `idx_cycle_count_campaign_bins_warehouse_adjustment`, `idx_discrepancy_adjustments_warehouse_status_created`, and `PK (warehouse_id, user_id)`.

— `data-model.md §Indexes, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Implements repository projections for:
- `CycleCountCampaign` vs `CycleCountCampaignRedacted` (`displayLabel: null` when `isSkuScoped`, omits `targetSkuIds`)
- `CycleCountCampaignBin` vs `CycleCountCampaignBinRedacted` (omits launch warning flags)
- `DiscrepancyAdjustment` vs `DiscrepancyAdjustmentRedacted` (omits `unmatchedCount`, `hasNonZeroVariance`, prior-view, actor, and reason fields)
- `DiscrepancyAdjustmentDetail` vs `DiscrepancyAdjustmentRedactedDetail` (`submittedLines` with `countedQuantity >= 1` only)
- Cursor pagination wrapper `{ items, has_next, has_prev, next_cursor }` (`limit <= 100`).

— `contracts/openapi.yaml §components/schemas, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 — happy

> **Given** an authorized Warehouse Manager / Supervisor or WMS Operator / Dispatcher is working in an active warehouse with active `Storage` `Bin` locations (some optionally carrying `allocated`, `expected`, or pre-existing `Freeze Hold` states)
> **When** the actor launches a manual `Cycle Count Campaign` targeting selected `Storage` `Bin` locations, a `Storage` `Zone` / aisle range, or the `Storage` `Bin` locations holding selected `SKU` items at launch time (explicitly labeled as full-`Bin` counts), inspects campaign progress, or cancels an `open` (unstarted) campaign count
> **Then** the system places a `cycle_count` `Freeze Hold` on each newly locked `Storage` `Bin` (blocking new allocations, new putaways, and picking transfers from that `Bin` until resolved, matching `Soft Freeze` semantics), redirects in-flight `expected` commitments via `Soft Freeze`, warns on active `allocated` or `expected` balances without blocking launch, links overlapping `Bin` locations to any existing active `Blind Recount Task` or `Pending Review` `Discrepancy Adjustment` instead of creating duplicates, and on cancelling an `open` campaign-origin count releases only its `cycle_count` `Freeze Hold` while preserving any coexisting manual or `short_pick` `Freeze Hold` (when a cancelled campaign count was linked to a shared `Short-Pick`-origin or another campaign's active task or `Pending Review` adjustment, cancelling only detaches this campaign's link and does not cancel the shared task or release its hold; per-`Bin` cancellation sets campaign status to `Cancelled` when all counts are cancelled, or `Completed` with a cancelled-count indicator when all remaining counts settle).
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — happy

> **Given** an authorized Inventory Auditor is executing an `in_progress` `Blind Recount Task` on a `Storage` `Bin`
> **When** the Inventory Auditor submits a count that omits one or more expected `(SKU, Batch, Quality Status)` tuples, records a positive or negative quantity difference (even ±1 `Base UoM`), records a swapped `Batch` pair, or logs any `Unmatched Finding` (`defect` or `quarantine` stock in `Storage`, an unrecognized `Batch` code, or an inactive or unlisted `SKU` code)
> **Then** the system treats every omitted expected tuple explicitly as counted `0` (recording a negative variance equal to the missing balance), blocks zero-variance auto-close, creates exactly one whole-`Bin` `Discrepancy Adjustment` in `Pending Review` containing all matched, shorted, missing-in-full, surplus, and `Unmatched Finding` rows together, links any waiting `Cycle Count Campaign`, and keeps the `Bin`'s audit `Freeze Hold` active.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-06 — happy

> **Given** an authorized Warehouse Manager / Supervisor opens a whole-`Bin` `Discrepancy Adjustment` in `Pending Review` (displaying matched, shorted, omitted-as-`0`, surplus, swapped-`Batch` pairs, `Batch Hold` and warehouse-local expiry badges, `Unmatched Finding` items, `static`-bin and weight-limit advisory warnings, and any *"expected stock may have been viewed"* audit badge)
> **When** the Warehouse Manager / Supervisor either chooses **Approve** (automatically stamping the `cycle_count_variance` `Reason Code`, using one auto-preselected default active unfrozen `Quarantine` Zone `Bin` at the adjustment level with optional per-row override when multiple exist for any `defect` or `quarantine` `Unmatched Finding` or surplus expired / `Batch Hold` lot, and re-linking any `SKU` / `Batch` newly registered or activated by a `WMS Operator / Dispatcher` onto its `Unmatched Finding` row before settling — whereas typoed or false findings with no real catalog item must be handled via **Reject** for a clean recount, never silently deleted) or chooses **Reject** with a mandatory `Reason Code` (plus free-text explanation when `other`)
> **Then** on **Approve**, the system re-verifies the live `Stock Quant` `on_hand` balance per `(SKU, Batch, Quality Status)` tuple against the count submission baseline (ignoring unrelated `allocated` or `expected` counter changes while still enforcing live `on_hand >= allocated`), evaluates `Batch` expiry for surplus routing against the warehouse-local calendar date **at Approval time**, atomically posts balanced zero-sum compensating `Bin <-> lost_and_found` `Stock Ledger` entries referencing the `Discrepancy Adjustment` and `cycle_count_variance` `Reason Code` (assigning `quarantine` `Quality Status` to surplus expired / `Batch Hold` lots, `defect` to physically damaged findings, and `quarantine` to suspect findings; when expected `good` units are physically found as `defect` / `quarantine`, reclassifying up to the minimum of expected `good` and found units directly via `Storage -> Quarantine Zone Bin` and posting any excess via `lost_and_found -> Quarantine Zone Bin`; and routing newly discovered `defect` / `quarantine` or surplus expired / `Batch Hold` units via `lost_and_found -> Quarantine Zone Bin`), advances and closes linked `Cycle Count Campaign` records when all their `Bin` counts settle, and releases only `cycle_count` and `short_pick` `Freeze Hold` records (leaving any manual supervisor `Freeze Hold` active); on **Reject**, the system closes `attempt N` as rejected, keeps the `Bin` frozen, and spawns a fresh `open` `Blind Recount Task` (`attempt + 1`) that in a `Custom Warehouse` blocks the prior `Account Holder` from claiming it—evaluated dynamically **at Claim time**—whenever at least one other active accepted member (excluding `Pending Invitation` seats and deactivated memberships) holds `Inventory Auditor` or `Warehouse Owner` authority (otherwise allowing same-auditor recount with an audit badge; in a `Sandbox Warehouse`, allowing same-auditor claim with a warning badge).
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — happy

> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses `Cycle Count Campaign`, `Blind Recount Task`, `Discrepancy Adjustment`, or inventory stock and ledger screens on mobile or desktop
> **When** the member browses, searches, or filters records by status, `Zone`, `Bin`, `SKU`, or assignee
> **Then** the system shows only active-warehouse records in `uk` (default) or `en` with full desktop and mobile parity, pauses periodic queue refresh when the browser tab is hidden or the user is idle for more than 90 seconds, and whenever the active role is `Inventory Auditor`, hides and redacts campaign titles/labels when `SKU`-scoped, campaign target-`SKU` filters/criteria, expected `SKU` lists, `Stock Quant` balances, `Stock Ledger` quantities, `Discrepancy Adjustment` detail rows and outcome tags (`matched`, `shorted`, `missing-in-full`, `surplus`), and all variance amounts (both pending and settled)—showing only campaign status/progress counts, `Bin` addresses, adjustment status (`Pending Review` / `Approved` / `Rejected`), timestamps, and the auditor's own submitted raw count lines, while ensuring search and filter queries never match redacted fields.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add `campaign-repository.ts` (insert/lock campaign & campaign bins, overlap lookup by `binIds`, advance/complete/detach/cancel updates, recompute counters).
- [ ] Add `adjustment-repository.ts` (insert adjustment + lines + unmatched findings, lock adjustment `FOR UPDATE`, relink finding, atomic conditional `status = 'pending_review'` approve/reject update).
- [ ] Add `balance-view-log-repository.ts` (`upsertLastViewedAt` via `ON CONFLICT (warehouse_id, user_id) DO UPDATE`, `findLastViewedAt`).
- [ ] Add `audit-query-repository.ts` (cursor pagination `<= 100`, strict redaction branch ignoring `skuId` filter and excluding `SKU`-scoped titles, outcome tags, and variances from SQL `WHERE` search predicates for `inventory_auditor`, plus `listActiveQuarantineBinOptions` and general-catalog `listSimulateScanCatalog`).
- [ ] Add `rate-limit-adapter.ts` delegating to the shared `pg_advisory_xact_lock` persistent limiter (`60` writes/min per `(userId, warehouseId)`).
- [ ] Add `src/modules/audit/testing/fixtures.ts` (`buildBinFreezeHold`, `buildCycleCountCampaign`, `buildCycleCountCampaignBin`, `buildDiscrepancyAdjustment`, `buildDiscrepancyAdjustmentLine`, `buildUnmatchedFinding`, `buildAuditBalanceViewLog` using `example.test` emails).
- [ ] Add unit tests in `src/modules/audit/infrastructure/audit-repos.test.ts` validating cursor encoding, redaction projections, and SQL search filter exclusion.

## Edge cases

| Case | Behaviour |
|---|---|
| `inventory_auditor` searches by redacted `SKU`-scoped campaign title or `skuId` | Filter dropped server-side; returns zero oracle matches |
| `inventory_auditor` opens `getDiscrepancyAdjustment` detail | Returns `submittedLines` (`countedQuantity >= 1` only); omits omitted-as-`0` lines, expected/variance, outcome tags, and prior-view fields |
| Non-auditor calls `listDiscrepancyAdjustments` or `getDiscrepancyAdjustment` | Repository does not suppress fields; caller upserts `audit_balance_view_logs` |

## Definition of Done

- [ ] `src/modules/audit/infrastructure/audit-repos.test.ts` passes under `pnpm test:unit`.
- [ ] Zero `use cache` directives used on tenant/auth queries.
- [ ] All 7 `build*` fixtures exist with synthetic `example.test` emails only.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
