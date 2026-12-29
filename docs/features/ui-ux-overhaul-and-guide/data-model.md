---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead"]
updated_at: "2026-12-29"
feature_size: "L"
---

# Data model — ui-ux-overhaul-and-guide

> **Scope note:** This feature introduces **zero new tables** and **zero new indexes** (desktop sidebar preferences live in `localStorage` per `ADR-0002`; `WMS Glossary` and `System Guide` live in static `messages/{uk,en}/guide.json` per `ADR-0005`). The sole schema change is dropping `warehouses.timezone` (`ADR-0003`) via the staged migration pair `docs/features/ui-ux-overhaul-and-guide/migrations/01_drop_warehouses_timezone.{up,down}.sql` (promoted by `/sdd:implement` to live `migrations/` as `0054_drop_warehouses_timezone.{up,down}.sql`). All other entities below document the existing PostgreSQL 18 tables read or mutated by `sad.md` §6 runtime flows.

## ER diagram

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : holds
    USERS ||--o{ ACCOUNTS : links
    USERS ||--o{ WAREHOUSES : owns
    USERS ||--o{ WAREHOUSE_MEMBERSHIPS : belongs_to
    WAREHOUSES ||--o{ WAREHOUSE_MEMBERSHIPS : grants
    WAREHOUSES ||--o{ ZONES : partitions
    ZONES ||--o{ BINS : contains

    USERS {
        uuid id PK
        varchar email UK
        boolean email_verified
        varchar username UK
        varchar display_name
        uuid last_visited_warehouse_id FK
        timestamptz created_at
        timestamptz updated_at
    }

    SESSIONS {
        uuid id PK
        uuid user_id FK
        text token UK
        timestamptz expires_at
        timestamptz created_at
        timestamptz updated_at
    }

    ACCOUNTS {
        uuid id PK
        uuid user_id FK
        varchar provider_id UK
        text account_id UK
        text password
        timestamptz created_at
        timestamptz updated_at
    }

    WAREHOUSES {
        uuid id PK
        uuid owner_id FK
        varchar name
        varchar address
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
        text_array granted_roles
        varchar active_role
        boolean role_clamped_notice_pending
        timestamptz created_at
        timestamptz updated_at
    }

    ZONES {
        uuid id PK
        uuid warehouse_id FK
        varchar code UK
        varchar display_name
        varchar zone_type
        timestamptz created_at
        timestamptz updated_at
    }

    BINS {
        uuid id PK
        uuid warehouse_id FK
        uuid zone_id FK
        varchar canonical_address UK
        boolean is_active
        boolean is_frozen
        timestamptz created_at
        timestamptz updated_at
    }
```

## Entities

### Aggregate root: `warehouses` (MODIFIED — drops `timezone`)

#### `warehouses`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK, app-generated (UUID v7) | Preserved across `Sandbox Reset` |
| `owner_id` | `UUID` | `NOT NULL`, FK -> `users(id) ON DELETE RESTRICT` | Indexed (`idx_warehouses_owner_id`) |
| `name` | `VARCHAR(80)` | `NOT NULL`, `CHECK (char_length(btrim(name)) BETWEEN 2 AND 80)` | Editable by `System Administrator` (`AC-09`) |
| `address` | `VARCHAR(255)` | nullable | Optional address (`AC-07`, `AC-09`) |
| ~~`timezone`~~ | ~~`VARCHAR(64)`~~ | **DROPPED** (`01_drop_warehouses_timezone.up.sql`) | Retired per `ADR-0003`; all 7 operational modules standardized to UTC (`AC-07`, `AC-08`) |
| `is_sandbox` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Partial unique index limits 1 `Sandbox Warehouse` per owner |
| `sandbox_seeded_at` | `TIMESTAMPTZ` | nullable, `CHECK (is_sandbox = TRUE OR sandbox_seeded_at IS NULL)` | UTC instant of last `Sandbox Reset` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit instant (UTC `TIMESTAMPTZ`) |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit instant (UTC `TIMESTAMPTZ`) |

**Aggregate root:** `warehouses` (root).
**Access patterns:** Owner custom/sandbox lookup -> `idx_warehouses_owner_id`; single-sandbox enforcement -> `uq_warehouses_one_sandbox_per_owner`.
**Constraints:** `FK (owner_id) -> users(id) ON DELETE RESTRICT`; `CHECK` on trimmed name length and `sandbox_seeded_at`; `timezone` column removed.

#### `warehouse_memberships` (existing — unchanged schema)

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK, app-generated (UUID v7) | |
| `warehouse_id` | `UUID` | `NOT NULL`, FK -> `warehouses(id) ON DELETE CASCADE` | |
| `user_id` | `UUID` | `NOT NULL`, FK -> `users(id) ON DELETE CASCADE` | Indexed (`idx_warehouse_memberships_user_id`) |
| `is_owner` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Drives persistent `Warehouse Owner` sidebar badge & owner-only `Sandbox Reset` / `Danger Zone` (`AC-09`, `AC-10`) |
| `granted_roles` | `TEXT[]` | `NOT NULL`, `CHECK (cardinality(granted_roles) >= 1)` | Governs `Role Switcher` options for invited members |
| `active_role` | `VARCHAR(32)` | `NOT NULL`, `CHECK (is_owner OR active_role = ANY(granted_roles))` | Drives live `System Guide` chapter filtering (`AC-15`, `AC-16`) |
| `role_clamped_notice_pending` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Existing role-clamp banner flag |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Aggregate root:** `warehouses`.
**Access patterns:** Active seat & `active_role` lookup/update -> `uq_warehouse_memberships_warehouse_user`; deterministic `/account` warehouse resolution & Warehouse Switcher list -> `idx_warehouse_memberships_user_id`.

---

### Aggregate root: `users` (existing — unchanged schema)

#### `users`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | PK, app-generated (UUID v7) | |
| `email` | `VARCHAR(255)` | `NOT NULL`, `CHECK (char_length(btrim(email)) >= 3)` | Case-insensitive unique (`uq_users_email_lower`) |
| `email_verified` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Enforces bidirectional unverified-email isolation (`AC-03`) |
| `username` | `VARCHAR(30)` | `NOT NULL`, `CHECK (username ~ '^[A-Za-z0-9_-]{3,30}$')` | Auto-generated with deterministic collision retry before Better Auth (`ADR-0004`); case-insensitive unique (`uq_users_username_lower`) |
| `display_name` | `VARCHAR(80)` | `NOT NULL`, `CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80)` | Initial value derived from sanitized email prefix (`<= 32` chars); editable in Account Settings (`AC-01`, `AC-05`) |
| `image` | `TEXT` | nullable | Optional profile image |
| `last_visited_warehouse_id` | `UUID` | nullable, FK -> `warehouses(id) ON DELETE SET NULL` | First priority in deterministic `/account` warehouse resolution (`AC-05`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Aggregate root:** `users` (root).
**Access patterns:** Email/OAuth isolation check -> `uq_users_email_lower`; collision-retried auto-username check & username sign-in -> `uq_users_username_lower`.

#### `sessions` & `accounts` (existing — unchanged schema)

- `sessions` (`id`, `user_id` FK -> `users(id) ON DELETE CASCADE`, `token` UNIQUE, `expires_at`, `ip_address`, `user_agent`, `created_at`, `updated_at`) — indexed on `user_id` (`idx_sessions_user_id`) and `token` (`uq_sessions_token`).
- `accounts` (`id`, `user_id` FK -> `users(id) ON DELETE CASCADE`, `provider_id`, `account_id`, `password`, OAuth token fields, `created_at`, `updated_at`) — indexed on `user_id` (`idx_accounts_user_id`) and `(provider_id, account_id)` (`uq_accounts_provider_account`), serving Google OAuth sign-in and verified account-linking idempotency (`US-01`, `US-03a`).

---

### Aggregate root: `zones` / `bins` (existing — unchanged schema)

- `zones` (`id`, `warehouse_id` FK -> `warehouses(id) ON DELETE CASCADE`, `code`, `display_name`, `zone_type`, `created_at`, `updated_at`) — unique index `uq_zones_warehouse_code` on `(warehouse_id, code)` serves alphabetical `ORDER BY code ASC` Zone cards on `SCR-11` (`US-05`, `AC-12`).
- `bins` (`id`, `warehouse_id`, `zone_id`, `canonical_address`, `is_active`, `is_frozen`, ...) — index `idx_bins_warehouse_zone_id` on `(warehouse_id, zone_id)` serves click-a-Zone-card `Bin` table filtering on `SCR-11` (`US-05`, `AC-12`).

## Indexes

All runtime queries surfaced in `sad.md` §6 are served by existing PostgreSQL indexes; **zero new indexes** are required.

| Index | Columns | Status | Query it serves |
|---|---|---|---|
| `uq_users_email_lower` | `lower(email)` | Existing | Email collision & Google/credential identity isolation check (`US-01`, `AC-03`) |
| `uq_users_username_lower` | `lower(username)` | Existing | Collision-retried auto-username lookup during 3-field signup & case-insensitive username sign-in (`US-01`, `AC-01`, `AC-03`) |
| `idx_accounts_user_id` | `user_id` | Existing | Check linked providers for Account Settings & email isolation (`US-01`, `US-03a`) |
| `uq_accounts_provider_account` | `provider_id, account_id` | Existing | Google OAuth sign-in and idempotent account-linking callback (`US-01`, `US-03a`, `AC-05`) |
| `idx_sessions_user_id` | `user_id` | Existing | Active session resolution across workspace & `/account` entry (`US-01`–`US-07`) |
| `idx_warehouses_owner_id` | `owner_id, is_sandbox` | Existing | Resolve owned `Custom Warehouse` / `Sandbox Warehouse` on `/account` & Warehouse Switcher (`US-03a`, `US-03b`, `AC-05`, `AC-09`) |
| `uq_warehouses_one_sandbox_per_owner` | `owner_id WHERE is_sandbox = TRUE` | Existing | Enforce solo `Sandbox Warehouse` per owner when launching from Warehouse Switcher (`US-03b`, `AC-09`) |
| `uq_warehouse_memberships_warehouse_user` | `warehouse_id, user_id` | Existing | Verify active `Seat`, owner badge, and live `activeRole` for Warehouse Settings, `WMS Glossary`, and `System Guide` (`US-03b`, `US-04`, `US-06`, `US-07`) |
| `idx_warehouse_memberships_user_id` | `user_id, created_at` | Existing | Deterministic `/account` fallback resolution (`first active Seat`) and Warehouse Switcher listing across all 9 roles (`US-03a`, `US-03b`, `AC-05`, `AC-09`) |
| `uq_zones_warehouse_code` | `warehouse_id, code` | Existing | Alphabetical `ORDER BY code ASC` Topology `Zone` cards (`US-05`, `AC-12`) |
| `idx_bins_warehouse_zone_id` | `warehouse_id, zone_id` | Existing | Single-zone `Bin` table filter synced with clickable `Zone` cards (`US-05`, `AC-12`) |

## Test fixtures

Existing repository test factories (no test fixtures in `migrations/`; all fixture emails strictly use `@example.test` per PII guard):

- `createTestUser()` (`src/modules/sandbox/infrastructure/test-user-factory.ts` and auth/warehouse test builders) — constructs test `Account Holder` fixtures (`owner@example.test`, `auditor@example.test`, `prefix.collision@example.test`) without real PII.
- Warehouse creation fixtures across ~50 unit/integration test files (`src/modules/{warehouses,inbound,inventory,outbound,audit,analytics,sandbox}/**/*.test.ts`) — remove the retired `timezone` property during `/sdd:implement` and assert deterministic UTC calendar-day and `YYYY-MM-DD` batch-expiry cutoffs.
