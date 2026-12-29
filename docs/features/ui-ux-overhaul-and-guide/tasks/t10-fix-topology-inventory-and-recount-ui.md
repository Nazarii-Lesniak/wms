---
id: T10
title: "Fix Topology alphabetical 2-col Zone cards, left-aligned Bin table, and Inventory toolbar/filter"
layer: "ui"
deps: ["T3", "T4"]
blocks: ["T12"]
acs: ["AC-08", "AC-12", "AC-13"]
files_hint:
  - "src/modules/topology/infrastructure/zone-repository.ts"
  - "src/modules/topology/presentation/topology-directory-client.tsx"
  - "src/modules/inventory/presentation/stock-list-client.tsx"
  - "src/modules/audit/presentation/recount-queue-client.tsx"
  - "src/modules/audit/presentation/blind-count-terminal-client.tsx"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T10 — Fix Topology alphabetical 2-col Zone cards, left-aligned Bin table, and Inventory toolbar/filter

## Place in the sequence

- **Blocked by:** T3 (`FormDialog`, `SelectField`, `ConfirmDialog`), T4 (UTC cutoffs) · **Blocks:** T12 · **Wave:** 3 (parallel with T8, T9, T11).
- **Lane:** Own lane (`SCR-11`, `SCR-12`, `SCR-13` Topology, Inventory & Recount UI).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** Topology `Zone` cards arranged alphabetically in two equal-width clickable columns that filter the `Bin` table alongside left-aligned table columns and icon-only row actions, and Inventory action buttons positioned beneath the page description alongside a non-wrapping unplaced-stock filter
> **So that** dense forms and operational tables remain legible, aligned, and reliable in both Ukrainian and English.
>
> — `spec.md §4, US-05, abridged` · full text: [spec.md](../spec.md)

This task fixes Topology (`SCR-11`), Inventory (`SCR-12`), and Recount Queue (`SCR-13`) layout and label issues while keeping operational floor confirmation modals (`ConfirmDialog`) with their explicit `Cancel` button.

## Inlined context

> `SCR-11`: `zones` ordered alphabetically by `code ASC` (`uq_zones_warehouse_code`), rendered in `grid-cols-1 md:grid-cols-2` equal-width clickable cards synced with the Zone filter dropdown (click switches filter; click active card again clears); `DataTable` headers & cells all left-aligned; icon-only row actions (`>= 32 × 32 px` desktop, `>= 44 × 44 px` mobile, `aria-label` + `title`). `SCR-12`: move `Stock Movement Ledger`, `Putaway Rules`, and `FEFO / FIFO Allocation` preview actions beneath the page description; fix `Unplaced only` (`Лише нерозміщені`) single-line non-wrapping layout inside `FilterBar`; show `UTC` expiry indicator. `SCR-13`: render renamed `Recount Queue` / `Stock Recount` labels preserving blind-count secrecy.
>
> — `screens.md §Screens, SCR-11..SCR-13, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** All operational confirmation modals in Topology, Inventory, Catalog, Outbound, and Audit must retain their explicit `Cancel` button (`AC-08`); `0 px` horizontal overflow on desktop and mobile (`spec.md` §6).
>
> — `spec.md §5 AC-08 & §6, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code -> read [screens.md](../screens.md), [spec.md](../spec.md).

## Data delta

| Column | Type | Constraints | Change |
|---|---|---|---|
| `zones.code` | `VARCHAR(8)` | `uq_zones_warehouse_code` | read-only (`ORDER BY code ASC` verified in `zone-repository.ts`) |
| `bins.zone_id` | `UUID` | `idx_bins_warehouse_zone_id` | read-only (single-zone filter) |

— `data-model.md §Indexes, uq_zones_warehouse_code & idx_bins_warehouse_zone_id, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `GET /api/v1/warehouses/{warehouseId}/topology` (`listTopologyDirectory`) -> alphabetical `zones` + `zone_id`-filtered `bins`.
- `GET /api/v1/warehouses/{warehouseId}/inventory/stock` (`listInventoryStockBalances`) -> `utc_cutoff_date` + `unplaced_only`.

— `contracts/openapi.yaml, listTopologyDirectory & listInventoryStockBalances, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-12 — happy (Topology & Inventory slice)

> **Given** an authorized warehouse member opens entity creation or edit modals (such as `SKU`, `Bin`, or `Zone` dialogs), interacts with dropdown filter or form selectors, views the Topology screen, or views the Inventory screen in Ukrainian or English
> **When** form labels wrap across lines, dropdown options contain long localized names, or the actor browses `Zone`s, `Bin`s, and stock balances
> **Then** modal action buttons stay pinned to the bottom footer of the modal without floating mid-dialog, paired multi-column modal form inputs align horizontally regardless of label line wrapping, dropdown selectors display their selected value and options cleanly without premature text truncation on desktop (expanding to fit full option labels while clamping or wrapping cleanly within mobile viewports with zero horizontal overflow), Topology displays `Zone` cards sorted alphabetically by `Zone` code in two equal-width columns on tablet and desktop viewports (`>= 768 px`, stacking cleanly into a single column on mobile viewports `< 768 px`) where clicking a `Zone` card filters the `Bin` table to that single selected `Zone` synced with the zone filter selector (clicking another `Zone` card switches the active filter, and clicking the active `Zone` card again or resetting clears the filter), all Topology `Bin` table headers and cell values align to the left edge with icon-only action buttons carrying accessible labels and tooltips, Inventory displays `Stock Movement Ledger`, `Putaway Rules`, and `FEFO / FIFO Allocation` preview actions beneath the page description, and the unplaced-stock filter control (`Лише нерозміщені` / `Unplaced only`) renders cleanly without broken multi-line text wrapping.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Ensure `src/modules/topology/infrastructure/zone-repository.ts` orders zones by `code ASC`
- [ ] Refactor `src/modules/topology/presentation/topology-directory-client.tsx` to 2-column alphabetical equal-width clickable Zone cards (`grid-cols-1 md:grid-cols-2`) synced with Zone selector, left-aligned `DataTable` headers/cells, and icon-only row actions (`aria-label`, `title`, `>= 32 px` desktop / `>= 44 px` mobile)
- [ ] Refactor `src/modules/inventory/presentation/stock-list-client.tsx` to place action buttons beneath page description, fix nested grid compression so `Unplaced only` (`Лише нерозміщені`) stays single-line non-wrapping, and display explicit `UTC` expiry indicator
- [ ] Verify `recount-queue-client.tsx` and `blind-count-terminal-client.tsx` render updated `Recount Queue` / `Stock Recount` labels while preserving blind-count secrecy
- [ ] Update Topology, Inventory, and Audit UI unit tests

## Edge cases

| Case | Behaviour |
|---|---|
| Clicking an already-selected Topology `Zone` card | Clears the `zoneId` filter and restores all bins synced with the Zone dropdown |
| Mobile `< 768 px` Topology & Inventory views | Zone cards stack cleanly to 1 column; `Unplaced only` and dropdowns have `0 px` horizontal overflow |

## Definition of Done

- [ ] Unit tests for Topology, Inventory, and Audit UI pass
- [ ] `pnpm typecheck` and `pnpm lint` clean
