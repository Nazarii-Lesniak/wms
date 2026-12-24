---
id: T5
title: "Extend tasks module for blind recount campaigns and reclaim"
layer: "infra"
deps: ["T1"]
blocks: ["T9", "T11"]
acs: ["AC-01", "AC-03", "AC-05", "AC-06", "AC-09", "AC-13"]
files_hint:
  - "src/modules/tasks/domain/putaway-state-machine.ts"
  - "src/modules/tasks/domain/index.ts"
  - "src/modules/tasks/infrastructure/warehouse-task-repository.ts"
  - "src/modules/tasks/service.ts"
  - "src/modules/tasks/domain/blind-recount.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Extend tasks module for blind recount campaigns and reclaim

## Place in the sequence

- **Blocked by:** T1 — Promote freeze-hold and task-audit migrations with Drizzle schema · **Blocks:** T9 — Implement campaign launch/cancel and blind recount use cases, T11 — Wire cross-module IoC hooks and non-redacted prior-view logging · **Wave:** 2 (parallel with T2, T4, T6).
- **Lane:** own lane (`src/modules/tasks/`).

## Why (user story)

> **As an** Inventory Auditor
> **I want** to claim an open `Blind Recount Task` atomically from the shared queue (`Short-Pick`, `Cycle Count Campaign`, or rejected `attempt + 1`), see only the target `Bin` canonical address (no expected `SKU` list or quantities), scan every physical `SKU` / `SKU Packaging` (with live `Base UoM` conversion preview), `Batch`, and `Quality Status` via 3-way input (`USB` keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`), confirm an empty shelf unconditionally when zero items are found, and record any `Unmatched Finding` (`defect` / `quarantine` stock in `Storage`, unknown `Batch`, or inactive/unlisted `SKU`)
> **So that** physical counts reflect shelf reality without confirmation bias, missed lots, or blocked submissions.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

Extends the authoritative `warehouse_tasks` queue with `blind_recount` creation, atomic claiming (`FOR UPDATE SKIP LOCKED` + `claim_token` rotation), completion, open campaign-origin cancellation, and supervisor reclaim (`stalled_recount`).

## Inlined context

> **Chosen:** Option 1. Keeps one authoritative floor task queue (`warehouse_tasks`) enforcing both uniqueness invariants natively in PostgreSQL while letting multiple campaigns share one underlying `Bin` count or `Pending Review` adjustment cleanly.
>
> — `adr/0003-extend-warehouse-tasks-and-link-campaigns-via-join-table.md §Decision outcome, abridged` · full text: [adr/0003](../adr/0003-extend-warehouse-tasks-and-link-campaigns-via-join-table.md)

> **Hard rule:** `uq_warehouse_tasks_open_blind_recount_per_bin` and `uq_warehouse_tasks_single_active_per_worker` remain authoritative across `putaway`, `pick`, `putback`, and `blind_recount`; `claim_token` is RFC 9562 UUIDv7 rotated on every claim and supervisor reclaim.
>
> — `data-model.md §Entities, warehouse_tasks & sad.md §8, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([sad.md](../sad.md) · [data-model.md](../data-model.md) · [adr/0003](../adr/0003-extend-warehouse-tasks-and-link-campaigns-via-join-table.md)) and follow it. Do not guess.

## Data delta

| Column (`warehouse_tasks`) | Type | Constraints | Change |
|---|---|---|---|
| `source_origin` | `VARCHAR(32)` | `'short_pick_freeze' \| 'cycle_count_campaign' \| 'recount_rejection'` | read / insert |
| `claim_token` | `UUID` | rotated UUIDv7 on claim/reclaim; cleared on complete/cancel | read / insert / update |
| `attempt_number` | `INTEGER` | `>= 1` (`>= 2` for `recount_rejection`) | read / insert |
| `prior_auditor_user_id` | `UUID` | `NOT NULL` for `recount_rejection` | read / insert |
| `last_reclaim_reason_code` | `VARCHAR(32)` | includes `'stalled_recount'` | update |

— `data-model.md §Entities, warehouse_tasks, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal in-tx facades exported on `@/modules/tasks` (`service.ts`): `createBlindRecountTaskInTx`, `findActiveBlindRecountForBinInTx`, `lockBlindRecountTaskInTx`, `claimBlindRecountTaskInTx`, `completeBlindRecountTaskInTx`, `cancelOpenCampaignBlindRecountTaskInTx`, `reclaimBlindRecountTaskInTx`, `listBlindRecountTasksPage`. Never returns `claimToken` in queue listings.

— `contracts/openapi.yaml, BlindRecountTask / claimBlindRecountTask / reclaimBlindRecountTask, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 — happy

> **Given** an authorized Warehouse Manager / Supervisor or WMS Operator / Dispatcher is working in an active warehouse with active `Storage` `Bin` locations (some optionally carrying `allocated`, `expected`, or pre-existing `Freeze Hold` states)
> **When** the actor launches a manual `Cycle Count Campaign` targeting selected `Storage` `Bin` locations, a `Storage` `Zone` / aisle range, or the `Storage` `Bin` locations holding selected `SKU` items at launch time (explicitly labeled as full-`Bin` counts), inspects campaign progress, or cancels an `open` (unstarted) campaign count
> **Then** the system places a `cycle_count` `Freeze Hold` on each newly locked `Storage` `Bin` (blocking new allocations, new putaways, and picking transfers from that `Bin` until resolved, matching `Soft Freeze` semantics), redirects in-flight `expected` commitments via `Soft Freeze`, warns on active `allocated` or `expected` balances without blocking launch, links overlapping `Bin` locations to any existing active `Blind Recount Task` or `Pending Review` `Discrepancy Adjustment` instead of creating duplicates, and on cancelling an `open` campaign-origin count releases only its `cycle_count` `Freeze Hold` while preserving any coexisting manual or `short_pick` `Freeze Hold` (when a cancelled campaign count was linked to a shared `Short-Pick`-origin or another campaign's active task or `Pending Review` adjustment, cancelling only detaches this campaign's link and does not cancel the shared task or release its hold; per-`Bin` cancellation sets campaign status to `Cancelled` when all counts are cancelled, or `Completed` with a cancelled-count indicator when all remaining counts settle).
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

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

### AC-06 — happy

> **Given** an authorized Warehouse Manager / Supervisor opens a whole-`Bin` `Discrepancy Adjustment` in `Pending Review` (displaying matched, shorted, omitted-as-`0`, surplus, swapped-`Batch` pairs, `Batch Hold` and warehouse-local expiry badges, `Unmatched Finding` items, `static`-bin and weight-limit advisory warnings, and any *"expected stock may have been viewed"* audit badge)
> **When** the Warehouse Manager / Supervisor either chooses **Approve** (automatically stamping the `cycle_count_variance` `Reason Code`, using one auto-preselected default active unfrozen `Quarantine` Zone `Bin` at the adjustment level with optional per-row override when multiple exist for any `defect` or `quarantine` `Unmatched Finding` or surplus expired / `Batch Hold` lot, and re-linking any `SKU` / `Batch` newly registered or activated by a `WMS Operator / Dispatcher` onto its `Unmatched Finding` row before settling — whereas typoed or false findings with no real catalog item must be handled via **Reject** for a clean recount, never silently deleted) or chooses **Reject** with a mandatory `Reason Code` (plus free-text explanation when `other`)
> **Then** on **Approve**, the system re-verifies the live `Stock Quant` `on_hand` balance per `(SKU, Batch, Quality Status)` tuple against the count submission baseline (ignoring unrelated `allocated` or `expected` counter changes while still enforcing live `on_hand >= allocated`), evaluates `Batch` expiry for surplus routing against the warehouse-local calendar date **at Approval time**, atomically posts balanced zero-sum compensating `Bin <-> lost_and_found` `Stock Ledger` entries referencing the `Discrepancy Adjustment` and `cycle_count_variance` `Reason Code` (assigning `quarantine` `Quality Status` to surplus expired / `Batch Hold` lots, `defect` to physically damaged findings, and `quarantine` to suspect findings; when expected `good` units are physically found as `defect` / `quarantine`, reclassifying up to the minimum of expected `good` and found units directly via `Storage -> Quarantine Zone Bin` and posting any excess via `lost_and_found -> Quarantine Zone Bin`; and routing newly discovered `defect` / `quarantine` or surplus expired / `Batch Hold` units via `lost_and_found -> Quarantine Zone Bin`), advances and closes linked `Cycle Count Campaign` records when all their `Bin` counts settle, and releases only `cycle_count` and `short_pick` `Freeze Hold` records (leaving any manual supervisor `Freeze Hold` active); on **Reject**, the system closes `attempt N` as rejected, keeps the `Bin` frozen, and spawns a fresh `open` `Blind Recount Task` (`attempt + 1`) that in a `Custom Warehouse` blocks the prior `Account Holder` from claiming it—evaluated dynamically **at Claim time**—whenever at least one other active accepted member (excluding `Pending Invitation` seats and deactivated memberships) holds `Inventory Auditor` or `Warehouse Owner` authority (otherwise allowing same-auditor recount with an audit badge; in a `Sandbox Warehouse`, allowing same-auditor claim with a warning badge).
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — happy

> **Given** an authorized Warehouse Manager / Supervisor manages an active warehouse with an `in_progress` `Blind Recount Task` or an audit-frozen `Bin` carrying a `short_pick` or `cycle_count` `Freeze Hold`
> **When** the Warehouse Manager / Supervisor reclaims the stalled `in_progress` `Blind Recount Task` with a mandatory `Reason Code`, or layers a manual supervisor `Freeze Hold` (such as damaged rack or contamination hold) with a mandatory `Reason Code` onto that audit-frozen `Bin`
> **Then** reclaiming atomically returns the `Blind Recount Task` to `open`, invalidates the active claim token so any client-held unsubmitted draft scans (stored strictly on the client per claim token with zero server writes per scan) are discarded and rejected on sync/submit, and preserves the `Bin`'s active `Freeze Hold`; layering adds the independent manual `Freeze Hold` alongside the active audit hold without forcing a temporary unfreeze window (while attempting to place a second manual `Freeze Hold` on a `Bin` that already carries an active manual `Freeze Hold` remains rejected).
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — cross-context

> **Given** `cycle-counts-audit` operates alongside `outbound`, `inventory`, `topology`, `warehouses`, and `tasks` in the same warehouse
> **When** (a) outbound `Short-Pick` places a `short_pick` `Freeze Hold` and queues a deduplicated `Blind Recount Task` on a `Bin` later targeted by a `Cycle Count Campaign`; (b) a `Warehouse Manager / Supervisor` submits a manual `lost_and_found` adjustment against a `Soft Freeze` `Bin` versus approving a `Discrepancy Adjustment` against an audit-frozen `Bin`; (c) a `cycle_count` `Freeze Hold` is placed on a `Storage` `Bin` holding `expected` `Putaway Task` or `Putback Task` commitments, or an actor attempts to edit, deactivate, or remove a `Bin` with any active `Freeze Hold`, active `Blind Recount Task`, or pending `Discrepancy Adjustment`; (d) a `System Administrator` attempts to revoke a member's `Inventory Auditor` role or remove the member, or an invited `Account Holder` attempts voluntary warehouse departure, while holding an `in_progress` `Blind Recount Task`; (e) an `Account Holder` holding an `in_progress` `Blind Recount Task` switches active role via `Role Switcher`, or accesses any **non-redacted** balance-bearing view (`inventory` stock/ledger, `inbound` `ASN`/`Putaway Task`, `outbound` `Outbound Order` and picking queues, `Cycle Count Campaign` target-`SKU` details, or `Discrepancy Adjustment` reviews/history — never redacted `Inventory Auditor` routes) before submitting a blind count; or (f) a dual-role worker holding an active `Putaway Task`, picking task, or `Putback Task` attempts to claim a `Blind Recount Task`
> **Then** (a) the `Cycle Count Campaign` links to the single existing `Blind Recount Task` without creating duplicate active tasks on that `Bin`; (b) manual `lost_and_found` adjustments stay blocked on `Soft Freeze` `Bin` locations while approved `Discrepancy Adjustment` settlements post atomically through the extended single-owner `inventory` boundary against the count's active audit `Freeze Hold`; (c) `topology` triggers `inventory` `expected`-commitment redirection on `cycle_count` freeze, and `Bin` edit, deactivation, or removal stays blocked until every hold, count, and pending adjustment clears; (d) role revocation, member removal, and voluntary departure are blocked until the `in_progress` `Blind Recount Task` is submitted or supervisor-reclaimed; (e) the shell displays the persistent `Active Task/Cart Banner` until cleared, and non-redacted prior access tracked at `(Account Holder, warehouse)` granularity stamps a visible *"expected stock may have been viewed"* audit notice on the submitted count; and (f) the single-active-task-per-worker rule applies uniformly across `Putaway Task`, picking, `Putback Task`, and `Blind Recount Task`.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Extend `src/modules/tasks/domain/putaway-state-machine.ts` (`source_origin` union adding `cycle_count_campaign` and `recount_rejection`; `TASK_RECLAIM_REASON_CODES` adding `stalled_recount`) and export from `domain/index.ts`.
- [ ] Extend `src/modules/tasks/infrastructure/warehouse-task-repository.ts` with `createBlindRecountTaskInTx`, `findActiveBlindRecountForBinInTx`, `claimBlindRecountTaskInTx` (`FOR UPDATE SKIP LOCKED`, checks `findActiveTaskForWorkerInTx`, rotates `claimToken` UUIDv7), `completeBlindRecountTaskInTx` (asserts `status = 'in_progress'`, `assignedToUserId`, matching `claimToken`), `cancelOpenCampaignBlindRecountTaskInTx` (only `status = 'open' AND source_origin = 'cycle_count_campaign'`), `reclaimBlindRecountTaskInTx` (only `status = 'in_progress'`, clears assignee, rotates `claimToken`), and cursor-paginated `listBlindRecountTasks` excluding `claimToken`.
- [ ] Export these facades from `src/modules/tasks/service.ts` (re-exported via `src/modules/tasks/index.ts`).
- [ ] Add unit tests in `src/modules/tasks/domain/blind-recount.test.ts` validating `source_origin`, `attempt_number`, `stalled_recount`, and state guards.

## Edge cases

| Case | Behaviour |
|---|---|
| Worker already holds `putaway`, `pick`, or `putback` `in_progress` task | `claimBlindRecountTaskInTx` returns `TASK_ALREADY_CLAIMED` (`single_active_task_per_worker`) |
| Submit with stale `claim_token` after supervisor reclaim | Rejected with `CONFLICT` (`stale_claim_token`); zero state change |
| Cancel `in_progress`, `short_pick_freeze`, or `recount_rejection` task | Rejected with `CONFLICT` (`invalid_cancel_lifecycle`) |
| Reclaim task that is `open` or `completed` | Rejected with `CONFLICT` |

## Definition of Done

- [ ] `src/modules/tasks/domain/blind-recount.test.ts` passes under `pnpm test:unit`.
- [ ] Existing `tasks` queue listing tests still pass with zero `claimToken` leakage.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
