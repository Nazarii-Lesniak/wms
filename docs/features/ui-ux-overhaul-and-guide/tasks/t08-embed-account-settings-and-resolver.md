---
id: T8
title: "Embed Account Settings in workspace shell with deterministic /account resolver and 0-warehouse fallback"
layer: "ui"
deps: ["T2", "T3", "T7"]
blocks: ["T12"]
acs: ["AC-05", "AC-06"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/account/page.tsx"
  - "src/app/[locale]/account/page.tsx"
  - "src/modules/auth/presentation/account-settings-client.tsx"
  - "src/modules/auth/presentation/actions.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T8 — Embed Account Settings in workspace shell with deterministic /account resolver and 0-warehouse fallback

## Place in the sequence

- **Blocked by:** T2 (OAuth allowlist & auth actions), T3 (`SettingsSectionCard`), T7 (`WorkspaceShell`) · **Blocks:** T12 (E2E & CI gate) · **Wave:** 3 (parallel with T9, T10, T11).
- **Lane:** Own lane (`SCR-08`, `SCR-09` Account Settings).

## Why (user story)

> **As an** Account Holder, Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** Account Settings embedded inside the workspace shell using structured sectioned cards (holding display name, username, password management, Google sign-in linking, and relocated theme and language switchers without a redundant go-to-workspace button, while zero-warehouse accounts keep a standalone fallback with a return link to onboarding)
> **So that** personal preferences and account administration live in uniform, predictable screens.
>
> — `spec.md §4, US-03, abridged` · full text: [spec.md](../spec.md)

This task adds the embedded workspace route `src/app/[locale]/w/[warehouseId]/account/page.tsx` (`SCR-08`), updates `/[locale]/account` with deterministic warehouse redirection + zero-warehouse standalone fallback (`SCR-09`), and refactors `AccountSettingsClient` to use `SettingsSectionCard` with relocated Theme & Language switchers.

## Inlined context

> `SCR-08`: renders inside `WorkspaceShell` (no `Go to workspace` button) with `SettingsSectionCard` for Display Name, Username, Appearance & Language (relocated from workspace header), Password & Google Linking (route-aware `callbackURL`/`errorCallbackURL` returning to `SCR-08`), and workspace layout revalidation refreshing sidebar footer display name on save. `SCR-09`: standalone fallback strictly when user holds `0` warehouses, preserving canonical `?error=` notice and displaying `Back to onboarding` (`SCR-06`) link with zero redirect loop.
>
> — `screens.md §Screens, SCR-08 & SCR-09, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Deterministic resolution order on `/[locale]/account`: `last_visited_warehouse_id -> owned Custom Warehouse -> first active Seat -> Sandbox Warehouse -> standalone fallback`; validate `?error=` against canonical allowlist (`ADR-0002`, `spec.md` §6.1).
>
> — `sad.md §4 & §6, US-03a, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code -> read [screens.md](../screens.md), [spec.md](../spec.md), [ADR-0002](../adr/0002-use-hybrid-app-router-embedded-account-and-local-sidebar-state.md).

## Data delta

| Column | Type | Constraints | Change |
|---|---|---|---|
| `users.last_visited_warehouse_id` | `UUID` | nullable FK -> `warehouses(id)` | read-only (first priority in `/account` resolver) |
| `users.display_name` / `username` | `VARCHAR` | `1..80` / `3..30` | read/write (`updateAccountProfile`) |

— `data-model.md §Entities, table users, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `GET /api/v1/account/resolve` (`resolveAccountSettingsRoute`) -> `embedded` or `standalone_fallback` + `validated_error`.
- `PATCH /api/v1/account/profile` (`updateAccountProfile`) -> `200 AccountProfile` + workspace layout revalidation.
- `POST /api/v1/auth/link-social/google` (`initiateGoogleAccountLink`) -> route-aware `callback_url` / `error_callback_url`.

— `contracts/openapi.yaml, resolveAccountSettingsRoute / updateAccountProfile / initiateGoogleAccountLink, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-05 — happy

> **Given** an authenticated `Account Holder` holds an active `Seat` in at least one warehouse
> **When** the `Account Holder` opens Account Settings from the sidebar footer or navigates to the standalone Account Settings address, updates their display name or username, changes or sets a password, links Google sign-in, or changes interface theme or language
> **Then** the system renders Account Settings inside the active workspace shell (resolving the target warehouse deterministically when entered without warehouse context in order: last active warehouse -> owned `Custom Warehouse` -> first active `Seat` -> `Sandbox Warehouse` -> standalone fallback) using the same visual framing as operational dashboards and catalogs—removing the now-redundant go-to-workspace button—organized into structured sectioned cards (section heading, short description, input control, footer guidance, and right-aligned Save button) that include the relocated theme and language switchers (removed from the workspace top header while remaining in the public header on landing, product overview, and pricing pages), immediately refreshes the displayed user name in the sidebar footer after saving profile edits, and returns Google account-linking callbacks cleanly to the embedded workspace Account Settings screen while preserving any failure message across redirects.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-06 — cross-context

> **Given** an authenticated `Account Holder` currently holds zero warehouse memberships (neither an owned `Custom Warehouse`, an invited `Seat`, nor a `Sandbox Warehouse`)
> **When** the `Account Holder` opens Account Settings or returns from an external Google-linking attempt with an error notice
> **Then** the system renders the standalone Account Settings screen cleanly (without redirecting into an infinite loop), preserves any error notice, and displays a clear return action back to the onboarding screen so the actor can create a `Custom Warehouse` or launch the `Sandbox Warehouse`.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Create `src/app/[locale]/w/[warehouseId]/account/page.tsx` (`dynamic = "force-dynamic"`, membership-gated via `workspace-guard.ts`, renders embedded `AccountSettingsClient`)
- [ ] Update `src/app/[locale]/account/page.tsx` to run deterministic warehouse resolution (preserving allowlisted `?error=`) and redirect to `/[locale]/w/[warehouseId]/account`, or render `SCR-09` standalone with `Back to onboarding` link strictly when `0` warehouses exist
- [ ] Refactor `src/modules/auth/presentation/account-settings-client.tsx` to `SettingsSectionCard` layout, embed Theme & Language switchers, remove `Go to workspace` in embedded mode, and pass route-aware Google OAuth `callbackURL`/`errorCallbackURL`
- [ ] Call `revalidatePath` on workspace layout inside profile update action (`src/modules/auth/presentation/actions.ts`) so sidebar footer display name refreshes immediately
- [ ] Add unit tests covering deterministic resolution order, 0-warehouse fallback, and canonical `?error=` preservation

## Edge cases

| Case | Behaviour |
|---|---|
| User's `last_visited_warehouse_id` was deleted or membership revoked | Resolver falls through cleanly to owned `Custom Warehouse` -> first active `Seat` -> `Sandbox Warehouse` -> standalone fallback |
| Google OAuth link fails on embedded `/w/[id]/account` | Returns to `/[locale]/w/[id]/account?error=<canonical>` with `ErrorAlert` preserved |

## Definition of Done

- [ ] Unit tests for deterministic resolver, `SCR-08` embedded Account Settings, and `SCR-09` 0-warehouse fallback pass
- [ ] `pnpm typecheck` and `pnpm lint` clean
