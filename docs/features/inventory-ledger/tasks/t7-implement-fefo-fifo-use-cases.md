---
id: T7
title: "Implement FEFO/FIFO Allocation, Release, and Read-Only Preview use cases"
layer: "app"
deps: ["T2", "T3", "T4"]
blocks: ["T9"]
acs: ["AC-07", "AC-08", "AC-11"]
files_hint:
  - "src/modules/inventory/application/fefo-fifo-use-cases.ts"
  - "src/modules/inventory/application/queries.ts"
  - "src/modules/inventory/application/fefo-fifo.test.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Implement FEFO/FIFO Allocation, Release, and Read-Only Preview use cases

## Place in the sequence

- **Blocked by:** T2, T3, T4 · **Blocks:** T9 — Implement Inventory cross-context IoC adapters and wire dual-tier facade + instrumentation · **Wave:** 3 (parallel with T5, T6, T8).
- **Lane:** Own lane (`fefo-fifo-use-cases.ts`, `queries.ts`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** the inventory engine (and optional read-only lot-order preview) to execute and release deterministic `FEFO / FIFO Allocation` across eligible physical `Bin` locations (using warehouse-local dates to exclude expired `Batch` lots, held batches, and `Soft Freeze` bins, and supporting both all-or-nothing and partial allocation modes)
> **So that** outbound demand reserves the earliest valid stock without race conditions, double-booking, or accidentally shipping expired or quarantined goods.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task implements `allocateStockFefoFifoInTx`, `releaseStockAllocationInTx`, and the read-only `previewFefoFifoAllocation` + read queries (`listStockQuants`, `listStockLedgerEntries`, `listPutawayRules`).

## Inlined context

> **Chosen:** Option 1 (Canonical `FOR UPDATE` lock followed by pure-domain FEFO/FIFO sorting). Locking in `location_id` order eliminates AB-BA deadlocks with concurrent bin-to-bin moves, avoids `SKIP LOCKED` skipping the true earliest-expiry lot, keeps complex expiry/tie-break/partial-mode logic inside pure unit-testable `domain/` functions, and shares the exact same pure selector with the read-only `SCR-08` preview drawer.
>
> — `adr/0004, Decision outcome, verbatim` · full text: [0004](../adr/0004-lock-sku-quants-canonically-before-domain-fefo-fifo-selection.md)

> **Hard rule:** Internal `*InTx` batch primitives are never throttled by `inventory_write_rate_limit_events` (`ADR-0008`); non-members receive hide-existence `NOT_FOUND` (`AC-11`).
>
> — `sad.md §8, Rate limiting & AuthZ, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Locks/updates `stock_quants.quantity_allocated` in canonical `location_id` order for `Storage` `bin` rows (`data-model.md §Entities`).

— `data-model.md §Entities, stock_quants, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST /api/warehouses/{warehouseId}/inventory/allocations/preview` → `200 FefoFifoPreviewResponse` (`slices`, `excludedLots`, `allocatedQuantity`, `shortfallQuantity`).
- `POST /api/warehouses/{warehouseId}/inventory/allocations` → `200 FefoFifoAllocationResponse` (`422 INSUFFICIENT_STOCK`).
- `POST /api/warehouses/{warehouseId}/inventory/allocations/release` → `200 FefoFifoReleaseResponse`.

— `contracts/openapi.yaml, previewFefoFifoAllocation / allocateStockFefoFifo / releaseStockAllocation, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-08 (US-04) — error
> **Given** total eligible `good` Quality Status Available Stock for a requested SKU across active, unfrozen Storage Bin locations (excluding expired Batch lots in warehouse-local time and Batch Hold lots) is less than the requested quantity (or a release slice exceeds current allocated stock on the target Stock Quant, or the requested quantity is non-positive / inactive SKU)
> **When** the WMS Operator / Dispatcher runs FEFO / FIFO Allocation in default all-or-nothing mode, submits an invalid quantity or inactive SKU in either mode, or submits an invalid or over-sized release slice
> **Then** the system blocks the allocation or release atomically with zero allocated mutations and reports the exact available shortfall or validation failure.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `allocateStockFefoFifoInTx` and `releaseStockAllocationInTx` in `fefo-fifo-use-cases.ts` (using `warehouses.timezone` for `warehouseLocalToday`)
- [ ] Implement read-only `previewFefoFifoAllocationQuery` and directory queries (`listStockQuantsQuery`, `listStockLedgerEntriesQuery`, `listPutawayRulesQuery`) in `queries.ts`
- [ ] Verify all-or-nothing shortfall (`INSUFFICIENT_STOCK`), partial mode (`0` slices), release validation, and authZ in `fefo-fifo.test.ts`

## Edge cases

| Case | Expected behaviour |
|---|---|
| Release slice exceeds `stock_quants.quantity_allocated` | Atomically blocks entire release batch with `INSUFFICIENT_STOCK` / `CONFLICT` (`AC-08`). |
| `previewFefoFifoAllocation` in `all_or_nothing` when stock is short | Returns `INSUFFICIENT_STOCK` with exact shortfall and `excludedLots` (`SCR-08`, `AC-08`). |
