---
status: Complete
owner: "Backend Lead"
updated_at: "2026-12-15"
feature: "inbound-receiving"
feature_size: "M"
---

# Data model audit report — inbound-receiving

## Staging notice

> **Migrations are staged — not yet in the live `migrations/` tree; `implement` promotes them.**

All 8 migration pairs below live under `docs/features/inbound-receiving/migrations/` with feature-local ordinal names (`01`..`08`). Nothing was written into the live `migrations/` directory.

## Promote-time convention hint

- **Detected tool:** Paired transactional raw SQL runner (`src/shared/db/migrate.ts`, tracked in `_schema_migrations`) mirrored in Drizzle ORM schemas (`src/shared/db/schema/*.ts`).
- **Detected naming:** 4-digit sequential prefix `NNNN_<verb>_<entity>.{up,down}.sql`.
- **Current live highest migration:** `0025_create_inventory_write_rate_limit_events.{up,down}.sql`.
- **Promote-time hint:** Next sequential slot ≈ `0026`..`0033` — `implement` assigns the real sequence numbers at promotion time in ordinal order (`01` → `08`), because another feature could promote first.

## Staged migration files

| Ordinal | Staged path (`.up.sql` + `.down.sql`) | Target table | Purpose |
|---|---|---|---|
| `01` | `docs/features/inbound-receiving/migrations/01_alter_auth_rate_limits_add_inbound_tasks_scope.{up,down}.sql` | `auth_rate_limits` | Allow `'inbound_tasks_write'` scope for shared `<= 60/min` write rate limiter (`sad.md` §8) |
| `02` | `docs/features/inbound-receiving/migrations/02_alter_stock_ledger_entries_for_quality_conversion.{up,down}.sql` | `stock_ledger_entries` | Add `source_quality_status`, `'quality_conversion'` `movement_kind`, same-bin conversion check, and inbound/quarantine/putaway reason codes (`ADR-0003`) |
| `03` | `docs/features/inbound-receiving/migrations/03_alter_expected_commitments_add_warehouse_id_unique.{up,down}.sql` | `expected_commitments` | Add `uq_expected_commitments_warehouse_id_id` for tenant-scoped composite FK from `warehouse_tasks` |
| `04` | `docs/features/inbound-receiving/migrations/04_create_asns.{up,down}.sql` | `asns` | Inbound ASN header aggregate (`US-01`, `US-02`, `US-04`, `US-07`) |
| `05` | `docs/features/inbound-receiving/migrations/05_create_asn_lines.{up,down}.sql` | `asn_lines` | Expected SKU lines per ASN with `UNIQUE (warehouse_id, asn_id, sku_id)` (`AC-01`, `AC-02`) |
| `06` | `docs/features/inbound-receiving/migrations/06_create_inbound_receipt_batches.{up,down}.sql` | `inbound_receipt_batches` | Append-only dock receipts with `UNIQUE (warehouse_id, idempotency_key)` (`AC-03`, `AC-04`, `AC-05`, `ADR-0005`) |
| `07` | `docs/features/inbound-receiving/migrations/07_create_quarantine_dispositions.{up,down}.sql` | `quarantine_dispositions` | Append-only supervisor `Quarantine Disposition` audit log supporting partial integer `Base UoM` (`AC-08`, `ADR-0005`) |
| `08` | `docs/features/inbound-receiving/migrations/08_create_warehouse_tasks.{up,down}.sql` | `warehouse_tasks` | `Putaway Task` queue with partial unique index `uq_warehouse_tasks_single_active_per_worker` (`AC-09`–`AC-14`, `ADR-0004`) |

## Structural self-check (4 mandatory)

| Check | Result | Evidence |
|---|---|---|
| 1. Repo naming convention | **PASS** | Non-abbreviated `snake_case` across all 5 new tables, 3 altered tables, columns, constraints (`uq_`, `fk_`, `chk_`), and indexes (`idx_`, `uq_`). Canonical acronyms (`id`, `sku`, `asn`) only. |
| 2. Down reversibility | **PASS** | Every `.up.sql` has a matched `.down.sql` that reverses all constraints, columns, indexes (in reverse order), and tables cleanly without failing on rollback. |
| 3. FK indexes | **PASS** | Every `REFERENCES` column across `asns` (6), `asn_lines` (4), `inbound_receipt_batches` (8), `quarantine_dispositions` (5), and `warehouse_tasks` (11) has a dedicated or composite leading index. |
| 4. Convention adherence | **PASS** | Matches `docs/adr/0003` and `migrations/0001..0025`: app-generated UUIDv7 PKs, `warehouse_id ... ON DELETE CASCADE`, composite tenant-scoped FKs `(warehouse_id, <ref>_id)`, named `CHECK` constraints, zero business-logic triggers/SPs, `IF NOT EXISTS`/`IF EXISTS` DDL, zero PII seeds. |

## Mermaid ER diagram validation

- Local `mmdc` / `node_modules/mermaid` not installed; structural lint per `_shared/mermaid-check.md` **PASSED** (balanced fences, valid `erDiagram` header, valid `||--o{` cardinalities, valid `PK`/`FK`/`UK` key classes with zero `PK_FK` tokens, zero `<placeholder>` leftovers).

## Drift detection

- **New domain modules (`src/modules/inbound`, `src/modules/tasks`):** Both are greenfield stubs (`export {};`); no Drizzle schema files (`src/shared/db/schema/inbound.ts`, `src/shared/db/schema/tasks.ts`) exist yet. **Zero drift.**
- **Existing-table extensions (`01`–`03`):**
  - `auth_rate_limits` (`src/shared/db/schema/auth.ts`): `implement` must add `'inbound_tasks_write'` to `chk_auth_rate_limits_scope` and `RateLimitScope` in `src/modules/auth/domain/` when promoting `01`.
  - `stock_ledger_entries` & `expected_commitments` (`src/shared/db/schema/inventory.ts`): `implement` must add `sourceQualityStatus`, `'quality_conversion'`, updated `CHECK` constraints, and `uq_expected_commitments_warehouse_id_id` when promoting `02`–`03`.
- **Architecture vs. repo divergence:** None on DB conventions. (Note: `docs/architecture-map.md` `reflects_commit` predates Steps 2–5, already tracked in `sad.md` §11.)

## Breaking-change decompositions & TBDs

- **Breaking changes on existing tables:** None. All three alterations (`01`–`03`) are purely additive/widening (`ADD COLUMN` nullable `source_quality_status`, widening `CHECK` allow-lists, adding `UNIQUE (warehouse_id, id)` on already-unique `id`). No 3-step expand→backfill→contract sequence is required.
- **Open `<!-- TBD -->` markers:** None (`0`).

## Next stage

Proceed to `/sdd:api inbound-receiving` to derive the OpenAPI 3.1 contract from `data-model.md`, `sad.md` §6, and `spec.md` §5.
