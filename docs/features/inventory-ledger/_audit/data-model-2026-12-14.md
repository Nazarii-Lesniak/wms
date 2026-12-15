---
status: Passed
date: "2026-12-14"
feature: "inventory-ledger"
feature_size: "L"
---

# Data-Model Audit Report — inventory-ledger

> **Staging notice:** Migrations are **staged** under `docs/features/inventory-ledger/migrations/` — **nothing was written into the live `migrations/` tree.** `implement` promotes these staged pairs into `migrations/` (and mirrors them in `src/shared/db/schema/inventory.ts`) when the feature is built.

## Staged Migration Pairs

| Ordinal | Staged files | Target entity | Promote-time hint |
|---|---|---|---|
| `01` | `docs/features/inventory-ledger/migrations/01_create_putaway_rules.{up,down}.sql` | `putaway_rules` | Sequential `0021_create_putaway_rules.{up,down}.sql` |
| `02` | `docs/features/inventory-ledger/migrations/02_create_stock_quants.{up,down}.sql` | `stock_quants` | Sequential `0022_create_stock_quants.{up,down}.sql` |
| `03` | `docs/features/inventory-ledger/migrations/03_create_stock_ledger_entries.{up,down}.sql` | `stock_ledger_entries` | Sequential `0023_create_stock_ledger_entries.{up,down}.sql` |
| `04` | `docs/features/inventory-ledger/migrations/04_create_expected_commitments.{up,down}.sql` | `expected_commitments` | Sequential `0024_create_expected_commitments.{up,down}.sql` |
| `05` | `docs/features/inventory-ledger/migrations/05_create_inventory_write_rate_limit_events.{up,down}.sql` | `inventory_write_rate_limit_events` | Sequential `0025_create_inventory_write_rate_limit_events.{up,down}.sql` |

**Promote-time convention hint:** Repository `migrations/` uses 4-digit zero-padded sequential prefixes (`0001`..`0020` currently live; `0020_create_upload_rate_limit_events` is the latest). Next available at promotion time is `0021`..`0025` (exact numbers assigned by `implement` at promote time).

## Self-Check Results (4/4 Passed)

1. **Naming convention:** PASS — non-abbreviated `snake_case` SQL columns (`quantity_on_hand`, `quantity_allocated`, `quantity_expected`, `location_id`, `location_type`, `actor_user_id`), `uq_*`, `fk_*`, `chk_*`, `idx_*` matching `migrations/0001..0020`.
2. **Down reversibility:** PASS — every `CREATE TABLE` and `CREATE [UNIQUE] INDEX` in `01..05.up.sql` has a matching `DROP INDEX IF EXISTS` / `DROP TABLE IF EXISTS` in reverse dependency order in `01..05.down.sql`.
3. **FK indexes:** PASS — every composite and single-column foreign key (`warehouse_id`, `static_bin_id`, `sku_id`, `sku_category_id`, `target_zone_id`, `batch_id`, `putaway_rule_id`, `bin_id`, `actor_user_id`, `created_by_user_id`, `user_id`) is covered by a dedicated index or leading-column composite index.
4. **Convention adherence:** PASS — matches PostgreSQL 18 + Drizzle conventions: app-generated UUIDv7 `id UUID PRIMARY KEY`, composite tenant-scoped FKs `(warehouse_id, <ref>_id)`, named `CHECK` constraints, `TIMESTAMPTZ NOT NULL DEFAULT NOW()`, and idempotent `IF NOT EXISTS` DDL. Zero deliberate divergences.

## Drift Detection

- **Status:** Greenfield module (`src/shared/db/schema/inventory.ts` does not exist yet; `src/modules/inventory/` contains only the scaffolded barrel). Zero drift against live schema or domain structs.
- **Unresolved `<!-- TBD -->` markers:** None (`0`).
- **Next stage:** `/sdd:api inventory-ledger`.
