---
id: T9
title: "Enforce solo-sandbox member guards and centralize shared advisory-lock helper in warehouses"
layer: "infra"
deps: ["T1"]
blocks: ["T11", "T17"]
acs: ["AC-05", "AC-06", "AC-07"]
files_hint: ["src/modules/warehouses/application/invitations.ts", "src/modules/warehouses/application/staff-management.ts", "src/modules/warehouses/application/warehouse-lifecycle.ts", "src/modules/warehouses/infrastructure/sandbox-lock.ts", "src/modules/warehouses/presentation/error-mapping.ts", "src/modules/warehouses/index.ts"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Enforce solo-sandbox member guards and centralize shared advisory-lock helper in `warehouses`

## Place in the sequence

- **Blocked by:** T1 — Promote migration 01 · **Blocks:** T11 — Implement sandbox use-cases, T17 — Build `SCR-05` solo Settings/Staff and `SCR-06` Danger Zone UI · **Wave:** 2 (runs in parallel with T2, T10 prep).
- **Lane:** Own lane (`src/modules/warehouses` backend files; zero overlap with `T16`/`T17` UI client files).

## Why (user story)

> **As a** Warehouse Owner
> **I want** to trigger a 1-click `Sandbox Reset` with a simple confirmation (without typing the warehouse name, while warning if active floor work or cart stock exists), keep my `Sandbox Warehouse` strictly solo (no additional members or `Pending Invitations`), and still be able to delete it permanently through `Danger Zone` if desired
> **So that** I can repeat the demonstration cleanly from a valid workspace address without risking data loss on any `Custom Warehouse` or interrupting another person's shift.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task blocks new invitations and direct member additions on `Sandbox Warehouse` (without silently evicting legacy extra members), protects `Danger Zone` deletion from racing an active `Sandbox Reset`, and exports the centralized `acquireSandboxMutationSharedLockInTx` helper for Sandbox floor mutations.

## Inlined context

> Wrap `Sandbox Reset` in a single `withResultTransaction` acquiring non-blocking `pg_try_advisory_xact_lock(key)` (exclusive), while Sandbox floor mutations acquire `pg_try_advisory_xact_lock_shared(key)` (shared — concurrent floor mutations never block each other, `Custom Warehouse` is a zero-cost no-op, and any collision during Reset returns immediate `CONFLICT`; locks auto-release on commit/rollback/crash).
>
> — `adr/0003-use-xact-advisory-locks-and-additive-migrations-for-sandbox-reset.md §Considered options, option 1, abridged` · full text: [ADR-0003](../adr/0003-use-xact-advisory-locks-and-additive-migrations-for-sandbox-reset.md)

> **Hard rule:** Centralize `acquireSandboxMutationSharedLockInTx` inside the shared warehouse transaction/context guard so individual floor endpoints cannot bypass it (`sad.md` §11). Never silently evict pre-Step-9 extra Sandbox members (`AC-06`).
>
> — `sad.md §11, RISK-02 & spec.md §5 AC-06, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml) · [ADR-0003](../adr/0003-use-xact-advisory-locks-and-additive-migrations-for-sandbox-reset.md)) and follow it. Do not guess.

## Data delta

Reads `warehouses.is_sandbox` and `warehouses.sandbox_seeded_at` (from `T1`). Zero new columns in this task.

— `data-model.md §Entities, table warehouses, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST /api/w/{warehouseId}/invitations` (`createPendingInvitationAction`) → adds `403 FORBIDDEN` (`details.reason: "sandbox.invite_blocked"`) when `is_sandbox = true`.
- `POST /api/w/{warehouseId}/members/direct-add` (`directAddWarehouseMemberAction`) → adds `403 FORBIDDEN` (`details.reason: "sandbox.invite_blocked"`) when `is_sandbox = true`.
- `DELETE /api/w/{warehouseId}` (`deleteWarehouseInDangerZoneAction`) → preserves `400 warehouses.danger_zone_name_mismatch`, `403 warehouses.owner_required`, `404` non-member, adds `409 CONFLICT` (`details.reason: "sandbox.reset_in_progress"`) if exclusive advisory lock is held; cooldown-exempt.

— `contracts/openapi.yaml, operationIds createSandboxBlockedInvitationDelta, directAddSandboxBlockedMemberDelta, deleteWarehouseInDangerZoneDelta, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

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

- [ ] Create `src/modules/warehouses/infrastructure/sandbox-lock.ts` deriving deterministic 2-int PostgreSQL advisory lock key from `warehouseId` and exporting `tryAcquireSandboxResetExclusiveLockInTx` + `acquireSandboxMutationSharedLockInTx` (no-op when `isSandbox === false`; immediate `CONFLICT` with `reason: "sandbox.reset_in_progress"` on contention).
- [ ] Reject `is_sandbox = true` in `createPendingInvitation` (`invitations.ts`) and `directAddWarehouseMember` (`staff-management.ts`) with `FORBIDDEN` + `details.reason: "sandbox.invite_blocked"`.
- [ ] Acquire shared lock in `deleteWarehouseInDangerZone` (`warehouse-lifecycle.ts`) when `is_sandbox = true` without touching `auth_rate_limits`.
- [ ] Map `sandbox.invite_blocked`, `sandbox.reset_in_progress`, `sandbox.owner_required`, `sandbox.not_sandbox_warehouse`, `sandbox.reset_cooldown_active` in `src/modules/warehouses/presentation/error-mapping.ts`.
- [ ] Export lock helpers from `src/modules/warehouses/index.ts`, expose `isSandbox` and `sandboxSeededAt` on `WarehouseShellContext` / accessible warehouse options, and add unit/integration tests.

## Edge cases

| Case | Behaviour |
|---|---|
| `Custom Warehouse` mutation calls `acquireSandboxMutationSharedLockInTx` | Zero advisory-lock SQL call executed (no overhead). |
| Pre-Step-9 `Sandbox Warehouse` holds 2 members | Reading staff/settings leaves both intact; attempting to invite a 3rd returns `403 sandbox.invite_blocked`. |
| `Danger Zone` delete runs while `Sandbox Reset` holds exclusive lock | Returns `409 sandbox.reset_in_progress` immediately; zero rows deleted. |

## Definition of Done

- [ ] `createPendingInvitation` and `directAddWarehouseMember` unconditionally reject `Sandbox Warehouse` targets with `sandbox.invite_blocked`.
- [ ] `acquireSandboxMutationSharedLockInTx` and `tryAcquireSandboxResetExclusiveLockInTx` tested against real concurrent transactions (shared+shared allowed; exclusive+shared returns immediate `CONFLICT`).
- [ ] `deleteWarehouseInDangerZone` returns `409 sandbox.reset_in_progress` on lock contention and leaves reset cooldown untouched.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
