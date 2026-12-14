---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-13"
feature_size: "M"
---

# Data model — sku-catalog-partners

> Conventions derived from [`docs/architecture-map.md`](../../architecture-map.md), [`docs/adr/0003`](../../adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md), [`sad.md`](./sad.md) §4–§8, and feature ADRs [`0002`](./adr/0002-enforce-warehouse-barcode-uniqueness-via-registry-and-topology-facade.md), [`0005`](./adr/0005-serialize-active-sku-quotas-with-warehouse-row-lock.md), and [`0006`](./adr/0006-persist-batch-hold-state-with-append-only-hold-events.md), corroborated against `migrations/0001`–`0012` and `src/shared/db/migrate.ts`: PostgreSQL 18, app-generated monotonic RFC 9562 UUIDv7 primary keys (`generateUuidV7()`), non-abbreviated `snake_case`, `TIMESTAMPTZ NOT NULL DEFAULT NOW()` audit columns, declarative PostgreSQL `CHECK` constraints (zero business-logic triggers/SPs), and transactional paired `.up.sql` / `.down.sql` migrations staged under `docs/features/sku-catalog-partners/migrations/`.
>
> **Resolved Open Questions (`spec.md` §8 / `sad.md` §11):**
> 1. **Inactive SKU cap:** Free-tier `Custom Warehouse`s enforce **active-SKU quota only** (`200` active SKUs on Free `Custom Warehouse`; independent `500` active SKUs on `Sandbox Warehouse`), with **no separate inactive archived-SKU ceiling** in Step 4.
> 2. **Deactivated barcode permanence:** Barcodes in `catalog_barcodes` remain **permanently reserved across both active and inactive `SKU` and `SKU Packaging` records** (`UNIQUE (warehouse_id, normalized_barcode)`), freed only by hard-deleting strictly unused records or explicitly clearing an optional barcode prior to operational reference.

## ER diagram

```mermaid
erDiagram
    warehouses ||--o{ sku_categories : scopes
    warehouses ||--o{ skus : owns
    warehouses ||--o{ sku_packaging : scopes
    warehouses ||--o{ catalog_barcodes : reserves
    warehouses ||--o{ batches : scopes
    warehouses ||--o{ batch_hold_events : scopes
    warehouses ||--o{ partners : owns

    sku_categories ||--o{ skus : classifies
    skus ||--o{ sku_packaging : converts
    skus ||--o| catalog_barcodes : registers
    sku_packaging ||--o| catalog_barcodes : registers
    skus ||--o{ batches : tracks
    batches ||--o{ batch_hold_events : logs
    users ||--o{ batch_hold_events : records
    users ||--o{ upload_rate_limit_events : submits

    warehouses {
        uuid id PK
        boolean is_sandbox
    }

    users {
        uuid id PK
        varchar display_name
    }

    sku_categories {
        uuid id PK
        uuid warehouse_id FK
        varchar name
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    skus {
        uuid id PK
        uuid warehouse_id FK
        uuid category_id FK
        varchar sku_code
        varchar name
        text description
        varchar base_uom
        varchar barcode
        numeric weight_kg
        numeric length_cm
        numeric width_cm
        numeric height_cm
        boolean track_batches
        boolean requires_expiry
        varchar thumbnail_key
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    sku_packaging {
        uuid id PK
        uuid warehouse_id FK
        uuid sku_id FK
        varchar tier_name
        integer base_uom_multiplier
        varchar barcode
        numeric weight_kg
        numeric length_cm
        numeric width_cm
        numeric height_cm
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    catalog_barcodes {
        uuid id PK
        uuid warehouse_id FK
        varchar normalized_barcode
        uuid sku_id FK
        uuid sku_packaging_id FK
        timestamptz created_at
        timestamptz updated_at
    }

    batches {
        uuid id PK
        uuid warehouse_id FK
        uuid sku_id FK
        varchar batch_number
        date manufactured_date
        date expiry_date
        boolean is_held
        varchar current_hold_reason_code
        timestamptz created_at
        timestamptz updated_at
    }

    batch_hold_events {
        uuid id PK
        uuid warehouse_id FK
        uuid batch_id FK
        uuid actor_user_id FK
        varchar action
        varchar reason_code
        text note
        timestamptz created_at
    }

    partners {
        uuid id PK
        uuid warehouse_id FK
        varchar partner_code
        varchar name
        varchar role_type
        varchar contact_name
        varchar work_email
        varchar business_phone
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    upload_rate_limit_events {
        uuid id PK
        uuid account_holder_id FK
        timestamptz created_at
    }
```

> `warehouses` and `users` are pre-existing tables owned by `warehouses` and `auth` (migrations `0002` and `0004`), shown as abridged reference stubs for foreign-key clarity.

## Entities

> **Why `ON DELETE CASCADE` on composite tenant-safe foreign keys:** `warehouses(id)` cascades deletion across all tenant-scoped tables for atomic `Danger Zone` warehouse deletion (`docs/adr/0003`). Using `ON DELETE CASCADE` on composite intra-warehouse FKs (`fk_skus_warehouse_category`, `fk_sku_packaging_warehouse_sku`, `fk_catalog_barcodes_warehouse_sku`, `fk_catalog_barcodes_warehouse_packaging`, `fk_batches_warehouse_sku`, `fk_batch_hold_events_warehouse_batch`) prevents PostgreSQL cascade-order `RESTRICT` failures during `DELETE FROM warehouses`, while business-level deletion blocks (`AC-02` populated category, `AC-05` SKU with children/stock/docs, `AC-08` referenced packaging tier, `AC-09b` post-use batch) are enforced transactionally in application/repository use cases with typed `AppError` responses.

---

### Aggregate 1 — Catalog, Packaging & Barcode Registry (`warehouses` → `sku_categories` / `skus` → `sku_packaging` + `catalog_barcodes`)

#### `sku_categories`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated monotonic RFC 9562 UUIDv7 (`generateUuidV7()`) |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation boundary |
| `name` | `VARCHAR(80)` | `NOT NULL`, `CHECK (char_length(name) BETWEEN 1 AND 80 AND name = btrim(name))` | Trimmed display name preserving case; case-insensitively unique across active and inactive categories per warehouse (`AC-01`, `AC-02`) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Soft deactivation preserves existing SKU links while preventing new/reassigned SKU links (`AC-01`, `AC-02`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `warehouses` (tenant root) / `sku_categories` (classification root).
**Access patterns:** Case-insensitive name uniqueness (`AC-01`, `AC-02`) and `SCR-04` category listing (`US-08`) → `uq_sku_categories_warehouse_name_lower`; composite tenant-safe FK target from `skus.(warehouse_id, category_id)` → `uq_sku_categories_warehouse_id_id`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `UNIQUE INDEX (warehouse_id, lower(name))`, `FK → warehouses(id) ON DELETE CASCADE`, `CHECK` on trimmed `name` length.

#### `skus`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated monotonic RFC 9562 UUIDv7 (`generateUuidV7()`) |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation boundary |
| `category_id` | `UUID` | `NULL`, `FK (warehouse_id, category_id) → sku_categories(warehouse_id, id) ON DELETE CASCADE` | Optional `SKU Category` (`AC-03`); active-category assignment check enforced in use case (`AC-02`) |
| `sku_code` | `VARCHAR(40)` | `NOT NULL`, `CHECK (sku_code ~ '^[A-Z0-9_-]{1,40}$')` | Trimmed uppercase ASCII alphanumeric/hyphen/underscore 1–40 chars, unique across active + inactive SKUs per warehouse (`AC-03`, `AC-04`) |
| `name` | `VARCHAR(120)` | `NOT NULL`, `CHECK (char_length(btrim(name)) BETWEEN 1 AND 120)` | Non-empty single-string display name (`AC-03`) |
| `description` | `TEXT` | `NULL`, `CHECK (description IS NULL OR char_length(btrim(description)) <= 1000)` | Optional single-string description (`AC-03`) |
| `base_uom` | `VARCHAR(16)` | `NOT NULL`, `CHECK (base_uom IN ('piece', 'gram', 'kilogram', 'milliliter', 'liter', 'centimeter', 'meter', 'pair', 'set'))` | Closed bilingual `Base UoM` catalog (`AC-03`, `AC-04`); immutable once referenced by `sku_packaging`, `batches`, stock, or documents (`AC-05`) |
| `barcode` | `VARCHAR(64)` | `NULL`, `CHECK (barcode IS NULL OR (barcode ~ '^[!-~]{1,64}$' AND barcode = upper(barcode)))` | Optional trimmed uppercase printable ASCII 1–64 chars (no internal whitespace, preserves leading zeros; blank stored as `NULL`), synchronized in `withTransaction()` with `catalog_barcodes` (`AC-03`, `AC-04`, `ADR-0002`) |
| `weight_kg` | `NUMERIC(10, 2)` | `NULL`, `CHECK (weight_kg IS NULL OR weight_kg > 0)` | Optional positive metric weight in `kg` up to 2 decimal places (`AC-03`, `AC-04`) |
| `length_cm` | `NUMERIC(8, 2)` | `NULL`, `CHECK (length_cm IS NULL OR length_cm > 0)` | Optional positive metric length in `cm` up to 2 decimal places (`AC-03`, `AC-04`) |
| `width_cm` | `NUMERIC(8, 2)` | `NULL`, `CHECK (width_cm IS NULL OR width_cm > 0)` | Optional positive metric width in `cm` up to 2 decimal places (`AC-03`, `AC-04`) |
| `height_cm` | `NUMERIC(8, 2)` | `NULL`, `CHECK (height_cm IS NULL OR height_cm > 0)` | Optional positive metric height in `cm` up to 2 decimal places (`AC-03`, `AC-04`) |
| `track_batches` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Enables lot tracking; locked once referenced by `batches`, stock, or documents (`AC-05`) |
| `requires_expiry` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Requires `expiry_date` on batches; table-level `CHECK (NOT requires_expiry OR track_batches)` forbids `requires_expiry = TRUE` without `track_batches` (`AC-04`); locked once referenced (`AC-05`) |
| `thumbnail_key` | `VARCHAR(255)` | `NULL`, `CHECK (thumbnail_key IS NULL OR char_length(btrim(thumbnail_key)) BETWEEN 1 AND 255)` | Opaque `StoragePort` media key (`JPEG`/`PNG`/`WebP`, `≤ 2 MB`) uploaded outside DB transactions (`AC-06`, `ADR-0004`) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Active SKUs count toward active-SKU quota (`200` Custom / `500` Sandbox, `AC-05`, `ADR-0005`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `skus` (product catalog aggregate root under `warehouses`).
**Access patterns:** Tenant-safe row locking and `SCR-02` detail fetch → `uq_skus_warehouse_id_id`; normalized `sku_code` uniqueness (`AC-03`, `AC-04`) and code search (`AC-12`) → `uq_skus_warehouse_sku_code`; atomic active-SKU quota count (`AC-05`, `ADR-0005`) and `SCR-01` active/inactive directory sort (`US-08`) → `idx_skus_warehouse_active`; `AC-02` empty-category delete guard, `SCR-01` category filter (`AC-12`), and composite FK index → `idx_skus_warehouse_category_id`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `UNIQUE (warehouse_id, sku_code)`, `FK → warehouses(id) ON DELETE CASCADE`, `FK (warehouse_id, category_id) → sku_categories(warehouse_id, id) ON DELETE CASCADE`, format/UoM/metric/`requires_expiry` `CHECK` invariants.

#### `sku_packaging`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated monotonic RFC 9562 UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation boundary |
| `sku_id` | `UUID` | `NOT NULL`, `FK (warehouse_id, sku_id) → skus(warehouse_id, id) ON DELETE CASCADE` | Parent `SKU` (`AC-07`, `AC-08`) |
| `tier_name` | `VARCHAR(80)` | `NOT NULL`, `CHECK (char_length(tier_name) BETWEEN 1 AND 80 AND tier_name = btrim(tier_name))` | Trimmed packaging tier name (e.g., `"Box"`, `"Case"`), unique case-insensitively per `sku_id` across active + inactive tiers (`AC-07`, `AC-08`) |
| `base_uom_multiplier` | `INTEGER` | `NOT NULL`, `CHECK (base_uom_multiplier >= 2)` | Integer `Base UoM` conversion multiplier `≥ 2`; immutable once referenced by stock or documents (`AC-07`, `AC-08`) |
| `barcode` | `VARCHAR(64)` | `NULL`, `CHECK (barcode IS NULL OR (barcode ~ '^[!-~]{1,64}$' AND barcode = upper(barcode)))` | Optional normalized warehouse barcode synchronized in `withTransaction()` with `catalog_barcodes` (`AC-07`, `AC-08`, `ADR-0002`) |
| `weight_kg` | `NUMERIC(10, 2)` | `NULL`, `CHECK (weight_kg IS NULL OR weight_kg > 0)` | Optional positive metric weight in `kg` up to 2 decimal places (`AC-07`) |
| `length_cm` | `NUMERIC(8, 2)` | `NULL`, `CHECK (length_cm IS NULL OR length_cm > 0)` | Optional positive metric length in `cm` up to 2 decimal places (`AC-07`) |
| `width_cm` | `NUMERIC(8, 2)` | `NULL`, `CHECK (width_cm IS NULL OR width_cm > 0)` | Optional positive metric width in `cm` up to 2 decimal places (`AC-07`) |
| `height_cm` | `NUMERIC(8, 2)` | `NULL`, `CHECK (height_cm IS NULL OR height_cm > 0)` | Optional positive metric height in `cm` up to 2 decimal places (`AC-07`) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Soft deactivation/reactivation (`AC-07`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `skus` (child entity owned by `skus` under `warehouses`).
**Access patterns:** Composite tenant-safe FK target for `catalog_barcodes` → `uq_sku_packaging_warehouse_id_id`; per-SKU case-insensitive `tier_name` uniqueness (`AC-07`, `AC-08`) → `uq_sku_packaging_sku_tier_name_lower`; `SCR-02` packaging tier listing (`AC-12`), `AC-05` SKU hard-delete child count, and composite FK index on `(warehouse_id, sku_id)` → `idx_sku_packaging_warehouse_sku_id`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `UNIQUE INDEX (sku_id, lower(tier_name))`, `FK → warehouses(id) ON DELETE CASCADE`, `FK (warehouse_id, sku_id) → skus(warehouse_id, id) ON DELETE CASCADE`, `CHECK` on `tier_name`, `base_uom_multiplier >= 2`, `barcode`, and positive metrics.

#### `catalog_barcodes`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated monotonic RFC 9562 UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation boundary |
| `normalized_barcode` | `VARCHAR(64)` | `NOT NULL`, `CHECK (normalized_barcode ~ '^[!-~]{1,64}$' AND normalized_barcode = upper(normalized_barcode))` | Single warehouse-wide unique barcode pool across active + inactive `SKU` and `SKU Packaging` rows (`AC-04`, `AC-08`, `ADR-0002`) |
| `sku_id` | `UUID` | `NULL`, `FK (warehouse_id, sku_id) → skus(warehouse_id, id) ON DELETE CASCADE` | Set when barcode belongs to a `SKU` |
| `sku_packaging_id` | `UUID` | `NULL`, `FK (warehouse_id, sku_packaging_id) → sku_packaging(warehouse_id, id) ON DELETE CASCADE` | Set when barcode belongs to a `SKU Packaging` tier |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `skus` / `sku_packaging` (warehouse-wide uniqueness registry under `warehouses`, `ADR-0002`).
**Access patterns:** Atomic barcode uniqueness enforcement (`AC-04`, `AC-08`) and `SCR-01` normalized barcode scan lookup (`AC-12`) → `uq_catalog_barcodes_warehouse_barcode`; 1-to-0..1 sync on SKU edit/delete and composite FK index → `uq_catalog_barcodes_warehouse_sku_id`; 1-to-0..1 sync on packaging edit/delete and composite FK index → `uq_catalog_barcodes_warehouse_packaging_id`.
**Constraints:** `UNIQUE (warehouse_id, normalized_barcode)`, partial `UNIQUE INDEX (warehouse_id, sku_id) WHERE sku_id IS NOT NULL`, partial `UNIQUE INDEX (warehouse_id, sku_packaging_id) WHERE sku_packaging_id IS NOT NULL`, `CHECK ((sku_id IS NOT NULL AND sku_packaging_id IS NULL) OR (sku_id IS NULL AND sku_packaging_id IS NOT NULL))`, composite tenant-safe `ON DELETE CASCADE` FKs.

---

### Aggregate 2 — Batches & Batch Holds (`warehouses` → `skus` → `batches` → `batch_hold_events`)

#### `batches`

Canonical `current_hold_reason_code` values when `is_held = TRUE` (`AC-10`, `ADR-0006`):
- `quality_contamination_hold`, `supplier_recall`, `damaged_compromised_lot`, `expired_near_expiry_hold`, `other`.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated monotonic RFC 9562 UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation boundary |
| `sku_id` | `UUID` | `NOT NULL`, `FK (warehouse_id, sku_id) → skus(warehouse_id, id) ON DELETE CASCADE` | Target `SKU` (`track_batches = TRUE` enforced on creation; `AC-09`, `AC-09b`) |
| `batch_number` | `VARCHAR(64)` | `NOT NULL`, `CHECK (batch_number ~ '^[A-Z0-9._/-]{1,64}$')` | Immutable trimmed uppercase ASCII lot identifier, unique per `(warehouse_id, sku_id, batch_number)` (`AC-09`, `AC-09b`) |
| `manufactured_date` | `DATE` | `NULL` | Optional manufacturing calendar date (`AC-09`) |
| `expiry_date` | `DATE` | `NULL`, `CHECK (manufactured_date IS NULL OR expiry_date IS NULL OR expiry_date >= manufactured_date)` | Mandatory in use case when `skus.requires_expiry = TRUE`; must not precede `manufactured_date` (`AC-09`, `AC-09b`) |
| `is_held` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Materialized `Batch Hold` state for `O(1)` catalog filtering and downstream FEFO allocation blocking (`ADR-0006`) |
| `current_hold_reason_code` | `VARCHAR(48)` | `NULL` | Active hold Reason Code when `is_held = TRUE`; `NULL` when unheld (`ADR-0006`), enforced by table-level `CHECK` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `batches` (lot & hold aggregate root linked to `skus` under `warehouses`).
**Access patterns:** Tenant-safe `FOR UPDATE` row lock for Batch Hold / release (`Critical flow 2`, `US-06`) and composite FK target for `batch_hold_events` → `uq_batches_warehouse_id_id`; lot uniqueness (`AC-09`, `AC-09b`), `SCR-02` SKU batches listing, `AC-05` SKU hard-delete child count, and composite FK index on `(warehouse_id, sku_id)` → `uq_batches_warehouse_sku_batch_number`; expiry sorting (`US-05`, `AC-12`) → `idx_batches_warehouse_expiry_date`; `SCR-01` Batch Hold status filter (`AC-12`) → `idx_batches_warehouse_held_sku`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `UNIQUE (warehouse_id, sku_id, batch_number)`, `FK → warehouses(id) ON DELETE CASCADE`, `FK (warehouse_id, sku_id) → skus(warehouse_id, id) ON DELETE CASCADE`, `CHECK` on `batch_number`, date order, and `(is_held, current_hold_reason_code)` consistency.

#### `batch_hold_events`

Canonical `reason_code` values (`AC-10`, `ADR-0006`):
- When `action = 'hold'`: `quality_contamination_hold`, `supplier_recall`, `damaged_compromised_lot`, `expired_near_expiry_hold`, `other`.
- When `action = 'release'`: `issue_resolved_cleared`, `reinspection_passed`, `hold_placed_in_error`, `other`.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated monotonic UUIDv7 (deterministic tie-breaker for newest-first timeline) |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation boundary |
| `batch_id` | `UUID` | `NOT NULL`, `FK (warehouse_id, batch_id) → batches(warehouse_id, id) ON DELETE CASCADE` | Target `Batch` (`ADR-0006`) |
| `actor_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE SET NULL` | `Account Holder` (`Warehouse Manager / Supervisor`) who placed or lifted the hold (joined live for `display_name`, preserved as `NULL` if user deleted; `AC-10`, `spec.md` §6.1) |
| `action` | `VARCHAR(16)` | `NOT NULL`, `CHECK (action IN ('hold', 'release'))` | Hold transition direction (`AC-10`) |
| `reason_code` | `VARCHAR(48)` | `NOT NULL`, action-scoped `CHECK` | Structured Reason Code validated against `action` (`AC-10`, `AC-10b`) |
| `note` | `TEXT` | `NULL`, `CHECK (note IS NULL OR char_length(btrim(note)) <= 500)`, `CHECK (reason_code <> 'other' OR (note IS NOT NULL AND char_length(btrim(note)) BETWEEN 1 AND 500))` | Mandatory non-blank explanation when `reason_code = 'other'`; optional note otherwise (`AC-10`, `AC-10b`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Strictly append-only event timestamp (no `updated_at`, no update/delete repository methods) |

**Aggregate root:** `batches` (append-only audit child of `batches` under `warehouses`).
**Access patterns:** `SCR-02` newest-first hold timeline (`AC-12`), `AC-09b` post-use hold-history immutability count (`WHERE warehouse_id = $1 AND batch_id = $2`), and composite FK index → `idx_batch_hold_events_warehouse_batch_created`; `actor_user_id` FK index for `ON DELETE SET NULL` → `idx_batch_hold_events_actor_user_id`.
**Constraints:** `FK → warehouses(id) ON DELETE CASCADE`, `FK (warehouse_id, batch_id) → batches(warehouse_id, id) ON DELETE CASCADE`, `FK → users(id) ON DELETE SET NULL`, `CHECK` on `action`, action-scoped `reason_code`, and `other`-explanation / length bounds.

---

### Aggregate 3 — Unified Partners Directory (`warehouses` → `partners`)

#### `partners`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated monotonic RFC 9562 UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation boundary |
| `partner_code` | `VARCHAR(40)` | `NOT NULL`, `CHECK (partner_code ~ '^[A-Z0-9_-]{1,40}$')` | Trimmed uppercase ASCII alphanumeric/hyphen/underscore 1–40 chars, unique across active + inactive partners per warehouse (`AC-11`, `AC-11c`) |
| `name` | `VARCHAR(120)` | `NOT NULL`, `CHECK (char_length(btrim(name)) BETWEEN 1 AND 120)` | Non-empty single-string counterparty name (`AC-11`, `AC-11c`) |
| `role_type` | `VARCHAR(16)` | `NOT NULL`, `CHECK (role_type IN ('supplier', 'customer', 'both'))` | Unified counterparty role (`AC-11`); role narrowing blocked if referenced by inbound ASNs or outbound orders (`AC-11b`) |
| `contact_name` | `VARCHAR(120)` | `NULL`, `CHECK (contact_name IS NULL OR char_length(btrim(contact_name)) <= 120)` | Optional business contact person (`AC-11`) |
| `work_email` | `VARCHAR(255)` | `NULL`, `CHECK (work_email IS NULL OR (char_length(btrim(work_email)) BETWEEN 3 AND 255 AND work_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'))` | Optional validated business email (`AC-11`, `AC-11c`; blank normalized to `NULL`) |
| `business_phone` | `VARCHAR(40)` | `NULL`, `CHECK (business_phone IS NULL OR char_length(btrim(business_phone)) <= 40)` | Optional business phone (`AC-11`) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Soft deactivation allowed even with open documents (`AC-11`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `partners` (counterparty aggregate root under `warehouses`).
**Access patterns:** Future composite tenant-safe FK target for Steps 6–7 (`inbound_asns`, `outbound_orders`) → `uq_partners_warehouse_id_id`; partner code uniqueness (`AC-11`, `AC-11c`) and code lookup → `uq_partners_warehouse_partner_code`; `SCR-08` Partners Directory filtering by `role_type` and `is_active` (`US-07`, `US-08`, `AC-12`) → `idx_partners_warehouse_role_active`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `UNIQUE (warehouse_id, partner_code)`, `FK → warehouses(id) ON DELETE CASCADE`, `CHECK` on `partner_code`, `name`, `role_type`, and optional contact bounds/email format.

---

### Operational Table — Thumbnail Upload Rate Limiting (`users` → `upload_rate_limit_events`)

#### `upload_rate_limit_events`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `account_holder_id` | `UUID` | `NOT NULL`, `FK → users(id) ON DELETE CASCADE` | `Account Holder` submitting a thumbnail upload (`≤ 15` attempts per trailing 60-second window across warehouses; `AC-06b`, `ADR-0004`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Exact upload attempt timestamp for trailing 60-second window `(now - 60s, now]` and `retryAfterSeconds` calculation (`AC-06b`) |

**Aggregate root:** Standalone operational table in `catalog` module scoped to `users` (`sad.md` §5, §6, §8).
**Access patterns:** Pre-flight trailing 60-second attempt count, oldest in-window timestamp, opportunistic expired-row cleanup (`DELETE WHERE account_holder_id = $1 AND created_at <= NOW() - INTERVAL '60 seconds'`), and `account_holder_id` FK index → `idx_upload_rate_limit_events_account_created`.
**Constraints:** `FK → users(id) ON DELETE CASCADE`.

## Indexes

| Index | Columns | Query it serves |
|---|---|---|
| `uq_sku_categories_warehouse_id_id` | `sku_categories (warehouse_id, id)` (UNIQUE constraint) | Composite tenant-safe FK target from `skus.(warehouse_id, category_id)` (`US-01`, `US-02`) |
| `uq_sku_categories_warehouse_name_lower` | `sku_categories (warehouse_id, lower(name))` (UNIQUE index) | `US-01` (`AC-01`, `AC-02`) case-insensitive category name uniqueness across active + inactive rows, `SCR-04` category listing (`US-08`), and FK index on `sku_categories.warehouse_id` |
| `uq_skus_warehouse_id_id` | `skus (warehouse_id, id)` (UNIQUE constraint) | Composite tenant-safe FK target for `sku_packaging`, `catalog_barcodes`, and `batches`, plus `SCR-02` detail fetch and `FOR UPDATE` row locking (`US-02`, `US-04`, `US-05`) |
| `uq_skus_warehouse_sku_code` | `skus (warehouse_id, sku_code)` (UNIQUE constraint) | `US-02` (`AC-03`, `AC-04`) SKU code uniqueness across active + inactive rows, `SCR-01` code search (`US-08`, `AC-12`), and FK index on `skus.warehouse_id` |
| `idx_skus_warehouse_active` | `skus (warehouse_id, is_active, sku_code)` | `Critical flow 1` / `US-02` (`AC-05`, `ADR-0005`) atomic active-SKU quota count (`is_active = TRUE`) and `SCR-01` active/inactive sorted listing (`US-08`, `AC-12`) |
| `idx_skus_warehouse_category_id` | `skus (warehouse_id, category_id) WHERE category_id IS NOT NULL` | FK index on `skus.(warehouse_id, category_id)`, `US-01` (`AC-02`) category hard-delete reference check, and `SCR-01` category filter (`US-08`, `AC-12`) |
| `uq_sku_packaging_warehouse_id_id` | `sku_packaging (warehouse_id, id)` (UNIQUE constraint) | Composite tenant-safe FK target for `catalog_barcodes.(warehouse_id, sku_packaging_id)` (`US-04`, `ADR-0002`) |
| `uq_sku_packaging_sku_tier_name_lower` | `sku_packaging (sku_id, lower(tier_name))` (UNIQUE index) | `US-04` (`AC-07`, `AC-08`) per-SKU case-insensitive packaging tier name uniqueness across active + inactive tiers |
| `idx_sku_packaging_warehouse_sku_id` | `sku_packaging (warehouse_id, sku_id)` | FK index on `sku_packaging.warehouse_id` and `(warehouse_id, sku_id)`, `SCR-02` packaging tier list (`US-04`, `US-08`), and `US-02` (`AC-05`) SKU hard-delete child count |
| `uq_catalog_barcodes_warehouse_barcode` | `catalog_barcodes (warehouse_id, normalized_barcode)` (UNIQUE constraint) | `Critical flow 1` / `US-02` / `US-04` (`AC-04`, `AC-08`, `ADR-0002`) warehouse-wide unique barcode pool, `SCR-01` normalized barcode lookup (`US-08`, `AC-12`), and FK index on `catalog_barcodes.warehouse_id` |
| `uq_catalog_barcodes_warehouse_sku_id` | `catalog_barcodes (warehouse_id, sku_id) WHERE sku_id IS NOT NULL` (UNIQUE index) | FK index on `catalog_barcodes.(warehouse_id, sku_id)` and 1-to-0..1 sync when updating/deleting a `SKU` barcode (`US-02`) |
| `uq_catalog_barcodes_warehouse_packaging_id` | `catalog_barcodes (warehouse_id, sku_packaging_id) WHERE sku_packaging_id IS NOT NULL` (UNIQUE index) | FK index on `catalog_barcodes.(warehouse_id, sku_packaging_id)` and 1-to-0..1 sync when updating/deleting a `SKU Packaging` barcode (`US-04`) |
| `uq_batches_warehouse_id_id` | `batches (warehouse_id, id)` (UNIQUE constraint) | Composite tenant-safe FK target for `batch_hold_events.(warehouse_id, batch_id)` and `FOR UPDATE` row locking on Batch Hold / release (`Critical flow 2`, `US-06`) |
| `uq_batches_warehouse_sku_batch_number` | `batches (warehouse_id, sku_id, batch_number)` (UNIQUE constraint) | `US-05` (`AC-09`, `AC-09b`) lot uniqueness per `(warehouse_id, sku_id)`, `SCR-02` SKU batches listing, `US-02` (`AC-05`) SKU hard-delete child count, and composite FK index on `batches.(warehouse_id, sku_id)` |
| `idx_batches_warehouse_expiry_date` | `batches (warehouse_id, expiry_date ASC NULLS LAST, id ASC)` | FK index on `batches.warehouse_id`, `US-05` / `US-08` expiry-ordered lot lookup (`sad.md` §6), and downstream FEFO allocation readiness |
| `idx_batches_warehouse_held_sku` | `batches (warehouse_id, is_held, sku_id)` | `US-08` (`AC-12`, `ADR-0006`) `SCR-01` filter by `Batch Hold` status (`is_held`) across SKUs |
| `idx_batch_hold_events_warehouse_batch_created` | `batch_hold_events (warehouse_id, batch_id, created_at DESC, id DESC)` | FK index on `batch_hold_events.warehouse_id` and `(warehouse_id, batch_id)`, `Critical flow 2` / `US-06` / `US-08` (`AC-12`) newest-first hold history, and `US-05` (`AC-09b`) post-use hold history count |
| `idx_batch_hold_events_actor_user_id` | `batch_hold_events (actor_user_id) WHERE actor_user_id IS NOT NULL` | FK index on `batch_hold_events.actor_user_id` serving `ON DELETE SET NULL` cascades when an `Account Holder` is deleted |
| `uq_partners_warehouse_id_id` | `partners (warehouse_id, id)` (UNIQUE constraint) | Composite tenant-safe FK target for future `inbound_asns` / `outbound_orders` in Steps 6–7 |
| `uq_partners_warehouse_partner_code` | `partners (warehouse_id, partner_code)` (UNIQUE constraint) | `US-07` (`AC-11`, `AC-11c`) per-warehouse partner code uniqueness across active + inactive rows, `US-08` (`AC-12`) partner code search, and FK index on `partners.warehouse_id` |
| `idx_partners_warehouse_role_active` | `partners (warehouse_id, role_type, is_active)` | `US-07` / `US-08` (`AC-12`) `SCR-08` Partners Directory filtering by `role_type` (`supplier` / `customer` / `both`) and `is_active` |
| `idx_upload_rate_limit_events_account_created` | `upload_rate_limit_events (account_holder_id, created_at DESC)` | FK index on `upload_rate_limit_events.account_holder_id`, `Critical flow 1` / `US-03` (`AC-06b`, `ADR-0004`) trailing 60-second `15/min` attempt count, oldest in-window timestamp, and expired-row cleanup |

## Test fixtures

All test fixtures live in test helpers under `src/modules/catalog/**/*.test.ts` (never in `migrations/`). Strict PII guard (`example.test` synthetic addresses only):

- `buildTestSkuCategory(warehouseId, overrides?)` — creates an active `SkuCategory` with UUIDv7 `id` and synthetic name (`"Dry Goods"` or unique suffix).
- `buildTestSku(warehouseId, overrides?)` — creates an active `Sku` with UUIDv7 `id`, normalized code (`"SKU-001"`), `name: "Test Widget"`, `baseUom: "piece"`, `trackBatches: false`, `requiresExpiry: false`, and `thumbnailKey: null`.
- `buildTestSkuPackaging(warehouseId, skuId, overrides?)` — creates an active `SkuPackaging` tier (`tierName: "Box"`, `baseUomMultiplier: 12`, `barcode: "4820000000123"`).
- `buildTestBatch(warehouseId, skuId, overrides?)` — creates an unheld `Batch` (`batchNumber: "LOT-2026-01"`, `manufacturedDate: "2026-12-01"`, `expiryDate: "2027-12-01"`, `isHeld: false`, `currentHoldReasonCode: null`).
- `buildTestBatchHoldEvent(warehouseId, batchId, actorUserId, overrides?)` — creates an append-only `batch_hold_events` row (`action: "hold"`, `reasonCode: "quality_contamination_hold"`, `note: null`) referencing a synthetic `Account Holder` (`user-<uuid>@example.test`, `displayName: "Test Supervisor"`).
- `buildTestPartner(warehouseId, overrides?)` — creates an active `Partner` (`partnerCode: "PARTNER-001"`, `name: "Test Supplier LLC"`, `roleType: "supplier"`, `contactName: "Test Contact"`, `workEmail: "partner-<uuid>@example.test"`, `businessPhone: "+380000000000"`).
- `buildTestCatalogUsageProvider(overrides?)` — controlled Wave 3 `CatalogUsagePort` test double returning configurable `{ skuUsage, packagingUsage, batchUsage, partnerUsage, activeAllocationsCount }` snapshots for `AC-05`, `AC-08`, `AC-09b`, `AC-10`, and `AC-11b` unit and integration tests.
