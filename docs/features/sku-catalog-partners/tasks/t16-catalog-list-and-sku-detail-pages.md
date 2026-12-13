---
id: T16
title: "Build SCR-01 (Catalog & SKU List) and SCR-02 (SKU Detail & Sub-resources) pages"
layer: "ui"
deps: ["T3", "T5", "T12", "T13", "T14", "T15"]
blocks: ["T17"]
acs: ["AC-03", "AC-05", "AC-06b", "AC-10", "AC-11b", "AC-12", "AC-13"]
files_hint:
  - "src/modules/catalog/presentation/catalog-list-client.tsx"
  - "src/modules/catalog/presentation/sku-detail-client.tsx"
  - "src/modules/catalog/presentation/catalog-pages.test.tsx"
  - "src/modules/catalog/index.ts"
  - "src/app/[locale]/w/[warehouseId]/catalog/"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T16 — Build SCR-01 (Catalog & SKU List) and SCR-02 (SKU Detail & Sub-resources) pages

## Place in the sequence

- **Blocked by:** T3 — Topology/warehouses wiring, T5 — Shared primitives & i18n, T12 — Facade & Actions, T13 — SCR-03/04, T14 — SCR-05/06/07, T15 — `catalog/index.ts` · **Blocks:** T17 — PG integration & Playwright E2E · **Wave:** 7 (top-level catalog SSR pages & facade UI export completion).
- **Lane:** `catalog` UI pages + `src/modules/catalog/index.ts` (serialized after T15).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, filter, and search SKU Categories, SKUs, SKU Packaging barcodes, Batches, Batch Hold statuses, and Partners on mobile and desktop
> **So that** every floor and management role can verify product details and lot holds without accidental catalog edits.
>
> — `spec.md §4, US-08, verbatim` · full text: [spec.md](../spec.md)

This task builds the `force-dynamic` SSR `SCR-01` (`/[locale]/w/[warehouseId]/catalog`) and `SCR-02` (`/[locale]/w/[warehouseId]/catalog/[skuId]`) routes, their layout-matched `loading.tsx` skeletons, and their Client Islands composing `SCR-03`–`SCR-07` with role-gated actions.

## Inlined context

> - **SCR-01 (`/w/[warehouseId]/catalog`):** URL params `category_id`, `is_active`, `track_batches`, `is_held`, `search`, `after`, `before`, `limit`. States: `default` (active-SKU quota `200`/`500`, URL-synced `FilterBar`, `DataTable` desktop table / mobile stacked cards with `MediaThumbnail` non-blocking error fallback, role-gated `+ SKU` / `Categories`), `loading` (`PageSkeleton`), `empty (no skus)`, `empty (no filter match)`, `error (hide-existence 404)`, `error (load / invalid query)`, `error (media fallback)`, `success` (`Toast`).
> - **SCR-02 (`/w/[warehouseId]/catalog/[skuId]`):** Preserves `SCR-01` query string on back link. States: `default` (SKU metadata, `MediaThumbnail`, `SKU Packaging` table/cards, `Batches` table/cards, newest-first `Batch Hold` history, role-gated `Operator` vs `Supervisor` buttons + `ConfirmDialog` for deactivate/reactivate/delete), `loading`, `empty (no packaging / no batches)`, `error (hide-existence 404)`, `error (media fallback)`, `error (lifecycle conflict / quota / forbidden)`, `success` (surfaces persistent warning `ErrorAlert` when `placeBatchHold` returns `affected_active_allocations_count > 0` or `open_picking_tasks_count > 0`).
>
> — `screens.md §Screens, SCR-01 & SCR-02, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `src/app/` imports strictly from `@/modules/catalog` (`index.ts`); `export const dynamic = "force-dynamic"` (zero `use cache`); `CLS <= 0.1` via fixed `MediaThumbnail` boxes and `loading.tsx` skeletons; mobile (`< 768px`) touch targets `>= 44px`.
>
> — `AGENTS.md, spec.md §6 & adr/0001, abridged` · full text: [ADR-0001](../adr/0001-use-hybrid-ssr-and-server-actions-for-catalog-ui.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Reads server data via `@/modules/catalog` (`listSkus`, `listSkuCategories`, `getSkuDetail`) and invokes lifecycle confirm actions (`deactivateSkuAction`, `reactivateSkuAction`, `deleteSkuAction`, `deactivateSkuPackagingAction`, `reactivateSkuPackagingAction`, `deleteSkuPackagingAction`, `deleteBatchAction`).

— `contracts/openapi.yaml, operationIds listSkus, listSkuCategories, getSkuDetail, delete/deactivate/reactivate*, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-03 (US-02) — happy
> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse with remaining active-SKU quota
> **When** the WMS Operator / Dispatcher creates a SKU with a unique normalized code (trimmed uppercase ASCII alphanumeric/hyphen/underscore, 1–40 characters), a non-empty single-string display name, an integer Base UoM from the closed bilingual set (`piece`, `gram`, `kilogram`, `milliliter`, `liter`, `centimeter`, `meter`, `pair`, `set`), an optional unique warehouse barcode (trimmed uppercase printable ASCII with no internal whitespace, 1–64 characters preserving leading zeros; blank input treated as absent), an optional active SKU Category, optional positive metric weight (`kg`) and dimensions (`length`, `width`, `height` in `cm`, up to 2 decimal places), and `track_batches` / `requires_expiry` flags, or later edits mutable metadata (single-string display name, SKU Category, description, metric weight/dimensions, or optional barcode while unreferenced by stock or operational documents), softly deactivates/reactivates a SKU, or hard-deletes a strictly unused SKU (referenced by zero SKU Packaging tiers, zero Batches, zero stock/ledger entries, and zero operational documents)
> **Then** the system normalizes the SKU code and optional barcode, stores the SKU as active in that warehouse, confirms creation, persists mutable metadata updates, frees one active-SKU quota slot upon soft deactivation, and permanently removes a strictly unused SKU upon hard-deletion.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-05 (US-02) — domain invariant
> **Given** a Custom Warehouse has reached 200 active SKUs, a Sandbox Warehouse has reached 500 active SKUs, a SKU already has at least one SKU Packaging tier, Batch, stock balance, or operational document reference (checked live for catalog records and via the pluggable cross-module usage boundary defaulting to unused in Wave 3)
> **When** the WMS Operator / Dispatcher attempts to create or reactivate a SKU at the active-SKU cap (including under concurrent requests), attempts to deactivate a SKU that holds active stock or open document references, attempts to change `Base UoM` on a SKU referenced by any SKU Packaging tier, Batch, stock balance, or operational document, or attempts to change `track_batches` or `requires_expiry` on a SKU referenced by any Batch, stock balance, or operational document
> **Then** the system serializes quota checks per warehouse to guarantee zero active-SKU cap breaches (keeping Sandbox SKUs independent of Custom Warehouse Free-tier caps), blocks deactivation of stock- or document-bound SKUs, and blocks changing `Base UoM` (once any SKU Packaging, Batch, stock, or document reference exists) or `track_batches` / `requires_expiry` (once any Batch, stock, or document reference exists), instructing the operator to create a replacement SKU and deactivate the old one.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-06b (US-03) — error
> **Given** an authorized WMS Operator / Dispatcher attempts to upload a SKU thumbnail
> **When** the file exceeds `2 MB`, uses a disallowed or spoofed format (including `SVG` or mismatched file header bytes), exceeds the upload rate limit (`15` uploads per trailing 60-second window per Account Holder), or an external media read transiently fails during catalog viewing
> **Then** the system blocks invalid or throttled uploads on save with a clear plain-language explanation (including wait seconds when rate-limited) without uploading to external storage or mutating the SKU, and renders a non-blocking fallback placeholder when an external thumbnail is temporarily unreachable.
>
> — `spec.md §5, AC-06b, verbatim` · full text: [spec.md](../spec.md)

### AC-10 (US-06) — happy
> **Given** an authorized Warehouse Manager / Supervisor inspects an existing Batch in the active warehouse (regardless of whether the parent SKU is currently active or inactive)
> **When** the Warehouse Manager / Supervisor places a Batch Hold on an unheld Batch using a hold Reason Code (`Quality / Contamination Hold`, `Supplier Recall`, `Damaged / Compromised Lot`, `Expired / Near-Expiry Hold`, or `Other`) or lifts an existing Batch Hold using a release Reason Code (`Issue Resolved / Cleared`, `Re-inspection Passed`, `Hold Placed in Error`, or `Other`), with a mandatory explanation when `Other` is selected
> **Then** the system updates the Batch Hold state, appends an immutable hold-history record containing actor, timestamp, action, Reason Code, and explanation/note, blocks new outbound allocations for that Batch while keeping stock visible, and surfaces any active allocations or open picking counts reported by the cross-module usage boundary.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-11b (US-07) — cross-context
> **Given** a SKU has child `SKU Packaging` tiers or `Batch` records, or a SKU, SKU Packaging tier, or Partner is referenced by inventory balances, ledger entries, inbound ASNs, or outbound orders reported by the pluggable cross-module usage boundary (verified in Wave 3 via controlled test doubles until Steps 5–7 wire live inventory and document sources)
> **When** a WMS Operator / Dispatcher attempts to hard-delete that Partner or SKU, softly deactivate a referenced Partner (including one with open documents), or attempts to narrow a Partner's role type (removing `supplier` when referenced by inbound ASNs or removing `customer` when referenced by outbound orders)
> **Then** the system permits soft deactivation of the Partner while keeping existing open and historical documents traceable, blocks hard-deletion or incompatible role narrowing, names the blocking child or cross-module reference invariant (instructing the operator to remove unused `SKU Packaging` / `Batch` records first if no stock or documents exist, or to softly deactivate once referenced by stock or documents), and preserves historical traceability.
>
> — `spec.md §5, AC-11b, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Build `CatalogListClient` (`src/modules/catalog/presentation/catalog-list-client.tsx`) + search-params parser mounting `SCR-03` & `SCR-04` dialogs.
- [ ] Build `SkuDetailClient` (`src/modules/catalog/presentation/sku-detail-client.tsx`) mounting `SCR-03`, `SCR-05`, `SCR-06`, `SCR-07`, `ConfirmDialog`, newest-first hold history, and affected allocation banner.
- [ ] Export `CatalogListClient`, `SkuDetailClient`, and `parseCatalogDirectorySearchParams` in `src/modules/catalog/index.ts`.
- [ ] Build `src/app/[locale]/w/[warehouseId]/catalog/page.tsx`, `loading.tsx`, `[skuId]/page.tsx`, and `[skuId]/loading.tsx` (`force-dynamic`).
- [ ] Write component & page tests in `src/modules/catalog/presentation/catalog-pages.test.tsx`.

## Edge cases

| Case | Behaviour |
|---|---|
| `Supervisor` views `SCR-02` vs `WMS Operator` views `SCR-02` | `Supervisor` sees `Place/Lift Hold` (`SCR-07`) but zero SKU/Packaging/Batch edit/delete controls; `Operator` sees edit/add/delete controls but zero Batch Hold buttons (`AC-12`, `AC-13`) |
| `SCR-01` back-navigation from `SCR-02` | Preserves URL filter & search query string from `SCR-01` |
| `placeBatchHold` returns `affectedActiveAllocationsCount > 0` | Renders warning `ErrorAlert` on `SCR-02` showing impacted active allocation & open pick task counts (`AC-10`) |

## Definition of Done

- [ ] `SCR-01` and `SCR-02` SSR pages + client shells satisfy every state in `screens.md` with zero `use cache`.
- [ ] Tests in `src/modules/catalog/presentation/catalog-pages.test.tsx` pass cleanly.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
