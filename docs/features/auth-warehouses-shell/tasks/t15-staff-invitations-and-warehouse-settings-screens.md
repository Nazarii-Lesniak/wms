---
id: T15
title: "Build SCR-07 (Staff & Invitations Management) and SCR-08 (Warehouse Settings, Danger Zone, Leave)"
layer: "ui"
deps: ["T9", "T10", "T11", "T14"]
blocks: ["T16"]
acs: ["AC-07", "AC-08", "AC-09", "AC-13", "AC-14"]
files_hint:
  - "src/modules/warehouses/presentation/staff-actions.ts"
  - "src/modules/warehouses/presentation/staff-management-client.tsx"
  - "src/modules/warehouses/presentation/warehouse-settings-client.tsx"
  - "src/app/[locale]/w/[warehouseId]/staff/"
  - "src/app/[locale]/w/[warehouseId]/settings/"
owner: "Nazarii Lesniak"
estimate: "L"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T15 — Build SCR-07 (Staff & Invitations Management) and SCR-08 (Warehouse Settings, Danger Zone, Leave)

## Place in the sequence

- **Blocked by:** T9 — Warehouse lifecycle use cases, T10 — Staff & invitations use cases, T11 — Build 13 shared UI primitives, T14 — `SCR-05` Workspace Shell layout · **Blocks:** T16 — Concurrency/security integration tests and Playwright E2E suite · **Wave:** 5.
- **Lane:** own lane.

## Why (user story)

> **As a** System Administrator
> **I want** to invite staff via single-use expiring `Pending Invitation` links, directly add existing `Account Holder`s by email or username, revoke pending invitations, and assign or revoke any of the 9 fixed operational roles within the 5-`Seat` Free quota
> **So that** my warehouse team operates under strict least-privilege boundaries.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task implements the Server Actions and responsive desktop/mobile UI for `SCR-07` (Staff & Invitations Management: `N/5 Seats` badge, Create 7-day Invite Link with copyable box, Direct-Add, Members & Invitations `DataTable` collapsing to mobile cards, Role Edit dialog, Revoke/Remove confirmation) and `SCR-08` (Warehouse Settings: `System Administrator` metadata edit, Owner-only verbatim `Danger Zone` deletion, and non-owner `Leave Warehouse`).

## Inlined context

> **Screens & states implemented (from `screens.md`):**
> - `SCR-07` (`/[locale]/w/[warehouseId]/staff`): `default` (`N/5 Seats` `tabular-nums`, Members `DataTable` with Owner protected badge, Edit Roles & Remove; Invitations `DataTable` showing `Pending`/`Expired`/`Revoked`/`Redeemed` + Revoke; Create Invite Link & Direct-Add forms), `loading` (`PageSkeleton`), `empty (invitations)` (`EmptyState`), `validation` (`0` roles or empty identifier), `error (non-admin)` (`403` `ErrorAlert` + Back to Overview), `error (5-Seat quota full)` (`409 QUOTA_EXCEEDED` disabling create/direct-add), `error (direct-add duplicate / uniform / rate-limit)` (`409` / `404 warehouses.direct_add_unavailable` / `429`), `error (Owner / last admin protected)` (`403` / `409`), `success` (copyable link box + `Toast` + refreshed table). Reuses `WorkspaceShell`, `StatusBadge`, `DataTable`, `RoleCheckboxGroup`, `TextField`, `Button`, `ConfirmDialog`, `ErrorAlert`, `EmptyState`, `PageSkeleton`, `Toast`.
> - `SCR-08` (`/[locale]/w/[warehouseId]/settings`): `default (Warehouse Owner)` (editable metadata + owner-cannot-leave info + `Danger Zone` with case-sensitive verbatim `ConfirmDialog`), `default (Invited System Administrator)` (editable metadata + `Leave Warehouse`; `Danger Zone` hidden), `default (Invited non-admin)` (read-only metadata + `Leave Warehouse`; `Danger Zone` hidden), `loading`, `validation` (`400` name 2–80 or `warehouses.confirmation_name_mismatch`), `error (forbidden / not found)`, `success` (`Toast` on save; redirect to next warehouse or `SCR-04` on delete/leave). Reuses `WorkspaceShell`, `TextField`, `Button`, `ErrorAlert`, `ConfirmDialog`, `PageSkeleton`, `Toast`.
>
> — `screens.md §Screens, SCR-07 & SCR-08, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `Danger Zone` Delete button stays disabled until typed text matches current warehouse name case-sensitively verbatim AND server re-verifies; `DataTable` collapses to stacked cards `< 768px` with zero hover-only actions and `0 px` horizontal overflow at `360 px`.
>
> — `spec.md §5 AC-13 & docs/design-system.md §Interaction & writing conventions, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml) · [screens.md](../screens.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Server Actions & RSC loaders backing:
- `listWarehouseMembers`, `directAddWarehouseMember`, `updateMemberRoles`, `removeWarehouseMember`
- `listWarehouseInvitations`, `createPendingInvitation`, `revokePendingInvitation`
- `updateWarehouseMetadata`, `deleteWarehouseInDangerZone`, `leaveWarehouse`.

— `contracts/openapi.yaml, staff, invitation & warehouse settings operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-07 — happy path

> **Given** an active `System Administrator` in a `Custom Warehouse` with fewer than 5 occupied `Seat`s
> **When** the `System Administrator` creates an open bearer `Pending Invitation` with at least 1 selected operational role, directly adds an existing `Account Holder` by email or username with at least 1 selected role, removes an invited member explicitly, or revokes an unexpired `Pending Invitation`
> **Then** creating a `Pending Invitation` produces a single-use expiring copyable link (not bound to a pre-entered email) and immediately reserves 1 `Seat`; direct-add grants the selected roles, immediately occupies 1 `Seat`, and displays the member in the staff list (telling the admin plainly if that person already holds a `Seat` in this warehouse, and returning one uniform non-enumerating error suggesting to check the input or send a `Pending Invitation` link for any missing, ineligible, or self identifier); explicitly removing an invited member immediately revokes their access and frees 1 `Seat`; and revoking a `Pending Invitation` invalidates the link and releases its reserved `Seat`.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — authorization

> **Given** an authenticated member in a `Custom Warehouse`
> **When** a non-admin member attempts to manage staff, or another `System Administrator` attempts to edit the role grants of or remove the `Warehouse Owner`, or attempts to save zero operational roles on any active member, or attempts to revoke the last remaining `System Administrator`, or revokes an invited member's currently active role while leaving at least 1 other role
> **Then** the system denies non-admin staff management, blocks editing or removing the `Warehouse Owner`, blocks leaving an active member with zero roles (directing the admin to use explicit member removal to free the `Seat`), blocks removing the last `System Administrator`, and immediately enforces active-role revocation on the affected member's next action by clamping them to their highest-priority remaining granted role with a clear localized notice.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — authorization

> **Given** an authenticated member viewing warehouse settings for a `Custom Warehouse`
> **When** an active `System Administrator` updates warehouse metadata (name of 2 to 80 trimmed characters, optional address, or timezone), or a non-owner (including an invited `System Administrator`) attempts to access `Danger Zone` deletion, or the `Warehouse Owner` submits a confirmation name that does not match the current warehouse name exactly (case-sensitive), or the `Warehouse Owner` reads the irreversibility warning and confirms by typing the exact current warehouse name verbatim
> **Then** the system allows `System Administrator` metadata edits, denies `Danger Zone` deletion to all non-owners, keeps deletion blocked until the typed confirmation matches the current warehouse name case-sensitively verbatim, and upon valid owner confirmation atomically removes the warehouse along with all its memberships and `Pending Invitation`s, immediately releases the owner's Free-tier warehouse quota, routes the owner to their next warehouse or empty onboarding, and cleanly routes displaced members on their next action to their next available warehouse or onboarding with a clear localized notice.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement staff, invitation, metadata, `Danger Zone`, and `Leave Warehouse` Server Actions in `src/modules/warehouses/presentation/staff-actions.ts`
- [ ] Build `SCR-07` (`src/modules/warehouses/presentation/staff-management-client.tsx` + `src/app/[locale]/w/[warehouseId]/staff/page.tsx` & `loading.tsx`)
- [ ] Build `SCR-08` (`src/modules/warehouses/presentation/warehouse-settings-client.tsx` + `src/app/[locale]/w/[warehouseId]/settings/page.tsx` & `loading.tsx`)
- [ ] Add unit tests for staff/settings Server Actions and error-to-UI mapping

## Edge cases

| Case | Behaviour |
|---|---|
| Non-admin member navigates directly to `/[locale]/w/[warehouseId]/staff` | Renders `SCR-07 error (non-admin)` `403` `ErrorAlert` with Back to Overview CTA |
| Invited `System Administrator` views `/[locale]/w/[warehouseId]/settings` | Sees editable metadata + `Leave Warehouse`; `Danger Zone` is completely hidden and server-blocked |
| Admin unchecks all roles on an active member in Edit Roles dialog | Inline validation blocks save and directs admin to use explicit `Remove` button |

## Definition of Done

- [ ] `SCR-07` and `SCR-08` implement all states declared in `screens.md` across desktop and mobile (`360 px`) with `loading.tsx` skeletons
- [ ] Unit tests for staff and warehouse-settings Server Actions pass via `pnpm test:unit`
- [ ] Every Hard Rule inlined above still holds (verbatim case-sensitive `Danger Zone`, 100% mobile card parity)
- [ ] `pnpm typecheck` and `pnpm lint` clean
