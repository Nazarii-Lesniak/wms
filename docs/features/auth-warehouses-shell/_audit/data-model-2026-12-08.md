---
status: Approved
owner: "Nazarii Lesniak"
updated_at: "2026-12-08"
feature_size: "M"
---

# Data Model Audit Report — auth-warehouses-shell (2026-12-08)

> **Staging notice:** Migrations are **staged** under `docs/features/auth-warehouses-shell/migrations/` — **not** yet in the live `migrations/` tree. `/sdd:implement auth-warehouses-shell` promotes them (assigning live 4-digit sequence numbers) when the `layer: migration` task runs.

## Staged migrations

| Ordinal | Forward (`.up.sql`) | Rollback (`.down.sql`) | Scope |
|---|---|---|---|
| `01` | `docs/features/auth-warehouses-shell/migrations/01_create_auth_core.up.sql` | `docs/features/auth-warehouses-shell/migrations/01_create_auth_core.down.sql` | `users`, `sessions`, `accounts`, `verifications` + 6 indexes |
| `02` | `docs/features/auth-warehouses-shell/migrations/02_create_auth_rate_limits.up.sql` | `docs/features/auth-warehouses-shell/migrations/02_create_auth_rate_limits.down.sql` | `auth_rate_limits` + `idx_auth_rate_limits_expires_at` |
| `03` | `docs/features/auth-warehouses-shell/migrations/03_create_warehouses.up.sql` | `docs/features/auth-warehouses-shell/migrations/03_create_warehouses.down.sql` | `warehouses` + `idx_warehouses_owner_id` |
| `04` | `docs/features/auth-warehouses-shell/migrations/04_create_warehouse_memberships.up.sql` | `docs/features/auth-warehouses-shell/migrations/04_create_warehouse_memberships.down.sql` | `warehouse_memberships` + `idx_warehouse_memberships_user_id` |
| `05` | `docs/features/auth-warehouses-shell/migrations/05_create_warehouse_invitations.up.sql` | `docs/features/auth-warehouses-shell/migrations/05_create_warehouse_invitations.down.sql` | `warehouse_invitations` + 3 indexes |
| `06` | `docs/features/auth-warehouses-shell/migrations/06_add_users_last_visited_warehouse_fk.up.sql` | `docs/features/auth-warehouses-shell/migrations/06_add_users_last_visited_warehouse_fk.down.sql` | `fk_users_last_visited_warehouse` (`ON DELETE SET NULL`) + `idx_users_last_visited_warehouse_id` |

## Promote-time convention hint

- Live `migrations/` currently holds only `0001_init_foundation.{up,down}.sql` (sequential 4-digit zero-padded naming `NNNN_<verb>_<entity>.{up,down}.sql`, tracked in `_schema_migrations` by `src/shared/db/migrate.ts`).
- **Next live sequence numbers at promotion time:** approximately `0002`–`0007` (exact numbers assigned by `/sdd:implement` at promotion in ordinal order `01` → `06` in case another feature promotes first).
- Each `.up.sql` and `.down.sql` file is wrapped in `BEGIN`/`COMMIT` by `src/shared/db/migrate.ts`; all 6 staged pairs contain only transaction-safe DDL (zero `CONCURRENTLY` clauses).

## 4-Mandatory Self-Check

| Check | Result | Evidence |
|---|---|---|
| 1. Naming adherence | **PASS** | Non-abbreviated `snake_case` across all 8 tables, columns, constraints, and indexes (`AGENTS.md`, `migrations/0001_init_foundation.up.sql`). |
| 2. Down reversibility | **PASS** | Every `CREATE TABLE` has a matching `DROP TABLE IF EXISTS`, every `CREATE [UNIQUE] INDEX` has a `DROP INDEX IF EXISTS`, and `fk_users_last_visited_warehouse` has `DROP CONSTRAINT IF EXISTS` in strict reverse dependency order (`06` → `01`). |
| 3. FK index coverage | **PASS** | All 9 foreign-key columns (`sessions.user_id`, `accounts.user_id`, `warehouses.owner_id`, `warehouse_memberships.warehouse_id`, `warehouse_memberships.user_id`, `warehouse_invitations.warehouse_id`, `warehouse_invitations.created_by_user_id`, `warehouse_invitations.redeemed_by_user_id`, `users.last_visited_warehouse_id`) are indexed (either dedicated index or leading column of a `UNIQUE` index). |
| 4. Repo convention adherence | **PASS** | Matches PostgreSQL 18 + Drizzle ORM + UUIDv7 PKs + `TIMESTAMPTZ NOT NULL DEFAULT NOW()` + declarative `CHECK` constraints + zero business-logic triggers (`docs/adr/0003`, `docs/architecture-map.md`, `sad.md` §4–§8). |

## Drift detection

- Checked `src/modules/auth/` and `src/modules/warehouses/`: both modules are still scaffolded barrels (`export const ..._MODULE_NAME`) with zero domain entities or Drizzle schemas materialized yet (`src/shared/db/schema/index.ts` contains only `_schema_migrations` and `system_foundation_markers`).
- **Result:** `0` drift findings (greenfield feature schema; Drizzle schemas under `src/shared/db/schema/` will be materialized alongside migration promotion in `/sdd:implement auth-warehouses-shell`).

## Resolved & Remaining TBDs

- **Resolved (`spec.md` §8 #1):** Default `Pending Invitation` expiry locked at **7 days (168 hours)**; expired invitations remain in `warehouse_invitations` history (computed dynamically via `status = 'pending' AND expires_at <= NOW()`) consuming **0 `Seat`s**.
- **Breaking-change decompositions:** None (greenfield tables; `06_add_users_last_visited_warehouse_fk` separates the cross-aggregate `users → warehouses` FK cleanly after `warehouses` exists).
- **Remaining `<!-- TBD -->` markers in `data-model.md`:** `0`.

## Next stage

- Run `/sdd:api auth-warehouses-shell` to derive the OpenAPI 3.1 / Server Action & HTTP contract from `data-model.md`, `sad.md` §6, and `spec.md` §5.
