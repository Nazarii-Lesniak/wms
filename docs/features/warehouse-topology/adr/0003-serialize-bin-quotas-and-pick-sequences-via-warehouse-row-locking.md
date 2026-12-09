---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-09"
feature_size: "M"
ticket: "warehouse-topology"
---

# 0003 — Serialize Active-Bin Quotas and Pick Sequences via Warehouse-Row Locking

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** Nazarii Lesniak (Owner / Architect)

## Context

`warehouse-topology` enforces hard per-warehouse active-Bin limits (`100` active Bins on Free `Custom Warehouse`, `200` active Bins on `Sandbox Warehouse`), deterministic `(warehouse max Pick Sequence, or 0) + 10` auto-assignment across single-Bin creation and up-to-100-Bin Bulk Bin Generator batches, and atomic populated-Zone immutability/deletion guards (`AC-02`, `AC-03`, `AC-05`, `AC-06`, `AC-08`, `AC-09`). Concurrent requests targeting the same warehouse must never breach quotas, assign colliding addresses, or race with Step 2's `Danger Zone` warehouse deletion.

## Decision drivers

- **Zero quota breaches & zero address duplicates under concurrency** (`spec.md` §6 NFR, QG-1): Must pass CI integration concurrency tests with `0` active-Bin quota breaches (`> 100` Custom, `> 200` Sandbox) and `0` duplicate canonical addresses.
- **Bulk generation latency budget** (`spec.md` §6 NFR): `p95 <= 800 ms` for Bulk Bin Generator (up to 100 Bins) and `p95 <= 250 ms` for single Zone/Bin writes.
- **Mandatory lock hierarchy & transactional Neon WebSocket pool** (`src/modules/AGENTS.md`, `docs/adr/0003`): Must lock in strict order `warehouses -> documents -> tasks -> locations/bins -> stock_quants -> stock_ledger` inside `withTransaction()`.
- **Consistency with Step 2 quota locking** (`docs/features/auth-warehouses-shell/sad.md` ADR-0004): Step 2 already locks the `warehouses` row with `FOR UPDATE` to serialize the 5-`Seat` Free quota.

## Considered options

1. **Pessimistic `warehouses` row locking (`SELECT id, is_sandbox FROM warehouses WHERE id = $1 FOR UPDATE`) via a new public `warehouses` facade helper `lockWarehouseForUpdate(tx, warehouseId)` inside `withTransaction()`** — Serializes all quota-affecting and populated-Zone mutations per warehouse at the top of the lock hierarchy, returns live `isSandbox`, prevents races with `Danger Zone` deletion, and needs zero retry loops.
2. **PostgreSQL `SERIALIZABLE` transaction isolation with application-layer retry loop on SQLSTATE `40001`** — Avoids extending `warehouses` facade and explicit row locks, but triggers SSI serialization aborts on concurrent 100-Bin bulk inserts requiring retry loops that threaten `p95 <= 800 ms` latency and can false-positive on adjacent B-tree pages.
3. **PostgreSQL transaction-scoped advisory locks (`pg_advisory_xact_lock(hashtext(warehouse_id))`)** — Serializes topology writes per warehouse without touching `warehouses` facade or blocking staff-Seat mutations, but sits outside the documented `AGENTS.md` table lock hierarchy and does not serialize cleanly against `Danger Zone` warehouse deletion.

## Decision outcome

**Chosen:** Option 1 (Warehouse-row pessimistic locking via `warehouses.lockWarehouseForUpdate(tx, warehouseId)`). It directly follows the repository's `warehouses -> ... -> locations/bins` lock order and Step 2's proven 5-Seat locking pattern, eliminates retry complexity under bulk inserts, gives exact live `isSandbox` discrimination (`100` vs `200` cap) inside the transaction, and serializes safely against concurrent `Danger Zone` deletion.

## Consequences

**Positive**
- Provably race-free active-Bin counting (`<= 100` Custom / `<= 200` Sandbox) and deterministic `MAX(pick_sequence) + 10` calculation in a single database transaction.
- Atomic populated-Zone immutability and empty-Zone deletion checks cannot race with concurrent Bin creation in the same Zone.
- Strict adherence to `src/modules/AGENTS.md` lock ordering prevents deadlocks with Step 2 (`warehouses`) and future Steps 5–7 (`tasks`/`inventory`).
- `topology` never imports or queries `warehouses` table directly, preserving module encapsulation via the `warehouses` facade.

**Negative**
- Adds one focused public helper (`lockWarehouseForUpdate(tx, warehouseId)`) to `src/modules/warehouses/index.ts`.
- Concurrent topology mutations and staff-Seat mutations targeting the *same* warehouse queue behind the `warehouses` row lock (negligible contention for small manual-rack teams at `>= 20 req/s` across tenants).

**Neutral**
- Single-Bin `Soft Freeze` / unblock (`US-05`) and unfrozen mutable-attribute edits (`US-02`) do not change active-Bin count or Zone population and lock only the target `bins` row (`SELECT ... FOR UPDATE`), keeping supervisor freeze operations unblocked by bulk generation on other aisles unless lock order requires `warehouses` first.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0002-model-physical-topology-as-dedicated-zones-bins-and-append-only-freeze-events]], `docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md`
