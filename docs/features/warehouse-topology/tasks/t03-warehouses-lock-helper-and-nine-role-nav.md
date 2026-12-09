---
id: T3
title: "Extend warehouses facade with lockWarehouseForUpdate and 9-role topology nav"
layer: "wiring"
deps: []
blocks: ["T6", "T7", "T11"]
acs: ["AC-08", "AC-09", "AC-13"]
files_hint:
  - "src/modules/warehouses/domain/roles.ts"
  - "src/modules/warehouses/presentation/module-access.ts"
  - "src/modules/warehouses/service.ts"
  - "src/modules/warehouses/index.ts"
  - "src/modules/warehouses/domain/roles.test.ts"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Extend warehouses facade with lockWarehouseForUpdate and 9-role topology nav

## Place in the sequence

- **Blocked by:** None · **Blocks:** T6 — Implement Zone CRUD, individual Bin CRUD, and read-only topology query use cases, T7 — Implement BinOccupancyPort, Bulk Bin Generator, Bin lifecycle, and Soft Freeze use cases, T11 — Build SCR-01 (Topology Directory) and SCR-03 (Bin Detail & Freeze History) pages · **Wave:** 1 (minimal Step 2 integration — starts in parallel with T1, T2, T4).
- **Lane:** Own lane (`src/modules/warehouses/`).

## Why (user story)

> **As a** Picker / Storekeeper, WMS Operator / Dispatcher, Receiver, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, filter, and search Zones and Bins (including canonical barcode address, storage mode, Pick Sequence, active/inactive status, and Soft Freeze status) on mobile or desktop
> **So that** I can quickly verify physical locations and availability on the warehouse floor without risk of accidental topology edits.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task adds the two minimal, regression-tested `src/modules/warehouses` extensions required by `ADR-0003` and `ADR-0006`: enabling the `topology` Workspace Shell navigation item for all 9 active roles and exposing `lockWarehouseForUpdate(tx, warehouseId)` on the `warehouses` facade.

## Inlined context

> **Chosen:** Option 1 (Warehouse-row pessimistic locking via `warehouses.lockWarehouseForUpdate(tx, warehouseId)`). It directly follows the repository's `warehouses -> ... -> locations/bins` lock order and Step 2's proven 5-Seat locking pattern, eliminates retry complexity under bulk inserts, gives exact live `isSandbox` discrimination (`100` vs `200` cap) inside the transaction, and serializes safely against concurrent `Danger Zone` deletion.
>
> — `adr/0003, Decision outcome, verbatim` · full text: [ADR-0003](../adr/0003-serialize-bin-quotas-and-pick-sequences-via-warehouse-row-locking.md)

> **Chosen:** Option 1 (Single cohesive `src/modules/topology` facade with isolated `applyAutomaticShortPickFreeze(tx, ...)` and minimal `warehouses` extensions). Exporting `lockWarehouseForUpdate` and widening the `topology` navigation entry to all 9 roles keeps Step 2 changes minimal and strictly encapsulated.
>
> — `adr/0006, Decision outcome, abridged` · full text: [ADR-0006](../adr/0006-expose-typed-topology-facade-with-isolated-automatic-freeze-and-minimal-warehouses-extensions.md)

> **Hard rule:** `topology` never imports or queries the `warehouses` table directly, preserving single-owner table encapsulation via `@/modules/warehouses`.
>
> — `adr/0003, Consequences, abridged` · full text: [ADR-0003](../adr/0003-serialize-bin-quotas-and-pick-sequences-via-warehouse-row-locking.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface (exports `lockWarehouseForUpdate(tx: DatabaseTransaction, warehouseId: string): Promise<{ id: string; isSandbox: boolean } | null>` on `src/modules/warehouses/index.ts`).

## Acceptance criteria

### AC-08 (US-04) — domain invariant

> **Given** a Custom Warehouse has reached 100 active Bins, a Bin currently has an active Soft Freeze, or a Bin is inactive
> **When** the System Administrator attempts to create a new Bin or reactivate an inactive Bin at the quota cap (including under concurrent requests), attempts to edit, deactivate, or delete a currently frozen Bin, or attempts to edit mutable attributes of an inactive Bin
> **Then** the system blocks the action and explains plainly that the Free-tier 100-active-Bin quota is full, that a Warehouse Manager / Supervisor must lift the Soft Freeze before topology changes are allowed, or that an inactive Bin must be reactivated before its attributes can be edited.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 (US-04) — cross-context

> **Given** a Bin holds any inventory balance (on-hand, allocated, or expected stock) or is referenced by an open warehouse task in downstream operational modules, or has any historical inventory movement, completed task, or Soft Freeze history record (evaluated live for Soft Freeze history and via a pluggable cross-module occupancy boundary defaulting to unoccupied in Wave 3 until Steps 5–7 wire live inventory and task sources), or a System Administrator is working in the Sandbox Warehouse
> **When** the System Administrator attempts to deactivate a currently occupied or open-task-referenced Bin, attempts to hard-delete a Bin with any current or historical movement, task, or Soft Freeze history record, or creates or reactivates Bins in the Sandbox Warehouse
> **Then** the system blocks deactivation of the occupied or open-task-referenced Bin naming the active stock or task occupancy invariant (verified in Step 3 via controlled test doubles for stock/task occupancy), blocks hard-deletion of any historically used or previously frozen Bin instructing the administrator to softly deactivate it instead to preserve audit history, and enforces an independent 200-active-Bin ceiling inside the Sandbox Warehouse without counting Sandbox Bins against the Custom Warehouse Free-tier 100-Bin cap (blocking further Sandbox additions at 200 with guidance to deactivate Bins or reset the Sandbox).
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-13 (US-06) — happy

> **Given** any active warehouse member (Picker / Storekeeper, WMS Operator / Dispatcher, Receiver, Checker, Packer, Loader / Shipper, Inventory Auditor, System Administrator, or Warehouse Manager / Supervisor) opens the warehouse topology directory on desktop or mobile
> **When** the member browses, filters, or searches by Zone, Zone type, canonical barcode address, storage mode, active/inactive status, or Soft Freeze status, or opens a Bin's details to inspect its Soft Freeze history
> **Then** the system displays matching Zones and Bins with their canonical barcode address, Pick Sequence, metric capacity limits, active state, Soft Freeze status, current freeze Reason Code (when frozen), and read-only append-only Soft Freeze history sorted newest-first (timestamp, action, Reason Code, explanation/note, and actor display name), while hiding Zone/Bin configuration and Soft Freeze action controls from roles that lack permission for them.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Update `topology` entry in `src/modules/warehouses/domain/roles.ts` to `allowedRoles: ALL_ROLES` and `availableInStep2: true` (so the Workspace Shell removes the "Coming soon" badge for all 9 active roles).
- [ ] Remove `"topology"` from `UPCOMING_MODULE_SEGMENTS` in `src/modules/warehouses/presentation/module-access.ts` so the dedicated `/topology` route owns it.
- [ ] Export `lockWarehouseForUpdate(tx, warehouseId)` from `src/modules/warehouses/service.ts` and `src/modules/warehouses/index.ts`, delegating to `WarehouseRepository.lockWarehouseRowForUpdate` and returning `{ id, isSandbox } | null`.
- [ ] Update and run `src/modules/warehouses/domain/roles.test.ts` (and any affected Step 2 navigation tests) verifying all 9 roles see `topology` in Workspace Shell navigation.

## Edge cases

| Case | Behaviour |
|---|---|
| `lockWarehouseForUpdate(tx, unknownWarehouseId)` | Returns `null` without throwing; caller returns hide-existence `NOT_FOUND`. |
| Any of the 7 floor roles (`picker`, `receiver`, `checker`, `packer`, `loader`, `wms_operator`, `inventory_auditor`) opens Workspace Shell | `topology` nav item is visible and active (no "Coming soon" badge), while `staff` and `settings` remain restricted to `system_administrator`. |

## Definition of Done

- [ ] `lockWarehouseForUpdate(tx, warehouseId)` is exported from `src/modules/warehouses/index.ts`.
- [ ] `topology` nav item is enabled for all 9 operational roles in `roles.ts` and removed from `UPCOMING_MODULE_SEGMENTS` in `module-access.ts`.
- [ ] Existing `src/modules/warehouses/**/*.test.ts` regression tests pass with updated 9-role assertions.
- [ ] `pnpm typecheck` and `pnpm lint` pass cleanly.
