---
status: Complete
owner: "Backend Lead"
updated_at: "2026-12-21"
feature: "outbound-fulfillment"
feature_size: "L"
---

# Data model audit report — outbound-fulfillment

## Staging notice

> **Migrations are staged — not yet in the live `migrations/` tree; `implement` promotes them.**

All 9 migration pairs below live under `docs/features/outbound-fulfillment/migrations/` with feature-local ordinal names (`01`..`09`). Nothing was written into the live `migrations/` directory.

## Promote-time convention hint

- **Detected tool:** Paired transactional raw SQL runner (`src/shared/db/migrate.ts`, tracked in `_schema_migrations`) mirrored in Drizzle ORM schemas (`src/shared/db/schema/*.ts`).
- **Detected naming:** 4-digit sequential prefix `NNNN_<verb>_<entity>.{up,down}.sql`.
- **Current live highest migration:** `0033_create_warehouse_tasks.{up,down}.sql`.
- **Promote-time hint:** Next sequential slot ≈ `0034`..`0042` — `implement` assigns the real sequence numbers at promotion time in ordinal order (`01` → `09`), because another feature could promote first.

## Staged migration files

| Ordinal | Staged path (`.up.sql` + `.down.sql`) | Target table | Purpose |
|---|---|---|---|
| `01` | `docs/features/outbound-fulfillment/migrations/01_alter_auth_rate_limits_add_outbound_scope.{up,down}.sql` | `auth_rate_limits` | Allow `'outbound_write'` scope for shared `≤ 60/min` write rate limiter (`sad.md` §8, `spec.md` §6.1) |
| `02` | `docs/features/outbound-fulfillment/migrations/02_alter_stock_ledger_entries_add_outbound_reasons.{up,down}.sql` | `stock_ledger_entries` | Add outbound write-off, quarantine, reclaim, cart-handoff, and putback-override reason codes (`ADR-0003`) |
| `03` | `docs/features/outbound-fulfillment/migrations/03_create_outbound_orders.{up,down}.sql` | `outbound_orders` | Aggregate root for `Outbound Order` lifecycle (`new`..`shipped`/`cancelled`), VIP priority, orthogonal non-destructive supervisor holds, and per-flow reason codes (`AC-01`–`AC-12`, `ADR-0006`) |
| `04` | `docs/features/outbound-fulfillment/migrations/04_create_outbound_order_lines.{up,down}.sql` | `outbound_order_lines` | Requested SKU lines with `UNIQUE (warehouse_id, outbound_order_id, sku_id)` (`AC-01`, `AC-02`) |
| `05` | `docs/features/outbound-fulfillment/migrations/05_create_outbound_order_allocations.{up,down}.sql` | `outbound_order_allocations` | Per-order bound shelf allocations and transit holdings (`allocated_storage`, `in_cart`, `staged_packing`, `staged_expedition`, `putback_pending`, terminal stages) enforcing `AC-12` & `AC-16a/f` (`ADR-0003`) |
| `06` | `docs/features/outbound-fulfillment/migrations/06_create_outbound_shipping_parcels.{up,down}.sql` | `outbound_shipping_parcels` | Flat numbered `1/N..N/N` `Shipping Parcel` packages with warehouse-unique `parcel_barcode` (`AC-09`–`AC-11`, `ADR-0008`) |
| `07` | `docs/features/outbound-fulfillment/migrations/07_create_outbound_shipping_parcel_items.{up,down}.sql` | `outbound_shipping_parcel_items` | Per-parcel SKU/Batch unit allocation enforcing 100% verified unit coverage (`AC-09`, `AC-10`) |
| `08` | `docs/features/outbound-fulfillment/migrations/08_create_outbound_discrepancies.{up,down}.sql` | `outbound_discrepancies` | `Checker` shortage/damage holds and `Warehouse Manager / Supervisor` resolution audit trail (`AC-08`) |
| `09` | `docs/features/outbound-fulfillment/migrations/09_alter_warehouse_tasks_for_outbound.{up,down}.sql` | `warehouse_tasks` | Extend unified task queue for `pick`, `putback`, `blind_recount`, `bound_pending`, `is_vip`, `outbound_order_id`, and `uq_warehouse_tasks_open_blind_recount_per_bin` (`AC-04`, `AC-05`, `AC-13`, `ADR-0004`) |

## Structural self-check (4 mandatory)

| Check | Result | Evidence |
|---|---|---|
| 1. Repo naming convention | **PASS** | Non-abbreviated `snake_case` across all 6 new tables, 3 altered tables, columns, constraints (`uq_`, `fk_`, `chk_`), and indexes (`idx_`, `uq_`). Canonical glossary acronyms (`id`, `sku`, `vip`) only. |
| 2. Down reversibility | **PASS** | Every `.up.sql` (`01`..`09`) has a matched `.down.sql` reversing all indexes, constraints, columns, and tables cleanly in reverse dependency order. |
| 3. FK indexes | **PASS** | Every `REFERENCES` column across `outbound_orders` (10), `outbound_order_lines` (4), `outbound_order_allocations` (5), `outbound_shipping_parcels` (4), `outbound_shipping_parcel_items` (5), `outbound_discrepancies` (9), and `warehouse_tasks.outbound_order_id` (1) has a dedicated or composite leading index. |
| 4. Convention adherence | **PASS** | Matches `docs/adr/0003` and `migrations/0001`..`0033`: app-generated UUIDv7 PKs, `warehouse_id ... ON DELETE CASCADE`, composite tenant-scoped FKs `(warehouse_id, <ref>_id)`, named `CHECK` constraints with paired `other` explanation rules, zero business-logic triggers/SPs, `IF NOT EXISTS`/`IF EXISTS` DDL, zero PII seeds. |

## Mermaid ER diagram validation

- Local `mmdc` / `node_modules/mermaid` not installed; structural lint per `_shared/mermaid-check.md` **PASSED** (balanced fences, valid `erDiagram` header, valid `||--o{` cardinalities, valid `PK`/`FK`/`UK` key classes with zero `PK_FK` tokens, zero `<placeholder>` leftovers).

## Drift detection

- **New domain module (`src/modules/outbound`):** Greenfield stub (`export const OUTBOUND_MODULE_NAME = "outbound" as const;`); no Drizzle schema file (`src/shared/db/schema/outbound.ts`) exists yet. **Zero drift.**
- **Existing-table extensions (`01`, `02`, `09`):**
  - `auth_rate_limits` (`src/shared/db/schema/auth.ts`): `implement` must add `'outbound_write'` to `chk_auth_rate_limits_scope` and `RateLimitScope` when promoting `01`.
  - `stock_ledger_entries` (`src/shared/db/schema/inventory.ts`): `implement` must add the 6 outbound reason codes to `chk_stock_ledger_entries_reason_code` when promoting `02`.
  - `warehouse_tasks` (`src/shared/db/schema/tasks.ts`): `implement` must mirror `outboundOrderId`, `isVip`, nullable `sourceBinId`/`skuId`/`quantity`, updated `CHECK` constraints, and the 4 new indexes when promoting `09`.
- **Architecture vs. repo divergence:** None on DB conventions.

## Breaking-change decompositions & TBDs

- **Breaking changes on existing tables:** None. `01` and `02` widen `CHECK` allow-lists; `09` adds nullable `outbound_order_id`, defaulted `is_vip`, widens `CHECK` allow-lists, and relaxes `NOT NULL` on 3 columns (`DROP NOT NULL` is instant metadata-only in PostgreSQL 18). No 3-step expand→backfill→contract sequence is required.
- **Resolved open question (`spec.md` §8 OQ #3):** Typed per-flow `Reason Code` catalogs confirmed with the owner and encoded in `CHECK` constraints across `outbound_orders`, `outbound_discrepancies`, and existing `warehouse_tasks`.
- **Open `<!-- TBD -->` markers:** None (`0`).

## Next stage

Proceed to `/sdd:api outbound-fulfillment` to derive the OpenAPI 3.1 contract from `data-model.md`, `sad.md` §6, and `spec.md` §5.
