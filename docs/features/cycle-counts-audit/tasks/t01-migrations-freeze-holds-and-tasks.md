---
id: T1
title: "Promote freeze-hold and task-audit migrations with Drizzle schema"
layer: "migration"
deps: []
blocks: ["T2", "T4", "T5", "T6"]
acs: ["AC-03", "AC-05", "AC-09", "AC-10", "AC-13"]
files_hint:
  - "docs/features/cycle-counts-audit/migrations/01_create_bin_freeze_holds.up.sql"
  - "docs/features/cycle-counts-audit/migrations/01_create_bin_freeze_holds.down.sql"
  - "docs/features/cycle-counts-audit/migrations/02_alter_warehouse_tasks_for_audit.up.sql"
  - "docs/features/cycle-counts-audit/migrations/02_alter_warehouse_tasks_for_audit.down.sql"
  - "src/shared/db/schema/topology.ts"
  - "src/shared/db/schema/tasks.ts"
  - "src/shared/db/schema/topology.test.ts"
  - "src/shared/db/schema/tasks.test.ts"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Promote freeze-hold and task-audit migrations with Drizzle schema

## Place in the sequence

- **Blocked by:** none · **Blocks:** T2 — Promote audit schema migrations and Drizzle definitions, T4 — Implement origin-tagged bin freeze holds in topology, T5 — Extend tasks module for blind recount campaigns and reclaim, T6 — Add inventory audit settlement facade and auditor read redaction · **Wave:** 1 (parallel with T3).
- **Lane:** `layer: migration` (serialized with T2; promote staged pairs at `0043`–`0044` after live `0042`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to reclaim a stalled `in_progress` `Blind Recount Task` with a mandatory `Reason Code` (returning it to `open`, discarding unsubmitted drafts, and keeping the `Bin` frozen), layer a manual supervisor `Freeze Hold` onto a `Bin` that already carries a `short_pick` or `cycle_count` `Freeze Hold`, and be blocked from manually unblocking a `Bin` while an active `Blind Recount Task` or pending `Discrepancy Adjustment` exists
> **So that** abandoned sessions never deadlock shelves and manual safety or quality holds are never cleared automatically by audit closures.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

Establishes the PostgreSQL schema and Drizzle mirrors for independent origin-tagged `bin_freeze_holds` and `warehouse_tasks` blind-recount extensions.

## Inlined context

> **Chosen:** Option 1. Preserves 100% read compatibility with Steps 3–7 (`bins.is_frozen`) while giving PostgreSQL relational integrity, partial-unique `manual` hold enforcement, and clean audit-only release semantics.
>
> — `adr/0002-origin-tagged-bin-freeze-holds-with-cached-is-frozen.md §Decision outcome, abridged` · full text: [adr/0002](../adr/0002-origin-tagged-bin-freeze-holds-with-cached-is-frozen.md)

> **Chosen:** Option 1. Keeps one authoritative floor task queue (`warehouse_tasks`) enforcing both uniqueness invariants natively in PostgreSQL while letting multiple campaigns share one underlying `Bin` count or `Pending Review` adjustment cleanly.
>
> — `adr/0003-extend-warehouse-tasks-and-link-campaigns-via-join-table.md §Decision outcome, abridged` · full text: [adr/0003](../adr/0003-extend-warehouse-tasks-and-link-campaigns-via-join-table.md)

> Backfilling `bin_freeze_holds` for already-frozen bins during migration `0043` — Transactional `.up.sql` seeds active `manual` or `short_pick` hold rows from latest `bin_freeze_events` and verifies `bins.is_frozen` parity; tested via `db:migrate -> db:rollback -> db:migrate` in CI.
>
> — `sad.md §11, row 1, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Staged pairs (promote into live `migrations/` as `0043_create_bin_freeze_holds.{up,down}.sql` and `0044_alter_warehouse_tasks_for_audit.{up,down}.sql`):
- `docs/features/cycle-counts-audit/migrations/01_create_bin_freeze_holds.{up,down}.sql`
- `docs/features/cycle-counts-audit/migrations/02_alter_warehouse_tasks_for_audit.{up,down}.sql`

| Table / Column | Type | Constraints | Change |
|---|---|---|---|
| `bin_freeze_holds` (`id`, `warehouse_id`, `bin_id`, `hold_origin`, `reason_code`, `note`, `is_active`, `placed_by_user_id`, `placed_at`, `released_by_user_id`, `released_at`, `release_reason_code`, `release_note`, `created_at`, `updated_at`) | `UUID`, `VARCHAR(16/48)`, `TEXT`, `BOOLEAN`, `TIMESTAMPTZ` | `UNIQUE (warehouse_id, id)`; partial `UNIQUE (warehouse_id, bin_id) WHERE hold_origin = 'manual' AND is_active = TRUE`; `hold_origin IN ('manual','short_pick','cycle_count')`; `note`/`release_note <= 500`; `is_active` state-pairing `CHECK`; `idx_bin_freeze_holds_warehouse_bin_active` | added + backfill reusing `bins.id` |
| `bin_freeze_events.chk_bin_freeze_events_action_reason` | `CHECK` | adds `'cycle_count_cancelled'` for `action = 'unblock'` | altered |
| `warehouse_tasks.source_origin` | `VARCHAR(32)` | widens `blind_recount` to `IN ('short_pick_freeze','cycle_count_campaign','recount_rejection')` | altered |
| `warehouse_tasks.claim_token` | `UUID` | `NULL`; `NOT NULL` when `task_type = 'blind_recount' AND status = 'in_progress'` | added |
| `warehouse_tasks.attempt_number` | `INTEGER` | `NOT NULL DEFAULT 1`, `>= 1`, `>= 2` for `recount_rejection` | added |
| `warehouse_tasks.prior_auditor_user_id` | `UUID` | `NULL`, `FK -> users(id) ON DELETE RESTRICT`; `NOT NULL` for `recount_rejection`; partial index | added |
| `warehouse_tasks.last_reclaim_reason_code` | `VARCHAR(32)` | adds `'stalled_recount'` | altered |

— `data-model.md §Entities, bin_freeze_holds & warehouse_tasks, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-03 — happy

> **Given** an authorized Inventory Auditor opens the shared task queue in an active warehouse containing an open `Blind Recount Task` (originating from a `Short-Pick`, a `Cycle Count Campaign`, or a rejected `attempt + 1` recount)
> **When** the Inventory Auditor claims the task atomically, views only the target `Bin` canonical address (with expected `SKU` lists and quantities hidden), scans every physically present `SKU` or `SKU Packaging` (with live `Base UoM` conversion preview), `Batch`, and `Quality Status` via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (where `Simulate Scan` exposes only the assigned `Bin` barcode and the general active warehouse catalog—never filtered by or revealing the `Bin`'s expected `Stock Quant` rows or `Batch` codes; unexpected catalog items found on the shelf are allowed), confirms the shelf is physically empty unconditionally if zero items are scanned, and submits a count whose quantities match every expected `(SKU, Batch, Quality Status)` tuple with zero `Unmatched Finding` items
> **Then** the system closes the `Blind Recount Task` automatically with zero variance, advances and closes any linked `Cycle Count Campaign` whose `Bin` counts are all settled, and automatically releases only `cycle_count` and `short_pick` `Freeze Hold` records on that `Bin` (keeping any coexisting manual supervisor `Freeze Hold` active).
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — error

> **Given** an authorized Inventory Auditor is claiming or executing a `Blind Recount Task` in the active warehouse
> **When** the Inventory Auditor scans a malformed barcode or a different `Bin` than assigned, enters a zero, non-integer, or negative quantity (every scanned count line requires an integer quantity of at least `1`; a physically empty shelf must use the unconditional empty-`Bin` confirmation), leaves `Batch` blank on a known batch-tracked `SKU` (an unrecognized code is allowed as an `Unmatched Finding`, whereas blank is blocked), attempts to submit zero scanned lines without checking the unconditional empty-`Bin` confirmation (identical UI regardless of whether expected stock exists), attempts to re-submit an already-closed count or a stale draft whose claim token was invalidated by supervisor reclaim, or attempts to claim a `Blind Recount Task` while already holding another `in_progress` floor task
> **Then** the system blocks the action atomically with a plain-language explanation without leaking whether the `Bin` holds expected stock (and without surfacing expected `Bin` items or `Batch` lists through `Simulate Scan`) and without altering task state or balances.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — happy

> **Given** an authorized Warehouse Manager / Supervisor manages an active warehouse with an `in_progress` `Blind Recount Task` or an audit-frozen `Bin` carrying a `short_pick` or `cycle_count` `Freeze Hold`
> **When** the Warehouse Manager / Supervisor reclaims the stalled `in_progress` `Blind Recount Task` with a mandatory `Reason Code`, or layers a manual supervisor `Freeze Hold` (such as damaged rack or contamination hold) with a mandatory `Reason Code` onto that audit-frozen `Bin`
> **Then** reclaiming atomically returns the `Blind Recount Task` to `open`, invalidates the active claim token so any client-held unsubmitted draft scans (stored strictly on the client per claim token with zero server writes per scan) are discarded and rejected on sync/submit, and preserves the `Bin`'s active `Freeze Hold`; layering adds the independent manual `Freeze Hold` alongside the active audit hold without forcing a temporary unfreeze window (while attempting to place a second manual `Freeze Hold` on a `Bin` that already carries an active manual `Freeze Hold` remains rejected).
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — domain invariant

> **Given** a `Bin` in an active warehouse holds an active (`open` or `in_progress`) `Blind Recount Task`, a `Pending Review` `Discrepancy Adjustment`, or a manual supervisor `Freeze Hold` coexisting with an audit `Freeze Hold`
> **When** a `Warehouse Manager / Supervisor` attempts to manually unblock the `Bin` while the count or pending adjustment is unresolved, or when an audit `Freeze Hold` releases automatically upon count closure or approval while a manual supervisor `Freeze Hold` remains active
> **Then** the system blocks the premature manual unblock of the `Bin` and explains that the active recount or pending adjustment must be resolved first (while still permitting a `Warehouse Manager / Supervisor` to release specifically a coexisting `manual` `Freeze Hold` record once its physical cause is resolved, keeping the active audit/`short_pick` `Freeze Hold` and `Soft Freeze` intact until the count settles), and preserves `Soft Freeze` on the `Bin` whenever any manual supervisor `Freeze Hold` or other active audit `Freeze Hold` remains.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — cross-context

> **Given** `cycle-counts-audit` operates alongside `outbound`, `inventory`, `topology`, `warehouses`, and `tasks` in the same warehouse
> **When** (a) outbound `Short-Pick` places a `short_pick` `Freeze Hold` and queues a deduplicated `Blind Recount Task` on a `Bin` later targeted by a `Cycle Count Campaign`; (b) a `Warehouse Manager / Supervisor` submits a manual `lost_and_found` adjustment against a `Soft Freeze` `Bin` versus approving a `Discrepancy Adjustment` against an audit-frozen `Bin`; (c) a `cycle_count` `Freeze Hold` is placed on a `Storage` `Bin` holding `expected` `Putaway Task` or `Putback Task` commitments, or an actor attempts to edit, deactivate, or remove a `Bin` with any active `Freeze Hold`, active `Blind Recount Task`, or pending `Discrepancy Adjustment`; (d) a `System Administrator` attempts to revoke a member's `Inventory Auditor` role or remove the member, or an invited `Account Holder` attempts voluntary warehouse departure, while holding an `in_progress` `Blind Recount Task`; (e) an `Account Holder` holding an `in_progress` `Blind Recount Task` switches active role via `Role Switcher`, or accesses any **non-redacted** balance-bearing view (`inventory` stock/ledger, `inbound` `ASN`/`Putaway Task`, `outbound` `Outbound Order` and picking queues, `Cycle Count Campaign` target-`SKU` details, or `Discrepancy Adjustment` reviews/history — never redacted `Inventory Auditor` routes) before submitting a blind count; or (f) a dual-role worker holding an active `Putaway Task`, picking task, or `Putback Task` attempts to claim a `Blind Recount Task`
> **Then** (a) the `Cycle Count Campaign` links to the single existing `Blind Recount Task` without creating duplicate active tasks on that `Bin`; (b) manual `lost_and_found` adjustments stay blocked on `Soft Freeze` `Bin` locations while approved `Discrepancy Adjustment` settlements post atomically through the extended single-owner `inventory` boundary against the count's active audit `Freeze Hold`; (c) `topology` triggers `inventory` `expected`-commitment redirection on `cycle_count` freeze, and `Bin` edit, deactivation, or removal stays blocked until every hold, count, and pending adjustment clears; (d) role revocation, member removal, and voluntary departure are blocked until the `in_progress` `Blind Recount Task` is submitted or supervisor-reclaimed; (e) the shell displays the persistent `Active Task/Cart Banner` until cleared, and non-redacted prior access tracked at `(Account Holder, warehouse)` granularity stamps a visible *"expected stock may have been viewed"* audit notice on the submitted count; and (f) the single-active-task-per-worker rule applies uniformly across `Putaway Task`, picking, `Putback Task`, and `Blind Recount Task`.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Promote `01_create_bin_freeze_holds.{up,down}.sql` and `02_alter_warehouse_tasks_for_audit.{up,down}.sql` into live `migrations/` as `0043_*` and `0044_*` (confirm `0042` is the highest existing file first).
- [ ] Mirror `binFreezeHolds` table, constraints, indexes, and widened `binFreezeEvents` check in `src/shared/db/schema/topology.ts`.
- [ ] Mirror `claimToken`, `attemptNumber`, `priorAuditorUserId`, widened `sourceOrigin`, and `stalled_recount` checks in `src/shared/db/schema/tasks.ts`.
- [ ] Extend `src/shared/db/schema/topology.test.ts` and `src/shared/db/schema/tasks.test.ts` to assert column shapes, constraint names, and enum values.
- [ ] Run `pnpm db:migrate && pnpm db:rollback && pnpm db:migrate` against PostgreSQL 18.

## Edge cases

| Case | Behaviour |
|---|---|
| Re-running `01` backfill on a database with already-frozen `bins` | `ON CONFLICT (id) DO NOTHING` keeps backfill idempotent and preserves `bins.is_frozen` parity |
| Existing `in_progress` `blind_recount` rows missing `claim_token` | Forward migration must satisfy `chk_warehouse_tasks_in_progress_blind_recount_token` without breaking existing rows |
| Second active `manual` hold on same `Bin` | Rejected by `uq_bin_freeze_holds_active_manual_per_bin` while allowing `manual` + `short_pick`/`cycle_count` |
| Rollback of `02` then `01` | Restores prior check constraints and drops `bin_freeze_holds` cleanly with zero orphan references |

## Definition of Done

- [ ] Staged pairs `01`–`02` are promoted to live `migrations/` (`0043`–`0044`), and `pnpm db:migrate && pnpm db:rollback && pnpm db:migrate` exits `0`.
- [ ] `src/shared/db/schema/topology.test.ts` and `src/shared/db/schema/tasks.test.ts` pass under `pnpm test:unit`.
- [ ] Backfill parity keeps `bins.is_frozen = EXISTS(active bin_freeze_holds)` for seeded frozen bins.
- [ ] `pnpm typecheck` and `pnpm lint` (Biome 2) pass with zero errors.
