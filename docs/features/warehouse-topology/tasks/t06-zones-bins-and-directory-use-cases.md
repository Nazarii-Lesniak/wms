---
id: T6
title: "Implement Zone CRUD, individual Bin CRUD, and read-only topology query use cases"
layer: "app"
deps: ["T2", "T3", "T5"]
blocks: ["T8"]
acs: ["AC-01", "AC-01b", "AC-02", "AC-03", "AC-04", "AC-08", "AC-12", "AC-13", "AC-14"]
files_hint:
  - "src/modules/topology/application/zones-use-cases.ts"
  - "src/modules/topology/application/bins-use-cases.ts"
  - "src/modules/topology/application/queries.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T6 — Implement Zone CRUD, individual Bin CRUD, and read-only topology query use cases

## Place in the sequence

- **Blocked by:** T2 — Implement topology domain invariants, snake-route generator, and freeze unions, T3 — Extend warehouses facade with lockWarehouseForUpdate and 9-role topology nav, T5 — Implement Drizzle topology repositories and sliding-window bulk rate-limit repository · **Blocks:** T8 — Wire topology service, public facade, Zod schemas, Server Actions, and error mapping · **Wave:** 3 (application layer — runs in parallel with T7).
- **Lane:** Own lane (`zones-use-cases.ts`, `bins-use-cases.ts`, `queries.ts` — disjoint from T7).

## Why (user story)

> **As a** System Administrator
> **I want** to create a 5-level Bin (`Zone -> Aisle -> Rack -> Tier -> Slot`) with an automatically normalized canonical barcode address, storage mode (`static` or `dynamic`), Pick Sequence, and optional metric capacity limits (`kg`, `cm`), and edit its mutable operational attributes
> **So that** individual storage and operational spots accurately reflect physical rack constraints.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task implements the transactional application use cases for typed Zone CRUD (`US-01`), individual 5-level Bin create/edit (`US-02`), and 9-role read-only directory/detail queries (`US-06`) returning typed `Result<TValue, AppError>`.

## Inlined context

> `US-01` create/edit/delete: verify active role `system_administrator`; on update/delete lock warehouse via `warehouses.lockWarehouseForUpdate(tx, warehouseId)` and count active+inactive Bins; reject code/type changes or deletion when count > 0 (`topology.zone_populated_immutable` / `topology.zone_populated_delete_blocked`).
> `US-02` createBin: verify `system_administrator`; lock warehouse `FOR UPDATE` (`100` Custom / `200` Sandbox); check canonical address uniqueness across active+inactive; auto-assign `max(pick_sequence) + 10` when omitted in `storage` Zone (unset in non-Storage Zones).
> `US-02` updateBin: verify `system_administrator`; lock target Bin `FOR UPDATE`; block if `isFrozen` (`423 LOCATION_FROZEN`) or `!isActive` (`409 CONFLICT`); update mutable fields only.
> `US-06` listZones/listBins/getBinDetail: verify active membership (any of 9 roles; non-member → hide-existence `404 NOT_FOUND`); compute `capabilities: { canConfigureTopology, canManageSoftFreeze }`.
>
> — `sad.md §6, US-01, US-02, US-06 flows, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Every use case returns `Result<TValue, AppError>` using `APP_ERROR_CODES` + `details.reason` (`TOPOLOGY_ERROR_REASONS`); lock order is strictly `warehouses -> ... -> bins`; zero external HTTP calls inside `withTransaction()`.
>
> — `sad.md §8, Error handling & Transactions, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes (consumes `ZoneRepository`, `BinRepository`, `BinFreezeEventRepository` from T5 and `warehouses.lockWarehouseForUpdate` from T3).

## API contract

- `GET /api/v1/warehouses/{warehouse_id}/topology/zones` (`listZones`) → `200 ZonePage` · errors: `400`, `401`, `404`.
- `POST /api/v1/warehouses/{warehouse_id}/topology/zones` (`createZone`) → `201 Zone` · errors: `400`, `401`, `403`, `404`, `409 topology.zone_code_duplicate`.
- `PATCH /api/v1/warehouses/{warehouse_id}/topology/zones/{zone_id}` (`updateZone`) → `200 Zone` · errors: `400`, `401`, `403`, `404`, `409 topology.zone_populated_immutable | topology.zone_code_duplicate`.
- `DELETE /api/v1/warehouses/{warehouse_id}/topology/zones/{zone_id}` (`deleteZone`) → `200 DeleteZoneResponse` · errors: `401`, `403`, `404`, `409 topology.zone_populated_delete_blocked`.
- `GET /api/v1/warehouses/{warehouse_id}/topology/bins` (`listBins`) → `200 BinDirectoryPage` · errors: `400`, `401`, `404`.
- `POST /api/v1/warehouses/{warehouse_id}/topology/bins` (`createBin`) → `201 Bin` · errors: `400`, `401`, `403`, `404`, `409 topology.bin_address_duplicate`, `422 topology.custom_bin_quota_exceeded | topology.sandbox_bin_quota_exceeded`.
- `GET /api/v1/warehouses/{warehouse_id}/topology/bins/{bin_id}` (`getBinDetail`) → `200 BinDetailResponse` · errors: `401`, `404`.
- `PATCH /api/v1/warehouses/{warehouse_id}/topology/bins/{bin_id}` (`updateBin`) → `200 Bin` · errors: `400`, `401`, `403`, `404`, `409 topology.bin_inactive_edit_blocked`, `423 topology.bin_frozen_blocked`.

— `contracts/openapi.yaml, operationIds listZones, createZone, updateZone, deleteZone, listBins, createBin, getBinDetail, updateBin, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 (US-01) — happy

> **Given** an authorized System Administrator is working in an active warehouse
> **When** the System Administrator creates a Zone with a unique zone code (2–8 ASCII alphanumeric characters `A–Z`, `0–9`, no spaces or hyphens), a non-empty display name, and one of the five operational types (`Receiving`, `Storage`, `Quarantine`, `Packing`, or `Expedition`), updates the Zone's code, type, or display name while it contains zero Bins (active or inactive), updates its display name after it contains Bins, or deletes an empty Zone containing zero active and zero inactive Bins
> **Then** the system trims and normalizes the zone code to uppercase, records the Zone in that warehouse, confirms creation, persists the allowed updates (preserving code and type once populated), and permanently removes an empty Zone upon deletion.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-01b (US-01) — error

> **Given** an authorized System Administrator is creating or editing a Zone in the active warehouse
> **When** the System Administrator submits a duplicate zone code within the same warehouse, a blank or out-of-syntax zone code (non-alphanumeric characters, spaces/hyphens, or length outside 2–8 characters), a blank display name, or an unrecognized operational type
> **Then** the system blocks the save and shows clearly which field failed validation without changing existing Zone records.
>
> — `spec.md §5, AC-01b, verbatim` · full text: [spec.md](../spec.md)

### AC-02 (US-01) — domain invariant

> **Given** a Zone in the active warehouse already contains at least one Bin (active or inactive)
> **When** the System Administrator attempts to change the Zone's code or operational type, or attempts to delete the Zone
> **Then** the system blocks the action atomically and explains in plain language that a populated Zone's code and operational type are immutable and that a Zone must contain zero active and zero inactive Bins before it can be deleted.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-03 (US-02) — happy

> **Given** an authorized System Administrator has an existing Zone in the active warehouse
> **When** the System Administrator creates a 5-level Bin (`Zone -> Aisle -> Rack -> Tier -> Slot`, where Aisle and Rack are 1–4 ASCII alphanumeric characters with single-digit numbers zero-padded to 2 digits, Tier is an unpadded positive integer `1..99`, and Slot is 1–4 ASCII alphanumeric characters preserved after trim/uppercase) with storage mode (`static` or `dynamic`), an optional Pick Sequence (positive integer `≥ 1`, duplicates allowed with canonical barcode address as deterministic tie-breaker), and up to four independently optional positive metric capacity limits with up to 2 decimal places (maximum weight in `kg`, maximum length, width, and height in `cm`), and later updates its storage mode, Pick Sequence, or capacity limits while the Bin is active and not frozen
> **Then** the system generates the unique hyphen-delimited uppercase canonical barcode address (`<ZONE>-<AISLE>-<RACK>-<TIER>-<SLOT>`, e.g., `STG-01-02-1-A`), derives and stores Tier Level directly from the numeric `Tier` segment (`1..99`, where `1` is the lowest floor level) as an immutable putaway preference hint, auto-assigns `(warehouse highest existing Pick Sequence across all active and inactive Bins, or 0 if none) + 10` when Pick Sequence is omitted in a `Storage` Zone (leaving it unset in non-Storage Zones), records the Bin as active, confirms creation, and persists the updated mutable attributes while keeping the canonical barcode address unchanged.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 (US-02) — error

> **Given** an authorized System Administrator is creating or editing a Bin
> **When** the System Administrator submits a canonical barcode address that duplicates any existing active or inactive Bin in the same warehouse, blank or out-of-syntax address segments (non-alphanumeric characters, internal hyphens/spaces, out-of-range lengths, or non-integer/out-of-range Tier), a Pick Sequence that is zero, negative, or non-integer, or any of the four capacity limits (weight, length, width, height) that is zero, negative, or exceeds 2 decimal places
> **Then** the system blocks the save and shows clearly which field failed validation, stating that canonical addresses must be unique across all active and inactive Bins per warehouse, address segments must match the canonical syntax rules, Pick Sequence must be a positive integer (`≥ 1`) or blank, and each capacity limit must be greater than zero (up to 2 decimal places) or left blank for unlimited.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-08 (US-04) — domain invariant

> **Given** a Custom Warehouse has reached 100 active Bins, a Bin currently has an active Soft Freeze, or a Bin is inactive
> **When** the System Administrator attempts to create a new Bin or reactivate an inactive Bin at the quota cap (including under concurrent requests), attempts to edit, deactivate, or delete a currently frozen Bin, or attempts to edit mutable attributes of an inactive Bin
> **Then** the system blocks the action and explains plainly that the Free-tier 100-active-Bin quota is full, that a Warehouse Manager / Supervisor must lift the Soft Freeze before topology changes are allowed, or that an inactive Bin must be reactivated before its attributes can be edited.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-12 (US-05) — authorization

> **Given** an active warehouse member whose current selected role in the warehouse is not Warehouse Manager / Supervisor (such as System Administrator or Picker / Storekeeper) attempts to freeze or unblock a Bin, or a member whose current selected role is not System Administrator attempts to create, edit, deactivate, or delete a Zone or Bin
> **When** the member submits the unauthorized action
> **Then** the system re-verifies the caller's active role and warehouse membership, denies the action in plain language, and leaves the Zone or Bin state unchanged.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Implement `createZone`, `updateZone`, and `deleteZone` in `src/modules/topology/application/zones-use-cases.ts` enforcing `system_administrator` role, `lockWarehouseForUpdate`, code uniqueness, and populated-Zone immutability/delete blocks.
- [ ] Implement `createBin` and `updateBin` in `src/modules/topology/application/bins-use-cases.ts` enforcing `system_administrator` role, `lockWarehouseForUpdate` (`100` Custom / `200` Sandbox cap), `Storage`-only auto `pickSequence`, canonical address uniqueness, and frozen/inactive edit blocks.
- [ ] Implement `listZones`, `listBins`, and `getBinDetail` in `src/modules/topology/application/queries.ts` enforcing active membership (hide-existence `NOT_FOUND` for non-members), deterministic ordering, quota summary, and `capabilities`.
- [ ] Add thorough unit tests in `src/modules/topology/application/zones-bins-queries.test.ts` covering all happy, validation, conflict, quota, frozen, inactive, role-denial, and hide-existence branches.

## Edge cases

| Case | Behaviour |
|---|---|
| `createBin` in `receiving` Zone with `pickSequence: null` | Persists `pick_sequence = NULL` (auto `+10` applies only to `storage` Zones). |
| `updateZone` on populated Zone passing identical `code` and `zoneType` with new `displayName` | Succeeds — only changing `code` or `zoneType` on a populated Zone triggers `409 topology.zone_populated_immutable`. |
| `updateBin` on frozen active Bin | Returns `423 LOCATION_FROZEN` (`topology.bin_frozen_blocked`) before modifying any column. |
| Non-member calls `getBinDetail` with valid cross-tenant `binId` | Returns `404 NOT_FOUND` (`topology.resource_not_found`) with zero cross-tenant metadata. |

## Definition of Done

- [ ] Unit tests in `src/modules/topology/application/zones-bins-queries.test.ts` pass for all Zone CRUD, individual Bin CRUD, and directory/detail query branches.
- [ ] Every Hard Rule inlined above still holds (`Result<T, AppError>`, lock ordering, zero HTTP inside `tx`).
- [ ] `pnpm typecheck` and `pnpm lint` pass cleanly.
