---
id: T5
title: "Implement analytics domain rules, strict filter validation, and role-discriminated DTOs"
layer: "domain"
deps: []
blocks: ["T12"]
acs: ["AC-08", "AC-09", "AC-10", "AC-12", "AC-13", "AC-14", "AC-15", "AC-16", "AC-17", "AC-18", "AC-19"]
files_hint: ["src/modules/analytics/domain"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Implement `analytics` domain rules, strict filter validation, and role-discriminated DTOs

## Place in the sequence

- **Blocked by:** — · **Blocks:** T12 — Implement analytics use-cases · **Wave:** 1 (pure domain layer; runs in parallel with T1, T4, T6, T7, T15).
- **Lane:** Own lane (`src/modules/analytics/domain` — zero DB or framework deps).

## Why (user story)

> **As a** Warehouse Manager / Supervisor or System Administrator
> **I want** to inspect `Fill Rate` per `Storage` `Zone` (including active `Soft Freeze` counts), unit-family-isolated `ABC Classification` over `7`, `30`, or `90` days, and age-gated `Dead Stock` at a `30`, `60`, or `90`-day threshold (distinguishing `Batch Hold` and expired lots)
> **So that** I can optimize slotting, spot slow-moving inventory honestly without distorting units or flagging fresh arrivals, and understand space utilization across the warehouse.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task implements every pure computation in `analytics` (strict filter validation, warehouse-timezone calendar bucketing, `Fill Rate`, unit-safe Pareto ABC, `Dead Stock` split, continuous daily external flows, exact-match cycle-count accuracy, un-netted shrinkage/surplus, and role-discriminated Overview DTO types).

## Inlined context

> Construct distinct response shapes by role (`management` / `floor` / `auditor`) in `analytics` ... restricted fields are never serialized to floor or `Inventory Auditor` clients.
>
> — `adr/0005-enforce-server-side-auditor-redaction-and-deduped-balance-view-hook.md §Considered options & Consequences, abridged` · full text: [ADR-0005](../adr/0005-enforce-server-side-auditor-redaction-and-deduped-balance-view-hook.md)

> **Hard rule:** Financial valuation metrics are excluded; never mix incompatible `Base UoM` families; never silently fall back on invalid `periodDays` or `deadStockDays` (`7 / 30 / 90` and `30 / 60 / 90`).
>
> — `spec.md §3 & AC-13 & AC-18, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml) · [ADR-0005](../adr/0005-enforce-server-side-auditor-redaction-and-deduped-balance-view-hook.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — defines strict validators, computation helpers, and exact TypeScript DTO types matching `openapi.yaml`:
- `OperationalOverviewResponse` discriminated union (`viewKind: "management" | "floor" | "auditor"`).
- `AnalyticalDashboardResponse` (`filters`, `history`, `refreshCooldown`, `spaceUtilization`, `abcClassification`, `deadStock`, `flowTrends`, `exceptions`, `cycleCountAccuracy`, `shrinkageAndSurplus`, `selfApprovals`).
- Error reasons: `analytics.unsupported_filter`, `analytics.management_role_required`, `analytics.refresh_cooldown_active`.
- Constants: `ANALYTICS_MANUAL_REFRESH_COOLDOWN_SECONDS = 5`, `OVERVIEW_POLL_INTERVAL_MS = 9_000`, `OVERVIEW_IDLE_TIMEOUT_MS = 90_000`.

— `contracts/openapi.yaml, components/schemas/{OperationalOverviewResponse,AnalyticalDashboardResponse}, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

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

## Checklist

- [ ] Create `src/modules/analytics/domain/filters.ts` (strict `parseDashboardFilters` rejecting values outside `7|30|90`, `30|60|90`, or valid `BaseUom`; default `Base UoM` picker with alpha tie-break).
- [ ] Create `src/modules/analytics/domain/calculations.ts` (`computeZoneFillRates`, `computeAbcClassification`, `splitDeadStockLots`, `buildContinuousDailyFlowSeries`, `computeCycleCountAccuracy`, `summarizeShrinkageAndSurplus`, timezone day helpers).
- [ ] Create `src/modules/analytics/domain/types.ts`, `errors.ts`, `constants.ts`, `index.ts`, and `calculations.test.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| `Storage` `Zone` has `0` active `Bin`s | `fillRatePercent: null` (rendered as `—`, never `0%`). |
| Tie in `ABC Classification` dispatched quantities | Deterministic ascending `skuCode` tie-break; first SKU crossing 80% gets `A`, first crossing 95% gets `B`. |
| Zero dispatched outbound volume | `hasShippedVolume: false`, empty `items`, no `NaN`/`Infinity`. |
| Invalid `periodDays=14` or `deadStockDays=45` | `err(VALIDATION_ERROR, reason: "analytics.unsupported_filter")`, zero silent substitution. |
| `completedTaskCount === 0` for cycle-count accuracy | `accuracyPercent: null` (no divide-by-zero). |

## Definition of Done

- [ ] Unit tests cover every calculation edge case (`null` fill rate, Pareto 80/95 boundary + tie-break, `Dead Stock` age gate + held/expired split, DST-safe continuous daily series, partial today flag, `Unmatched Finding` accuracy penalty, un-netted shrinkage vs surplus, `opening_balance` excluded, strict invalid-filter errors).
- [ ] Role-discriminated Overview DTO types forbid forbidden fields on `floor` and `auditor` variants at compile time.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
