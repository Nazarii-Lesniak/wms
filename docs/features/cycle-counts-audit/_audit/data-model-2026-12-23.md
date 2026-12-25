---
status: Passed
owner: "Nazarii Lesniak"
updated_at: "2026-12-23"
feature: "cycle-counts-audit"
---

# Data Model Audit Report — cycle-counts-audit

> **Staging status:** Migrations are **staged** under `docs/features/cycle-counts-audit/migrations/` — **not yet in the live `migrations/` tree** (`implement` promotes them during the `layer: migration` task).

## Promote-time convention hint

- **Migration tool:** `src/shared/db/migrate.ts` (`pnpm db:migrate` / `pnpm db:rollback`, transactional paired `.up.sql` + `.down.sql` tracked in `_schema_migrations`, mirrored in `src/shared/db/schema/*.ts`).
- **Naming & numbering:** Sequential 4-digit prefix (`NNNN_<verb>_<entity>.{up,down}.sql`). Latest live migration is `0042_alter_warehouse_tasks_for_outbound.{up,down}.sql` → **next ≈ `0043`..`0050`** (`implement` assigns the real sequence numbers at promotion in ordinal order `01`..`08`, since another feature may promote first).

## Staged migration files

1. `docs/features/cycle-counts-audit/migrations/01_create_bin_freeze_holds.up.sql` + `.down.sql`
2. `docs/features/cycle-counts-audit/migrations/02_alter_warehouse_tasks_for_audit.up.sql` + `.down.sql`
3. `docs/features/cycle-counts-audit/migrations/03_create_cycle_count_campaigns.up.sql` + `.down.sql`
4. `docs/features/cycle-counts-audit/migrations/04_create_discrepancy_adjustments.up.sql` + `.down.sql`
5. `docs/features/cycle-counts-audit/migrations/05_create_cycle_count_campaign_bins.up.sql` + `.down.sql`
6. `docs/features/cycle-counts-audit/migrations/06_create_discrepancy_adjustment_lines.up.sql` + `.down.sql`
7. `docs/features/cycle-counts-audit/migrations/07_create_unmatched_findings.up.sql` + `.down.sql`
8. `docs/features/cycle-counts-audit/migrations/08_create_audit_balance_view_logs.up.sql` + `.down.sql`

## Mandatory self-checks (4/4 PASS)

| Check | Result | Evidence |
|---|---|---|
| 1. Naming matches repo convention | **PASS** | Non-abbreviated `snake_case` SQL; `uq_*` / `fk_*` / `chk_*` / `idx_*` prefixes; composite tenant-safe FKs `(warehouse_id, <fk>_id)`; UUIDv7 `id UUID PRIMARY KEY`; `TIMESTAMPTZ NOT NULL DEFAULT NOW()`; native `UUID[]` matching `0005`/`0006` `TEXT[]` |
| 2. Down reversibility | **PASS** | `8/8` pairs verified programmatically (`missIdx=0`, `missTbl=0`, `missCol=0`); widened `CHECK` constraints on `bin_freeze_events` and `warehouse_tasks` cleanly normalized and restored in `.down.sql` |
| 3. FK indexes | **PASS** | Every FK column across all 8 staged migrations is covered by a dedicated index or leading composite/unique index; all 30 indexes carry a concrete query justification in `data-model.md` |
| 4. Convention adherence & staging safety | **PASS** | Live `migrations/` tree untouched (`git status --short migrations/` empty); zero `stock_ledger_entries` DDL changes required (existing `cycle_count_variance` + `bin -> bin` `defect`/`quarantine` move already supported) |

## ER Mermaid check

- Structural lint (`mmdc` / `node_modules/mermaid` absent): `header=erDiagram`, `open=8`, `close=8`, `badAttrCount=0` — **PASS**.

## Drift detection (Step 11)

- `src/modules/audit/` currently contains only the scaffolded barrel (`src/modules/audit/index.ts`) — **0 domain drift** (greenfield module).
- `src/shared/db/schema/topology.ts` and `src/shared/db/schema/tasks.ts` match live migrations `0001`–`0042`; they will be updated alongside new `src/shared/db/schema/audit.ts` during `implement` when staged migrations `01`–`08` are promoted.
- **No `_drift/` fix migrations needed.**

## Breaking-change & backfill notes

- **`01_create_bin_freeze_holds`:** Includes an idempotent `INSERT ... SELECT ... ON CONFLICT (id) DO NOTHING` backfill seeding one active `bin_freeze_holds` row per currently frozen `bins` row (`is_frozen = TRUE`), reusing `bins.id` (valid RFC 9562 UUIDv7) for deterministic idempotency and deriving `hold_origin` from the latest `bin_freeze_events` freeze row.
- **`02_alter_warehouse_tasks_for_audit`:** Purely additive columns (`claim_token UUID`, `attempt_number INTEGER NOT NULL DEFAULT 1` metadata-only in PG 18, `prior_auditor_user_id UUID`) and widened `CHECK` constraints; zero-downtime compatible with running Step 7 code.
- **Confirmed `Reason Code` catalogs (closing `spec.md` §8 Q1):**
  - `discrepancy_adjustments.rejection_reason_code`: `count_suspected_error`, `unmatched_finding_typo`, `bin_condition_changed`, `partial_shelf_missed`, `other`
  - `discrepancy_adjustments.self_approval_reason_code`: `sole_active_supervisor_override`, `emergency_stock_release`, `other` (mandatory non-empty explanation for `sole_supervisor_self_approved`)
  - `warehouse_tasks.last_reclaim_reason_code`: existing catalog + `stalled_recount`
  - `bin_freeze_holds.release_reason_code` & `bin_freeze_events` (`unblock`): existing catalog + `cycle_count_cancelled`

## Open TBDs

- None (`0` `<!-- TBD -->` markers remaining).

## Next stage

- Run `/sdd:api cycle-counts-audit`.
