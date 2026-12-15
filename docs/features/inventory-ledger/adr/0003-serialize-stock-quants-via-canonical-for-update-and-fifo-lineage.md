---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-14"
feature_size: "L"
ticket: "inventory-ledger"
---

# 0003 — Serialize Stock Quant Mutations via Idempotent Upsert, Canonical Row-Lock Order, and Single Earliest-Receipt FIFO Lineage

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Nazarii Lesniak (Architect / Tech Lead)

## Context

Concurrent manual moves (`US-03`), `lost_and_found` adjustments (`US-02`), `FEFO / FIFO Allocation` (`US-04`), and putaway/virtual postings (`US-05`) frequently touch overlapping `Bin`, `cart_user_<id>`, and `SKU` rows under Neon WebSocket pooled transactions (`docs/adr/0003`). In addition, `spec.md` `AC-05` requires preserving FIFO receipt-age lineage at the `Stock Quant` level via a single earliest-receipt timestamp per `(warehouse, location, SKU, Batch, Quality Status)` tuple (`LEAST` when merging into existing destination stock, reset when `quantity_on_hand` returns to zero).

## Decision drivers

- `spec.md` §6: `0` negative physical/transit balances, `0` `allocated > on-hand` violations, `0` deadlocks under contention, and `p95 ≤ 250 ms` inventory writes.
- `spec.md` `AC-05`: Single earliest-receipt timestamp per `Stock Quant` record.
- `docs/adr/0003` & `src/modules/AGENTS.md`: Mandatory lock hierarchy (`warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`) and deterministic `FOR UPDATE` lock ordering.

## Considered options

1. **Pessimistic canonical-order `SELECT ... FOR UPDATE` + idempotent `INSERT ... ON CONFLICT DO NOTHING` upsert + single `earliest_receipt_at` column on `stock_quants`** — Destination/cart rows are idempotently seeded using dual partial unique indexes (`batch_id IS NULL` vs `batch_id IS NOT NULL`), all participating `stock_quants` rows are locked in one ascending canonical query `(location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC) FOR UPDATE` (preserving `location_id` first per `src/modules/AGENTS.md` and `docs/adr/0003`), and `earliest_receipt_at` updates via `LEAST` on merge and clears to `NULL` when `quantity_on_hand = 0`.
2. **Optimistic Concurrency Control (`version` column or `SERIALIZABLE` isolation) with application retry loop** — Reads without row locks and retries conflicted transactions in TypeScript.

## Decision outcome

**Chosen:** Option 1 (Idempotent upsert + canonical pessimistic `FOR UPDATE` + single `earliest_receipt_at` column). It guarantees deadlock-free execution across concurrent two-bin moves and allocations, avoids retry storms and latency spikes over Neon WebSocket connections (`p95 ≤ 250 ms`), prevents duplicate NULL-batch `Stock Quant` rows via partial unique indexes, and implements `AC-05`'s single-timestamp FIFO lineage directly on `stock_quants`.

## Consequences

**Positive**
- Zero deadlocks across concurrent multi-bin transfers and allocations when every repository helper follows the canonical sort key.
- Deterministic latency without `SERIALIZABLE` abort/retry cascades under hot-SKU contention.

**Negative**
- Concurrent writes targeting the exact same `(Bin, SKU)` wait serially for the row lock to release within the short transaction window.
- Requires strict code discipline (and unit/integration tests) to ensure every multi-quant write sorts lock keys identically before locking.

**Neutral**
- Partial unique indexes (`uq_stock_quants_key_with_batch` and `uq_stock_quants_key_without_batch`) are required in PostgreSQL 18 because standard `UNIQUE` treats `NULL` `batch_id` values as distinct unless explicitly handled.

## Links

- Spec: [[../spec.md]] (`US-02`, `US-03`, `US-04`, `US-05`, `AC-03`, `AC-05`, `AC-07`, `§6`)
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[./0002-model-stock-quants-and-directed-zero-sum-ledger-entries.md]]
