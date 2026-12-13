---
id: T12
title: "Wire catalog service root, public facade, Zod schemas, Server Actions, and error mapping"
layer: "ports"
deps: ["T3", "T4", "T8", "T9", "T10", "T11"]
blocks: ["T13", "T14", "T15", "T16"]
acs: ["AC-04", "AC-06b", "AC-10b", "AC-12", "AC-13"]
files_hint:
  - "src/modules/catalog/service.ts"
  - "src/modules/catalog/index.ts"
  - "src/modules/catalog/presentation/schemas.ts"
  - "src/modules/catalog/presentation/actions.ts"
  - "src/modules/catalog/presentation/error-mapping.ts"
  - "src/modules/catalog/presentation/schemas-actions-error-mapping.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T12 — Wire catalog service root, public facade, Zod schemas, Server Actions, and error mapping

## Place in the sequence

- **Blocked by:** T3 — Topology Bin lookup/nav/bodySizeLimit, T4 — StoragePort, T8–T11 — All application use cases · **Blocks:** T13 — SKU/Categories dialogs, T14 — Packaging/Batch/Hold dialogs, T15 — Partners page & dialog, T16 — Catalog & SKU Detail pages · **Wave:** 5 (module composition & presentation ports).
- **Lane:** Own lane (`service.ts`, `index.ts`, `presentation/schemas.ts`, `actions.ts`, `error-mapping.ts`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, filter, and search SKU Categories, SKUs, SKU Packaging barcodes, Batches, Batch Hold statuses, and Partners on mobile and desktop
> **So that** every floor and management role can verify product details and lot holds without accidental catalog edits.
>
> — `spec.md §4, US-08, verbatim` · full text: [spec.md](../spec.md)

This task composes the `catalog` module (`service.ts` + `index.ts` facade with `setCatalogUsageProvider()` and `withCatalogAuditLog`) and exposes validated `"use server"` actions (`FormData` for `createSku` / `updateSku`, typed DTOs for all other operations) plus localized `error-mapping.ts`.

## Inlined context

> `service.ts` (Composition root: `buildDefaultCatalogPorts()`, `setCatalogUsageProvider()`), `index.ts` (Single public facade), `presentation/actions.ts` (`"use server"` actions: Zod + `FormData` + auth/role + `revalidatePath`), `presentation/error-mapping.ts` (`AppError -> localized i18n message keys`).
>
> — `sad.md §5, Building block view, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Re-verify `auth.requireAuth()` and `warehouses.requireWarehouseContext` on every Server Action call (`AC-13`); wire `topology.hasBinCanonicalAddressInTx`, `warehouses.lockWarehouseForUpdate`, and `StoragePort` (`UploadThingAdapter`) in `buildDefaultCatalogPorts()`; return sanitized `AppError` translations without raw SQL or internal error leakage (`spec.md` §6).
>
> — `sad.md §8 & adr/0001, abridged` · full text: [ADR-0001](../adr/0001-use-hybrid-ssr-and-server-actions-for-catalog-ui.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([openapi.yaml](../contracts/openapi.yaml) · [sad.md](../sad.md) · [spec.md](../spec.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Wires service methods and Server Actions for all 29 OpenAPI operations:
- Categories: `listSkuCategories`, `createSkuCategory`, `updateSkuCategory`, `deactivateSkuCategory`, `reactivateSkuCategory`, `deleteSkuCategory`
- SKUs & Packaging: `listSkus`, `getSkuDetail`, `createSku` (`FormData` + `thumbnail` file), `updateSku` (`FormData` + `thumbnail` + `remove_thumbnail`), `deactivateSku`, `reactivateSku`, `deleteSku`, `createSkuPackaging`, `updateSkuPackaging`, `deactivateSkuPackaging`, `reactivateSkuPackaging`, `deleteSkuPackaging`
- Batches & Holds: `createBatch`, `updateBatchDates`, `deleteBatch`, `placeBatchHold`, `releaseBatchHold`
- Partners: `listPartners`, `createPartner`, `updatePartner`, `deactivatePartner`, `reactivatePartner`, `deletePartner`

— `contracts/openapi.yaml §paths, all 29 catalog & partners operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-04 (US-02) — error
> **Given** an authorized WMS Operator / Dispatcher is creating or editing a SKU in the active warehouse
> **When** the WMS Operator / Dispatcher submits a blank or malformed SKU code, an unsupported Base UoM value outside the closed catalog set, a SKU code colliding with any existing active or inactive SKU in that warehouse, a malformed barcode (non-ASCII, containing internal whitespace, or exceeding 64 characters), a barcode colliding with any active or inactive SKU or SKU Packaging barcode or matching any existing active or inactive Bin canonical address or 5-segment Bin address syntax in that warehouse, `requires_expiry` enabled while `track_batches` is disabled, or a non-positive or over-precision (> 2 decimal places) weight or dimension value
> **Then** the system blocks the save without mutating catalog records and identifies clearly which validation rule failed.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-06b (US-03) — error
> **Given** an authorized WMS Operator / Dispatcher attempts to upload a SKU thumbnail
> **When** the file exceeds `2 MB`, uses a disallowed or spoofed format (including `SVG` or mismatched file header bytes), exceeds the upload rate limit (`15` uploads per trailing 60-second window per Account Holder), or an external media read transiently fails during catalog viewing
> **Then** the system blocks invalid or throttled uploads on save with a clear plain-language explanation (including wait seconds when rate-limited) without uploading to external storage or mutating the SKU, and renders a non-blocking fallback placeholder when an external thumbnail is temporarily unreachable.
>
> — `spec.md §5, AC-06b, verbatim` · full text: [spec.md](../spec.md)

### AC-10b (US-06) — error
> **Given** an authorized Warehouse Manager / Supervisor attempts to change a Batch Hold state
> **When** the Batch is already in the requested hold state, or the Reason Code or required `Other` explanation is missing or blank
> **Then** the system blocks the action without appending a history record and explains in plain language that the Batch is already in that state or that a valid Reason Code and explanation are required.
>
> — `spec.md §5, AC-10b, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Implement `src/modules/catalog/service.ts` composing all repositories, `warehouses`, `topology.hasBinCanonicalAddressInTx`, `StoragePort`, `setCatalogUsageProvider()`, and `withCatalogAuditLog`.
- [ ] Implement Zod 4 input/query schemas in `src/modules/catalog/presentation/schemas.ts` (including action-scoped Batch Hold vs Release Reason Codes and `FormData` parsing).
- [ ] Implement `"use server"` actions in `src/modules/catalog/presentation/actions.ts` (`createSkuAction`, `updateSkuAction`, etc.) calling `auth` + `revalidatePath(..., "layout")`.
- [ ] Implement `resolveCatalogError` in `src/modules/catalog/presentation/error-mapping.ts` mapping all `catalog.*` error reasons (including `retry_after_seconds` interpolation for rate limits) to `messages/{uk,en}.json`.
- [ ] Export service functions, domain types, and `resolveCatalogError` on `src/modules/catalog/index.ts`.
- [ ] Write unit tests in `src/modules/catalog/presentation/schemas-actions-error-mapping.test.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| `placeBatchHold` Zod schema receives a release `reason_code` (`issue_resolved_cleared`) | Rejected immediately by Zod (`AC-10b`) before reaching application/DB layer |
| `createSkuAction` receives empty `File` (`size === 0`) from HTML `<input type="file">` | Treated as absent (`thumbnailBytes: null`), never triggering rate limit or UploadThing (`AC-06`) |
| `RATE_LIMITED` error mapped by `error-mapping.ts` | Formats localized wait seconds cleanly from `details.retryAfterSeconds` (`AC-06b`) |

## Definition of Done

- [ ] `service.ts`, `index.ts`, `schemas.ts`, `actions.ts`, and `error-mapping.ts` cover all 29 catalog & partners operations cleanly.
- [ ] Unit tests in `src/modules/catalog/presentation/schemas-actions-error-mapping.test.ts` pass cleanly.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
