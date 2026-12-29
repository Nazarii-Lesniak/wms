---
id: T2
title: "Refactor auth sign-up to 3 fields with pre-Better-Auth auto-username and OAuth allowlist"
layer: "app"
deps: []
blocks: ["T6", "T8"]
acs: ["AC-01", "AC-02", "AC-03", "AC-05", "AC-06"]
files_hint:
  - "src/modules/auth/domain/validation.ts"
  - "src/modules/auth/domain/username.ts"
  - "src/modules/auth/application/auth-session.ts"
  - "src/modules/auth/application/account-settings.ts"
  - "src/modules/auth/presentation/actions.ts"
  - "src/modules/auth/index.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T2 — Refactor auth sign-up to 3 fields with pre-Better-Auth auto-username and OAuth allowlist

## Place in the sequence

- **Blocked by:** none · **Blocks:** T6 (Public & Auth screens), T8 (Embedded Account Settings) · **Wave:** 1 (parallel with T1 and T3).
- **Lane:** Own lane (`src/modules/auth/{domain,application}`).

## Why (user story)

> **As a** Public Visitor
> **I want** to register with strictly three fields (email, password, and password confirmation) with localized placeholders, a compact form footprint, automatic unique username and display-name generation, a hover-responsive back-to-home arrow next to the logo, and flicker-free language switching on authentication screens, or sign in using email or username and password or Google sign-in
> **So that** creating an account or signing in feels fast, clean, and free of distracting reload flashes or premature profile fields.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task implements 3-field registration validation, pre-Better-Auth deterministic collision-retried auto-username/display-name generation, and server-side same-origin OAuth callback + canonical `?error=` allowlists.

## Inlined context

> **Chosen:** Option 1 (`ADR-0004`). Normalize email prefix (lowercase letters, digits, underscores, 3–30 chars, fallback `user`), append `_2`, `_3`, … on collision with bounded retry against `uq_users_username_lower`, derive initial `displayName` (`<= 32` chars), and pass non-empty `username` into Better Auth so `better-auth.ts:117` (`rawUsername ? "credential" : "google"`) preserves bidirectional email isolation.
>
> — `adr/0004-generate-deterministic-usernames-before-better-auth-signup.md §Decision outcome, ADR-0004, abridged` · full text: [ADR-0004](../adr/0004-generate-deterministic-usernames-before-better-auth-signup.md)

> **Hard rule:** External-linking callback targets (`callbackURL`/`errorCallbackURL`) and redirected `?error=` notices accept only validated in-app paths (`/[locale]/account` or `/[locale]/w/[uuid]/account`) and canonical error identifiers, rejecting external URLs or arbitrary payloads.
>
> — `spec.md §6.1, Abuse case #4, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code -> read [spec.md](../spec.md), [sad.md](../sad.md), [ADR-0004](../adr/0004-generate-deterministic-usernames-before-better-auth-signup.md), [openapi.yaml](../contracts/openapi.yaml).

## Data delta

| Column | Type | Constraints | Change |
|---|---|---|---|
| `users.username` | `VARCHAR(30)` | `NOT NULL`, `uq_users_username_lower`, `^[A-Za-z0-9_-]{3,30}$` | read/write (collision-retried lookup) |
| `users.display_name` | `VARCHAR(80)` | `NOT NULL` | write (initial sanitized prefix `<= 32` chars) |
| `users.email` | `VARCHAR(255)` | `NOT NULL`, `uq_users_email_lower` | read/write (email isolation check) |

— `data-model.md §Entities, table users, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST /api/v1/auth/sign-up` (`signUpWithPassword`) -> `201 AuthSuccessResponse`; request: `email`, `password` (`>=8`), `confirm_password`, `locale`, `invite_token`; errors: `400 VALIDATION_ERROR`, `409 CONFLICT` (`auth.google_email_collision`), `429 RATE_LIMITED`.
- `POST /api/v1/auth/link-social/google` (`initiateGoogleAccountLink`) -> validates `callback_url` / `error_callback_url` against `^/(uk|en)/(account|w/[0-9a-f-]{36}/account)$`.
- `GET /api/v1/account/resolve` (`resolveAccountSettingsRoute`) -> validates `?error=` against `CanonicalAccountErrorCode`.

— `contracts/openapi.yaml, signUpWithPassword / initiateGoogleAccountLink / resolveAccountSettingsRoute, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-02 — error

> **Given** a `Public Visitor` is on the registration or sign-in screen in Ukrainian or English
> **When** the visitor submits a malformed email address, a password shorter than 8 characters, a password confirmation that does not match the password, an already-registered email, or invalid sign-in credentials
> **Then** the system blocks the request without creating a session or account and explains clearly beneath the offending input(s) in plain localized language what must be corrected, without exposing raw internal error codes or technical details.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-03 — domain invariant

> **Given** an existing `Account Holder` already owns an automatically generated username matching a given email prefix, OR an email address is already registered under either an unverified password account or a Google sign-in account
> **When** a second `Public Visitor` completes three-field password registration using a different email address that shares the same prefix, or attempts to mix Google sign-in and password registration on an existing email
> **Then** the system guarantees a distinct, collision-free automatic username for the new password registration and records the account strictly as a credential password account (never misclassifying it as a Google sign-in account), while continuing to enforce bidirectional unverified-email identity isolation so Google sign-in never silently merges into an unverified password account and password registration is blocked on a Google-owned email with clear guidance to sign in via Google.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Update `signUpSchema` in `src/modules/auth/domain/validation.ts` to strictly `{ email, password, confirmPassword }` with match refinement
- [ ] Add deterministic collision-retried `generateDeterministicUsername` & `deriveInitialDisplayName` in `src/modules/auth/domain/username.ts`
- [ ] Wire pre-Better-Auth username generation + bounded unique-constraint retry loop in `src/modules/auth/application/auth-session.ts`
- [ ] Add same-origin callback allowlist & canonical `?error=` validator in `src/modules/auth/application/account-settings.ts` and export via `src/modules/auth/index.ts`
- [ ] Add unit + PostgreSQL integration tests covering prefix collision, Google/credential isolation, and untrusted callback rejection

## Edge cases

| Case | Behaviour |
|---|---|
| Email prefix has only symbols (e.g. `+++@example.test`) | Normalized prefix falls back to `user` (or `user_2`, …) |
| Concurrent signups with identical email prefix | Bounded retry loop catches `uq_users_username_lower` conflict and increments numeric suffix |
| Untrusted `callback_url` like `https://evil.test` or arbitrary `?error=<script>` | Rejected with `400 VALIDATION_ERROR` or stripped to `null` |

## Definition of Done

- [ ] Auth unit and PostgreSQL integration tests pass for 3-field signup, prefix collisions, bidirectional email isolation, and OAuth/error allowlists
- [ ] `pnpm typecheck` and `pnpm lint` clean
