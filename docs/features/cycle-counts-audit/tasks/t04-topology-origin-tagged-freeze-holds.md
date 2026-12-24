---
id: T4
title: "Implement origin-tagged bin freeze holds in topology"
layer: "infra"
deps: ["T1"]
blocks: ["T9", "T11"]
acs: ["AC-01", "AC-03", "AC-09", "AC-10", "AC-13"]
files_hint:
  - "src/modules/topology/domain/freeze-holds.ts"
  - "src/modules/topology/domain/index.ts"
  - "src/modules/topology/infrastructure/bin-freeze-hold-repository.ts"
  - "src/modules/topology/application/ports.ts"
  - "src/modules/topology/application/soft-freeze-use-cases.ts"
  - "src/modules/topology/service.ts"
  - "src/modules/topology/application/bulk-lifecycle-freeze.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Implement origin-tagged bin freeze holds in topology

## Place in the sequence

- **Blocked by:** T1 — Promote freeze-hold and task-audit migrations with Drizzle schema · **Blocks:** T9 — Implement campaign launch/cancel and blind recount use cases, T11 — Wire cross-module IoC hooks and non-redacted prior-view logging · **Wave:** 2 (parallel with T2, T5, T6).
- **Lane:** own lane (`src/modules/topology/`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to reclaim a stalled `in_progress` `Blind Recount Task` with a mandatory `Reason Code` (returning it to `open`, discarding unsubmitted drafts, and keeping the `Bin` frozen), layer a manual supervisor `Freeze Hold` onto a `Bin` that already carries a `short_pick` or `cycle_count` `Freeze Hold`, and be blocked from manually unblocking a `Bin` while an active `Blind Recount Task` or pending `Discrepancy Adjustment` exists
> **So that** abandoned sessions never deadlock shelves and manual safety or quality holds are never cleared automatically by audit closures.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

Implements `bin_freeze_holds` repository and transactional acquire/release facades in `topology` while atomically maintaining cached `bins.is_frozen = EXISTS(active holds)` and keeping Step 3–7 callers backward-compatible.

## Inlined context

> `topology` owns `bin_freeze_holds` and exposes transactional acquire/release facade methods consumed by `outbound` and `audit`. Zero breaking changes to Step 3–7 `bins.is_frozen` readers.
>
> — `adr/0002-origin-tagged-bin-freeze-holds-with-cached-is-frozen.md §Decision outcome & §Neutral, abridged` · full text: [adr/0002](../adr/0002-origin-tagged-bin-freeze-holds-with-cached-is-frozen.md)

> **Hard rule:** Layering a `manual` hold onto an audit-frozen `Bin` is permitted without an unfreeze window; duplicate active `manual` holds are rejected; full unblock is blocked during active recount/`Pending Review` adjustment; releasing specifically a coexisting `manual` hold clears only that record while audit/`short_pick` hold keeps `Soft Freeze`.
>
> — `sad.md §6, Flow US-04, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

| Table | Columns touched | Change |
|---|---|---|
| `bin_freeze_holds` | all 15 columns (`hold_origin`, `reason_code`, `note`, `is_active`, `placed_*`, `released_*`) | read / insert / update |
| `bin_freeze_events` | `action`, `reason_code`, `note`, `actor_user_id` | insert (incl. `'cycle_count_cancelled'`) |
| `bins` | `is_frozen`, `updated_at` | update atomically to `EXISTS(active holds)` |

— `data-model.md §Entities, bin_freeze_holds, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal module facade consumed by `audit` ports (T13): `listBinFreezeHolds`, `layerManualFreezeHold`, `releaseManualFreezeHold` (`mode: "manual_only" | "full_unblock"`), plus in-tx `acquireFreezeHoldInTx`, `releaseFreezeHoldsByOriginInTx`, `listActiveFreezeHoldsForBinInTx`. Errors: `LOCATION_FROZEN` (`duplicate_manual_freeze_hold`), `CONFLICT` (`audit_blocker_active`), `VALIDATION_ERROR`, `NOT_FOUND`, `FORBIDDEN`.

— `contracts/openapi.yaml, operationIds listBinFreezeHolds, layerManualFreezeHold, releaseManualFreezeHold, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

- [ ] Add `src/modules/topology/domain/freeze-holds.ts` (`HOLD_ORIGINS`, `FREEZE_RELEASE_REASON_CODES` adding `cycle_count_cancelled`, `MANUAL_FREEZE_REASON_CODES` 5-code subset) and re-export from `domain/index.ts`.
- [ ] Add `src/modules/topology/infrastructure/bin-freeze-hold-repository.ts` (`insertHold`, `findActiveHoldsForBin`, `findHoldById`, `releaseHold`, `releaseByOrigins`, `recomputeBinIsFrozen`).
- [ ] Extend `BinOccupancyProviderPort` in `src/modules/topology/application/ports.ts` with optional `inspectActiveAuditBlockersInTx` (default returns `{ activeRecountTaskId: null, pendingAdjustmentId: null }`, keeping existing callers green).
- [ ] Update `src/modules/topology/application/soft-freeze-use-cases.ts` so `softFreezeBin`, `unblockBin`, and `applyAutomaticShortPickFreeze` manage `bin_freeze_holds`, layer `manual` holds onto audit-frozen bins without duplicate `manual` holds, block `full_unblock` when audit blockers exist, and allow `manual_only` release keeping `bins.is_frozen = true`.
- [ ] Expose `acquireFreezeHoldInTx`, `releaseFreezeHoldsByOriginInTx`, `listActiveFreezeHoldsForBinInTx`, `listBinFreezeHolds`, `layerManualFreezeHold`, and `releaseManualFreezeHold` from `src/modules/topology/service.ts` (re-exported via `index.ts`).
- [ ] Update/extend `src/modules/topology/application/bulk-lifecycle-freeze.test.ts` covering coexistence, duplicate `manual`, `manual_only` vs `full_unblock`, and audit-only release.

## Edge cases

| Case | Behaviour |
|---|---|
| Layer `manual` hold on a `Bin` with active `short_pick` or `cycle_count` hold | Succeeds (`bins.is_frozen` stays `true`); inserts `bin_freeze_holds` (`manual`) + `bin_freeze_events` |
| Layer second `manual` hold on a `Bin` with active `manual` hold | Rejected with `LOCATION_FROZEN` (`details.rule = "duplicate_manual_freeze_hold"`) |
| `releaseFreezeHoldsByOriginInTx(['cycle_count','short_pick'])` when `manual` hold active | Releases audit holds only; `bins.is_frozen` stays `true`, returns `manualHoldRemainedActive: true` |
| `softFreezeBin` triggers `expected`-commitment redirect on first freeze | Preserves existing `redirectExpectedOnSoftFreezeInTx` call when `cycle_count` hold freezes an unfrozen `Bin` |

## Definition of Done

- [ ] `src/modules/topology/application/bulk-lifecycle-freeze.test.ts` passes under `pnpm test:unit` covering hold coexistence, duplicate `manual`, `full_unblock` block, `manual_only` release, and `cycle_count_cancelled` event logging.
- [ ] Existing `src/modules/topology/topology.integration.test.ts` remains compatible (`bins.is_frozen` parity preserved).
- [ ] `pnpm typecheck` and `pnpm lint` clean.
