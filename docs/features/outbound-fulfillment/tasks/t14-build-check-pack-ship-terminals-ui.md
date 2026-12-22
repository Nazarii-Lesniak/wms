---
id: T14
title: "Build Checker (SCR-05), Packer (SCR-06/SCR-07), and Loader/Shipper (SCR-08) terminals"
layer: "ui"
deps: ["T3", "T10", "T11"]
blocks: ["T16"]
acs: ["AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-15", "AC-16"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/outbound/[orderId]/verify/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/outbound/[orderId]/pack/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/outbound/[orderId]/ship/page.tsx"
  - "src/modules/outbound/presentation/checker-terminal.tsx"
  - "src/modules/outbound/presentation/packer-terminal.tsx"
  - "src/modules/outbound/presentation/loader-terminal.tsx"
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T14 — Build Checker (SCR-05), Packer (SCR-06/SCR-07), and Loader/Shipper (SCR-08) terminals

## Place in the sequence

- **Blocked by:** `T3 — Shared parcel labels`, `T10 — Wiring`, `T11 — Ports` · **Blocks:** `T16 — Concurrency & E2E tests` · **Wave:** 5 (parallel with `T12`, `T13`, `T15`).
- **Lane:** own lane (`verify`, `pack`, `ship` routes and terminal components).

## Why (user story)

> **As a** Loader / Shipper
> **I want** to scan every distinct `Shipping Parcel` label (`1/N` through `N/N`) staged at the `Expedition` Zone `Bin` and atomically confirm truck loading (`Packed -> Shipped`), writing off the order's bound transit stock to Virtual Location `shipped`
> **So that** incomplete multi-box shipments and duplicate write-offs are prevented and every dispatched unit balances to zero in the `Stock Ledger`.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task builds the three post-pick role terminals: `SCR-05` (`Checker` verification & discrepancy), `SCR-06` (`Packer` `1/N..N/N` parceling + `SCR-07` `LabelPrintDialog` launch + `Expedition` staging), and `SCR-08` (`Loader / Shipper` parcel loading + `SCR-07` re-print).

## Inlined context

> `SCR-05` & `SCR-08` track scan progress **client-locally** until one atomic confirmation request (zero intermediate DB writes, protecting Neon Free 100 CU-hrs/mo; display info `ErrorAlert` noting tab reload clears unsubmitted scan progress per `sad.md` §11). `SCR-06` composes existing `SelectField`/`TextField`/`Button` for `1/N..N/N` parceling (`empty` state when `N = 0`) and launches `SCR-07` (`LabelPrintDialog` `mode="shipping_parcel"` from `T3`) non-blockingly.
>
> — `screens.md §Screens, SCR-05..SCR-08 & ADR-0002, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `SCR-08` rejects any parcel belonging to another `Outbound Order` immediately and disables Confirm Loading until all `N` distinct parcels (`1/N..N/N`) are scanned; `SCR-07` preserves caller state on close.
>
> — `spec.md §5 AC-09, AC-11 & AC-12, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Calls `getOutboundOrder`, `verifyPickedOrder`, `reportCheckerDiscrepancy`, `packAndStageOrder`, `getOrderParcelLabelMetadata`, and `confirmOrderShipment`.

— `contracts/openapi.yaml, US-04/US-05/US-06 operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-07 — happy
> **Given** an authorized Checker opens a `Picked` `Outbound Order` staged at an active `Packing` Zone Bin whose picked lots remain neither under `Batch Hold` nor expired against the warehouse's local calendar date
> **When** the Checker scans every picked item via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (accepting a structured QR label or a `SKU` / `SKU Packaging` scan paired with expected `Batch` confirmation for batch-tracked items, supporting both incremental scans and scan-plus-integer `Base UoM` quantity entry, tracked locally on the verification screen until final confirmation) matching the exact picked quantities and submits one atomic verification confirmation
> **Then** the system re-validates `Batch Hold` and warehouse-local expiry, transitions the `Outbound Order` from `Picked` to `Checked`, records the Checker's verification audit trail, and preserves the order's explicit bound transit reservations in the `Packing` Zone Bin ready for packing.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — happy
> **Given** an authorized Loader / Shipper opens a `Packed` `Outbound Order` with `N` `Shipping Parcel` packages staged at an `Expedition` Zone Bin whose packed lots remain neither under `Batch Hold` nor expired against the warehouse's local calendar date
> **When** the Loader / Shipper scans every distinct `Shipping Parcel` label (`1/N` through `N/N`) via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (tracked locally on the loading screen until all `N` distinct parcels are verified) and submits one atomic loading confirmation onto outbound transport
> **Then** the system atomically re-validates `Batch Hold` and warehouse-local expiry (blocking shipment into supervisor hold if any lot became held or expired), executes a single-winner transition from `Packed` to terminal `Shipped`, releases the order's bound transit reservation on the `Expedition` Bin, writes off the exact shipped quantities to Virtual Location `shipped` with balanced zero-sum `Stock Ledger` entries, and rejects any duplicate or concurrent confirmation attempts.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build RSC pages `verify/page.tsx`, `pack/page.tsx`, and `ship/page.tsx` (`force-dynamic`).
- [ ] Build `checker-terminal.tsx` (`SCR-05`) with local scan buffer, reload info alert, 100%-match gate, and inline discrepancy report panel.
- [ ] Build `packer-terminal.tsx` (`SCR-06`) with `1/N..N/N` flat parcel assignment, `EmptyState` for `N = 0`, non-blocking `LabelPrintDialog` (`SCR-07`), and auto-preselected sole `Expedition` `Bin`.
- [ ] Build `loader-terminal.tsx` (`SCR-08`) with distinct parcel scan buffer, wrong-order parcel rejection, optional `SCR-07` re-print, and atomic Confirm Loading.
- [ ] Add Vitest component tests covering `SCR-05`, `SCR-06`/`SCR-07`, and `SCR-08` states.

## Edge cases

| Case | Behaviour |
|---|---|
| `Checker` clicks Confirm Checked at 9/10 scanned | Blocked inline with remaining SKU count; zero server calls |
| `Packer` opens `SCR-07` mid-assignment and closes it | Draft parcel assignments in `SCR-06` remain intact |
| `Loader / Shipper` scans parcel belonging to another order | Immediate inline `ErrorAlert` rejection; scan counter unchanged |

## Definition of Done

- [ ] Component tests pass for `SCR-05`, `SCR-06`, `SCR-07`, and `SCR-08`
- [ ] Zero intermediate DB calls during `SCR-05` and `SCR-08` scanning
- [ ] `pnpm typecheck` and `pnpm lint` clean
