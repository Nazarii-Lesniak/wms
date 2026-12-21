---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-21"
feature_size: "L"
ticket: "Step 7 — outbound-fulfillment"
---

# 0006 — Orchestrate outbound writes synchronously in ACID transactions with single-winner Shipped and non-destructive supervisor holds

- **Status:** Accepted
- **Date:** 2026-12-21
- **Deciders:** Architect, Nazarii Lesniak

## Context

`outbound-fulfillment` executes multi-module state transitions across `outbound`, `tasks`, `inventory`, `topology`, and `catalog`—including `Short-Pick` recovery (cart transfer + `Soft Freeze` + shortfall release + `blind_recount` deduplication + alternate-bin `FEFO / FIFO Allocation`), `Checker` discrepancy disposition (`Quarantine` + `lost_and_found`), late `Batch Hold`/expiry blocks, and terminal `Packed -> Shipped` dispatch. We must guarantee deadlock-free atomicity, zero double-shipments, and clean hold/resume semantics without introducing background workers.

## Decision drivers

- Spec §6 NFR: 0 double-shipped orders, 0 non-zero `Stock Ledger` drifts, p95 ≤ 400 ms for `FEFO / FIFO Allocation`, `Short-Pick` reallocation, and post-pick cancel.
- `docs/adr/0003`: strict lock hierarchy (`warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`) over pooled PostgreSQL WebSocket/TCP transactions (`withResultTransaction`).
- Spec AC-03, AC-06, AC-07, AC-08, AC-11, AC-16c: holds can trigger at `In Picking`, `Picked`, `Checked`, or `Packed` and must resume cleanly to their stage once resolved.

## Considered options

1. **Synchronous ACID in-transaction orchestration + conditional single-winner `Packed -> Shipped` + orthogonal non-destructive `supervisor_hold` columns on `outbound_orders`** — Acquire `lockWarehouseForUpdate(tx, warehouseId)` first, lock `outbound_orders` and `warehouse_tasks`, invoke `@/modules/inventory` and `@/modules/topology` `*InTx` facades synchronously in one transaction; guard `Packed -> Shipped` via `WHERE status = 'packed' AND hold_kind IS NULL`; represent holds via orthogonal `hold_kind` / `hold_reason_code` / `hold_note` fields so the order remembers its underlying stage (`In Picking`, `Picked`, `Checked`, `Packed`).
2. **Single-column `status = 'on_hold'` paired with a `previous_status` column + two-step client-triggered `Short-Pick` recovery** — Store holds inside the primary `status` enum (tracking `previous_status` for resume) and split `Short-Pick` into two sequential client requests (freeze + release first, then trigger alternate-bin allocation).

## Decision outcome

**Chosen:** Option 1. Synchronous ACID execution keeps `Short-Pick` and `Packed -> Shipped` strictly atomic within a single Neon WebSocket transaction (zero partial-failure window between two client calls), and orthogonal `hold_kind` fields preserve the exact pre-hold lifecycle stage for supervisor resume, `Short-Shipped`, or cancel resolution in `SCR-09` without duplicating stage state in a `previous_status` column.

## Consequences

**Positive**
- Zero double-shipments under concurrent `Loader / Shipper` clicks; single-winner update fails cleanly for losing requests.
- `Short-Pick` leaves the `Bin` frozen, shortfall released, recount queued, and alternate stop ready in one atomic response.
- Preserving the underlying `status` alongside `hold_kind` avoids an extra `previous_status` column and makes stage-specific resolution rules explicit.

**Negative**
- Acquiring `lockWarehouseForUpdate` serializes mutating transactions within the same warehouse, which is acceptable at manual-rack throughput (≥ 25 req/s across instances) but would require finer-grained document/bin locking at high-volume enterprise scale.

**Neutral**
- All external HTTP calls remain strictly outside `withResultTransaction()` per `docs/adr/0003`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §6
- Related ADR: [[0003-track-per-order-bound-transit-in-outbound-with-aggregate-bin-allocations]], [[0005-support-two-mode-supervisor-reclaim-for-stalled-in-picking-tasks]]
