---
id: T2
title: "Implement inventory domain invariants, capacity math, putaway cascade, and FEFO/FIFO selector"
layer: "domain"
deps: []
blocks: ["T3", "T4", "T5", "T6", "T7", "T8"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09"]
files_hint:
  - "src/modules/inventory/domain/index.ts"
  - "src/modules/inventory/domain/errors.ts"
  - "src/modules/inventory/domain/lock-keys.ts"
  - "src/modules/inventory/domain/fifo-lineage.ts"
  - "src/modules/inventory/domain/capacity.ts"
  - "src/modules/inventory/domain/putaway-cascade.ts"
  - "src/modules/inventory/domain/fefo-fifo-selector.ts"
  - "src/modules/inventory/domain/inventory-domain.test.ts"
owner: "Backend Lead"
estimate: "L"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T2 — Implement inventory domain invariants, capacity math, putaway cascade, and FEFO/FIFO selector

## Place in the sequence

- **Blocked by:** None · **Blocks:** T3, T4, T5, T6, T7, T8 · **Wave:** 1 (parallel start with T1).
- **Lane:** Own lane (`src/modules/inventory/domain/**`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** the inventory engine (and optional read-only lot-order preview) to execute and release deterministic `FEFO / FIFO Allocation` across eligible physical `Bin` locations (using warehouse-local dates to exclude expired `Batch` lots, held batches, and `Soft Freeze` bins, and supporting both all-or-nothing and partial allocation modes)
> **So that** outbound demand reserves the earliest valid stock without race conditions, double-booking, or accidentally shipping expired or quarantined goods.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task implements the pure-TypeScript domain rules (zero DB/framework imports): canonical lock-key ordering, FIFO earliest-receipt lineage, `Base UoM` metric capacity validation, 4-tier putaway cascade, and warehouse-local FEFO/FIFO slice selection.

## Inlined context

> **Chosen:** Option 1 (Canonical `FOR UPDATE` lock followed by pure-domain FEFO/FIFO sorting). Locking in `location_id` order eliminates AB-BA deadlocks with concurrent bin-to-bin moves, avoids `SKIP LOCKED` skipping the true earliest-expiry lot, keeps complex expiry/tie-break/partial-mode logic inside pure unit-testable `domain/` functions, and shares the exact same pure selector with the read-only `SCR-08` preview drawer.
>
> — `adr/0004, Decision outcome, verbatim` · full text: [0004](../adr/0004-lock-sku-quants-canonically-before-domain-fefo-fifo-selection.md)

> **Hard rule:** `stock_quants` row-lock order (`ORDER BY location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC FOR UPDATE`); `Base UoM` metric weight (`on-hand + expected + incoming`) and per-unit dimensions (`ADR-0003`, `ADR-0005`).
>
> — `sad.md §2, Conventions, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-05 (US-03) — happy
> **Given** an authorized Picker / Storekeeper is working with two active, unfrozen physical Bin locations in the active warehouse where the source Bin holds positive on-hand stock for a SKU (optionally tied to a Batch not on Batch Hold)
> **When** the Picker / Storekeeper submits a manual bin-to-bin move for a positive integer Base UoM quantity (or an integer multiple of an active SKU Packaging tier) within the source Bin's on-hand balance
> **Then** the system atomically consumes Available Stock first and transfers any remaining moved portion from the source Bin's allocated counter to the destination Bin's allocated counter alongside the physical on-hand transfer, preserves FIFO receipt-age lineage at the Stock Quant level (carrying one earliest-receipt timestamp per `(warehouse, location, SKU, Batch, Quality Status)` Stock Quant record, adopting the earlier timestamp when merging into existing destination stock and resetting when source on-hand reaches zero), appends an immutable zero-sum Stock Ledger entry, and confirms the new balances while keeping warehouse-wide on-hand and allocated totals unchanged.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-07 (US-04) — happy
> **Given** an authorized WMS Operator / Dispatcher (or downstream reservation workflow) invokes the FEFO / FIFO Allocation engine for an active SKU and a positive integer Base UoM quantity across eligible active, unfrozen Storage Bin locations in the active warehouse
> **When** the reservation runs in either default all-or-nothing mode or explicit partial-allocation mode
> **Then** the system evaluates expiry against the warehouse's configured local calendar date (`expiry date >= warehouse local today`), allocates Available Stock strictly with `good` Quality Status first by earliest expiry date (FEFO) for expiry-tracked SKU items and oldest earliest-receipt timestamp (FIFO) otherwise—breaking equal-date ties by ascending Pick Sequence then canonical Bin address, and excluding Soft Freeze Bin locations, `defect` / `quarantine` stock, Batch Hold lots, and expired Batch lots—atomically increments allocated balances under deterministic lock ordering without double-booking under concurrency, returns the exact allocated `(Bin, SKU, Batch, Quality Status, quantity)` slices (returning zero allocated units and full shortfall rather than failing when zero eligible stock exists in explicit partial mode), and supports full or partial release of caller-specified `(Bin, SKU, Batch, Quality Status, quantity)` slices back to Available Stock.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Define `INVENTORY_ERROR_REASONS` and domain validation helpers in `src/modules/inventory/domain/errors.ts`
- [ ] Implement canonical lock-key comparator in `src/modules/inventory/domain/lock-keys.ts`
- [ ] Implement single-timestamp FIFO lineage merge/reset rules in `src/modules/inventory/domain/fifo-lineage.ts`
- [ ] Implement `Base UoM` metric weight (`on-hand + expected + incoming`) and per-unit dimension checks in `src/modules/inventory/domain/capacity.ts`
- [ ] Implement 4-tier putaway cascade in `src/modules/inventory/domain/putaway-cascade.ts`
- [ ] Implement warehouse-local FEFO/FIFO selector (`all_or_nothing` + `partial` + excluded lots) in `src/modules/inventory/domain/fefo-fifo-selector.ts`
- [ ] Export public domain surface in `src/modules/inventory/domain/index.ts` and cover all rules in `inventory-domain.test.ts`

## Edge cases

| Case | Expected behaviour |
|---|---|
| Weight-capped `Bin` with unweighed `SKU` (`weight === null`) | Capacity check fails / Tier skips weight-capped `Bin` (`AC-06`, `AC-09`). |
| `expiryDate === warehouseLocalToday` | Included as valid (`expiry_date >= warehouse local today`, `AC-07`). |
| `partial` FEFO mode with zero eligible stock | Returns empty `slices`, `allocatedQuantity: 0`, `shortfallQuantity: requestedQuantity` (`AC-07`). |
