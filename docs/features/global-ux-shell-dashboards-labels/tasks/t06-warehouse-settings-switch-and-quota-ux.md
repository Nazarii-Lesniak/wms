---
id: T6
title: "Preserve /settings on warehouse switch and enforce Settings metadata/quota UX"
layer: "ui"
deps: []
blocks: ["T9"]
acs: ["AC-06"]
files_hint: ["src/modules/warehouses/presentation/warehouse-settings-client.tsx", "src/modules/warehouses/presentation/settings-posture.ts", "src/modules/warehouses/presentation/staff-and-settings.test.tsx", "messages/uk/warehouses.json", "messages/en/warehouses.json"]
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "S"
status: "done"
step: "COMMIT"
---

# T6 — Preserve /settings on warehouse switch and enforce Settings metadata/quota UX

## Place in the sequence

- **Blocked by:** None · **Blocks:** T9 · **Wave:** 1 (isolated Warehouse Settings client & tests).
- **Lane:** Own lane (`warehouse-settings-client.tsx`, `settings-posture.ts`, `messages/{uk,en}/warehouses.json`).

## Why (user story)

> **As an** Account Holder or System Administrator in Warehouse Settings
> **I want** switching warehouses from Warehouse Settings to keep me on the selected warehouse's Settings screen, warehouse name/address editing restricted to System Administrator, and creating a new Custom Warehouse available within my account quota
> **So that** multi-warehouse management stays seamless while invited non-administrators and Demo Warehouse evaluators are never locked out of creating their own Free-tier warehouse.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task ensures Warehouse Switcher links inside Settings stay on `/w/[newWarehouseId]/settings`, keeps metadata editing `System Administrator`-only, and preserves account-quota `+ Create warehouse` availability.

## Inlined context

> **Screen (`SCR-05`):** States `default (admin)`, `read-only (non-admin)` (metadata read-only, Warehouse Switcher & account-quota `+ Create warehouse` remain available), `quota-reached` (`ownedCustomWarehouseCount >= 1`), `danger-zone` (preserves Step 13 compact `hideCancel`), `loading`, `error`.
>
> — `screens.md §SCR-05, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Never restrict account-level `+ Create warehouse` inside Warehouse Settings to `system_administrator` (invited non-admin users and Demo Warehouse evaluators in `warehouse_manager` must still be able to create their 1 Free-tier Custom Warehouse).
>
> — `spec.md §5 AC-06 & idea-brief.md §5, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md), [screens.md](../screens.md), and [openapi.yaml](../contracts/openapi.yaml).

## Data delta

No DB changes.

## API contract

- `PATCH /api/w/{warehouseId}/settings` (`updateWarehouseMetadataAction`): `200` `WarehouseSummary`, `400`, `403` (non-admin).
- `POST /api/warehouses` (`createCustomWarehouseAction`): `201` `WarehouseSummary`, `400`, `403 QUOTA_EXCEEDED`.

— `contracts/openapi.yaml, operationIds updateWarehouseMetadata & createCustomWarehouse, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-06 — authorization

> **Given** an Account Holder opens Warehouse Settings in a warehouse they can access
> **When** the Account Holder switches to another accessible warehouse, attempts to edit warehouse metadata, or attempts to create a new Custom Warehouse
> **Then** switching warehouses keeps the Account Holder on Warehouse Settings for the newly selected warehouse, editing warehouse name and address is permitted only while the active role is System Administrator (blocked for all other roles), and creating a new Custom Warehouse remains available to any Account Holder whose owned Custom Warehouse count is below their plan quota while blocking creation with a plain-language quota message once the quota is reached.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Update Warehouse Switcher links inside `src/modules/warehouses/presentation/warehouse-settings-client.tsx` to navigate to `/${locale}/w/${item.id}/settings` instead of Overview.
- [ ] Verify `settings-posture.ts` and `warehouse-settings-client.tsx` keep metadata editing strictly `system_administrator`-only while rendering `+ Create warehouse` for any `Account Holder` based on `ownedCustomWarehouseCount < FREE_TIER_QUOTAS.maxOwnedCustomWarehouses`.
- [ ] Update `src/modules/warehouses/presentation/staff-and-settings.test.tsx` to assert `/settings` route retention on switch, non-admin read-only metadata, and non-admin `+ Create warehouse` quota gating.

## Edge cases

| Case | Behaviour |
|---|---|
| Demo Warehouse evaluator in default `warehouse_manager` role opens Settings | Metadata fields are read-only, while `+ Create warehouse` is enabled if they own 0 Custom Warehouses |
| Account Holder already owns 1 Custom Warehouse | `+ Create warehouse` shows localized quota-reached notice and blocks creation |

## Definition of Done

- [ ] `staff-and-settings.test.tsx` passes covering `/settings` retention, admin-only metadata edit, and account-quota creation
- [ ] `pnpm typecheck` and `pnpm lint` clean
