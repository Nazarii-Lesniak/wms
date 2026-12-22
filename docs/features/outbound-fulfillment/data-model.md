---
status: Draft
owner: "Backend Lead"
reviewers: []
updated_at: "2026-12-21"
feature_size: "L"
---

# Data model — outbound-fulfillment

## ER diagram

```mermaid
erDiagram
    WAREHOUSES ||--o{ OUTBOUND_ORDERS : owns
    WAREHOUSES ||--o{ OUTBOUND_ORDER_LINES : owns
    WAREHOUSES ||--o{ OUTBOUND_ORDER_ALLOCATIONS : owns
    WAREHOUSES ||--o{ OUTBOUND_SHIPPING_PARCELS : owns
    WAREHOUSES ||--o{ OUTBOUND_SHIPPING_PARCEL_ITEMS : owns
    WAREHOUSES ||--o{ OUTBOUND_DISCREPANCIES : owns
    WAREHOUSES ||--o{ WAREHOUSE_TASKS : owns
    PARTNERS ||--o{ OUTBOUND_ORDERS : orders_as_customer
    USERS ||--o{ OUTBOUND_ORDERS : manages_lifecycle
    OUTBOUND_ORDERS ||--o{ OUTBOUND_ORDER_LINES : contains
    SKUS ||--o{ OUTBOUND_ORDER_LINES : requests_sku
    SKU_PACKAGING ||--o{ OUTBOUND_ORDER_LINES : requests_pack
    OUTBOUND_ORDERS ||--o{ OUTBOUND_ORDER_ALLOCATIONS : reserves_and_tracks
    OUTBOUND_ORDER_LINES ||--o{ OUTBOUND_ORDER_ALLOCATIONS : fulfills_line
    SKUS ||--o{ OUTBOUND_ORDER_ALLOCATIONS : holds_sku
    BATCHES ||--o{ OUTBOUND_ORDER_ALLOCATIONS : holds_lot
    OUTBOUND_ORDERS ||--o{ OUTBOUND_SHIPPING_PARCELS : packs_into
    BINS ||--o{ OUTBOUND_SHIPPING_PARCELS : staged_at_expedition
    USERS ||--o{ OUTBOUND_SHIPPING_PARCELS : packed_by
    OUTBOUND_SHIPPING_PARCELS ||--o{ OUTBOUND_SHIPPING_PARCEL_ITEMS : contains
    OUTBOUND_ORDER_LINES ||--o{ OUTBOUND_SHIPPING_PARCEL_ITEMS : allocates_line
    SKUS ||--o{ OUTBOUND_SHIPPING_PARCEL_ITEMS : contains_sku
    BATCHES ||--o{ OUTBOUND_SHIPPING_PARCEL_ITEMS : contains_lot
    OUTBOUND_ORDERS ||--o{ OUTBOUND_DISCREPANCIES : flags_discrepancy
    OUTBOUND_ORDER_LINES ||--o{ OUTBOUND_DISCREPANCIES : affects_line
    SKUS ||--o{ OUTBOUND_DISCREPANCIES : affects_sku
    BATCHES ||--o{ OUTBOUND_DISCREPANCIES : affects_lot
    BINS ||--o{ OUTBOUND_DISCREPANCIES : staged_at_packing
    BINS ||--o{ OUTBOUND_DISCREPANCIES : routes_to_quarantine
    USERS ||--o{ OUTBOUND_DISCREPANCIES : reports_or_resolves
    OUTBOUND_ORDERS ||--o{ WAREHOUSE_TASKS : spawns_pick_or_putback
    BINS ||--o{ WAREHOUSE_TASKS : source_or_target_bin
    EXPECTED_COMMITMENTS ||--o{ WAREHOUSE_TASKS : reserves_putback_target
    USERS ||--o{ WAREHOUSE_TASKS : claims_or_reclaims

    OUTBOUND_ORDERS {
        uuid id PK
        uuid warehouse_id FK
        varchar order_number UK
        uuid partner_id FK
        varchar status
        boolean is_vip
        boolean is_short_shipped
        text notes
        varchar hold_kind
        varchar hold_reason_code
        text hold_reason_explanation
        uuid hold_set_by_user_id FK
        timestamptz hold_set_at
        varchar hold_resolution_action
        varchar hold_resolution_reason_code
        text hold_resolution_explanation
        uuid hold_resolved_by_user_id FK
        timestamptz hold_resolved_at
        varchar short_ship_reason_code
        text short_ship_reason_explanation
        varchar cancel_reason_code
        text cancel_reason_explanation
        uuid created_by_user_id FK
        uuid allocated_by_user_id FK
        timestamptz allocated_at
        timestamptz picking_started_at
        timestamptz picked_at
        uuid checked_by_user_id FK
        timestamptz checked_at
        uuid packed_by_user_id FK
        timestamptz packed_at
        uuid shipped_by_user_id FK
        timestamptz shipped_at
        uuid cancelled_by_user_id FK
        timestamptz cancelled_at
        timestamptz created_at
        timestamptz updated_at
    }

    OUTBOUND_ORDER_LINES {
        uuid id PK
        uuid warehouse_id FK
        uuid outbound_order_id FK
        uuid sku_id FK
        uuid sku_packaging_id FK
        integer requested_quantity
        timestamptz created_at
        timestamptz updated_at
    }

    OUTBOUND_ORDER_ALLOCATIONS {
        uuid id PK
        uuid warehouse_id FK
        uuid outbound_order_id FK
        uuid outbound_order_line_id FK
        uuid sku_id FK
        uuid batch_id FK
        varchar stage
        varchar location_type
        uuid location_id
        integer quantity
        timestamptz created_at
        timestamptz updated_at
    }

    OUTBOUND_SHIPPING_PARCELS {
        uuid id PK
        uuid warehouse_id FK
        uuid outbound_order_id FK
        integer parcel_sequence
        integer total_parcels
        varchar parcel_barcode UK
        uuid expedition_bin_id FK
        varchar status
        uuid packed_by_user_id FK
        timestamptz created_at
        timestamptz updated_at
    }

    OUTBOUND_SHIPPING_PARCEL_ITEMS {
        uuid id PK
        uuid warehouse_id FK
        uuid parcel_id FK
        uuid outbound_order_line_id FK
        uuid sku_id FK
        uuid batch_id FK
        integer quantity
        timestamptz created_at
    }

    OUTBOUND_DISCREPANCIES {
        uuid id PK
        uuid warehouse_id FK
        uuid outbound_order_id FK
        uuid outbound_order_line_id FK
        uuid sku_id FK
        uuid batch_id FK
        uuid source_packing_bin_id FK
        varchar discrepancy_kind
        integer quantity
        varchar reason_code
        text reason_explanation
        uuid reported_by_user_id FK
        timestamptz reported_at
        varchar resolution_status
        uuid target_quarantine_bin_id FK
        uuid resolved_by_user_id FK
        timestamptz resolved_at
        varchar resolution_reason_code
        text resolution_reason_explanation
        timestamptz created_at
        timestamptz updated_at
    }

    WAREHOUSE_TASKS {
        uuid id PK
        uuid warehouse_id FK
        varchar task_type
        varchar status
        boolean is_vip
        boolean needs_target_bin
        varchar source_origin
        uuid outbound_order_id FK
        uuid source_bin_id FK
        uuid target_bin_id FK
        uuid expected_commitment_id FK
        uuid sku_id FK
        uuid batch_id FK
        integer quantity
        uuid assigned_to_user_id FK
        timestamptz created_at
        timestamptz updated_at
    }
```

## Entities

All new tables follow the repository's detected PostgreSQL 18 + Drizzle ORM conventions (`docs/adr/0003`, `migrations/0001`–`0033`): app-generated RFC 9562 UUIDv7 PKs (`generateUuidV7()`), non-abbreviated `snake_case` identifiers, `warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE`, composite tenant-scoped foreign keys `(warehouse_id, <ref>_id)`, named `CHECK` constraints (`chk_*`) including paired `other` explanation checks, zero business-logic triggers/stored procedures, and `TIMESTAMPTZ NOT NULL DEFAULT NOW()` audit timestamps.

### Aggregate root: `outbound_orders`

#### `outbound_orders`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK`, app-generated (UUID v7) | Monotonic RFC 9562 UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation boundary |
| `order_number` | `VARCHAR(40)` | `NOT NULL`, `CHECK (~ '^[A-Z0-9_-]{1,40}$')` | Human-readable warehouse-unique order code (`uq_outbound_orders_warehouse_order_number`) |
| `partner_id` | `UUID` | `NOT NULL`, composite `FK → partners(warehouse_id, id) ON DELETE RESTRICT` | Active `customer` or `both` Partner (`AC-01`, `AC-02`) |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'new'`, `CHECK IN ('new','allocated','in_picking','picked','checked','packed','shipped','cancelled')` | Strict lifecycle state machine (`AC-01`–`AC-12`) |
| `is_vip` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Priority flag synced to open `pick` task (`AC-03`) |
| `is_short_shipped` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | True when fulfilled below original requested qty (`AC-05`, `AC-08`) |
| `notes` | `TEXT` | `NULL`, `CHECK (char_length <= 1000)` | Optional dispatcher notes |
| `hold_kind` | `VARCHAR(32)` | `NULL`, `CHECK IN ('checker_discrepancy','soft_freeze','batch_hold','expired_batch')` | Non-destructive orthogonal supervisor hold (`ADR-0006`); allowed only in `in_picking`..`packed` |
| `hold_reason_code` | `VARCHAR(32)` | `NULL`, `CHECK IN ('missing_units','damaged_during_picking','wrong_sku_or_batch','packaging_damaged','bin_soft_frozen','batch_on_hold','batch_expired','other')` | Reason code recorded when hold was triggered |
| `hold_reason_explanation` | `TEXT` | `NULL` | Mandatory non-empty when `hold_reason_code = 'other'` |
| `hold_set_by_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE RESTRICT` | Actor who flagged or triggered the hold |
| `hold_set_at` | `TIMESTAMPTZ` | `NULL` | Timestamp hold was activated |
| `hold_resolution_action` | `VARCHAR(32)` | `NULL`, `CHECK IN ('reallocated_resumed','approved_short_ship','cancelled')` | Last supervisor hold resolution action (`SCR-09`) |
| `hold_resolution_reason_code` | `VARCHAR(32)` | `NULL`, `CHECK IN ('bin_unfrozen_resumed','batch_hold_lifted','replenished_reallocated','approved_short_ship','cancelled_by_supervisor','other')` | Canonical hold-resolution `Reason Code` (`spec.md` §8 OQ #3) |
| `hold_resolution_explanation` | `TEXT` | `NULL` | Mandatory non-empty when `hold_resolution_reason_code = 'other'` |
| `hold_resolved_by_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE RESTRICT` | Supervisor who resolved the hold |
| `hold_resolved_at` | `TIMESTAMPTZ` | `NULL` | Timestamp hold was resolved |
| `short_ship_reason_code` | `VARCHAR(32)` | `NULL`, `CHECK IN ('stock_not_found','damaged_on_shelf','expired_on_shelf','batch_hold_blocked','partial_stock_approved','other')` | Required when `is_short_shipped = TRUE` (`spec.md` §8 OQ #3) |
| `short_ship_reason_explanation` | `TEXT` | `NULL` | Mandatory non-empty when `short_ship_reason_code = 'other'` |
| `cancel_reason_code` | `VARCHAR(32)` | `NULL`, `CHECK IN ('customer_cancelled','out_of_stock_unresolvable','damaged_or_expired_lot','order_entry_error','other')` | Mandatory for post-pick cancel & 0-qty auto-cancel (`spec.md` §8 OQ #3) |
| `cancel_reason_explanation` | `TEXT` | `NULL` | Mandatory non-empty when `cancel_reason_code = 'other'` |
| `created_by_user_id` | `UUID` | `NOT NULL`, `FK → users(id) ON DELETE RESTRICT` | Creator (`WMS Operator / Dispatcher`) |
| `allocated_by_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE RESTRICT` | Actor who executed `New -> Allocated` |
| `allocated_at` | `TIMESTAMPTZ` | `NULL` | Timestamp of `FEFO / FIFO Allocation` |
| `picking_started_at` | `TIMESTAMPTZ` | `NULL` | Timestamp picking task was claimed (`Allocated -> In Picking`) |
| `picked_at` | `TIMESTAMPTZ` | `NULL` | Timestamp of `Packing` drop-off (`In Picking -> Picked`) |
| `checked_by_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE RESTRICT` | `Checker` who confirmed `Picked -> Checked` |
| `checked_at` | `TIMESTAMPTZ` | `NULL` | Timestamp of verification |
| `packed_by_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE RESTRICT` | `Packer` who confirmed `Checked -> Packed` |
| `packed_at` | `TIMESTAMPTZ` | `NULL` | Timestamp of `Expedition` staging |
| `shipped_by_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE RESTRICT` | `Loader / Shipper` who confirmed terminal `Packed -> Shipped` |
| `shipped_at` | `TIMESTAMPTZ` | `NULL` | Timestamp of final shipment write-off |
| `cancelled_by_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE RESTRICT` | Actor who cancelled the order |
| `cancelled_at` | `TIMESTAMPTZ` | `NULL` | Timestamp of cancellation |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Aggregate root:** root.
**Access patterns:** Directory browse/filter by status & VIP → `idx_outbound_orders_warehouse_status_vip_created`; supervisor hold queue & AC-16b last-`Quarantine`-bin guard → `idx_outbound_orders_warehouse_hold`; Partner lookup & `CatalogUsagePort` → `idx_outbound_orders_warehouse_partner`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `UNIQUE (warehouse_id, order_number)`, composite FK `(warehouse_id, partner_id) → partners(warehouse_id, id)`, lifecycle/hold/reason-code `CHECK` constraints.

---

#### `outbound_order_lines`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK`, app-generated (UUID v7) | |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | |
| `outbound_order_id` | `UUID` | `NOT NULL`, composite `FK → outbound_orders(warehouse_id, id) ON DELETE CASCADE` | Deleting a `New` order cascades its lines (`AC-01`) |
| `sku_id` | `UUID` | `NOT NULL`, composite `FK → skus(warehouse_id, id) ON DELETE RESTRICT` | Active SKU (`AC-02`) |
| `sku_packaging_id` | `UUID` | `NULL`, composite `FK → sku_packaging(warehouse_id, id) ON DELETE RESTRICT` | Optional active packaging unit used for entry (`AC-01`, `AC-02`) |
| `requested_quantity` | `INTEGER` | `NOT NULL`, `CHECK (> 0)` | Integer `Base UoM` (`AC-02`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Aggregate root:** `outbound_orders`.
**Access patterns:** Order detail load → `idx_outbound_order_lines_warehouse_order`; SKU directory filter & `CatalogUsagePort` → `idx_outbound_order_lines_warehouse_sku`; packaging `CatalogUsagePort` → `idx_outbound_order_lines_warehouse_sku_packaging`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `UNIQUE (warehouse_id, outbound_order_id, sku_id)` (blocks duplicate SKU lines per `AC-02`).

---

#### `outbound_order_allocations`

Tracks every per-order bound stock slice from `FEFO / FIFO Allocation` in `Storage` through `cart_user_<id>`, `Packing`, `Expedition`, and cancelled `Putback Task` return (`ADR-0003`). Keeps `stock_quants` aggregate while enforcing exact per-order isolation (`AC-12`, `AC-16a/f`).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK`, app-generated (UUID v7) | |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | |
| `outbound_order_id` | `UUID` | `NOT NULL`, composite `FK → outbound_orders(warehouse_id, id) ON DELETE RESTRICT` | |
| `outbound_order_line_id` | `UUID` | `NOT NULL`, composite `FK → outbound_order_lines(warehouse_id, id) ON DELETE RESTRICT` | |
| `sku_id` | `UUID` | `NOT NULL`, composite `FK → skus(warehouse_id, id) ON DELETE RESTRICT` | |
| `batch_id` | `UUID` | `NULL`, composite `FK → batches(warehouse_id, id) ON DELETE RESTRICT` | Nullable for non-batch SKUs |
| `stage` | `VARCHAR(24)` | `NOT NULL`, `CHECK IN ('allocated_storage','in_cart','staged_packing','staged_expedition','putback_pending','shipped','quarantined','written_off','released')` | Bound-stock lifecycle stage |
| `location_type` | `VARCHAR(24)` | `NOT NULL`, `CHECK IN ('bin','cart_user')` | Matches `stock_quants.location_type` |
| `location_id` | `UUID` | `NOT NULL` | `bins.id` when `location_type = 'bin'`; `users.id` when `location_type = 'cart_user'` |
| `quantity` | `INTEGER` | `NOT NULL`, `CHECK (> 0)` | Integer `Base UoM` bound to this order |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Used for oldest-order-first AC-16a split retargeting |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Aggregate root:** `outbound_orders`.
**Access patterns:** Pick stops, verification, packing, shipping, cancel snapshots → `idx_outbound_order_allocations_warehouse_order_stage`; AC-16a manual Storage move retargeting (oldest-first) & AC-16b bin occupancy & cart reconciliation → `idx_outbound_order_allocations_warehouse_location_active`; `Batch Hold` / expiry re-check → `idx_outbound_order_allocations_warehouse_batch`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `chk_outbound_order_allocations_stage_location_type` enforcing `in_cart -> cart_user` and `allocated_storage`/`staged_packing`/`staged_expedition -> bin`.
**Reconciliation invariant:** For every physical `Bin` in a warehouse, `stock_quants.quantity_allocated = SUM(outbound_order_allocations.quantity) WHERE location_type = 'bin' AND stage IN ('allocated_storage', 'staged_packing', 'staged_expedition', 'putback_pending')`.

---

#### `outbound_shipping_parcels`

Flat numbered outbound packages (`1/N..N/N`) owned by `outbound_orders` (`ADR-0008`; zero nested LPN hierarchy).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK`, app-generated (UUID v7) | |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | |
| `outbound_order_id` | `UUID` | `NOT NULL`, composite `FK → outbound_orders(warehouse_id, id) ON DELETE RESTRICT` | |
| `parcel_sequence` | `INTEGER` | `NOT NULL`, `CHECK (> 0)` | `1..N` |
| `total_parcels` | `INTEGER` | `NOT NULL`, `CHECK (> 0 AND parcel_sequence <= total_parcels)` | Locked `N` on `Checked -> Packed` |
| `parcel_barcode` | `VARCHAR(64)` | `NOT NULL`, `CHECK (~ '^[A-Z0-9_-]{1,64}$')` | Warehouse-unique scannable Code128/QR identifier |
| `expedition_bin_id` | `UUID` | `NOT NULL`, composite `FK → bins(warehouse_id, id) ON DELETE RESTRICT` | Target `Expedition` Zone `Bin` |
| `status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'active'`, `CHECK IN ('active','shipped','voided')` | `voided` if `Packed` order is post-pick cancelled |
| `packed_by_user_id` | `UUID` | `NOT NULL`, `FK → users(id) ON DELETE RESTRICT` | `Packer` actor |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Aggregate root:** `outbound_orders`.
**Access patterns:** Label printing (`SCR-07`) & loading scan verification (`SCR-08`) → `idx_outbound_shipping_parcels_warehouse_order`; `Expedition` bin occupancy → `idx_outbound_shipping_parcels_warehouse_expedition_bin`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `UNIQUE (warehouse_id, parcel_barcode)`, `UNIQUE (warehouse_id, outbound_order_id, parcel_sequence)`.

---

#### `outbound_shipping_parcel_items`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK`, app-generated (UUID v7) | |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | |
| `parcel_id` | `UUID` | `NOT NULL`, composite `FK → outbound_shipping_parcels(warehouse_id, id) ON DELETE CASCADE` | |
| `outbound_order_line_id` | `UUID` | `NOT NULL`, composite `FK → outbound_order_lines(warehouse_id, id) ON DELETE RESTRICT` | |
| `sku_id` | `UUID` | `NOT NULL`, composite `FK → skus(warehouse_id, id) ON DELETE RESTRICT` | |
| `batch_id` | `UUID` | `NULL`, composite `FK → batches(warehouse_id, id) ON DELETE RESTRICT` | |
| `quantity` | `INTEGER` | `NOT NULL`, `CHECK (> 0)` | Integer `Base UoM` assigned to this parcel |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Append-only once locked at `Checked -> Packed` |

**Aggregate root:** `outbound_orders` (via `outbound_shipping_parcels`).
**Access patterns:** Parcel label contents (`SCR-07`) → `idx_outbound_shipping_parcel_items_warehouse_parcel`; 100% verified unit assignment check (`AC-09`, `AC-10`) → `idx_outbound_shipping_parcel_items_warehouse_line`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `UNIQUE NULLS NOT DISTINCT (warehouse_id, parcel_id, outbound_order_line_id, batch_id)`.

---

#### `outbound_discrepancies`

Records `Checker` shortages and damaged units at `Packing` and their `Warehouse Manager / Supervisor` resolution (`AC-08`).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK`, app-generated (UUID v7) | |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | |
| `outbound_order_id` | `UUID` | `NOT NULL`, composite `FK → outbound_orders(warehouse_id, id) ON DELETE RESTRICT` | |
| `outbound_order_line_id` | `UUID` | `NOT NULL`, composite `FK → outbound_order_lines(warehouse_id, id) ON DELETE RESTRICT` | |
| `sku_id` | `UUID` | `NOT NULL`, composite `FK → skus(warehouse_id, id) ON DELETE RESTRICT` | |
| `batch_id` | `UUID` | `NULL`, composite `FK → batches(warehouse_id, id) ON DELETE RESTRICT` | |
| `source_packing_bin_id` | `UUID` | `NOT NULL`, composite `FK → bins(warehouse_id, id) ON DELETE RESTRICT` | `Packing` Bin where discrepancy was discovered |
| `discrepancy_kind` | `VARCHAR(16)` | `NOT NULL`, `CHECK IN ('shortage','damaged')` | Determines `lost_and_found` vs `Quarantine` (`defect`) disposition |
| `quantity` | `INTEGER` | `NOT NULL`, `CHECK (> 0)` | Discrepancy units in `Base UoM` |
| `reason_code` | `VARCHAR(32)` | `NOT NULL`, `CHECK IN ('missing_units','damaged_during_picking','wrong_sku_or_batch','packaging_damaged','other')` | Canonical `Checker` discrepancy `Reason Code` (`spec.md` §8 OQ #3) |
| `reason_explanation` | `TEXT` | `NULL` | Mandatory non-empty when `reason_code = 'other'` |
| `reported_by_user_id` | `UUID` | `NOT NULL`, `FK → users(id) ON DELETE RESTRICT` | `Checker` actor |
| `reported_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `resolution_status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'open'`, `CHECK IN ('open','resolved_short_ship','resolved_cancelled')` | |
| `target_quarantine_bin_id` | `UUID` | `NULL`, composite `FK → bins(warehouse_id, id) ON DELETE RESTRICT` | Set only when `discrepancy_kind = 'damaged'` on resolution |
| `resolved_by_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE RESTRICT` | `Warehouse Manager / Supervisor` |
| `resolved_at` | `TIMESTAMPTZ` | `NULL` | |
| `resolution_reason_code` | `VARCHAR(32)` | `NULL`, `CHECK IN ('bin_unfrozen_resumed','batch_hold_lifted','replenished_reallocated','approved_short_ship','cancelled_by_supervisor','other')` | Canonical resolution `Reason Code` |
| `resolution_reason_explanation` | `TEXT` | `NULL` | Mandatory non-empty when `resolution_reason_code = 'other'` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Aggregate root:** `outbound_orders`.
**Access patterns:** Supervisor resolution panel (`SCR-09`) → `idx_outbound_discrepancies_warehouse_order_status`; AC-16b last-`Quarantine`-bin guard → `idx_outbound_discrepancies_warehouse_open`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `chk_outbound_discrepancies_quarantine_bin_kind`, `chk_outbound_discrepancies_resolved_fields`, paired `other` explanation checks.

---

### Existing tables extended (additive / widening)

#### `auth_rate_limits` *(existing — `01_alter_auth_rate_limits_add_outbound_scope`)*

- Widens `chk_auth_rate_limits_scope` to add `'outbound_write'` alongside `'sign_in_pair'`, `'sign_in_ip'`, `'sign_up_ip'`, `'direct_add_user'`, `'inbound_tasks_write'` (`sad.md` §8, `spec.md` §6.1: `≤ 60 write requests/min per (Account Holder, warehouse)`).

#### `stock_ledger_entries` *(existing — `02_alter_stock_ledger_entries_add_outbound_reasons`)*

- Widens `chk_stock_ledger_entries_reason_code` to add outbound audit reason codes (`'outbound_shortage_write_off'`, `'outbound_damaged_quarantine'`, `'outbound_hold_quarantine'`, `'outbound_pick_reclaim'`, `'outbound_cart_handoff'`, `'outbound_putback_override'`). `movement_kind` (`'pick'`, `'putback'`, `'dispatch'`) and location types (`'bin'`, `'cart_user'`, `'shipped'`, `'lost_and_found'`) already exist in `migrations/0023`.

#### `warehouse_tasks` *(existing — `09_alter_warehouse_tasks_for_outbound`, ADR-0004)*

- Adds `outbound_order_id UUID` (composite `FK → outbound_orders(warehouse_id, id) ON DELETE RESTRICT`) and `is_vip BOOLEAN NOT NULL DEFAULT FALSE`.
- Drops `NOT NULL` on `source_bin_id`, `sku_id`, and `quantity` so multi-stop `pick` tasks and bin-level `blind_recount` tasks fit cleanly, guarded by per-type `chk_warehouse_tasks_type_columns`.
- Widens `task_type` to `('putaway', 'pick', 'putback', 'blind_recount')`, `status` to `('open', 'in_progress', 'bound_pending', 'completed', 'cancelled')`, and `source_origin` to include `'outbound_order'`, `'outbound_cancel_cart'`, `'outbound_cancel_staging'`, `'short_pick_freeze'`.
- Preserves existing `uq_warehouse_tasks_single_active_per_worker` (`WHERE status = 'in_progress'`) across `putaway`, `pick`, and `putback`, and adds partial unique index `uq_warehouse_tasks_open_blind_recount_per_bin` (`WHERE task_type = 'blind_recount' AND status IN ('open', 'in_progress')`) to deduplicate concurrent `Short-Pick` triggers (`AC-05`).
- Reuses existing `last_reclaim_reason_code` (`worker_off_shift`, `lost_device`, `role_changed`, `stalled_cart`, `other`) for stalled `In Picking` reclaim and existing `override_reason_code` (`bin_physically_full`, `bin_obstructed`, `damaged_rack`, `closer_slot`, `other`) for `Putback Task` target-`Bin` override (`spec.md` §8 OQ #3).

## Indexes

Every index below serves either a foreign key constraint or a concrete query from `sad.md` §6 sequence diagrams:

| Index | Table | Columns | Query it serves |
|---|---|---|---|
| `idx_outbound_orders_warehouse_status_vip_created` | `outbound_orders` | `(warehouse_id, status, is_vip DESC, created_at DESC, id DESC)` | `US-08` `SCR-01` directory browse/filter & VIP-first sorting (`AC-14`) |
| `idx_outbound_orders_warehouse_hold` | `outbound_orders` | `(warehouse_id, hold_kind, status) WHERE hold_kind IS NOT NULL` | `US-02`/`US-08` supervisor hold filter & `AC-16b` last-`Quarantine`-bin check |
| `idx_outbound_orders_warehouse_partner` | `outbound_orders` | `(warehouse_id, partner_id)` | FK `partner_id` + `US-08` Partner filter + `CatalogUsagePort` |
| `idx_outbound_orders_created_by` | `outbound_orders` | `(created_by_user_id)` | FK `created_by_user_id` |
| `idx_outbound_orders_allocated_by` | `outbound_orders` | `(allocated_by_user_id) WHERE allocated_by_user_id IS NOT NULL` | FK `allocated_by_user_id` |
| `idx_outbound_orders_checked_by` | `outbound_orders` | `(checked_by_user_id) WHERE checked_by_user_id IS NOT NULL` | FK `checked_by_user_id` |
| `idx_outbound_orders_packed_by` | `outbound_orders` | `(packed_by_user_id) WHERE packed_by_user_id IS NOT NULL` | FK `packed_by_user_id` |
| `idx_outbound_orders_shipped_by` | `outbound_orders` | `(shipped_by_user_id) WHERE shipped_by_user_id IS NOT NULL` | FK `shipped_by_user_id` |
| `idx_outbound_orders_cancelled_by` | `outbound_orders` | `(cancelled_by_user_id) WHERE cancelled_by_user_id IS NOT NULL` | FK `cancelled_by_user_id` |
| `idx_outbound_orders_hold_set_by` | `outbound_orders` | `(hold_set_by_user_id) WHERE hold_set_by_user_id IS NOT NULL` | FK `hold_set_by_user_id` |
| `idx_outbound_orders_hold_resolved_by` | `outbound_orders` | `(hold_resolved_by_user_id) WHERE hold_resolved_by_user_id IS NOT NULL` | FK `hold_resolved_by_user_id` |
| `idx_outbound_order_lines_warehouse_order` | `outbound_order_lines` | `(warehouse_id, outbound_order_id)` | FK `outbound_order_id` + `US-01`..`US-06` order detail load |
| `idx_outbound_order_lines_warehouse_sku` | `outbound_order_lines` | `(warehouse_id, sku_id)` | FK `sku_id` + `US-08` SKU filter + `CatalogUsagePort` |
| `idx_outbound_order_lines_warehouse_sku_packaging` | `outbound_order_lines` | `(warehouse_id, sku_packaging_id) WHERE sku_packaging_id IS NOT NULL` | FK `sku_packaging_id` + `CatalogUsagePort` |
| `idx_outbound_order_allocations_warehouse_order_stage` | `outbound_order_allocations` | `(warehouse_id, outbound_order_id, stage)` | FK `outbound_order_id` + `US-03`..`US-07` pick stops, check/pack/ship, cancel snapshot |
| `idx_outbound_order_allocations_warehouse_line` | `outbound_order_allocations` | `(warehouse_id, outbound_order_line_id)` | FK `outbound_order_line_id` + per-line picked/verified reconciliation |
| `idx_outbound_order_allocations_warehouse_location_active` | `outbound_order_allocations` | `(warehouse_id, location_type, location_id, stage, created_at ASC, id ASC) WHERE stage IN ('allocated_storage','in_cart','staged_packing','staged_expedition','putback_pending')` | `AC-16a` oldest-first manual move retargeting, `AC-16b` bin occupancy, `AC-12` co-mingled bin isolation |
| `idx_outbound_order_allocations_warehouse_sku` | `outbound_order_allocations` | `(warehouse_id, sku_id)` | FK `sku_id` + `CatalogUsagePort` |
| `idx_outbound_order_allocations_warehouse_batch` | `outbound_order_allocations` | `(warehouse_id, batch_id) WHERE batch_id IS NOT NULL` | FK `batch_id` + `AC-16c` live `Batch Hold`/expiry re-validation |
| `idx_outbound_shipping_parcels_warehouse_order` | `outbound_shipping_parcels` | `(warehouse_id, outbound_order_id, parcel_sequence ASC)` | FK `outbound_order_id` + `US-05` `SCR-07` label metadata & `US-06` `SCR-08` loading scan |
| `idx_outbound_shipping_parcels_warehouse_expedition_bin` | `outbound_shipping_parcels` | `(warehouse_id, expedition_bin_id, status)` | FK `expedition_bin_id` + `AC-16b` `Expedition` bin occupancy |
| `idx_outbound_shipping_parcels_packed_by` | `outbound_shipping_parcels` | `(packed_by_user_id)` | FK `packed_by_user_id` |
| `idx_outbound_shipping_parcel_items_warehouse_parcel` | `outbound_shipping_parcel_items` | `(warehouse_id, parcel_id)` | FK `parcel_id` + `SCR-07` parcel contents |
| `idx_outbound_shipping_parcel_items_warehouse_line` | `outbound_shipping_parcel_items` | `(warehouse_id, outbound_order_line_id)` | FK `outbound_order_line_id` + `AC-09`/`AC-10` 100% unit assignment check |
| `idx_outbound_shipping_parcel_items_warehouse_sku` | `outbound_shipping_parcel_items` | `(warehouse_id, sku_id)` | FK `sku_id` |
| `idx_outbound_shipping_parcel_items_warehouse_batch` | `outbound_shipping_parcel_items` | `(warehouse_id, batch_id) WHERE batch_id IS NOT NULL` | FK `batch_id` |
| `idx_outbound_discrepancies_warehouse_order_status` | `outbound_discrepancies` | `(warehouse_id, outbound_order_id, resolution_status)` | FK `outbound_order_id` + `US-02`/`US-04` `SCR-09` discrepancy resolution |
| `idx_outbound_discrepancies_warehouse_open` | `outbound_discrepancies` | `(warehouse_id, resolution_status, discrepancy_kind) WHERE resolution_status = 'open'` | `AC-16b` last-`Quarantine`-bin guard |
| `idx_outbound_discrepancies_warehouse_line` | `outbound_discrepancies` | `(warehouse_id, outbound_order_line_id)` | FK `outbound_order_line_id` |
| `idx_outbound_discrepancies_warehouse_sku` | `outbound_discrepancies` | `(warehouse_id, sku_id)` | FK `sku_id` |
| `idx_outbound_discrepancies_warehouse_batch` | `outbound_discrepancies` | `(warehouse_id, batch_id) WHERE batch_id IS NOT NULL` | FK `batch_id` |
| `idx_outbound_discrepancies_warehouse_source_bin` | `outbound_discrepancies` | `(warehouse_id, source_packing_bin_id)` | FK `source_packing_bin_id` |
| `idx_outbound_discrepancies_warehouse_quarantine_bin` | `outbound_discrepancies` | `(warehouse_id, target_quarantine_bin_id) WHERE target_quarantine_bin_id IS NOT NULL` | FK `target_quarantine_bin_id` |
| `idx_outbound_discrepancies_reported_by` | `outbound_discrepancies` | `(reported_by_user_id)` | FK `reported_by_user_id` |
| `idx_outbound_discrepancies_resolved_by` | `outbound_discrepancies` | `(resolved_by_user_id) WHERE resolved_by_user_id IS NOT NULL` | FK `resolved_by_user_id` |
| `uq_warehouse_tasks_open_blind_recount_per_bin` | `warehouse_tasks` | `UNIQUE (warehouse_id, source_bin_id) WHERE task_type = 'blind_recount' AND status IN ('open','in_progress')` | `US-03` `AC-05` deduplicating concurrent `Short-Pick` blind recounts |
| `idx_warehouse_tasks_warehouse_queue_vip` | `warehouse_tasks` | `(warehouse_id, status, is_vip DESC, created_at ASC, id ASC)` | `US-03`/`US-08` `SCR-03` VIP-first `FOR UPDATE SKIP LOCKED` queue claim & browse |
| `idx_warehouse_tasks_warehouse_outbound_order` | `warehouse_tasks` | `(warehouse_id, outbound_order_id, task_type, status) WHERE outbound_order_id IS NOT NULL` | FK `outbound_order_id` + VIP sync, post-pick cancel, and reclaim |
| `idx_warehouse_tasks_warehouse_bound_pending_worker` | `warehouse_tasks` | `(warehouse_id, assigned_to_user_id, created_at ASC, id ASC) WHERE status = 'bound_pending'` | `US-07` sibling cart-origin `Putback Task` auto-promotion & `AC-16d/e` active-work guard |

## Test fixtures

Test fixtures live in TypeScript integration test factories (never in `migrations/`). All synthetic emails/identities strictly use `@example.test` (`PII guard`):

- `createTestOutboundOrderFixture(db, overrides)` — builds a warehouse-scoped `outbound_orders` + `outbound_order_lines` aggregate for a synthetic `customer-<uuid>@example.test` Partner using deterministic UUIDv7 IDs.
- `createTestAllocatedOrderFixture(db, overrides)` — seeds `Storage` `Stock Quant` balances, executes `FEFO / FIFO Allocation`, and returns the `Allocated` order, `outbound_order_allocations` rows, and open `pick` task in `warehouse_tasks`.
- `createTestStagedOrderFixture(db, stage: 'picked' | 'checked' | 'packed', overrides)` — advances an order through `Packing` / `Expedition` (including `outbound_shipping_parcels` + `outbound_shipping_parcel_items` when `'packed'`) with balanced `stock_ledger_entries` for `Checker`, `Packer`, `Loader / Shipper`, and post-pick `Putback Task` integration tests.
