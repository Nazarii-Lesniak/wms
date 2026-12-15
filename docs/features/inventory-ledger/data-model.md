---
status: Draft
owner: "Backend Lead"
reviewers: []
updated_at: "2026-12-14"
feature_size: "L"
---

# Data model — inventory-ledger

## ER diagram

```mermaid
erDiagram
    WAREHOUSES ||--o{ PUTAWAY_RULES : owns
    WAREHOUSES ||--o{ STOCK_QUANTS : owns
    WAREHOUSES ||--o{ STOCK_LEDGER_ENTRIES : owns
    WAREHOUSES ||--o{ EXPECTED_COMMITMENTS : owns
    WAREHOUSES ||--o{ INVENTORY_WRITE_RATE_LIMIT_EVENTS : throttles
    BINS ||--o{ PUTAWAY_RULES : static_target
    ZONES ||--o{ PUTAWAY_RULES : dynamic_zone
    SKUS ||--o{ PUTAWAY_RULES : matches_sku
    SKU_CATEGORIES ||--o{ PUTAWAY_RULES : matches_category
    SKUS ||--o{ STOCK_QUANTS : tracks_balance
    BATCHES ||--o{ STOCK_QUANTS : tracks_lot
    SKUS ||--o{ STOCK_LEDGER_ENTRIES : logs_movement
    BATCHES ||--o{ STOCK_LEDGER_ENTRIES : logs_lot
    PUTAWAY_RULES ||--o{ STOCK_LEDGER_ENTRIES : guides_putaway
    USERS ||--o{ STOCK_LEDGER_ENTRIES : executes
    BINS ||--o{ EXPECTED_COMMITMENTS : reserves_capacity
    SKUS ||--o{ EXPECTED_COMMITMENTS : expects_sku
    BATCHES ||--o{ EXPECTED_COMMITMENTS : expects_lot
    PUTAWAY_RULES ||--o{ EXPECTED_COMMITMENTS : selected_by
    USERS ||--o{ EXPECTED_COMMITMENTS : commits
    USERS ||--o{ INVENTORY_WRITE_RATE_LIMIT_EVENTS : triggers

    PUTAWAY_RULES {
        uuid id PK
        uuid warehouse_id FK
        varchar rule_kind
        uuid static_bin_id FK
        uuid sku_id FK
        uuid sku_category_id FK
        uuid target_zone_id FK
        smallint min_tier_level
        smallint max_tier_level
        boolean allow_mixed_sku
        boolean allow_mixed_batch
        integer priority_rank
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    STOCK_QUANTS {
        uuid id PK
        uuid warehouse_id FK
        varchar location_type
        uuid location_id
        uuid sku_id FK
        uuid batch_id FK
        varchar quality_status
        integer quantity_on_hand
        integer quantity_allocated
        integer quantity_expected
        timestamptz earliest_receipt_at
        timestamptz created_at
        timestamptz updated_at
    }

    STOCK_LEDGER_ENTRIES {
        uuid id PK
        uuid warehouse_id FK
        uuid sku_id FK
        uuid batch_id FK
        varchar quality_status
        integer quantity
        varchar from_location_type
        uuid from_location_id
        varchar to_location_type
        uuid to_location_id
        varchar movement_kind
        varchar reason_code
        text reason_explanation
        uuid putaway_rule_id FK
        varchar operation_reference
        uuid actor_user_id FK
        timestamptz created_at
    }

    EXPECTED_COMMITMENTS {
        uuid id PK
        uuid warehouse_id FK
        uuid bin_id FK
        uuid sku_id FK
        uuid batch_id FK
        varchar quality_status
        integer quantity
        uuid putaway_rule_id FK
        varchar source_reference
        varchar status
        boolean is_unplaced
        uuid created_by_user_id FK
        timestamptz created_at
        timestamptz updated_at
    }

    INVENTORY_WRITE_RATE_LIMIT_EVENTS {
        uuid id PK
        uuid warehouse_id FK
        uuid user_id FK
        timestamptz attempted_at
    }
```

## Entities

All tables follow the repository's PostgreSQL 18 conventions (`migrations/0001..0020`, `docs/adr/0003`): app-generated RFC 9562 UUIDv7 primary keys (`id UUID PRIMARY KEY`), non-abbreviated `snake_case` identifiers, composite tenant-scoped FKs `(warehouse_id, <ref>_id)`, named `CHECK` constraints enforcing domain invariants, and `TIMESTAMPTZ NOT NULL DEFAULT NOW()` timestamps.

### `putaway_rules`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL, FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation |
| `rule_kind` | `VARCHAR(16)` | `NOT NULL, CHECK IN ('static_bin', 'dynamic')` | Discriminates static primary-SKU binding vs dynamic placement rule (`ADR-0005`) |
| `static_bin_id` | `UUID` | `NULL, FK → bins(warehouse_id, id) ON DELETE RESTRICT` | Required for `static_bin`; `NULL` for `dynamic` |
| `sku_id` | `UUID` | `NULL, FK → skus(warehouse_id, id) ON DELETE RESTRICT` | Required for `static_bin`; optional scope for `dynamic` |
| `sku_category_id` | `UUID` | `NULL, FK → sku_categories(warehouse_id, id) ON DELETE RESTRICT` | Optional scope for `dynamic`; `NULL` for `static_bin` |
| `target_zone_id` | `UUID` | `NULL, FK → zones(warehouse_id, id) ON DELETE RESTRICT` | Optional `Storage` zone target for `dynamic` (`AC-01`, `AC-02`) |
| `min_tier_level` | `SMALLINT` | `NULL, CHECK (1..99)` | Optional preferred tier floor (`min <= max`) |
| `max_tier_level` | `SMALLINT` | `NULL, CHECK (1..99)` | Optional preferred tier ceiling (`min <= max`) |
| `allow_mixed_sku` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Dynamic mixing preference (`on-hand + expected`) |
| `allow_mixed_batch` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Dynamic batch mixing preference (`on-hand + expected`) |
| `priority_rank` | `INTEGER` | `NOT NULL, CHECK (priority_rank > 0)` | Ascending rank (`1` = highest priority; equal ranks permitted) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Soft deactivate/reactivate (`AC-01`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Tie-breaker order in Tier 3 putaway cascade |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last rule update timestamp |

**Aggregate root:** `putaway_rules` (root).
**Access patterns:** Static-bin lookup by `(warehouse_id, sku_id, is_active, priority_rank)`; dynamic rule cascade by `(warehouse_id, is_active, priority_rank, created_at)`; reference-lock checks via FK indexes on `expected_commitments` and `stock_ledger_entries`.
**Constraints:** `UNIQUE (warehouse_id, id)`; partial `UNIQUE` `uq_putaway_rules_active_static_bin` on `(warehouse_id, static_bin_id) WHERE rule_kind = 'static_bin' AND is_active = TRUE` (at most one active primary SKU per static `Bin`); `CHECK` enforcing valid static vs dynamic field combinations (`AC-01`, `AC-02`).

### `stock_quants`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL, FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation |
| `location_type` | `VARCHAR(24)` | `NOT NULL, CHECK IN ('bin', 'cart_user')` | Only physical `bin` and picker `cart_user` hold Stock Quants (`ADR-0002`) |
| `location_id` | `UUID` | `NOT NULL` | `bins.id` when `bin`; `users.id` when `cart_user` |
| `sku_id` | `UUID` | `NOT NULL, FK → skus(warehouse_id, id) ON DELETE RESTRICT` | Catalog SKU |
| `batch_id` | `UUID` | `NULL, FK → batches(warehouse_id, id) ON DELETE RESTRICT` | Required in app layer when `skus.track_batches = TRUE` |
| `quality_status` | `VARCHAR(16)` | `NOT NULL, CHECK IN ('good', 'defect', 'quarantine')` | Quality bucket |
| `quantity_on_hand` | `INTEGER` | `NOT NULL DEFAULT 0, CHECK (>= 0)` | Physical or cart units in `Base UoM` |
| `quantity_allocated` | `INTEGER` | `NOT NULL DEFAULT 0, CHECK (>= 0 AND <= quantity_on_hand)` | Reserved units (`0` on `cart_user`) |
| `quantity_expected` | `INTEGER` | `NOT NULL DEFAULT 0, CHECK (>= 0)` | Incoming committed units (`0` on `cart_user`) |
| `earliest_receipt_at` | `TIMESTAMPTZ` | `NULL` | Single FIFO receipt-age timestamp; `NULL` iff `quantity_on_hand = 0` (`AC-05`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | First quant creation |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last quant mutation |

**Aggregate root:** `stock_quants` (root).
**Access patterns:** Canonical row locking `ORDER BY location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC FOR UPDATE` (`ADR-0003`); FEFO/FIFO candidate selection by `(warehouse_id, sku_id, quality_status, location_type)`; Bin occupancy/capacity checks by `(warehouse_id, location_type, location_id)`.
**Constraints:** `UNIQUE (warehouse_id, id)`; `CONSTRAINT uq_stock_quants_natural_key UNIQUE NULLS NOT DISTINCT (warehouse_id, location_type, location_id, sku_id, batch_id, quality_status)` enabling race-free `ON CONFLICT DO NOTHING` upsert (`ADR-0003`); `CHECK` keeping `quantity_allocated <= quantity_on_hand`, zero `allocated`/`expected` on `cart_user`, and `earliest_receipt_at` non-null iff `quantity_on_hand > 0`.

### `stock_ledger_entries`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 (monotonic for keyset cursor) |
| `warehouse_id` | `UUID` | `NOT NULL, FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation |
| `sku_id` | `UUID` | `NOT NULL, FK → skus(warehouse_id, id) ON DELETE RESTRICT` | Catalog SKU |
| `batch_id` | `UUID` | `NULL, FK → batches(warehouse_id, id) ON DELETE RESTRICT` | Optional lot reference |
| `quality_status` | `VARCHAR(16)` | `NOT NULL, CHECK IN ('good', 'defect', 'quarantine')` | Quality bucket |
| `quantity` | `INTEGER` | `NOT NULL, CHECK (> 0)` | Positive transfer quantity in `Base UoM` (`ADR-0002`) |
| `from_location_type` | `VARCHAR(24)` | `NOT NULL, CHECK IN ('bin', 'cart_user', 'external_supplier', 'shipped', 'lost_and_found')` | Source endpoint |
| `from_location_id` | `UUID` | `NULL` | Non-null iff `from_location_type IN ('bin', 'cart_user')` |
| `to_location_type` | `VARCHAR(24)` | `NOT NULL, CHECK IN ('bin', 'cart_user', 'external_supplier', 'shipped', 'lost_and_found')` | Destination endpoint |
| `to_location_id` | `UUID` | `NULL` | Non-null iff `to_location_type IN ('bin', 'cart_user')` |
| `movement_kind` | `VARCHAR(32)` | `NOT NULL, CHECK IN ('manual_move', 'adjustment', 'receipt', 'pick', 'putback', 'dispatch')` | Movement classification |
| `reason_code` | `VARCHAR(32)` | `NULL, CHECK IN ('opening_balance', 'found_stock', 'damage_write_off', 'missing_write_off', 'cycle_count_variance', 'other')` | Required when `movement_kind = 'adjustment'` (`AC-03`, `AC-04`) |
| `reason_explanation` | `TEXT` | `NULL` | Required non-empty when `reason_code = 'other'` |
| `putaway_rule_id` | `UUID` | `NULL, FK → putaway_rules(warehouse_id, id) ON DELETE RESTRICT` | Optional rule that guided putaway (`AC-02` delete guard) |
| `operation_reference` | `VARCHAR(120)` | `NULL` | Caller-supplied reference (e.g. ASN/order/adjustment ref, `AC-13`) |
| `actor_user_id` | `UUID` | `NOT NULL, FK → users(id) ON DELETE RESTRICT` | Authenticated actor |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Immutable ledger timestamp |

**Aggregate root:** `stock_ledger_entries` (append-only root).
**Access patterns:** Keyset cursor browse (`SCR-02`, `<= 100` rows/page) on `(warehouse_id, created_at DESC, id DESC)`; filtered browse by SKU or source/destination location; zero-sum reconciliation totals by boundary endpoint (`external_supplier`, `shipped`, `lost_and_found`).
**Constraints:** `CHECK` enforcing `quantity > 0`, distinct source and destination endpoints, endpoint ID presence matching `location_type`, mandatory `reason_code` on adjustments, and non-empty `reason_explanation` for `other`.

### `expected_commitments`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL, FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation |
| `bin_id` | `UUID` | `NOT NULL, FK → bins(warehouse_id, id) ON DELETE RESTRICT` | Target physical Bin |
| `sku_id` | `UUID` | `NOT NULL, FK → skus(warehouse_id, id) ON DELETE RESTRICT` | Expected SKU |
| `batch_id` | `UUID` | `NULL, FK → batches(warehouse_id, id) ON DELETE RESTRICT` | Optional Batch |
| `quality_status` | `VARCHAR(16)` | `NOT NULL, CHECK IN ('good', 'defect', 'quarantine')` | Expected quality status |
| `quantity` | `INTEGER` | `NOT NULL, CHECK (> 0)` | Committed expected units in `Base UoM` |
| `putaway_rule_id` | `UUID` | `NULL, FK → putaway_rules(warehouse_id, id) ON DELETE RESTRICT` | Rule that selected the target Bin (`AC-02`) |
| `source_reference` | `VARCHAR(120)` | `NOT NULL` | Caller-supplied inbound/putaway reference |
| `status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'active', CHECK IN ('active', 'consumed', 'released')` | Commitment lifecycle (`ADR-0006`) |
| `is_unplaced` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Set `TRUE` only when `Soft Freeze` redirect finds no eligible fallback Bin (`AC-09`) |
| `created_by_user_id` | `UUID` | `NOT NULL, FK → users(id) ON DELETE RESTRICT` | Committing actor |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Commitment creation time |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last redirect/consume/release time |

**Aggregate root:** `expected_commitments` (root).
**Access patterns:** `Soft Freeze` redirect lookup on `(warehouse_id, bin_id, status)`; `CatalogUsagePort` weight/dimension checks on `(warehouse_id, sku_id, status)`; `AC-02` putaway-rule reference check on `(warehouse_id, putaway_rule_id)`.
**Constraints:** `CHECK (quantity > 0)`, `CHECK (status = 'active' OR is_unplaced = FALSE)`.

### `inventory_write_rate_limit_events`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL, FK → warehouses(id) ON DELETE CASCADE` | Tenant scope (`<= 60/min per (Account Holder, warehouse)`) |
| `user_id` | `UUID` | `NOT NULL, FK → users(id) ON DELETE CASCADE` | Actor Account Holder |
| `attempted_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Sliding-window timestamp (`ADR-0008`) |

**Aggregate root:** `inventory_write_rate_limit_events` (root).
**Access patterns:** Sliding-window count and oldest-timestamp lookup on `(warehouse_id, user_id, attempted_at DESC)`.

## Indexes

| Index | Columns | Query it serves |
|---|---|---|
| `uq_putaway_rules_active_static_bin` | `(warehouse_id, static_bin_id) WHERE rule_kind = 'static_bin' AND is_active = TRUE` | `US-01` (`AC-01`, `AC-02`) — enforces max one active primary SKU per static `Bin` |
| `idx_putaway_rules_warehouse_static_lookup` | `(warehouse_id, sku_id, is_active, priority_rank) WHERE rule_kind = 'static_bin'` | `US-05` (`AC-09`) — Tier 2 bound static-bin lookup in Putaway cascade |
| `idx_putaway_rules_warehouse_dynamic_lookup` | `(warehouse_id, is_active, priority_rank, created_at) WHERE rule_kind = 'dynamic'` | `US-05` (`AC-09`) — Tier 3 dynamic Putaway Rule evaluation |
| `idx_putaway_rules_warehouse_sku_category` | `(warehouse_id, sku_category_id) WHERE sku_category_id IS NOT NULL` | `AC-12(b)` `CatalogUsagePort` — SKU Category deactivation/delete guard + FK index |
| `idx_putaway_rules_warehouse_target_zone` | `(warehouse_id, target_zone_id) WHERE target_zone_id IS NOT NULL` | FK index on `target_zone_id` |
| `idx_putaway_rules_warehouse_static_bin` | `(warehouse_id, static_bin_id) WHERE static_bin_id IS NOT NULL` | `AC-12(a)` `BinOccupancyPort` — historical/active static-bin rule reference check + FK index |
| `idx_stock_quants_warehouse_sku_fefo` | `(warehouse_id, sku_id, quality_status, location_type) WHERE quantity_on_hand > quantity_allocated` | `US-04` (`AC-07`, `AC-08`, `SCR-08`) — eligible Storage Stock Quant lookup for FEFO/FIFO Allocation |
| `idx_stock_quants_warehouse_location` | `(warehouse_id, location_type, location_id)` | `US-03`/`US-05`/`US-06`/`AC-12(a)` — Bin capacity calculation, `BinOccupancyPort`, and `SCR-01` browse |
| `idx_stock_quants_warehouse_batch` | `(warehouse_id, batch_id) WHERE batch_id IS NOT NULL` | `AC-12(b)` `CatalogUsagePort` Batch usage guard + FK index |
| `idx_stock_ledger_entries_warehouse_created_id` | `(warehouse_id, created_at DESC, id DESC)` | `US-06` (`AC-10`, `SCR-02`) — bounded keyset cursor pagination (`<= 100` rows/page) |
| `idx_stock_ledger_entries_warehouse_sku_created` | `(warehouse_id, sku_id, created_at DESC, id DESC)` | `US-06` (`SCR-02`) SKU filter + `AC-12(b)` `CatalogUsagePort` SKU history check |
| `idx_stock_ledger_entries_warehouse_from_location` | `(warehouse_id, from_location_type, from_location_id, created_at DESC) WHERE from_location_id IS NOT NULL` | `US-06` (`SCR-02`) location filter + `AC-12(a)` `BinOccupancyPort` |
| `idx_stock_ledger_entries_warehouse_to_location` | `(warehouse_id, to_location_type, to_location_id, created_at DESC) WHERE to_location_id IS NOT NULL` | `US-06` (`SCR-02`) location filter + `AC-12(a)` `BinOccupancyPort` |
| `idx_stock_ledger_entries_warehouse_putaway_rule` | `(warehouse_id, putaway_rule_id) WHERE putaway_rule_id IS NOT NULL` | `US-01` (`AC-02`, `SCR-07`) hard-delete reference check + FK index |
| `idx_stock_ledger_entries_warehouse_batch` | `(warehouse_id, batch_id) WHERE batch_id IS NOT NULL` | `AC-12(b)` `CatalogUsagePort` Batch history check + FK index |
| `idx_stock_ledger_entries_actor_user` | `(actor_user_id)` | FK index on `actor_user_id` |
| `idx_expected_commitments_warehouse_bin_active` | `(warehouse_id, bin_id, status)` | `US-05` (`AC-09`, `AC-12`) `Soft Freeze` redirect + `BinOccupancyPort` + `SCR-01` `is_unplaced` alert |
| `idx_expected_commitments_warehouse_sku_active` | `(warehouse_id, sku_id, status)` | `AC-12(b)` `CatalogUsagePort` physical Bin weight/dimension guard + FK index |
| `idx_expected_commitments_warehouse_putaway_rule` | `(warehouse_id, putaway_rule_id) WHERE putaway_rule_id IS NOT NULL` | `US-01` (`AC-02`, `SCR-07`) hard-delete reference check + FK index |
| `idx_expected_commitments_warehouse_batch` | `(warehouse_id, batch_id) WHERE batch_id IS NOT NULL` | FK index on `batch_id` |
| `idx_expected_commitments_created_by` | `(created_by_user_id)` | FK index on `created_by_user_id` |
| `idx_inventory_write_rate_limit_events_warehouse_user_attempted` | `(warehouse_id, user_id, attempted_at DESC)` | `§6.1` (`ADR-0008`) — sliding-window `<= 60 req/min` write rate-limit check |

## Test fixtures

No PII or production seeds live in `migrations/`. Integration and unit tests construct deterministic UUIDv7 test fixtures via factory functions in `src/modules/inventory/infrastructure/*.integration.test.ts` (using `admin@example.test` / `user-<uuid>@example.test` synthetic identities):

- `buildPutawayRuleInput(overrides)` — constructs valid static-bin or dynamic `PutawayRule` payloads (`priorityRank: 1`, `Storage` zone or `Tier Level` range).
- `buildStockQuantRecord(overrides)` — inserts deterministic `stock_quants` rows (`locationType: "bin"`, `qualityStatus: "good"`, `quantityOnHand`, `quantityAllocated`, `earliestReceiptAt`) for concurrency and FEFO/FIFO tests.
- `buildExpectedCommitmentRecord(overrides)` — creates active `expected_commitments` rows + matching `quantity_expected` on `stock_quants` for `Soft Freeze` redirect tests.
