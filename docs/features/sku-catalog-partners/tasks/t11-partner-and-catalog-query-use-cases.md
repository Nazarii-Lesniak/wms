---
id: T11
title: "Implement unified Partners and read-only catalog query use cases"
layer: "app"
deps: ["T2", "T6", "T7", "T8"]
blocks: ["T12"]
acs: ["AC-11", "AC-11b", "AC-11c", "AC-12", "AC-13"]
files_hint:
  - "src/modules/catalog/application/partners-use-cases.ts"
  - "src/modules/catalog/application/queries.ts"
  - "src/modules/catalog/application/partners-and-queries.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T11 — Implement unified Partners and read-only catalog query use cases

## Place in the sequence

- **Blocked by:** T2 — Domain normalization/invariants, T6 — Aggregate 1 repositories, T7 — Partner/Batch repositories, T8 — `CatalogUsagePort` · **Blocks:** T12 — Facade, Zod & Server Actions · **Wave:** 4 (parallel application branch — runs alongside T9 and T10).
- **Lane:** Own lane (`partners-use-cases.ts`, `queries.ts`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to create, edit, softly deactivate or reactivate, and hard-delete unused Partners tagged as supplier, customer, or both
> **So that** inbound ASNs and outbound orders reference consistent counterparties without duplicating shared suppliers and customers.
>
> — `spec.md §4, US-07, verbatim` · full text: [spec.md](../spec.md)

This task implements `partners-use-cases.ts` (`US-07`: unified Partner CRUD, open-document-safe soft deactivation, incompatible role-narrowing & delete blocks via `CatalogUsagePort`) and `queries.ts` (`US-08`: 9-role read-only directory, detail, hold history, quota summary, and normalized barcode/batch/partner search).

## Inlined context

> `partners-use-cases.ts` (`US-07` Partner CRUD, role-narrowing guard, soft-deactivate/delete) and `queries.ts` (`US-08` Read-only browse, filter, normalized barcode/batch/partner search).
>
> — `sad.md §5, Building block view, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Soft deactivation of a `Partner` succeeds even when inbound ASNs or outbound orders exist (`AC-11`, `AC-11b`), whereas hard-deletion (`inbound` or `outbound` refs) and incompatible role narrowing (removing `supplier` with inbound ASNs or `customer` with outbound orders) are blocked (`AC-11b`); `queries.ts` re-verifies warehouse membership (`AC-13`), returns role capability flags without exposing mutation permissions to read-only roles (`AC-12`), and maps `thumbnail_key` to `thumbnail_url` via `StoragePort.getPublicUrl()` without remote HTTP calls.
>
> — `spec.md §5 & sad.md §6 US-07/US-08, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Reads and mutates `partners` (`0019`), and reads `sku_categories`, `skus`, `sku_packaging`, `catalog_barcodes`, `batches`, and `batch_hold_events` (`0013`–`0018`) strictly scoped to `warehouse_id`.

— `data-model.md §Entities, partners & read queries, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Application operations backing: `listSkuCategories`, `listSkus`, `getSkuDetail` (includes `lock_state`, `packaging_tiers`, `batches` + newest-first `hold_history`), `listPartners`, `createPartner`, `updatePartner`, `deactivatePartner`, `reactivatePartner`, `deletePartner`.

— `contracts/openapi.yaml §paths /partners* & GET /catalog/*, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-11 (US-07) — happy
> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse
> **When** the WMS Operator / Dispatcher creates a Partner in the unified directory with a unique normalized partner code (trimmed uppercase ASCII alphanumeric/hyphen/underscore, 1–40 characters, unique across active and inactive Partners in that warehouse), non-empty single-string name, role type (`supplier`, `customer`, or `both`), and optional structured contact fields (contact name, work email, and business phone), updates Partner fields, softly deactivates or reactivates a Partner, or hard-deletes a strictly unused Partner
> **Then** the system stores the Partner in that warehouse, confirms the update, allows soft deactivation even when open ASNs or outbound orders exist (keeping deactivated Partners visible on historical and existing open documents while excluding them from new document selection), and permanently removes strictly unused Partners upon deletion.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-11b (US-07) — cross-context
> **Given** a SKU has child `SKU Packaging` tiers or `Batch` records, or a SKU, SKU Packaging tier, or Partner is referenced by inventory balances, ledger entries, inbound ASNs, or outbound orders reported by the pluggable cross-module usage boundary (verified in Wave 3 via controlled test doubles until Steps 5–7 wire live inventory and document sources)
> **When** a WMS Operator / Dispatcher attempts to hard-delete that Partner or SKU, softly deactivate a referenced Partner (including one with open documents), or attempts to narrow a Partner's role type (removing `supplier` when referenced by inbound ASNs or removing `customer` when referenced by outbound orders)
> **Then** the system permits soft deactivation of the Partner while keeping existing open and historical documents traceable, blocks hard-deletion or incompatible role narrowing, names the blocking child or cross-module reference invariant (instructing the operator to remove unused `SKU Packaging` / `Batch` records first if no stock or documents exist, or to softly deactivate once referenced by stock or documents), and preserves historical traceability.
>
> — `spec.md §5, AC-11b, verbatim` · full text: [spec.md](../spec.md)

### AC-11c (US-07) — error
> **Given** an authorized WMS Operator / Dispatcher is creating or editing a Partner in the active warehouse
> **When** the WMS Operator / Dispatcher submits a blank or malformed partner code, a duplicate partner code colliding with any active or inactive Partner in that warehouse, a blank Partner name, or a malformed non-blank work email address
> **Then** the system blocks the save without mutating Partner records and explains clearly in plain language which validation or uniqueness rule failed.
>
> — `spec.md §5, AC-11c, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Implement `createPartner`, `updatePartner`, `deactivatePartner`, `reactivatePartner`, and `deletePartner` in `src/modules/catalog/application/partners-use-cases.ts`.
- [ ] Implement `listSkuCategories`, `listSkus`, `getSkuDetail` (including `lock_state` derived from children + `CatalogUsagePort`), and `listPartners` in `src/modules/catalog/application/queries.ts`.
- [ ] Write unit tests in `src/modules/catalog/application/partners-and-queries.test.ts` testing `CatalogUsagePort` doubles (allow deactivate with open ASNs, block role narrowing & delete), barcode search normalization, and 9-role read capability flags.

## Edge cases

| Case | Behaviour |
|---|---|
| Partner `role_type = "both"` changed to `"customer"` while referenced by inbound ASNs | Blocked with `CONFLICT` (`catalog.partner_role_narrowing_blocked`) (`AC-11b`) |
| `deactivatePartner` while Partner has open inbound ASNs / outbound orders | Permitted (`AC-11`, `AC-11b`) preserving document traceability |
| Non-member calls `listSkus` or `getSkuDetail` for foreign `warehouseId` | Hide-existence `NOT_FOUND` (`catalog.resource_not_found`) (`AC-13`) |

## Definition of Done

- [ ] `partners-use-cases.ts` and `queries.ts` implement Partner CRUD/guards and 9-role directory/detail read models.
- [ ] Unit tests in `src/modules/catalog/application/partners-and-queries.test.ts` pass cleanly.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
