---
id: T15
title: "Add PostgreSQL 18 integration, concurrency, and cross-context lock test suite"
layer: "tests"
deps: ["T10"]
blocks: []
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13"]
files_hint:
  - "src/modules/inventory/inventory.integration.test.ts"
owner: "QA / Backend Lead"
estimate: "L"
context_budget: "L" # justified: end-to-end PostgreSQL 18 concurrency & cross-context integration suite verifying all 13 ACs
status: "done"
step: "COMMIT"
---

# T15 — Add PostgreSQL 18 integration, concurrency, and cross-context lock test suite

## Place in the sequence

- **Blocked by:** T10 — Wire sibling hooks · **Blocks:** None · **Wave:** 6 (parallel with T12–T14 / T16).
- **Lane:** Own lane (`src/modules/inventory/inventory.integration.test.ts`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** the inventory engine to execute and release deterministic `FEFO / FIFO Allocation` across eligible physical `Bin` locations
> **So that** outbound demand reserves the earliest valid stock without race conditions, double-booking, or accidentally shipping expired or quarantined goods.
>
> — `spec.md §4, US-04, abridged` · full text: [spec.md](../spec.md)

This task proves `QG-1` (0 negative balances, 0 `allocated > on-hand`, 0 double-allocations, 0 deadlocks, 0 zero-sum drift) and `AC-12`/`AC-13` against real PostgreSQL 18.

## Inlined context

> **QG-1:** Parallel `Promise.all` Vitest integration concurrency suite against real Docker `postgres:18-alpine` (`pnpm test:integration`) asserting SQL `CHECK` integrity, deterministic `FEFO / FIFO` slice totals, and exact zero-sum reconciliation (`physical + cart on-hand == net boundary inflows - outflows`).
>
> — `sad.md §10, QG-1, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Test fixtures use synthetic identities (`@example.test`) and deterministic UUIDv7 factories (`data-model.md §Test fixtures`).
>
> — `data-model.md §Test fixtures, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md)) and follow it. Do not guess.

## Data delta

No DB changes (exercises live PostgreSQL 18 tables `0021`–`0025`).

## API contract

Exercises all 13 operations + `*InTx` primitives (`ReservationRelocationPort`, `BinOccupancyPort`, `InventoryFreezeRedirectPort`, `CatalogUsagePort`).

— `contracts/api-sync-report.md §AC Coverage, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

## Acceptance criteria

### AC-07 (US-04) — happy
> **Given** an authorized WMS Operator / Dispatcher (or downstream reservation workflow) invokes the FEFO / FIFO Allocation engine for an active SKU and a positive integer Base UoM quantity across eligible active, unfrozen Storage Bin locations in the active warehouse
> **When** the reservation runs in either default all-or-nothing mode or explicit partial-allocation mode
> **Then** the system evaluates expiry against the warehouse's configured local calendar date (`expiry date >= warehouse local today`), allocates Available Stock strictly with `good` Quality Status first by earliest expiry date (FEFO) for expiry-tracked SKU items and oldest earliest-receipt timestamp (FIFO) otherwise—breaking equal-date ties by ascending Pick Sequence then canonical Bin address, and excluding Soft Freeze Bin locations, `defect` / `quarantine` stock, Batch Hold lots, and expired Batch lots—atomically increments allocated balances under deterministic lock ordering without double-booking under concurrency, returns the exact allocated `(Bin, SKU, Batch, Quality Status, quantity)` slices (returning zero allocated units and full shortfall rather than failing when zero eligible stock exists in explicit partial mode), and supports full or partial release of caller-specified `(Bin, SKU, Batch, Quality Status, quantity)` slices back to Available Stock.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-12 (US-01, US-03, US-05) — cross-context
> **Given** the inventory-ledger context is active alongside topology, catalog, and downstream reservation workflows in the same warehouse
> **When** (a) an actor attempts to deactivate, hard-delete, flip between dynamic and static storage modes, or tighten capacity limits below current load on a Bin that holds Stock Quant balances (on-hand, allocated, or expected), Stock Ledger history, or active or softly deactivated historical Putaway Rule references; (b) an actor attempts to edit locked SKU units or tracking flags, SKU Packaging multipliers, or Batch dates after inventory usage, deactivate or hard-delete a SKU or SKU Category referenced by a Putaway Rule, or clear or increase SKU metric weight or dimensions beyond the remaining limits of any physical Bin (including `Soft Freeze` Bins, excluding Virtual Locations) currently holding positive `on-hand` or `expected` stock for that SKU; or (c) a Picker / Storekeeper manually moves allocated stock from one physical Bin to another while unpicked reservations exist
> **Then** topology and catalog enforce live cross-context locks via their occupancy and usage boundaries, topology `Soft Freeze` atomically invokes inventory's expected-stock redirect boundary within the same transaction when `expected` balances exist on the newly frozen Bin, and the manual move atomically notifies the reservation relocation boundary (reassigning split multi-order allocations deterministically oldest-first) so downstream picking targets the new Bin without stranding reservations.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Test concurrent `Promise.all` manual moves, `FEFO / FIFO` allocations, and putaway commitments against Docker PG 18 (`0` deadlocks, `0` negative balances, `0` double-allocations)
- [ ] Test `61st` external write rate limit vs unthrottled `*InTx` batch primitives (`AC-13`)
- [ ] Test live `topology` `updateBin` / `softFreezeBin` redirect (`is_unplaced`) and `catalog` usage/weight/dim guards (`AC-12a/b`)
- [ ] Assert zero-sum reconciliation (`discrepancy === 0`) after all concurrent flows (`AC-10`)

## Edge cases

| Case | Expected behaviour |
|---|---|
| Two workers concurrently allocate last 10 units in `all_or_nothing` | Exactly 1 succeeds, 1 receives `INSUFFICIENT_STOCK`, `allocated <= on_hand` holds (`QG-1`). |
| Reverse-order `A -> B` and `B -> A` concurrent manual moves | Canonical `location_id ASC` locking prevents PostgreSQL deadlock (`ADR-0003`). |
