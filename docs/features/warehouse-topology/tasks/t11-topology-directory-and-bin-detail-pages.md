---
id: T11
title: "Build SCR-01 (Topology Directory) and SCR-03 (Bin Detail & Freeze History) pages"
layer: "ui"
deps: ["T3", "T4", "T8", "T9", "T10"]
blocks: ["T12"]
acs: ["AC-07", "AC-10", "AC-13", "AC-14"]
files_hint:
  - "src/modules/topology/presentation/topology-directory-client.tsx"
  - "src/modules/topology/presentation/bin-detail-client.tsx"
  - "src/modules/topology/index.ts"
  - "src/app/[locale]/w/[warehouseId]/topology/"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T11 — Build SCR-01 (Topology Directory) and SCR-03 (Bin Detail & Freeze History) pages

## Place in the sequence

- **Blocked by:** T3 — Extend warehouses facade with lockWarehouseForUpdate and 9-role topology nav, T4 — Build 4 new shared UI primitives, register in design system, and add uk/en microcopy, T8 — Wire topology service, public facade, Zod schemas, Server Actions, and error mapping, T9 — Build SCR-02 (Zone Form), SCR-04 (Bin Form), and SCR-05 (Bulk Bin Generator) dialogs, T10 — Build SCR-06 (Lifecycle & Zone Delete Confirm) and SCR-07 (Soft Freeze / Unblock) dialogs · **Blocks:** T12 — Add PostgreSQL 18 concurrency/security integration tests and desktop + mobile Playwright E2E suite · **Wave:** 6 (top-level pages & App Router wiring).
- **Lane:** Own lane (`topology-directory-client.tsx`, `bin-detail-client.tsx`, `src/app/[locale]/w/[warehouseId]/topology/`).

## Why (user story)

> **As a** Picker / Storekeeper, WMS Operator / Dispatcher, Receiver, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, filter, and search Zones and Bins (including canonical barcode address, storage mode, Pick Sequence, active/inactive status, and Soft Freeze status) on mobile or desktop
> **So that** I can quickly verify physical locations and availability on the warehouse floor without risk of accidental topology edits.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task builds the `force-dynamic` Server Component pages (`SCR-01` Topology Directory, layout-matched `loading.tsx`, and `SCR-03` Bin Detail & Freeze History) and their client shells composing all dialogs from T9–T10 with role-filtered controls, URL-synced filters, and readiness warning banners.

## Inlined context

> - **SCR-01 (`/w/[warehouseId]/topology`):** URL params `zone_id`, `zone_type`, `search`, `storage_mode`, `is_active`, `is_frozen`, `after`, `before`, `limit`. States: `default` (quota counter `100` Custom / `200` Sandbox, Zones overview strip, `FilterBar`, `DataTable` desktop table / mobile stacked cards with `tabular-nums`, role-filtered actions), `loading` (`PageSkeleton` keeping `CLS <= 0.1`), `empty (no zones or bins)` (`EmptyState` with Admin CTA / read-only hint), `empty (no filter match)` (`EmptyState` with `Reset filters` CTA), `error (hide-existence 404)`, `error (load / invalid query)`, `success (Toast + conditional readiness warning ErrorAlert)`. Components: `WorkspaceShell`, `FilterBar`, `DataTable`, `StatusBadge`, `Button`, `EmptyState`, `ErrorAlert`, `PageSkeleton`, `Toast`.
> - **SCR-03 (`/w/[warehouseId]/topology/bins/[binId]`):** preserves `SCR-01` query string on back-navigation link. States: `default` (full metadata card, immutable `tier_level`, active/frozen badges, current freeze Reason Code, role-filtered action bar, newest-first read-only Soft Freeze timeline), `loading` (`PageSkeleton`), `empty (no freeze history)` (`EmptyState`), `error (hide-existence 404)` (`ErrorAlert` + Back CTA), `success (Toast + conditional readiness warning ErrorAlert)`.
>
> — `screens.md §Screens, SCR-01 & SCR-03, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `src/app/` is thin routing/wiring only (never import `drizzle-orm`, `@/shared/db/*`, or `@/modules/*/*`); routes must be `export const dynamic = "force-dynamic"` with zero `use cache` on tenant/auth reads; hide Zone/Bin config and Soft Freeze controls from unpermitted roles (`AC-13`).
>
> — `AGENTS.md & adr/0001, abridged` · full text: [ADR-0001](../adr/0001-render-topology-via-hybrid-ssr-server-actions-and-client-islands.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [sad.md](../sad.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Reads server data via `@/modules/topology` facade (`listZones`, `listBins`, `getBinDetail`) and mounts `SCR-02`–`SCR-07` dialogs invoking Server Actions from T8.

— `contracts/openapi.yaml, operationIds listZones, listBins, getBinDetail, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-07 (US-04) — happy

> **Given** an authorized System Administrator manages an unfrozen Bin
> **When** the System Administrator hard-deletes an unused empty Bin (active or already inactive, with zero current or historical inventory movements, zero open or completed warehouse tasks, and zero Soft Freeze history records), or softly deactivates an active Bin with zero current stock balance and zero open warehouse tasks and later reactivates it while active-Bin quota remains
> **Then** the system permanently removes the unused Bin or marks the deactivated Bin inactive (excluding it from active operations and freeing one slot in the active-Bin quota), displays a non-blocking readiness warning if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type, and restores the Bin to active status upon reactivation.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-10 (US-05) — happy

> **Given** an authorized Warehouse Manager / Supervisor views an active Bin in the active warehouse
> **When** the Warehouse Manager / Supervisor places a Soft Freeze on an unfrozen Bin using a freeze Reason Code (`Damaged Rack / Safety Hazard`, `Quality / Contamination Hold`, `Inventory Discrepancy / Cycle Count`, `Blocked Access / Maintenance`, or `Other`; with `Short-Pick Discrepancy` reserved for downstream automatic freezes) or lifts an existing Soft Freeze using an unblock Reason Code (`Issue Resolved / Repaired`, `Count / Audit Verified`, `Freeze Placed in Error`, or `Other`), providing a mandatory explanation when `Other` is chosen (and an optional note for other codes)
> **Then** the system updates the Bin's Soft Freeze state, appends an immutable freeze history record containing actor, timestamp, action, Reason Code, and explanation/note, confirms the change, and displays a non-blocking readiness warning if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-13 (US-06) — happy

> **Given** any active warehouse member (Picker / Storekeeper, WMS Operator / Dispatcher, Receiver, Checker, Packer, Loader / Shipper, Inventory Auditor, System Administrator, or Warehouse Manager / Supervisor) opens the warehouse topology directory on desktop or mobile
> **When** the member browses, filters, or searches by Zone, Zone type, canonical barcode address, storage mode, active/inactive status, or Soft Freeze status, or opens a Bin's details to inspect its Soft Freeze history
> **Then** the system displays matching Zones and Bins with their canonical barcode address, Pick Sequence, metric capacity limits, active state, Soft Freeze status, current freeze Reason Code (when frozen), and read-only append-only Soft Freeze history sorted newest-first (timestamp, action, Reason Code, explanation/note, and actor display name), while hiding Zone/Bin configuration and Soft Freeze action controls from roles that lack permission for them.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

### AC-14 (US-06) — authorization

> **Given** an Account Holder does not hold an active membership in a target Custom Warehouse
> **When** the Account Holder attempts to view, search, or mutate any Zone or Bin belonging to that warehouse
> **Then** the system denies access and hides the existence of the target warehouse's Zones and Bins completely so no cross-tenant topology data is disclosed.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `TopologyDirectoryClient` (`SCR-01`) in `src/modules/topology/presentation/topology-directory-client.tsx` with debounced URL-synced `FilterBar` (~250ms search), Zones overview strip, `DataTable` (desktop table + mobile cards), role-gated actions (`canConfigureTopology` / `canManageSoftFreeze`), `Toast`, readiness warning `ErrorAlert`, and mounted `SCR-02`/`SCR-04`/`SCR-05`/`SCR-06`/`SCR-07` dialogs.
- [ ] Implement `BinDetailClient` (`SCR-03`) in `src/modules/topology/presentation/bin-detail-client.tsx` with preserved `SCR-01` filter back-link, full metadata card (`tabular-nums`), role-gated action bar, newest-first read-only Soft Freeze timeline (`EmptyState` when empty), `Toast`, and readiness warning `ErrorAlert`.
- [ ] Export `TopologyDirectoryClient` and `BinDetailClient` from `src/modules/topology/index.ts`.
- [ ] Implement thin `force-dynamic` App Router pages: `src/app/[locale]/w/[warehouseId]/topology/page.tsx`, `src/app/[locale]/w/[warehouseId]/topology/loading.tsx`, and `src/app/[locale]/w/[warehouseId]/topology/bins/[binId]/page.tsx` (calling `requireWorkspacePageContext()` and handling hide-existence `404`).
- [ ] Add component unit tests in `src/modules/topology/presentation/directory-and-detail.test.tsx` verifying role-filtered control visibility (Admin vs Supervisor vs Picker), empty/no-match states, preserved return URL, and readiness warning banner.

## Edge cases

| Case | Behaviour |
|---|---|
| `Picker / Storekeeper` opens `SCR-01` and `SCR-03` | Sees all Zones, Bins, current freeze Reason Code, and newest-first freeze history; zero Create/Edit/Bulk/Deactivate/Delete/Freeze/Unblock buttons rendered. |
| `SCR-01` opened with invalid query param (`is_active=maybe`) | Renders section-level `ErrorAlert` with `Reset filters` CTA without crashing. |
| `SCR-01` → `SCR-03` → Back to Topology with `?zone_type=storage&is_frozen=true` | Back link preserves exact query string so user returns to the same filtered view. |

## Definition of Done

- [ ] `SCR-01`, `loading.tsx`, and `SCR-03` implement every state declared in `screens.md` with zero `use cache` and thin App Router files.
- [ ] Unit tests in `src/modules/topology/presentation/directory-and-detail.test.tsx` pass.
- [ ] Every Hard Rule inlined above still holds (Biome layer boundaries clean, `>= 44px` mobile controls).
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm build` pass cleanly.
