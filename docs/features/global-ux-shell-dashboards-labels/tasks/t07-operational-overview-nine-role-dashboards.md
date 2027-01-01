---
id: T7
title: "Rebuild Operational Overview dashboards for all 9 roles and remove 9s copy"
layer: "ui"
deps: ["T1", "T4"]
blocks: ["T9"]
acs: ["AC-07", "AC-08", "AC-09", "AC-10"]
files_hint: ["src/modules/analytics/presentation/operational-overview-client.tsx", "src/modules/analytics/presentation/operational-overview-client.test.tsx", "messages/uk/analytics.json", "messages/en/analytics.json", "messages/uk/common.json", "messages/en/common.json"]
owner: "Nazarii Lesniak"
estimate: "L"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Rebuild Operational Overview dashboards for all 9 roles and remove 9s copy

## Place in the sequence

- **Blocked by:** T1 (`LocalTimestamp`, shared primitives), T4 (Overview projections & instant-scan endpoint) · **Blocks:** T9 · **Wave:** 2.
- **Lane:** Own lane (`operational-overview-client.tsx`, `messages/{uk,en}/{analytics,common}.json`).

## Why (user story)

> **As a** System Administrator or Warehouse Manager / Supervisor on the Operational Overview
> **I want** a clean warehouse context header with live relative refresh status (free of technical nine-second polling notes), clickable Inbound and Outbound stage funnels, threshold-highlighted exception indicators, a shift activity summary, and six clickable KPI cards (including occupied bin ratio and percentage)
> **So that** I can spot bottlenecks at a glance and drill directly into the relevant filtered worklists.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task rebuilds `OperationalOverviewClient` for all 9 roles (`SCR-06`, `SCR-07`) and removes all `9s` technical polling text across both locales.

## Inlined context

> **Screens (`SCR-06`, `SCR-07`):** Header shows warehouse context without duplicate role badge, `Online (updated just now)` + `↻` with zero `9s` text; Management renders clickable Inbound/Outbound funnels, exception indicators highlighted only when `> 0`, shift activity summary, and 6 clickable KPI cards (`1 / 13 · 8%` for Occupied Bins); Operator/Picker keep 1 Primary CTA + 4-col Picker metrics; Checker/Packer/Loader render `BarcodeScanInput` (direct navigation to `SCR-08` on `200`, inline localized error on `400`/`404`) + next-5 orders queue + completed-today counter; Inventory Auditor renders clickable recount counters, primary `Open recount queue` button, active task context, and zero orphan heading while strictly blind-redacted.
>
> — `screens.md §SCR-06 & §SCR-07, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Preserve `useIdleVisibilityGate` (`90 s` idle pause + hidden-tab pause); remove every mention of `9s` / `9с` from `messages/{uk,en}/`.
>
> — `spec.md §6 & §5 AC-07, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md), [screens.md](../screens.md), and [openapi.yaml](../contracts/openapi.yaml).

## Data delta

No DB changes.

## API contract

Consumes `GET /api/w/{warehouseId}/analytics/overview` and `POST /api/w/{warehouseId}/analytics/overview/scan` from `T4`.

— `contracts/openapi.yaml, operationIds getOperationalOverview & resolveOverviewScanTarget, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-07 — happy path

> **Given** an Account Holder with active role System Administrator or Warehouse Manager / Supervisor opens the Operational Overview
> **When** the overview data loads or refreshes
> **Then** the header displays the warehouse context without a duplicate role badge beneath the role selector and shows a compact live status (`Online` with relative update time) plus a manual refresh icon with zero mentions of a nine-second polling interval anywhere in either locale; Inbound and Outbound document progress render as clickable stage funnels instead of slash-separated counts; exception indicators highlight in amber or red only when above zero; the active tasks panel summarizes shift activity (active floor workers, active carts, active tasks); and all six KPI cards (with Occupied Bins showing filled over total and percentage) act as clickable links to the corresponding filtered lists.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — happy path

> **Given** an Account Holder switches to a floor operational role on the Operational Overview
> **When** the overview renders for that role
> **Then** WMS Operator / Dispatcher and Picker / Storekeeper each see a single primary action button with secondary neighbors (and four symmetrical metric cards in one desktop row for Picker / Storekeeper); Checker, Packer, and Loader / Shipper each see an instant scan input that navigates directly to the matched order's verification, packing, or shipping screen plus a queue table of the next five eligible orders (or an empty state with completed-today count); and Inventory Auditor sees clickable recount counters, a primary button to open the recount queue, and active task context without an orphan heading.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — error

> **Given** an Account Holder with active role Checker, Packer, or Loader / Shipper is on the Operational Overview
> **When** they scan or submit an unrecognized barcode or an order identifier that is not eligible for their current operational stage
> **Then** the system keeps the actor on the Operational Overview and displays a clear localized plain-language error message beneath the instant scan input.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — authorization

> **Given** an Account Holder switches their active role to Inventory Auditor
> **When** the Operational Overview loads or refreshes
> **Then** the system enforces blind-count secrecy by redacting expected stock quantities, expected SKU lists, pending Discrepancy Adjustment counts, and Short-Pick variance hints across every card, counter, and assigned-bin display.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Remove all `9s` / `9с` polling-interval strings across `messages/uk/*.json` and `messages/en/*.json`; add `Online (updated just now)` + relative-time + new Overview labels in both locales.
- [ ] Upgrade Management view (`SCR-06`) in `src/modules/analytics/presentation/operational-overview-client.tsx` (context header, no duplicate role badge, clickable Inbound/Outbound funnels, `> 0` amber/red exception badges, shift activity summary, 6 clickable KPI cards with `occupied / total · %`).
- [ ] Upgrade Floor views (`SCR-07`) for Operator/Picker (1 Primary CTA, `lg:grid-cols-4` Picker metrics), Checker/Packer/Loader (`BarcodeScanInput` wired to `POST .../overview/scan` + next-5 orders table / Empty State + completed-today), and Inventory Auditor (clickable counters, primary CTA, no orphan heading, zero stock/SKU leaks).
- [ ] Update `src/modules/analytics/presentation/operational-overview-client.test.tsx` for all 9 roles and scan error states.

## Edge cases

| Case | Behaviour |
|---|---|
| `activeStorageBinCount === 0` in new warehouse | Occupied Bins KPI shows `0 / 0 · 0%` without `NaN` |
| Checker/Packer/Loader queue has 0 eligible orders | Shows friendly Empty State alongside completed-today counter and active instant scan input |

## Definition of Done

- [ ] `operational-overview-client.test.tsx` passes for Management, Operator, Picker, Checker/Packer/Loader (valid + error scan), and Inventory Auditor (redacted)
- [ ] Zero `9s` / `9с` occurrences remain in `messages/{uk,en}/`
- [ ] `pnpm typecheck` and `pnpm lint` clean
