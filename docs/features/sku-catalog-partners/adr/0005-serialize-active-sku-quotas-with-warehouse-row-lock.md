---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-13"
feature_size: "M"
ticket: "sku-catalog-partners"
---

# 0005 — Serialize active-SKU quotas with warehouse row lock

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Nazarii Lesniak, Architect

## Context

`spec.md` (AC-05, §6 NFR) enforces an atomic active-SKU ceiling of `200` per Free `Custom Warehouse` and an independent `500` per `Sandbox Warehouse`, with zero quota breaches allowed under concurrent SKU creation or reactivation requests.

## Decision drivers

- Zero active-SKU quota breaches under concurrent writes (`spec.md` §6 NFR).
- Single-write latency `p95 ≤ 250 ms` (`spec.md` §6 NFR).
- Adherence to the repository's canonical PostgreSQL lock ordering (`docs/adr/0003`: lock parent `warehouses` row first).

## Considered options

1. **Serialize via `warehouses.lockWarehouseForUpdate(tx, warehouseId)` inside `withTransaction()`** — Acquire the `FOR UPDATE` row lock on `warehouses` via the existing `warehouses` facade, read `isSandbox`, count active SKUs (`WHERE warehouse_id = $1 AND is_active = true`), and insert/reactivate only if below the cap (`200` or `500`).
2. **Denormalized `active_sku_count` counter column with `CHECK` constraint** — Maintain an integer counter on `warehouses` updated on every SKU create/deactivate/reactivate/delete.

## Decision outcome

**Chosen:** Option 1 (Serialize via `warehouses.lockWarehouseForUpdate`). It eliminates counter-drift bugs across deactivate/reactivate/delete paths, reuses the exact locking primitive already proven in `warehouses` (Seats) and `topology` (Bins), and executes in sub-millisecond time for `≤ 500` SKUs per warehouse.

## Consequences

**Positive**
- Zero possibility of denormalized counter drift or concurrent quota overshoots.
- Reuses `warehouses.lockWarehouseForUpdate(tx, warehouseId)` with zero schema changes to `warehouses`.
- Keeps `Sandbox Warehouse` (`500`) and `Custom Warehouse` (`200`) limits strictly independent via `isSandbox`.

**Negative**
- Concurrent SKU creates/reactivations within the *same* warehouse serialize on the warehouse row lock (negligible contention for manual-rack catalog setup at `≥ 20 req/s`).

**Neutral**
- Soft deactivation frees a quota slot immediately; hard deletion of an active unused SKU also frees a slot naturally because the count is computed live from `skus`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §6
- Related ADR: [[0002-enforce-warehouse-barcode-uniqueness-via-registry-and-topology-facade]]
