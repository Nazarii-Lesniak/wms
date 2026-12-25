---
status: Complete
owner: "Backend Lead"
updated_at: "2026-12-25"
feature_size: "M"
---

# Data Model Audit Report — sandbox-dashboards (2026-12-25)

> **Staging status:** All migrations are **staged** under `docs/features/sandbox-dashboards/migrations/` — **none** have been written into the live `migrations/` tree. `/sdd:implement sandbox-dashboards` promotes them (assigning real live sequence numbers in ordinal order) during the `layer: migration` task.

## 1. Staged Migration Files

| Ordinal | Staged `.up.sql` | Staged `.down.sql` | Summary |
|---|---|---|---|
| `01` | `docs/features/sandbox-dashboards/migrations/01_alter_warehouses_sandbox_lifecycle.up.sql` | `docs/features/sandbox-dashboards/migrations/01_alter_warehouses_sandbox_lifecycle.down.sql` | Add nullable `warehouses.sandbox_seeded_at TIMESTAMPTZ`, `chk_warehouses_sandbox_seeded_at`, and partial unique index `uq_warehouses_one_sandbox_per_owner` (`WHERE is_sandbox = TRUE`). |
| `02` | `docs/features/sandbox-dashboards/migrations/02_alter_auth_rate_limits_add_sandbox_analytics_scopes.up.sql` | `docs/features/sandbox-dashboards/migrations/02_alter_auth_rate_limits_add_sandbox_analytics_scopes.down.sql` | Extend `chk_auth_rate_limits_scope` with `'sandbox_reset_short'`, `'sandbox_reset_daily'`, and `'analytics_manual_refresh'` (matches `0034` pattern; `.down.sql` cleans rows in the 3 scopes before restoring the 6-scope `CHECK`). |
| `03` | `docs/features/sandbox-dashboards/migrations/03_create_analytics_composite_indexes.up.sql` | `docs/features/sandbox-dashboards/migrations/03_create_analytics_composite_indexes.down.sql` | Create 4 composite analytics indexes (`stock_ledger_entries`, `warehouse_tasks`, `bin_freeze_holds`, `outbound_orders`) justified by `sad.md` §6 and `ADR-0003`. |

## 2. Promote-Time Convention Hint

- **Detected repo convention:** Sequential 4-digit zero-padded paired raw SQL files (`migrations/NNNN_<verb>_<entity>.{up,down}.sql`) executed transactionally (`BEGIN ... COMMIT` per file) by `src/shared/db/migrate.ts` and tracked in `_schema_migrations`, mirrored in `src/shared/db/schema/*.ts`.
- **Current live tip:** `migrations/0050_create_audit_balance_view_logs.{up,down}.sql` → **next live sequence ≈ `0051`–`0053`**. `implement` assigns the actual live numbers at promote time in ordinal order (`01` → `02` → `03`).

## 3. Convention Adherence & Notable Runner Constraint

- **Transactional index creation (runner corroboration):** `src/shared/db/migrate.ts:64-70` wraps every `.up.sql` and `.down.sql` inside `BEGIN ... COMMIT`. PostgreSQL forbids `CREATE INDEX CONCURRENTLY` inside a transaction block. Following all 50 live migrations, staged pairs `01` and `03` use `CREATE [UNIQUE] INDEX IF NOT EXISTS` and `DROP INDEX IF EXISTS`. For the current Free-tier dataset envelope (`≤ 10,000` rows per warehouse), share-lock duration during deploy is milliseconds.
- **No breaking changes / zero-downtime decomposition:** Zero `NOT NULL` additions on existing tables, zero column renames, and zero column drops. `warehouses.sandbox_seeded_at` is nullable with `CHECK (is_sandbox = TRUE OR sandbox_seeded_at IS NULL)`, allowing pre-Step-9 sandboxes to age-evaluate safely via `COALESCE(sandbox_seeded_at, created_at)` without a blocking backfill.
- **Architecture vs. repo divergence:** None. `docs/architecture-map.md` (`reflects_commit: 645d1cb`) predates migrations `0002`–`0050` (already noted in `sad.md` §11), while live `migrations/` and `src/shared/db/schema/` corroborate every table, column, and constraint name used.

## 4. Drift Detection Findings

- **New modules (`src/modules/sandbox`, `src/modules/analytics`):** Both are still scaffolded barrels (`index.ts` only); zero domain-vs-DDL drift.
- **Live schema vs. Drizzle (`src/shared/db/schema/`):** Zero drift between live migrations `0001`–`0050` and existing Drizzle tables touched by this feature (`warehouses`, `warehouse_memberships`, `warehouse_invitations`, `auth_rate_limits`, `stock_ledger_entries`, `warehouse_tasks`, `bin_freeze_holds`, `outbound_orders`, `audit_balance_view_logs`). No `_drift/` fix migrations required.
- **Promote-time Drizzle mirror checklist (for `implement`):**
  1. `src/shared/db/schema/warehouses.ts` — add `sandboxSeededAt`, `chk_warehouses_sandbox_seeded_at`, and `uq_warehouses_one_sandbox_per_owner`.
  2. `src/shared/db/schema/auth.ts` — add `'sandbox_reset_short'`, `'sandbox_reset_daily'`, `'analytics_manual_refresh'` to `chk_auth_rate_limits_scope`.
  3. `src/shared/db/schema/{inventory,tasks,topology,outbound}.ts` — declare the 4 composite indexes from staged migration `03`.

## 5. Mandatory Self-Check Summary

| Check | Result | Evidence |
|---|---|---|
| 1. Naming matches repo convention | **PASS** | Non-abbreviated `snake_case`, `uq_*` / `idx_*` / `chk_*` prefixes matching `migrations/0001`–`0050`. |
| 2. Down reversibility | **PASS** | 3/3 `.up.sql` pairs have symmetric `.down.sql` rollbacks (5/5 `CREATE [UNIQUE] INDEX` matched by `DROP INDEX IF EXISTS`; `ADD COLUMN` matched by `DROP COLUMN IF EXISTS`; `CHECK` constraints dropped/restored cleanly). |
| 3. FK indexes | **PASS** | Zero new FK columns introduced; existing FKs (`warehouses.owner_id`, `audit_balance_view_logs.user_id`) remain indexed. |
| 4. Convention adherence & staging guard | **PASS** | Zero writes to live `migrations/`, zero `CONCURRENTLY` inside transactional runner, zero PII (`example.test` only), valid Mermaid `erDiagram` (`BLOCKS=1 ERRORS=0`), zero `<!-- TBD -->` markers. |

## 6. Open `<!-- TBD -->` Items

None in `data-model.md`. Downstream product/copy/cooldown defaults remain tracked in `docs/features/sandbox-dashboards/spec.md` §8 (cooldown numbers due before `sdd:api`, age-nudge threshold before `sdd:screens`, bilingual copy before `sdd:implement`).

## 7. Next Stage

Proceed to `/sdd:api sandbox-dashboards` (OpenAPI 3.1 contract derivation + drift/sync report).
