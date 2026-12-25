---
status: Draft
owner: "Backend Lead"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
---

# Data model — sandbox-dashboards

> **Persistence posture:** Additive schema delta over existing PostgreSQL 18 tables (zero new tables introduced; zero changes to Step 7 outbound write paths or `Short-Pick` event storage per `spec.md` §3 and `ADR-0003`). Follows the repository's detected conventions: app-generated RFC 9562 UUIDv7 primary keys, non-abbreviated `snake_case` SQL identifiers, `TIMESTAMPTZ` audit timestamps, explicit `CHECK` constraints (`chk_*`), partial indexes (`uq_*` / `idx_*`), and paired transactional `.up.sql` / `.down.sql` migrations (`src/shared/db/migrate.ts`).

## ER diagram

```mermaid
erDiagram
    USERS ||--o{ WAREHOUSES : "owns (max 1 sandbox)"
    USERS ||--o{ WAREHOUSE_MEMBERSHIPS : "holds active role"
    USERS ||--o{ AUDIT_BALANCE_VIEW_LOGS : "viewed balances"
    WAREHOUSES ||--o{ WAREHOUSE_MEMBERSHIPS : "grants access"
    WAREHOUSES ||--o{ WAREHOUSE_INVITATIONS : "blocks on sandbox"
    WAREHOUSES ||--o{ AUDIT_BALANCE_VIEW_LOGS : "logs management views"
    WAREHOUSES ||--o{ STOCK_LEDGER_ENTRIES : "records movements"
    WAREHOUSES ||--o{ WAREHOUSE_TASKS : "queues shift work"
    WAREHOUSES ||--o{ BIN_FREEZE_HOLDS : "tracks freeze origins"
    WAREHOUSES ||--o{ OUTBOUND_ORDERS : "tracks dispatches"
    AUTH_RATE_LIMITS {
        varchar scope PK
        char key_hash PK
        timestamptz window_start PK
        integer attempt_count
        timestamptz expires_at
    }
    USERS {
        uuid id PK
        varchar email UK
        varchar username UK
        varchar display_name
    }
    WAREHOUSES {
        uuid id PK
        uuid owner_id FK
        varchar name
        varchar timezone
        boolean is_sandbox
        timestamptz sandbox_seeded_at
        timestamptz created_at
        timestamptz updated_at
    }
    WAREHOUSE_MEMBERSHIPS {
        uuid id PK
        uuid warehouse_id FK
        uuid user_id FK
        boolean is_owner
        varchar active_role
    }
    WAREHOUSE_INVITATIONS {
        uuid id PK
        uuid warehouse_id FK
        varchar status
        timestamptz expires_at
    }
    AUDIT_BALANCE_VIEW_LOGS {
        uuid warehouse_id PK, FK
        uuid user_id PK, FK
        timestamptz last_viewed_at
    }
    STOCK_LEDGER_ENTRIES {
        uuid id PK
        uuid warehouse_id FK
        uuid sku_id FK
        varchar movement_kind
        varchar reason_code
        integer quantity
        timestamptz created_at
    }
    WAREHOUSE_TASKS {
        uuid id PK
        uuid warehouse_id FK
        varchar task_type
        varchar status
        timestamptz completed_at
    }
    BIN_FREEZE_HOLDS {
        uuid id PK
        uuid warehouse_id FK
        uuid bin_id FK
        varchar hold_origin
        boolean is_active
        timestamptz placed_at
    }
    OUTBOUND_ORDERS {
        uuid id PK
        uuid warehouse_id FK
        varchar status
        timestamptz shipped_at
    }
```

## Entities

> Only entities **altered**, **newly indexed**, or **directly written/coordinated** by `sandbox-dashboards` are detailed below. Read-only existing catalog/topology/audit tables (`zones`, `bins`, `skus`, `batches`, `stock_quants`, `outbound_discrepancies`, `discrepancy_adjustments`, `discrepancy_adjustment_lines`, `unmatched_findings`) are consumed via existing indexes and `@/modules/inventory` facade projections (`ADR-0004`) with zero schema change.

### Aggregate root: `warehouses` (altered — staged migration `01`)

Owned by `src/modules/warehouses` and coordinated with `src/modules/sandbox` for solo `Sandbox Warehouse` provisioning, age-nudge evaluation, and atomic `Sandbox Reset`.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK, app-generated (UUID v7) | Existing; preserved across `Sandbox Reset` (`AC-04`) |
| `owner_id` | `UUID` | `NOT NULL`, FK → `users(id)` `ON DELETE RESTRICT` | Existing; indexed by `idx_warehouses_owner_id` and new partial unique index below |
| `name` | `VARCHAR(80)` | `NOT NULL`, `chk_warehouses_name_trimmed_length` | Existing; preserved across `Sandbox Reset` (`AC-04`) |
| `address` | `VARCHAR(255)` | nullable | Existing |
| `timezone` | `VARCHAR(64)` | `NOT NULL DEFAULT 'Europe/Kyiv'` | Existing; used for daily analytics calendar buckets (`AC-13`, `AC-14`, `AC-16`) |
| `is_sandbox` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Existing; distinguishes `Sandbox Warehouse` from `Custom Warehouse` |
| **`sandbox_seeded_at`** | **`TIMESTAMPTZ`** | **nullable; NEW `chk_warehouses_sandbox_seeded_at`** | **NEW (`01`).** Timestamp of latest `Sandbox Warehouse` baseline seed or reset. `NULL` on all `Custom Warehouse` rows; legacy pre-Step-9 sandboxes fall back to `COALESCE(sandbox_seeded_at, created_at)` for the 14-day default age-nudge check (`AC-08`). |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Existing |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Existing |

**Aggregate root:** Root (`warehouses`).
**Access patterns:**
- Single-Sandbox lookup & concurrent double-launch uniqueness (`US-01`, `AC-01`, `AC-02`) → partial unique index `uq_warehouses_one_sandbox_per_owner` on `(owner_id) WHERE is_sandbox = TRUE`.
- `Sandbox Reset` exclusive / shared concurrency guard (`US-02b`, `AC-07`, `ADR-0003`) → PostgreSQL transaction-scoped advisory locks `pg_try_advisory_xact_lock(key)` (exclusive on Reset) and `pg_try_advisory_xact_lock_shared(key)` (shared on Sandbox floor mutations; skipped when `is_sandbox = FALSE`). No extra lock table or lease column.
**Constraints:**
- NEW `chk_warehouses_sandbox_seeded_at`: `is_sandbox = TRUE OR sandbox_seeded_at IS NULL`.
- NEW `uq_warehouses_one_sandbox_per_owner`: `UNIQUE (owner_id) WHERE is_sandbox = TRUE`.
- Existing FK `owner_id → users(id)` (`ON DELETE RESTRICT`) already covered by `idx_warehouses_owner_id`.

**Child entities under `warehouses` (unchanged schema, touched by `sandbox` / `warehouses`):**
- `warehouse_memberships` — Owner membership preserved on `Sandbox Reset`; non-owner legacy memberships (if any existed pre-Step-9) are never silently evicted in Settings (`AC-06`, `ADR-0003`), and are removed only if the `Warehouse Owner` explicitly runs `Sandbox Reset`. Active role resets to `'warehouse_manager'` on create/reset (`AC-01`, `AC-04`).
- `warehouse_invitations` — New invitations and direct member additions are blocked in application guards when `warehouses.is_sandbox = TRUE` (`AC-06`); any pre-existing rows are wiped on `Sandbox Reset`.

---

### Aggregate root: `auth_rate_limits` (altered — staged migration `02`)

Owned by `src/modules/auth` (shared durable rate-limit bucket store across Vercel serverless instances, extended in `0026` and `0034`).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `scope` | `VARCHAR(32)` | PK (1/3), `NOT NULL`, **UPDATED `chk_auth_rate_limits_scope`** | **UPDATED (`02`).** Adds `'sandbox_reset_short'` (19 chars), `'sandbox_reset_daily'` (19 chars), and `'analytics_manual_refresh'` (24 chars) to existing 6 scopes. |
| `key_hash` | `CHAR(64)` | PK (2/3), `NOT NULL` | Existing SHA-256 hex key (`owner_id` for reset scopes; `warehouse_id:user_id` for analytics manual refresh). |
| `window_start` | `TIMESTAMPTZ` | PK (3/3), `NOT NULL` | Existing fixed-window bucket start. |
| `attempt_count` | `INTEGER` | `NOT NULL DEFAULT 1`, `chk_auth_rate_limits_attempt_count` | Existing (`>= 1`). |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL`, `chk_auth_rate_limits_expires_after_window` | Existing; indexed by `idx_auth_rate_limits_expires_at`. |

**Aggregate root:** Root (`auth_rate_limits`).
**Access patterns:**
- Durable `Sandbox Reset` cooldown check & commit-only recording (`Critical flow 1`, `US-02b`, `AC-07`) → PK lookup `(scope, key_hash, window_start)` for `'sandbox_reset_short'` (default `1 / 60 s`) and `'sandbox_reset_daily'` (default `10 / 24 h`). Initial Sandbox creation and `Danger Zone` deletion never write to these scopes.
- Durable Analytical Dashboard manual-refresh cooldown (`US-05`, `AC-18`) → PK lookup `(scope, key_hash, window_start)` for `'analytics_manual_refresh'` (default `1 / 5 s`). Initial page load and filter changes never write to this scope.
**Constraints:**
- UPDATED `chk_auth_rate_limits_scope`: `scope IN ('sign_in_pair', 'sign_in_ip', 'sign_up_ip', 'direct_add_user', 'inbound_tasks_write', 'outbound_write', 'sandbox_reset_short', 'sandbox_reset_daily', 'analytics_manual_refresh')`.

---

### Existing tables receiving composite analytics indexes (staged migration `03`, zero column changes)

#### `stock_ledger_entries` (owned by `src/modules/inventory`, accessed via `@/modules/inventory` facade per `ADR-0004`)
- **Existing schema:** Unchanged (`src/shared/db/schema/inventory.ts`).
- **Why existing indexes are insufficient:** `idx_stock_ledger_entries_warehouse_from_location` and `idx_stock_ledger_entries_warehouse_to_location` are partial indexes with `WHERE from_location_id IS NOT NULL` / `WHERE to_location_id IS NOT NULL`. External boundary movements (`external_supplier`, `shipped`, `lost_and_found`) have `NULL` location IDs by `CHECK` constraint, so boundary queries would scan all warehouse ledger rows.
- **New index (`03`):** `idx_stock_ledger_entries_warehouse_movement_created` on `(warehouse_id, movement_kind, created_at DESC, sku_id)`.

#### `warehouse_tasks` (owned by `src/modules/tasks`)
- **Existing schema:** Unchanged (`src/shared/db/schema/tasks.ts`).
- **Why existing indexes are insufficient:** Existing queue indexes lead with `(warehouse_id, status, ...)` without `task_type` or `completed_at`.
- **New index (`03`):** `idx_warehouse_tasks_warehouse_type_status_completed` on `(warehouse_id, task_type, status, completed_at DESC)`.

#### `bin_freeze_holds` (owned by `src/modules/topology`)
- **Existing schema:** Unchanged (`src/shared/db/schema/topology.ts`).
- **Why existing indexes are insufficient:** Existing index leads with `(warehouse_id, bin_id, is_active, hold_origin)`, requiring a full-warehouse scan for period-filtered `short_pick` hold counts across both active and resolved holds.
- **New index (`03`):** `idx_bin_freeze_holds_warehouse_origin_placed` on `(warehouse_id, hold_origin, placed_at DESC)`.

#### `outbound_orders` (owned by `src/modules/outbound`)
- **Existing schema:** Unchanged (`src/shared/db/schema/outbound.ts`).
- **Why existing indexes are insufficient:** No existing index covers `shipped_at` for 7/30/90-day shipped order lookups.
- **New index (`03`):** `idx_outbound_orders_warehouse_shipped_at` on `(warehouse_id, shipped_at DESC) WHERE status = 'shipped' AND shipped_at IS NOT NULL`.

---

### Existing table with updated write behavior (no schema change)

#### `audit_balance_view_logs` (owned by `src/modules/audit`, wired via `src/instrumentation.ts` per `ADR-0005`)
- **Existing schema:** Composite PK `(warehouse_id, user_id)` with `last_viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` and FK index `idx_audit_balance_view_logs_user_id` (`migrations/0050`).
- **Access pattern (`US-03a`, `Critical flow 2`, `US-04`, `US-05`, `US-06`, `AC-20`):** Conditional upsert `ON CONFLICT (warehouse_id, user_id) DO UPDATE SET last_viewed_at = EXCLUDED.last_viewed_at WHERE audit_balance_view_logs.last_viewed_at < EXCLUDED.last_viewed_at - INTERVAL '10 minutes'` invoked exclusively for `warehouse_manager` and `system_administrator`. Preserved untouched across `Sandbox Reset` (`AC-04`).

## Indexes

Every index below maps directly to a concrete runtime flow in `sad.md` §6 and acceptance criterion in `spec.md` §5. Zero speculative indexes.

| Index | Table | Columns / Predicate | Query it serves |
|---|---|---|---|
| `uq_warehouses_one_sandbox_per_owner` | `warehouses` | `(owner_id) WHERE is_sandbox = TRUE` | `US-01` (`AC-01`, `AC-02`): enforce max 1 `Sandbox Warehouse` per `Account Holder` and prevent duplicates on simultaneous double-launch. |
| `idx_stock_ledger_entries_warehouse_movement_created` | `stock_ledger_entries` | `(warehouse_id, movement_kind, created_at DESC, sku_id)` | `US-04` (`AC-13`, `AC-15`) & `US-05` (`AC-16`, `AC-17`): 7/30/90-day `dispatch`, `receipt`, and `adjustment` aggregations in warehouse timezone for `ABC Classification`, `Dead Stock` dispatch exclusion, daily external flows, and `Reason Code` shrinkage/surplus. |
| `idx_warehouse_tasks_warehouse_type_status_completed` | `warehouse_tasks` | `(warehouse_id, task_type, status, completed_at DESC)` | `US-03a` (`AC-08`, `AC-09`, `AC-10`) & `US-05` (`AC-17`): Operational Overview task counts grouped by `task_type` and `status`, plus 7/30/90-day completed `blind_recount` tasks for cycle-count accuracy. |
| `idx_bin_freeze_holds_warehouse_origin_placed` | `bin_freeze_holds` | `(warehouse_id, hold_origin, placed_at DESC)` | `US-03a` (`AC-08`) & `US-05` (`AC-17`): distinct `short_pick` `Freeze Hold` events created within the 7/30/90-day window (both active and resolved) and Overview `Short-Pick` freeze counts. |
| `idx_outbound_orders_warehouse_shipped_at` | `outbound_orders` | `(warehouse_id, shipped_at DESC) WHERE status = 'shipped' AND shipped_at IS NOT NULL` | `US-04` (`AC-13`) & `US-05` (`AC-16`): period-scoped dispatched outbound order verification and net shipped volume filtering (excluding cancelled-before-dispatch orders). |

## Test fixtures

> **PII guard (hard):** All test factories and Sandbox seed builders use strictly synthetic, non-PII addresses (`owner@example.test`, `manager@example.test`, `auditor@example.test`, `user-<uuid>@example.test`, `Test User`) and never live under `migrations/`.

- `buildDeterministicSandboxBaseline(warehouseId, ownerUserId, now)` (`src/modules/sandbox/domain/baseline-builder.ts`) — Pure deterministic builder generating the ~95-day relative-dated baseline (~35 `Bin`s across 5 `Zone`s, ~24 `SKU`s across `piece` and `gram` `Base UoM` families, `SKU Packaging`, `Batch`es with expiry dates + 1 active `Batch Hold`, 6 synthetic `Partner`s, ~15–20 `Putaway Rule`s, full-stage `ASN`s/`Outbound Order`s/`Cycle Count Campaign`, 2 frozen `Bin`s, and ~180–250 balanced `Stock Ledger` entries; zero external image assets; ≤ 500 KB logical rows).
- `createAnalyticsBenchmarkFixture(tx, warehouseId, actorUserId)` (`src/modules/analytics/infrastructure/__tests__/analytics-benchmark.fixture.ts`) — Integration test fixture seeding `100` active `Bin`s, `200` active `SKU`s, and `10,000` 90-day `Stock Ledger` entries to verify `spec.md` §6 p95 latency targets (`≤ 250 ms` Overview, `≤ 600 ms` Analytical Dashboard 90-day read) via `EXPLAIN (ANALYZE)`.
- `createTestSandboxUser(overrides)` (`src/modules/sandbox/infrastructure/__tests__/sandbox-test-helpers.ts`) — Factory producing synthetic `Account Holder` test users (`owner-<id>@example.test`, `Test Owner`) and solo/legacy `Sandbox Warehouse` fixtures for transactional integration tests (`AC-01`–`AC-07`).
