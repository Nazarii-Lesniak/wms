---
id: T9
title: "Redesign Warehouse Settings with 9-role Switcher and timezone-free Onboarding"
layer: "ui"
deps: ["T1", "T3", "T4", "T7"]
blocks: ["T12"]
acs: ["AC-07", "AC-09"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/settings/page.tsx"
  - "src/modules/warehouses/presentation/warehouse-settings-client.tsx"
  - "src/modules/warehouses/presentation/settings-posture.ts"
  - "src/modules/warehouses/presentation/onboarding-form.tsx"
  - "src/modules/warehouses/presentation/create-warehouse-dialog.tsx"
  - "src/modules/warehouses/presentation/onboarding-actions.ts"
  - "src/modules/warehouses/presentation/staff-actions.ts"
  - "src/modules/sandbox/presentation/sandbox-reset-dialog.tsx"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Redesign Warehouse Settings with 9-role Switcher and timezone-free Onboarding

## Place in the sequence

- **Blocked by:** T1 (Drop `timezone` migration), T3 (`SettingsSectionCard` & `ConfirmDialog` `hideCancel`), T4 (UTC copy & 6 modules), T7 (`WorkspaceShell` removing sidebar Switcher) · **Blocks:** T12 · **Wave:** 3.
- **Lane:** Own lane (`SCR-06`, `SCR-10` Onboarding & Warehouse Settings).

## Why (user story)

> **As an** Account Holder, Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** Warehouse Settings styled in matching sectioned cards for warehouse name and optional address with per-warehouse timezone removed completely, the relocated Warehouse Switcher card visible unconditionally to all nine roles, and clean Settings and `Danger Zone` confirmation dialogs with vertically centered alert icons and touch-safe close buttons
> **So that** warehouse switching and warehouse administration live in uniform, predictable screens with zero unused timezone configuration.
>
> — `spec.md §4, US-03, abridged` · full text: [spec.md](../spec.md)

This task updates `SCR-06` Onboarding and `SCR-10` Warehouse Settings to remove all `timezone` UI inputs, render Warehouse Name/Address in `SettingsSectionCard`, unconditionally expose Warehouse Switcher to all 9 roles, and wire `ConfirmDialog` (`hideCancel`, `>= 44 px` pending-safe `X`) for `Sandbox Reset` and `Danger Zone`.

## Inlined context

> `SCR-10`: Warehouse Switcher card renders unconditionally for all 9 operational roles (independent of `canEditMetadata`); Name and optional Address use `SettingsSectionCard` (editable strictly by `System Administrator`, read-only for non-admins); `Sandbox Reset` and `Danger Zone` visible/executable strictly by `Warehouse Owner` using `ConfirmDialog` with `hideCancel={true}` and `>= 44 px` pending-disabled `X`; non-owner invited members retain `Leave Warehouse` (`ADR-0006`).
>
> — `screens.md §Screens, SCR-10 & ADR-0006, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Server-side authorization in `staff-actions.ts` / `warehouse-lifecycle.ts` / `sandbox` must still reject non-admin metadata edits and non-owner `Sandbox Reset` / `Danger Zone` deletion (`403 FORBIDDEN`).
>
> — `spec.md §6.1, Abuse case #3, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code -> read [screens.md](../screens.md), [spec.md](../spec.md), [ADR-0006](../adr/0006-extend-shared-ui-primitives-and-decouple-warehouse-switcher-authz.md).

## Data delta

No DB changes (uses `warehouses` without `timezone` from T1).

## API contract

- `GET /api/v1/warehouses/{warehouseId}/settings` -> `WarehouseSettingsView` (`accessible_warehouses` for all 9 roles, `posture`).
- `PATCH /api/v1/warehouses/{warehouseId}/settings` -> `System Administrator` only (`name`, optional `address`).
- `POST .../sandbox/reset` & `DELETE /api/v1/warehouses/{warehouseId}` -> `Warehouse Owner` only.

— `contracts/openapi.yaml, getWarehouseSettings / updateWarehouseSettings / resetSandboxWarehouse / deleteCustomWarehouse, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-09 — authorization

> **Given** an authenticated member works inside a `Sandbox Warehouse` (defaulting to `Warehouse Manager / Supervisor`) or holds any of the nine operational roles inside a `Custom Warehouse`
> **When** the member opens Warehouse Settings and attempts to switch warehouses, edit warehouse name or optional address, trigger `Sandbox Reset`, or permanently delete the warehouse in the `Danger Zone`
> **Then** Warehouse Settings is accessible from workspace navigation for all nine operational roles and the relocated Warehouse Switcher card renders unconditionally and works for all nine operational roles (showing all `Custom Warehouse`s where the actor holds an active `Seat`, plus opening an existing or launching a new solo `Sandbox Warehouse` and eligible `Custom Warehouse` creation), whereas warehouse name and optional address are editable strictly by `System Administrator` (rendered read-only for non-admin roles), `Sandbox Reset` is restricted strictly to and visible only for the `Sandbox Warehouse`'s `Warehouse Owner` (hidden for non-owners), permanent `Danger Zone` deletion is restricted strictly to and visible only for a `Custom Warehouse`'s `Warehouse Owner` (hidden for non-owners), and non-owner invited members retain access to leave a `Custom Warehouse`.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Remove `timezone` inputs and fields from `onboarding-form.tsx`, `create-warehouse-dialog.tsx`, `onboarding-actions.ts`, `staff-actions.ts`, and `messages/{uk,en}/auth.json` (`timezoneLabel`)
- [ ] Pass `accessibleWarehouses` + `hasSandboxWarehouse` from `src/app/[locale]/w/[warehouseId]/settings/page.tsx` to `WarehouseSettingsClient`
- [ ] Refactor `warehouse-settings-client.tsx` & `settings-posture.ts` to render unconditional Warehouse Switcher card for all 9 roles, `SettingsSectionCard` for Name & optional Address (read-only for non-admin), owner-only `Sandbox Reset` / `Danger Zone` with `ConfirmDialog` (`hideCancel={true}`), and non-owner `Leave Warehouse`
- [ ] Pass `hideCancel={true}` on `src/modules/sandbox/presentation/sandbox-reset-dialog.tsx`
- [ ] Update `staff-and-settings.test.tsx` and `sandbox-ui.test.tsx` covering all 9 roles

## Edge cases

| Case | Behaviour |
|---|---|
| `Sandbox Warehouse` opens with default `Warehouse Manager / Supervisor` role | Warehouse Switcher works, Name/Address are read-only, `Sandbox Reset` is visible because actor is `Warehouse Owner` |
| Non-owner `System Administrator` opens `Custom Warehouse` settings | Can edit Name/Address; `Danger Zone` delete is hidden and denied server-side; `Leave Warehouse` remains visible |

## Definition of Done

- [ ] Unit tests in `staff-and-settings.test.tsx` and `sandbox-ui.test.tsx` pass for all 9 roles and owner/non-owner splits
- [ ] Zero `timezone` inputs remain in Onboarding or Warehouse Settings
- [ ] `pnpm typecheck` and `pnpm lint` clean
