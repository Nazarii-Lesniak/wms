---
status: Draft
owner: "Backend Lead"
reviewers: []
updated_at: "2026-12-15"
feature_size: "M"
---

# Data model — inbound-receiving

## ER diagram

```mermaid
erDiagram
    WAREHOUSES ||--o{ ASNS : owns
    WAREHOUSES ||--o{ ASN_LINES : owns
    WAREHOUSES ||--o{ INBOUND_RECEIPT_BATCHES : owns
    WAREHOUSES ||--o{ QUARANTINE_DISPOSITIONS : owns
    WAREHOUSES ||--o{ WAREHOUSE_TASKS : owns
    PARTNERS ||--o{ ASNS : supplies
    USERS ||--o{ ASNS : manages
    ASNS ||--o{ ASN_LINES : contains
    SKUS ||--o{ ASN_LINES : expects_sku
    SKU_PACKAGING ||--o{ ASN_LINES : expects_pack
    ASNS ||--o{ INBOUND_RECEIPT_BATCHES : receives
    ASN_LINES ||--o{ INBOUND_RECEIPT_BATCHES : fulfills
    SKUS ||--o{ INBOUND_RECEIPT_BATCHES : receives_sku
    SKU_PACKAGING ||--o{ INBOUND_RECEIPT_BATCHES : scanned_pack
    BATCHES ||--o{ INBOUND_RECEIPT_BATCHES : receives_lot
    BINS ||--o{ INBOUND_RECEIPT_BATCHES : lands_in
    USERS ||--o{ INBOUND_RECEIPT_BATCHES : receives_by
    BINS ||--o{ QUARANTINE_DISPOSITIONS : holds_quarantine
    SKUS ||--o{ QUARANTINE_DISPOSITIONS : disposes_sku
    BATCHES ||--o{ QUARANTINE_DISPOSITIONS : disposes_lot
    USERS ||--o{ QUARANTINE_DISPOSITIONS : decides
    INBOUND_RECEIPT_BATCHES ||--o{ WAREHOUSE_TASKS : spawns_from_receipt
    QUARANTINE_DISPOSITIONS ||--o{ WAREHOUSE_TASKS : spawns_from_release
    BINS ||--o{ WAREHOUSE_TASKS : source_bin
    BINS ||--o{ WAREHOUSE_TASKS : target_bin
    EXPECTED_COMMITMENTS ||--o{ WAREHOUSE_TASKS : reserves_target
    SKUS ||--o{ WAREHOUSE_TASKS : moves_sku
    BATCHES ||--o{ WAREHOUSE_TASKS : moves_lot
    USERS ||--o{ WAREHOUSE_TASKS : claims_or_reclaims

    ASNS {
        uuid id PK
        uuid warehouse_id FK
        varchar asn_number
        uuid partner_id FK
        varchar status
        date expected_arrival_date
        text notes
        varchar discrepancy_reason_code
        text discrepancy_reason_explanation
        varchar closure_reason_code
        text closure_reason_explanation
        uuid created_by_user_id FK
        uuid released_by_user_id FK
        timestamptz released_at
        timestamptz receiving_started_at
        timestamptz receiving_finished_at
        uuid closed_by_user_id FK
        timestamptz closed_at
        uuid cancelled_by_user_id FK
        timestamptz cancelled_at
        timestamptz created_at
        timestamptz updated_at
    }

    ASN_LINES {
        uuid id PK
        uuid warehouse_id FK
        uuid asn_id FK
        uuid sku_id FK
        uuid sku_packaging_id FK
        integer expected_quantity
        timestamptz created_at
        timestamptz updated_at
    }

    INBOUND_RECEIPT_BATCHES {
        uuid id PK
        uuid warehouse_id FK
        uuid asn_id FK
        uuid asn_line_id FK
        uuid idempotency_key UK
        uuid sku_id FK
        uuid sku_packaging_id FK
        uuid batch_id FK
        varchar quality_status
        varchar auto_quarantined_reason
        uuid target_bin_id FK
        integer quantity
        varchar reason_code
        text reason_explanation
        uuid received_by_user_id FK
        timestamptz created_at
    }

    QUARANTINE_DISPOSITIONS {
        uuid id PK
        uuid warehouse_id FK
        uuid quarantine_bin_id FK
        uuid sku_id FK
        uuid batch_id FK
        varchar source_quality_status
        varchar action
        integer quantity
        varchar reason_code
        text reason_explanation
        uuid actor_user_id FK
        timestamptz created_at
    }

    WAREHOUSE_TASKS {
        uuid id PK
        uuid warehouse_id FK
        varchar task_type
        varchar status
        boolean needs_target_bin
        varchar source_origin
        uuid source_receipt_batch_id FK
        uuid source_disposition_id FK
        uuid source_bin_id FK
        uuid target_bin_id FK
        uuid expected_commitment_id FK
        uuid sku_id FK
        uuid batch_id FK
        varchar quality_status
        integer quantity
        uuid assigned_to_user_id FK
        timestamptz claimed_at
        timestamptz picked_up_at
        timestamptz completed_at
        varchar override_reason_code
        text override_reason_explanation
        uuid last_reclaimed_by_user_id FK
        timestamptz last_reclaimed_at
        varchar last_reclaim_reason_code
        text last_reclaim_reason_explanation
        uuid created_by_user_id FK
        timestamptz created_at
        timestamptz updated_at
    }
```

## Entities

All tables follow the repository's PostgreSQL 18 conventions (`migrations/0001..0025`, `docs/adr/0003`): app-generated RFC 9562 UUIDv7 primary keys (`id UUID PRIMARY KEY`), non-abbreviated `snake_case` identifiers, `warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE` tenant scoping, composite tenant-scoped FKs `(warehouse_id, <ref>_id)`, named `CHECK` constraints with zero business-logic triggers/SPs, `TIMESTAMPTZ NOT NULL DEFAULT NOW()` timestamps (`updated_at` on mutable aggregates, omitted on immutable append-only logs).

### Existing-table schema extensions

Before creating the new `inbound` and `tasks` tables, three targeted, reversible schema extensions align existing `auth` and `inventory` tables with `sad.md` §4/§8 and `ADR-0003`:

1. **`auth_rate_limits`** (`01_alter_auth_rate_limits_add_inbound_tasks_scope`) — extends `chk_auth_rate_limits_scope` to include `'inbound_tasks_write'` so `src/modules/auth.consumeRateLimit` enforces the shared persistent `<= 60 write requests/min per (Account Holder, warehouse)` limit across both `inbound` and `tasks` (`spec.md` §6.1, `sad.md` §8).
2. **`stock_ledger_entries`** (`02_alter_stock_ledger_entries_for_quality_conversion`) — adds nullable `source_quality_status VARCHAR(16)` (non-null iff `movement_kind = 'quality_conversion'`, `CHECK IN ('defect', 'quarantine')`), adds `'quality_conversion'` to `chk_stock_ledger_entries_movement_kind`, relaxes `chk_stock_ledger_entries_distinct_endpoints` strictly for same-bin `'quality_conversion'` (`ADR-0003`), and extends `chk_stock_ledger_entries_reason_code` with inbound/quarantine/putaway reason codes (`'quarantine_release_to_good'`, `'quarantine_scrap'`, `'quarantine_return_to_supplier'`, `'putaway_reclaim'`, `'putaway_override'`).
3. **`expected_commitments`** (`03_alter_expected_commitments_add_warehouse_id_unique`) — adds `CONSTRAINT uq_expected_commitments_warehouse_id_id UNIQUE (warehouse_id, id)` so `warehouse_tasks` can enforce a composite tenant-scoped FK `(warehouse_id, expected_commitment_id) REFERENCES expected_commitments(warehouse_id, id) ON DELETE RESTRICT`.

---

### `asns`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL, FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation |
| `asn_number` | `VARCHAR(40)` | `NOT NULL, CHECK (~ '^[A-Z0-9_-]{1,40}$')` | Unique per warehouse (`uq_asns_warehouse_asn_number`) |
| `partner_id` | `UUID` | `NOT NULL, FK → partners(warehouse_id, id) ON DELETE RESTRICT` | Active `supplier` or `both` Partner (`AC-01`, `AC-02`) |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'draft', CHECK IN ('draft', 'expected', 'in_receiving', 'received', 'discrepancy', 'closed', 'cancelled')` | Two-step lifecycle (`AC-01`, `AC-03`, `AC-04`, `AC-08`) |
| `expected_arrival_date` | `DATE` | `NULL` | Optional planned dock arrival date |
| `notes` | `TEXT` | `NULL, CHECK (char_length <= 1000)` | Optional dispatcher notes |
| `discrepancy_reason_code` | `VARCHAR(32)` | `NULL, CHECK IN ('supplier_shortage', 'supplier_surplus', 'damaged_in_transit', 'quality_hold', 'other')` | Mandatory on Finish Receiving with shortage/surplus (`AC-04`, `AC-05`) |
| `discrepancy_reason_explanation` | `TEXT` | `NULL` | Required non-empty when `discrepancy_reason_code = 'other'` |
| `closure_reason_code` | `VARCHAR(32)` | `NULL, CHECK IN ('approved_shortage', 'approved_surplus', 'approved_quarantine_variance', 'supplier_claim_opened', 'other')` | Mandatory when Supervisor closes `Discrepancy` ASN (`AC-08`) |
| `closure_reason_explanation` | `TEXT` | `NULL` | Required non-empty when `closure_reason_code = 'other'` |
| `created_by_user_id` | `UUID` | `NOT NULL, FK → users(id) ON DELETE RESTRICT` | Creating Dispatcher |
| `released_by_user_id` | `UUID` | `NULL, FK → users(id) ON DELETE RESTRICT` | Dispatcher who released `Draft -> Expected` |
| `released_at` | `TIMESTAMPTZ` | `NULL` | Timestamp of release to `Expected` |
| `receiving_started_at` | `TIMESTAMPTZ` | `NULL` | First transition to `In Receiving` |
| `receiving_finished_at` | `TIMESTAMPTZ` | `NULL` | Last Finish Receiving timestamp |
| `closed_by_user_id` | `UUID` | `NULL, FK → users(id) ON DELETE RESTRICT` | Auto-close actor (`Received -> Closed`) or Supervisor (`Discrepancy -> Closed`) |
| `closed_at` | `TIMESTAMPTZ` | `NULL` | Terminal closure timestamp |
| `cancelled_by_user_id` | `UUID` | `NULL, FK → users(id) ON DELETE RESTRICT` | Dispatcher who cancelled `Expected -> Cancelled` |
| `cancelled_at` | `TIMESTAMPTZ` | `NULL` | Terminal cancellation timestamp (no `Reason Code` required, `AC-01`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last mutation timestamp |

**Aggregate root:** `asns` (root; owns `asn_lines`).
**Access patterns:** ASN directory browse and status filtering on `(warehouse_id, status, created_at DESC, id DESC)`; Partner filter and `CatalogUsagePort` partner-delete guard on `(warehouse_id, partner_id)`; row lock by `(warehouse_id, id)` during lifecycle transitions and receipt confirmations.
**Constraints:** `UNIQUE (warehouse_id, id)`; `UNIQUE (warehouse_id, asn_number)`; composite FK `(warehouse_id, partner_id) → partners(warehouse_id, id) ON DELETE RESTRICT`; `CHECK` constraints for `asn_number` format, valid `status`, and mandatory non-empty explanations when `discrepancy_reason_code = 'other'` or `closure_reason_code = 'other'`.

### `asn_lines`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL, FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation |
| `asn_id` | `UUID` | `NOT NULL, FK → asns(warehouse_id, id) ON DELETE CASCADE` | Owning `ASN`; cascades when `Draft` ASN is deleted (`AC-01`) |
| `sku_id` | `UUID` | `NOT NULL, FK → skus(warehouse_id, id) ON DELETE RESTRICT` | Active catalog `SKU` (`AC-01`, `AC-02`) |
| `sku_packaging_id` | `UUID` | `NULL, FK → sku_packaging(warehouse_id, id) ON DELETE RESTRICT` | Optional `SKU Packaging` tier used to enter expected quantity (`AC-01`) |
| `expected_quantity` | `INTEGER` | `NOT NULL, CHECK (> 0)` | Expected quantity in canonical integer `Base UoM` (`AC-01`, `AC-02`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last Draft edit timestamp |

**Aggregate root:** `asns` (child entity).
**Access patterns:** Loading lines for an `ASN` on `(warehouse_id, asn_id)`; SKU filter on ASN directory and `CatalogUsagePort` SKU reference guard on `(warehouse_id, sku_id)`; `CatalogUsagePort` packaging multiplier immutability guard on `(warehouse_id, sku_packaging_id)`.
**Constraints:** `UNIQUE (warehouse_id, id)`; `UNIQUE (warehouse_id, asn_id, sku_id)` preventing duplicate SKU lines on an ASN (`AC-02`); `CHECK (expected_quantity > 0)`.

---

### `inbound_receipt_batches`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL, FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation |
| `asn_id` | `UUID` | `NOT NULL, FK → asns(warehouse_id, id) ON DELETE RESTRICT` | Parent `ASN` (prevents deleting an ASN with receipts) |
| `asn_line_id` | `UUID` | `NOT NULL, FK → asn_lines(warehouse_id, id) ON DELETE RESTRICT` | Specific `ASN` line fulfilled |
| `idempotency_key` | `UUID` | `NOT NULL` | Client-generated UUIDv7 deduplicating retries (`AC-05`, `ADR-0005`) |
| `sku_id` | `UUID` | `NOT NULL, FK → skus(warehouse_id, id) ON DELETE RESTRICT` | Received `SKU` |
| `sku_packaging_id` | `UUID` | `NULL, FK → sku_packaging(warehouse_id, id) ON DELETE RESTRICT` | Optional `SKU Packaging` scanned during receipt (`AC-03`) |
| `batch_id` | `UUID` | `NULL, FK → batches(warehouse_id, id) ON DELETE RESTRICT` | Optional lot (ensured/created via `catalog.ensureOrCreateBatchInTx`, `ADR-0003`) |
| `quality_status` | `VARCHAR(16)` | `NOT NULL, CHECK IN ('good', 'defect', 'quarantine')` | Confirmed receipt quality bucket (`AC-03`, `AC-04`) |
| `auto_quarantined_reason` | `VARCHAR(32)` | `NULL, CHECK IN ('expired_batch', 'batch_hold')` | Populated when system auto-routed expired/held lot to `quarantine` (`AC-04`) |
| `target_bin_id` | `UUID` | `NOT NULL, FK → bins(warehouse_id, id) ON DELETE RESTRICT` | `Receiving` `Bin` for `good`; `Quarantine` `Bin` for `defect`/`quarantine` |
| `quantity` | `INTEGER` | `NOT NULL, CHECK (> 0)` | Received units in canonical integer `Base UoM` |
| `reason_code` | `VARCHAR(32)` | `NULL, CHECK IN ('damaged_in_transit', 'expired_on_arrival', 'batch_hold_on_arrival', 'quality_defect', 'packaging_damaged', 'other')` | Mandatory when `quality_status IN ('defect', 'quarantine')` (`AC-04`, `AC-05`) |
| `reason_explanation` | `TEXT` | `NULL` | Required non-empty when `reason_code = 'other'` |
| `received_by_user_id` | `UUID` | `NOT NULL, FK → users(id) ON DELETE RESTRICT` | Authenticated `Receiver` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Immutable receipt timestamp (append-only; no `updated_at`) |

**Aggregate root:** `inbound_receipt_batches` (append-only root linked to `asns`).
**Access patterns:** Idempotency lookup on `(warehouse_id, idempotency_key)` before posting (`Flow 2`); ASN receipt history and variance totals on `(warehouse_id, asn_id, created_at DESC, id DESC)`; per-line received sum on `(warehouse_id, asn_line_id)`; `CatalogUsagePort` and `BinOccupancyPort` reference checks.
**Constraints:** `UNIQUE (warehouse_id, id)`; `UNIQUE (warehouse_id, idempotency_key)` (`ADR-0005`); `CHECK (quantity > 0)`; `CHECK (quality_status = 'good' OR reason_code IS NOT NULL)`; `CHECK` enforcing `auto_quarantined_reason IS NULL OR quality_status = 'quarantine'`; `CHECK` enforcing non-empty `reason_explanation` when `reason_code = 'other'`.

---

### `quarantine_dispositions`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL, FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation |
| `quarantine_bin_id` | `UUID` | `NOT NULL, FK → bins(warehouse_id, id) ON DELETE RESTRICT` | Active unfrozen `Quarantine` Zone `Bin` (`AC-08`) |
| `sku_id` | `UUID` | `NOT NULL, FK → skus(warehouse_id, id) ON DELETE RESTRICT` | Disposed `SKU` |
| `batch_id` | `UUID` | `NULL, FK → batches(warehouse_id, id) ON DELETE RESTRICT` | Optional lot |
| `source_quality_status` | `VARCHAR(16)` | `NOT NULL, CHECK IN ('defect', 'quarantine')` | Quality bucket resolved (`AC-08`) |
| `action` | `VARCHAR(32)` | `NOT NULL, CHECK IN ('release_to_good', 'write_off_scrap', 'return_to_supplier')` | Supervisor disposition decision (`AC-08`, `AC-14c`) |
| `quantity` | `INTEGER` | `NOT NULL, CHECK (> 0)` | Partial or full integer `Base UoM` resolved (`ADR-0005`) |
| `reason_code` | `VARCHAR(32)` | `NOT NULL, CHECK IN ('qa_passed', 'repackaged_ok', 'damaged_beyond_repair', 'expired_stock', 'supplier_rma_approved', 'other')` | Mandatory supervisor justification (`AC-08`) |
| `reason_explanation` | `TEXT` | `NULL` | Required non-empty when `reason_code = 'other'` |
| `actor_user_id` | `UUID` | `NOT NULL, FK → users(id) ON DELETE RESTRICT` | Authenticated `Warehouse Manager / Supervisor` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Immutable disposition timestamp (append-only; no `updated_at`) |

**Aggregate root:** `quarantine_dispositions` (append-only root).
**Access patterns:** Supervisor disposition audit history on `(warehouse_id, created_at DESC, id DESC)`; `BinOccupancyPort` and `CatalogUsagePort` reference checks on `(warehouse_id, quarantine_bin_id)`, `(warehouse_id, sku_id)`, `(warehouse_id, batch_id)`.
**Constraints:** `UNIQUE (warehouse_id, id)`; `CHECK` constraints on `source_quality_status`, `action`, `quantity > 0`, `reason_code`, and non-empty `reason_explanation` when `reason_code = 'other'`.

---

### `warehouse_tasks`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL, FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation |
| `task_type` | `VARCHAR(24)` | `NOT NULL, CHECK IN ('putaway')` | Extensible in Step 7 (`pick`, `putback`) |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'open', CHECK IN ('open', 'in_progress', 'completed', 'cancelled')` | Task lifecycle (`AC-09`, `AC-10`, `AC-11`) |
| `needs_target_bin` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | `TRUE` when no eligible `Storage` `Bin` exists at spawn or after `Soft Freeze` (`AC-03`, `AC-09`, `AC-14b`) |
| `source_origin` | `VARCHAR(32)` | `NOT NULL, CHECK IN ('inbound_receipt', 'quarantine_release')` | Originates from dock receipt or `Release to Good` (`AC-03`, `AC-08`) |
| `source_receipt_batch_id` | `UUID` | `NULL, FK → inbound_receipt_batches(warehouse_id, id) ON DELETE RESTRICT` | Non-null iff `source_origin = 'inbound_receipt'` |
| `source_disposition_id` | `UUID` | `NULL, FK → quarantine_dispositions(warehouse_id, id) ON DELETE RESTRICT` | Non-null iff `source_origin = 'quarantine_release'` |
| `source_bin_id` | `UUID` | `NOT NULL, FK → bins(warehouse_id, id) ON DELETE RESTRICT` | Designated `Receiving` or `Quarantine` `Bin` (updated on fallback return during abort/reclaim) |
| `target_bin_id` | `UUID` | `NULL, FK → bins(warehouse_id, id) ON DELETE RESTRICT` | Suggested or overridden `Storage` `Bin`; `NULL` when `needs_target_bin = TRUE` |
| `expected_commitment_id` | `UUID` | `NULL, FK → expected_commitments(warehouse_id, id) ON DELETE RESTRICT` | Active `expected_commitments` row owned by this task (`AC-03`, `AC-09`, `AC-14b`) |
| `sku_id` | `UUID` | `NOT NULL, FK → skus(warehouse_id, id) ON DELETE RESTRICT` | Item to move |
| `batch_id` | `UUID` | `NULL, FK → batches(warehouse_id, id) ON DELETE RESTRICT` | Optional lot |
| `quality_status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'good', CHECK IN ('good')` | Always `'good'` for `Putaway Task` |
| `quantity` | `INTEGER` | `NOT NULL, CHECK (> 0)` | Quantity in `Base UoM` |
| `assigned_to_user_id` | `UUID` | `NULL, FK → users(id) ON DELETE RESTRICT` | Claiming `Picker / Storekeeper` (guarded by partial unique index when `status = 'in_progress'`, `ADR-0004`) |
| `claimed_at` | `TIMESTAMPTZ` | `NULL` | Timestamp when task was claimed |
| `picked_up_at` | `TIMESTAMPTZ` | `NULL` | Non-null once stock moved from `source_bin_id` into `cart_user_<id>` (`AC-09`, `AC-11`) |
| `completed_at` | `TIMESTAMPTZ` | `NULL` | Timestamp when placement completed |
| `override_reason_code` | `VARCHAR(32)` | `NULL, CHECK IN ('bin_physically_full', 'bin_obstructed', 'damaged_rack', 'closer_slot', 'other')` | Mandatory when worker overrides target `Storage` `Bin` (`AC-09`, `AC-10`) |
| `override_reason_explanation` | `TEXT` | `NULL` | Required non-empty when `override_reason_code = 'other'` |
| `last_reclaimed_by_user_id` | `UUID` | `NULL, FK → users(id) ON DELETE RESTRICT` | Supervisor who last reclaimed a stalled task (`AC-11`) |
| `last_reclaimed_at` | `TIMESTAMPTZ` | `NULL` | Timestamp of last supervisor reclaim |
| `last_reclaim_reason_code` | `VARCHAR(32)` | `NULL, CHECK IN ('worker_off_shift', 'lost_device', 'role_changed', 'stalled_cart', 'other')` | Mandatory on supervisor reclaim (`AC-11`) |
| `last_reclaim_reason_explanation` | `TEXT` | `NULL` | Required non-empty when `last_reclaim_reason_code = 'other'` |
| `created_by_user_id` | `UUID` | `NOT NULL, FK → users(id) ON DELETE RESTRICT` | Spawning `Receiver` or `Supervisor` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Queue arrival timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last task transition timestamp |

**Aggregate root:** `warehouse_tasks` (root).
**Access patterns:** `FOR UPDATE SKIP LOCKED` claim and live queue browse/filter on `(warehouse_id, status, created_at ASC, id ASC)`; single-active-task enforcement and `ActiveWorkProviderPort` (`AC-14d`/`AC-14f`) on partial unique index `(warehouse_id, assigned_to_user_id) WHERE status = 'in_progress'`; `StagedPutawayGuardPort` (`AC-14a`) on `(warehouse_id, source_bin_id, status)`; `Soft Freeze` redirect sync (`AC-14b`) on `(warehouse_id, target_bin_id, status)` and `(warehouse_id, expected_commitment_id)`.
**Constraints:** `UNIQUE (warehouse_id, id)`; partial unique index `uq_warehouse_tasks_single_active_per_worker` (`ADR-0004`); `CHECK` enforcing exclusive origin FK (`source_receipt_batch_id` vs `source_disposition_id`), `status = 'in_progress'` requires `assigned_to_user_id`, `status = 'open'` requires `assigned_to_user_id IS NULL AND picked_up_at IS NULL`, `needs_target_bin` consistency with `target_bin_id`, and non-empty explanations when override/reclaim reason is `'other'`.

## Indexes

| Index | Columns | Query it serves |
|---|---|---|
| `idx_asns_warehouse_status_created` | `(warehouse_id, status, created_at DESC, id DESC)` | `Flow 1` / `Flow 7` (`AC-01`, `AC-12`, `SCR-01`) — tenant-scoped ASN directory browse and status filter |
| `idx_asns_warehouse_partner` | `(warehouse_id, partner_id)` | `Flow 7` (`AC-12`) Partner filter + `CatalogUsagePort` partner reference guard + FK index |
| `idx_asns_created_by` | `(created_by_user_id)` | FK index on `asns.created_by_user_id` |
| `idx_asns_released_by` | `(released_by_user_id) WHERE released_by_user_id IS NOT NULL` | FK index on `asns.released_by_user_id` |
| `idx_asns_closed_by` | `(closed_by_user_id) WHERE closed_by_user_id IS NOT NULL` | FK index on `asns.closed_by_user_id` |
| `idx_asns_cancelled_by` | `(cancelled_by_user_id) WHERE cancelled_by_user_id IS NOT NULL` | FK index on `asns.cancelled_by_user_id` |
| `idx_asn_lines_warehouse_asn` | `(warehouse_id, asn_id)` | `Flow 1` / `Flow 2` / `Flow 4` — load expected lines for an ASN + FK index |
| `idx_asn_lines_warehouse_sku` | `(warehouse_id, sku_id)` | `Flow 7` (`AC-12`) SKU filter on ASN directory + `CatalogUsagePort` SKU delete guard + FK index |
| `idx_asn_lines_warehouse_sku_packaging` | `(warehouse_id, sku_packaging_id) WHERE sku_packaging_id IS NOT NULL` | `CatalogUsagePort` `SKU Packaging` multiplier immutability guard + FK index |
| `idx_inbound_receipt_batches_warehouse_asn_created` | `(warehouse_id, asn_id, created_at DESC, id DESC)` | `Flow 2` / `Flow 4` (`AC-03`, `AC-04`, `AC-08`) — ASN receipt history and Finish Receiving variance aggregation + FK index |
| `idx_inbound_receipt_batches_warehouse_asn_line` | `(warehouse_id, asn_line_id)` | `Flow 2` (`AC-03`, `AC-04`) — per-line received total (`good + defect + quarantine`) + FK index |
| `idx_inbound_receipt_batches_warehouse_sku` | `(warehouse_id, sku_id)` | `CatalogUsagePort` SKU usage guard + FK index |
| `idx_inbound_receipt_batches_warehouse_sku_packaging` | `(warehouse_id, sku_packaging_id) WHERE sku_packaging_id IS NOT NULL` | `CatalogUsagePort` packaging usage guard + FK index |
| `idx_inbound_receipt_batches_warehouse_batch` | `(warehouse_id, batch_id) WHERE batch_id IS NOT NULL` | `CatalogUsagePort` batch usage guard + FK index |
| `idx_inbound_receipt_batches_warehouse_target_bin` | `(warehouse_id, target_bin_id)` | `BinOccupancyPort` historical bin usage check + FK index |
| `idx_inbound_receipt_batches_received_by` | `(received_by_user_id)` | FK index on `inbound_receipt_batches.received_by_user_id` |
| `idx_quarantine_dispositions_warehouse_created` | `(warehouse_id, created_at DESC, id DESC)` | `Flow 4` (`AC-08`, `SCR-06`) — supervisor quarantine disposition history |
| `idx_quarantine_dispositions_warehouse_bin` | `(warehouse_id, quarantine_bin_id)` | `BinOccupancyPort` historical bin check + FK index |
| `idx_quarantine_dispositions_warehouse_sku` | `(warehouse_id, sku_id)` | `CatalogUsagePort` SKU usage guard + FK index |
| `idx_quarantine_dispositions_warehouse_batch` | `(warehouse_id, batch_id) WHERE batch_id IS NOT NULL` | `CatalogUsagePort` batch usage guard + FK index |
| `idx_quarantine_dispositions_actor_user` | `(actor_user_id)` | FK index on `quarantine_dispositions.actor_user_id` |
| `uq_warehouse_tasks_single_active_per_worker` | `(warehouse_id, assigned_to_user_id) WHERE status = 'in_progress'` | `Flow 5` (`AC-09`, `AC-10`, `ADR-0004`) — enforces max 1 `In Progress` task per worker per warehouse; serves `AC-14d`/`AC-14f` active-work check |
| `idx_warehouse_tasks_warehouse_status_created` | `(warehouse_id, status, created_at ASC, id ASC)` | `Flow 5` / `Flow 7` (`AC-09`, `AC-12`, `SCR-07`) — live queue browse/polling (`<= 2,000` tasks) and `FOR UPDATE SKIP LOCKED` open queue scan |
| `idx_warehouse_tasks_warehouse_source_bin` | `(warehouse_id, source_bin_id, status)` | `Cross-cutting AC-14a` (`StagedPutawayGuardPort` staged sum on `Receiving`/`Quarantine` bin) + `BinOccupancyPort` + FK index |
| `idx_warehouse_tasks_warehouse_target_bin` | `(warehouse_id, target_bin_id, status) WHERE target_bin_id IS NOT NULL` | `Cross-cutting AC-14b` (`Soft Freeze` task sync) + `BinOccupancyPort` + FK index |
| `idx_warehouse_tasks_warehouse_expected_commitment` | `(warehouse_id, expected_commitment_id) WHERE expected_commitment_id IS NOT NULL` | `Cross-cutting AC-14b` (`syncTasksAfterSoftFreezeInTx` commitment→task lookup) + FK index |
| `idx_warehouse_tasks_warehouse_sku` | `(warehouse_id, sku_id)` | `Flow 7` (`AC-12`) SKU filter on Putaway queue + `CatalogUsagePort` + FK index |
| `idx_warehouse_tasks_warehouse_batch` | `(warehouse_id, batch_id) WHERE batch_id IS NOT NULL` | `CatalogUsagePort` batch usage guard + FK index |
| `idx_warehouse_tasks_warehouse_source_receipt_batch` | `(warehouse_id, source_receipt_batch_id) WHERE source_receipt_batch_id IS NOT NULL` | `Flow 2` (`AC-05`) idempotency retry returning spawned task summary + FK index |
| `idx_warehouse_tasks_warehouse_source_disposition` | `(warehouse_id, source_disposition_id) WHERE source_disposition_id IS NOT NULL` | `Flow 4` (`AC-08`) `Release to Good` spawned task lookup + FK index |
| `idx_warehouse_tasks_assigned_to_user` | `(assigned_to_user_id) WHERE assigned_to_user_id IS NOT NULL` | `Flow 7` (`AC-12`) assignee filter across task statuses + FK index |
| `idx_warehouse_tasks_last_reclaimed_by` | `(last_reclaimed_by_user_id) WHERE last_reclaimed_by_user_id IS NOT NULL` | FK index on `warehouse_tasks.last_reclaimed_by_user_id` |
| `idx_warehouse_tasks_created_by` | `(created_by_user_id)` | FK index on `warehouse_tasks.created_by_user_id` |

## Test fixtures

No PII or production seeds live in `migrations/`. Unit and integration tests construct deterministic RFC 9562 UUIDv7 fixtures via factory helpers in `src/modules/inbound/infrastructure/*.integration.test.ts` and `src/modules/tasks/infrastructure/*.integration.test.ts` (using `admin@example.test`, `dispatcher@example.test`, `receiver@example.test`, `picker@example.test`, and `supervisor@example.test` synthetic identities):

- `buildAsnDraftInput(overrides)` — constructs valid `Draft` `ASN` creation/edit payloads (`asnNumber`, active `supplier` `partnerId`, unique active `SKU` lines with positive integer `expectedQuantity`).
- `buildReceiptBatchInput(overrides)` — constructs single-tuple receipt confirmation payloads with a fresh client UUIDv7 `idempotencyKey`, `qualityStatus`, `targetBinId`, and optional `batchCode` / `expiryDate` / `reasonCode` for idempotency and concurrency tests.
- `buildQuarantineDispositionInput(overrides)` — constructs partial or full `Release to Good`, `Write-off / Scrap`, or `Return to Supplier` payloads with mandatory `reasonCode` for supervisor disposition tests.
- `buildPutawayTaskRecord(overrides)` — inserts deterministic open or `In Progress` `warehouse_tasks` rows (linked to a `Receiving` or `Quarantine` source `Bin`, optional `Storage` target `Bin`, and optional `expected_commitments` row) for `FOR UPDATE SKIP LOCKED` claim, `Soft Freeze` redirect, abort, reclaim, and `StagedPutawayGuardPort` integration tests.
