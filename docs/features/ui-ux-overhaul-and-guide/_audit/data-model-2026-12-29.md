---
status: Complete
owner: "Nazarii Lesniak"
updated_at: "2026-12-29"
feature_size: "L"
---

# Data-Model Audit Report — ui-ux-overhaul-and-guide

## Staged migrations

> **Status:** Migrations are **staged** under `docs/features/ui-ux-overhaul-and-guide/migrations/` — **not** yet written into the repo's live `migrations/` tree. `/sdd:implement` promotes them when the `layer: migration` task executes.

| Staged file | Action | Promote-time hint |
|---|---|---|
| `docs/features/ui-ux-overhaul-and-guide/migrations/01_drop_warehouses_timezone.up.sql` | `ALTER TABLE warehouses DROP COLUMN IF EXISTS timezone;` | Sequential 4-digit prefix (`migrations/NNNN_<verb>_<entity>.up.sql`), next ≈ `0054_drop_warehouses_timezone.up.sql` (live `migrations/` currently ends at `0053_create_analytics_composite_indexes`). `/sdd:implement` assigns the final sequence number at promotion. |
| `docs/features/ui-ux-overhaul-and-guide/migrations/01_drop_warehouses_timezone.down.sql` | `ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS timezone VARCHAR(64) NOT NULL DEFAULT 'UTC';` | Paired rollback file (`0054_drop_warehouses_timezone.down.sql`) guaranteeing `100%` transactional `db:migrate -> db:rollback -> db:migrate` round-trip. |

## Breaking-change & deployment note

- **Chosen strategy (owner-confirmed):** Single staged contract migration (`01_drop_warehouses_timezone.{up,down}.sql`) instead of a 2-deploy expand/contract split, matching the solo-owned Vercel Free + Neon Free deployment model (`spec.md` §8, `ADR-0003`).
- **Deploy order:** Verify existing production `warehouses` rows (confirming no tenant relies on a non-UTC value), deploy the application build with all `timezone` reads/writes removed across the 7 modules, and execute `pnpm db:migrate`.
- **Rollback caveat:** `.down.sql` cleanly restores the `timezone` column with `VARCHAR(64) NOT NULL DEFAULT 'UTC'`, but previously stored per-row custom timezone strings are irreversibly dropped once `.up.sql` runs (explicitly accepted in `ADR-0003`).

## Drift detection (planned schema vs live Drizzle schema & domain layer)

Comparing the target `data-model.md` against the current codebase at HEAD (`1db8cad`) surfaces the **expected pre-implementation delta** (all to be resolved during `/sdd:implement`, zero unintended drift):

| Finding | Location | Kind | Action during `/sdd:implement` |
|---|---|---|---|
| `warehouses.timezone` still present in Drizzle schema | `src/shared/db/schema/warehouses.ts:26` | `column-to-remove` | Remove `timezone` column definition when promoting `01_drop_warehouses_timezone.{up,down}.sql` |
| `timezone` referenced across 7 domain modules | `src/modules/{warehouses,inbound,inventory,outbound,audit,analytics,sandbox}/**` | `field-to-remove` | Remove `timezone` from DTOs/ports/queries/UI and standardize calendar-day & `YYYY-MM-DD` batch-expiry helpers to UTC (`ADR-0003`) |
| `timezone` present in ~50 test fixtures | `src/modules/**/*.test.ts`, `src/shared/labels/label-print-dialog.test.tsx` | `fixture-to-update` | Remove `timezone` field from test fixtures and assert UTC boundary behavior |

All unchanged tables (`users`, `sessions`, `accounts`, `warehouse_memberships`, `zones`, `bins`) match `src/shared/db/schema/{auth,warehouses,topology}.ts` with **0 unexpected drift**.

## Mandatory 4-point self-check

1. **Naming matches repo convention:** PASS — non-abbreviated `snake_case` SQL (`warehouses`, `timezone`), 4-digit sequential paired `.up.sql` / `.down.sql` naming (`<verb>_<entity>`).
2. **Down reversibility:** PASS — `DROP COLUMN IF EXISTS timezone` is paired with `ADD COLUMN IF NOT EXISTS timezone VARCHAR(64) NOT NULL DEFAULT 'UTC'`.
3. **FK indexes:** PASS — every FK column referenced by this feature (`warehouses.owner_id`, `warehouse_memberships.user_id`/`warehouse_id`, `sessions.user_id`, `accounts.user_id`, `zones.warehouse_id`, `bins.warehouse_id`/`zone_id`) is backed by an existing PostgreSQL index; zero redundant indexes added.
4. **Convention adherence:** PASS — follows PostgreSQL 18 + Drizzle ORM + `src/shared/db/migrate.ts` transactional paired SQL conventions (`docs/architecture-map.md`, `docs/adr/0003`), idempotent `IF EXISTS`/`IF NOT EXISTS` DDL, zero `<!-- TBD -->` markers, zero PII in seeds (`example.test` only).

## Next stage

Run `/sdd:api ui-ux-overhaul-and-guide` to derive the API/action contract and sync report against `data-model.md` and `sad.md` §6.
