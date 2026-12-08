---
id: T12
title: "Wire Better Auth HTTP route, src/proxy.ts guards, auth Server Actions, and SCR-01/SCR-02/SCR-09"
layer: "ports"
deps: ["T7", "T11"]
blocks: ["T16"]
acs: ["AC-01", "AC-02", "AC-03", "AC-12"]
files_hint:
  - "src/proxy.ts"
  - "src/app/api/auth/"
  - "src/modules/auth/presentation/"
  - "src/app/[locale]/(auth)/"
  - "src/app/[locale]/account/"
owner: "Nazarii Lesniak"
estimate: "L"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T12 — Wire Better Auth HTTP route, src/proxy.ts guards, auth Server Actions, and SCR-01/SCR-02/SCR-09

## Place in the sequence

- **Blocked by:** T7 — Implement auth use cases and public auth facade, T11 — Build 13 shared UI primitives in `src/shared/ui/` and register them in `docs/design-system.md` · **Blocks:** T16 — Concurrency/security integration tests and desktop + 360 px mobile Playwright E2E suite · **Wave:** 4 (runs in parallel with T9/T10).
- **Lane:** own lane.

## Why (user story)

> **As an** Account Holder
> **I want** to register or sign in using email or username and password, or Google sign-in, without mandatory email confirmation while preserving my chosen language (`uk` or `en`) and any `Pending Invitation` link
> **So that** I reach my workspace immediately with clear localized feedback and zero redirect loops.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task exposes Better Auth's HTTP protocol handler (`/api/auth/[...all]`), adds locale-preserving auth redirect fast-paths to `src/proxy.ts`, wires auth Server Actions, and implements `SCR-01` (Sign-In), `SCR-02` (Sign-Up), and `SCR-09` (Account Settings).

## Inlined context

> **Screens & states implemented (from `screens.md`):**
> - `SCR-01` (`/[locale]/sign-in`, `?invite=<token>` optional): `default` (with optional pending-invite info banner), `loading`, `validation` (`400`), `error (invalid credentials)` (`401`), `error (rate-limited)` (`429`), `error (Google collision)` (`409 auth.unverified_email_collision`). Reuses `LocaleLayout`, `BaseCursorSurface`, `AuthCard`, `TextField`, `Button`, `ErrorAlert`, `PageSkeleton`.
> - `SCR-02` (`/[locale]/sign-up`, `?invite=<token>` optional): `default`, `loading`, `validation` (`400`), `error (collision / duplicate)` (`409 auth.google_email_collision` / duplicate), `error (rate-limited)` (`429`). Reuses same primitives.
> - `SCR-09` (`/[locale]/account`): `default` (Profile, Security & Sign-in Methods, Free-Tier Quota Summary `0/1` or `1/1` + Pricing link, Session Logout), `loading`, `validation`, `error (conflict / unauthorized)` (`409 auth.username_taken` | `auth.external_account_already_linked`, `401` → redirect `SCR-01`), `success` (`Toast` / logout → `SCR-01`). Reuses `WorkspaceShell` (or `AuthCard` when 0 warehouses), `TextField`, `StatusBadge`, `Button`, `ErrorAlert`, `PageSkeleton`, `Toast`.
>
> — `screens.md §Screens, SCR-01, SCR-02 & SCR-09, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `src/app/` routes are thin routing/wiring only (never import `drizzle-orm`, `@/shared/db/*`, or module internals); never use `use cache` on auth/account routes; preserve `locale` (`uk`/`en`) and `?invite=<token>` across sign-in/sign-up/Google OAuth redirects with zero redirect loops.
>
> — `sad.md §5 & §8, Authentication & Internationalisation, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml) · [screens.md](../screens.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

- `GET/POST /api/auth/[...all]` — Better Auth HTTP protocol handler (Google OAuth callback, session cookies).
- Server Actions backing `signUpWithPassword`, `signInWithCredentials`, `completeGoogleSignIn`, `signOutCurrentSession`, `getCurrentAccount`, `updateCurrentAccount`, `linkGoogleAccount`.

— `contracts/openapi.yaml, auth operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

- [ ] Create `src/app/api/auth/[...all]/route.ts` delegating strictly to `@/modules/auth` facade
- [ ] Update `src/proxy.ts` to combine `next-intl` locale routing with cookie fast-path redirects (preserving `locale` and `?invite=<token>` without deadlocks)
- [ ] Implement Auth Server Actions (`src/modules/auth/presentation/actions.ts`) and RHF+Zod Client Islands for `SCR-01`, `SCR-02`, and `SCR-09`
- [ ] Create thin App Router pages + `loading.tsx` skeletons under `src/app/[locale]/(auth)/sign-in/`, `src/app/[locale]/(auth)/sign-up/`, and `src/app/[locale]/account/`

## Edge cases

| Case | Behaviour |
|---|---|
| Authenticated user visits `/uk/sign-in` or `/en/sign-up` | Server component redirects immediately to resolved landing warehouse or `/[locale]/onboarding` (never loops) |
| Visitor on `/uk/sign-in?invite=abc` switches language to `en` | Navigates to `/en/sign-in?invite=abc` preserving `invite` query param |
| Unauthenticated visitor opens `/uk/account` | Redirects to `/uk/sign-in` |

## Definition of Done

- [ ] `SCR-01`, `SCR-02`, and `SCR-09` render all states declared in `screens.md` with localized `uk`/`en` copy and `loading.tsx` skeletons
- [ ] `src/proxy.ts` and `/api/auth/[...all]` enforce auth boundaries with zero redirect loops
- [ ] Unit/route tests for auth actions and proxy redirect logic pass via `pnpm test:unit`
- [ ] `pnpm typecheck` and `pnpm lint` clean
