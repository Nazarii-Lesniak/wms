---
id: T2
title: "Promote audit schema migrations and Drizzle definitions"
layer: "migration"
deps: ["T1"]
blocks: ["T8"]
acs: ["AC-01", "AC-02", "AC-04", "AC-06", "AC-07", "AC-08", "AC-11"]
files_hint:
  - "docs/features/cycle-counts-audit/migrations/03_create_cycle_count_campaigns.up.sql"
  - "docs/features/cycle-counts-audit/migrations/03_create_cycle_count_campaigns.down.sql"
  - "docs/features/cycle-counts-audit/migrations/04_create_discrepancy_adjustments.up.sql"
  - "docs/features/cycle-counts-audit/migrations/04_create_discrepancy_adjustments.down.sql"
  - "docs/features/cycle-counts-audit/migrations/05_create_cycle_count_campaign_bins.up.sql"
  - "docs/features/cycle-counts-audit/migrations/05_create_cycle_count_campaign_bins.down.sql"
  - "docs/features/cycle-counts-audit/migrations/06_create_discrepancy_adjustment_lines.up.sql"
  - "docs/features/cycle-counts-audit/migrations/06_create_discrepancy_adjustment_lines.down.sql"
  - "docs/features/cycle-counts-audit/migrations/07_create_unmatched_findings.up.sql"
  - "docs/features/cycle-counts-audit/migrations/07_create_unmatched_findings.down.sql"
  - "docs/features/cycle-counts-audit/migrations/08_create_audit_balance_view_logs.up.sql"
  - "docs/features/cycle-counts-audit/migrations/08_create_audit_balance_view_logs.down.sql"
  - "src/shared/db/schema/audit.ts"
  - "src/shared/db/schema/index.ts"
  - "src/shared/db/schema/audit.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T2 — Promote audit schema migrations and Drizzle definitions

## Place in the sequence

- **Blocked by:** T1 — Promote freeze-hold and task-audit migrations with Drizzle schema · **Blocks:** T8 — Build audit Drizzle repositories, redacted queries, and test fixtures · **Wave:** 2 (serialized migration lane after T1).
- **Lane:** `layer: migration` (promote staged pairs `03`–`08` at `0045`–`0050` in exact FK order).

## Why (user story)

> **As a** Warehouse Manager / Supervisor or WMS Operator / Dispatcher
> **I want** to launch a manual `Cycle Count Campaign` targeting selected `Storage` `Bin` locations, a `Storage` `Zone` / aisle range, or the `Storage` `Bin` locations holding selected `SKU` items at launch time (viewing warnings for active `allocated` or `expected` stock and linking to any existing active `Blind Recount Task` without duplication), inspect campaign progress, and cancel unstarted (`open`) campaign counts
> **So that** manual-rack teams can audit shelves systematically with zero background scheduling or duplicate count tasks.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

Creates the 6 new PostgreSQL audit tables, constraints, and indexes (with zero `stock_ledger_entries` DDL changes) and mirrors them in `src/shared/db/schema/audit.ts`.

## Inlined context

> **No `stock_ledger_entries` DDL change required:** `stock_ledger_entries` already allows `movement_kind = 'adjustment'`, `reason_code = 'cycle_count_variance'`, and `bin -> bin` `Storage -> Quarantine` moves with `quality_status IN ('defect', 'quarantine')` (corroborated in `src/modules/inventory/application/outbound-transfers.ts:935-952`).
>
> — `data-model.md §header, abridged` · full text: [data-model.md](../data-model.md)

> **Chosen:** Option 1. Network payloads and SQL search queries never expose expected stock or variances to active `Inventory Auditor` sessions. Bounded storage (`≤ 1` row per `(warehouse, Account Holder)`), negligible Neon Free write footprint.
>
> — `adr/0005-server-side-auditor-redaction-and-coarse-prior-view-ledger.md §Decision outcome, abridged` · full text: [adr/0005](../adr/0005-server-side-auditor-redaction-and-coarse-prior-view-ledger.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([data-model.md](../data-model.md) · [sad.md](../sad.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Staged pairs (promote into live `migrations/` as `0045`–`0050`): `03_create_cycle_count_campaigns`, `04_create_discrepancy_adjustments`, `05_create_cycle_count_campaign_bins`, `06_create_discrepancy_adjustment_lines`, `07_create_unmatched_findings`, `08_create_audit_balance_view_logs` (`*.up.sql` / `*.down.sql`).

| Table | Key constraints & indexes | Change |
|---|---|---|
| `cycle_count_campaigns` | `selection_mode IN ('bins','zone_range','sku_union')`, `is_sku_scoped = (selection_mode = 'sku_union')`, `target_sku_ids UUID[]`, `total_bins_count BETWEEN 1 AND 100`, `completed + cancelled <= total`, `status IN ('in_progress','completed','cancelled')`, `idx_cycle_count_campaigns_warehouse_status_created` | added |
| `discrepancy_adjustments` | `UNIQUE (warehouse_id, warehouse_task_id)`, partial `uq_discrepancy_adjustments_pending_per_bin` (`status = 'pending_review'`), `approval_reason_code = 'cycle_count_variance'`, `self_approval_badge`, `self_approval_reason_code`, `rejection_reason_code`, state-shape `CHECK`s | added |
| `cycle_count_campaign_bins` | `UNIQUE (warehouse_id, campaign_id, bin_id)`, `link_status IN ('active','completed','cancelled','detached')`, `is_shared_link`, active row requires task or adjustment FK, task/adjustment/bin indexes | added |
| `discrepancy_adjustment_lines` | `UNIQUE NULLS NOT DISTINCT (warehouse_id, discrepancy_adjustment_id, sku_id, batch_id, quality_status)`, `variance_quantity = counted_quantity - expected_quantity`, `outcome_tag` consistency `CHECK` | added |
| `unmatched_findings` | `finding_kind IN ('defect_in_storage','quarantine_in_storage','unknown_batch','inactive_or_unlisted_sku')`, codes `<= 120`, note `<= 500`, `quantity >= 1`, `chk_unmatched_findings_sku_present` (`scanned_sku_code IS NOT NULL OR linked_sku_id IS NOT NULL`) | added |
| `audit_balance_view_logs` | `PRIMARY KEY (warehouse_id, user_id)`, `last_viewed_at TIMESTAMPTZ`, `idx_audit_balance_view_logs_user_id` | added |

— `data-model.md §Entities & §Indexes, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01 — happy

> **Given** an authorized Warehouse Manager / Supervisor or WMS Operator / Dispatcher is working in an active warehouse with active `Storage` `Bin` locations (some optionally carrying `allocated`, `expected`, or pre-existing `Freeze Hold` states)
> **When** the actor launches a manual `Cycle Count Campaign` targeting selected `Storage` `Bin` locations, a `Storage` `Zone` / aisle range, or the `Storage` `Bin` locations holding selected `SKU` items at launch time (explicitly labeled as full-`Bin` counts), inspects campaign progress, or cancels an `open` (unstarted) campaign count
> **Then** the system places a `cycle_count` `Freeze Hold` on each newly locked `Storage` `Bin` (blocking new allocations, new putaways, and picking transfers from that `Bin` until resolved, matching `Soft Freeze` semantics), redirects in-flight `expected` commitments via `Soft Freeze`, warns on active `allocated` or `expected` balances without blocking launch, links overlapping `Bin` locations to any existing active `Blind Recount Task` or `Pending Review` `Discrepancy Adjustment` instead of creating duplicates, and on cancelling an `open` campaign-origin count releases only its `cycle_count` `Freeze Hold` while preserving any coexisting manual or `short_pick` `Freeze Hold` (when a cancelled campaign count was linked to a shared `Short-Pick`-origin or another campaign's active task or `Pending Review` adjustment, cancelling only detaches this campaign's link and does not cancel the shared task or release its hold; per-`Bin` cancellation sets campaign status to `Cancelled` when all counts are cancelled, or `Completed` with a cancelled-count indicator when all remaining counts settle).
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — error

> **Given** an authorized Warehouse Manager / Supervisor or WMS Operator / Dispatcher is launching or cancelling a `Cycle Count Campaign` in the active warehouse
> **When** the actor submits zero target `Bin` locations, explicitly selects a non-`Storage` or inactive `Bin` (whereas `Zone` / aisle-range expansion automatically skips inactive `Bin` locations and rejects only if zero active `Storage` `Bin` locations remain), selects `SKU` items whose union of active `Storage` `Bin` locations with positive `on_hand` balance is zero (`expected`-only bins do not qualify), exceeds the per-campaign `Bin` cap, or attempts to cancel a count that is already `in_progress`, awaiting `Discrepancy Adjustment` review, or a mandatory rejected `attempt + 1` recount
> **Then** the system blocks the action atomically with zero `Freeze Hold` or task mutations and explains in plain language which campaign target, cap, or lifecycle rule failed.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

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

### AC-07 — domain invariant

> **Given** a `Warehouse Manager / Supervisor` is reviewing one or more whole-`Bin` `Discrepancy Adjustment` records in an active warehouse
> **When** any actor attempts partial-line approval inside one `Bin` count, attempts to approve a negative variance or `Storage -> Quarantine` reclassification that would reduce physical `good` `on_hand` below `allocated`, attempts to approve an adjustment whose live `Stock Quant` `on_hand` balance per `(SKU, Batch, Quality Status)` drifted since count submission, submits concurrent duplicate Approve or Reject decisions, attempts to approve an unrecognized `Batch`, inactive `SKU`, or unlisted `SKU` `Unmatched Finding` before it is registered or activated by a `WMS Operator / Dispatcher` and re-linked to the finding row, or attempts to route a `defect`, `quarantine`, or surplus expired / `Batch Hold` finding when zero active unfrozen `Quarantine` Zone `Bin` locations exist
> **Then** the system blocks the settlement atomically and names the violated whole-`Bin` decision, `allocated` protection (directing the supervisor to cancel or re-allocate the blocking `Outbound Order` first or reject for a fresh recount), stale-snapshot, single-winner, catalog-registration, or `Quarantine` availability invariant in plain language, while never blocking a valid physically confirmed surplus solely due to rack weight limits or `static`-bin primary-`SKU` preferences (displaying an advisory warning instead).
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — authorization

> **Given** a `Discrepancy Adjustment` in `Pending Review` was submitted by a specific `Account Holder`
> **When** the same `Account Holder` switches active role to `Warehouse Manager / Supervisor` via `Role Switcher` and attempts to approve their own count
> **Then** in a `Custom Warehouse`, the system denies self-approval based on `Account Holder` identity whenever at least one other active accepted member (excluding `Pending Invitation` seats and deactivated memberships) holds `Warehouse Manager / Supervisor` or `Warehouse Owner` authority, and permits self-approval for a sole active supervisor only with a mandatory `Reason Code`, non-empty explanation, and a permanent `sole-supervisor self-approved` audit badge; in a `Sandbox Warehouse`, the system permits self-approval with a visible `sandbox self-approved` audit badge.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — happy

> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses `Cycle Count Campaign`, `Blind Recount Task`, `Discrepancy Adjustment`, or inventory stock and ledger screens on mobile or desktop
> **When** the member browses, searches, or filters records by status, `Zone`, `Bin`, `SKU`, or assignee
> **Then** the system shows only active-warehouse records in `uk` (default) or `en` with full desktop and mobile parity, pauses periodic queue refresh when the browser tab is hidden or the user is idle for more than 90 seconds, and whenever the active role is `Inventory Auditor`, hides and redacts campaign titles/labels when `SKU`-scoped, campaign target-`SKU` filters/criteria, expected `SKU` lists, `Stock Quant` balances, `Stock Ledger` quantities, `Discrepancy Adjustment` detail rows and outcome tags (`matched`, `shorted`, `missing-in-full`, `surplus`), and all variance amounts (both pending and settled)—showing only campaign status/progress counts, `Bin` addresses, adjustment status (`Pending Review` / `Approved` / `Rejected`), timestamps, and the auditor's own submitted raw count lines, while ensuring search and filter queries never match redacted fields.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Promote staged migrations `03`–`08` into live `migrations/` as `0045`–`0050` preserving FK creation order (`campaigns` and `adjustments` before `campaign_bins`, `lines`, and `unmatched_findings`).
- [ ] Author `src/shared/db/schema/audit.ts` mirroring all 6 tables, composite tenant-safe FKs, `UUID[] targetSkuIds`, partial/nulls-not-distinct unique indexes, and named `CHECK` constraints.
- [ ] Export `./audit` from `src/shared/db/schema/index.ts`.
- [ ] Add `src/shared/db/schema/audit.test.ts` verifying table names, columns, indexes, and constraint expressions.
- [ ] Run `pnpm db:migrate && pnpm db:rollback && pnpm db:migrate` cleanly against PostgreSQL 18.

## Edge cases

| Case | Behaviour |
|---|---|
| Two `discrepancy_adjustment_lines` with `batch_id = NULL` for same `(SKU, quality_status)` | Blocked by `UNIQUE NULLS NOT DISTINCT` |
| Second `pending_review` `discrepancy_adjustments` row for same `Bin` | Blocked by `uq_discrepancy_adjustments_pending_per_bin` |
| `unmatched_findings` with both `scanned_sku_code` and `linked_sku_id` null | Blocked by `chk_unmatched_findings_sku_present` |
| `sole_supervisor_self_approved` missing `self_approval_reason_code` or explanation | Blocked by state-shape `CHECK` constraint |

## Definition of Done

- [ ] Staged migrations `03`–`08` promoted to `0045`–`0050`, apply cleanly, revert cleanly in reverse order, and re-apply cleanly on PostgreSQL 18.
- [ ] `src/shared/db/schema/audit.test.ts` passes under `pnpm test:unit`.
- [ ] Zero DDL modifications made to `stock_ledger_entries`.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
