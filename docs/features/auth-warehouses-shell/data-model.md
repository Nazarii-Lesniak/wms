---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-08"
feature_size: "M"
---

# Data model — auth-warehouses-shell

> Conventions derived from [`docs/architecture-map.md`](../../architecture-map.md), [`docs/adr/0003`](../../adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md), [`sad.md`](./sad.md) §4–§8, and feature ADRs [`0002`](./adr/0002-disable-automatic-unverified-email-oauth-merging.md)–[`0005`](./adr/0005-use-postgresql-rate-limit-buckets-with-opportunistic-cleanup.md), corroborated against `migrations/0001_init_foundation.{up,down}.sql` and `src/shared/db/migrate.ts`: PostgreSQL 18, app-generated monotonic RFC 9562 UUIDv7 primary keys, non-abbreviated `snake_case`, `TIMESTAMPTZ NOT NULL DEFAULT NOW()` audit columns, declarative PostgreSQL `CHECK` constraints (zero business-logic triggers/SPs), and transactional paired `.up.sql` / `.down.sql` migrations staged under `docs/features/auth-warehouses-shell/migrations/`.
>
> **Resolved Open Question (`spec.md` §8 #1):** `Pending Invitation` links expire after **7 days (168 hours)** by default; expired rows remain in `warehouse_invitations` history (rendered as `Expired` when `status = 'pending' AND expires_at <= NOW()`) and consume **0 `Seat`s** without requiring a background cleanup cron.

## ER diagram

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o{ accounts : links
    users ||--o{ warehouses : owns
    users ||--o{ warehouse_memberships : holds
    users ||--o{ warehouse_invitations : creates
    users ||--o{ warehouse_invitations : redeems
    warehouses ||--o{ warehouse_memberships : contains
    warehouses ||--o{ warehouse_invitations : reserves
    warehouses ||--o{ users : last_visited_by

    users {
        uuid id PK
        varchar email
        boolean email_verified
        varchar username
        varchar display_name
        text image
        uuid last_visited_warehouse_id FK
        timestamptz created_at
        timestamptz updated_at
    }

    sessions {
        uuid id PK
        uuid user_id FK
        text token UK
        timestamptz expires_at
        text ip_address
        text user_agent
        timestamptz created_at
        timestamptz updated_at
    }

    accounts {
        uuid id PK
        uuid user_id FK
        text account_id
        varchar provider_id
        text issuer
        text access_token
        text refresh_token
        text id_token
        timestamptz access_token_expires_at
        timestamptz refresh_token_expires_at
        text scope
        text password
        timestamptz created_at
        timestamptz updated_at
    }

    verifications {
        uuid id PK
        text identifier
        text value
        timestamptz expires_at
        timestamptz created_at
        timestamptz updated_at
    }

    auth_rate_limits {
        varchar scope PK
        char key_hash PK
        timestamptz window_start PK
        integer attempt_count
        timestamptz expires_at
    }

    warehouses {
        uuid id PK
        uuid owner_id FK
        varchar name
        varchar address
        varchar timezone
        boolean is_sandbox
        timestamptz created_at
        timestamptz updated_at
    }

    warehouse_memberships {
        uuid id PK
        uuid warehouse_id FK
        uuid user_id FK
        boolean is_owner
        text_array granted_roles
        varchar active_role
        timestamptz created_at
        timestamptz updated_at
    }

    warehouse_invitations {
        uuid id PK
        uuid warehouse_id FK
        uuid created_by_user_id FK
        char token_hash UK
        text_array granted_roles
        varchar status
        timestamptz expires_at
        uuid redeemed_by_user_id FK
        timestamptz redeemed_at
        timestamptz revoked_at
        timestamptz created_at
        timestamptz updated_at
    }
```

## Entities

### Aggregate 1 — `auth` (Root: `users`)

#### `users`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated monotonic RFC 9562 UUIDv7 (`generateUuidV7()`); row-locked via `SELECT ... FOR UPDATE` when creating a `Custom Warehouse` (`ADR-0004`) |
| `email` | `VARCHAR(255)` | `NOT NULL`, `CHECK (char_length(btrim(email)) >= 3)` | Case-insensitive uniqueness enforced via `uq_users_email_lower` |
| `email_verified` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Better Auth `1.7+` flag; remains `FALSE` on instant password signup (`AC-01`, `ADR-0002`) |
| `username` | `VARCHAR(30)` | `NOT NULL`, `CHECK (username ~ '^[A-Za-z0-9_-]{3,30}$')` | Case-insensitive uniqueness enforced via `uq_users_username_lower`; auto-generated editable username on Google sign-in (`AC-01`, `AC-12`) |
| `display_name` | `VARCHAR(80)` | `NOT NULL`, `CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80)` | Editable in `SCR-09` (`AC-01`, `AC-12`) |
| `image` | `TEXT` | `NULL` | Optional avatar URL from Google OAuth |
| `last_visited_warehouse_id` | `UUID` | `NULL`, `FK → warehouses(id) ON DELETE SET NULL` | Post-login landing hint only (`AC-01`, `ADR-0003`); FK added in migration `06` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** Root (`auth` module).
**Access patterns:** Case-insensitive email/username sign-in, collision check, and direct-add → `uq_users_email_lower`, `uq_users_username_lower`; warehouse deletion `ON DELETE SET NULL` cascade → `idx_users_last_visited_warehouse_id`.
**Constraints:** `UNIQUE (lower(email))`, `UNIQUE (lower(username))`, `FK → warehouses(id) ON DELETE SET NULL`, `CHECK` on email, username regex, and display name length.

#### `sessions`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `user_id` | `UUID` | `NOT NULL`, `FK → users(id) ON DELETE CASCADE` | Indexed via `idx_sessions_user_id` |
| `token` | `TEXT` | `NOT NULL UNIQUE` | Better Auth opaque session token (`uq_sessions_token`) |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Session expiry timestamp |
| `ip_address` | `TEXT` | `NULL` | Request IP recorded by Better Auth |
| `user_agent` | `TEXT` | `NULL` | Request User-Agent recorded by Better Auth |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `users`.
**Access patterns:** Active session lookup by token → `uq_sessions_token`; user session cleanup / FK cascade → `idx_sessions_user_id`.
**Constraints:** `UNIQUE (token)`, `FK → users(id) ON DELETE CASCADE`.

#### `accounts`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `user_id` | `UUID` | `NOT NULL`, `FK → users(id) ON DELETE CASCADE` | Indexed via `idx_accounts_user_id` |
| `account_id` | `TEXT` | `NOT NULL` | Provider-specific subject ID (or `user_id` for `credential`) |
| `provider_id` | `VARCHAR(64)` | `NOT NULL` | `'credential'` or `'google'` |
| `issuer` | `TEXT` | `NULL` | Required by Better Auth `1.7+` schema (`docs/adr/0001`) |
| `access_token` | `TEXT` | `NULL` | OAuth access token |
| `refresh_token` | `TEXT` | `NULL` | OAuth refresh token |
| `id_token` | `TEXT` | `NULL` | OAuth ID token |
| `access_token_expires_at` | `TIMESTAMPTZ` | `NULL` | OAuth token expiry |
| `refresh_token_expires_at` | `TIMESTAMPTZ` | `NULL` | OAuth refresh expiry |
| `scope` | `TEXT` | `NULL` | Granted OAuth scopes |
| `password` | `TEXT` | `NULL` | Salted scrypt password hash for `'credential'` provider |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `users`.
**Access patterns:** Google OAuth subject lookup and explicit linking uniqueness (`AC-03`, `AC-12`) → `uq_accounts_provider_account`; per-user provider inspection for collision guard → `idx_accounts_user_id`.
**Constraints:** `UNIQUE (provider_id, account_id)`, `FK → users(id) ON DELETE CASCADE`.

#### `verifications`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `identifier` | `TEXT` | `NOT NULL` | OAuth state / PKCE verification key |
| `value` | `TEXT` | `NOT NULL` | Serialized verification payload |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Short-lived expiry |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `users` (`auth` operational table for Better Auth OAuth state/PKCE).
**Access patterns:** Better Auth OAuth callback state verification → `idx_verifications_identifier`.
**Constraints:** `NOT NULL` on core fields.

#### `auth_rate_limits`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `scope` | `VARCHAR(32)` | `PRIMARY KEY (part 1)`, `CHECK (scope IN ('sign_in_pair', 'sign_in_ip', 'sign_up_ip', 'direct_add_user'))` | Exact 4 scopes from `spec.md` §6.1 |
| `key_hash` | `CHAR(64)` | `PRIMARY KEY (part 2)` | SHA-256 hex digest of `(scope, ip/identifier/user_id)` — zero raw PII stored (`ADR-0005`) |
| `window_start` | `TIMESTAMPTZ` | `PRIMARY KEY (part 3)` | Fixed-window bucket start (15-min for auth, 1-min for direct-add) |
| `attempt_count` | `INTEGER` | `NOT NULL DEFAULT 1`, `CHECK (attempt_count >= 1)` | Incremented atomically via `INSERT ... ON CONFLICT DO UPDATE` |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL`, `CHECK (expires_at > window_start)` | Used for opportunistic `DELETE WHERE expires_at <= NOW()` on write |

**Aggregate root:** Standalone operational table in `auth` module (`ADR-0005`).
**Access patterns:** Atomic upsert increment → composite `PRIMARY KEY (scope, key_hash, window_start)`; opportunistic expired-row purge on write → `idx_auth_rate_limits_expires_at`.
**Constraints:** Composite PK, `CHECK` on `scope`, `attempt_count >= 1`, `expires_at > window_start`.

---

### Aggregate 2 — `warehouses` (Root: `warehouses`)

Canonical 9 fixed operational role codes used in `CHECK` constraints across `warehouse_memberships` and `warehouse_invitations`:
`system_administrator`, `warehouse_manager`, `wms_operator`, `receiver`, `picker`, `checker`, `packer`, `loader`, `inventory_auditor`.

#### `warehouses`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7; row-locked via `SELECT ... FOR UPDATE` for all 5-`Seat`, staff, invitation, and `Danger Zone` mutations (`ADR-0004`) |
| `owner_id` | `UUID` | `NOT NULL`, `FK → users(id) ON DELETE RESTRICT` | `Warehouse Owner`; `RESTRICT` prevents orphaning an owned warehouse (`AC-14`) |
| `name` | `VARCHAR(80)` | `NOT NULL`, `CHECK (char_length(btrim(name)) BETWEEN 2 AND 80)` | Trimmed 2–80 char invariant (`AC-05`, `AC-13`) |
| `address` | `VARCHAR(255)` | `NULL` | Optional warehouse street/city address (`AC-05`, `AC-13`) |
| `timezone` | `VARCHAR(64)` | `NOT NULL DEFAULT 'Europe/Kyiv'` | IANA timezone identifier (`AC-05`, `AC-13`) |
| `is_sandbox` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Excludes Step 9 `Sandbox Warehouse` from Free-tier 1 owned `Custom Warehouse` quota (`AC-06`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** Root (`warehouses` module).
**Access patterns:** Owned-only Free quota count (`WHERE owner_id = $1 AND is_sandbox = FALSE`), deterministic post-login owned warehouse lookup, and FK index → `idx_warehouses_owner_id`.
**Constraints:** `FK → users(id) ON DELETE RESTRICT`, `CHECK (char_length(btrim(name)) BETWEEN 2 AND 80)`.

#### `warehouse_memberships`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Cascade-deleted on `Danger Zone` deletion (`AC-13`) |
| `user_id` | `UUID` | `NOT NULL`, `FK → users(id) ON DELETE CASCADE` | `Account Holder` holding this `Seat` |
| `is_owner` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Distinguishes `Warehouse Owner` from invited `System Administrator` (`AC-09`, `AC-13`, `AC-14`) |
| `granted_roles` | `TEXT[]` | `NOT NULL`, `CHECK (cardinality(granted_roles) >= 1)`, `CHECK (granted_roles <@ <9 canonical codes>)` | Guarantees every active member always holds `≥ 1` valid operational role (`AC-09`) |
| `active_role` | `VARCHAR(32)` | `NOT NULL`, `CHECK (active_role = ANY(<9 canonical codes>))`, `CHECK (is_owner OR active_role = ANY(granted_roles))` | Persisted strictly per `(Account Holder, warehouse)` (`ADR-0003`, `AC-10`); Owner may switch to any of the 9 roles, invited members strictly within `granted_roles` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp (orders deterministic first invited warehouse landing) |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `warehouses`.
**Access patterns:** Per-request `(warehouse_id, user_id)` live authorization & active-role read/update + `warehouse_id` FK index → `uq_warehouse_memberships_warehouse_user`; list all accessible warehouses for an `Account Holder` & deterministic landing fallback + `user_id` FK index → `idx_warehouse_memberships_user_id`.
**Constraints:** `UNIQUE (warehouse_id, user_id)`, `FK → warehouses(id) ON DELETE CASCADE`, `FK → users(id) ON DELETE CASCADE`, 3 role `CHECK` invariants.

#### `warehouse_invitations`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK → warehouses(id) ON DELETE CASCADE` | Cascade-deleted on `Danger Zone` deletion (`AC-13`) |
| `created_by_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE SET NULL` | Creating `System Administrator` |
| `token_hash` | `CHAR(64)` | `NOT NULL UNIQUE` | SHA-256 hex digest of high-entropy open bearer invite token (`AC-04`, `AC-07`, `sad.md` §8) |
| `granted_roles` | `TEXT[]` | `NOT NULL`, `CHECK (cardinality(granted_roles) >= 1)`, `CHECK (granted_roles <@ <9 canonical codes>)` | Pre-assigned 1..9 roles transferred to new `Seat` on redemption (`AC-04`, `AC-07`) |
| `status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'pending'`, `CHECK (status IN ('pending', 'redeemed', 'revoked'))` | Expired state derived dynamically (`status = 'pending' AND expires_at <= NOW()`) so expired rows remain in history consuming 0 `Seat`s (`spec.md` §8 resolved) |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL`, `CHECK (expires_at > created_at)` | Default 7 days (168 hours) from creation |
| `redeemed_by_user_id` | `UUID` | `NULL`, `FK → users(id) ON DELETE SET NULL` | `Account Holder` who redeemed the link |
| `redeemed_at` | `TIMESTAMPTZ` | `NULL`, `CHECK (status <> 'redeemed' OR redeemed_at IS NOT NULL)` | Timestamp of atomic single-use redemption |
| `revoked_at` | `TIMESTAMPTZ` | `NULL`, `CHECK (status <> 'revoked' OR revoked_at IS NOT NULL)` | Timestamp of manual revocation (`AC-07`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Audit timestamp |

**Aggregate root:** `warehouses`.
**Access patterns:** `SCR-03` link inspection and atomic single-use redemption (`WHERE token_hash = $1 AND status = 'pending' AND expires_at > NOW()`) → `uq_warehouse_invitations_token_hash`; 5-`Seat` quota count (`WHERE warehouse_id = $1 AND status = 'pending' AND expires_at > NOW()`) and `SCR-07` invitations history list + `warehouse_id` FK index → `idx_warehouse_invitations_warehouse_status_expires`; `created_by_user_id` / `redeemed_by_user_id` FK indexes → `idx_warehouse_invitations_created_by_user_id`, `idx_warehouse_invitations_redeemed_by_user_id`.
**Constraints:** `UNIQUE (token_hash)`, 3 FKs, `CHECK` on `granted_roles`, `status`, `expires_at`, `redeemed_at`, and `revoked_at`.

## Indexes

| Index | Table & Columns | Query it serves |
|---|---|---|
| `uq_users_email_lower` | `users (lower(email))` (UNIQUE) | Flow 1 & Flow 3: case-insensitive email sign-in, signup uniqueness, bidirectional Google collision guard (`AC-03`), direct-add lookup (`AC-07`) |
| `uq_users_username_lower` | `users (lower(username))` (UNIQUE) | Flow 1, Flow 3, Flow 5: case-insensitive username sign-in, registration/Google auto-username uniqueness (`AC-01`), `SCR-09` username edit (`AC-12`), direct-add (`AC-07`) |
| `idx_users_last_visited_warehouse_id` | `users (last_visited_warehouse_id) WHERE last_visited_warehouse_id IS NOT NULL` | Flow 6: FK index serving `ON DELETE SET NULL` when a `Custom Warehouse` is deleted in `Danger Zone` (`AC-13`) |
| `uq_sessions_token` | `sessions (token)` (UNIQUE constraint) | Seed Flow 1 & Flows 1–7: active Better Auth session verification on every authenticated request |
| `idx_sessions_user_id` | `sessions (user_id)` | Flow 5: FK index on `sessions.user_id` and per-user session queries / cascade deletes |
| `idx_accounts_user_id` | `accounts (user_id)` | Flow 1 & Flow 5: FK index on `accounts.user_id` and checking existing `'credential'` vs `'google'` providers (`AC-03`, `AC-12`) |
| `uq_accounts_provider_account` | `accounts (provider_id, account_id)` (UNIQUE) | Flow 1 & Flow 5: Google OAuth subject lookup and preventing linking one Google identity to two `Account Holder`s (`AC-03`, `AC-12`) |
| `idx_verifications_identifier` | `verifications (identifier)` | Flow 1 & Flow 5: Better Auth OAuth state/PKCE lookup during Google callback |
| `auth_rate_limits_pkey` | `auth_rate_limits (scope, key_hash, window_start)` (PRIMARY KEY) | Flow 1 & Flow 3: atomic `INSERT ... ON CONFLICT DO UPDATE` rate-limit increment (`ADR-0005`) |
| `idx_auth_rate_limits_expires_at` | `auth_rate_limits (expires_at)` | Flow 1 & Flow 3: opportunistic `DELETE FROM auth_rate_limits WHERE expires_at <= NOW()` cleanup on write (`ADR-0005`) |
| `idx_warehouses_owner_id` | `warehouses (owner_id, is_sandbox)` | Flow 2 & Flow 1: FK index on `warehouses.owner_id`, owned-only 1-`Custom Warehouse` Free quota count (`AC-06`), and deterministic post-login owned warehouse lookup (`AC-01`) |
| `uq_warehouse_memberships_warehouse_user` | `warehouse_memberships (warehouse_id, user_id)` (UNIQUE constraint) | Seed Flow 1, Seed Flow 2, Flows 3–7: per-request live `(Account Holder, warehouse)` authorization & active-role read/update (`ADR-0003`) + FK index on `warehouse_id` |
| `idx_warehouse_memberships_user_id` | `warehouse_memberships (user_id, created_at)` | Flow 1, Flow 5, Flow 6, Flow 7: FK index on `user_id`, shell warehouse switcher list (`AC-12`), and deterministic next-available warehouse routing (`AC-01`, `AC-13`, `AC-14`) |
| `uq_warehouse_invitations_token_hash` | `warehouse_invitations (token_hash)` (UNIQUE constraint) | Seed Flow 2 & Flow 1: `SCR-03` open bearer token inspection and atomic single-use redemption (`AC-04`, `AC-08`) |
| `idx_warehouse_invitations_warehouse_status_expires` | `warehouse_invitations (warehouse_id, status, expires_at)` | Flow 3: FK index on `warehouse_id`, atomic 5-`Seat` unexpired pending count (`AC-08`), and `SCR-07` invitations history list (`AC-07`) |
| `idx_warehouse_invitations_created_by_user_id` | `warehouse_invitations (created_by_user_id) WHERE created_by_user_id IS NOT NULL` | Flow 3: FK index for `ON DELETE SET NULL` |
| `idx_warehouse_invitations_redeemed_by_user_id` | `warehouse_invitations (redeemed_by_user_id) WHERE redeemed_by_user_id IS NOT NULL` | Seed Flow 2: FK index for `ON DELETE SET NULL` |

## Test fixtures

All test fixtures live in test helpers under `src/modules/{auth,warehouses}/**/*.test.ts` (never in `migrations/`). Strict PII guard (`example.test` synthetic addresses only):

- `buildTestAccountHolder(overrides?)` — creates a synthetic `Account Holder` (`user-<uuid>@example.test`, `username: "user_<suffix>"`, `displayName: "Test User"`) with UUIDv7 `id` and optional credential/Google `accounts` row.
- `buildTestWarehouse(ownerId, overrides?)` — creates a `Custom Warehouse` (`name: "Test Warehouse <suffix>"`, `timezone: "Europe/Kyiv"`, `isSandbox: false`) plus the owner's `warehouse_memberships` row (`isOwner: true`, `grantedRoles: ["system_administrator"]`, `activeRole: "system_administrator"`).
- `buildTestMembership(warehouseId, userId, grantedRoles, overrides?)` — creates an invited non-owner `Seat` with deterministic highest-priority initial `activeRole`.
- `buildTestPendingInvitation(warehouseId, createdByUserId, overrides?)` — creates an open bearer token + SHA-256 `tokenHash`, `grantedRoles: ["picker"]`, `status: "pending"`, and 7-day `expiresAt` (or custom past `expiresAt` for expiry tests).
