---
status: Passed
owner: "Nazarii Lesniak"
updated_at: "2026-12-09"
feature_size: "M"
---

# Data-Model Audit Report — warehouse-topology (2026-12-09)

> **Staging notice:** Migrations are staged — not yet in the live `migrations/` tree; `implement` promotes them when executing the `layer: migration` task.

## Staged migrations

| Ordinal | Up file | Down file | Entity / Scope |
|---|---|---|---|
| `01` | `docs/features/warehouse-topology/migrations/01_create_zones.up.sql` | `docs/features/warehouse-topology/migrations/01_create_zones.down.sql` | `zones` table + tenant-safe composite unique & `CHECK` constraints |
| `02` | `docs/features/warehouse-topology/migrations/02_create_bins.up.sql` | `docs/features/warehouse-topology/migrations/02_create_bins.down.sql` | `bins` table + composite FK to `zones` + 3 query-justified indexes |
| `03` | `docs/features/warehouse-topology/migrations/03_create_bin_freeze_events.up.sql` | `docs/features/warehouse-topology/migrations/03_create_bin_freeze_events.down.sql` | Append-only `bin_freeze_events` table + composite FK to `bins` + 2 indexes |
| `04` | `docs/features/warehouse-topology/migrations/04_create_topology_bulk_rate_limit_events.up.sql` | `docs/features/warehouse-topology/migrations/04_create_topology_bulk_rate_limit_events.down.sql` | Sliding-window `topology_bulk_rate_limit_events` table + 1 index |

## Promote-time convention hint

- **Migration runner:** `src/shared/db/migrate.ts` (`pnpm db:migrate`, `pnpm db:rollback`, `pnpm db:status`), executing each `.up.sql` / `.down.sql` file inside a single `BEGIN ... COMMIT` transaction and recording versions in `_schema_migrations`.
- **Naming convention:** Sequential 4-digit prefix `migrations/NNNN_<verb>_<entity>.{up,down}.sql`.
- **Live tree state at audit time:** `0001`–`0008` present (`8` pairs); **next ≈ `0009`** (`0009`–`0012` if promoted next, though `implement` assigns the real sequence numbers at promotion in ordinal order because another parallel Wave 3 feature such as `catalog` may promote first).
- **Drizzle mirror reminder for `implement`:** Add matching Drizzle table definitions in `src/shared/db/schema/topology.ts` and re-export from `src/shared/db/schema/index.ts`.

## Mandatory self-checks (4/4 PASS)

| Check | Result | Evidence |
|---|---|---|
| 1. Naming matches repo convention | **PASS** | Non-abbreviated `snake_case` tables/columns; `uq_`, `idx_`, `chk_`, `fk_` prefixes matching `migrations/0001`–`0008` (`AGENTS.md`, `docs/architecture-map.md`). |
| 2. Down reversibility | **PASS** | Every `CREATE TABLE IF NOT EXISTS` has a matching `DROP TABLE IF EXISTS`; every `CREATE INDEX IF NOT EXISTS` has a matching `DROP INDEX IF EXISTS` ordered before `DROP TABLE`. |
| 3. FK index coverage | **PASS** | All 7 foreign-key references (`zones.warehouse_id`, `bins.warehouse_id`, `bins.(warehouse_id, zone_id)`, `bin_freeze_events.warehouse_id`, `bin_freeze_events.(warehouse_id, bin_id)`, `bin_freeze_events.actor_user_id`, `topology_bulk_rate_limit_events.user_id`) are backed by a leading-column unique or B-tree index. |
| 4. Convention adherence & staging guard | **PASS** | App-generated UUIDv7 PKs, `TIMESTAMPTZ NOT NULL DEFAULT NOW()`, declarative PostgreSQL `CHECK` constraints, zero triggers/SPs, zero PII, `ER_MERMAID_CHECK_PASS`, and `0` files written into live `migrations/`. |

## Convention deviations

- **None.** All schema choices follow `docs/architecture-map.md`, `docs/adr/0003`, `sad.md`, `ADR-0002`, `ADR-0005`, and live migrations `0001`–`0008`.
- **Intentional FK cascade note:** Composite tenant-safe FKs (`fk_bins_warehouse_zone` and `fk_bin_freeze_events_warehouse_bin`) use `ON DELETE CASCADE` so `Danger Zone` warehouse deletion (`DELETE FROM warehouses`) never trips a cross-table `RESTRICT` cascade race, while `AC-02` (populated-Zone delete block) and `AC-09` (historically frozen Bin hard-delete block) are enforced transactionally under row locks with typed `AppError` responses.

## Drift findings

- **0 drift findings.** `src/modules/topology/` currently contains only the scaffolded barrel `index.ts` (`export {};`), and `src/shared/db/schema/` contains no `topology.ts` table definitions yet. No `_drift/` fix migrations needed.

## Breaking-change decompositions

- **None.** All four tables (`zones`, `bins`, `bin_freeze_events`, `topology_bulk_rate_limit_events`) are net-new tables; no existing tables are altered.

## Open `<!-- TBD -->` items

- **None.** Open Question #1 (`spec.md` §8 / `sad.md` §11) was resolved in this pass: Free `Custom Warehouse`s enforce active-Bin quota only (`100` active Bins; `200` on `Sandbox Warehouse`) with no separate inactive archived-Bin ceiling.

## Next stage

- `/sdd:api warehouse-topology`
