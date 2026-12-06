---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: []
updated_at: "2026-12-06"
feature_size: "N/A"
ticket: "repo-foundation"
---

# 0003 — Enforce PostgreSQL 18 ACID Inventory Integrity via Dual-Driver WebSocket Transactions, Deterministic Row-Lock Ordering, UUIDv7 Keys, and Paired SQL Migrations

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Nazarii Lesniak (Owner / Architect)

## Context

The core technical proof of this WMS is concurrency-safe inventory integrity: three stock counters (`quantity_on_hand`, `quantity_allocated`, `quantity_expected`), an immutable zero-sum double-entry `stock_ledger`, simultaneous multi-worker task claiming, FEFO/FIFO reservation under contention, and strict multi-tenant `warehouse_id` isolation — running identically on local Docker PostgreSQL 18.7 and Neon Free PostgreSQL 18 in production.

## Decision drivers

- **Interactive transactional row locking on Neon Free** (`docs/idea-brief.md` §5): Must support `SELECT ... FOR UPDATE` and `FOR UPDATE SKIP LOCKED` across multi-statement transactions; stateless `neon-http` breaks interactive transactions.
- **Zero-discrepancy double-entry stock accounting** (`docs/idea-brief.md` §2, §5): Every stock movement must reconcile to zero across physical and virtual transit locations (`cart_user_<id>`, `external_supplier`, `shipped`, `lost_and_found`).
- **Multi-tenant row isolation in one `$0` database** (`docs/idea-brief.md` §5): Strict `warehouse_id` scoping on every domain table, plus safe owner-only Danger Zone cascade deletion.
- **Reversible migrations compatible with SDD `data-model` and `scaffold`** (`docs/features/_scaffold/tasks.json` S3 DoD): The migration tool must both apply and revert cleanly, and promote staged `.up.sql` + `.down.sql` pairs without journal merge conflicts.

## Considered options

1. **Dual-driver Drizzle ORM 0.45+ (`node-postgres` `pg.Pool` locally + `@neondatabase/serverless` WebSocket `Pool` on Neon, forbidding `neon-http`) + deterministic `FOR UPDATE` lock ordering + DB `CHECK` constraints (zero business-logic triggers/SPs) + app-generated UUIDv7 PKs + paired SQL migrations (`migrations/NNNN_<verb>_<entity>.up.sql` & `.down.sql`) run by a transactional TS runner (with `drizzle-kit` 0.31+ as dev diff helper)** — Identical interactive transactions in dev and prod, deadlock-free lock order, hard DB safety net for non-negative counters, and true apply + revert migrations.
2. **Drizzle ORM over `neon-http` stateless driver + `drizzle-kit migrate` forward-only journal** — Fails core requirement: `neon-http` only supports non-interactive batching (no `SELECT ... FOR UPDATE` read-then-decide transactions), and `drizzle-kit migrate` lacks native `.down.sql` rollbacks.
3. **PostgreSQL stored procedures / triggers updating `stock_quants` automatically on `stock_ledger` insert** — Splits business logic between TypeScript and PL/pgSQL, obscures state-machine error codes, and makes pure unit testing harder.

## Decision outcome

**Chosen:** Option 1. A unified `withTransaction(async (tx) => ...)` wrapper backed by `pg.Pool` (local Docker PG 18) and `@neondatabase/serverless` WebSocket `Pool` (Neon PG 18) guarantees real interactive row locking everywhere while banning `drizzle-orm/neon-http` via Biome. Deterministic lock ordering prevents deadlocks under concurrent picking/allocation; PostgreSQL `CHECK` constraints backstop TypeScript domain logic without hiding business rules in triggers; app-generated UUIDv7 keys keep B-tree indexes sequential; and paired `.up.sql`/`.down.sql` files give clean reversible migrations.

## Consequences

**Positive**
- Concurrent task claiming (`FOR UPDATE SKIP LOCKED`) and concurrent stock allocation (`ORDER BY location_id ASC, sku_id ASC, batch_id ASC NULLS FIRST FOR UPDATE`) are provably race-free and deadlock-free, verifiable in real Docker Postgres 18 integration tests.
- Every physical stock change atomically inserts balanced `stock_ledger` rows and updates `stock_quants` in one `tx`, backstopped by Postgres `CHECK` constraints (`quantity_on_hand >= 0`, `quantity_allocated >= 0`, `quantity_expected >= 0`, and `quantity_allocated <= quantity_on_hand` on physical bins).
- Paired `.up.sql`/`.down.sql` migrations promote directly from `/sdd:data-model` with zero `_journal.json` merge conflicts and satisfy full up/down rollback verification in CI.
- Mandatory `warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE` and explicit `warehouseId` repository parameters prevent cross-tenant leakage.

**Negative**
- Developers must keep Drizzle TypeScript schemas (`src/shared/db/schema/`) synchronized with SQL migration files (mitigated by `drizzle-kit` diff checks and real Postgres integration tests in CI).
- Neon WebSocket pooled connections add slight cold-start latency (~200–500 ms) after Neon Free's 5-minute scale-to-zero suspend.
- Holding a transaction open during external I/O (Google OAuth, UploadThing) would exhaust pool slots and must be strictly forbidden by convention and code review.

**Neutral**
- PostgreSQL 18 includes native `uuidv7()`, but IDs are generated in TypeScript (`src/shared/ids/`) before `INSERT` so domain entities carry stable IDs prior to persistence and unit tests need no database.
- `drizzle-kit` `0.31+` remains installed as a development utility for schema introspection and SQL drafting, while runtime migration apply/revert uses the repo's transactional SQL runner against `_schema_migrations`.

## Links

- Brief: [idea-brief.md](../idea-brief.md)
- Architecture Map: [architecture-map.md](../architecture-map.md)
- Related ADRs: [0001-core-web-stack-biome-and-zero-budget-infra.md](./0001-core-web-stack-biome-and-zero-budget-infra.md), [0002-modular-domain-monolith-and-biome-layer-boundaries.md](./0002-modular-domain-monolith-and-biome-layer-boundaries.md)
