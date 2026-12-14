---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-14"
feature_size: "L"
ticket: "inventory-ledger"
---

# 0004 — Lock Eligible SKU Stock Quants in Canonical Order Before Pure-Domain Warehouse-Local FEFO/FIFO Selection

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Nazarii Lesniak (Architect / Tech Lead)

## Context

`FEFO / FIFO Allocation` (`US-04`, `AC-07`, `AC-08`) must select `Available Stock` (`quantity_on_hand - quantity_allocated`) strictly from active, unfrozen `Storage` `Bin` locations with `good` `Quality Status`, evaluate batch expiry against the warehouse's configured local calendar date (`warehouses.timezone`), exclude expired `Batch` lots and `Batch Hold` lots, break equal-date ties by ascending `Pick Sequence` then canonical `Bin` address, support both all-or-nothing and explicit partial modes, and never deadlock against concurrent manual bin-to-bin moves (`US-03`) or double-allocate under contention (`§6` NFR).

## Decision drivers

- `spec.md` `AC-07`, `AC-08`: Deterministic warehouse-local FEFO/FIFO ordering and exact shortfall reporting without double-booking.
- `spec.md` §6: `p95 ≤ 350 ms` allocation latency, `0` deadlocks, and `0` double-allocations.
- `docs/adr/0003` & `ADR-0003`: Canonical `location_id` ascending row-lock order across all `stock_quants` mutations.

## Considered options

1. **Warehouse-local date calculation + canonical-order `FOR UPDATE` lock of the SKU's `Storage` quants, followed by pure-domain FEFO/FIFO slice selection** — Within `withTransaction()`, compute `warehouseLocalToday` using `warehouses.timezone`, lock the SKU's `Storage` `stock_quants` rows in canonical `(location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC)` order, and execute pure-domain FEFO/FIFO sorting and slice carving (`all_or_nothing` or `partial`).
2. **Direct SQL `ORDER BY expiry_date / earliest_receipt_at FOR UPDATE` or `FOR UPDATE SKIP LOCKED`** — Locks candidate rows in FEFO order directly in SQL, optionally skipping locked rows with `SKIP LOCKED`.

## Decision outcome

**Chosen:** Option 1 (Canonical `FOR UPDATE` lock followed by pure-domain FEFO/FIFO sorting). Locking in `location_id` order eliminates AB-BA deadlocks with concurrent bin-to-bin moves, avoids `SKIP LOCKED` skipping the true earliest-expiry lot, keeps complex expiry/tie-break/partial-mode logic inside pure unit-testable `domain/` functions, and shares the exact same pure selector with the read-only `SCR-08` preview drawer.

## Consequences

**Positive**
- Zero deadlocks between concurrent allocations and manual bin-to-bin moves.
- Deterministic `FEFO / FIFO` slice selection shared identically between live Step 7 allocations and the read-only `SCR-08` preview.

**Negative**
- Locks all candidate `Storage` `stock_quants` rows for that single `SKU` during the brief allocation transaction (acceptable at `100`–`200` active `Bin` warehouse ceilings).

**Neutral**
- `releaseAllocatedStock` uses the same canonical row-lock order over caller-specified `(Bin, SKU, Batch, Quality Status, quantity)` slices and decrements `quantity_allocated` atomically.

## Links

- Spec: [[../spec.md]] (`US-04`, `AC-07`, `AC-08`, `§6`)
- SAD: [[../sad.md]] §4, §5, §6
- Related ADR: [[./0003-serialize-stock-quants-via-canonical-for-update-and-fifo-lineage.md]]
