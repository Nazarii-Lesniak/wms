---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
---

# Spec — sandbox-dashboards

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Reference module / docs / channels used:** [docs/idea-brief.md](../../idea-brief.md), [docs/roadmap.md](../../roadmap.md), [docs/architecture-map.md](../../architecture-map.md), `migrations/0004`–`0050` (delete constraints, check constraints, uniqueness rules, and audit balance-view log), `src/modules/warehouses`, `src/modules/audit`, `src/shared/polling`.

## 1. Context

Solo technical evaluators and small manual-rack warehouse teams need two capabilities that turn the completed operational core into an immediately verifiable, manageable product: first, a 1-click resettable solo `Sandbox Warehouse` seeded with realistic, relative-dated data spanning every workflow stage so an evaluator can walk through receiving, quarantine, putaway, picking, checking, packing, shipping, and blind cycle counting within five minutes without physical scanners or multiple accounts; second, bilingual (`uk` default, `en`), mobile-and-desktop dashboards that separate live shift execution (**Operational Overview**) from period-based management analytics (**Analytical Dashboard**). Without a pre-seeded resettable demo, new evaluators face an empty warehouse and must manually build topology, catalog, stock, and documents before seeing a single workflow; without role-adapted dashboards, supervisors lack visibility into bottlenecks, `Fill Rate`, `ABC Classification`, `Dead Stock`, and audit accuracy—while exposing raw stock totals across roles risks breaking `Inventory Auditor` blind-count secrecy.

With multi-tenant workspace and 9-role isolation shipped in Step 2, 5-level `Zone` and `Bin` topology shipped in Step 3, `SKU`, `SKU Packaging`, `Batch` / `Batch Hold`, and `Partner` master data shipped in Step 4, the sole-owner three-counter `Stock Quant` / zero-sum `Stock Ledger` engine shipped in Step 5, inbound `ASN` receiving and shared task queues shipped in Step 6, outbound fulfillment shipped in Step 7, and blind cycle counts and supervisor adjustments shipped in Step 8, Step 9 (`sandbox-dashboards`) resolves Open Decision D3 and completes the core operational product loop before public landing-page and brand polish (Step 10).

Grounded in the owner-accepted direction from `docs/idea-brief.md`, targeted research on relative-dated SaaS sandbox demos and unit-based WMS analytics, and a clean-context 10-vector failure-mode critique against existing domain constraints, this feature commits to: (1) one on-demand, strictly solo `Sandbox Warehouse` per `Account Holder` (excluded from the Free-tier `Custom Warehouse` cap, blocking additional invitations, optionally removable via `Danger Zone`) featuring an owner-only, cooldown-protected 1-click `Sandbox Reset` that atomically wipes and deterministically re-seeds ~35 active `Bin`s across all 5 `Zone`s, ~24 `SKU`s (with `SKU Packaging`, `Batch` expiry dates, and 1 `Batch Hold`), 6 `Partner`s, ~15–20 `Putaway Rule`s, live documents across every operational stage, and ~180–250 relative-dated `Stock Ledger` entries spanning ~95 days while preserving the warehouse identity and reconciling to zero discrepancy; (2) a role-adapted **Operational Overview** visible to all 9 roles with 9-second visibility- and idle-gated live refresh, strictly redacting expected balances and variance hints for `Inventory Auditor` and aligning quick actions to each role's actual permitted commands; and (3) a separate **Analytical Dashboard** restricted to `Warehouse Manager / Supervisor` and `System Administrator` (manual refresh and filter-change loading only—zero 9-second background polling, keeping zero-cost serverless compute budgets safe) displaying `Fill Rate` by `Zone`, unit-family-isolated `ABC Classification`, age-gated `Dead Stock`, boundary-only flow trends in the warehouse's time zone, honest separated `Checker` discrepancy vs. distinct `Short-Pick` `Freeze Hold` counts, and accurate cycle-count and shrinkage breakdowns.

Traceability: preserves owner-accepted constraints from `docs/idea-brief.md` (`§2`, `§3`, `§5`, `§6`, `§7`), closes Open Decision D3 from `docs/roadmap.md`, and honors existing cross-module constraints identified during migration inspection (restrictive internal cross-entity deletion ordering, zero-sum ledger reconciliation, single active in-progress task per worker, origin-tagged `Freeze Hold` coexistence, blind-count secrecy and prior-view logging, and 9-second / 90-second idle-gated polling).

- Decision override: Retain feature size `M` and route `standard` despite combined `sandbox` and `analytics` scope — rationale: Step 9 introduces no Step 7 outbound write-path change or new `Short-Pick` event table and keeps analytical projections read-only over existing entities; re-verify task count before `sdd:tasks` and split into `sandbox` and `dashboards` phases if needed.

## 2. Goals

- Let any `Account Holder` launch and repeatedly reset an isolated, zero-discrepancy `Sandbox Warehouse` in one click—completing a realistic 5-minute solo end-to-end walkthrough across all 9 operational roles with fresh relative dates on every dashboard filter (`7 / 30 / 90` days and `30 / 60 / 90`-day `Dead Stock`).
- Give `Warehouse Manager / Supervisor` and `System Administrator` a truthful, mobile-and-desktop operational pulse and physical-unit analytics view (`Fill Rate`, unit-safe `ABC Classification`, age-gated `Dead Stock`, boundary flow trends, exception counts, and cycle-count accuracy) without inventing financial values or misrepresenting missing `Short-Pick` unit history.
- Protect blind-count secrecy, tenant isolation, and zero-cost serverless hosting budgets through strict `Inventory Auditor` redaction, non-redacted balance-view logging, role-switch cache clearing, solo `Sandbox Warehouse` reset boundaries, and visibility-/idle-gated refresh restricted solely to Operational Overview.

## 3. Non-goals

- Financial valuation metrics (revenue-based ABC, COGS, monetary dead-stock value, or financial write-off totals) — excluded because the catalog tracks physical integer `Base UoM` quantities only, with no prices or currency fields.
- Automated recurring sandbox resets, background garbage-collection workers, or pre-provisioning a `Sandbox Warehouse` on every signup — excluded to preserve zero-cost idle compute and storage budgets and avoid creating unused demo datasets for accounts that do not request one.
- Changing Step 7 outbound `Short-Pick` write behavior to store per-unit repeat `Short-Pick` event rows — excluded to avoid regressions and migration churn in the shipped outbound workflow; the Analytical Dashboard reports distinct `Short-Pick` `Freeze Hold` events separately from `Checker` discrepancies with an explicit label caveat.
- Heavy three-dimensional visualizations, custom dashboard widget builders, scheduled email reports, or CSV/Excel BI export suites — excluded to keep the interface lightweight across mobile and desktop within zero-cost portfolio scope.
- Granting `WMS Operator / Dispatcher` or floor roles access to the Analytical Dashboard — excluded to preserve the established role-access contract where management analytics remain restricted to `Warehouse Manager / Supervisor` and `System Administrator`.

## 4. User stories

### US-01: Provision a balanced personal Sandbox Warehouse
**As an** Account Holder
**I want** to launch my own personal `Sandbox Warehouse` on demand from onboarding or the warehouse switcher without consuming my Free-tier `Custom Warehouse` quota
**So that** I can evaluate the entire warehouse workflow and dashboards within five minutes on realistic, relative-dated data that balances to zero discrepancy.

### US-02: Reset and manage a solo Sandbox Warehouse safely
**As a** Warehouse Owner
**I want** to trigger a 1-click `Sandbox Reset` with a simple confirmation (without typing the warehouse name, while warning if active floor work or cart stock exists), keep my `Sandbox Warehouse` strictly solo (no additional members or `Pending Invitations`), and still be able to delete it permanently through `Danger Zone` if desired
**So that** I can repeat the demonstration cleanly from a valid workspace address without risking data loss on any `Custom Warehouse` or interrupting another person's shift.

### US-03: Monitor role-adapted Operational Overview
**As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** the warehouse home screen to display role-appropriate live queues, document progress, active work status, and quick actions that refresh automatically only while I actively view the tab—while strictly hiding expected stock balances and variance hints from `Inventory Auditor`
**So that** I can spot bottlenecks and resume work immediately on mobile or desktop without draining idle compute resources or compromising blind cycle counts.

### US-04: Analyze Fill Rate, ABC Classification, and Dead Stock
**As a** Warehouse Manager / Supervisor or System Administrator
**I want** to inspect `Fill Rate` per `Storage` `Zone` (including active `Soft Freeze` counts), unit-family-isolated `ABC Classification` over `7`, `30`, or `90` days, and age-gated `Dead Stock` at a `30`, `60`, or `90`-day threshold (distinguishing `Batch Hold` and expired lots)
**So that** I can optimize slotting, spot slow-moving inventory honestly without distorting units or flagging fresh arrivals, and understand space utilization across the warehouse.

### US-05: Track flow trends, exceptions, and cycle-count accuracy
**As a** Warehouse Manager / Supervisor or System Administrator
**I want** to review inbound-versus-outbound flow trends in the warehouse's configured time zone, separated `Checker` discrepancy and distinct `Short-Pick` `Freeze Hold` counts, accurate cycle-count match rates, and `Reason Code`-separated write-offs and surpluses using manual refresh (without constant background polling)
**So that** I can verify operational health, shrinkage, and audit performance accurately without double-counting internal moves, opening-balance seeds, or superseded recounts.

### US-06: Enforce dashboard authorization, blind-count privacy, and role-switch safety
**As an** Account Holder, Inventory Auditor, or Warehouse Manager / Supervisor
**I want** non-members hidden from warehouse metrics, non-management roles blocked from the Analytical Dashboard, non-redacted balance views logged accurately when management loads stock-bearing dashboards, and prior role dashboard state cleared immediately upon switching roles
**So that** tenant isolation, role boundaries, and blind-count integrity hold end-to-end across direct navigation and `Role Switcher` transitions.

## 5. Acceptance criteria

### AC-01 (US-01) — happy path
**Given** an authenticated `Account Holder` owns zero `Sandbox Warehouse` records (whether or not they already own one Free-tier `Custom Warehouse`)
**When** the `Account Holder` chooses to launch a `Sandbox Warehouse` from onboarding or the warehouse switcher
**Then** the system creates a solo `Sandbox Warehouse` excluded from the Free-tier `Custom Warehouse` limit, opens it on the warehouse home screen with `Warehouse Manager / Supervisor` as the initial active role and the unrestricted `Role Switcher` enabled across all 9 roles, and populates a deterministic baseline (using no external uploaded image assets so zero file-storage quota is consumed) containing roughly 35 active `Bin`s across all 5 `Zone`s (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`), roughly 24 `SKU`s spanning at least 2 `Base UoM` families (with `SKU Packaging`, `Batch` expiry dates, and 1 active `Batch Hold` on a `Storage` lot), 6 `Partner`s, roughly 15 to 20 static and dynamic `Putaway Rule`s, live documents spanning every operational stage (3 `ASN`s in `Expected`, `In Receiving`, and `Discrepancy`; 1 physical `quarantine`-status lot inside the `Quarantine` `Zone`; 4 `Outbound Order`s in `New`, highest-priority VIP `Allocated`, `Checked`, and `Packed`; 1 active `Cycle Count Campaign` with a `Blind Recount Task` holding an audit `Freeze Hold` on its `Bin`; 1 separate `Short-Pick`-frozen `Bin`—2 frozen `Bin`s in total; historical `Checker` packing discrepancy entries; completed accurate, variance, rejected-superseded, and pending-review recount/adjustment records; `opening_balance` entries distinct from write-off shrinkage, `Quarantine` `Write-off / Scrap`, and `Return to Supplier` entries; and slow-moving plus expired `good` `Storage` lots aged beyond 90 days), and roughly 180 to 250 relative-dated `Stock Ledger` entries spanning roughly 95 days so every flow and `ABC Classification` window (`7 / 30 / 90` days) and every `Dead Stock` threshold (`30 / 60 / 90` days) displays non-empty results immediately.

### AC-02 (US-01) — domain invariant
**Given** an `Account Holder` already owns a `Sandbox Warehouse` or double-triggers the launch action simultaneously
**When** the launch action is processed
**Then** the system enforces the invariant of at most one `Sandbox Warehouse` per `Account Holder`, opens the existing `Sandbox Warehouse` rather than creating a duplicate, and leaves the `Account Holder`'s Free-tier `Custom Warehouse` quota unchanged.

### AC-03 (US-01) — cross-context
**Given** a `Sandbox Warehouse` has just been created or reset
**When** inventory reconciliation, task queues, `Freeze Hold` status, and `Putaway Task` commitments are inspected across modules
**Then** every `Stock Quant` balance matches posted `Stock Ledger` history with zero discrepancy across physical `Bin`s and `Virtual Location`s, at most one in-progress task is assigned to the `Warehouse Owner`, every frozen `Bin` carries a matching active `Freeze Hold`, and every open `Putaway Task` carries its corresponding expected-stock commitment.

### AC-04 (US-02) — happy path
**Given** a `Warehouse Owner` is inside their `Sandbox Warehouse` after modifying stock, documents, or floor tasks
**When** the `Warehouse Owner` confirms `Sandbox Reset` through the simple confirmation dialog (which warns only when the `Warehouse Owner` holds an active in-progress task or non-empty virtual cart and does not require typing the warehouse name)
**Then** the system atomically wipes all operational records belonging exclusively to that `Sandbox Warehouse` while preserving the warehouse identity, name, configured time zone, owner membership, and prior non-redacted balance-view logs (so blind-count prior-view safeguards remain intact), re-seeds the fresh relative-dated ~95-day baseline (consuming zero external image-storage quota), redirects to the warehouse home screen under the `Warehouse Manager / Supervisor` active role, clears any stale active work banner, and confirms that the reset succeeded.

### AC-05 (US-02) — authorization
**Given** an actor is either not the `Warehouse Owner` of the target `Sandbox Warehouse` (including another `Account Holder` or a non-owner `System Administrator`) or targets any `Custom Warehouse`
**When** the actor attempts to trigger `Sandbox Reset`
**Then** the system blocks the action (hiding existence from non-members and denying non-owners) and explains that `Sandbox Reset` is strictly restricted to the `Warehouse Owner` of a `Sandbox Warehouse` and can never run on a `Custom Warehouse`.

### AC-06 (US-02) — domain invariant
**Given** a `Sandbox Warehouse` is open in the workspace
**When** the `Warehouse Owner` views membership settings or attempts to create a `Pending Invitation` or directly add another `Account Holder`
**Then** the system displays a solo sandbox indicator instead of the shared `Seat` quota counter and blocks creating any new invitations or direct additions because a `Sandbox Warehouse` accepts no additional members (if a pre-existing `Sandbox Warehouse` created before this feature already holds extra members, no silent eviction happens until resolved per open questions, while `Sandbox Reset` remains strictly limited to the `Warehouse Owner`), and the `Warehouse Owner` may still permanently delete the `Sandbox Warehouse` via verbatim `Danger Zone` confirmation.

### AC-07 (US-02) — error
**Given** a `Sandbox Reset` is already in progress for that `Sandbox Warehouse` or the owner triggered a reset within the cooldown window (initial `Sandbox Warehouse` creation and `Danger Zone` deletion do not consume the reset cooldown budget)
**When** the `Warehouse Owner` triggers `Sandbox Reset` again (or another tab submits a concurrent mutation during an active reset)
**Then** the system immediately rejects the duplicate reset with a wait message until the active reset or cooldown finishes, and immediately rejects any concurrent floor mutation on the resetting warehouse with a conflict notice rather than queuing it onto newly re-seeded records, leaving zero partial or inconsistent data.

### AC-08 (US-03) — happy path
**Given** a member holds active role `Warehouse Manager / Supervisor` or `System Administrator` in a warehouse
**When** the member opens Operational Overview
**Then** the system shows live active task counts grouped by task type and status, `ASN` and `Outbound Order` document progress counts, stocked active `SKU` and `Bin` summary counts, frozen `Bin` count (including `Short-Pick` freeze counts and reasons), outbound shortage alerts, pending `Discrepancy Adjustment` count, a `Sandbox Warehouse` age notice once the most recent seed exceeds the fixed system age threshold (default 14 days, showing the `Sandbox Reset` shortcut strictly to the `Warehouse Owner` while viewing as `Warehouse Manager / Supervisor` or `System Administrator`—never cluttering floor or `Inventory Auditor` views), and quick actions strictly limited to commands the active role is permitted to run (so `System Administrator` does not see supervisor-only approval, freeze, or campaign launch actions, and `Warehouse Manager / Supervisor` does not see admin-only staff or settings actions).

### AC-09 (US-03) — happy path
**Given** a member holds active floor or operator role `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, or `Loader / Shipper`
**When** the member opens Operational Overview on mobile or desktop
**Then** the system omits restricted management stock metrics server-side (not merely hiding them in the interface) and returns only each role's actionable queue counts, their current active assigned task or virtual cart status matching the `Active Task/Cart Banner`, and direct shortcuts to resume work: `WMS Operator / Dispatcher` (`Draft`/`Expected`/`Discrepancy` `ASN`s, `New`/`Allocated` `Outbound Order`s, unassigned tasks), `Receiver` (`Expected`/`In Receiving` `ASN`s, dock tasks), `Picker / Storekeeper` (open `Putaway Task`s, `Putback Task`s, pick tasks, `Needs Target Bin` count), `Checker` (`Picked` orders awaiting verification), `Packer` (`Checked` orders awaiting packing), and `Loader / Shipper` (`Packed` orders awaiting loading and dispatch).

### AC-10 (US-03) — domain invariant
**Given** a member holds active role `Inventory Auditor`
**When** the member opens Operational Overview
**Then** the system enforces blind-count secrecy by hiding expected stock balances, `SKU` lists, pending `Discrepancy Adjustment` counts, `Short-Pick` freeze counts or reasons, and outbound shortage alerts, displaying only generic personal `Blind Recount Task` queue counts and active recount status.

### AC-11 (US-03) — happy path
**Given** a member has Operational Overview open in a browser tab
**When** the tab remains visible with recent user activity versus becomes hidden or sits idle past 90 seconds
**Then** the system refreshes operational summary data every 9 seconds while visible and active, pauses automatic refreshes once hidden or idle past 90 seconds, and resumes cleanly upon returning to the tab or interacting again.

### AC-12 (US-04) — happy path
**Given** an authorized `Warehouse Manager / Supervisor` or `System Administrator` opens the Analytical Dashboard
**When** the actor views space utilization with default or selected period (`7`, `30`, or `90` days; default `30`) and `Dead Stock` threshold (`30`, `60`, or `90` days; default `30`)
**Then** the system displays `Fill Rate` as the percentage of active `Storage` `Bin`s holding summed positive on-hand stock across any `Quality Status` (`good`, `defect`, or `quarantine`) broken down by `Storage` `Zone` (excluding non-`Storage` `Zone`s and zero-balance records; showing empty `Storage` `Zone`s with zero active `Bin`s explicitly as no-capacity dash rather than `0%` or omitting them) alongside the count of active `Storage` `Bin`s currently under `Soft Freeze`.

### AC-13 (US-04) — happy path
**Given** an authorized `Warehouse Manager / Supervisor` or `System Administrator` views `ABC Classification` with dispatched outbound history across one or more `Base UoM` families
**When** the actor selects a period (`7`, `30`, or `90` days) and a `Base UoM` filter (defaulting to the `Base UoM` with the highest active `SKU` count, breaking ties alphabetically by `Base UoM` code)
**Then** the system calculates net dispatched outbound volume (total quantities dispatched to `shipped`, excluding cancelled-before-dispatch orders and supplier returns) strictly within that single `Base UoM` using calendar days in the warehouse's configured time zone, includes only active `SKU`s with strictly positive dispatched volume in the ranked table (displaying the count of zero-volume active `SKU`s separately and excluding deactivated `SKU`s), assigns `A` up to the first `SKU` crossing 80% cumulative volume, `B` up to the first `SKU` crossing 95%, and `C` for the remainder (breaking ties deterministically by `SKU` code), and never adds incompatible units such as grams and pieces together.

### AC-14 (US-04) — error
**Given** the selected period (`7`, `30`, or `90` days) or `Base UoM` has zero dispatched outbound movements, or the warehouse's recorded history is shorter than the selected period (`7`, `30`, or `90` days) or `Dead Stock` threshold (`30`, `60`, or `90` days)
**When** the actor views `ABC Classification`, flow trends, or `Dead Stock`
**Then** the system explains clearly that no shipped volume exists for the selected filter (never displaying invalid percentages or broken charts) and states how many days of history are currently recorded—measured in calendar days in the warehouse's configured time zone from the earliest recorded `Stock Ledger` entry (or the warehouse creation date when zero entries exist)—when the selected window exceeds the recorded history span.

### AC-15 (US-04) — happy path
**Given** a warehouse holds both newly received stock and older slow-moving stock, plus some lots under `Batch Hold` or past expiry
**When** an authorized `Warehouse Manager / Supervisor` or `System Administrator` views `Dead Stock` at a `30`, `60`, or `90`-day threshold
**Then** the system evaluates `good` `Storage` stock per `(SKU, Batch, Storage Bin)` balance (using the lot's earliest recorded receipt-to-warehouse timestamp, unaffected by internal moves or putaway), selects only lots whose age meets or exceeds the chosen threshold and whose exact `(SKU, Batch)` (or unbatched `SKU`) recorded zero dispatched outbound movement during that threshold window (never flagging freshly received stock), and presents `Batch Hold` and expired lots in a separate visually badged section excluded from the headline actionable `Dead Stock` count.

### AC-16 (US-05) — happy path
**Given** a warehouse has external supplier receipts, customer dispatches, `Quarantine` supplier returns, internal moves, putaways, picks, putbacks, and same-`Bin` quality conversions across the selected period
**When** an authorized `Warehouse Manager / Supervisor` or `System Administrator` loads the Analytical Dashboard, changes filters, or presses manual refresh
**Then** the system displays inbound-versus-outbound movement trends strictly within the selected single `Base UoM` family (matching `ABC Classification` so incompatible units are never summed together) in daily calendar buckets in the warehouse's configured time zone—including zero-activity days and the current partial day as a continuous axis—counting only external supplier receipts as inbound (excluding opening-balance seeds) and customer dispatches as outbound, reporting `Return to Supplier` outflows from `Quarantine` as a separate counter or series (never netted from inbound or merged into customer dispatches), excluding internal transfers and same-`Bin` quality conversions, and updating only on visit, filter change, or manual refresh with no automatic 9-second background polling.

### AC-17 (US-05) — happy path
**Given** a warehouse has `Checker` packing discrepancies, `Short-Pick` `Freeze Hold`s, completed `Blind Recount Task`s, cancelled or rejected recount attempts, pending reviews, opening-balance seeds, `Quarantine` write-offs, and `lost and found` adjustments
**When** an authorized `Warehouse Manager / Supervisor` or `System Administrator` inspects quality exceptions, cycle-count accuracy, and shrinkage on the Analytical Dashboard
**Then** the system reports `Checker` discrepancies (counted per recorded discrepancy line during the selected period) separately from distinct `Short-Pick` `Freeze Hold` events created during the selected period (both active and already resolved, noting that repeat `Short-Pick` events on an already-frozen `Bin` are not double-counted); computes cycle-count accuracy as the percentage of completed `Blind Recount Task`s in the period with zero variance and zero `Unmatched Finding`s (treating any `Unmatched Finding` as inaccurate, excluding cancelled and superseded rejected attempts, and showing pending reviews separately); separates `lost and found` entries strictly by `Reason Code` so opening-balance seeds are excluded from shrinkage, includes `Quarantine` `Write-off / Scrap` in total write-off shrinkage as its own broken-out line, and displays surpluses separately rather than netting them against write-offs; and renders the corresponding self-approval audit badge beside each self-approved record and summary count for both `Sandbox Warehouse` self-approvals and sole-supervisor `Custom Warehouse` self-approvals.

### AC-18 (US-05) — error
**Given** an actor supplies an unsupported period value or `Dead Stock` threshold, or presses manual refresh again before the short refresh cooldown ends
**When** the Analytical Dashboard processes the request
**Then** the system rejects the invalid filter explicitly (never silently substituting a default value) with a clear message stating that period and `Dead Stock` threshold must be `7 / 30 / 90` days and `30 / 60 / 90` days respectively, and enforces the manual-refresh cooldown on the server using durable shared state (alongside temporarily disabling the refresh button in the interface) so repeated refreshes across tabs or serverless instances wait briefly before running again.

### AC-19 (US-06) — authorization
**Given** an actor holds active role `Inventory Auditor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, or `Loader / Shipper`—or is an `Account Holder` with no active membership in the target warehouse
**When** the actor navigates directly to the Analytical Dashboard or requests its underlying metrics
**Then** the system denies access to non-management members with a clear role-restriction explanation and hides the warehouse's existence from non-members without leaking any count, `SKU`, or metadata.

### AC-20 (US-06) — cross-context
**Given** a `Warehouse Manager / Supervisor` or `System Administrator` views balance-bearing Operational Overview or Analytical Dashboard data and subsequently switches active role to `Inventory Auditor` via `Role Switcher`
**When** the role transition completes and the actor later views Operational Overview or submits a `Blind Recount Task` within the existing 24-hour audit lookback window
**Then** the system immediately clears cached dashboard data from the previous role so manager metrics never flash inside the `Inventory Auditor` view, logs non-redacted balance views exclusively for `Warehouse Manager / Supervisor` and `System Administrator` (deduplicated to at most one recorded view per actor and warehouse every 10 minutes during automatic Overview refreshes, and never logged for `Inventory Auditor` or other floor roles), and preserves the earlier non-redacted balance-view timestamp so the submitted blind count carries the *"expected stock may have been viewed"* notice for supervisor review.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Latency p95 `Sandbox Warehouse` creation / `Sandbox Reset` | ≤ 1,500 ms (warm DB) / ≤ 3,500 ms (cold start) | Server duration logs + integration benchmark against populated dataset |
| Latency p95 Operational Overview summary read | ≤ 250 ms | Server duration logs (`module: "analytics"`) + benchmark against 100 `Bin`s / 200 `SKU`s / 10,000 `Stock Ledger` entries (10 concurrent clients) |
| Latency p95 Analytical Dashboard 90-day read | ≤ 600 ms | Server duration logs + query-plan benchmark against 100 `Bin`s / 200 `SKU`s / 10,000 90-day `Stock Ledger` entries (10 concurrent clients) |
| Storage footprint per `Sandbox Warehouse` | ≤ 500 KB logical baseline rows (~35 `Bin`s, ~24 `SKU`s, ~180–250 ledger entries) | Integration test row-count & table-size assertion |
| Idle compute protection | 0 background requests after 90 s idle or hidden tab on Overview; 0 automatic polling requests on Analytical Dashboard | Client polling unit tests + Playwright network idle check |
| Throughput | ≥ 20 req/s per instance for Overview summary reads | Lightweight load check against 100 `Bin`s / 200 `SKU`s / 10,000 `Stock Ledger` entries (10 concurrent clients) |
| Availability | 99.0% (best-effort free-tier ceiling) | Monthly platform uptime / health checks |
| Reset & ledger consistency | 0 discrepancy across `Stock Quant` vs. `Stock Ledger` immediately after every create/reset; 0 partial-wipe commits | Transactional integration test asserting zero-sum balance and concurrent reset isolation |
| Mobile & desktop parity / layout stability | 100% flow parity on `375px` mobile and `>= 1024px` desktop; touch targets ≥ 44 px; `CLS <= 0.1` | Playwright `desktop-chromium` + `mobile-chromium` E2E suite |
| Localization coverage | 100% of new UI labels, chart legends, caveats, and error/cooldown messages in both `uk` (default) and `en` | Localization key-parity check + owner copy approval |

## 6.1 Security / privacy

- **Data classification:** internal — warehouse topology, `SKU` catalog, stock balances, order flows, and aggregated operational metrics contain internal tenant operational data with no payment credentials or regulated health/financial data.
- **Personal data touched:** none new (reuses existing authenticated `Account Holder` identity for `Sandbox Warehouse` ownership and non-redacted balance-view logging timestamps only).
- **AuthZ/AuthN impact:** Adds strict ownership and `Sandbox Warehouse` checks on `Sandbox Warehouse` creation, `Sandbox Reset`, and solo membership guards (blocking invitations/direct-add on `Sandbox Warehouse`); restricts Analytical Dashboard reads strictly to active `Warehouse Manager / Supervisor` or `System Administrator` memberships in the requested warehouse; enforces `Inventory Auditor` field redaction server-side on Operational Overview and logs non-redacted balance views exclusively for `Warehouse Manager / Supervisor` and `System Administrator` viewing balance-bearing dashboards (deduplicated to at most 1 entry per actor and warehouse per 10 minutes during automatic Overview polling, honoring the existing 24-hour audit lookback window).
- **Abuse cases:**
  - *Cross-tenant / non-Sandbox reset attempt:* Actor submits another tenant's warehouse identity or a `Custom Warehouse` identity to `Sandbox Reset` → system hides existence for non-members and strictly refuses non-owners and non-`Sandbox Warehouse` targets with zero rows modified.
  - *Blind-count secrecy leak via Overview or cached role switch:* `Inventory Auditor` navigates directly to Analytical Dashboard or switches from `Warehouse Manager / Supervisor` to `Inventory Auditor` → system denies Analytical Dashboard server-side, strips expected balances/variance hints from Overview server-side, clears client cache on role switch, and preserves prior balance-view flags.
  - *Compute & storage exhaustion via spam create/reset or rapid manual refresh:* Actor hammers `Sandbox Reset` or double-submits creation or clicks Refresh continuously → system enforces at most 1 `Sandbox Warehouse` per `Account Holder`, applies durable server-side cooldowns safe across serverless instances for both reset (default: 1 reset per 60 s and 10 per 24 h per owner) and Analytical Dashboard manual refresh (default: 5 s, paired with disabled button state in the UI), and never polls Analytical Dashboard in the background.
  - *Accidental multi-member interference inside a Sandbox:* Someone attempts to invite teammates into a `Sandbox Warehouse` → system blocks invitations and direct adds so one evaluator cannot wipe another user's active session.
  - *Malformed filter / range parameters:* Actor tampers with period or `Dead Stock` threshold parameters → system strictly rejects unsupported values outside `7 / 30 / 90` and `30 / 60 / 90` (no silent fallback or unbounded historical scans).
- **Security review:** Required (M-size feature introducing destructive `Sandbox Reset` boundaries, solo-sandbox invite restrictions, and a new Analytical Dashboard authorization and blind-count redaction surface).

## 7. Metrics / KPIs

- **Solo evaluator 5-minute completion rate (Sandbox creation → end-to-end step reached)** — baseline: 0 (no `Sandbox Warehouse` seeder exists yet), target: ≥ 80% of evaluator walkthrough sessions reach at least one completed floor transition and open Analytical Dashboard within 5 minutes (measured via anonymized product walkthrough testing during Step 10 review).
- **Zero-discrepancy seeded Sandbox resets** — baseline: 0 automated resets, target: 100% of `Sandbox Reset` executions finish with `0` ledger reconciliation drift and zero FK/constraint failures (measured continuously by CI integration tests and runtime reset telemetry).
- **Analytical & Overview query latency compliance** — baseline: no dashboard projections exist yet, target: p95 ≤ 250 ms (Overview) and ≤ 600 ms (Analytical Dashboard 90-day window) over 30 days post-ship (measured via structured server duration logs).
- **Free-tier compute headroom** — baseline: current idle-gated queue polling baseline, target: zero monthly free-tier compute exhaustion events and 0 background Analytical Dashboard requests per active session (measured via database platform compute dashboard and Playwright network assertions).

## 8. Open questions

- [ ] What exact seeded `SKU` catalog names, `Partner` names, and bilingual `uk`/`en` microcopy for the Sandbox banner, Dashboard titles, KPI labels, and empty/caveat messages should be locked before UI implementation? Default now: neutral realistic retail/household manual-rack catalog items drafted in `messages/uk.json` and `messages/en.json` for owner batch sign-off. — owner: Nazarii Lesniak, due: before `sdd:implement` UI tasks
- [ ] What exact `Sandbox Reset` cooldown ceiling (default proposal: 1 reset per 60 seconds, max 10 per 24 hours per `Account Holder`) and Analytics manual-refresh cooldown (default proposal: 5 seconds) feel best for live demos without risking free-tier compute spam? Default now: 60 s / 10 per 24 h reset cooldown and 5 s manual-refresh cooldown. — owner: Nazarii Lesniak, due: before `sdd:api`
- [ ] Should the seeded `Sandbox Warehouse` display a gentle age-nudge banner once seeded more than N days ago (default proposal: 14 days) so returning evaluators know to click Reset for fresh expiry/arrival dates? Default now: 14 days. — owner: Nazarii Lesniak, due: before `sdd:screens`
- [ ] For any pre-existing `Sandbox Warehouse` created before Step 9 ships that might already hold extra invited members, should non-owner members simply be blocked from invoking `Sandbox Reset` (while new invites are blocked) or explicitly warned during Reset? Default now: block new invites/direct-add and restrict Reset strictly to `Warehouse Owner` (no silent member eviction). — owner: Nazarii Lesniak, due: before `sdd:design`
- [ ] Which paired SQL migrations (if any) are needed within Step 9 size `M` for durable `Sandbox Reset` coordination, 24-hour reset cooldown tracking, last-reset timestamp, unique single-`Sandbox Warehouse` enforcement, and 90-day Analytical Dashboard indexes? Default now: allow minimal additive paired migrations decided during `design` / `data-model` without modifying Step 7 outbound write paths or adding event tables. — owner: Tech Lead, due: before `sdd:design`
