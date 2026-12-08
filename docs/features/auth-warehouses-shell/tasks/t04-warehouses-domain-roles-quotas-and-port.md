---
id: T4
title: "Implement 9-role hierarchy, quota/owner/last-admin invariants, and ActiveWorkProviderPort"
layer: "domain"
deps: []
blocks: ["T8"]
acs: ["AC-05", "AC-06", "AC-08", "AC-09", "AC-10", "AC-11", "AC-13", "AC-14"]
files_hint:
  - "src/modules/warehouses/domain/"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Implement 9-role hierarchy, quota/owner/last-admin invariants, and ActiveWorkProviderPort

## Place in the sequence

- **Blocked by:** none · **Blocks:** T8 — Implement Drizzle repositories for warehouses, memberships, and invitations with `SELECT FOR UPDATE` · **Wave:** 1 (pure domain logic; runs in parallel with T1, T3, T5).
- **Lane:** own lane.

## Why (user story)

> **As a** Warehouse Owner (or an invited member holding any of `Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor`)
> **I want** to switch my active operational role via the per-warehouse `Role Switcher` and see a persistent `Active Task/Cart Banner` if I switch away from an in-progress task or non-empty virtual cart
> **So that** I can perform or evaluate multiple operational duties safely without losing track of active floor work.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task implements the pure `warehouses` domain kernel: canonical 9-role priority ordering, deterministic role clamping, Free-tier quota limits, owner/last-admin guards, verbatim `Danger Zone` confirmation, and the IoC `ActiveWorkProviderPort`.

## Inlined context

> **Chosen:** Option 1. Keeping `auth` and `warehouses` strictly separated with a one-way `warehouses → auth` dependency preserves the repository's 11-module architecture, and inverting the `Active Task/Cart Banner` dependency via `ActiveWorkProviderPort` (`getActiveWorkForMember(userId, warehouseId)`) keeps role-mismatch logic inside `warehouses` rather than leaking it into thin `src/app/` layouts, defaulting to an empty no-op provider in Step 2.
>
> — `adr/0006-isolate-auth-and-warehouses-with-ioc-active-work-port.md §Decision outcome, ADR-0006, abridged` · full text: [ADR-0006](../adr/0006-isolate-auth-and-warehouses-with-ioc-active-work-port.md)

> **Hard rule:** Canonical 9-role priority order: `system_administrator`, `warehouse_manager`, `wms_operator`, `receiver`, `picker`, `checker`, `packer`, `loader`, `inventory_auditor`. Free-tier quotas: `MAX_OWNED_CUSTOM_WAREHOUSES = 1`, `MAX_WAREHOUSE_SEATS = 5`, `INVITATION_TTL_HOURS = 168` (7 days).
>
> — `spec.md §5 AC-06/AC-08/AC-10 & data-model.md §Entities, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Domain types matching OpenAPI schemas: `OperationalRole` (9 canonical codes), `ActiveWorkBannerPayload` (`kind: "task" | "cart"`, `owningRole`, `summary`, `resumePath`), `FREE_TIER_QUOTAS`, and Zod schemas for warehouse create/update (trimmed name 2–80 chars, address `<= 255`, IANA timezone), role grant array (`min(1)`), and verbatim `confirmationName`.

— `contracts/openapi.yaml §components/schemas, OperationalRole & ActiveWorkBannerPayload, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-09 — authorization

> **Given** an authenticated member in a `Custom Warehouse`
> **When** a non-admin member attempts to manage staff, or another `System Administrator` attempts to edit the role grants of or remove the `Warehouse Owner`, or attempts to save zero operational roles on any active member, or attempts to revoke the last remaining `System Administrator`, or revokes an invited member's currently active role while leaving at least 1 other role
> **Then** the system denies non-admin staff management, blocks editing or removing the `Warehouse Owner`, blocks leaving an active member with zero roles (directing the admin to use explicit member removal to free the `Seat`), blocks removing the last `System Administrator`, and immediately enforces active-role revocation on the affected member's next action by clamping them to their highest-priority remaining granted role with a clear localized notice.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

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

## Checklist

- [ ] Define `OPERATIONAL_ROLES`, role priority resolver (`resolveHighestPriorityRole`), role-to-navigation permission matrix, and `clampActiveRole` in `src/modules/warehouses/domain/roles.ts`
- [ ] Define quota checks (`canCreateOwnedWarehouse`, `canReserveSeat`), owner/last-admin guards, verbatim `Danger Zone` matcher (`matchesWarehouseNameVerbatim`), and leave-warehouse guard in `src/modules/warehouses/domain/invariants.ts`
- [ ] Define `ActiveWorkProviderPort`, `noopActiveWorkProvider`, and `resolveActiveWorkBanner(activeRole, activeWork)` in `src/modules/warehouses/domain/active-work-port.ts`
- [ ] Define Zod 4 input validation schemas (warehouse name 2–80 trimmed, timezone, role grants) in `src/modules/warehouses/domain/validation.ts`
- [ ] Write thorough unit tests in `src/modules/warehouses/domain/*.test.ts`

## Edge cases

| Case | Behaviour |
|---|---|
| `Warehouse Owner` switches to `picker` even though `grantedRoles` is `["system_administrator"]` | Allowed (`isOwner === true`); owner can always switch back to `system_administrator` |
| Invited member's `activeRole` is revoked while `["receiver", "packer"]` remain | `clampActiveRole` clamps to `"receiver"` (higher canonical priority) and sets `clamped: true` |
| `Danger Zone` confirmation differs only in case or trailing space (`"kyiv hub"` vs `"Kyiv Hub"`) | `matchesWarehouseNameVerbatim` returns `false` (case-sensitive verbatim match) |
| `activeWork.owningRole === activeRole` or `activeWork === null` | `resolveActiveWorkBanner` returns `null` (banner hidden) |

## Definition of Done

- [ ] Unit tests in `src/modules/warehouses/domain/*.test.ts` pass via `pnpm test:unit` covering all 9 roles, clamping, quotas, owner/last-admin guards, verbatim delete, and `ActiveWorkProviderPort`
- [ ] Every Hard Rule inlined above still holds (zero DB/Next imports in `domain/`)
- [ ] `pnpm typecheck` and `pnpm lint` clean
