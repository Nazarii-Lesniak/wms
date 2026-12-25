---
id: T20
title: "Verify cross-module integration, 100/200/10k latency benchmark, and Playwright desktop/mobile E2E"
layer: "tests"
deps: ["T3", "T13", "T14", "T16", "T17", "T18", "T19"]
blocks: []
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13", "AC-14", "AC-15", "AC-16", "AC-17", "AC-18", "AC-19", "AC-20"]
files_hint: ["src/modules/sandbox/sandbox.integration.test.ts", "src/modules/analytics/infrastructure/analytics-benchmark.fixture.ts", "src/modules/analytics/analytics.integration.test.ts", "tests/e2e/sandbox-dashboards.spec.ts"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "L"   # justified: final epic verification suite spanning all 20 verbatim acceptance criteria, latency benchmark, and desktop/mobile E2E
status: "done"
step: "COMMIT"
---

# T20 — Verify cross-module integration, 100/200/10k latency benchmark, and Playwright desktop/mobile E2E

## Place in the sequence

- **Blocked by:** T3 — Promote migration 03, T13 — Add Route Handlers, T14 — Wire hooks, lifted provider, nav access, and i18n, T16–T19 — All `SCR-01`–`SCR-07` UI tasks · **Blocks:** — · **Wave:** 9 (final verification gate before `/sdd:review`).
- **Lane:** Own lane (dedicated test files; zero production edits except fixing real bugs uncovered by verification).

## Why (user story)

> **As an** Account Holder
> **I want** to launch my own personal `Sandbox Warehouse` on demand from onboarding or the warehouse switcher without consuming my Free-tier `Custom Warehouse` quota
> **So that** I can evaluate the entire warehouse workflow and dashboards within five minutes on realistic, relative-dated data that balances to zero discrepancy.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task proves all 20 acceptance criteria, quality goals (`QG-1`–`QG-3`), NFR latency/footprint/polling ceilings, and `desktop-chromium` + `mobile-chromium` visual/layout stability end-to-end against real PostgreSQL 18.

## Inlined context

> `QG-1`: `0` discrepancy, `0` partial-wipe commits, `≤ 500 KB` logical baseline rows, p95 `≤ 1,500 ms` (warm DB) / `≤ 3,500 ms` (cold start).
> `QG-2`: `0` leaked fields to `Inventory Auditor`, immediate role-switch cache clearing, 10-min deduped balance-view log, `100%` `375px` mobile & `>= 1024px` desktop parity, touch targets `≥ 44 px`, `CLS <= 0.1`, `100%` `uk`/`en` parity.
> `QG-3`: Overview p95 `≤ 250 ms` (`≥ 20 req/s`), 90d Analytics p95 `≤ 600 ms` on `100` `Bin`s / `200` `SKU`s / `10,000` ledger rows (`10` concurrent clients); `0` background requests after `90 s` idle / hidden Overview; `0` auto polling on Analytics.
>
> — `sad.md §10, QG-1, QG-2, QG-3, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Run `EXPLAIN (ANALYZE)` and full `create -> exercise workflows -> reset -> reconcile` lifecycle against `postgres:18-alpine` (`sad.md` §11); use strictly synthetic non-PII addresses (`*.example.test`).
>
> — `sad.md §11 & data-model.md §Test fixtures, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [screens.md](../screens.md)) and follow it. Do not guess.

## Data delta

Test-only benchmark fixture `createAnalyticsBenchmarkFixture` (never under `migrations/`). Zero schema changes.

— `data-model.md §Test fixtures, createAnalyticsBenchmarkFixture, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Tests all 9 OpenAPI operations end-to-end (`contracts/openapi.yaml`).

## Acceptance criteria

### AC-01 — happy path

> **Given** an authenticated `Account Holder` owns zero `Sandbox Warehouse` records (whether or not they already own one Free-tier `Custom Warehouse`)
> **When** the `Account Holder` chooses to launch a `Sandbox Warehouse` from onboarding or the warehouse switcher
> **Then** the system creates a solo `Sandbox Warehouse` excluded from the Free-tier `Custom Warehouse` limit, opens it on the warehouse home screen with `Warehouse Manager / Supervisor` as the initial active role and the unrestricted `Role Switcher` enabled across all 9 roles, and populates a deterministic baseline (using no external uploaded image assets so zero file-storage quota is consumed) containing roughly 35 active `Bin`s across all 5 `Zone`s (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`), roughly 24 `SKU`s spanning at least 2 `Base UoM` families (with `SKU Packaging`, `Batch` expiry dates, and 1 active `Batch Hold` on a `Storage` lot), 6 `Partner`s, roughly 15 to 20 static and dynamic `Putaway Rule`s, live documents spanning every operational stage (3 `ASN`s in `Expected`, `In Receiving`, and `Discrepancy`; 1 physical `quarantine`-status lot inside the `Quarantine` `Zone`; 4 `Outbound Order`s in `New`, highest-priority VIP `Allocated`, `Checked`, and `Packed`; 1 active `Cycle Count Campaign` with a `Blind Recount Task` holding an audit `Freeze Hold` on its `Bin`; 1 separate `Short-Pick`-frozen `Bin`—2 frozen `Bin`s in total; historical `Checker` packing discrepancy entries; completed accurate, variance, rejected-superseded, and pending-review recount/adjustment records; `opening_balance` entries distinct from write-off shrinkage, `Quarantine` `Write-off / Scrap`, and `Return to Supplier` entries; and slow-moving plus expired `good` `Storage` lots aged beyond 90 days), and roughly 180 to 250 relative-dated `Stock Ledger` entries spanning roughly 95 days so every flow and `ABC Classification` window (`7 / 30 / 90` days) and every `Dead Stock` threshold (`30 / 60 / 90` days) displays non-empty results immediately.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — domain invariant

> **Given** an `Account Holder` already owns a `Sandbox Warehouse` or double-triggers the launch action simultaneously
> **When** the launch action is processed
> **Then** the system enforces the invariant of at most one `Sandbox Warehouse` per `Account Holder`, opens the existing `Sandbox Warehouse` rather than creating a duplicate, and leaves the `Account Holder`'s Free-tier `Custom Warehouse` quota unchanged.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-03 — cross-context

> **Given** a `Sandbox Warehouse` has just been created or reset
> **When** inventory reconciliation, task queues, `Freeze Hold` status, and `Putaway Task` commitments are inspected across modules
> **Then** every `Stock Quant` balance matches posted `Stock Ledger` history with zero discrepancy across physical `Bin`s and `Virtual Location`s, at most one in-progress task is assigned to the `Warehouse Owner`, every frozen `Bin` carries a matching active `Freeze Hold`, and every open `Putaway Task` carries its corresponding expected-stock commitment.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — happy path

> **Given** a `Warehouse Owner` is inside their `Sandbox Warehouse` after modifying stock, documents, or floor tasks
> **When** the `Warehouse Owner` confirms `Sandbox Reset` through the simple confirmation dialog (which warns only when the `Warehouse Owner` holds an active in-progress task or non-empty virtual cart and does not require typing the warehouse name)
> **Then** the system atomically wipes all operational records belonging exclusively to that `Sandbox Warehouse` while preserving the warehouse identity, name, configured time zone, owner membership, and prior non-redacted balance-view logs (so blind-count prior-view safeguards remain intact), re-seeds the fresh relative-dated ~95-day baseline (consuming zero external image-storage quota), redirects to the warehouse home screen under the `Warehouse Manager / Supervisor` active role, clears any stale active work banner, and confirms that the reset succeeded.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — authorization

> **Given** an actor is either not the `Warehouse Owner` of the target `Sandbox Warehouse` (including another `Account Holder` or a non-owner `System Administrator`) or targets any `Custom Warehouse`
> **When** the actor attempts to trigger `Sandbox Reset`
> **Then** the system blocks the action (hiding existence from non-members and denying non-owners) and explains that `Sandbox Reset` is strictly restricted to the `Warehouse Owner` of a `Sandbox Warehouse` and can never run on a `Custom Warehouse`.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-06 — domain invariant

> **Given** a `Sandbox Warehouse` is open in the workspace
> **When** the `Warehouse Owner` views membership settings or attempts to create a `Pending Invitation` or directly add another `Account Holder`
> **Then** the system displays a solo sandbox indicator instead of the shared `Seat` quota counter and blocks creating any new invitations or direct additions because a `Sandbox Warehouse` accepts no additional members (if a pre-existing `Sandbox Warehouse` created before this feature already holds extra members, no silent eviction happens until resolved per open questions, while `Sandbox Reset` remains strictly limited to the `Warehouse Owner`), and the `Warehouse Owner` may still permanently delete the `Sandbox Warehouse` via verbatim `Danger Zone` confirmation.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — error

> **Given** a `Sandbox Reset` is already in progress for that `Sandbox Warehouse` or the owner triggered a reset within the cooldown window (initial `Sandbox Warehouse` creation and `Danger Zone` deletion do not consume the reset cooldown budget)
> **When** the `Warehouse Owner` triggers `Sandbox Reset` again (or another tab submits a concurrent mutation during an active reset)
> **Then** the system immediately rejects the duplicate reset with a wait message until the active reset or cooldown finishes, and immediately rejects any concurrent floor mutation on the resetting warehouse with a conflict notice rather than queuing it onto newly re-seeded records, leaving zero partial or inconsistent data.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — happy path

> **Given** a member holds active role `Warehouse Manager / Supervisor` or `System Administrator` in a warehouse
> **When** the member opens Operational Overview
> **Then** the system shows live active task counts grouped by task type and status, `ASN` and `Outbound Order` document progress counts, stocked active `SKU` and `Bin` summary counts, frozen `Bin` count (including `Short-Pick` freeze counts and reasons), outbound shortage alerts, pending `Discrepancy Adjustment` count, a `Sandbox Warehouse` age notice once the most recent seed exceeds the fixed system age threshold (default 14 days, showing the `Sandbox Reset` shortcut strictly to the `Warehouse Owner` while viewing as `Warehouse Manager / Supervisor` or `System Administrator`—never cluttering floor or `Inventory Auditor` views), and quick actions strictly limited to commands the active role is permitted to run (so `System Administrator` does not see supervisor-only approval, freeze, or campaign launch actions, and `Warehouse Manager / Supervisor` does not see admin-only staff or settings actions).
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — happy path

> **Given** a member holds active floor or operator role `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, or `Loader / Shipper`
> **When** the member opens Operational Overview on mobile or desktop
> **Then** the system omits restricted management stock metrics server-side (not merely hiding them in the interface) and returns only each role's actionable queue counts, their current active assigned task or virtual cart status matching the `Active Task/Cart Banner`, and direct shortcuts to resume work: `WMS Operator / Dispatcher` (`Draft`/`Expected`/`Discrepancy` `ASN`s, `New`/`Allocated` `Outbound Order`s, unassigned tasks), `Receiver` (`Expected`/`In Receiving` `ASN`s, dock tasks), `Picker / Storekeeper` (open `Putaway Task`s, `Putback Task`s, pick tasks, `Needs Target Bin` count), `Checker` (`Picked` orders awaiting verification), `Packer` (`Checked` orders awaiting packing), and `Loader / Shipper` (`Packed` orders awaiting loading and dispatch).
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — domain invariant

> **Given** a member holds active role `Inventory Auditor`
> **When** the member opens Operational Overview
> **Then** the system enforces blind-count secrecy by hiding expected stock balances, `SKU` lists, pending `Discrepancy Adjustment` counts, `Short-Pick` freeze counts or reasons, and outbound shortage alerts, displaying only generic personal `Blind Recount Task` queue counts and active recount status.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — happy path

> **Given** a member has Operational Overview open in a browser tab
> **When** the tab remains visible with recent user activity versus becomes hidden or sits idle past 90 seconds
> **Then** the system refreshes operational summary data every 9 seconds while visible and active, pauses automatic refreshes once hidden or idle past 90 seconds, and resumes cleanly upon returning to the tab or interacting again.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — happy path

> **Given** an authorized `Warehouse Manager / Supervisor` or `System Administrator` opens the Analytical Dashboard
> **When** the actor views space utilization with default or selected period (`7`, `30`, or `90` days; default `30`) and `Dead Stock` threshold (`30`, `60`, or `90` days; default `30`)
> **Then** the system displays `Fill Rate` as the percentage of active `Storage` `Bin`s holding summed positive on-hand stock across any `Quality Status` (`good`, `defect`, or `quarantine`) broken down by `Storage` `Zone` (excluding non-`Storage` `Zone`s and zero-balance records; showing empty `Storage` `Zone`s with zero active `Bin`s explicitly as no-capacity dash rather than `0%` or omitting them) alongside the count of active `Storage` `Bin`s currently under `Soft Freeze`.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — happy path

> **Given** an authorized `Warehouse Manager / Supervisor` or `System Administrator` views `ABC Classification` with dispatched outbound history across one or more `Base UoM` families
> **When** the actor selects a period (`7`, `30`, or `90` days) and a `Base UoM` filter (defaulting to the `Base UoM` with the highest active `SKU` count, breaking ties alphabetically by `Base UoM` code)
> **Then** the system calculates net dispatched outbound volume (total quantities dispatched to `shipped`, excluding cancelled-before-dispatch orders and supplier returns) strictly within that single `Base UoM` using calendar days in the warehouse's configured time zone, includes only active `SKU`s with strictly positive dispatched volume in the ranked table (displaying the count of zero-volume active `SKU`s separately and excluding deactivated `SKU`s), assigns `A` up to the first `SKU` crossing 80% cumulative volume, `B` up to the first `SKU` crossing 95%, and `C` for the remainder (breaking ties deterministically by `SKU` code), and never adds incompatible units such as grams and pieces together.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

### AC-14 — error

> **Given** the selected period (`7`, `30`, or `90` days) or `Base UoM` has zero dispatched outbound movements, or the warehouse's recorded history is shorter than the selected period (`7`, `30`, or `90` days) or `Dead Stock` threshold (`30`, `60`, or `90` days)
> **When** the actor views `ABC Classification`, flow trends, or `Dead Stock`
> **Then** the system explains clearly that no shipped volume exists for the selected filter (never displaying invalid percentages or broken charts) and states how many days of history are currently recorded—measured in calendar days in the warehouse's configured time zone from the earliest recorded `Stock Ledger` entry (or the warehouse creation date when zero entries exist)—when the selected window exceeds the recorded history span.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

### AC-15 — happy path

> **Given** a warehouse holds both newly received stock and older slow-moving stock, plus some lots under `Batch Hold` or past expiry
> **When** an authorized `Warehouse Manager / Supervisor` or `System Administrator` views `Dead Stock` at a `30`, `60`, or `90`-day threshold
> **Then** the system evaluates `good` `Storage` stock per `(SKU, Batch, Storage Bin)` balance (using the lot's earliest recorded receipt-to-warehouse timestamp, unaffected by internal moves or putaway), selects only lots whose age meets or exceeds the chosen threshold and whose exact `(SKU, Batch)` (or unbatched `SKU`) recorded zero dispatched outbound movement during that threshold window (never flagging freshly received stock), and presents `Batch Hold` and expired lots in a separate visually badged section excluded from the headline actionable `Dead Stock` count.
>
> — `spec.md §5, AC-15, verbatim` · full text: [spec.md](../spec.md)

### AC-16 — happy path

> **Given** a warehouse has external supplier receipts, customer dispatches, `Quarantine` supplier returns, internal moves, putaways, picks, putbacks, and same-`Bin` quality conversions across the selected period
> **When** an authorized `Warehouse Manager / Supervisor` or `System Administrator` loads the Analytical Dashboard, changes filters, or presses manual refresh
> **Then** the system displays inbound-versus-outbound movement trends strictly within the selected single `Base UoM` family (matching `ABC Classification` so incompatible units are never summed together) in daily calendar buckets in the warehouse's configured time zone—including zero-activity days and the current partial day as a continuous axis—counting only external supplier receipts as inbound (excluding opening-balance seeds) and customer dispatches as outbound, reporting `Return to Supplier` outflows from `Quarantine` as a separate counter or series (never netted from inbound or merged into customer dispatches), excluding internal transfers and same-`Bin` quality conversions, and updating only on visit, filter change, or manual refresh with no automatic 9-second background polling.
>
> — `spec.md §5, AC-16, verbatim` · full text: [spec.md](../spec.md)

### AC-17 — happy path

> **Given** a warehouse has `Checker` packing discrepancies, `Short-Pick` `Freeze Hold`s, completed `Blind Recount Task`s, cancelled or rejected recount attempts, pending reviews, opening-balance seeds, `Quarantine` write-offs, and `lost and found` adjustments
> **When** an authorized `Warehouse Manager / Supervisor` or `System Administrator` inspects quality exceptions, cycle-count accuracy, and shrinkage on the Analytical Dashboard
> **Then** the system reports `Checker` discrepancies (counted per recorded discrepancy line during the selected period) separately from distinct `Short-Pick` `Freeze Hold` events created during the selected period (both active and already resolved, noting that repeat `Short-Pick` events on an already-frozen `Bin` are not double-counted); computes cycle-count accuracy as the percentage of completed `Blind Recount Task`s in the period with zero variance and zero `Unmatched Finding`s (treating any `Unmatched Finding` as inaccurate, excluding cancelled and superseded rejected attempts, and showing pending reviews separately); separates `lost and found` entries strictly by `Reason Code` so opening-balance seeds are excluded from shrinkage, includes `Quarantine` `Write-off / Scrap` in total write-off shrinkage as its own broken-out line, and displays surpluses separately rather than netting them against write-offs; and renders the corresponding self-approval audit badge beside each self-approved record and summary count for both `Sandbox Warehouse` self-approvals and sole-supervisor `Custom Warehouse` self-approvals.
>
> — `spec.md §5, AC-17, verbatim` · full text: [spec.md](../spec.md)

### AC-18 — error

> **Given** an actor supplies an unsupported period value or `Dead Stock` threshold, or presses manual refresh again before the short refresh cooldown ends
> **When** the Analytical Dashboard processes the request
> **Then** the system rejects the invalid filter explicitly (never silently substituting a default value) with a clear message stating that period and `Dead Stock` threshold must be `7 / 30 / 90` days and `30 / 60 / 90` days respectively, and enforces the manual-refresh cooldown on the server using durable shared state (alongside temporarily disabling the refresh button in the interface) so repeated refreshes across tabs or serverless instances wait briefly before running again.
>
> — `spec.md §5, AC-18, verbatim` · full text: [spec.md](../spec.md)

### AC-19 — authorization

> **Given** an actor holds active role `Inventory Auditor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, or `Loader / Shipper`—or is an `Account Holder` with no active membership in the target warehouse
> **When** the actor navigates directly to the Analytical Dashboard or requests its underlying metrics
> **Then** the system denies access to non-management members with a clear role-restriction explanation and hides the warehouse's existence from non-members without leaking any count, `SKU`, or metadata.
>
> — `spec.md §5, AC-19, verbatim` · full text: [spec.md](../spec.md)

### AC-20 — cross-context

> **Given** a `Warehouse Manager / Supervisor` or `System Administrator` views balance-bearing Operational Overview or Analytical Dashboard data and subsequently switches active role to `Inventory Auditor` via `Role Switcher`
> **When** the role transition completes and the actor later views Operational Overview or submits a `Blind Recount Task` within the existing 24-hour audit lookback window
> **Then** the system immediately clears cached dashboard data from the previous role so manager metrics never flash inside the `Inventory Auditor` view, logs non-redacted balance views exclusively for `Warehouse Manager / Supervisor` and `System Administrator` (deduplicated to at most one recorded view per actor and warehouse every 10 minutes during automatic Overview refreshes, and never logged for `Inventory Auditor` or other floor roles), and preserves the earlier non-redacted balance-view timestamp so the submitted blind count carries the *"expected stock may have been viewed"* notice for supervisor review.
>
> — `spec.md §5, AC-20, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Write `src/modules/sandbox/sandbox.integration.test.ts` testing full `create -> exercise workflows -> reset -> reconcile`, concurrent double-launch (`23505`), concurrent advisory-lock conflict (`409`), solo invite/direct-add block (`403`), legacy member preservation, cooldown exemptions, logical size `<= 500 KB`, and preserved `audit_balance_view_logs`.
- [ ] Write `src/modules/analytics/infrastructure/analytics-benchmark.fixture.ts` and `src/modules/analytics/analytics.integration.test.ts` verifying `100` `Bin` / `200` `SKU` / `10,000` ledger row `EXPLAIN (ANALYZE)` index usage and p95 targets (`≤ 250 ms` Overview, `≤ 600 ms` 90d Dashboard) plus 10-min deduped balance-view log & 24h blind-count lookback flag.
- [ ] Write `tests/e2e/sandbox-dashboards.spec.ts` covering `desktop-chromium` + `mobile-chromium` (`375px`): `SCR-01`–`SCR-07` flows, `Manager -> Inventory Auditor` cache clear (no metric flash), 0 background requests hidden/idle `> 90 s` on Overview, 0 auto polling on Analytics, touch targets `>= 44 px`, `CLS <= 0.1`, and `uk`/`en` switching.

## Edge cases

| Case | Behaviour |
|---|---|
| `EXPLAIN (ANALYZE)` reveals sequential scan on 10k rows | Investigate query predicate / index alignment before closing task. |
| Mobile `375px` chart renders overflow > viewport width | Fails Playwright assertion; fix SVG container before shipping. |
| Blind count submitted 1 hour after Manager Overview view | Carries *"expected stock may have been viewed"* prior-view notice even after `Sandbox Reset`? Reset clears operational recount tasks while preserving `audit_balance_view_logs` timestamp so any subsequent blind count inside 24h still carries the notice. |

## Definition of Done

- [ ] All integration, benchmark, and Playwright desktop + mobile E2E suites pass against PostgreSQL 18.
- [ ] p95 latency targets met (`≤ 1,500 ms` warm Reset, `≤ 250 ms` Overview, `≤ 600 ms` 90d Dashboard) and baseline footprint `≤ 500 KB` verified.
- [ ] `CLS <= 0.1`, touch targets `≥ 44 px`, `0` idle/hidden Overview polling, and `0` automatic Analytics polling asserted.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
