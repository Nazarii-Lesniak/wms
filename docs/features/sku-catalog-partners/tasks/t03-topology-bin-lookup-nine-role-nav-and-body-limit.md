---
id: T3
title: "Expose topology Bin canonical address lookup, 9-role catalog/partners nav, and Action upload limit"
layer: "wiring"
deps: []
blocks: ["T12", "T15", "T16"]
acs: ["AC-04", "AC-06", "AC-08", "AC-12", "AC-13"]
files_hint:
  - "src/modules/topology/infrastructure/bin-repository.ts"
  - "src/modules/topology/application/ports.ts"
  - "src/modules/topology/application/queries.ts"
  - "src/modules/topology/service.ts"
  - "src/modules/topology/index.ts"
  - "src/modules/warehouses/domain/roles.ts"
  - "src/modules/warehouses/presentation/module-access.ts"
  - "src/modules/warehouses/domain/roles.test.ts"
  - "next.config.ts"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Expose topology Bin canonical address lookup, 9-role catalog/partners nav, and Action upload limit

## Place in the sequence

- **Blocked by:** None · **Blocks:** T12 — Facade/Actions/Zod wiring, T15 — Partners UI pages, T16 — Catalog UI pages · **Wave:** 1 (sibling module wiring — starts in parallel with T1, T2, T4, T5).
- **Lane:** Own lane (`src/modules/topology/`, `src/modules/warehouses/`, `next.config.ts`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, filter, and search SKU Categories, SKUs, SKU Packaging barcodes, Batches, Batch Hold statuses, and Partners on mobile and desktop
> **So that** every floor and management role can verify product details and lot holds without accidental catalog edits.
>
> — `spec.md §4, US-08, verbatim` · full text: [spec.md](../spec.md)

This task adds the minimal cross-module wiring required by `ADR-0001`, `ADR-0002`, and `ADR-0004`: exporting `hasBinCanonicalAddressInTx` on `topology/index.ts`, enabling `catalog` and `partners` navigation for all 9 active roles in `warehouses`, removing `"catalog"` from `UPCOMING_MODULE_SEGMENTS`, and setting `bodySizeLimit: "3mb"` for submit-time thumbnail Server Actions.

## Inlined context

> **Chosen:** Option 1 (`catalog_barcodes` + pure-domain 5-segment Bin syntax guard + read-only `hasBinCanonicalAddressInTx` on `topology/index.ts`). Requires adding a small read-only `hasBinCanonicalAddressInTx` export to `src/modules/topology/index.ts`.
>
> — `adr/0002, Decision outcome & Negative consequences, abridged` · full text: [ADR-0002](../adr/0002-enforce-warehouse-barcode-uniqueness-via-registry-and-topology-facade.md)

> `src/modules/warehouses/domain/roles.ts` must be updated to expose `catalog` and `partners` navigation to all 9 active warehouse roles (read-only for non-operators) and remove `"catalog"` from `UPCOMING_MODULE_SEGMENTS`.
>
> — `adr/0001, Neutral consequences, verbatim` · full text: [ADR-0001](../adr/0001-use-hybrid-ssr-and-server-actions-for-catalog-ui.md)

> `next.config.ts` must configure `experimental.serverActions.bodySizeLimit: "3mb"` to accept `≤ 2 MB` thumbnail uploads with multipart overhead.
>
> — `sad.md §7, Deployment view, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([adr/](../adr/) · [sad.md](../sad.md) · [spec.md](../spec.md)) and follow it. Do not guess.

## Data delta

No DB changes (reads existing `bins.(warehouse_id, canonical_address)` index).

## API contract

Internal sibling facade exports:
- `src/modules/topology/index.ts`: `hasBinCanonicalAddressInTx(tx: DatabaseTransaction, warehouseId: string, normalizedBarcode: string): Promise<boolean>` (checks both active and inactive Bins).
- `src/modules/warehouses/domain/roles.ts`: exposes `"catalog"` and `"partners"` nav items for all 9 `OPERATIONAL_ROLES` (`availableInStep2: true`).

— `sad.md §5 & §11, abridged` · full text: [sad.md](../sad.md)

## Acceptance criteria

### AC-04 (US-02) — error
> **Given** an authorized WMS Operator / Dispatcher is creating or editing a SKU in the active warehouse
> **When** the WMS Operator / Dispatcher submits a blank or malformed SKU code, an unsupported Base UoM value outside the closed catalog set, a SKU code colliding with any existing active or inactive SKU in that warehouse, a malformed barcode (non-ASCII, containing internal whitespace, or exceeding 64 characters), a barcode colliding with any active or inactive SKU or SKU Packaging barcode or matching any existing active or inactive Bin canonical address or 5-segment Bin address syntax in that warehouse, `requires_expiry` enabled while `track_batches` is disabled, or a non-positive or over-precision (> 2 decimal places) weight or dimension value
> **Then** the system blocks the save without mutating catalog records and identifies clearly which validation rule failed.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-06 (US-03) — happy
> **Given** an authorized WMS Operator / Dispatcher submits a SKU create or edit form in the active warehouse
> **When** the WMS Operator / Dispatcher attaches an optional single raster image (`JPEG`, `PNG`, or `WebP`, `≤ 2 MB`, verified via file header inspection) executed as part of the save submission prior to catalog persistence (outside transactional stock locks, with no pre-save upload before form submission), replaces an existing thumbnail, or removes a thumbnail
> **Then** the system associates the validated warehouse-scoped thumbnail key with the SKU, displays the thumbnail on desktop and mobile views, and triggers compensating cleanup of any superseded or removed external media object (as well as the newly uploaded media if the SKU save subsequently fails), leaving zero orphaned media when a user cancels or abandons an unsubmitted form.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-08 (US-04) — domain invariant
> **Given** an authorized WMS Operator / Dispatcher manages SKU Packaging for a SKU
> **When** the WMS Operator / Dispatcher attempts to add a new SKU Packaging tier to an inactive SKU, submits a non-integer or `< 2` conversion multiplier, submits a blank or case-insensitively colliding packaging tier name (across active or inactive tiers on the same SKU), submits a malformed barcode (non-ASCII, internal whitespace, or exceeding 64 characters), submits a barcode colliding with any active or inactive SKU or SKU Packaging barcode or matching any active or inactive Bin canonical address or 5-segment Bin address syntax in the warehouse, or attempts to change the conversion multiplier or hard-delete a SKU Packaging tier already referenced by stock or operational documents (evaluated via the cross-module usage boundary)
> **Then** the system blocks the action and explains plainly that new tiers require an active SKU, packaging multipliers must be integers `≥ 2`, warehouse barcodes must be unique, and conversion multipliers on referenced tiers are immutable (instructing the operator to deactivate the tier and add a new packaging tier instead).
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-12 (US-08) — happy
> **Given** any active warehouse member (`System Administrator`, `Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, or `Inventory Auditor`) opens the catalog or partners directory on desktop or mobile
> **When** the member browses, filters by SKU Category, active status, batch-tracking, Batch Hold status, or Partner role type, or searches by SKU code, name, normalized SKU/packaging barcode (normalized with the same trim-and-uppercase rule), batch number, or Partner code/name
> **Then** the system displays matching records with SKU details, thumbnail preview, `Base UoM`, `SKU Packaging` multipliers and barcodes, Batches, active Batch Hold Reason Code, and newest-first Batch Hold history while hiding create, edit, delete, and Batch Hold controls from roles without permission.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-13 (US-01, US-02, US-03, US-04, US-05, US-06, US-07, US-08) — authorization
> **Given** an Account Holder lacks active membership in a target Custom Warehouse, or holds an active membership whose current selected role lacks privilege for the requested mutation (such as a `Picker / Storekeeper` attempting catalog edits, or a `WMS Operator / Dispatcher` attempting to place or lift a Batch Hold)
> **When** the caller attempts to read, search, or mutate any SKU Category, SKU, thumbnail, SKU Packaging, Batch, Batch Hold, or Partner
> **Then** the system re-verifies warehouse membership and active role on every operation, completely hides existence across non-member tenants, denies unauthorized role actions in plain language, and leaves all catalog, Batch Hold, and external media state unchanged.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add `existsByCanonicalAddressInTx` in `src/modules/topology/infrastructure/bin-repository.ts` (matching active AND inactive bins in `warehouseId`).
- [ ] Expose `hasBinCanonicalAddressInTx` through `src/modules/topology/{application/ports.ts,application/queries.ts,service.ts,index.ts}`.
- [ ] Update `src/modules/warehouses/domain/roles.ts` to enable `catalog` and add `partners` (`segment: "partners"`, `messageKey: "shell.nav.items.partners"`, `allowedRoles: ALL_ROLES`, `availableInStep2: true`).
- [ ] Remove `"catalog"` from `UPCOMING_MODULE_SEGMENTS` in `src/modules/warehouses/presentation/module-access.ts` and update `src/modules/warehouses/domain/roles.test.ts`.
- [ ] Add `serverActions: { bodySizeLimit: "3mb" }` under `experimental` in `next.config.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| Inactive Bin has canonical address `STG-01-02-1-A` | `hasBinCanonicalAddressInTx` returns `true` so SKU/packaging barcodes cannot reuse inactive Bin addresses |
| Caller passes `"partners"` nav link across all 9 roles | All 9 `OPERATIONAL_ROLES` see both `catalog` and `partners` in WorkspaceShell |
| Existing `warehouses` integration or presentation tests reference `UPCOMING_MODULE_SEGMENTS` | Update any stale expectation expecting `"catalog"` to be an upcoming placeholder |

## Definition of Done

- [ ] `hasBinCanonicalAddressInTx(tx, warehouseId, normalizedBarcode)` is exported on `src/modules/topology/index.ts` and covered by unit tests.
- [ ] `catalog` and `partners` navigation entries are active for all 9 roles, `"catalog"` is removed from `UPCOMING_MODULE_SEGMENTS`, and `next.config.ts` sets `serverActions.bodySizeLimit: "3mb"`.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
