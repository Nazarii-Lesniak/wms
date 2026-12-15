---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead"]
updated_at: "2026-12-15"
feature_size: "M"
ticket: "roadmap-step-6-inbound-receiving"
---

# 0003 — Orchestrate cross-module writes in a single database transaction

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Nazarii Lesniak, Architect

## Context

Dock receipt confirmation (`inbound`) must atomically: acquire `lockWarehouseForUpdate`, validate and lock the `ASN`, ensure or create a `Batch` (`catalog`), post the stock receipt and commit expected putaway stock (`inventory`), and spawn a `Putaway Task` (`tasks`). Similarly, `Quarantine Disposition` must atomically execute `Release to Good` (converting `Quality Status` to `good` in the same `Quarantine` `Bin` and spawning a `Putaway Task`), `Write-off / Scrap` (`bin -> lost_and_found`), or `Return to Supplier` (`bin -> external_supplier`). Brownfield inspection identified four required `inventory` extensions (`convertQualityStatusInTx` backed by a new `quality_conversion` `movement_kind` on `stock_ledger_entries` so same-bin quality transitions remain immutable and zero-sum without violating `chk_stock_ledger_entries_distinct_endpoints`; `returnToSupplierInTx`; `writeOffToLostAndFoundInTx`; and `static`-bin + zone-type validation inside `postVirtualLocationTransferInTx`) plus `catalog.ensureOrCreateBatchInTx`.

## Decision drivers

- Spec §6 NFR: 0 duplicate receipt postings, 0 orphaned expected commitments, and 0 negative virtual-cart balances.
- Spec §6 NFR: p95 ≤ 300 ms for receipt confirmation, `Putaway Task` claim/completion, and `Quarantine Disposition`.
- `docs/adr/0002` & `docs/adr/0003`: single-owner inventory writes via `@/modules/inventory` facade and mandatory lock hierarchy `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`.

## Considered options

1. **Synchronous in-transaction orchestration passing `DatabaseTransaction` through public module facades** — Acquire `lockWarehouseForUpdate(tx, warehouseId)` first, extend `catalog` (`ensureOrCreateBatchInTx`) and `inventory` (`convertQualityStatusInTx`, `returnToSupplierInTx`, `writeOffToLostAndFoundInTx`, `static`-bin/zone validation), and pass `tx` from `withTransaction()` across `inbound` → `catalog` → `inventory` → `tasks`.
2. **Application-layer saga with compensating transactions across separate module calls** — Keep each module owning its own `withTransaction()` boundary (reusing existing standalone `catalog.createBatch` and `inventory.createLostAndFoundAdjustment`) and issue compensating rollback calls if a downstream step fails.

## Decision outcome

**Chosen:** Option 1 (Synchronous in-transaction orchestration). Inside a modular domain monolith backed by a single PostgreSQL 18 database, passing `DatabaseTransaction` through public facades delivers strict ACID atomicity, avoids partial-failure compensation drift (e.g., a committed receipt whose `Putaway Task` creation fails), and enforces `lockWarehouseForUpdate` first so no AB-BA lock-order inversion can occur.

## Consequences

**Positive**
- Impossible to leave an `ASN` receipt confirmed without its matching `Stock Ledger` entry, `expected_commitments` row, or `Putaway Task`.
- Respects Biome's single-owner inventory boundary (`@/shared/db/schema/inventory` remains private to `inventory/infrastructure`).

**Negative**
- Slightly widens transaction duration by combining 3–4 module writes into one `withTransaction()` block (kept well within p95 ≤ 300 ms by zero external HTTP calls inside transactions).
- Requires adding targeted `*InTx` facade exports to `src/modules/catalog/index.ts` and `src/modules/inventory/index.ts`.

**Neutral**
- Strict lock ordering (`warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`) must be verified by integration concurrency tests.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0004-claim-putaway-tasks-with-skip-locked-and-partial-unique-index]], [[0007-compose-cross-module-ioc-ports-in-instrumentation-root]]
