---
id: T6
title: "Implement Lost & Found adjustments and Manual Bin-to-Bin Move use cases"
layer: "app"
deps: ["T2", "T3", "T4"]
blocks: ["T9"]
acs: ["AC-03", "AC-04", "AC-05", "AC-06", "AC-11", "AC-12"]
files_hint:
  - "src/modules/inventory/application/lost-and-found-use-cases.ts"
  - "src/modules/inventory/application/manual-move-use-cases.ts"
  - "src/modules/inventory/application/adjustments-and-moves.test.ts"
owner: "Backend Lead"
estimate: "L"
context_budget: "L" # justified: combines two core mutation flows (US-02 AC-03/04 + US-03 AC-05/06) sharing canonical quant locking
status: "done"
step: "COMMIT"
---

# T6 — Implement Lost & Found adjustments and Manual Bin-to-Bin Move use cases

## Place in the sequence

- **Blocked by:** T2, T3, T4 · **Blocks:** T9 — Implement Inventory cross-context IoC adapters and wire dual-tier facade + instrumentation · **Wave:** 3 (parallel with T5, T7, T8).
- **Lane:** Own lane (`lost-and-found-use-cases.ts`, `manual-move-use-cases.ts`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to post positive or negative compensating stock adjustments for a `SKU` (and `Batch` when batch-tracked) in an active, unfrozen physical `Bin` against the `lost_and_found` `Virtual Location` with a mandatory `Reason Code`
> **So that** initial stock balances, damage write-offs, or found stock discrepancies are recorded with an immutable double-entry `Stock Ledger` audit trail without violating active order reservations.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

> **As a** Picker / Storekeeper
> **I want** to move physical stock in integer `Base UoM` (or valid `SKU Packaging` multiples) between active, unfrozen physical `Bin` locations—transferring `Available Stock` first and, when needed, unheld `allocated` stock together with its reservation—subject to `Quarantine`, `static`-bin, and metric capacity rules on mobile or desktop
> **So that** rack consolidation, replenishment, and quarantine isolation work smoothly on the warehouse floor without stranding active outbound picks or overloading shelves.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task implements `createLostAndFoundAdjustment` (`US-02`) and `createManualStockMove` (`US-03`, including `ReservationRelocationPort` `AC-12c`).

## Inlined context

> **Chosen:** Option 1 (Transactional IoC ports across `topology`, `catalog`, and `outbound`). It enforces every `AC-12(a)` and `AC-12(b)` cross-context invariant synchronously inside `withTransaction()`, honors `spec.md` §3 Non-goals and §8 Open Question 2 by keeping `outbound` schema details out of Step 5, and mirrors the exact `BinOccupancyPort` / `CatalogUsagePort` IoC precedent established in Wave 3.
>
> — `adr/0007, Decision outcome, verbatim` · full text: [0007](../adr/0007-enforce-cross-context-locks-via-transactional-ioc-ports.md)

> **Hard rule:** Lock hierarchy `warehouses -> locations -> stock_quants -> stock_ledger`; lock source & destination `stock_quants` in canonical ascending order (`ADR-0003`); `ReservationRelocationPort` invoked inside `tx` whenever `movedAllocated > 0` (`AC-12c`).
>
> — `sad.md §2, Conventions & §4, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Upserts/locks/updates `stock_quants` (`bin` only); appends zero-sum entries to `stock_ledger_entries`; logs `inventory_write_rate_limit_events` (`data-model.md §Entities`).

— `data-model.md §Entities, stock_quants & stock_ledger_entries, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST /api/warehouses/{warehouseId}/inventory/adjustments/lost-and-found` → `201 LostAndFoundAdjustmentResponse` · errors: `400`, `403`, `404`, `409`, `422`, `423`, `429`.
- `POST /api/warehouses/{warehouseId}/inventory/moves/manual` → `201 ManualStockMoveResponse` · errors: `400`, `403`, `404`, `409`, `422`, `423`, `429`.

— `contracts/openapi.yaml, createLostAndFoundAdjustment & createManualStockMove, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-04 (US-02) — domain invariant
> **Given** an active warehouse contains a Bin that is inactive or under Soft Freeze, a Bin holding active allocated stock, or a Virtual Location
> **When** a Warehouse Manager / Supervisor attempts a negative `lost_and_found` adjustment that would reduce physical on-hand stock below current allocated stock, attempts a positive `defect` or `quarantine` adjustment into a non-Quarantine Zone, attempts any adjustment on a Soft Freeze or inactive Bin or directly on a Virtual Location, provides an unsupported Reason Code (or omits the explanation for `other`), or omits or references a non-existent `Batch` for a batch-tracked SKU
> **Then** the system blocks the adjustment atomically and explains in plain language which inventory invariant prevents it, leaving balances and the Stock Ledger unchanged.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-06 (US-03) — domain invariant
> **Given** a Picker / Storekeeper initiates a manual bin-to-bin move in the active warehouse
> **When** either location is a Virtual Location (including a picker cart), inactive Bin, or Soft Freeze Bin; the source and destination Bin are identical; the destination Zone is Receiving, Packing, or Expedition; any part of the moved quantity is allocated and the destination Zone is not Storage; any part of the moved quantity is allocated on a Batch under Batch Hold; unallocated Batch Hold stock or `defect` / `quarantine` Quality Status stock is targeted at a non-Quarantine Zone; the requested quantity is non-positive, non-integer in Base UoM, references an inactive or mismatched-SKU `SKU Packaging`, omits or mismatches a `Batch` for a batch-tracked SKU, or exceeds source on-hand stock; the destination is a static Bin without an active matching primary-SKU Putaway Rule; or the destination Bin has a weight limit and the SKU lacks metric weight, or adding the stock—always calculated from the SKU's `Base UoM` metric weight and per-unit dimensions even when input via a `SKU Packaging` multiplier—exceeds the destination Bin's weight limit (including existing on-hand and expected stock) or per-unit dimension limits
> **Then** the system blocks the move atomically and explains the violated safety, quarantine, static-bin, or capacity invariant without mutating any Stock Quant or Stock Ledger record, while permitting manual consolidation of multiple SKUs or Batches onto eligible `dynamic` Bins regardless of Putaway Rule mixing preferences.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `createLostAndFoundAdjustmentUseCase` in `lost-and-found-use-cases.ts` (role `Warehouse Manager / Supervisor`, rate limit, Quarantine check, `on_hand - delta >= allocated`, FIFO timestamp init, zero-sum ledger entry)
- [ ] Implement `createManualStockMoveUseCase` in `manual-move-use-cases.ts` (role `Picker / Storekeeper`, rate limit, `SKU Packaging` -> `Base UoM` conversion, `Available` first, `allocated` + `ReservationRelocationPort`, FIFO merge/reset, Zone/Quarantine/static-bin/metric capacity checks)
- [ ] Write unit tests covering `AC-03`–`AC-06`, `AC-11`, `AC-12c` in `adjustments-and-moves.test.ts`

## Edge cases

| Case | Expected behaviour |
|---|---|
| Moving `allocated` stock on a held `Batch` (`isOnHold = true`) | Blocked with `CONFLICT` (`AC-06`). |
| Moving `unallocated` `Batch Hold` or `defect`/`quarantine` stock to `Storage` Zone | Blocked with `CONFLICT`; allowed only to `Quarantine` Zone (`AC-06`). |
| Consolidating two different SKUs onto a `dynamic` `Storage` `Bin` | Permitted regardless of `Putaway Rule` mixing flags (`AC-06`). |
