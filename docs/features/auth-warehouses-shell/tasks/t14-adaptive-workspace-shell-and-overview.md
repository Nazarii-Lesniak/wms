---
id: T14
title: "Build SCR-05 (Adaptive Workspace Shell & Overview) and SCR-06 (Upcoming Module Placeholders)"
layer: "ui"
deps: ["T9", "T11", "T13"]
blocks: ["T15", "T16"]
acs: ["AC-01", "AC-10", "AC-11", "AC-12"]
files_hint:
  - "src/modules/warehouses/presentation/shell-actions.ts"
  - "src/modules/warehouses/presentation/workspace-shell-client.tsx"
  - "src/app/[locale]/w/[warehouseId]/layout.tsx"
  - "src/app/[locale]/w/[warehouseId]/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/[module]/"
owner: "Nazarii Lesniak"
estimate: "L"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T14 — Build SCR-05 (Adaptive Workspace Shell & Overview) and SCR-06 (Upcoming Module Placeholders)

## Place in the sequence

- **Blocked by:** T9 — Warehouse lifecycle & shell context use cases, T11 — Build 13 shared UI primitives in `src/shared/ui/` and register them in `docs/design-system.md`, T13 — `SCR-03`/`SCR-04`/`SCR-10` (embeds `SCR-10` Create Dialog in switcher) · **Blocks:** T15 — `SCR-07`/`SCR-08` (renders inside `[warehouseId]/layout.tsx`), T16 — Concurrency/security integration tests and Playwright E2E suite · **Wave:** 5.
- **Lane:** own lane.

## Why (user story)

> **As an** Account Holder
> **I want** an adaptive bilingual workspace shell with a collapsible and resizable click-accordion sidebar on desktop, a full navigation drawer on mobile, Light and Dark themes, `uk` and `en` language switching, bottom-left account controls (profile, logout, plan limits link), and layout-matched loading skeletons
> **So that** every operational and administrative control works identically on a phone and a desktop screen.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task wires the tenant-guarded `/[locale]/w/[warehouseId]/layout.tsx` RSC shell (updating `last_visited_warehouse_id` and handling displaced-member / clamped-role redirects), builds `SCR-05` (Adaptive Workspace Shell, Warehouse Switcher + `SCR-10`, `Role Switcher`, `Active Task/Cart Banner`, Overview), and builds `SCR-06` (localized upcoming-module placeholders).

## Inlined context

> **Screens & states implemented (from `screens.md`):**
> - `SCR-05` (`/[locale]/w/[warehouseId]`): `default` (desktop collapsible/resizable click-accordion sidebar + icon-rail popovers; mobile `< 768px` full drawer with identical switchers, groups, Light/Dark theme, `uk`/`en` toggle, bottom-left Account → `SCR-09`; role-filtered navigation + Overview summary cards), `default (active work banner)` (`ActiveCartBanner` with Switch back & Resume CTA when `owningRole != activeRole`), `loading` (`PageSkeleton`, `CLS <= 0.1`), `error (role clamped)` (`Toast`/`ErrorAlert`), `error (lost Seat / load failure)` (`404` → redirect to next warehouse or `SCR-04` with notice; transient error → `ErrorAlert` + Retry), `success` (`Toast`). Reuses `LocaleLayout`, `BaseCursorSurface`, `WorkspaceShell`, `ActiveCartBanner`, `StatusBadge`, `Button`, `ErrorAlert`, `PageSkeleton`, `Toast`, plus `SCR-10` `CreateWarehouseDialog`.
> - `SCR-06` (`/[locale]/w/[warehouseId]/[module]` for `topology`, `catalog`, `inventory`, `inbound`, `outbound`, `tasks`, `audit`, `analytics`): `empty (primary default)` (`EmptyState` + `StatusBadge` active role + Back to Overview CTA), `loading` (`PageSkeleton`), `error (forbidden / lost Seat)` (`403` `ErrorAlert` with Role Switcher / Overview CTA; `404` → redirect). Reuses `WorkspaceShell`, `EmptyState`, `StatusBadge`, `Button`, `ErrorAlert`, `PageSkeleton`.
>
> — `screens.md §Screens, SCR-05 & SCR-06, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Zero `use cache` on `[warehouseId]/layout.tsx` or any tenant read (`ADR-0001`, `ADR-0003`); `Active Task/Cart Banner` reads strictly from `ActiveWorkProviderPort` (`ADR-0006`, no-op default in Step 2); `0 px` horizontal overflow at `360 px` in `uk` and `en`.
>
> — `sad.md §4, §5 & §6, ADR-0001/0003/0006, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml) · [screens.md](../screens.md)) and follow it. Do not guess.

## Data delta

No DB changes (updates `users.last_visited_warehouse_id` via `@/modules/auth` facade on valid warehouse entry).

## API contract

RSC loaders & Server Actions backing:
- `getWarehouseShellContext` (`GET /api/v1/warehouses/{warehouseId}/context` → `200` / `401` / `404`)
- `listAccessibleWarehouses` (`GET /api/v1/warehouses` → `200` / `401`)
- `switchActiveRole` (`PATCH /api/v1/warehouses/{warehouseId}/active-role` → `200` / `400` / `403` / `404`).

— `contracts/openapi.yaml, getWarehouseShellContext, listAccessibleWarehouses & switchActiveRole, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-10 — authorization

> **Given** an authenticated member viewing a `Custom Warehouse` via the `Role Switcher`
> **When** a member enters the warehouse for the first time, or a `Warehouse Owner` switches among any of the 9 fixed operational roles, or an invited member switches among their Admin-granted roles, or an invited member attempts to activate an ungranted role or act in a warehouse where they hold no `Seat`
> **Then** the initial active role defaults deterministically to `System Administrator` for the `Warehouse Owner` and to the highest-priority granted role (in canonical order: `System Administrator`, `Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor`) for an invited member; the system enforces the currently active role on navigation and actions (while the `Warehouse Owner` always retains the irrevocable ability to switch back to `System Administrator` via the `Role Switcher`), denies any ungranted role or cross-tenant action, and persists active role strictly per `(Account Holder, warehouse)` pair with explicit warehouse context on every action (completely isolating different warehouses across tabs, while same-warehouse tabs share and synchronize that warehouse's active role on the next action).
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — cross-context

> **Given** an authenticated member viewing a `Custom Warehouse`
> **When** the read-only active-work state contract reports an in-progress task or a non-empty virtual cart belonging to that member in the current warehouse whose owning operational role differs from the member's currently selected role in the `Role Switcher`
> **Then** the workspace shell displays a persistent, non-overlapping `Active Task/Cart Banner` warning the member about the active work with an interactive switch-back and resume action supplied by the contract until the work is resumed or cleared, and hides the banner whenever the member is viewing the owning role or when the active-work provider reports empty state.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — happy path

> **Given** an authenticated `Account Holder` using the workspace shell on either a desktop screen or a narrow mobile phone
> **When** the `Account Holder` switches warehouses or initiates creating their first owned `Custom Warehouse` (when owning 0) via the shell warehouse switcher, expands or collapses role-filtered navigation groups (live Step 2 destinations plus localized empty-state placeholders for upcoming WMS modules), collapses or resizes the desktop sidebar, opens the mobile navigation drawer, switches Light or Dark theme, switches language between `uk` and `en`, or uses bottom-left account settings (editing display name, username, password change or setup, explicit Google sign-in linking, viewing current Free-tier quota usage with a link to the future Pricing page, and logging out of the current session)
> **Then** every control is accessible via click or tap with identical functionality across desktop and mobile, displays layout-matched loading skeletons while loading, preserves text selection under the default arrow cursor, and renders Ukrainian and English labels without horizontal overflow or hidden controls.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `switchActiveRoleAction` and `resumeActiveWorkAction` in `src/modules/warehouses/presentation/shell-actions.ts`
- [ ] Build `WorkspaceShellClient` (`src/modules/warehouses/presentation/workspace-shell-client.tsx`) wiring warehouse switcher + `SCR-10`, `Role Switcher`, role-filtered click-accordion nav, desktop collapse/resize, mobile drawer, Light/Dark theme toggle, `uk`/`en` locale switcher, bottom-left Account link, and `ActiveCartBanner`
- [ ] Create tenant-guarded `src/app/[locale]/w/[warehouseId]/layout.tsx` (RSC, zero `use cache`, displaced-member redirect to next warehouse / `SCR-04` with notice, `role_clamped` notice) + `loading.tsx`
- [ ] Create `SCR-05` Overview (`src/app/[locale]/w/[warehouseId]/page.tsx`) and `SCR-06` Upcoming Module Placeholder (`src/app/[locale]/w/[warehouseId]/[module]/page.tsx` + `loading.tsx`)
- [ ] Update root `src/app/[locale]/page.tsx` to route authenticated users via deterministic post-login landing (`AC-01`) and unauthenticated visitors to `/[locale]/sign-in`

## Edge cases

| Case | Behaviour |
|---|---|
| Two browser tabs open `/uk/w/<idA>` and `/uk/w/<idB>` simultaneously | Switching role in `<idA>` updates only `<idA>`; `<idB>` stays isolated |
| Member's active role was revoked by admin before next navigation | Layout clamps role, persists it, and displays localized `role_clamped` warning banner/toast |
| Unknown `[module]` segment (not one of the 8 upcoming modules) | Returns Next.js `notFound()` |

## Definition of Done

- [ ] `SCR-05` and `SCR-06` implement all states declared in `screens.md` across desktop and mobile (`360 px`) with `loading.tsx` skeletons
- [ ] Unit tests for `switchActiveRoleAction` and role-filtered navigation pass via `pnpm test:unit`
- [ ] Every Hard Rule inlined above still holds (zero `use cache`, thin `src/app/` routes)
- [ ] `pnpm typecheck` and `pnpm lint` clean
