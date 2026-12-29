---
id: T1
title: "Promote migration 0054 dropping warehouses.timezone and update warehouses schema and CRUD"
layer: "migration"
deps: []
blocks: ["T4", "T9"]
acs: ["AC-07", "AC-08"]
files_hint:
  - "docs/features/ui-ux-overhaul-and-guide/migrations/01_drop_warehouses_timezone.up.sql"
  - "docs/features/ui-ux-overhaul-and-guide/migrations/01_drop_warehouses_timezone.down.sql"
  - "src/shared/db/schema/warehouses.ts"
  - "src/modules/warehouses/domain/validation.ts"
  - "src/modules/warehouses/application/ports.ts"
  - "src/modules/warehouses/application/warehouse-lifecycle.ts"
  - "src/modules/warehouses/infrastructure/warehouse-repository.ts"
  - "src/modules/warehouses/service.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Promote migration 0054 dropping warehouses.timezone and update warehouses schema and CRUD

## Place in the sequence

- **Blocked by:** none · **Blocks:** T4 (Standardize 6 operational modules to UTC), T9 (Redesign Warehouse Settings & Onboarding) · **Wave:** 1 (root migration track, parallel with T2 and T3).
- **Lane:** Compile-coupled lane with T4 via `src/shared/db/schema/warehouses.ts` — serialized (`implement` may gate/commit T1+T4 together if sibling modules reference `warehouses.timezone` at compile time).

## Why (user story)

> **As an** Account Holder, Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** Warehouse Settings styled in matching sectioned cards for warehouse name and optional address with per-warehouse timezone removed completely (standardizing operational date cutoffs to UTC and cleaning demo-reset copy)
> **So that** personal preferences, warehouse switching, and warehouse administration live in uniform, predictable screens with zero unused timezone configuration.
>
> — `spec.md §4, US-03, abridged` · full text: [spec.md](../spec.md)

This task promotes the paired SQL migration dropping `warehouses.timezone` and removes `timezone` from the Drizzle `warehouses` schema and `warehouses` module domain/application/infrastructure layers.

## Inlined context

> **Chosen:** Option 1 (`ADR-0003`). Drop `warehouses.timezone` via paired SQL migration (`0054_drop_warehouses_timezone.{up,down}.sql`) and standardize all 7 modules to `UTC`; `.down.sql` restores `VARCHAR(64) NOT NULL DEFAULT 'UTC'` for 100% round-trip reversibility.
>
> — `adr/0003-drop-warehouses-timezone-and-standardize-utc.md §Decision outcome, ADR-0003, abridged` · full text: [ADR-0003](../adr/0003-drop-warehouses-timezone-and-standardize-utc.md)

> **Hard rule:** `100%` transactional `up -> down -> up` migration round-trip pass rate with `0` orphaned timezone references; keep PostgreSQL `TIMESTAMPTZ` instant columns untouched.
>
> — `spec.md §6, NFR migration reliability, verbatim` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code -> read [spec.md](../spec.md), [sad.md](../sad.md), [data-model.md](../data-model.md), [ADR-0003](../adr/0003-drop-warehouses-timezone-and-standardize-utc.md).

## Data delta

| Column | Type | Constraints | Change |
|---|---|---|---|
| `warehouses.timezone` | `VARCHAR(64)` | `NOT NULL DEFAULT 'Europe/Kyiv'` | **DROPPED** via staged `docs/features/ui-ux-overhaul-and-guide/migrations/01_drop_warehouses_timezone.{up,down}.sql` -> promoted to `migrations/0054_drop_warehouses_timezone.{up,down}.sql` |

— `data-model.md §Entities, table warehouses, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST /api/v1/warehouses` (`createCustomWarehouse`) -> `201 WarehouseSummary` (fields: `name`, optional `address`; zero `timezone`).
- `PATCH /api/v1/warehouses/{warehouseId}/settings` (`updateWarehouseSettings`) -> `200 WarehouseSummary` (fields: `name`, optional `address`; zero `timezone`).

— `contracts/openapi.yaml, createCustomWarehouse & updateWarehouseSettings, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-07 — happy

> **Given** an authenticated `Account Holder`, `Warehouse Owner`, or `System Administrator` creates a warehouse during onboarding or manages an existing warehouse inside Warehouse Settings in Ukrainian or English
> **When** the actor inspects onboarding, Warehouse Settings, `Sandbox Reset`, or the `Danger Zone` confirmation dialog
> **Then** no per-warehouse timezone input, selector, label, or persisted setting appears anywhere in onboarding or Warehouse Settings, Warehouse Settings presents warehouse name and optional address in the same structured sectioned card layout as Account Settings, renders the relocated Warehouse Switcher card (switching active warehouses, launching or opening the `Sandbox Warehouse`, and initiating `Custom Warehouse` creation) directly inside Warehouse Settings, displays updated `Sandbox Reset` descriptions in both Ukrainian and English without referencing a 95-day window or a timezone, vertically centers the warning icon in `Danger Zone` alerts and modals using the same alignment pattern as the pricing dialog, and omits the redundant `Cancel` button strictly in Settings and `Danger Zone` confirmation dialogs while keeping a touch-safe (`>= 44 px`) close button that disables while a destructive submission is pending.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Promote `docs/features/ui-ux-overhaul-and-guide/migrations/01_drop_warehouses_timezone.{up,down}.sql` to live `migrations/0054_drop_warehouses_timezone.{up,down}.sql`
- [ ] Remove `timezone` column from `src/shared/db/schema/warehouses.ts`
- [ ] Remove `warehouseTimezoneSchema` and `timezone` DTO/port/repository fields in `src/modules/warehouses/{domain/validation.ts,application/ports.ts,application/warehouse-lifecycle.ts,infrastructure/warehouse-repository.ts,service.ts}`
- [ ] Update `warehouses` unit and integration tests removing `timezone`

## Edge cases

| Case | Behaviour |
|---|---|
| Rollback executed via `pnpm db:rollback` | `.down.sql` restores `timezone VARCHAR(64) NOT NULL DEFAULT 'UTC'` cleanly without failing on existing rows |
| Re-running `up` migration on already-dropped column | `DROP COLUMN IF EXISTS timezone` succeeds idempotently |

## Definition of Done

- [ ] Staged migration pair promoted to `migrations/0054_drop_warehouses_timezone.{up,down}.sql` and `pnpm db:migrate -> pnpm db:rollback -> pnpm db:migrate` passes
- [ ] Zero `timezone` references remain in `src/shared/db/schema/warehouses.ts` and `src/modules/warehouses/`
- [ ] `warehouses` unit and integration tests pass
- [ ] Biome lint clean
