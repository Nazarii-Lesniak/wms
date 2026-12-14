---
id: T6
title: "Implement Drizzle category, SKU, barcode registry, and packaging repositories"
layer: "infra"
deps: ["T1", "T2"]
blocks: ["T8", "T9", "T11"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-07", "AC-08", "AC-12"]
files_hint:
  - "src/modules/catalog/infrastructure/category-repository.ts"
  - "src/modules/catalog/infrastructure/sku-repository.ts"
  - "src/modules/catalog/infrastructure/packaging-repository.ts"
  - "src/modules/catalog/infrastructure/types.ts"
  - "src/modules/catalog/infrastructure/catalog-repos.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T6 — Implement Drizzle category, SKU, barcode registry, and packaging repositories

## Place in the sequence

- **Blocked by:** T1 — Promote catalog SQL migrations and Drizzle schema, T2 — Domain normalization and invariants · **Blocks:** T8 — Category/SKU/Thumbnail use cases, T9 — Packaging use cases, T11 — Partners & Queries · **Wave:** 2 (infrastructure — runs in parallel with T7).
- **Lane:** Own lane (`category-repository.ts`, `sku-repository.ts`, `packaging-repository.ts`, `types.ts`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to add, update metadata for, softly deactivate, or hard-delete unused SKU Packaging tiers with integer Base UoM multipliers (≥ 2), optional metric dimensions/weight, and unique warehouse barcodes
> **So that** receiving and picking scanners accurately convert cases or boxes into integer Base UoM units.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task implements the PostgreSQL 18 Drizzle repositories for Aggregate 1 (`sku_categories`, `skus`, `sku_packaging`) together with transactional `catalog_barcodes` registry synchronization, live child counts, keyset directory pagination, and active-SKU quota queries.

## Inlined context

> `category-repository.ts` (Drizzle queries for `sku_categories`), `sku-repository.ts` (Drizzle queries for `skus` + `catalog_barcodes` sync), `packaging-repository.ts` (Drizzle queries for `sku_packaging` + `catalog_barcodes` sync).
>
> — `sad.md §5, Building block view, abridged` · full text: [sad.md](../sad.md)

> **Chosen:** Option 1 (`catalog_barcodes` registry table). Requires keeping `catalog_barcodes` in sync on SKU/packaging create, barcode edit, and hard-delete within `withTransaction()`.
>
> — `adr/0002, Decision outcome & Negative consequences, abridged` · full text: [ADR-0002](../adr/0002-enforce-warehouse-barcode-uniqueness-via-registry-and-topology-facade.md)

> **Hard rule:** Every query filters explicitly by `warehouse_id`; `drizzle-orm/neon-http` is banned by Biome; use full `camelCase` entity types and parameterized Drizzle queries with `escapeLikePattern` for search (`sad.md` §2, §6).
>
> — `sad.md §2 & topology/infrastructure/bin-repository.ts, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md)) and follow it. Do not guess.

## Data delta

Queries and mutates `sku_categories`, `skus`, `sku_packaging`, and `catalog_barcodes` (`0013`–`0016`):
- `sku_categories`: `uq_sku_categories_warehouse_name_lower` case-insensitive uniqueness, `COUNT(*) sku_count` per category.
- `skus`: `uq_skus_warehouse_sku_code`, `idx_skus_warehouse_active`, `idx_skus_warehouse_category_id`, `FOR UPDATE` row lock (`findByIdInTxForUpdate`), child counts (`packagingCount`, `batchCount`).
- `sku_packaging`: `uq_sku_packaging_sku_tier_name_lower`, `idx_sku_packaging_warehouse_sku_id`, `FOR UPDATE` row lock.
- `catalog_barcodes`: `uq_catalog_barcodes_warehouse_barcode`, partial unique sync via `(warehouse_id, sku_id)` and `(warehouse_id, sku_packaging_id)`, barcode search lookup across `skus` and `sku_packaging`.

— `data-model.md §Entities & §Indexes, Aggregate 1, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface (supplies repository contracts consumed by T8, T9, and T11 use cases; directory filters align with `listSkus` and `listSkuCategories`).

— `contracts/openapi.yaml §paths /catalog/categories & /catalog/skus, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 (US-01) — happy
> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse
> **When** the WMS Operator / Dispatcher creates a SKU Category with a non-empty single-string name (trimmed, preserving display case, unique case-insensitively across active and inactive SKU Categories in that warehouse), renames an existing SKU Category, softly deactivates or reactivates a SKU Category, or hard-deletes an empty SKU Category referenced by zero active and zero inactive SKUs
> **Then** the system records the SKU Category in that warehouse, confirms the change, preserves historical SKU links on deactivation, and permanently removes an empty SKU Category upon deletion.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 (US-01) — domain invariant
> **Given** a SKU Category name is blank or matches an existing active or inactive SKU Category (trimmed, case-insensitively) in the active warehouse, a SKU Category is referenced by at least one active or inactive SKU, or a SKU Category is inactive
> **When** the WMS Operator / Dispatcher attempts to create or rename a SKU Category to a blank or colliding name, attempts to delete a SKU Category referenced by any SKU, or attempts to assign a new, reactivated, or edited SKU to an inactive SKU Category (other than keeping an existing SKU's already-assigned inactive category unchanged while editing other fields)
> **Then** the system blocks the action and explains in plain language that SKU Category names must be non-empty and unique (case-insensitively across active and inactive categories), referenced categories cannot be deleted until SKUs are reassigned, and inactive SKU Categories cannot accept new assignments or reactivations (while allowing edits to other fields or reassignment to an active category on already-assigned SKUs).
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-03 (US-02) — happy
> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse with remaining active-SKU quota
> **When** the WMS Operator / Dispatcher creates a SKU with a unique normalized code (trimmed uppercase ASCII alphanumeric/hyphen/underscore, 1–40 characters), a non-empty single-string display name, an integer Base UoM from the closed bilingual set (`piece`, `gram`, `kilogram`, `milliliter`, `liter`, `centimeter`, `meter`, `pair`, `set`), an optional unique warehouse barcode (trimmed uppercase printable ASCII with no internal whitespace, 1–64 characters preserving leading zeros; blank input treated as absent), an optional active SKU Category, optional positive metric weight (`kg`) and dimensions (`length`, `width`, `height` in `cm`, up to 2 decimal places), and `track_batches` / `requires_expiry` flags, or later edits mutable metadata (single-string display name, SKU Category, description, metric weight/dimensions, or optional barcode while unreferenced by stock or operational documents), softly deactivates/reactivates a SKU, or hard-deletes a strictly unused SKU (referenced by zero SKU Packaging tiers, zero Batches, zero stock/ledger entries, and zero operational documents)
> **Then** the system normalizes the SKU code and optional barcode, stores the SKU as active in that warehouse, confirms creation, persists mutable metadata updates, frees one active-SKU quota slot upon soft deactivation, and permanently removes a strictly unused SKU upon hard-deletion.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 (US-02) — error
> **Given** an authorized WMS Operator / Dispatcher is creating or editing a SKU in the active warehouse
> **When** the WMS Operator / Dispatcher submits a blank or malformed SKU code, an unsupported Base UoM value outside the closed catalog set, a SKU code colliding with any existing active or inactive SKU in that warehouse, a malformed barcode (non-ASCII, containing internal whitespace, or exceeding 64 characters), a barcode colliding with any active or inactive SKU or SKU Packaging barcode or matching any existing active or inactive Bin canonical address or 5-segment Bin address syntax in that warehouse, `requires_expiry` enabled while `track_batches` is disabled, or a non-positive or over-precision (> 2 decimal places) weight or dimension value
> **Then** the system blocks the save without mutating catalog records and identifies clearly which validation rule failed.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 (US-02) — domain invariant
> **Given** a Custom Warehouse has reached 200 active SKUs, a Sandbox Warehouse has reached 500 active SKUs, a SKU already has at least one SKU Packaging tier, Batch, stock balance, or operational document reference (checked live for catalog records and via the pluggable cross-module usage boundary defaulting to unused in Wave 3)
> **When** the WMS Operator / Dispatcher attempts to create or reactivate a SKU at the active-SKU cap (including under concurrent requests), attempts to deactivate a SKU that holds active stock or open document references, attempts to change `Base UoM` on a SKU referenced by any SKU Packaging tier, Batch, stock balance, or operational document, or attempts to change `track_batches` or `requires_expiry` on a SKU referenced by any Batch, stock balance, or operational document
> **Then** the system serializes quota checks per warehouse to guarantee zero active-SKU cap breaches (keeping Sandbox SKUs independent of Custom Warehouse Free-tier caps), blocks deactivation of stock- or document-bound SKUs, and blocks changing `Base UoM` (once any SKU Packaging, Batch, stock, or document reference exists) or `track_batches` / `requires_expiry` (once any Batch, stock, or document reference exists), instructing the operator to create a replacement SKU and deactivate the old one.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-07 (US-04) — happy
> **Given** an authorized WMS Operator / Dispatcher manages SKU Packaging for a SKU in the active warehouse (the parent SKU must be active to add a new tier, while existing tiers may also be maintained, softly deactivated, or hard-deleted on an inactive SKU)
> **When** the WMS Operator / Dispatcher adds a SKU Packaging tier with a non-empty single-string tier name (trimmed, preserving display case, unique case-insensitively across active and inactive tiers for that SKU), an integer Base UoM conversion multiplier (`≥ 2`), an optional unique warehouse barcode (following the same trimmed uppercase printable ASCII 1–64 character rule preserving leading zeros; blank input treated as absent), and optional positive metric weight and dimensions (up to 2 decimal places), updates mutable packaging metadata (tier name, weight, dimensions, or barcode while unused), softly deactivates or reactivates a tier, or hard-deletes an unused SKU Packaging tier
> **Then** the system normalizes the packaging barcode, saves the SKU Packaging tier bound to that SKU, confirms creation, and persists allowed metadata edits or clean removals.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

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

## Checklist

- [ ] Define internal repository types and filter/cursor interfaces in `src/modules/catalog/infrastructure/types.ts`.
- [ ] Implement `CategoryRepository` (`createInTx`, `renameInTx`, `setActiveInTx`, `deleteEmptyInTx`, `findByIdInTx`, `countSkusByCategoryInTx`, `listCategories` with active + total SKU counts).
- [ ] Implement `SkuRepository` (`countActiveInTx`, `findByIdInTxForUpdate`, `createInTx`, `updateInTx`, `setActiveInTx`, `deleteInTx`, `getChildCountsInTx`, `listDirectory` with normalized barcode/batch/name/code matching and keyset pagination, plus transactional `catalog_barcodes` upsert/clear helper).
- [ ] Implement `PackagingRepository` (`findByIdInTxForUpdate`, `listBySku`, `createInTx`, `updateInTx`, `setActiveInTx`, `deleteInTx` syncing `catalog_barcodes`).
- [ ] Add unit tests in `src/modules/catalog/infrastructure/catalog-repos.test.ts` (cursor builder, metric parser/formatter, PG unique-constraint error translation).

## Edge cases

| Case | Behaviour |
|---|---|
| Edit clears SKU or packaging barcode (`barcode: null`) | Deletes matching `catalog_barcodes` row inside `withTransaction()`, freeing that barcode (`AC-03`, `AC-07`) |
| Search term matches SKU packaging barcode `4820000000123` | `listDirectory` matches `catalog_barcodes.normalized_barcode` and returns parent `SKU` (`AC-12`) |
| Concurrent insert collides on `uq_catalog_barcodes_warehouse_barcode` | Maps PG SQLSTATE `23505` / constraint name cleanly to `catalog.barcode_duplicate` `CONFLICT` |

## Definition of Done

- [ ] Category, SKU, barcode registry, and Packaging repositories implement strict `warehouse_id` scoping and sync `catalog_barcodes` inside transactions.
- [ ] Repository unit tests pass in `src/modules/catalog/infrastructure/catalog-repos.test.ts`.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
