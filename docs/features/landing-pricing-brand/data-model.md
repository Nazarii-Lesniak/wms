---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
---

# Data model — landing-pricing-brand

> **Zero schema changes / zero staged migrations.** Step 10 (`landing-pricing-brand`, `target_surfaces: [web-frontend]`) introduces no new tables, columns, constraints, indexes, or seeds. All runtime flows in `sad.md §6` are either stateless/in-memory or reuse existing `auth` and `warehouses` tables read-only (`getSession`, `resolvePostLoginLanding`, `FREE_TIER_QUOTAS`) plus the existing `switchActiveRoleAction` mutation on `warehouse_memberships.active_role`.

## ER diagram

```mermaid
erDiagram
    users ||--o{ sessions : holds
    users ||--o{ warehouses : owns
    users ||--o{ warehouse_memberships : belongs_to
    warehouses ||--o{ warehouse_memberships : grants

    users {
        uuid id PK
        varchar email
        varchar username
        uuid last_visited_warehouse_id FK
        timestamptz created_at
    }

    sessions {
        uuid id PK
        uuid user_id FK
        text token
        timestamptz expires_at
    }

    warehouses {
        uuid id PK
        uuid owner_id FK
        varchar name
        boolean is_sandbox
        timestamptz sandbox_seeded_at
    }

    warehouse_memberships {
        uuid id PK
        uuid warehouse_id FK
        uuid user_id FK
        boolean is_owner
        text_array granted_roles
        varchar active_role
        boolean role_clamped_notice_pending
    }
```

## Entities

All four entities below are **existing (unchanged)** tables defined in `src/shared/db/schema/auth.ts` and `src/shared/db/schema/warehouses.ts` (`migrations/0002`–`0008`, `0051`).

### `users` (existing — read-only in this feature)

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, app-generated (UUIDv7) | Account Holder identity |
| `email` | `varchar(255)` | NOT NULL, UNIQUE (case-insensitive) | `uq_users_email_lower` |
| `username` | `varchar(30)` | NOT NULL, UNIQUE (case-insensitive) | `uq_users_username_lower` |
| `last_visited_warehouse_id` | `uuid` | NULL, FK → `warehouses(id)` ON DELETE SET NULL | Read by `resolvePostLoginLanding()` on `/` redirect (`AC-05`) |
| `created_at` | `timestamptz` | NOT NULL DEFAULT now() | Audit timestamp |
| `updated_at` | `timestamptz` | NOT NULL DEFAULT now() | Audit timestamp |

**Aggregate root:** `users` (root).
**Access patterns:** Lookup by `id` during session validation and post-login landing resolution (`sad.md §6` Critical flow 1).
**Constraints:** `uq_users_email_lower`, `uq_users_username_lower`, `chk_users_email_non_empty`, `chk_users_username_format`, `chk_users_display_name_length`, FK `last_visited_warehouse_id → warehouses(id)`.

### `sessions` (existing — read-only in this feature)

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, app-generated (UUIDv7) | Session identifier |
| `user_id` | `uuid` | NOT NULL, FK → `users(id)` ON DELETE CASCADE | Indexed by `idx_sessions_user_id` |
| `token` | `text` | NOT NULL, UNIQUE (`uq_sessions_token`) | Cookie session lookup (`US-01`, `US-02`, `AC-05`, `AC-06`) |
| `expires_at` | `timestamptz` | NOT NULL | Expired tokens degrade cleanly to guest mode (`AC-06`) |
| `created_at` | `timestamptz` | NOT NULL DEFAULT now() | Audit timestamp |
| `updated_at` | `timestamptz` | NOT NULL DEFAULT now() | Audit timestamp |

**Aggregate root:** `users`.
**Access patterns:** Read by `token` when a session cookie is present on `/[locale]`, `/[locale]/features`, or `/[locale]/pricing` (`sad.md §6` US-01, US-02, Critical flow 1).
**Constraints:** `uq_sessions_token`, FK `user_id → users(id)` ON DELETE CASCADE.

### `warehouses` (existing — read-only in this feature)

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, app-generated (UUIDv7) | Tenant warehouse identifier |
| `owner_id` | `uuid` | NOT NULL, FK → `users(id)` ON DELETE RESTRICT | Indexed by `idx_warehouses_owner_id` |
| `name` | `varchar(80)` | NOT NULL | Display name in workspace shell |
| `is_sandbox` | `boolean` | NOT NULL DEFAULT false | One Sandbox Warehouse per owner (`uq_warehouses_one_sandbox_per_owner`) |
| `sandbox_seeded_at` | `timestamptz` | NULL | Populated only when `is_sandbox = TRUE` |
| `created_at` | `timestamptz` | NOT NULL DEFAULT now() | Audit timestamp |
| `updated_at` | `timestamptz` | NOT NULL DEFAULT now() | Audit timestamp |

**Aggregate root:** `warehouses` (root).
**Access patterns:** Read by `id` during `resolvePostLoginLanding()` and workspace shell hydration (`sad.md §6` Critical flow 1).
**Constraints:** `uq_warehouses_one_sandbox_per_owner`, `chk_warehouses_name_trimmed_length`, `chk_warehouses_sandbox_seeded_at`, FK `owner_id → users(id)`.

### `warehouse_memberships` (existing — reused read & `active_role` update)

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, app-generated (UUIDv7) | Membership identifier |
| `warehouse_id` | `uuid` | NOT NULL, FK → `warehouses(id)` ON DELETE CASCADE | Tenant boundary |
| `user_id` | `uuid` | NOT NULL, FK → `users(id)` ON DELETE CASCADE | Indexed by `idx_warehouse_memberships_user_id` |
| `is_owner` | `boolean` | NOT NULL DEFAULT false | Grants all 9 operational roles |
| `granted_roles` | `text[]` | NOT NULL | Non-empty role grant list (`AC-09`) |
| `active_role` | `varchar(32)` | NOT NULL | Updated via existing `switchActiveRoleAction` from Command Palette (`AC-08`–`AC-10`) |
| `role_clamped_notice_pending` | `boolean` | NOT NULL DEFAULT false | Preserved by existing role-switch flow |
| `created_at` | `timestamptz` | NOT NULL DEFAULT now() | Audit timestamp |
| `updated_at` | `timestamptz` | NOT NULL DEFAULT now() | Audit timestamp |

**Aggregate root:** `warehouses`.
**Access patterns:** Read/update by `(warehouse_id, user_id)` for active-role verification and role switching (`sad.md §6` Critical flow 2, US-05 guard); list by `(user_id, created_at)` for post-login fallback (`sad.md §6` Critical flow 1).
**Constraints:** `uq_warehouse_memberships_warehouse_user`, `chk_warehouse_memberships_granted_non_empty`, `chk_warehouse_memberships_active_within_grants`, FKs to `warehouses(id)` and `users(id)`.

## Indexes

No new indexes are required. Every query in `sad.md §6` is already covered by existing indexes:

| Index | Columns | Query it serves |
|---|---|---|
| `uq_sessions_token` (existing) | `sessions(token)` | Read-only session cookie validation on `/[locale]`, `/[locale]/features`, `/[locale]/pricing` (`US-01`, `US-02`, `Critical flow 1`) |
| `idx_sessions_user_id` (existing) | `sessions(user_id)` | FK index on `sessions.user_id` |
| `idx_warehouse_memberships_user_id` (existing) | `warehouse_memberships(user_id, created_at)` | Post-login warehouse lookup when `last_visited_warehouse_id` is absent (`Critical flow 1`) |
| `uq_warehouse_memberships_warehouse_user` (existing) | `warehouse_memberships(warehouse_id, user_id)` | Active-role guard and `switchActiveRoleAction` update from Command Palette (`Critical flow 2`, `US-05`) |
| `idx_warehouses_owner_id` (existing) | `warehouses(owner_id, is_sandbox)` | FK index on `warehouses.owner_id` |

## Test fixtures

No new database fixtures or seed migrations are needed. Existing auth/warehouse unit and Playwright E2E helpers (`tests/e2e/auth-warehouses-shell.spec.ts`, `tests/e2e/smoke.spec.ts`) remain the canonical fixtures; any synthetic test accounts continue to use `@example.test` addresses only.
