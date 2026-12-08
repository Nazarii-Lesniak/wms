---
id: T3
title: "Implement auth domain invariants, rate-limit policy, and extend APP_ERROR_CODES"
layer: "domain"
deps: []
blocks: ["T6"]
acs: ["AC-01", "AC-02", "AC-03"]
files_hint:
  - "src/shared/errors/index.ts"
  - "src/modules/auth/domain/"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Implement auth domain invariants, rate-limit policy, and extend APP_ERROR_CODES

## Place in the sequence

- **Blocked by:** none · **Blocks:** T6 — Install Better Auth 1.7+, wire Drizzle adapter, bidirectional collision hooks, and PG rate-limit repo · **Wave:** 1 (pure domain logic; runs in parallel with T1, T4, T5).
- **Lane:** own lane.

## Why (user story)

> **As an** Account Holder
> **I want** to register or sign in using email or username and password, or Google sign-in, without mandatory email confirmation while preserving my chosen language (`uk` or `en`) and any `Pending Invitation` link
> **So that** I reach my workspace immediately with clear localized feedback and zero redirect loops.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task implements pure validation, username normalization/auto-generation, bidirectional collision decision rules, rate-limit window constants, and the missing typed `APP_ERROR_CODES` (`UNAUTHORIZED`, `CONFLICT`, `RATE_LIMITED`).

## Inlined context

> **Auth brute-force / spam:** Failed sign-in attempts are rate-limited to `≤ 10` failed attempts per 15 minutes per `(source IP, account identifier)` pair plus a higher `≤ 50` failed attempts per 15 minutes per source IP ceiling (preventing cross-IP account lockout while supporting shared warehouse NAT Wi-Fi); registration is rate-limited to `≤ 10` total attempts per 15 minutes per source IP, all returning friendly localized cooldown feedback. Direct-add lookups are rate-limited (`≤ 10` lookup attempts per minute per `Account Holder`).
>
> — `spec.md §6.1, Abuse cases, abridged` · full text: [spec.md](../spec.md)

> **Hard rule:** `src/modules/<mod>/domain/` must remain pure TypeScript with zero imports from `next/*`, `react`, `drizzle-orm`, or `@/shared/db/*` (Biome-enforced).
>
> — `sad.md §2 & §5, Module layer boundaries, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Error envelope codes (`src/shared/errors/index.ts`) and sub-reasons owned by `auth`:
- `APP_ERROR_CODES` adds `"UNAUTHORIZED"`, `"CONFLICT"`, `"RATE_LIMITED"` alongside existing codes.
- Sub-reasons in `details.reason`: `auth.invalid_credentials` (`401`), `auth.unverified_email_collision` (`409`), `auth.google_email_collision` (`409`), `auth.username_taken` (`409`), `auth.external_account_already_linked` (`409`), `auth.rate_limited` (`429`).

— `contracts/openapi.yaml §components/schemas/Error, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

- [ ] Add `UNAUTHORIZED`, `CONFLICT`, and `RATE_LIMITED` to `APP_ERROR_CODES` in `src/shared/errors/index.ts`
- [ ] Implement Zod 4 schemas & pure validators (email, username `^[A-Za-z0-9_-]{3,30}$`, display name 1–80 trimmed, password `>= 8` chars) in `src/modules/auth/domain/validation.ts`
- [ ] Implement deterministic Google auto-username generator (sanitized prefix + collision suffix) in `src/modules/auth/domain/username.ts`
- [ ] Implement pure bidirectional collision evaluator (`evaluateEmailCollision`) and rate-limit scope/window policy (`RATE_LIMIT_POLICIES`) in `src/modules/auth/domain/policies.ts`
- [ ] Add comprehensive unit tests in `src/modules/auth/domain/*.test.ts`

## Edge cases

| Case | Behaviour |
|---|---|
| Username with spaces, Cyrillic, `< 3` or `> 30` chars | Rejected with `VALIDATION_ERROR` |
| Google display name with non-ASCII chars or empty local email part | Auto-username falls back to `user_<random>` matching `^[A-Za-z0-9_-]{3,30}$` |
| Google sign-in on existing unverified password email (`emailVerified: false`, provider `credential`) | `evaluateEmailCollision` returns `CONFLICT` with `auth.unverified_email_collision` |
| Password signup on existing Google email (provider `google`) | `evaluateEmailCollision` returns `CONFLICT` with `auth.google_email_collision` |

## Definition of Done

- [ ] Unit tests in `src/modules/auth/domain/*.test.ts` pass via `pnpm test:unit` covering validation, auto-username, bidirectional collision, and rate-limit policies
- [ ] `src/shared/errors/index.ts` exports `UNAUTHORIZED`, `CONFLICT`, `RATE_LIMITED` with existing tests green
- [ ] Every Hard Rule inlined above still holds (zero DB/Next imports in `domain/`)
- [ ] `pnpm typecheck` and `pnpm lint` clean
