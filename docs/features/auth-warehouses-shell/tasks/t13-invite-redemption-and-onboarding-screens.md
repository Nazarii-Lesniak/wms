---
id: T13
title: "Build SCR-03 (Invite Redemption), SCR-04 (Onboarding), and SCR-10 (Create Warehouse Dialog)"
layer: "ui"
deps: ["T9", "T10", "T11"]
blocks: ["T14", "T16"]
acs: ["AC-04", "AC-05", "AC-06", "AC-08"]
files_hint:
  - "src/modules/warehouses/presentation/onboarding-actions.ts"
  - "src/modules/warehouses/presentation/invite-redemption.tsx"
  - "src/modules/warehouses/presentation/onboarding-form.tsx"
  - "src/modules/warehouses/presentation/create-warehouse-dialog.tsx"
  - "src/app/[locale]/invite/"
  - "src/app/[locale]/onboarding/"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T13 — Build SCR-03 (Invite Redemption), SCR-04 (Onboarding), and SCR-10 (Create Warehouse Dialog)

## Place in the sequence

- **Blocked by:** T9 — Warehouse lifecycle & shell context use cases, T10 — Staff & invitations use cases, T11 — Build 13 shared UI primitives in `src/shared/ui/` and register them in `docs/design-system.md` · **Blocks:** T14 — `SCR-05`/`SCR-06` Workspace Shell & Overview (embeds `SCR-10` Create Dialog), T16 — Concurrency/security integration tests and Playwright E2E suite · **Wave:** 5.
- **Lane:** own lane.

## Why (user story)

> **As an** Account Holder
> **I want** to create my first `Custom Warehouse` from a clean onboarding screen within the Free-tier cap of 1 owned `Custom Warehouse`
> **So that** I have an isolated tenant workspace ready to configure.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task implements the Server Actions and responsive UI for `SCR-03` (Invitation Redemption with explicit Join/Switch confirmation), `SCR-04` (Empty Warehouse Onboarding with post-delete/leave/removal notice), and `SCR-10` (Create Custom Warehouse modal/sheet launched from the shell switcher).

## Inlined context

> **Screens & states implemented (from `screens.md`):**
> - `SCR-03` (`/[locale]/invite/[token]`): `default (unauthenticated)` (Sign In / Create Account CTAs preserving locale + `?invite=<token>`), `default (authenticated confirm)` (warehouse name, `StatusBadge` roles, expiry, signed-in account, explicit Join Warehouse & Switch Account CTAs — never auto-redeems on GET), `loading`, `error (invalid/expired/revoked/used)` (`410`), `error (already a member)` (`200 already_member: true` or `409`, token preserved unconsumed). Reuses `LocaleLayout`, `BaseCursorSurface`, `AuthCard`, `StatusBadge`, `Button`, `ErrorAlert`, `PageSkeleton`.
> - `SCR-04` (`/[locale]/onboarding`): `empty (primary default)` (optional deleted/left/removed info banner + create warehouse form + Account Settings / Logout), `loading`, `validation` (`400` trimmed name 2–80), `error (quota / server)` (`409 QUOTA_EXCEEDED`). Reuses `LocaleLayout`, `BaseCursorSurface`, `AuthCard`, `EmptyState`, `ErrorAlert`, `TextField`, `Button`, `PageSkeleton`.
> - `SCR-10` (modal `ConfirmDialog` / `< 768px` sheet): `default` (when `owned_custom_warehouses === 0`), `loading`, `validation`, `error (Free-tier 1-warehouse cap)` (`409 QUOTA_EXCEEDED` or pre-checked `>= 1` with Pricing link). Reuses `ConfirmDialog`, `TextField`, `Button`, `ErrorAlert`.
>
> — `screens.md §Screens, SCR-03, SCR-04 & SCR-10, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `SCR-03` page load (`GET`) must NEVER auto-redeem an invitation for a signed-in user; `0 px` horizontal overflow at `360 px` in `uk` and `en`.
>
> — `spec.md §5 AC-04 & §6, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml) · [screens.md](../screens.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Server Actions & RSC loaders backing:
- `inspectPendingInvitation` (`GET /api/v1/invitations/{token}` → `200` / `410`)
- `redeemPendingInvitation` (`POST /api/v1/invitations/{token}/redeem` → `200` redirect `/[locale]/w/[warehouseId]` / `401` / `409 warehouses.already_member` / `410`)
- `createCustomWarehouse` (`POST /api/v1/warehouses` → `201` redirect `/[locale]/w/[warehouseId]` / `400` / `409 QUOTA_EXCEEDED warehouses.owned_warehouse_quota_reached`).

— `contracts/openapi.yaml, inspectPendingInvitation, redeemPendingInvitation & createCustomWarehouse, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-04 — cross-context

> **Given** an unexpired, unused `Pending Invitation` open bearer link for a `Custom Warehouse` opened by either an unauthenticated visitor or an already-authenticated `Account Holder`
> **When** an unauthenticated visitor completes registration or Google sign-in in their chosen language (`uk` or `en`), or an already-authenticated `Account Holder` reviews the confirmation screen (showing the target warehouse, pre-assigned roles, and signed-in account with options to join or switch accounts) and explicitly confirms joining
> **Then** the system preserves the chosen language and invitation intent across authentication, never auto-redeems silently on page visit for signed-in accounts, refuses redemption without consuming the link if the signed-in `Account Holder` already holds a `Seat` in that warehouse, and upon valid confirmation atomically redeems the `Pending Invitation` into an active `Seat` with its pre-assigned roles and opens that `Custom Warehouse` workspace instead of empty onboarding.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — happy path

> **Given** an authenticated `Account Holder` who currently owns zero `Custom Warehouse`s
> **When** the `Account Holder` submits a valid warehouse name (2 to 80 characters after trimming leading and trailing whitespace, plus optional address or timezone) on the onboarding screen or from the shell warehouse switcher
> **Then** the system creates the isolated `Custom Warehouse`, assigns the `Account Holder` as its `Warehouse Owner` with `System Administrator` access, and opens the workspace shell for that warehouse.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-06 — domain invariant

> **Given** an authenticated `Account Holder` on the Free tier who already owns 1 `Custom Warehouse`
> **When** the `Account Holder` attempts to create a second `Custom Warehouse`
> **Then** the system blocks creation and explains plainly that the Free tier allows at most 1 owned `Custom Warehouse`; conversely, holding an invited `Seat` in another owner's warehouse does not block the `Account Holder` from creating their own 1 `Custom Warehouse`.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `createCustomWarehouseAction` and `redeemPendingInvitationAction` in `src/modules/warehouses/presentation/onboarding-actions.ts`
- [ ] Build `SCR-03` (`src/modules/warehouses/presentation/invite-redemption.tsx` + `src/app/[locale]/invite/[token]/page.tsx` & `loading.tsx`)
- [ ] Build `SCR-04` (`src/modules/warehouses/presentation/onboarding-form.tsx` + `src/app/[locale]/onboarding/page.tsx` & `loading.tsx`)
- [ ] Build `SCR-10` (`src/modules/warehouses/presentation/create-warehouse-dialog.tsx`) for reuse inside `WorkspaceShell`
- [ ] Add unit tests for action validation and invite/onboarding state rendering

## Edge cases

| Case | Behaviour |
|---|---|
| Signed-in user clicks `Switch Account` on `SCR-03` | Signs out current session and redirects to `/[locale]/sign-in?invite=<token>` preserving locale and token |
| User submits warehouse name `"   A   "` (1 char after trim) | Blocked with localized inline `VALIDATION_ERROR` |
| Already-owning user triggers `SCR-10` from shell switcher | Shows `SCR-10 cap reached` warning explaining 1-owned Free limit and link to Plans |

## Definition of Done

- [ ] `SCR-03`, `SCR-04`, and `SCR-10` implement all states declared in `screens.md` with `loading.tsx` skeletons and approved `uk`/`en` copy
- [ ] Unit tests for onboarding and invitation actions pass via `pnpm test:unit`
- [ ] Every Hard Rule inlined above still holds (`SCR-03` never auto-redeems on GET)
- [ ] `pnpm typecheck` and `pnpm lint` clean
