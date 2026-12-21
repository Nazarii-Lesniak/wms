---
id: T5
title: "Build outbound Drizzle repositories and extend tasks repositories"
layer: "infra"
deps: ["T1", "T2"]
blocks: ["T6", "T7", "T8", "T9", "T10"]
acs: ["AC-01", "AC-03", "AC-04", "AC-05", "AC-07", "AC-08", "AC-09", "AC-11", "AC-13", "AC-14"]
files_hint:
  - "src/modules/outbound/infrastructure/types.ts"
  - "src/modules/outbound/infrastructure/outbound-order-repository.ts"
  - "src/modules/outbound/infrastructure/outbound-allocation-repository.ts"
  - "src/modules/outbound/infrastructure/outbound-parcel-repository.ts"
  - "src/modules/outbound/infrastructure/outbound-discrepancy-repository.ts"
  - "src/modules/outbound/infrastructure/outbound-query-repository.ts"
  - "src/modules/outbound/infrastructure/index.ts"
  - "src/modules/tasks/infrastructure/warehouse-task-repository.ts"
  - "src/modules/tasks/infrastructure/task-query-repository.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Build outbound Drizzle repositories and extend tasks repositories

## Place in the sequence

- **Blocked by:** `T1 — Promote migrations & schemas`, `T2 — Implement domain engine` · **Blocks:** `T6`, `T7`, `T8`, `T9`, `T10` · **Wave:** 2 (parallel with `T4` cross-module facades).
- **Lane:** own lane (`src/modules/outbound/infrastructure/**`, `src/modules/tasks/infrastructure/**`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, search, and filter tenant-scoped `Outbound Order` records (status, `Partner`, `SKU`, VIP priority, `Short-Shipped` and discrepancy indicators, `Shipping Parcel` counts) and outbound picking / `Putback Task` queues in `uk` (default) or `en` across mobile and desktop with idle/visibility-gated auto-refresh
> **So that** every operational role has real-time outbound visibility without exceeding free-tier compute limits.
>
> — `spec.md §4, US-08, verbatim` · full text: [spec.md](../spec.md)

This task builds the Drizzle persistence layer for all 6 outbound tables and extends `tasks` repositories for VIP-first `FOR UPDATE SKIP LOCKED` claiming, `blind_recount` upsert, and `bound_pending` auto-promotion.

## Inlined context

> `Packed -> Shipped` uses a conditional single-winner guard (`WHERE status = 'packed' AND hold_kind IS NULL`); `Short-Pick` upserts `<= 1` open `blind_recount` task via `uq_warehouse_tasks_open_blind_recount_per_bin`; sibling cart-origin `Putback Task` records queue as `bound_pending` and auto-promote in `(created_at ASC, id ASC)` order upon completion.
>
> — `sad.md §4, pillars 4 & 6 / ADR-0004 & ADR-0006, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** All queries strictly scoped by `warehouse_id`; cursor pagination only (`after`/`before`/`limit`); never import `@/shared/db/schema/inventory`.
>
> — `sad.md §8 & docs/adr/0002, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([data-model.md](../data-model.md) · [sad.md](../sad.md) · [ADR-0004](../adr/0004-extend-unified-warehouse-tasks-for-pick-putback-and-blind-recount.md)) and follow it. Do not guess.

## Data delta

Reads and writes `outbound_orders`, `outbound_order_lines`, `outbound_order_allocations`, `outbound_shipping_parcels`, `outbound_shipping_parcel_items`, `outbound_discrepancies`, and extended `warehouse_tasks` columns (`outbound_order_id`, `is_vip`, `bound_pending`, `blind_recount`) promoted in `T1`.

— `data-model.md §Entities & §Indexes, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface (backs `listOutboundOrders`, `getOutboundOrder`, `listOutboundWarehouseTasks`, and all outbound/task mutations).

## Acceptance criteria

### AC-04 — happy
> **Given** an authorized Picker / Storekeeper opens the shared task queue in an active warehouse containing an open picking task for an `Allocated` `Outbound Order` and at least one active unfrozen `Packing` Zone Bin
> **When** the Picker / Storekeeper claims the picking task (ordered VIP-first, then oldest), views allocated `Storage` Bin stops sorted in advisory `Pick Sequence` snake-route order (permitting scans of any remaining allocated `Bin` on the active order so a blocked aisle never stalls picking), scans each `Bin` and item via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (accepting a `SKU` or `SKU Packaging` barcode for non-batch items, and either a structured QR label encoding `SKU`, `Batch`, and expiry or a `SKU` / `SKU Packaging` scan paired with on-screen expected `Batch` confirmation for batch-tracked items, supporting both incremental single-scan increments and scan-plus-integer `Base UoM` quantity confirmation per stop) to transfer each picked quantity into `cart_user_<id>`, and drops off the completed order into an active unfrozen `Packing` Zone Bin (auto-preselected when only one active `Packing` Bin exists, otherwise scanned or selected)
> **Then** claiming atomically assigns the task to at most one Picker / Storekeeper (enforcing at most one active `In Progress` floor task per worker in the warehouse) and transitions the order to `In Picking`, each confirmed pick transfer atomically moves stock from the allocated `Storage` Bin into `cart_user_<id>` preserving an explicit per-order bound transit reservation and balanced `Stock Ledger` entries, and drop-off transfers the order's bound cart stock into the chosen `Packing` Bin and transitions the order to `Picked`.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — happy
> **Given** an authorized Loader / Shipper opens a `Packed` `Outbound Order` with `N` `Shipping Parcel` packages staged at an `Expedition` Zone Bin whose packed lots remain neither under `Batch Hold` nor expired against the warehouse's local calendar date
> **When** the Loader / Shipper scans every distinct `Shipping Parcel` label (`1/N` through `N/N`) via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (tracked locally on the loading screen until all `N` distinct parcels are verified) and submits one atomic loading confirmation onto outbound transport
> **Then** the system atomically re-validates `Batch Hold` and warehouse-local expiry (blocking shipment into supervisor hold if any lot became held or expired), executes a single-winner transition from `Packed` to terminal `Shipped`, releases the order's bound transit reservation on the `Expedition` Bin, writes off the exact shipped quantities to Virtual Location `shipped` with balanced zero-sum `Stock Ledger` entries, and rejects any duplicate or concurrent confirmation attempts.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-14 — happy
> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses the `Outbound Order` directory or picking and `Putback Task` queues on mobile or desktop
> **When** the member browses, searches, or filters by status, Partner, SKU, VIP priority, `Short-Shipped` flag, discrepancy hold, or assignee
> **Then** the system displays only records belonging to the active warehouse in `uk` (default) or `en`, maintains full desktop and mobile parity, and pauses periodic queue auto-refresh whenever the browser tab is hidden or the user is idle for more than 90 seconds.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `outbound-order-repository.ts` (CRUD, `FOR UPDATE` lock, conditional single-winner `Packed -> Shipped` update, VIP/hold/cancel updates).
- [ ] Build `outbound-allocation-repository.ts` (insert/split/stage transitions, oldest-first `Storage` location query for AC-16a, bin/cart occupancy queries).
- [ ] Build `outbound-parcel-repository.ts` (`1/N..N/N` insert, parcel barcode lookup, void on post-pick cancel) and `outbound-discrepancy-repository.ts`.
- [ ] Build `outbound-query-repository.ts` (cursor-paginated directory with all AC-14 filters + full detail snapshot).
- [ ] Extend `warehouse-task-repository.ts` and `task-query-repository.ts` for VIP-first `FOR UPDATE SKIP LOCKED`, `blind_recount` `ON CONFLICT DO NOTHING` upsert, `bound_pending` promotion, and `outbound_order_id` sync.

## Edge cases

| Case | Behaviour |
|---|---|
| Two concurrent `confirmOrderShipment` calls | Conditional `WHERE status = 'packed' AND hold_kind IS NULL` updates 1 row; losing caller receives `0` rows -> `CONFLICT` |
| Two concurrent `Short-Pick` triggers on same `Bin` | Partial unique index `uq_warehouse_tasks_open_blind_recount_per_bin` returns existing open recount task ID |
| Completing a cart-origin `Putback Task` with sibling `bound_pending` | Selects oldest `(created_at ASC, id ASC)` `bound_pending` row for worker and promotes it to `in_progress` in the same tx |

## Definition of Done

- [ ] Repository tests pass for outbound CRUD, single-winner `Shipped`, VIP-first `SKIP LOCKED`, `blind_recount` deduplication, and `bound_pending` promotion
- [ ] `pnpm typecheck` and `pnpm lint` clean
