---
id: T19
title: "Add PostgreSQL 18 concurrency, hold-coexistence, and secrecy tests"
layer: "tests"
deps: ["T11", "T15", "T16", "T17", "T18"]
blocks: []
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13"]
files_hint:
  - "src/modules/audit/audit.integration.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT (NON-red: Docker/PG18 daemon unavailable)"
---

# T19 — Add PostgreSQL 18 concurrency, hold-coexistence, and secrecy tests

## Place in the sequence

- **Blocked by:** T11 — IoC + prior-view wiring, T15 — SCR-01 + SCR-02 UI, T16 — SCR-03 + SCR-04 UI, T17 — SCR-05 + SCR-06 UI, T18 — SCR-07 + bin detail UI · **Blocks:** none · **Wave:** 9 (parallel with T20).
- **Lane:** own lane (`src/modules/audit/audit.integration.test.ts`).

## Why (user story)

> **As an** Inventory Auditor, System Administrator, Warehouse Manager / Supervisor, or Picker / Storekeeper
> **I want** expected `Stock Quant` and `Stock Ledger` balances (plus campaign target-`SKU` filters and all variance numbers) hidden/redacted during active `Inventory Auditor` sessions (with an *"expected stock may have been viewed"* audit badge whenever an `Account Holder` viewed inventory, inbound, outbound, or supervisor balances before submitting), role revocation and departure guards plus the persistent `Active Task/Cart Banner` for `in_progress` `Blind Recount Task` holders, and consistent single-active-task-per-worker enforcement across all floor task types
> **So that** blind audits cannot be bypassed through other workspace tabs and active recounts never leave workers or racks stranded.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

Verifies all concurrency, `Freeze Hold` coexistence, zero-sum `Stock Ledger`, `Account Holder` SoD, Claim-time exclusion, redaction non-oracle, prior-view tracking, and cross-module guards against real PostgreSQL 18.

## Inlined context

> **QG-1:** `0` duplicate active `Blind Recount Task` records per `Bin`, `0` double-claimed recounts, `0` double-settled `Discrepancy Adjustment` decisions, `0` manually locked `Freeze Hold` records cleared on audit close, and `0` non-zero `Stock Ledger` drifts.
> **QG-2:** `100%` blind-count secrecy (0 leaks); self-approval blocked by `Account Holder` identity; hide-existence `Not Found`; write rate limit `≤ 60 write requests/min per (Account Holder, warehouse)`.
>
> — `sad.md §10, QG-1 & QG-2, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md)) and follow it. Do not guess.

## Data delta

No schema changes. Uses `build*` fixtures from `src/modules/audit/testing/fixtures.ts` inside isolated test warehouses.

## API contract

Internal integration test suite verifying use cases, facades, and SQL constraints directly against PostgreSQL 18 (`pnpm test:integration`).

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

- [ ] Test concurrent overlapping campaign launches + `Short-Pick` task linking (0 duplicate active `blind_recount` rows per `Bin`) and detach-only vs standalone cancel.
- [ ] Test concurrent `claimBlindRecountTask` races (single winner), max-1 active task across `putaway`/`pick`/`putback`/`blind_recount`, and stale `claim_token` rejection after supervisor reclaim.
- [ ] Test concurrent Approve + Reject races (single winner), live `on_hand` drift rejection (ignoring unrelated `allocated`/`expected` shifts), `allocated` protection on write-off & direct `Storage -> Quarantine` reclass, approval-time expiry, `min(expected, found)` split, and `0` `Stock Ledger` drift.
- [ ] Test `manual` + `short_pick` + `cycle_count` `Freeze Hold` coexistence, duplicate `manual` rejection, blocked `full_unblock`, `manual_only` release, and audit auto-unfreeze leaving `manual` active.
- [ ] Test `Account Holder` SoD in `Custom Warehouse` (multi-supervisor block, `Pending Invitation` excluded, `Warehouse Owner` counted, sole-supervisor override + badge) and `Sandbox Warehouse` badge, plus Claim-time `attempt + 1` exclusion.
- [ ] Test `inventory_auditor` redaction & SQL search non-oracle on campaigns, adjustments, stock, and ledger, non-redacted prior-view log upsert (excluding redacted routes), `inventory_auditor` role revoke/removal/leave guards, Bin edit/deactivate/remove guards, and `60/min` rate limiter.
- [ ] Verify `pnpm db:migrate && pnpm db:rollback && pnpm db:migrate` leaves schema and `bins.is_frozen` parity clean.

## Edge cases

| Case | Behaviour |
|---|---|
| `Pending Invitation` supervisor exists alongside 1 active supervisor | Treated as sole active supervisor (override allowed with mandatory reason + explanation) |
| Audit closes with zero variance on a `Bin` that also carries a `manual` hold | Audit hold releases; `bins.is_frozen` remains `true` |
| Dual-role worker switches to `inventory_auditor` after visiting `outbound` | Submission within 24 h stamps `prior_balance_viewed_flag = true` |

## Definition of Done

- [ ] `pnpm test:integration` passes 100% of `src/modules/audit/audit.integration.test.ts` scenarios against PostgreSQL 18.
- [ ] `0` duplicate tasks, `0` double settlements, `0` cleared manual holds, `0` `Stock Ledger` drift.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
