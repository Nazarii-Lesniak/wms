---
id: T4
title: "Extend Operational Overview projections and add role-gated instant-scan lookup"
layer: "app"
deps: []
blocks: ["T7", "T9"]
acs: ["AC-07", "AC-08", "AC-09", "AC-10"]
files_hint: ["src/modules/analytics/domain/types.ts", "src/modules/analytics/infrastructure/analytics-read-repository.ts", "src/modules/analytics/application/analytics-use-cases.ts", "src/modules/analytics/service.ts", "src/app/api/w/[warehouseId]/analytics/overview/route.ts", "src/app/api/w/[warehouseId]/analytics/overview/scan/route.ts"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Extend Operational Overview projections and add role-gated instant-scan lookup

## Place in the sequence

- **Blocked by:** None · **Blocks:** T7, T9 · **Wave:** 1 (backend analytics read projections + scan lookup route).
- **Lane:** Own lane (`src/modules/analytics/{domain,application,infrastructure,service.ts}` and `/api/w/[warehouseId]/analytics/overview/*`).

## Why (user story)

> **As a** WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** my Operational Overview tailored to my floor role—single primary CTA for operator and picker, symmetric four-column picker metrics, instant scan entry plus next-five orders queue for checker/packer/loader, and clickable recount counters with strict blind-count secrecy for Inventory Auditor
> **So that** I can start my next floor action immediately from the home screen without exposing restricted audit data.
>
> — `spec.md §4, US-07, verbatim` · full text: [spec.md](../spec.md)

This task adds server-side `shiftActivity`, Checker/Packer/Loader `nextOrders` (limit 5) + `completedTodayCount`, blind-redacted `assignedBins` for `Inventory Auditor`, and the `resolveOverviewScanTarget` lookup endpoint.

## Inlined context

> Extend server-side `getOperationalOverview` with role-gated projections and add a role-gated server lookup `resolveOverviewScanTarget` for instant scan — computes top-5 eligible orders, completed-today count, and management shift activity strictly per active role (never emitted for `inventory_auditor`), and validates scanned cart/order/parcel barcodes server-side against the caller's warehouse and stage eligibility.
>
> — `adr/0002-serve-role-gated-overview-queues-and-scan-lookup-server-side.md §Decision outcome, abridged` · full text: [ADR-0002](../adr/0002-serve-role-gated-overview-queues-and-scan-lookup-server-side.md)

> **Hard rule:** Overview load p95 `≤ 300 ms`; instant-scan lookup p95 `≤ 250 ms`; `Inventory Auditor` responses must never include expected stock balances, SKU lists, pending Discrepancy Adjustment counts, or Short-Pick variance hints; cross-tenant scan probes return `404 NOT_FOUND`.
>
> — `spec.md §6 & §6.1, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read [ADR-0002](../adr/0002-serve-role-gated-overview-queues-and-scan-lookup-server-side.md), [sad.md](../sad.md), and [openapi.yaml](../contracts/openapi.yaml).

## Data delta

No DB changes (reads existing `warehouse_tasks`, `stock_quants`, `outbound_orders`, `outbound_order_lines`, `outbound_shipping_parcels`, `partners`, and `bins`).

## API contract

- `GET /api/w/{warehouseId}/analytics/overview` → `200` `OperationalOverviewResponse` (`shiftActivity`, `roleQueue.nextOrders` max 5, `roleQueue.completedTodayCount`, `recountQueue.assignedBins` max 5) · errors: `401`, `403`, `404`.
- `POST /api/w/{warehouseId}/analytics/overview/scan` `{ code }` → `200` `{ matched: true, orderId, orderNumber, targetStage, redirectPath }` · errors: `400 analytics.scan_code_empty`, `401`, `403 analytics.scan_role_not_allowed`, `404 analytics.scan_target_not_found`.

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

- [ ] Extend `ManagementOverviewResponse`, `FloorRoleQueue` (`checker`/`packer`/`loader`), and `AuditorOverviewResponse` in `src/modules/analytics/domain/types.ts`.
- [ ] Add `shiftActivity`, top-5 `nextOrders`, `completedTodayCount`, redacted `assignedBins`, and `findOverviewScanTarget` queries in `src/modules/analytics/infrastructure/analytics-read-repository.ts`.
- [ ] Implement `resolveOverviewScanTargetUseCase` in `src/modules/analytics/application/analytics-use-cases.ts` and export via `service.ts` / `index.ts`.
- [ ] Add `src/app/api/w/[warehouseId]/analytics/overview/scan/route.ts` with `no-store` headers and canonical error mapping.
- [ ] Add unit & integration tests covering role-gated queues, `Inventory Auditor` secrecy redaction, valid scan matches, wrong-stage `404`, and cross-tenant isolation.

## Edge cases

| Case | Behaviour |
|---|---|
| `checker` scans an order still in `allocated` or already `packed` | Returns `404 NOT_FOUND` (`analytics.scan_target_not_found`) |
| `inventory_auditor` calls `POST .../overview/scan` | Returns `403 FORBIDDEN` (`analytics.scan_role_not_allowed`) |
| Empty/whitespace scan input | Returns `400 VALIDATION_ERROR` (`analytics.scan_code_empty`) |

## Definition of Done

- [ ] Unit and integration tests in `src/modules/analytics/` pass (including `Inventory Auditor` secrecy and cross-tenant scan isolation)
- [ ] `pnpm typecheck` and `pnpm lint` clean
