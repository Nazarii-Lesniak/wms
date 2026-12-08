---
id: T6
title: "Install Better Auth 1.7+, wire Drizzle adapter, bidirectional collision hooks, and PG rate-limit repo"
layer: "infra"
deps: ["T1", "T3"]
blocks: ["T7"]
acs: ["AC-01", "AC-02", "AC-03"]
files_hint:
  - "package.json"
  - "pnpm-lock.yaml"
  - "src/modules/auth/infrastructure/"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T6 — Install Better Auth 1.7+, wire Drizzle adapter, bidirectional collision hooks, and PG rate-limit repo

## Place in the sequence

- **Blocked by:** T1 — Promote auth core and rate-limit SQL migrations and Drizzle auth schema, T3 — Implement auth domain invariants, rate-limit policy, and extend `APP_ERROR_CODES` · **Blocks:** T7 — Implement auth use cases and public auth facade · **Wave:** 2 (depends on T1 DB schema and T3 domain policies).
- **Lane:** shares `package.json` and `pnpm-lock.yaml` with T11 — serialized by `implement`.

## Why (user story)

> **As an** Account Holder
> **I want** to register or sign in using email or username and password, or Google sign-in, without mandatory email confirmation while preserving my chosen language (`uk` or `en`) and any `Pending Invitation` link
> **So that** I reach my workspace immediately with clear localized feedback and zero redirect loops.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task installs Better Auth `1.7+`, configures its Drizzle PostgreSQL adapter with `accountLinking.enabled: false` and bidirectional email collision hooks, and implements the PostgreSQL `auth_rate_limits` atomic upsert repository.

## Inlined context

> **Chosen:** Option 1. Disable automatic OAuth linking on unauthenticated sign-in (`accountLinking.enabled: false` in Better Auth) + bidirectional collision guard in Better Auth hooks; explicit linking/password setup strictly in authenticated `SCR-09`. Enforcing the non-merge boundary directly in Better Auth configuration and hooks guarantees every entry point (including direct HTTP `/api/auth/*` callbacks) obeys the bidirectional collision invariant.
>
> — `adr/0002-disable-automatic-unverified-email-oauth-merging.md §Decision outcome, ADR-0002, abridged` · full text: [ADR-0002](../adr/0002-disable-automatic-unverified-email-oauth-merging.md)

> **Chosen:** Option 1. PostgreSQL durable fixed-window bucket table (`auth_rate_limits`) with atomic `INSERT ... ON CONFLICT DO UPDATE` and opportunistic expired-row cleanup on write... hashes `(scope, source_ip, identifier)` via SHA-256 so raw emails or IP addresses are not stored in plaintext.
>
> — `adr/0005-use-postgresql-rate-limit-buckets-with-opportunistic-cleanup.md §Decision outcome, ADR-0005, abridged` · full text: [ADR-0005](../adr/0005-use-postgresql-rate-limit-buckets-with-opportunistic-cleanup.md)

> **Hard rule:** Pin all `@better-auth/*` packages to the same minor version; never import `drizzle-orm/neon-http`; never execute external HTTP calls (including Google OAuth) inside `withTransaction()`.
>
> — `sad.md §8 & §11, Persistence & Better Auth risk, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Reads/writes `users`, `sessions`, `accounts`, `verifications`, and `auth_rate_limits`:
- `auth_rate_limits`: atomic `INSERT INTO auth_rate_limits (scope, key_hash, window_start, attempt_count, expires_at) VALUES (...) ON CONFLICT (scope, key_hash, window_start) DO UPDATE SET attempt_count = auth_rate_limits.attempt_count + 1 RETURNING attempt_count` + opportunistic `DELETE FROM auth_rate_limits WHERE expires_at <= NOW()`.
- `users`: case-insensitive lookup via `lower(email)` (`uq_users_email_lower`) and `lower(username)` (`uq_users_username_lower`).
- `accounts`: provider lookup via `idx_accounts_user_id` and `uq_accounts_provider_account`.

— `data-model.md §Entities & §Indexes, Aggregate 1 auth, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal infrastructure backing `signUpWithPassword`, `signInWithCredentials`, `completeGoogleSignIn`, `linkGoogleAccount`, and `signOutCurrentSession` (no direct route handler yet — exposed in T12).

— `contracts/openapi.yaml, auth operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 — happy path

> **Given** an unauthenticated visitor on the sign-in or registration screen in either Ukrainian (`uk`) or English (`en`)
> **When** the visitor registers with mandatory email, username (3 to 30 letters, digits, underscores, or hyphens, unique case-insensitively), display name, and password (at least 8 characters), or signs in case-insensitively with email or username and password, or completes Google sign-in (which automatically generates a unique editable username)
> **Then** the system grants immediate authenticated access without requiring email confirmation, preserves the selected language, redirects the authenticated `Account Holder` away from sign-in and registration screens whenever they attempt to revisit them, and lands them in deterministic order: their last visited active warehouse, else their owned `Custom Warehouse`, else their first invited `Custom Warehouse`, else the empty onboarding screen.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-03 — domain invariant

> **Given** an email address already registered under one authentication method (either an unverified email-and-password account or a Google sign-in account)
> **When** a visitor completes Google sign-in against an existing unverified password email, or attempts password registration against an existing Google account email
> **Then** the system enforces the unverified-email identity isolation invariant in both directions: it refuses to silently merge Google sign-in into an unverified password account, blocks duplicate password registration on a Google-owned email with a clear prompt to sign in via Google, and allows an already-authenticated `Account Holder` to explicitly link Google sign-in or set a password only from inside Account Settings.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Install `better-auth` (`1.7+`) via `pnpm add` (outside sandbox on Windows per repo rules) in `package.json` / `pnpm-lock.yaml`
- [ ] Configure Better Auth server instance (`src/modules/auth/infrastructure/better-auth.ts`) with Drizzle adapter, UUIDv7 ID generator (`generateUuidV7`), `emailAndPassword.requireEmailVerification: false`, Google social provider, `accountLinking.enabled: false`, auto-username hook on Google create, and bidirectional collision guard hooks
- [ ] Implement PostgreSQL `AuthRateLimitRepository` (`src/modules/auth/infrastructure/rate-limit-repository.ts`) with SHA-256 key hashing, atomic `ON CONFLICT DO UPDATE` upsert, and opportunistic expired-row purge
- [ ] Implement `AuthUserRepository` (`src/modules/auth/infrastructure/user-repository.ts`) for case-insensitive email/username lookup, provider inspection, profile update, and `last_visited_warehouse_id` update
- [ ] Add unit + PostgreSQL integration tests for `AuthRateLimitRepository` and `AuthUserRepository`

## Edge cases

| Case | Behaviour |
|---|---|
| Two concurrent failed sign-ins on the exact same `(IP, identifier)` window | Atomic `ON CONFLICT DO UPDATE` increments `attempt_count` with zero lost updates |
| Expired rate-limit buckets present on disk | Opportunistic `DELETE WHERE expires_at <= NOW()` purges them during the next write |
| Google OAuth user collides with auto-generated username | Hook appends short random suffix and retries until unique |

## Definition of Done

- [ ] `AuthRateLimitRepository` and `AuthUserRepository` integration tests pass against PostgreSQL 18 via `pnpm test:integration`
- [ ] Better Auth config enforces `accountLinking.enabled: false`, `requireEmailVerification: false`, and UUIDv7 IDs
- [ ] Every Hard Rule inlined above still holds (zero `neon-http`, zero raw PII in `auth_rate_limits`)
- [ ] `pnpm typecheck` and `pnpm lint` clean
