---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-09"
feature_size: "M"
---

# Data model — warehouse-topology

> Conventions derived from [`docs/architecture-map.md`](../../architecture-map.md), [`docs/adr/0003`](../../adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md), [`sad.md`](./sad.md) §4–§8, and feature ADRs [`0002`](./adr/0002-model-physical-topology-as-dedicated-zones-bins-and-append-only-freeze-events.md)–[`0005`](./adr/0005-enforce-bulk-generation-rate-limit-via-postgresql-sliding-window-log.md), corroborated against `migrations/0001`–`0008` and `src/shared/db/migrate.ts`: PostgreSQL 18, app-generated monotonic RFC 9562 UUIDv7 primary keys (`generateUuidV7()`), non-abbreviated `snake_case`, `TIMESTAMPTZ NOT NULL DEFAULT NOW()` audit columns, declarative PostgreSQL `CHECK` constraints (zero business-logic triggers/SPs), and transactional paired `.up.sql` / `.down.sql` migrations staged under `docs/features/warehouse-topology/migrations/`.
>
> **Resolved Open Question (`spec.md` §8 #1 / `sad.md` §11):** Free-tier `Custom Warehouse`s enforce **active-Bin quota only** (`100` active Bins on Free `Custom Warehouse`; independent `200` active Bins ceiling on `Sandbox Warehouse`), with **no separate inactive archived-Bin ceiling** in Step 3. If a warehouse later grows beyond ~500 combined active + inactive Bins, keyset pagination on `SCR-01` activates per `sad.md` §7.

## ER diagram

```mermaid
erDiagram
    warehouses ||--o{ zones : contains
    warehouses ||--o{ bins : owns
    warehouses ||--o{ bin_freeze_events : scopes
    zones ||--o{ bins : groups
    bins ||--o{ bin_freeze_events : logs
    users ||--o{ bin_freeze_events : records
    users ||--o{ topology_bulk_rate_limit_events : submits

    warehouses {
        uuid id PK
        boolean is_sandbox
    }

    users {
        uuid id PK
        varchar display_name
    }

    zones {
        uuid id PK
        uuid warehouse_id FK
        varchar code
        varchar display_name
        varchar zone_type
        timestamptz created_at
        timestamptz updated_at
    }

    bins {
        uuid id PK
        uuid warehouse_id FK
        uuid zone_id FK
        varchar aisle
        varchar rack
        smallint tier
        varchar slot
        varchar canonical_address
        smallint tier_level
        varchar storage_mode
        integer pick_sequence
        numeric max_weight_kg
        numeric max_length_cm
        numeric max_width_cm
        numeric max_height_cm
        boolean is_active
        boolean is_frozen
        timestamptz created_at
        timestamptz updated_at
    }

    bin_freeze_events {
        uuid id PK
        uuid warehouse_id FK
        uuid bin_id FK
        uuid actor_user_id FK
        varchar action
        varchar reason_code
        text note
        timestamptz created_at
    }

    topology_bulk_rate_limit_events {
        uuid id PK
        uuid user_id FK
        timestamptz attempted_at
    }
```

> `warehouses` and `users` are pre-existing tables owned by `warehouses` and `auth` (migrations `0002` and `0004`), shown as abridged reference stubs for foreign-key clarity.

## Entities

### Aggregate 1 — `topology` physical layout (Tenant Root: `warehouses` → `zones` → `bins` → `bin_freeze_events`)

> **Why `ON DELETE CASCADE` on composite tenant-safe foreign keys:** `warehouses(id)` cascades deletion to `zones`, `bins`, and `bin_freeze_events` for atomic `Danger Zone` warehouse deletion (`ADR-0002`). Using `ON DELETE CASCADE` on `fk_bins_warehouse_zone` and `fk_bin_freeze_events_warehouse_bin` prevents PostgreSQL cascade-order `RESTRICT` failures during `DELETE FROM warehouses`, while populated-Zone deletion (`AC-02`) and historically frozen Bin hard-deletion (`AC-09`) are enforced transactionally under row locks with typed `AppError` responses.

#### `zones`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated monotonic RFC 9562 UUIDv7 (`generateUuidV7()`) |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation boundary; cascade-deleted on `Danger Zone` warehouse deletion |
| `code` | `VARCHAR(8)` | `NOT NULL`, `CHECK (code ~ '^[A-Z0-9]{2,8}$')` | Trimmed uppercase 2–8 ASCII alphanumeric zone code (`AC-01`, `AC-01b`); immutable once Zone contains any active or inactive Bin (`AC-02`) |
| `display_name` | `VARCHAR(80)` | `NOT NULL`, `CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80)` | Editable display name (`AC-01`, `AC-01b`) |
| `zone_type` | `VARCHAR(16)` | `NOT NULL`, `CHECK (zone_type IN ('receiving', 'storage', 'quarantine', 'packing', 'expedition'))` | Canonical operational type (`AC-01`, `AC-01b`); immutable once populated (`AC-02`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `warehouses` (tenant root) / `zones` (layout grouping root).
**Access patterns:** Zone code uniqueness check, `SCR-01` warehouse zone list, and `warehouse_id` FK index → `uq_zones_warehouse_code`; composite tenant-safe FK target from `bins.(warehouse_id, zone_id)` → `uq_zones_warehouse_id_id`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `UNIQUE (warehouse_id, code)`, `FK → warehouses(id) ON DELETE CASCADE`, `CHECK` on `code`, `display_name`, and `zone_type`.

#### `bins`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7; serves as the `bins/locations` lock level in `warehouses -> documents -> tasks -> bins/locations -> stock_quants -> stock_ledger` (`ADR-0002`, `ADR-0003`) |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation boundary |
| `zone_id` | `UUID` | `NOT NULL`, `FK (warehouse_id, zone_id) → zones(warehouse_id, id) ON DELETE CASCADE` | Composite tenant-safe FK preventing cross-warehouse Zone assignment (`ADR-0002`) |
| `aisle` | `VARCHAR(4)` | `NOT NULL`, `CHECK (aisle ~ '^[A-Z0-9]{1,4}$')` | Normalized uppercase 1–4 ASCII alphanumeric segment (single-digit numbers zero-padded to 2 digits in domain layer, `AC-03`, `AC-04`) |
| `rack` | `VARCHAR(4)` | `NOT NULL`, `CHECK (rack ~ '^[A-Z0-9]{1,4}$')` | Normalized uppercase 1–4 ASCII alphanumeric segment (single-digit numbers zero-padded to 2 digits, `AC-03`, `AC-04`) |
| `tier` | `SMALLINT` | `NOT NULL`, `CHECK (tier BETWEEN 1 AND 99)` | Unpadded positive integer rack tier `1..99` (`AC-03`, `AC-04`) |
| `slot` | `VARCHAR(4)` | `NOT NULL`, `CHECK (slot ~ '^[A-Z0-9]{1,4}$')` | Normalized uppercase 1–4 ASCII alphanumeric slot (`AC-03`, `AC-04`) |
| `canonical_address` | `VARCHAR(32)` | `NOT NULL`, `CHECK (canonical_address ~ '^[A-Z0-9]{2,8}-[A-Z0-9]{1,4}-[A-Z0-9]{1,4}-[1-9][0-9]?-[A-Z0-9]{1,4}$')` | Immutable uppercase hyphen-delimited barcode `<ZONE>-<AISLE>-<RACK>-<TIER>-<SLOT>` (e.g. `STG-01-02-1-A`), unique across active + inactive rows per warehouse (`AC-03`, `AC-04`, `AC-06`) |
| `tier_level` | `SMALLINT` | `NOT NULL`, `CHECK (tier_level BETWEEN 1 AND 99 AND tier_level = tier)` | Immutable putaway preference hint derived directly from `tier` (`1` = lowest floor level, no MHE lock; `AC-03`) |
| `storage_mode` | `VARCHAR(16)` | `NOT NULL DEFAULT 'dynamic'`, `CHECK (storage_mode IN ('static', 'dynamic'))` | Editable while active and unfrozen (`AC-03`, `AC-08`) |
| `pick_sequence` | `INTEGER` | `NULL`, `CHECK (pick_sequence IS NULL OR pick_sequence >= 1)` | Optional positive integer (step-10 auto-assigned in `Storage` Zones and Bulk Bin Generator; duplicates allowed with `canonical_address` tie-breaker; `AC-03`, `AC-05`) |
| `max_weight_kg` | `NUMERIC(10, 2)` | `NULL`, `CHECK (max_weight_kg IS NULL OR max_weight_kg > 0)` | Optional metric weight limit in `kg`, up to 2 decimal places (`NULL` = unlimited; `AC-03`, `AC-04`) |
| `max_length_cm` | `NUMERIC(8, 2)` | `NULL`, `CHECK (max_length_cm IS NULL OR max_length_cm > 0)` | Optional metric length limit in `cm`, up to 2 decimal places (`NULL` = unlimited; `AC-03`, `AC-04`) |
| `max_width_cm` | `NUMERIC(8, 2)` | `NULL`, `CHECK (max_width_cm IS NULL OR max_width_cm > 0)` | Optional metric width limit in `cm`, up to 2 decimal places (`NULL` = unlimited; `AC-03`, `AC-04`) |
| `max_height_cm` | `NUMERIC(8, 2)` | `NULL`, `CHECK (max_height_cm IS NULL OR max_height_cm > 0)` | Optional metric height limit in `cm`, up to 2 decimal places (`NULL` = unlimited; `AC-03`, `AC-04`) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Active Bins count toward warehouse active-Bin quota (`100` Custom / `200` Sandbox; `AC-07`, `AC-08`, `AC-09`) |
| `is_frozen` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Reversible `Soft Freeze` operational hold (`AC-10`, `AC-11`); table-level `CHECK (is_active OR NOT is_frozen)` forbids frozen inactive Bins |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `warehouses` → `zones` → `bins`.
**Access patterns:** Tenant-safe row locking and `SCR-03` detail fetch → `uq_bins_warehouse_id_id`; canonical address uniqueness across active + inactive rows and prefix search → `uq_bins_warehouse_canonical_address`; populated-Zone Bin counts (`AC-02`), Zone filter (`SCR-01`), and composite FK index → `idx_bins_warehouse_zone_id`; active-Bin quota counts (`AC-08`, `AC-09`), Zone-type readiness counts (`AC-07`, `AC-10`), and active/frozen filters (`SCR-01`) → `idx_bins_warehouse_active_frozen`; `MAX(pick_sequence)` and deterministic `SCR-01` ordering (`ORDER BY pick_sequence ASC NULLS LAST, canonical_address ASC`) → `idx_bins_warehouse_pick_sequence_address`.
**Constraints:** `UNIQUE (warehouse_id, id)`, `UNIQUE (warehouse_id, canonical_address)`, `FK → warehouses(id) ON DELETE CASCADE`, `FK (warehouse_id, zone_id) → zones(warehouse_id, id) ON DELETE CASCADE`, segment/address/tier/mode/sequence/metric/lifecycle `CHECK` invariants.

#### `bin_freeze_events`

Canonical `reason_code` values (`AC-10`, `ADR-0006`):
- When `action = 'freeze'`: `damaged_rack_safety_hazard`, `quality_contamination_hold`, `inventory_discrepancy_cycle_count`, `blocked_access_maintenance`, `short_pick_discrepancy` (reserved for downstream automatic short-pick freezes), `other`.
- When `action = 'unblock'`: `issue_resolved_repaired`, `count_audit_verified`, `freeze_placed_in_error`, `other`.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated monotonic UUIDv7 (deterministic tie-breaker for newest-first timeline) |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Tenant isolation boundary |
| `bin_id` | `UUID` | `NOT NULL`, `FK (warehouse_id, bin_id) → bins(warehouse_id, id) ON DELETE CASCADE` | Composite tenant-safe FK to target `Bin` (`ADR-0002`) |
| `actor_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE SET NULL` | `Account Holder` who triggered the freeze/unblock (joined live for `display_name`, preserved as `NULL` if user is deleted; `AC-13`, `ADR-0002`) |
| `action` | `VARCHAR(16)` | `NOT NULL`, `CHECK (action IN ('freeze', 'unblock'))` | Freeze transition direction (`AC-10`) |
| `reason_code` | `VARCHAR(48)` | `NOT NULL`, action-scoped `CHECK` | Structured Reason Code validated against `action` (`AC-10`, `AC-11`) |
| `note` | `TEXT` | `NULL`, `CHECK (note IS NULL OR char_length(btrim(note)) <= 500)`, `CHECK (reason_code <> 'other' OR (note IS NOT NULL AND char_length(btrim(note)) BETWEEN 1 AND 500))` | Mandatory non-blank explanation when `reason_code = 'other'`; optional note otherwise (`AC-10`, `AC-11`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Strictly append-only event timestamp (no `updated_at`, no update/delete repository methods) |

**Aggregate root:** `bins` (append-only audit child of `bins` under `warehouses`).
**Access patterns:** `SCR-03` newest-first freeze timeline (`AC-13`), `SCR-01` current freeze Reason Code lookup (`AC-13`), live hard-delete history guard (`AC-09`), and composite FK index → `idx_bin_freeze_events_warehouse_bin_created`; `actor_user_id` FK index for `ON DELETE SET NULL` → `idx_bin_freeze_events_actor_user_id`.
**Constraints:** `FK → warehouses(id) ON DELETE CASCADE`, `FK (warehouse_id, bin_id) → bins(warehouse_id, id) ON DELETE CASCADE`, `FK → users(id) ON DELETE SET NULL`, `CHECK` on `action`, action-scoped `reason_code`, and `other`-explanation / length bounds.

---

### Aggregate 2 — `topology` bulk-generation rate limiting (Standalone operational table under `users`)

#### `topology_bulk_rate_limit_events`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `user_id` | `UUID` | `NOT NULL`, `FK → users(id) ON DELETE CASCADE` | `Account Holder` submitting a Bulk Bin Generator attempt (counts Custom + Sandbox Warehouses combined; `AC-06b`, `ADR-0005`) |
| `attempted_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Exact attempt timestamp for trailing 60-second window `(now - 60s, now]` and `retryAfterSeconds` calculation (`AC-06b`, `ADR-0005`) |

**Aggregate root:** Standalone operational table in `topology` module scoped to `users` (`ADR-0005`).
**Access patterns:** Pre-flight trailing 60-second attempt count, oldest in-window timestamp, opportunistic expired-row cleanup (`DELETE WHERE user_id = $1 AND attempted_at <= NOW() - INTERVAL '60 seconds'`), and `user_id` FK index → `idx_topology_bulk_rate_limit_events_user_attempted`.
**Constraints:** `FK → users(id) ON DELETE CASCADE`.

## Indexes

| Index | Table & Columns | Query it serves |
|---|---|---|
| `uq_zones_warehouse_id_id` | `zones (warehouse_id, id)` (UNIQUE constraint) | Composite tenant-safe FK target for `bins.(warehouse_id, zone_id)` (`ADR-0002`) and warehouse-scoped Zone lookups (`US-01`, `US-02`, `Critical flow 1`) |
| `uq_zones_warehouse_code` | `zones (warehouse_id, code)` (UNIQUE constraint) | `US-01` (`AC-01`, `AC-01b`): per-warehouse Zone code uniqueness, `SCR-01` Zone directory listing (`US-06`), and FK index on `zones.warehouse_id` |
| `uq_bins_warehouse_id_id` | `bins (warehouse_id, id)` (UNIQUE constraint) | Composite tenant-safe FK target for `bin_freeze_events.(warehouse_id, bin_id)` (`ADR-0002`), row-lock `FOR UPDATE` lookups (`US-02` edit, `US-04`, `Critical flow 2`, `US-05`), and `SCR-03` Bin detail (`US-06`) |
| `uq_bins_warehouse_canonical_address` | `bins (warehouse_id, canonical_address)` (UNIQUE constraint) | `US-02` (`AC-03`, `AC-04`) & `Critical flow 1` (`AC-06`): canonical barcode uniqueness across active + inactive Bins, `SCR-01` barcode search (`US-06`), and FK index on `bins.warehouse_id` |
| `idx_bins_warehouse_zone_id` | `bins (warehouse_id, zone_id)` | FK index on `bins.(warehouse_id, zone_id)`, `US-01` (`AC-02`) populated-Zone immutability/delete count, `SCR-01` Zone filter (`US-06`), and Zone-type readiness count joins (`US-04`, `Critical flow 2`) |
| `idx_bins_warehouse_active_frozen` | `bins (warehouse_id, is_active, is_frozen)` | `US-02` / `Critical flow 1` / `US-04` reactivate (`AC-08`, `AC-09`): atomic active-Bin quota count (`is_active = TRUE`), warehouse-wide Zone-type readiness check (`is_active = TRUE AND is_frozen = FALSE`, `AC-07`, `AC-10`), and `SCR-01` active/frozen filters (`US-06`) |
| `idx_bins_warehouse_pick_sequence_address` | `bins (warehouse_id, pick_sequence, canonical_address)` | `US-02` (`AC-03`) & `Critical flow 1` (`AC-05`): `MAX(pick_sequence)` across active + inactive Bins and deterministic `SCR-01` directory ordering (`ORDER BY pick_sequence ASC NULLS LAST, canonical_address ASC`, `US-06`) |
| `idx_bin_freeze_events_warehouse_bin_created` | `bin_freeze_events (warehouse_id, bin_id, created_at DESC, id DESC)` | FK index on `bin_freeze_events.warehouse_id` and `(warehouse_id, bin_id)`, `US-06` (`AC-13`) newest-first `SCR-03` freeze timeline and latest `SCR-01` freeze Reason Code, and `US-04` (`AC-09`) live hard-delete history guard |
| `idx_bin_freeze_events_actor_user_id` | `bin_freeze_events (actor_user_id) WHERE actor_user_id IS NOT NULL` | FK index on `bin_freeze_events.actor_user_id` serving `ON DELETE SET NULL` cascades when an `Account Holder` is deleted |
| `idx_topology_bulk_rate_limit_events_user_attempted` | `topology_bulk_rate_limit_events (user_id, attempted_at DESC)` | FK index on `topology_bulk_rate_limit_events.user_id`, `Critical flow 1` (`AC-06b`, `ADR-0005`): trailing 60-second attempt count, oldest in-window timestamp, and opportunistic expired-row cleanup |

## Test fixtures

All test fixtures live in test helpers under `src/modules/topology/**/*.test.ts` (never in `migrations/`). Strict PII guard (`example.test` synthetic addresses only):

- `buildTestZone(warehouseId, overrides?)` — creates a `Zone` with UUIDv7 `id`, normalized code (`"STG"` or unique uppercase suffix), `displayName: "Storage Zone"`, and `zoneType: "storage"`.
- `buildTestBin(warehouseId, zoneId, overrides?)` — creates an active, unfrozen 5-level `Bin` (`aisle: "01"`, `rack: "01"`, `tier: 1`, `slot: "A"`, `canonicalAddress: "STG-01-01-1-A"`, `tierLevel: 1`, `storageMode: "dynamic"`, `pickSequence: 10`, unlimited metric limits).
- `buildTestFreezeEvent(warehouseId, binId, actorUserId, overrides?)` — creates an append-only `bin_freeze_events` row (`action: "freeze"`, `reasonCode: "damaged_rack_safety_hazard"`, `note: null`) referencing a synthetic `Account Holder` (`user-<uuid>@example.test`, `displayName: "Test Supervisor"`).
- `buildTestBinOccupancyProvider(overrides?)` — controlled Wave 3 `BinOccupancyPort` test double returning configurable `{ hasCurrentStock, hasHistoricalMovements, hasOpenTasks, hasCompletedTasks }` flags for `AC-09` unit and integration tests.
