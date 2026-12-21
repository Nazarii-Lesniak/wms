---
id: T7
title: "Implement outbound picking and atomic Short-Pick recovery use cases"
layer: "app"
deps: ["T2", "T4", "T5"]
blocks: ["T10", "T11"]
acs: ["AC-04", "AC-05", "AC-06", "AC-15", "AC-16"]
files_hint:
  - "src/modules/outbound/application/picking.ts"
  - "src/modules/outbound/application/short-pick.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Implement outbound picking and atomic Short-Pick recovery use cases

## Place in the sequence

- **Blocked by:** `T2 — Domain`, `T4 — Cross-module facades`, `T5 — Repositories` · **Blocks:** `T10 — Wiring`, `T11 — Ports` · **Wave:** 3 (parallel with `T6`, `T8`, `T9`).
- **Lane:** own lane (`src/modules/outbound/application/{picking,short-pick}.ts`).

## Why (user story)

> **As a** Picker / Storekeeper
> **I want** to claim a single-order picking task atomically from the shared queue (VIP-first), follow `Pick Sequence` snake-route order, scan `Bin` and `SKU` / `SKU Packaging` barcodes via 3-way input (`USB` keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`) to move bound stock into `cart_user_<id>`, report any `Short-Pick` (triggering immediate `Soft Freeze`, unpicked reservation release, at most one open blind recount task, automatic alternate-`Bin` re-allocation, or `Short-Shipped` continuation with a mandatory `Reason Code` when at least 1 `Base UoM` is picked), and drop off picked goods into an active `Packing` Zone `Bin` (`In Picking -> Picked`)
> **So that** orders are picked efficiently in physical walking order without double-claiming, stale-lot picks, or stalled floor workflows when shelf stock is short.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task implements `recordPickTransfer`, atomic `reportShortPick` recovery, `confirmPickShortShip` (including 0-unit auto-cancel), and `dropoffOrderToPacking`.

## Inlined context

> `Short-Pick` runs atomically in one `withResultTransaction()`: `lockWarehouseForUpdate` -> lock order & picking task -> upsert `<= 1` open `blind_recount` task (tasks before locations!) -> `applyAutomaticShortPickFreeze` on source `Bin` -> transfer positive found qty to `cart_user_<id>` -> release shortfall reservation -> run partial-allowed alternate-`Bin` `FEFO / FIFO Allocation` -> update per-order allocation rows.
>
> — `sad.md §6, Critical flow 1 & US-03, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Strict lock order `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`; live re-validation of `Soft Freeze`, `Batch Hold`, and warehouse-local expiry on every pick scan.
>
> — `sad.md §2 & §6, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Reads/writes `outbound_orders`, `outbound_order_allocations`, `warehouse_tasks` (`pick`, `blind_recount`) via `T5` and `bins`/`stock_quants`/`stock_ledger_entries` via `T4` facades.

— `data-model.md §Entities, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST /api/w/{warehouseId}/outbound/orders/{orderId}/pick-transfer` (`recordPickTransfer`)
- `POST /api/w/{warehouseId}/outbound/orders/{orderId}/short-pick` (`reportShortPick`)
- `POST /api/w/{warehouseId}/outbound/orders/{orderId}/short-ship` (`confirmPickShortShip`)
- `POST /api/w/{warehouseId}/outbound/orders/{orderId}/dropoff-packing` (`dropoffOrderToPacking`)

— `contracts/openapi.yaml, US-03 operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-04 — happy
> **Given** an authorized Picker / Storekeeper opens the shared task queue in an active warehouse containing an open picking task for an `Allocated` `Outbound Order` and at least one active unfrozen `Packing` Zone Bin
> **When** the Picker / Storekeeper claims the picking task (ordered VIP-first, then oldest), views allocated `Storage` Bin stops sorted in advisory `Pick Sequence` snake-route order (permitting scans of any remaining allocated `Bin` on the active order so a blocked aisle never stalls picking), scans each `Bin` and item via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (accepting a `SKU` or `SKU Packaging` barcode for non-batch items, and either a structured QR label encoding `SKU`, `Batch`, and expiry or a `SKU` / `SKU Packaging` scan paired with on-screen expected `Batch` confirmation for batch-tracked items, supporting both incremental single-scan increments and scan-plus-integer `Base UoM` quantity confirmation per stop) to transfer each picked quantity into `cart_user_<id>`, and drops off the completed order into an active unfrozen `Packing` Zone Bin (auto-preselected when only one active `Packing` Bin exists, otherwise scanned or selected)
> **Then** claiming atomically assigns the task to at most one Picker / Storekeeper (enforcing at most one active `In Progress` floor task per worker in the warehouse) and transitions the order to `In Picking`, each confirmed pick transfer atomically moves stock from the allocated `Storage` Bin into `cart_user_<id>` preserving an explicit per-order bound transit reservation and balanced `Stock Ledger` entries, and drop-off transfers the order's bound cart stock into the chosen `Packing` Bin and transitions the order to `Picked`.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — happy
> **Given** an authorized Picker / Storekeeper is executing an `In Picking` task and discovers a `Short-Pick` where the physical quantity in the allocated `Storage` Bin is lower than the allocated quantity
> **When** the Picker / Storekeeper records the actual physical quantity found (zero or a positive integer below the allocated quantity) and triggers `Short-Pick`
> **Then** the system atomically transfers any positive found quantity into `cart_user_<id>` (preserving the order's bound transit reservation), places `Soft Freeze` on that source `Bin`, releases the unpicked shortfall reservation on the frozen `Bin` so future audit write-offs are never blocked, queues at most one open blind recount task for that `Bin` (deduplicating concurrent `Short-Pick` triggers on the same `Bin` for Step 8), and runs partial-allowed automatic alternate-Bin `FEFO / FIFO Allocation` for the shortfall—adding new picking stops for any alternate stock found, and for any remaining uncovered shortfall letting the Picker / Storekeeper select a mandatory `Reason Code` and confirm continuing as `Short-Shipped` (requiring at least 1 `Base UoM` picked across the entire order once all stops are processed), or automatically cancelling the order with that `Reason Code` only when no pickable stops remain and total picked quantity across the entire order including `cart_user_<id>` is zero.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-06 — error
> **Given** an authorized Picker / Storekeeper is claiming or executing a picking task in the active warehouse
> **When** the worker scans a malformed barcode, a `Bin` not allocated to the active order, a wrong `SKU`, or a wrong `Batch`, attempts to pick more than the allocated line quantity, encounters a previously allocated `Batch` that became expired (against the warehouse's local calendar date) or placed under `Batch Hold` or a source `Bin` that received `Soft Freeze` before pickup, attempts to drop off into a non-`Packing`, inactive, or `Soft Freeze` `Bin`, or attempts to complete picking as `Short-Shipped` with zero total picked units
> **Then** the system blocks the invalid scan or drop-off atomically with a clear plain-language explanation without mutating stock, blocks picking held or expired lots while automatically attempting alternate-Bin `FEFO / FIFO Allocation` (or placing the order on supervisor hold if no eligible stock exists), and refuses zero-unit `Short-Shipped` completion.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `recordPickTransferUseCase` and `dropoffOrderToPackingUseCase` in `src/modules/outbound/application/picking.ts`.
- [ ] Implement `reportShortPickUseCase` and `confirmPickShortShipUseCase` in `src/modules/outbound/application/short-pick.ts` preserving strict lock order (`tasks` before `locations`).
- [ ] Add live `Soft Freeze` / `Batch Hold` / warehouse-local expiry lazy re-allocation (or supervisor hold fallback) on pick scan.
- [ ] Write integration tests covering happy pick, `Short-Pick` freeze + recount deduplication + alternate-Bin reallocation, 0-unit auto-cancel, and `Order Cancelled` mid-pick block.

## Edge cases

| Case | Behaviour |
|---|---|
| Order cancelled mid-pick by Supervisor | Pick transfer or drop-off immediately fails with `CONFLICT` ("Order Cancelled") and zero stock mutation |
| Source Bin frozen / Batch held or expired at scan | Automatically releases affected stop and attempts alternate-Bin `FEFO/FIFO`; if none available sets `hold_kind` without mutating cart |
| `Short-Shipped` confirmed with 0 total picked units | Refused if stops remain; auto-cancels with `cancel_reason_code` if zero stops remain and total picked is 0 |

## Definition of Done

- [ ] Integration tests pass for `AC-04`, `AC-05`, `AC-06`, `AC-15`, `AC-16b/c`
- [ ] Lock order verified (`warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`)
- [ ] `pnpm typecheck` and `pnpm lint` clean
