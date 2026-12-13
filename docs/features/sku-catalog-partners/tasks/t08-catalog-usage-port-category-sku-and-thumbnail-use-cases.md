---
id: T8
title: "Define CatalogUsagePort and implement SKU Category, SKU lifecycle, quota, and thumbnail use cases"
layer: "app"
deps: ["T2", "T4", "T6"]
blocks: ["T9", "T10", "T11", "T12"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-06b", "AC-11b", "AC-13"]
files_hint:
  - "src/modules/catalog/application/ports.ts"
  - "src/modules/catalog/application/categories-use-cases.ts"
  - "src/modules/catalog/application/skus-use-cases.ts"
  - "src/modules/catalog/application/categories-skus.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T8 — Define CatalogUsagePort and implement SKU Category, SKU lifecycle, quota, and thumbnail use cases

## Place in the sequence

- **Blocked by:** T2 — Domain normalization/invariants, T4 — StoragePort & magic-byte validator, T6 — Aggregate 1 repositories · **Blocks:** T9 — Packaging use cases, T10 — Batches & Batch Holds use cases, T11 — Partners & Queries, T12 — Facade & Server Actions · **Wave:** 3 (core application contracts + Category/SKU/Thumbnail use cases).
- **Lane:** Own lane (`ports.ts`, `categories-use-cases.ts`, `skus-use-cases.ts`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to create SKUs with unique codes, optional normalized barcodes, integer Base UoM, optional metric weight/dimensions, and batch/expiry flags, edit mutable fields, softly deactivate or reactivate SKUs within active-SKU quotas, and hard-delete unused SKUs
> **So that** the warehouse product master stays accurate within Free-tier and Sandbox limits without corrupting inventory history.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task defines `CatalogUsagePort` (`noopCatalogUsageProvider` default) and repository port contracts in `src/modules/catalog/application/ports.ts`, and implements all `SKU Category` and `SKU` + thumbnail upload/compensation use cases (`US-01`, `US-02`, `US-03`).

## Inlined context

> **Chosen:** Option 1 (Pluggable `CatalogUsagePort` defaulting to `noopCatalogUsageProvider`). Live intra-module catalog references (`SKU Category -> SKU`, `SKU -> SKU Packaging`, `SKU -> Batch`, `Batch -> Batch Hold events`) are always queried directly inside `catalog`'s own PostgreSQL transaction, never through `CatalogUsagePort`.
>
> — `adr/0003, Decision outcome & Neutral consequences, abridged` · full text: [ADR-0003](../adr/0003-decouple-cross-module-usage-checks-via-pluggable-catalog-usage-port.md)

> On form submit, validate auth/role, size (`<= 2 MB`), magic-byte header (`JPEG`/`PNG`/`WebP`), and durable `pg_advisory_xact_lock` trailing-60s rate limit (`15/min`), upload to UploadThing *before* opening `withTransaction()`, persist the opaque key in PostgreSQL, and execute compensating `deleteObject()` if the DB transaction fails (new key) or after commit (superseded/removed key).
>
> — `adr/0004, Considered options, abridged` · full text: [ADR-0004](../adr/0004-upload-sku-thumbnails-on-submit-via-storage-port-with-compensating-cleanup.md)

> **Hard rule:** Acquire `lockWarehouseForUpdate(tx, warehouseId)` inside `withTransaction()` before counting active SKUs against `200` (Custom) / `500` (Sandbox) (`ADR-0005`); check `hasBinCanonicalAddressInTx` inside `tx` (`ADR-0002`); block inactive category assignment on create/reactivate/reassignment while letting already-assigned SKUs edit other fields (`AC-02`); block hard-delete of used SKUs (`AC-05`, `AC-11b`) and delete thumbnail on unused SKU removal (`AC-06`).
>
> — `adr/0005 & spec.md §5, abridged` · full text: [ADR-0005](../adr/0005-serialize-active-sku-quotas-with-warehouse-row-lock.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Uses T6 `CategoryRepository` & `SkuRepository` + T7 `UploadRateLimitRepository` interface contracts, plus `warehouses.lockWarehouseForUpdate` (`FOR UPDATE`) and `topology.hasBinCanonicalAddressInTx`.

— `sad.md §6, Critical flow 1 & US-01/US-02/US-03, abridged` · full text: [sad.md](../sad.md)

## API contract

Application operations backing: `createSkuCategory`, `updateSkuCategory`, `deactivateSkuCategory`, `reactivateSkuCategory`, `deleteSkuCategory`, `createSku`, `updateSku`, `deactivateSku`, `reactivateSku`, `deleteSku`.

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

### AC-06 (US-03) — happy
> **Given** an authorized WMS Operator / Dispatcher submits a SKU create or edit form in the active warehouse
> **When** the WMS Operator / Dispatcher attaches an optional single raster image (`JPEG`, `PNG`, or `WebP`, `≤ 2 MB`, verified via file header inspection) executed as part of the save submission prior to catalog persistence (outside transactional stock locks, with no pre-save upload before form submission), replaces an existing thumbnail, or removes a thumbnail
> **Then** the system associates the validated warehouse-scoped thumbnail key with the SKU, displays the thumbnail on desktop and mobile views, and triggers compensating cleanup of any superseded or removed external media object (as well as the newly uploaded media if the SKU save subsequently fails), leaving zero orphaned media when a user cancels or abandons an unsubmitted form.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-06b (US-03) — error
> **Given** an authorized WMS Operator / Dispatcher attempts to upload a SKU thumbnail
> **When** the file exceeds `2 MB`, uses a disallowed or spoofed format (including `SVG` or mismatched file header bytes), exceeds the upload rate limit (`15` uploads per trailing 60-second window per Account Holder), or an external media read transiently fails during catalog viewing
> **Then** the system blocks invalid or throttled uploads on save with a clear plain-language explanation (including wait seconds when rate-limited) without uploading to external storage or mutating the SKU, and renders a non-blocking fallback placeholder when an external thumbnail is temporarily unreachable.
>
> — `spec.md §5, AC-06b, verbatim` · full text: [spec.md](../spec.md)

### AC-11b (US-07) — cross-context
> **Given** a SKU has child `SKU Packaging` tiers or `Batch` records, or a SKU, SKU Packaging tier, or Partner is referenced by inventory balances, ledger entries, inbound ASNs, or outbound orders reported by the pluggable cross-module usage boundary (verified in Wave 3 via controlled test doubles until Steps 5–7 wire live inventory and document sources)
> **When** a WMS Operator / Dispatcher attempts to hard-delete that Partner or SKU, softly deactivate a referenced Partner (including one with open documents), or attempts to narrow a Partner's role type (removing `supplier` when referenced by inbound ASNs or removing `customer` when referenced by outbound orders)
> **Then** the system permits soft deactivation of the Partner while keeping existing open and historical documents traceable, blocks hard-deletion or incompatible role narrowing, names the blocking child or cross-module reference invariant (instructing the operator to remove unused `SKU Packaging` / `Batch` records first if no stock or documents exist, or to softly deactivate once referenced by stock or documents), and preserves historical traceability.
>
> — `spec.md §5, AC-11b, verbatim` · full text: [spec.md](../spec.md)

### AC-13 (US-01, US-02, US-03, US-04, US-05, US-06, US-07, US-08) — authorization
> **Given** an Account Holder lacks active membership in a target Custom Warehouse, or holds an active membership whose current selected role lacks privilege for the requested mutation (such as a `Picker / Storekeeper` attempting catalog edits, or a `WMS Operator / Dispatcher` attempting to place or lift a Batch Hold)
> **When** the caller attempts to read, search, or mutate any SKU Category, SKU, thumbnail, SKU Packaging, Batch, Batch Hold, or Partner
> **Then** the system re-verifies warehouse membership and active role on every operation, completely hides existence across non-member tenants, denies unauthorized role actions in plain language, and leaves all catalog, Batch Hold, and external media state unchanged.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Define `CatalogUsagePort`, `noopCatalogUsageProvider`, `UploadRateLimitPort`, `BinAddressLookupPort`, and repository ports in `src/modules/catalog/application/ports.ts`.
- [ ] Implement `createCategoriesUseCases` in `src/modules/catalog/application/categories-use-cases.ts` (create/rename/deactivate/reactivate/empty-delete + hide-existence/RBAC).
- [ ] Implement `createSkusUseCases` in `src/modules/catalog/application/skus-use-cases.ts` (outside-tx thumbnail inspection, rate limit, upload, inside-tx warehouse lock + quota + Bin lookup + inactive-category/post-use locks + barcode sync, compensating `deleteObject()`).
- [ ] Write unit tests in `src/modules/catalog/application/categories-skus.test.ts` including `CatalogUsagePort` & `StoragePort` doubles verifying `AC-01`–`AC-06b`, `AC-11b`, and `AC-13`.

## Edge cases

| Case | Behaviour |
|---|---|
| DB tx fails (quota / duplicate code / Bin collision) after thumbnail uploaded | Calls compensating `StoragePort.deleteObject(newKey)` and returns typed `AppError` (`AC-06`) |
| SKU edit changes non-category fields while keeping existing inactive `category_id` | Allowed (`AC-02`), whereas changing TO an inactive category or reactivating with inactive category is blocked |
| Hard-deleting a SKU that has unused `SKU Packaging` or `Batch` children (zero stock/docs) | Blocked naming child records invariant ("remove unused packaging/batches first") (`AC-11b`) |
| Reactivating a SKU when warehouse is at `200` (Custom) or `500` (Sandbox) active SKUs | Blocked under `lockWarehouseForUpdate` with `QUOTA_EXCEEDED` (`AC-05`) |

## Definition of Done

- [ ] `CatalogUsagePort`, `categories-use-cases.ts`, and `skus-use-cases.ts` implement all invariants and compensating thumbnail cleanup.
- [ ] Unit tests in `src/modules/catalog/application/categories-skus.test.ts` pass with test doubles cleanly.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
