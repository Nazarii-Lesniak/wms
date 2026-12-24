---
id: T9
title: "Implement campaign launch/cancel and blind recount use cases"
layer: "app"
deps: ["T3", "T4", "T5", "T6", "T7", "T8"]
blocks: ["T10"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-09", "AC-11", "AC-12", "AC-13"]
files_hint:
  - "src/modules/audit/application/ports.ts"
  - "src/modules/audit/application/campaign-recount-use-cases.ts"
  - "src/modules/audit/application/queries.ts"
  - "src/modules/audit/application/campaign-recount-use-cases.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Implement campaign launch/cancel and blind recount use cases

## Place in the sequence

- **Blocked by:** T3 — audit domain, T4 — topology freeze holds, T5 — tasks blind recount, T6 — inventory settle + redact, T7 — warehouses SoD + nav, T8 — audit repos · **Blocks:** T10 — Implement adjustment settlement, freeze-hold facades, and audit service · **Wave:** 4.
- **Lane:** own lane (`src/modules/audit/application/campaign-recount-use-cases.ts`, `ports.ts`, `queries.ts`).

## Why (user story)

> **As an** Inventory Auditor
> **I want** to claim an open `Blind Recount Task` atomically from the shared queue (`Short-Pick`, `Cycle Count Campaign`, or rejected `attempt + 1`), see only the target `Bin` canonical address (no expected `SKU` list or quantities), scan every physical `SKU` / `SKU Packaging` (with live `Base UoM` conversion preview), `Batch`, and `Quality Status` via 3-way input (`USB` keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`), confirm an empty shelf unconditionally when zero items are found, and record any `Unmatched Finding` (`defect` / `quarantine` stock in `Storage`, unknown `Batch`, or inactive/unlisted `SKU`)
> **So that** physical counts reflect shelf reality without confirmation bias, missed lots, or blocked submissions.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

Implements `launchCycleCountCampaign`, `cancelCampaignBinCount`, `claimBlindRecountTask`, `submitBlindCount`, `reclaimBlindRecountTask`, and blind/campaign query use cases in strict lock order with zero expected-stock leaks.

## Inlined context

> **Launch:** lock warehouse, bins, tasks; check `allocated`/`expected` warnings + overlaps; acquire `cycle_count` hold (redirecting `expected`); link overlapping active task or `Pending Review` adjustment, else spawn open `blind_recount`. **Cancel:** block `in_progress`/`Pending Review`/`recount_rejection`; detach only if shared; else cancel task + release `cycle_count` hold only.
>
> — `sad.md §6, Flow US-01, abridged` · full text: [sad.md](../sad.md)

> **Submit:** verify active role, matching `claim_token`, and `in_progress`; compute whole-`Bin` variance (omitted expected = `0`); check prior-view log within 24 h lookback; zero variance + zero findings auto-closes task, advances campaigns, and releases `cycle_count`/`short_pick` holds only; otherwise creates 1 whole-`Bin` `pending_review` `Discrepancy Adjustment` keeping audit hold active.
>
> — `sad.md §6, Flow US-02 & Critical flow 1, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DDL changes. Uses repositories from T8 and in-tx facades from T4 (`topology`), T5 (`tasks`), T6 (`inventory`), and T7 (`warehouses`).

## API contract

Use cases backing `listCycleCountCampaigns`, `launchCycleCountCampaign`, `getCycleCountCampaign`, `cancelCampaignBinCount`, `listBlindRecountTasks`, `claimBlindRecountTask`, `listBlindCountSimulateScanCatalog`, `submitBlindCount`, and `reclaimBlindRecountTask`. Errors: `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN` (`prior_auditor_excluded`), `NOT_FOUND` (hide-existence), `CONFLICT` (`invalid_cancel_lifecycle`, `stale_claim_token`), `TASK_ALREADY_CLAIMED`, `RATE_LIMITED`.

— `contracts/openapi.yaml, campaigns & recounts paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

### AC-03 — happy

> **Given** an authorized Inventory Auditor opens the shared task queue in an active warehouse containing an open `Blind Recount Task` (originating from a `Short-Pick`, a `Cycle Count Campaign`, or a rejected `attempt + 1` recount)
> **When** the Inventory Auditor claims the task atomically, views only the target `Bin` canonical address (with expected `SKU` lists and quantities hidden), scans every physically present `SKU` or `SKU Packaging` (with live `Base UoM` conversion preview), `Batch`, and `Quality Status` via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (where `Simulate Scan` exposes only the assigned `Bin` barcode and the general active warehouse catalog—never filtered by or revealing the `Bin`'s expected `Stock Quant` rows or `Batch` codes; unexpected catalog items found on the shelf are allowed), confirms the shelf is physically empty unconditionally if zero items are scanned, and submits a count whose quantities match every expected `(SKU, Batch, Quality Status)` tuple with zero `Unmatched Finding` items
> **Then** the system closes the `Blind Recount Task` automatically with zero variance, advances and closes any linked `Cycle Count Campaign` whose `Bin` counts are all settled, and automatically releases only `cycle_count` and `short_pick` `Freeze Hold` records on that `Bin` (keeping any coexisting manual supervisor `Freeze Hold` active).
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — happy

> **Given** an authorized Inventory Auditor is executing an `in_progress` `Blind Recount Task` on a `Storage` `Bin`
> **When** the Inventory Auditor submits a count that omits one or more expected `(SKU, Batch, Quality Status)` tuples, records a positive or negative quantity difference (even ±1 `Base UoM`), records a swapped `Batch` pair, or logs any `Unmatched Finding` (`defect` or `quarantine` stock in `Storage`, an unrecognized `Batch` code, or an inactive or unlisted `SKU` code)
> **Then** the system treats every omitted expected tuple explicitly as counted `0` (recording a negative variance equal to the missing balance), blocks zero-variance auto-close, creates exactly one whole-`Bin` `Discrepancy Adjustment` in `Pending Review` containing all matched, shorted, missing-in-full, surplus, and `Unmatched Finding` rows together, links any waiting `Cycle Count Campaign`, and keeps the `Bin`'s audit `Freeze Hold` active.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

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

### AC-11 — happy

> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses `Cycle Count Campaign`, `Blind Recount Task`, `Discrepancy Adjustment`, or inventory stock and ledger screens on mobile or desktop
> **When** the member browses, searches, or filters records by status, `Zone`, `Bin`, `SKU`, or assignee
> **Then** the system shows only active-warehouse records in `uk` (default) or `en` with full desktop and mobile parity, pauses periodic queue refresh when the browser tab is hidden or the user is idle for more than 90 seconds, and whenever the active role is `Inventory Auditor`, hides and redacts campaign titles/labels when `SKU`-scoped, campaign target-`SKU` filters/criteria, expected `SKU` lists, `Stock Quant` balances, `Stock Ledger` quantities, `Discrepancy Adjustment` detail rows and outcome tags (`matched`, `shorted`, `missing-in-full`, `surplus`), and all variance amounts (both pending and settled)—showing only campaign status/progress counts, `Bin` addresses, adjustment status (`Pending Review` / `Approved` / `Rejected`), timestamps, and the auditor's own submitted raw count lines, while ensuring search and filter queries never match redacted fields.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — authorization

> **Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via `Role Switcher` to an operational role without mutation authority for the requested audit action
> **When** the caller reads campaigns, recounts, or adjustments for a non-member warehouse, attempts to launch or cancel a `Cycle Count Campaign` as a role other than `Warehouse Manager / Supervisor` or `WMS Operator / Dispatcher`, attempts to claim or submit a `Blind Recount Task` as a role other than `Inventory Auditor`, or attempts to re-link an `Unmatched Finding` row, approve or reject a `Discrepancy Adjustment`, reclaim a stalled `Blind Recount Task`, or manage manual `Freeze Hold` records as a role other than `Warehouse Manager / Supervisor`
> **Then** the system hides non-member warehouse existence completely and denies unauthorized or stale-tab role mutations with a clear authorization explanation without altering any campaign, task, `Freeze Hold`, or stock balance.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — cross-context

> **Given** `cycle-counts-audit` operates alongside `outbound`, `inventory`, `topology`, `warehouses`, and `tasks` in the same warehouse
> **When** (a) outbound `Short-Pick` places a `short_pick` `Freeze Hold` and queues a deduplicated `Blind Recount Task` on a `Bin` later targeted by a `Cycle Count Campaign`; (b) a `Warehouse Manager / Supervisor` submits a manual `lost_and_found` adjustment against a `Soft Freeze` `Bin` versus approving a `Discrepancy Adjustment` against an audit-frozen `Bin`; (c) a `cycle_count` `Freeze Hold` is placed on a `Storage` `Bin` holding `expected` `Putaway Task` or `Putback Task` commitments, or an actor attempts to edit, deactivate, or remove a `Bin` with any active `Freeze Hold`, active `Blind Recount Task`, or pending `Discrepancy Adjustment`; (d) a `System Administrator` attempts to revoke a member's `Inventory Auditor` role or remove the member, or an invited `Account Holder` attempts voluntary warehouse departure, while holding an `in_progress` `Blind Recount Task`; (e) an `Account Holder` holding an `in_progress` `Blind Recount Task` switches active role via `Role Switcher`, or accesses any **non-redacted** balance-bearing view (`inventory` stock/ledger, `inbound` `ASN`/`Putaway Task`, `outbound` `Outbound Order` and picking queues, `Cycle Count Campaign` target-`SKU` details, or `Discrepancy Adjustment` reviews/history — never redacted `Inventory Auditor` routes) before submitting a blind count; or (f) a dual-role worker holding an active `Putaway Task`, picking task, or `Putback Task` attempts to claim a `Blind Recount Task`
> **Then** (a) the `Cycle Count Campaign` links to the single existing `Blind Recount Task` without creating duplicate active tasks on that `Bin`; (b) manual `lost_and_found` adjustments stay blocked on `Soft Freeze` `Bin` locations while approved `Discrepancy Adjustment` settlements post atomically through the extended single-owner `inventory` boundary against the count's active audit `Freeze Hold`; (c) `topology` triggers `inventory` `expected`-commitment redirection on `cycle_count` freeze, and `Bin` edit, deactivation, or removal stays blocked until every hold, count, and pending adjustment clears; (d) role revocation, member removal, and voluntary departure are blocked until the `in_progress` `Blind Recount Task` is submitted or supervisor-reclaimed; (e) the shell displays the persistent `Active Task/Cart Banner` until cleared, and non-redacted prior access tracked at `(Account Holder, warehouse)` granularity stamps a visible *"expected stock may have been viewed"* audit notice on the submitted count; and (f) the single-active-task-per-worker rule applies uniformly across `Putaway Task`, picking, `Putback Task`, and `Blind Recount Task`.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Define `AuditPorts` in `src/modules/audit/application/ports.ts`.
- [ ] Implement `launchCycleCountCampaign` (`bins`, `zone_range` auto-skipping inactive bins, `sku_union` with `on_hand > 0`, cap `100`, overlap link vs new task, `cycle_count` hold + redirect, rate limit) and `cancelCampaignBinCount` (detach shared vs cancel standalone open, release `cycle_count` hold only, recompute status).
- [ ] Implement `claimBlindRecountTask` (active `inventory_auditor` role, dynamic Claim-time `attempt + 1` exclusion counting `Warehouse Owner`, `sameAuditorRecountBadge` in sole-auditor/Sandbox, max-1 active task), `submitBlindCount` (rate limit, token check, unconditional empty-`Bin`, blank `Batch` on tracked `SKU` block, omitted = `0`, prior-view lookup, zero-variance auto-close vs `pending_review` adjustment), and `reclaimBlindRecountTask` (active `warehouse_manager`, `stalled_recount`, rotate `claimToken`, preserve holds).
- [ ] Implement `queries.ts` (`listCycleCountCampaigns`, `getCycleCountCampaign` upserting prior-view log only for non-auditor, `listBlindRecountTasks`, `listBlindCountSimulateScanCatalog` general catalog only).
- [ ] Write unit tests in `src/modules/audit/application/campaign-recount-use-cases.test.ts` with fake ports covering every happy and error branch.

## Edge cases

| Case | Behaviour |
|---|---|
| `zone_range` contains 2 active + 1 inactive `Storage` `Bin` | Auto-skips inactive bin (`skippedInactiveBinsCount: 1`), launches 2 active bins |
| Explicit `binIds` includes inactive or non-`Storage` `Bin` | Rejects atomically with `VALIDATION_ERROR`, zero holds created |
| `sku_union` targets `SKU`s with `expected > 0` only (`on_hand = 0`) | Rejects with `VALIDATION_ERROR` (`empty_sku_union`) |
| Prior auditor claims `attempt + 1` in `Custom Warehouse` with another active auditor/`Owner` | Blocked with `FORBIDDEN` (`prior_auditor_excluded`) |

## Definition of Done

- [ ] `src/modules/audit/application/campaign-recount-use-cases.test.ts` passes under `pnpm test:unit`.
- [ ] Zero expected-stock quantities or `Batch` codes returned by `claimBlindRecountTask`, `listBlindCountSimulateScanCatalog`, or `submitBlindCount`.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
