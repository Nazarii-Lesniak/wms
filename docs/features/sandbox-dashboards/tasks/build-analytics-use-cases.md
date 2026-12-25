---
id: T12
title: "Implement analytics read repository, refresh cooldown, and Overview/Dashboard use-cases"
layer: "app"
deps: ["T2", "T3", "T5", "T8"]
blocks: ["T13", "T14"]
acs: ["AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13", "AC-14", "AC-15", "AC-16", "AC-17", "AC-18", "AC-19", "AC-20"]
files_hint: ["src/modules/analytics/infrastructure", "src/modules/analytics/application", "src/modules/analytics/service.ts", "src/modules/analytics/index.ts"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T12 — Implement `analytics` read repository, refresh cooldown, and Overview/Dashboard use-cases

## Place in the sequence

- **Blocked by:** T2 — Promote migration 02, T3 — Promote migration 03, T5 — Build analytics rules domain, T8 — Add inventory analytics facade · **Blocks:** T13 — Add Route Handlers, T14 — Wire hooks, lifted provider, nav access, and i18n · **Wave:** 5.
- **Lane:** Own lane (`src/modules/analytics/{infrastructure,application,service.ts,index.ts}`; T18/T19 later add presentation exports to `index.ts`).

## Why (user story)

> **As an** Account Holder, Inventory Auditor, or Warehouse Manager / Supervisor
> **I want** non-members hidden from warehouse metrics, non-management roles blocked from the Analytical Dashboard, non-redacted balance views logged accurately when management loads stock-bearing dashboards, and prior role dashboard state cleared immediately upon switching roles
> **So that** tenant isolation, role boundaries, and blind-count integrity hold end-to-end across direct navigation and `Role Switcher` transitions.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task implements the indexed read repositories (non-inventory tables + `@/modules/inventory` facade), durable `analytics_manual_refresh` cooldown adapter, `setAnalyticsBalanceViewLogger` hook, and both `GetOperationalOverviewUseCase` and `GetAnalyticalDashboardUseCase` with strict server-side redaction.

## Inlined context

> Construct distinct response shapes by role (`management` / `floor` / `auditor`) in `analytics`, and register `audit`'s balance-view logger via `src/instrumentation.ts` ... invoked exclusively for `warehouse_manager` and `system_administrator`.
>
> — `adr/0005-enforce-server-side-auditor-redaction-and-deduped-balance-view-hook.md §Considered options, option 1, abridged` · full text: [ADR-0005](../adr/0005-enforce-server-side-auditor-redaction-and-deduped-balance-view-hook.md)

> Check/record `analytics_manual_refresh` strictly on manual Refresh button clicks (`refresh=true`, never on initial load or filter changes).
>
> — `sad.md §6, Flagged items, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Zero `use cache` on tenant/auth reads; zero imports from `@/shared/db/schema/inventory`; emit structured JSON duration logs (`module: "analytics"`); `inventory_auditor` DTO contains zero balances, SKU lists, pending adjustments, `Short-Pick` freeze counts/reasons, shortage alerts, or `sandboxAgeNotice`.
>
> — `sad.md §2 & §8 & ADR-0004 & ADR-0005, abridged` · full text: [ADR-0005](../adr/0005-enforce-server-side-auditor-redaction-and-deduped-balance-view-hook.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Reads `warehouses`, `zones`, `bins`, `skus`, `batches`, `asns`, `outbound_orders`, `outbound_discrepancies`, `warehouse_tasks`, `bin_freeze_holds`, `discrepancy_adjustments`, `unmatched_findings`, and `@/modules/inventory` facade (`T8`), using migration `0053` indexes. Reads/writes `auth_rate_limits` scope `'analytics_manual_refresh'` (`T2`) strictly when `refresh=true`.

— `data-model.md §Entities & §Indexes, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Implements service backing for:
- `getOperationalOverview(warehouseId, userId)` → discriminated union `viewKind: "management" | "floor" | "auditor"`, `polling: { enabled: true, intervalMs: 9000, idleTimeoutMs: 90000 }` · errors: `404` non-member.
- `getAnalyticalDashboard(warehouseId, userId, query)` → `AnalyticalDashboardResponse` (`polling: { enabled: false }`) · errors: `400 analytics.unsupported_filter`, `403 analytics.management_role_required`, `404` non-member, `429 analytics.refresh_cooldown_active` (`retryAfterSeconds`).
- Exports `setAnalyticsBalanceViewLogger(logger)` for `src/instrumentation.ts` (`T14`).

— `contracts/openapi.yaml, operationIds getOperationalOverview & getAnalyticalDashboard, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

- [ ] Create `src/modules/analytics/infrastructure/analytics-read-repository.ts` and `refresh-cooldown-repository.ts` (`auth_rate_limits` scope `'analytics_manual_refresh'`, key `warehouseId:userId`, `1 / 5 s`).
- [ ] Create `src/modules/analytics/application/ports.ts`, `overview-use-case.ts`, `dashboard-use-case.ts`, and `analytics-use-cases.test.ts`.
- [ ] Wire `src/modules/analytics/service.ts` with `setAnalyticsBalanceViewLogger` hook and structured JSON duration logging (`module: "analytics"`).
- [ ] Export public functions/types from `src/modules/analytics/index.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| `warehouse_manager` vs `system_administrator` `quickActions` | Manager omits staff/settings; Admin omits supervisor approval, freeze, and campaign launch actions. |
| `inventory_auditor` requests Overview | Zero balance-view logger call; response JSON keys omit all management fields. |
| `refresh=false` (initial load or filter change) | Never consumes `analytics_manual_refresh` cooldown bucket. |
| `refresh=true` within 5 s of prior manual refresh | Returns `RATE_LIMITED` (`analytics.refresh_cooldown_active`) with `retryAfterSeconds`. |

## Definition of Done

- [ ] Unit tests assert exact DTO key sets for `management`, `floor` (all 6 roles), and `auditor`, verifying zero leaked fields and zero balance-view logging for non-management roles.
- [ ] Unit tests cover `analytics.unsupported_filter`, `analytics.management_role_required`, `404` non-member, `analytics.refresh_cooldown_active`, and `short-history`.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
