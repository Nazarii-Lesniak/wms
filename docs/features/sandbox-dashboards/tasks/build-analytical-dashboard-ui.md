---
id: T19
title: "Build SCR-07 Analytical Dashboard UI with URL filters and manual refresh"
layer: "ui"
deps: ["T13", "T14", "T15"]
blocks: ["T20"]
acs: ["AC-12", "AC-13", "AC-14", "AC-15", "AC-16", "AC-17", "AC-18", "AC-19", "AC-20"]
files_hint: ["src/modules/analytics/presentation/dashboard", "src/modules/analytics/index.ts", "src/app/[locale]/w/[warehouseId]/analytics/page.tsx"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T19 — Build `SCR-07` Analytical Dashboard UI with URL filters and manual refresh

## Place in the sequence

- **Blocked by:** T13 — Add Route Handlers, T14 — Wire hooks, lifted provider, nav access, and i18n, T15 — Build shared KPI and SVG chart primitives · **Blocks:** T20 — Verify integration, benchmark, and E2E · **Wave:** 7 (parallel with T16; serialized with T18 on `src/modules/analytics/index.ts`).
- **Lane:** Shares `src/modules/analytics/index.ts` with T18 (serialized).

## Why (user story)

> **As a** Warehouse Manager / Supervisor or System Administrator
> **I want** to inspect `Fill Rate` per `Storage` `Zone` (including active `Soft Freeze` counts), unit-family-isolated `ABC Classification` over `7`, `30`, or `90` days, and age-gated `Dead Stock` at a `30`, `60`, or `90`-day threshold (distinguishing `Batch Hold` and expired lots)
> **So that** I can optimize slotting, spot slow-moving inventory honestly without distorting units or flagging fresh arrivals, and understand space utilization across the warehouse.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task builds `/[locale]/w/[warehouseId]/analytics` (`SCR-07`) with zero automatic background polling, URL-synced filters (`7 / 30 / 90`, `30 / 60 / 90`, single `Base UoM`), manual Refresh cooldown button (`5 s`), all 6 analytics sections using T15's SVG/CSS chart primitives, and explicit `403` / `400` / `429` states.

## Inlined context

> `SCR-07` — Analytical Dashboard (`/[locale]/w/[warehouseId]/analytics`, management-only, `polling.enabled: false`, `refresh=true` 1/5 s cooldown): states `default` (6 sections: Space Utilization, single-`Base UoM` `ABC Classification`, `Dead Stock` split actionable vs `Batch Hold`/expired, continuous daily flow trends + separate `Return to Supplier` + partial today, `Checker` vs distinct `Short-Pick` holds with non-double-count caveat, cycle-count accuracy, `Reason Code` shrinkage/un-netted surplus/`opening_balance` excluded, self-approval audit badges), `short-history`, `empty` (`hasShippedVolume: false`), `loading`, `validation` (`400 analytics.unsupported_filter`, zero silent fallback), `error` (`401`, `403`, `404`, `429`), `success`. Uses `MetricCard`, `ZoneFillBarChart`, `AbcParetoChart`, `DailyFlowChart`.
>
> — `screens.md §SCR-07, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `refetchInterval: false` and `refetchOnWindowFocus: false` (`0` automatic polling requests per `ADR-0002` & `AC-16`); never silently replace unsupported filter values (`AC-18`); non-management roles see explicit `403` role-restriction view with zero leaked metrics (`AC-19`).
>
> — `adr/0002-use-hybrid-rsc-tanstack-query-and-zero-dep-svg-charts.md & screens.md §SCR-07, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes `GET /api/w/{warehouseId}/analytics/dashboard?periodDays=7|30|90&deadStockDays=30|60|90&baseUom=...&refresh=true|false` (`getAnalyticalDashboard`).

— `contracts/openapi.yaml, operationId getAnalyticalDashboard, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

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

- [ ] Build `src/modules/analytics/presentation/dashboard/analytical-dashboard-client.tsx` (`FilterBar`, `SelectField`, manual Refresh button with 5 s countdown, all 6 sections using `MetricCard`, `ZoneFillBarChart`, `AbcParetoChart`, `DailyFlowChart`, `DataTable`, `ErrorAlert` caveat, `EmptyState`, self-approval audit badge links to `/audit/adjustments/{id}`).
- [ ] Export `AnalyticalDashboardClient` from `src/modules/analytics/index.ts`.
- [ ] Create `src/app/[locale]/w/[warehouseId]/analytics/page.tsx` checking management role server-side (rendering explicit role-restriction notice with zero leaked metrics for the 7 non-management roles) and passing initial URL query params strictly without silent fallback.
- [ ] Add component/unit tests verifying `refetchInterval: false`, explicit `400` invalid-filter banner, `429` countdown disable, and `short-history` / `empty` states.

## Edge cases

| Case | Behaviour |
|---|---|
| User navigates directly to `?periodDays=14` | Server/client shows explicit `400 analytics.unsupported_filter` alert naming `7 / 30 / 90` and `30 / 60 / 90` + Reset CTA (no silent default). |
| Non-management role switches or navigates directly to `/analytics` | Renders role-restriction notice with zero metrics or `SKU`s leaked. |
| Mobile viewport `375px` | `FilterBar` collapses into `>= 44 px` drawer; charts scale cleanly; `DataTable` collapses into stacked cards. |

## Definition of Done

- [ ] `SCR-07` implements all 7 states from `screens.md` with zero automatic background polling (`refetchInterval: false`, `refetchOnWindowFocus: false`).
- [ ] Manual Refresh disables for `5 s` on success and honors server `429 Retry-After`.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
