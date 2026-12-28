---
slug: sandbox-dashboards
date: 2026-12-28
triage: regression
acs: [AC-01, AC-03, AC-13, AC-16]
commit: d55e4f5
recurrence_of: none
---

# Fix: same-millisecond sandbox UUID collisions and analytics EXPLAIN planner race

## Symptom

1. **Analytics EXPLAIN failure (CI `main` Merge PR #7 run `51917652072`):** Running `pnpm test:integration` (`src/modules/analytics/analytics.integration.test.ts:314`) after PostgreSQL 18 autovacuum runs `AUTOANALYZE` on `stock_ledger_entries`, expected `EXPLAIN (ANALYZE, FORMAT JSON)` on the 10,000-row benchmark query to include `idx_stock_ledger_entries_warehouse_movement_created`, got `[]` (`Seq Scan`).
2. **Concurrent sandbox provisioning primary-key collision (reproduced locally on `pnpm test:integration`):** Running `provisionSandboxWarehouse` concurrently in the same millisecond (e.g., `sandbox.integration.test.ts` and `analytics.integration.test.ts` in parallel, or two users launching a `Sandbox Warehouse` within the same millisecond), expected independent per-warehouse entity UUIDs, got PostgreSQL `23505 duplicate key value violates unique constraint "zones_pkey"` (`Key (id)=(01a2bbf5-79c0-7000-8000-000000000005) already exists`).
3. **Repeat integration-run email collision (reproduced locally on back-to-back `pnpm test:integration`):** `analytics.integration.test.ts` and `sandbox.integration.test.ts` derived test user emails/usernames from `ownerId.slice(0, 8)` (the upper 32 bits of UUIDv7 timestamp, which only change every 65.5 seconds), failing with `uq_users_email_lower` when re-run within 65 seconds against the same database.

Scope: All concurrent `Sandbox Warehouse` provisioning requests landing in the same millisecond in production/CI (since Step 9 `sandbox-dashboards`) and CI/local integration runs after `AUTOANALYZE`.

## Root cause

1. `createDeterministicUuidFactory(warehouseId)` in `src/modules/sandbox/domain/baseline-builder.ts:274-281` extracted only `warehouseId.replaceAll("-", "").slice(0, 12)` — the 48-bit millisecond timestamp of RFC 9562 UUIDv7 — discarding all 74 random bits. Two distinct UUIDv7 warehouses created in the same millisecond produced 100% identical primary-key UUIDs for all 411 seeded entities (`zones`, `bins`, `skus`, `stock_ledger_entries`, etc.). Existing unit tests only checked determinism for a single `warehouseId`.
2. `src/modules/analytics/analytics.integration.test.ts:155-183,300-314` seeds 10,000 `stock_ledger_entries` rows all matching `warehouse_id = benchmarkWarehouseId`, `movement_kind = 'dispatch'`, and `created_at` within the last 85 days into a nearly empty CI table. Whenever PostgreSQL autovacuum completed `AUTOANALYZE` before `EXPLAIN`, the planner accurately observed ~98% table selectivity and chose `Seq Scan` over an index scan. Running `ANALYZE stock_ledger_entries` followed by a local-transaction `SET LOCAL enable_seqscan = off` for the `EXPLAIN` assertion deterministically verifies migration `0053`'s composite index eligibility while keeping the 10-client latency benchmarks above it on the unmodified default planner.
3. `analytics.integration.test.ts:62` and `sandbox.integration.test.ts:55,63,183` sliced UUIDv7's 32-bit timestamp prefix (`slice(0, 8)`) instead of the random tail (`slice(-12)`).

## The pinning test

- **Sandbox UUID collision (unit, RED → GREEN):** Added `generates disjoint deterministic entity UUIDs for distinct UUIDv7 warehouses created in the same millisecond` in `src/modules/sandbox/domain/baseline-builder.test.ts:49-80`.
  - RED before fix:
    > `AssertionError: expected [ …(411) ] to deeply equal []` (`❯ src/modules/sandbox/domain/baseline-builder.test.ts:79:28`, first colliding ID `"01a2bbf5-79c0-7000-8000-000000000005"`).
  - GREEN after mixing full `warehouseId` entropy via pure-TS FNV-1a hashes into the UUIDv7 `rand_a` / `rand_b` / node prefix bits: 0 overlapping IDs, 5/5 tests passing.
- **Analytics EXPLAIN planner race (integration, RED → GREEN):** Re-running `src/modules/analytics/analytics.integration.test.ts` with explicit `ANALYZE stock_ledger_entries` before `EXPLAIN` deterministically reproduced CI run `51917652072`:
  - RED before fix:
    > `AssertionError: expected [] to include 'idx_stock_ledger_entries_warehouse_mo…'` (`❯ src/modules/analytics/analytics.integration.test.ts:315:29`).
  - GREEN after wrapping the `EXPLAIN` check in `withTransaction` + `SET LOCAL enable_seqscan = off`: `idx_stock_ledger_entries_warehouse_movement_created` confirmed deterministically after `ANALYZE`.

## Spec patch

none — spec was right; `AC-01`, `AC-03`, `AC-13`, `AC-16`, and §6 query-plan benchmark NFRs re-verified.

## Follow-ups

- `src/modules/catalog/catalog.integration.test.ts:58` and `src/modules/inventory/inventory.integration.test.ts:87` also slice `id.slice(0, 8)` on UUIDv7 for test-user suffixes; switch them to `slice(-12)` if back-to-back local runs against a persistent database hit `uq_users_email_lower`.
- `analytics.integration.test.ts` and `sandbox.integration.test.ts` leave seeded test users in `users` on `afterAll`; consider deleting the synthetic test users after warehouse deletion for cleaner local DB hygiene.
