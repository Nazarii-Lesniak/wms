---
id: T7
title: "Implement auth use cases and public auth facade"
layer: "app"
deps: ["T6"]
blocks: ["T9", "T10", "T12"]
acs: ["AC-01", "AC-02", "AC-03", "AC-12"]
files_hint:
  - "src/modules/auth/application/"
  - "src/modules/auth/index.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Implement auth use cases and public auth facade

## Place in the sequence

- **Blocked by:** T6 — Install Better Auth 1.7+, wire Drizzle adapter, bidirectional collision hooks, and PG rate-limit repo · **Blocks:** T9 — Warehouse lifecycle & shell context use cases, T10 — Staff & invitations use cases, T12 — Auth route handler, `src/proxy.ts`, and `SCR-01`/`SCR-02`/`SCR-09` · **Wave:** 3 (runs in parallel with T8).
- **Lane:** own lane.

## Why (user story)

> **As an** Account Holder
> **I want** to register or sign in using email or username and password, or Google sign-in, without mandatory email confirmation while preserving my chosen language (`uk` or `en`) and any `Pending Invitation` link
> **So that** I reach my workspace immediately with clear localized feedback and zero redirect loops.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task implements the typed `Result<TValue, AppError>` application use cases for `auth` (sign-up, sign-in, profile/password updates, explicit Google link validation, session logout, and rate-limit guard) and exports the public `src/modules/auth/index.ts` facade consumed by `warehouses` and `src/app/`.

## Inlined context

> `auth` owns Better Auth identity, sessions, OAuth collision guard, rate limits, and `SCR-01/02/09`; `warehouses` depends on `@/modules/auth` facade for session/identity lookups. `auth` never imports from `warehouses`; post-login landing resolution (`AC-01`) composes both facades at the thin `src/app/` route boundary.
>
> — `adr/0006-isolate-auth-and-warehouses-with-ioc-active-work-port.md §Considered options & §Consequences, ADR-0006, abridged` · full text: [ADR-0006](../adr/0006-isolate-auth-and-warehouses-with-ioc-active-work-port.md)

> **Flow 1 & Flow 5 runtime rules:**
> - Sign-up checks `sign_up_ip` (`<= 10/15m`), checks Google email collision (`auth.google_email_collision`), creates account + session.
> - Sign-in checks `sign_in_pair` (`<= 10/15m`) and `sign_in_ip` (`<= 50/15m`), resolves case-insensitive email or username, records failed attempts on invalid credentials.
> - Account settings (`SCR-09`) updates display name, case-insensitive unique username (`auth.username_taken`), password (verifying current password if credential account exists, or setting initial password for Google-only account), explicit Google link (`auth.external_account_already_linked`), and current-session logout.
>
> — `sad.md §6, Flow 1 & Flow 5, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Never log raw passwords, OAuth tokens, or session tokens; never use `use cache` on `getSession()` or `requireAuth()`.
>
> — `sad.md §8, Logging & Authentication, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes (uses T6 repositories).

## API contract

Application use cases implementing the contract semantics for:
- `signUpWithPassword` (`201` / `400` / `409 auth.google_email_collision` / `429`)
- `signInWithCredentials` (`200` / `400` / `401 auth.invalid_credentials` / `429`)
- `signOutCurrentSession` (`204` / `401`)
- `getCurrentAccount` (`200` profile + `linked_providers` / `401`)
- `updateCurrentAccount` (`200` / `400` / `401` / `409 auth.username_taken`)
- `linkGoogleAccount` (`200` / `400` / `401` / `409 auth.external_account_already_linked`)
- Facade helpers for `warehouses`: `getSession()`, `requireAuth()`, `findAccountByEmailOrUsername()`, `consumeRateLimit()`, `updateLastVisitedWarehouse()`.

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

- [ ] Implement `signUpWithPassword`, `signInWithCredentials`, and `signOutCurrentSession` use cases in `src/modules/auth/application/auth-session.ts`
- [ ] Implement `getCurrentAccount`, `updateCurrentAccount` (profile + change/set password), and `linkGoogleAccount` guard in `src/modules/auth/application/account-settings.ts`
- [ ] Implement `consumeRateLimit` and `findAccountByEmailOrUsername` facade helpers in `src/modules/auth/application/facade-helpers.ts`
- [ ] Export the clean public facade from `src/modules/auth/index.ts` (zero internal schema/repo leaks)
- [ ] Add unit tests for all use cases in `src/modules/auth/application/*.test.ts`

## Edge cases

| Case | Behaviour |
|---|---|
| Sign-in with uppercase username `"Admin_User"` when stored as `"admin_user"` | Case-insensitive lookup succeeds and establishes session |
| Google-only user sets a password for the first time in `SCR-09` | Does not require `currentPassword`; creates `'credential'` account row |
| Credential user changes password with wrong `currentPassword` | Returns `VALIDATION_ERROR` without mutating hash |
| 11th failed sign-in for `(IP, identifier)` within 15 min | Returns `RATE_LIMITED` (`auth.rate_limited`) before verifying password |

## Definition of Done

- [ ] Unit tests in `src/modules/auth/application/*.test.ts` pass via `pnpm test:unit` covering happy paths, rate limits, collisions, and profile/password updates
- [ ] `src/modules/auth/index.ts` exports all facade functions with zero imports from `@/modules/warehouses`
- [ ] Every Hard Rule inlined above still holds
- [ ] `pnpm typecheck` and `pnpm lint` clean
