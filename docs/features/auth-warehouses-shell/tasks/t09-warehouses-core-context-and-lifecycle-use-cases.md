---
id: T9
title: "Implement warehouse lifecycle, shell context, and active-role switch use cases"
layer: "app"
deps: ["T7", "T8"]
blocks: ["T13", "T14", "T15"]
acs: ["AC-05", "AC-06", "AC-10", "AC-11", "AC-13", "AC-14"]
files_hint:
  - "src/modules/warehouses/application/warehouse-lifecycle.ts"
  - "src/modules/warehouses/application/shell-context.ts"
  - "src/modules/warehouses/index.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Implement warehouse lifecycle, shell context, and active-role switch use cases

## Place in the sequence

- **Blocked by:** T7 — Implement auth use cases and public auth facade, T8 — Implement Drizzle repositories for warehouses, memberships, and invitations with `SELECT FOR UPDATE` · **Blocks:** T13 — `SCR-03`/`SCR-04`/`SCR-10`, T14 — `SCR-05`/`SCR-06`, T15 — `SCR-07`/`SCR-08` · **Wave:** 4.
- **Lane:** shares `src/modules/warehouses/index.ts` with T10 — serialized by `implement`.

## Why (user story)

> **As a** Warehouse Owner
> **I want** to permanently delete my `Custom Warehouse` inside a dedicated `Danger Zone` after reading an irreversibility warning and typing the warehouse name verbatim
> **So that** accidental deletion is prevented while intentional cleanup immediately frees my Free-tier warehouse quota and safely routes displaced members.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task implements the core transactional warehouse lifecycle (`createCustomWarehouse`, `updateWarehouseMetadata`, `deleteWarehouseInDangerZone`, `leaveWarehouse`), deterministic landing/fallback resolution, live `requireWarehouseContext` / `getWarehouseShellContext` (with role clamping + `ActiveWorkProviderPort`), and `switchActiveRole`.

## Inlined context

> **Chosen:** Option 1. Embedding `warehouseId` in the App Router path segment (`/[locale]/w/[warehouseId]/...`) and persisting `active_role` on the membership row `(user_id, warehouse_id)` completely isolates different warehouses across tabs, guarantees same-warehouse tabs and sessions stay synchronized via live DB reads, and enforces tenant authorization on every server render and Server Action without trusting client state.
>
> — `adr/0003-scope-tenant-context-by-warehouse-url-path-and-db-active-role.md §Decision outcome, ADR-0003, abridged` · full text: [ADR-0003](../adr/0003-scope-tenant-context-by-warehouse-url-path-and-db-active-role.md)

> **Flows 2, 4, 6 & 7 runtime rules:**
> - `createCustomWarehouse`: lock `users` row `FOR UPDATE`, count `owner_id = userId AND is_sandbox = FALSE`, reject `QUOTA_EXCEEDED` (`warehouses.owned_warehouse_quota_reached`) if `>= 1`, else insert warehouse + owner membership (`is_owner: true`, `granted_roles: ["system_administrator"]`, `active_role: "system_administrator"`).
> - `getWarehouseShellContext` / `switchActiveRole`: load live `(warehouseId, userId)` membership; if missing → `NOT_FOUND`; if `activeRole` not in `grantedRoles` (and `!isOwner`) → clamp to highest-priority granted role, persist, return `role_clamped: true`; query `ActiveWorkProviderPort` and attach `active_work_banner` iff `owningRole !== activeRole`.
> - `deleteWarehouseInDangerZone`: require `isOwner === true` (`403 warehouses.owner_required`), require case-sensitive verbatim match (`400 warehouses.confirmation_name_mismatch`), lock warehouse row, cascade delete, resolve next warehouse or `/${locale}/onboarding`.
> - `leaveWarehouse`: reject `isOwner === true` (`403 warehouses.owner_cannot_leave`), lock warehouse row, delete caller membership, resolve next warehouse or `/${locale}/onboarding`.
>
> — `sad.md §6, Flows 2, 4, 6 & 7, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Never attach `use cache` to any `warehouseId`-scoped query or helper; `warehouses` imports from `@/modules/auth` public facade only.
>
> — `sad.md §8, Authorization & tenant isolation, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes (uses T8 repositories inside `withTransaction()`).

## API contract

Use cases implementing:
- `listAccessibleWarehouses` (`200` `WarehousePage`)
- `createCustomWarehouse` (`201` / `400` / `409 QUOTA_EXCEEDED warehouses.owned_warehouse_quota_reached`)
- `updateWarehouseMetadata` (`200` / `400` / `403` / `404`)
- `deleteWarehouseInDangerZone` (`200 NextWarehouseResponse` / `400 warehouses.confirmation_name_mismatch` / `403 warehouses.owner_required` / `404`)
- `leaveWarehouse` (`200 NextWarehouseResponse` / `403 warehouses.owner_cannot_leave` / `404`)
- `getWarehouseShellContext` (`200 WarehouseShellContextResponse` / `404`)
- `switchActiveRole` (`200 WarehouseShellContextResponse` / `400` / `403` / `404`)
- Public facade exports in `src/modules/warehouses/index.ts`: `requireWarehouseContext()`, `assertRole()`, `resolvePostLoginLanding()`, `setActiveWorkProvider()`.

— `contracts/openapi.yaml, warehouse lifecycle & shell context operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-05 — happy path

> **Given** an authenticated `Account Holder` who currently owns zero `Custom Warehouse`s
> **When** the `Account Holder` submits a valid warehouse name (2 to 80 characters after trimming leading and trailing whitespace, plus optional address or timezone) on the onboarding screen or from the shell warehouse switcher
> **Then** the system creates the isolated `Custom Warehouse`, assigns the `Account Holder` as its `Warehouse Owner` with `System Administrator` access, and opens the workspace shell for that warehouse.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — authorization

> **Given** an authenticated member viewing warehouse settings for a `Custom Warehouse`
> **When** an active `System Administrator` updates warehouse metadata (name of 2 to 80 trimmed characters, optional address, or timezone), or a non-owner (including an invited `System Administrator`) attempts to access `Danger Zone` deletion, or the `Warehouse Owner` submits a confirmation name that does not match the current warehouse name exactly (case-sensitive), or the `Warehouse Owner` reads the irreversibility warning and confirms by typing the exact current warehouse name verbatim
> **Then** the system allows `System Administrator` metadata edits, denies `Danger Zone` deletion to all non-owners, keeps deletion blocked until the typed confirmation matches the current warehouse name case-sensitively verbatim, and upon valid owner confirmation atomically removes the warehouse along with all its memberships and `Pending Invitation`s, immediately releases the owner's Free-tier warehouse quota, routes the owner to their next warehouse or empty onboarding, and cleanly routes displaced members on their next action to their next available warehouse or onboarding with a clear localized notice.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

### AC-14 — domain invariant

> **Given** an authenticated member in a `Custom Warehouse`
> **When** an invited non-owner chooses to leave the warehouse, or the `Warehouse Owner` attempts to leave a warehouse they own
> **Then** the invited member's `Seat` is immediately released and they are routed to their next available warehouse or empty onboarding, whereas the `Warehouse Owner` is blocked from leaving their own warehouse and informed that only `Danger Zone` deletion can remove it.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `listAccessibleWarehouses`, `createCustomWarehouse`, `updateWarehouseMetadata`, `deleteWarehouseInDangerZone`, `leaveWarehouse`, and `resolvePostLoginLanding` in `src/modules/warehouses/application/warehouse-lifecycle.ts`
- [ ] Implement `getWarehouseShellContext`, `requireWarehouseContext`, `assertRole`, and `switchActiveRole` (with clamping + `ActiveWorkProviderPort`) in `src/modules/warehouses/application/shell-context.ts`
- [ ] Export public facade functions from `src/modules/warehouses/index.ts`
- [ ] Add unit tests covering all use cases, clamping, banner resolution, owner-only delete, and leave-warehouse guards

## Edge cases

| Case | Behaviour |
|---|---|
| Invited `System Administrator` attempts `deleteWarehouseInDangerZone` | Returns `FORBIDDEN` (`warehouses.owner_required`) |
| `Account Holder` holds invited `Seat`s in 2 warehouses and owns 0 | `createCustomWarehouse` succeeds (`owned = 0 < 1`) |
| Displaced member loads deleted warehouse context | `getWarehouseShellContext` returns `NOT_FOUND` so route redirects to `resolvePostLoginLanding()` with localized notice |

## Definition of Done

- [ ] Unit tests in `src/modules/warehouses/application/*.test.ts` pass via `pnpm test:unit` covering lifecycle, clamping, banner, and landing order
- [ ] `src/modules/warehouses/index.ts` exports the public facade with zero internal leaks
- [ ] Every Hard Rule inlined above still holds
- [ ] `pnpm typecheck` and `pnpm lint` clean
