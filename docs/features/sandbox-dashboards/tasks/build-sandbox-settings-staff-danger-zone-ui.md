---
id: T17
title: "Build SCR-05 solo Settings/Staff and SCR-06 Danger Zone conflict UI"
layer: "ui"
deps: ["T9", "T14", "T16"]
blocks: ["T20"]
acs: ["AC-04", "AC-05", "AC-06", "AC-07"]
files_hint: ["src/modules/warehouses/presentation/warehouse-settings-client.tsx", "src/modules/warehouses/presentation/staff-management-client.tsx", "src/app/[locale]/w/[warehouseId]/settings/page.tsx", "src/app/[locale]/w/[warehouseId]/staff/page.tsx"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T17 — Build `SCR-05` solo Settings/Staff and `SCR-06` Danger Zone conflict UI

## Place in the sequence

- **Blocked by:** T9 — Enforce solo-sandbox member guards and shared lock, T14 — Wire hooks, lifted provider, nav access, and i18n, T16 — Build `SCR-01`/`SCR-02`/`SCR-03` UI (exports `SandboxResetDialog`) · **Blocks:** T20 — Verify integration, benchmark, and E2E · **Wave:** 8.
- **Lane:** Own lane (`settings` and `staff` files — zero overlap with `T18`/`T19`).

## Why (user story)

> **As a** Warehouse Owner
> **I want** to trigger a 1-click `Sandbox Reset` with a simple confirmation (without typing the warehouse name, while warning if active floor work or cart stock exists), keep my `Sandbox Warehouse` strictly solo (no additional members or `Pending Invitations`), and still be able to delete it permanently through `Danger Zone` if desired
> **So that** I can repeat the demonstration cleanly from a valid workspace address without risking data loss on any `Custom Warehouse` or interrupting another person's shift.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task updates `SCR-05` (`settings` and `staff`) to display the solo sandbox indicator, legacy member preservation notice, blocked invite/direct-add controls, and owner-only `Sandbox Reset` section, and updates `SCR-06` (`Danger Zone`) to surface `409 sandbox.reset_in_progress` cleanly.

## Inlined context

> `SCR-05` spans both existing `/[locale]/w/[warehouseId]/settings` (`WarehouseSettingsClient`) and `/[locale]/w/[warehouseId]/staff` (`StaffManagementClient`): states `default` (solo `StatusBadge` replacing `seatsUsed / seatsLimit`, blocked invite/direct-add, owner `Sandbox Reset` trigger → `SCR-03`, `Danger Zone` → `SCR-06`), `default-legacy-members` (pre-Step-9 extras listed with zero silent eviction), `default-non-owner` (`Reset` hidden/disabled, `Danger Zone` hidden, `Leave Warehouse` on Custom only), `loading`, `empty`, `validation`, `error`, `success`.
> `SCR-06` — Danger Zone Deletion Dialog (`ConfirmDialog` with `requiredText={warehouse.name}` case-sensitive verbatim, cooldown-exempt): handles `400 warehouses.danger_zone_name_mismatch`, `403 warehouses.owner_required`, `404`, `409 sandbox.reset_in_progress`.
>
> — `screens.md §SCR-05 & §SCR-06, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Reuse existing `ConfirmDialog`, `StatusBadge`, `ErrorAlert`, `DataTable`, `EmptyState`, `Button`, `TextField`, `Toast`. Never silently evict pre-Step-9 legacy extra members.
>
> — `screens.md §SCR-05 & spec.md §5 AC-06, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes existing SSR loaders + Server Actions (`updateWarehouseMetadataAction`, `createPendingInvitationAction`, `directAddWarehouseMemberAction`, `deleteWarehouseInDangerZoneAction`, `leaveWarehouseAction`) with updated `403 sandbox.invite_blocked` and `409 sandbox.reset_in_progress` error keys.

— `contracts/openapi.yaml, tags [Solo Sandbox Guards], abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-04 — happy path

> **Given** a `Warehouse Owner` is inside their `Sandbox Warehouse` after modifying stock, documents, or floor tasks
> **When** the `Warehouse Owner` confirms `Sandbox Reset` through the simple confirmation dialog (which warns only when the `Warehouse Owner` holds an active in-progress task or non-empty virtual cart and does not require typing the warehouse name)
> **Then** the system atomically wipes all operational records belonging exclusively to that `Sandbox Warehouse` while preserving the warehouse identity, name, configured time zone, owner membership, and prior non-redacted balance-view logs (so blind-count prior-view safeguards remain intact), re-seeds the fresh relative-dated ~95-day baseline (consuming zero external image-storage quota), redirects to the warehouse home screen under the `Warehouse Manager / Supervisor` active role, clears any stale active work banner, and confirms that the reset succeeded.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — authorization

> **Given** an actor is either not the `Warehouse Owner` of the target `Sandbox Warehouse` (including another `Account Holder` or a non-owner `System Administrator`) or targets any `Custom Warehouse`
> **When** the actor attempts to trigger `Sandbox Reset`
> **Then** the system blocks the action (hiding existence from non-members and denying non-owners) and explains that `Sandbox Reset` is strictly restricted to the `Warehouse Owner` of a `Sandbox Warehouse` and can never run on a `Custom Warehouse`.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-06 — domain invariant

> **Given** a `Sandbox Warehouse` is open in the workspace
> **When** the `Warehouse Owner` views membership settings or attempts to create a `Pending Invitation` or directly add another `Account Holder`
> **Then** the system displays a solo sandbox indicator instead of the shared `Seat` quota counter and blocks creating any new invitations or direct additions because a `Sandbox Warehouse` accepts no additional members (if a pre-existing `Sandbox Warehouse` created before this feature already holds extra members, no silent eviction happens until resolved per open questions, while `Sandbox Reset` remains strictly limited to the `Warehouse Owner`), and the `Warehouse Owner` may still permanently delete the `Sandbox Warehouse` via verbatim `Danger Zone` confirmation.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — error

> **Given** a `Sandbox Reset` is already in progress for that `Sandbox Warehouse` or the owner triggered a reset within the cooldown window (initial `Sandbox Warehouse` creation and `Danger Zone` deletion do not consume the reset cooldown budget)
> **When** the `Warehouse Owner` triggers `Sandbox Reset` again (or another tab submits a concurrent mutation during an active reset)
> **Then** the system immediately rejects the duplicate reset with a wait message until the active reset or cooldown finishes, and immediately rejects any concurrent floor mutation on the resetting warehouse with a conflict notice rather than queuing it onto newly re-seeded records, leaving zero partial or inconsistent data.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Update `src/app/[locale]/w/[warehouseId]/settings/page.tsx` and `warehouse-settings-client.tsx` to pass `isSandbox` and `ageDays`, render the owner-only `Sandbox Reset` section triggering `SandboxResetDialog` (`SCR-03`), hide `Leave Warehouse` on Sandbox, and display `409 sandbox.reset_in_progress` inside `SCR-06`.
- [ ] Update `src/app/[locale]/w/[warehouseId]/staff/page.tsx` and `staff-management-client.tsx` to render solo `StatusBadge` instead of `seatsUsed / seatsLimit`, disable invite/direct-add controls with explanatory `ErrorAlert`, and show legacy extra members intact when `members.length > 1`.
- [ ] Update `src/modules/warehouses/presentation/staff-and-settings.test.ts` covering solo indicator, legacy member preservation, owner-only Reset trigger, and `Danger Zone` conflict notice.

## Edge cases

| Case | Behaviour |
|---|---|
| Pre-Step-9 `Sandbox Warehouse` has extra members | Listed normally with info notice; invite/direct-add disabled; Reset restricted strictly to `Warehouse Owner`. |
| Non-owner `system_administrator` opens `settings` on a Sandbox | `Sandbox Reset` and `Danger Zone` are hidden. |
| `Danger Zone` delete fails with `409 sandbox.reset_in_progress` | Dialog surfaces conflict notice cleanly; zero data deleted. |

## Definition of Done

- [ ] `SCR-05` and `SCR-06` match all states in `screens.md` with zero new UI primitives.
- [ ] `staff-and-settings.test.ts` passes covering solo Sandbox and legacy-member states.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
