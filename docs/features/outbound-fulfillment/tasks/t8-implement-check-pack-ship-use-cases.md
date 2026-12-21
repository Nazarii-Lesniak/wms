---
id: T8
title: "Implement Checker verify/discrepancy, supervisor hold, Packer, and Shipped use cases"
layer: "app"
deps: ["T2", "T4", "T5"]
blocks: ["T10", "T11"]
acs: ["AC-03", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-15", "AC-16"]
files_hint:
  - "src/modules/outbound/application/checking.ts"
  - "src/modules/outbound/application/supervisor-holds.ts"
  - "src/modules/outbound/application/packing-and-shipping.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "L"   # justified: covers 4 cohesive post-pick lifecycle stages (Checker, Supervisor Hold, Packer, Loader/Shipper) sharing identical Batch Hold/expiry re-validation
status: "done"
step: "COMMIT"
---

# T8 — Implement Checker verify/discrepancy, supervisor hold, Packer, and Shipped use cases

## Place in the sequence

- **Blocked by:** `T2 — Domain`, `T4 — Cross-module facades`, `T5 — Repositories` · **Blocks:** `T10 — Wiring`, `T11 — Ports` · **Wave:** 3 (parallel with `T6`, `T7`, `T9`).
- **Lane:** own lane (`src/modules/outbound/application/{checking,supervisor-holds,packing-and-shipping}.ts`).

## Why (user story)

> **As a** Checker
> **I want** to verify picked `Outbound Order` contents item-by-item at the `Packing` Zone `Bin` using 3-way barcode scanning (`Picked -> Checked`), or flag physical shortages or damaged items with a mandatory `Reason Code` placing the order on discrepancy hold for `Warehouse Manager / Supervisor` resolution
> **So that** picking mistakes and damaged goods are caught before boxing and never leave the warehouse unverified.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task implements `Checker` verification & discrepancy logging, `Warehouse Manager / Supervisor` discrepancy/hold resolution (`Quarantine` + `lost_and_found` + `Putback`), `Packer` `1..N` parceling & label metadata, and single-winner `Loader / Shipper` dispatch.

## Inlined context

> `Picked -> Checked`, `Checked -> Packed`, and `Packed -> Shipped` all re-validate `Batch Hold` and warehouse-local expiry: any held or expired lot places the order on non-destructive `supervisor_hold` (`hold_kind`) blocking downstream transitions so recalled/expired stock never leaves the dock. `Packed -> Shipped` uses conditional single-winner update (`WHERE status = 'packed' AND hold_kind IS NULL`).
>
> — `sad.md §6, Critical flow 2 & US-04..US-06 / ADR-0006, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Discrepancy `Short-Shipped` requires `>= 1` `good` unit remaining; damaged/expired/held quarantine routing blocks with a clear error if zero active unfrozen `Quarantine` `Bin` locations exist (Tier 1 auto-preselected, overridable).
>
> — `spec.md §5 AC-08 & §8 OQ #1, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Reads/writes `outbound_orders`, `outbound_order_allocations`, `outbound_shipping_parcels`, `outbound_shipping_parcel_items`, `outbound_discrepancies`, `warehouse_tasks` via `T5` and `@/modules/inventory` `*InTx` primitives via `T4`.

— `data-model.md §Entities, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST .../verify` (`verifyPickedOrder`) · `POST .../discrepancies` (`reportCheckerDiscrepancy`) · `POST .../resolve-hold` (`resolveOutboundSupervisorHold`)
- `POST .../pack` (`packAndStageOrder`) · `GET .../parcel-labels` (`getOrderParcelLabelMetadata`) · `POST .../ship` (`confirmOrderShipment`)

— `contracts/openapi.yaml, US-04/US-05/US-06 operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-07 — happy
> **Given** an authorized Checker opens a `Picked` `Outbound Order` staged at an active `Packing` Zone Bin whose picked lots remain neither under `Batch Hold` nor expired against the warehouse's local calendar date
> **When** the Checker scans every picked item via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (accepting a structured QR label or a `SKU` / `SKU Packaging` scan paired with expected `Batch` confirmation for batch-tracked items, supporting both incremental scans and scan-plus-integer `Base UoM` quantity entry, tracked locally on the verification screen until final confirmation) matching the exact picked quantities and submits one atomic verification confirmation
> **Then** the system re-validates `Batch Hold` and warehouse-local expiry, transitions the `Outbound Order` from `Picked` to `Checked`, records the Checker's verification audit trail, and preserves the order's explicit bound transit reservations in the `Packing` Zone Bin ready for packing.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — happy
> **Given** an authorized Checker discovers a physical shortage or damaged item while verifying a `Picked` `Outbound Order` at a `Packing` Zone Bin
> **When** the Checker logs the discrepancy with a mandatory `Reason Code` (placing the order on discrepancy hold and blocking packing), and an authorized Warehouse Manager / Supervisor resolves the hold by either approving `Short-Shipped` or cancelling the order (`Cancelled`) with a mandatory `Reason Code`
> **Then** on `Short-Shipped` approval the system atomically releases the order's bound reservation for discrepancy units, transfers physically damaged units to an active unfrozen `Quarantine` Zone Bin with `defect` `Quality Status` (blocking resolution with a clear plain-language error instructing the supervisor to activate or unfreeze a `Quarantine` `Bin` first if zero eligible `Quarantine` `Bin` locations exist), records a compensating `lost_and_found` write-off for verified physical shortages, and advances the order to `Checked` only when at least 1 `good` unit remains (disallowing `Short-Shipped` when zero `good` units remain); on cancellation the system handles any damaged or missing units (applying the same `Quarantine` `Bin` availability check for damaged units) and spawns a mandatory `Putback Task` for all remaining `good` units in the `Packing` Bin.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — happy
> **Given** an authorized Packer opens a `Checked` `Outbound Order` staged at a `Packing` Zone Bin in a warehouse with at least one active unfrozen `Expedition` Zone Bin
> **When** the Packer assigns all verified units across one or more numbered `Shipping Parcel` packages (`1/N` through `N/N`), previews and generates on-demand client-side vector Code128 or QR package labels (supporting thermal presets `58x40 mm` and `100x50 mm`, custom user-defined millimeter dimensions within width `30..210 mm` and height `20..297 mm`, and A4 sheets without blocking packing; and allowing `Packer` or `Loader / Shipper` to re-print existing parcel labels while the order is `Packed` without altering parcel contents or count), scans or selects an active unfrozen `Expedition` Zone Bin (auto-preselected when only one active `Expedition` Bin exists), and confirms staging
> **Then** the system locks the `Shipping Parcel` count `N`, moves the order's bound transit stock and per-order reservation atomically from the `Packing` Bin to the `Expedition` Bin with balanced `Stock Ledger` entries, and transitions the `Outbound Order` from `Checked` to `Packed`.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — happy
> **Given** an authorized Loader / Shipper opens a `Packed` `Outbound Order` with `N` `Shipping Parcel` packages staged at an `Expedition` Zone Bin whose packed lots remain neither under `Batch Hold` nor expired against the warehouse's local calendar date
> **When** the Loader / Shipper scans every distinct `Shipping Parcel` label (`1/N` through `N/N`) via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (tracked locally on the loading screen until all `N` distinct parcels are verified) and submits one atomic loading confirmation onto outbound transport
> **Then** the system atomically re-validates `Batch Hold` and warehouse-local expiry (blocking shipment into supervisor hold if any lot became held or expired), executes a single-winner transition from `Packed` to terminal `Shipped`, releases the order's bound transit reservation on the `Expedition` Bin, writes off the exact shipped quantities to Virtual Location `shipped` with balanced zero-sum `Stock Ledger` entries, and rejects any duplicate or concurrent confirmation attempts.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `verifyPickedOrderUseCase` and `reportCheckerDiscrepancyUseCase` in `src/modules/outbound/application/checking.ts`.
- [ ] Implement `resolveOutboundSupervisorHoldUseCase` in `src/modules/outbound/application/supervisor-holds.ts` (covering `checker_discrepancy`, `soft_freeze`, `batch_hold`, `expired_batch`).
- [ ] Implement `packAndStageOrderUseCase`, `getOrderParcelLabelMetadataUseCase`, and `confirmOrderShipmentUseCase` in `src/modules/outbound/application/packing-and-shipping.ts`.
- [ ] Write integration tests verifying live `Batch Hold`/expiry hold escalation, `Quarantine`/`lost_and_found` disposition, `1..N` parcel lock, and single-winner `Shipped`.

## Edge cases

| Case | Behaviour |
|---|---|
| Zero eligible active unfrozen `Quarantine` `Bin` when damaged units exist | Blocks resolution with `CONFLICT` instructing supervisor to activate or unfreeze a `Quarantine` `Bin` first |
| Approving `Short-Shipped` when 0 `good` units remain | Refused with `VALIDATION_ERROR` |
| Duplicate or incomplete `scannedParcelBarcodes` on `confirmOrderShipment` | Refused with `VALIDATION_ERROR` / `CONFLICT` with zero stock decrement |

## Definition of Done

- [ ] Integration tests pass for `AC-07`, `AC-08`, `AC-09`, `AC-10`, `AC-11`, `AC-12`, `AC-16c`
- [ ] Zero non-zero `Stock Ledger` drifts across `Packing -> Expedition -> shipped` and `Quarantine`/`lost_and_found`
- [ ] `pnpm typecheck` and `pnpm lint` clean
