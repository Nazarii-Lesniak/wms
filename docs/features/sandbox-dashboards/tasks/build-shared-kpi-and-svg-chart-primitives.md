---
id: T15
title: "Build MetricCard, SVG/CSS chart primitives, ConfirmDialog mobile sheet, and update design-system.md"
layer: "ui"
deps: []
blocks: ["T16", "T18", "T19"]
acs: ["AC-04", "AC-08", "AC-09", "AC-10", "AC-12", "AC-13", "AC-14", "AC-16"]
files_hint: ["src/shared/ui/metric-card.tsx", "src/shared/ui/zone-fill-bar-chart.tsx", "src/shared/ui/abc-pareto-chart.tsx", "src/shared/ui/daily-flow-chart.tsx", "src/shared/ui/confirm-dialog.tsx", "src/shared/ui/index.ts", "docs/design-system.md"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T15 — Build `MetricCard`, SVG/CSS chart primitives, `ConfirmDialog` mobile sheet, and update `design-system.md`

## Place in the sequence

- **Blocked by:** — · **Blocks:** T16 — Build `SCR-01`/`SCR-02`/`SCR-03` UI, T18 — Build `SCR-04` Overview UI, T19 — Build `SCR-07` Analytical Dashboard UI · **Wave:** 1 (runs in parallel with T1, T4, T5, T6, T7).
- **Lane:** Own lane (`src/shared/ui/**` and `docs/design-system.md`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor or System Administrator
> **I want** to inspect `Fill Rate` per `Storage` `Zone` (including active `Soft Freeze` counts), unit-family-isolated `ABC Classification` over `7`, `30`, or `90` days, and age-gated `Dead Stock` at a `30`, `60`, or `90`-day threshold (distinguishing `Batch Hold` and expired lots)
> **So that** I can optimize slotting, spot slow-moving inventory honestly without distorting units or flagging fresh arrivals, and understand space utilization across the warehouse.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task implements the 4 justified `NEW:` shared primitives from `screens.md` (`MetricCard`, `ZoneFillBarChart`, `AbcParetoChart`, `DailyFlowChart`) using zero third-party charting libraries and existing Tailwind v4 `@theme` tokens, adds optional `< 768px` bottom-sheet styling to `ConfirmDialog` for `SCR-03`, and registers all 4 components in `docs/design-system.md`.

## Inlined context

> `MetricCard` · `ZoneFillBarChart` · `AbcParetoChart` · `DailyFlowChart` — Zero-dependency accessible CSS/SVG charts using Tailwind v4 tokens (`src/app/globals.css`), fixed-aspect responsive SVG `viewBox` (`CLS <= 0.1`), `tabular-nums`, and `sr-only` fallback tables.
>
> — `screens.md §New components & §SCR-07, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Zero new npm charting dependencies (`ADR-0002`); reuse existing `src/app/globals.css` Tailwind v4 semantic tokens; support Light + Dark modes; touch targets `>= 44 px`; `CLS <= 0.1`; register created `src/shared/ui/<file>:<line>` rows in `docs/design-system.md`.
>
> — `adr/0002-use-hybrid-rsc-tanstack-query-and-zero-dep-svg-charts.md & docs/design-system.md, abridged` · full text: [ADR-0002](../adr/0002-use-hybrid-rsc-tanstack-query-and-zero-dep-svg-charts.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [docs/design-system.md](../../../design-system.md) · [ADR-0002](../adr/0002-use-hybrid-rsc-tanstack-query-and-zero-dep-svg-charts.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-04 — happy path

> **Given** a `Warehouse Owner` is inside their `Sandbox Warehouse` after modifying stock, documents, or floor tasks
> **When** the `Warehouse Owner` confirms `Sandbox Reset` through the simple confirmation dialog (which warns only when the `Warehouse Owner` holds an active in-progress task or non-empty virtual cart and does not require typing the warehouse name)
> **Then** the system atomically wipes all operational records belonging exclusively to that `Sandbox Warehouse` while preserving the warehouse identity, name, configured time zone, owner membership, and prior non-redacted balance-view logs (so blind-count prior-view safeguards remain intact), re-seeds the fresh relative-dated ~95-day baseline (consuming zero external image-storage quota), redirects to the warehouse home screen under the `Warehouse Manager / Supervisor` active role, clears any stale active work banner, and confirms that the reset succeeded.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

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

### AC-16 — happy path

> **Given** a warehouse has external supplier receipts, customer dispatches, `Quarantine` supplier returns, internal moves, putaways, picks, putbacks, and same-`Bin` quality conversions across the selected period
> **When** an authorized `Warehouse Manager / Supervisor` or `System Administrator` loads the Analytical Dashboard, changes filters, or presses manual refresh
> **Then** the system displays inbound-versus-outbound movement trends strictly within the selected single `Base UoM` family (matching `ABC Classification` so incompatible units are never summed together) in daily calendar buckets in the warehouse's configured time zone—including zero-activity days and the current partial day as a continuous axis—counting only external supplier receipts as inbound (excluding opening-balance seeds) and customer dispatches as outbound, reporting `Return to Supplier` outflows from `Quarantine` as a separate counter or series (never netted from inbound or merged into customer dispatches), excluding internal transfers and same-`Bin` quality conversions, and updating only on visit, filter change, or manual refresh with no automatic 9-second background polling.
>
> — `spec.md §5, AC-16, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `src/shared/ui/metric-card.tsx` (`tabular-nums`, semantic tone dot, optional CTA link, `min-h-11` when interactive).
- [ ] Build `src/shared/ui/zone-fill-bar-chart.tsx` (`fillRatePercent: null` renders explicit `—`, `Soft Freeze` `StatusBadge`, accessible labels).
- [ ] Build `src/shared/ui/abc-pareto-chart.tsx` (responsive SVG `viewBox`, bars + cumulative % polyline + `80%`/`95%` dashed lines, `sr-only` table, zero-volume guard).
- [ ] Build `src/shared/ui/daily-flow-chart.tsx` (responsive SVG `viewBox`, continuous zero days, dashed partial current day, separate `Return to Supplier` series, `sr-only` table).
- [ ] Add optional `mobileSheet?: boolean` prop to `src/shared/ui/confirm-dialog.tsx` (`< 768px` bottom-sheet layout, preserving existing modal default).
- [ ] Export all 4 new components from `src/shared/ui/index.ts`, add component unit tests, and register all 4 rows in `docs/design-system.md`.

## Edge cases

| Case | Behaviour |
|---|---|
| `ZoneFillBarChart` receives `fillRatePercent: null` | Renders `—` (em dash) with no-capacity label instead of `0%`. |
| `AbcParetoChart` / `DailyFlowChart` receives empty series | Renders container gracefully without `NaN` SVG coordinates or broken paths. |
| Mobile viewport `375px` | Fixed-aspect `viewBox` scales smoothly with zero horizontal viewport overflow. |

## Definition of Done

- [ ] `MetricCard`, `ZoneFillBarChart`, `AbcParetoChart`, and `DailyFlowChart` implemented, exported from `src/shared/ui/index.ts`, tested, and registered in `docs/design-system.md`.
- [ ] `ConfirmDialog` supports optional mobile `< 768px` bottom-sheet mode without altering existing dialogs.
- [ ] Zero new npm dependencies added.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
