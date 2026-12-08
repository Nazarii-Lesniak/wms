---
id: T1
title: "Promote auth core and rate-limit SQL migrations and Drizzle auth schema"
layer: "migration"
deps: []
blocks: ["T2", "T6"]
acs: ["AC-01", "AC-02", "AC-03"]
files_hint:
  - "docs/features/auth-warehouses-shell/migrations/01_create_auth_core.up.sql"
  - "docs/features/auth-warehouses-shell/migrations/01_create_auth_core.down.sql"
  - "docs/features/auth-warehouses-shell/migrations/02_create_auth_rate_limits.up.sql"
  - "docs/features/auth-warehouses-shell/migrations/02_create_auth_rate_limits.down.sql"
  - "src/shared/db/schema/auth.ts"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Promote auth core and rate-limit SQL migrations and Drizzle auth schema

## Place in the sequence

- **Blocked by:** none · **Blocks:** T2 — Promote warehouses, memberships, invitations, and FK SQL migrations and Drizzle schema, T6 — Install Better Auth 1.7+, wire Drizzle adapter, bidirectional collision hooks, and PG rate-limit repo · **Wave:** 1 (foundation DB schema for `auth` module; runs in parallel with T3, T4, T5).
- **Lane:** `layer: migration` — serialized with T2.

## Why (user story)

> **As an** Account Holder
> **I want** to register or sign in using email or username and password, or Google sign-in, without mandatory email confirmation while preserving my chosen language (`uk` or `en`) and any `Pending Invitation` link
> **So that** I reach my workspace immediately with clear localized feedback and zero redirect loops.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task promotes the transactional PostgreSQL 18 schema for Better Auth core tables and rate-limit buckets and defines their typed Drizzle ORM tables so `auth` persistence can be built against live PostgreSQL.

## Inlined context

> **Chosen:** Option 1. A standard durable PostgreSQL bucket table with atomic `INSERT ... ON CONFLICT DO UPDATE` and opportunistic cleanup delivers globally consistent enforcement across all Vercel serverless instances at `$0` incremental cost... and preserves Neon Free's 5-minute scale-to-zero by avoiding any scheduled cleanup cron.
>
> — `adr/0005-use-postgresql-rate-limit-buckets-with-opportunistic-cleanup.md §Decision outcome, ADR-0005, abridged` · full text: [ADR-0005](../adr/0005-use-postgresql-rate-limit-buckets-with-opportunistic-cleanup.md)

> **Hard rule:** PostgreSQL 18, app-generated monotonic RFC 9562 UUIDv7 primary keys, non-abbreviated `snake_case`, `TIMESTAMPTZ NOT NULL DEFAULT NOW()` audit columns, declarative PostgreSQL `CHECK` constraints (zero business-logic triggers/SPs), and transactional paired `.up.sql` / `.down.sql` migrations.
>
> — `data-model.md §Header, DB conventions, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Staged migration pairs to promote into live `migrations/` (`0002_create_auth_core.{up,down}.sql`, `0003_create_auth_rate_limits.{up,down}.sql`):
- `docs/features/auth-warehouses-shell/migrations/01_create_auth_core.up.sql` / `.down.sql`
- `docs/features/auth-warehouses-shell/migrations/02_create_auth_rate_limits.up.sql` / `.down.sql`

| Table | Key columns & constraints | Indexes |
|---|---|---|
| `users` | `id UUID PK`, `email VARCHAR(255)`, `email_verified BOOLEAN DEFAULT FALSE`, `username VARCHAR(30) CHECK (~ '^[A-Za-z0-9_-]{3,30}$')`, `display_name VARCHAR(80)`, `image TEXT`, `last_visited_warehouse_id UUID NULL` | `uq_users_email_lower`, `uq_users_username_lower` |
| `sessions` | `id UUID PK`, `user_id FK -> users(id) ON DELETE CASCADE`, `token TEXT UNIQUE`, `expires_at TIMESTAMPTZ`, `ip_address`, `user_agent` | `uq_sessions_token`, `idx_sessions_user_id` |
| `accounts` | `id UUID PK`, `user_id FK -> users(id) ON DELETE CASCADE`, `account_id`, `provider_id`, `issuer`, OAuth token columns, `password` | `idx_accounts_user_id`, `uq_accounts_provider_account` |
| `verifications` | `id UUID PK`, `identifier`, `value`, `expires_at` | `idx_verifications_identifier` |
| `auth_rate_limits` | PK `(scope, key_hash, window_start)`, `scope IN ('sign_in_pair','sign_in_ip','sign_up_ip','direct_add_user')`, `attempt_count >= 1`, `expires_at > window_start` | `auth_rate_limits_pkey`, `idx_auth_rate_limits_expires_at` |

— `data-model.md §Entities & §Indexes, Aggregate 1 auth, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01 — happy path

> **Given** an unauthenticated visitor on the sign-in or registration screen in either Ukrainian (`uk`) or English (`en`)
> **When** the visitor registers with mandatory email, username (3 to 30 letters, digits, underscores, or hyphens, unique case-insensitively), display name, and password (at least 8 characters), or signs in case-insensitively with email or username and password, or completes Google sign-in (which automatically generates a unique editable username)
> **Then** the system grants immediate authenticated access without requiring email confirmation, preserves the selected language, redirects the authenticated `Account Holder` away from sign-in and registration screens whenever they attempt to revisit them, and lands them in deterministic order: their last visited active warehouse, else their owned `Custom Warehouse`, else their first invited `Custom Warehouse`, else the empty onboarding screen.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — error

> **Given** an unauthenticated visitor on the sign-in or registration screen
> **When** the visitor submits malformed registration fields or invalid credentials
> **Then** the system blocks the request and displays clear, localized, plain-language validation messages beneath the offending inputs without exposing raw internal errors.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-03 — domain invariant

> **Given** an email address already registered under one authentication method (either an unverified email-and-password account or a Google sign-in account)
> **When** a visitor completes Google sign-in against an existing unverified password email, or attempts password registration against an existing Google account email
> **Then** the system enforces the unverified-email identity isolation invariant in both directions: it refuses to silently merge Google sign-in into an unverified password account, blocks duplicate password registration on a Google-owned email with a clear prompt to sign in via Google, and allows an already-authenticated `Account Holder` to explicitly link Google sign-in or set a password only from inside Account Settings.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Promote `01_create_auth_core.{up,down}.sql` to `migrations/0002_create_auth_core.{up,down}.sql`
- [ ] Promote `02_create_auth_rate_limits.{up,down}.sql` to `migrations/0003_create_auth_rate_limits.{up,down}.sql`
- [ ] Define Drizzle ORM tables (`users`, `sessions`, `accounts`, `verifications`, `authRateLimits`) in `src/shared/db/schema/auth.ts`
- [ ] Verify `pnpm db:migrate` -> `pnpm db:rollback` -> `pnpm db:migrate` round-trip cleanly against PostgreSQL 18

## Edge cases

| Case | Behaviour |
|---|---|
| Case-insensitive duplicate `email` or `username` (`Admin@Test` vs `admin@test`) | PostgreSQL rejects insert via `uq_users_email_lower` / `uq_users_username_lower` |
| Duplicate Google OAuth `(provider_id, account_id)` across two users | PostgreSQL rejects insert via `uq_accounts_provider_account` |
| Rollback of `0003` then `0002` | Drops `auth_rate_limits` and all 4 auth core tables cleanly with zero leftover indexes |

## Definition of Done

- [ ] Staged migrations `01` and `02` are promoted to live `migrations/` and apply, roll back, and re-apply cleanly via `pnpm db:migrate` / `pnpm db:rollback`
- [ ] Drizzle table definitions in `src/shared/db/schema/auth.ts` match every SQL column, type, and constraint
- [ ] Every Hard Rule inlined above still holds
- [ ] `pnpm typecheck` and `pnpm lint` clean
