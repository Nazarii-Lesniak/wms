---
status: Passed
owner: "Nazarii Lesniak"
updated_at: "2026-12-13"
feature_size: "M"
---

# Data-Model Audit Report — sku-catalog-partners (2026-12-13)

> **Staging notice:** Migrations are staged — not yet in the live `migrations/` tree; `implement` promotes them when executing the `layer: migration` task.

## Staged migrations

| Ordinal | Up file | Down file | Entity / Scope |
|---|---|---|---|
| `01` | `docs/features/sku-catalog-partners/migrations/01_create_sku_categories.up.sql` | `docs/features/sku-catalog-partners/migrations/01_create_sku_categories.down.sql` | `sku_categories` table + case-insensitive unique `(warehouse_id, lower(name))` index |
| `02` | `docs/features/sku-catalog-partners/migrations/02_create_skus.up.sql` | `docs/features/sku-catalog-partners/migrations/02_create_skus.down.sql` | `skus` table + `Base UoM` / metric / expiry `CHECK` constraints + 2 indexes |
| `03` | `docs/features/sku-catalog-partners/migrations/03_create_sku_packaging.up.sql` | `docs/features/sku-catalog-partners/migrations/03_create_sku_packaging.down.sql` | `sku_packaging` table + integer `>= 2` multiplier `CHECK` + 2 indexes |
| `04` | `docs/features/sku-catalog-partners/migrations/04_create_catalog_barcodes.up.sql` | `docs/features/sku-catalog-partners/migrations/04_create_catalog_barcodes.down.sql` | `catalog_barcodes` single-pool uniqueness registry + dual composite FKs + 2 partial unique indexes |
| `05` | `docs/features/sku-catalog-partners/migrations/05_create_batches.up.sql` | `docs/features/sku-catalog-partners/migrations/05_create_batches.down.sql` | `batches` table + materialized hold state + 2 indexes |
| `06` | `docs/features/sku-catalog-partners/migrations/06_create_batch_hold_events.up.sql` | `docs/features/sku-catalog-partners/migrations/06_create_batch_hold_events.down.sql` | Append-only `batch_hold_events` table + composite FK to `batches` + 2 indexes |
| `07` | `docs/features/sku-catalog-partners/migrations/07_create_partners.up.sql` | `docs/features/sku-catalog-partners/migrations/07_create_partners.down.sql` | `partners` unified counterparty directory + 1 index |
| `08` | `docs/features/sku-catalog-partners/migrations/08_create_upload_rate_limit_events.up.sql` | `docs/features/sku-catalog-partners/migrations/08_create_upload_rate_limit_events.down.sql` | Sliding-window `upload_rate_limit_events` table + 1 index |

## Promote-time convention hint

- **Migration runner:** `src/shared/db/migrate.ts` (`pnpm db:migrate`, `pnpm db:rollback`, `pnpm db:status`), executing each `.up.sql` / `.down.sql` file inside a single `BEGIN ... COMMIT` transaction and recording versions in `_schema_migrations`.
- **Naming convention:** Sequential 4-digit prefix `migrations/NNNN_<verb>_<entity>.{up,down}.sql`.
- **Live tree state at audit time:** `0001`–`0012` present (`12` pairs); **next ≈ `0013`** (`0013`–`0020` if promoted next — `implement` assigns the real sequence numbers at promotion in ordinal order in case another feature promotes first).
- **Drizzle mirror reminder for `implement`:** Add matching Drizzle table definitions in `src/shared/db/schema/catalog.ts` and re-export from `src/shared/db/schema/index.ts`.

## Mandatory self-checks (4/4 PASS)

| Check | Result | Evidence |
|---|---|---|
| 1. Naming matches repo convention | **PASS** | Non-abbreviated `snake_case` tables/columns; `uq_`, `idx_`, `chk_`, `fk_` prefixes matching `migrations/0001`–`0012` (`AGENTS.md`, `docs/architecture-map.md`). |
| 2. Down reversibility | **PASS** | Every `CREATE TABLE IF NOT EXISTS` has a matching `DROP TABLE IF EXISTS`; every `CREATE INDEX IF NOT EXISTS` / `CREATE UNIQUE INDEX IF NOT EXISTS` has a matching `DROP INDEX IF EXISTS` ordered before `DROP TABLE`. |
| 3. FK index coverage | **PASS** | All 15 foreign-key references (`sku_categories.warehouse_id`, `skus.warehouse_id`, `skus.(warehouse_id, category_id)`, `sku_packaging.warehouse_id`, `sku_packaging.(warehouse_id, sku_id)`, `catalog_barcodes.warehouse_id`, `catalog_barcodes.(warehouse_id, sku_id)`, `catalog_barcodes.(warehouse_id, sku_packaging_id)`, `batches.warehouse_id`, `batches.(warehouse_id, sku_id)`, `batch_hold_events.warehouse_id`, `batch_hold_events.(warehouse_id, batch_id)`, `batch_hold_events.actor_user_id`, `partners.warehouse_id`, `upload_rate_limit_events.account_holder_id`) are backed by a leading-column unique or B-tree index. |
| 4. Convention adherence & staging guard | **PASS** | App-generated UUIDv7 PKs, `TIMESTAMPTZ NOT NULL DEFAULT NOW()`, declarative PostgreSQL `CHECK` constraints, zero triggers/SPs, zero PII (`example.test` only in fixtures), `ER_MERMAID_CHECK_PASS`, and `0` files written into live `migrations/`. |

## Convention deviations

- **None.** All schema choices follow `docs/architecture-map.md`, `docs/adr/0003`, `sad.md`, `ADR-0002`, `ADR-0004`–`0006`, and live migrations `0001`–`0012`.
- **Intentional FK cascade note:** Composite tenant-safe FKs (`fk_skus_warehouse_category`, `fk_sku_packaging_warehouse_sku`, `fk_catalog_barcodes_warehouse_sku`, `fk_catalog_barcodes_warehouse_packaging`, `fk_batches_warehouse_sku`, `fk_batch_hold_events_warehouse_batch`) use `ON DELETE CASCADE` so `Danger Zone` warehouse deletion (`DELETE FROM warehouses`) never trips a cross-table `RESTRICT` cascade race, while `AC-02` (populated category delete block), `AC-05` (SKU with children/stock/docs delete block), `AC-08` (referenced packaging delete block), and `AC-09b` (post-use batch delete block) are enforced transactionally under row locks with typed `AppError` responses.

## Drift findings

- **0 drift findings.** `src/modules/catalog/` currently contains only the scaffolded barrel `index.ts` (`CATALOG_MODULE_NAME`), and `src/shared/db/schema/` contains no `catalog.ts` table definitions yet. No `_drift/` fix migrations needed.

## Breaking-change decompositions

- **None.** All eight tables (`sku_categories`, `skus`, `sku_packaging`, `catalog_barcodes`, `batches`, `batch_hold_events`, `partners`, `upload_rate_limit_events`) are net-new tables; no existing tables are altered.

## Open `<!-- TBD -->` items

- **None.** Both `spec.md` §8 / `sad.md` §11 open questions (`due: before sdd:data-model`) were resolved with the owner in this pass:
  1. Free `Custom Warehouse`s enforce active-SKU quota only (`200` active SKUs; `500` on `Sandbox Warehouse`) with no separate inactive archived-SKU ceiling.
  2. Barcodes in `catalog_barcodes` remain permanently reserved across both active and inactive `SKU` and `SKU Packaging` records (`UNIQUE (warehouse_id, normalized_barcode)`).

## Next stage

- `/sdd:api sku-catalog-partners`
