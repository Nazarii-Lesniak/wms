---
id: T17
title: "Add PostgreSQL 18 concurrency/security integration tests and desktop + mobile Playwright E2E suite"
layer: "tests"
deps: ["T1", "T15", "T16"]
blocks: []
acs: ["AC-02", "AC-04", "AC-05", "AC-06", "AC-06b", "AC-08", "AC-09b", "AC-10", "AC-11b", "AC-12", "AC-13"]
files_hint:
  - "src/modules/catalog/catalog.integration.test.ts"
  - "tests/e2e/sku-catalog-partners.spec.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T17 — Add PostgreSQL 18 concurrency/security integration tests and desktop + mobile Playwright E2E suite

## Place in the sequence

- **Blocked by:** T1 — Promote SQL migrations & Drizzle schema, T15 — Partners UI, T16 — Catalog & SKU Detail UI · **Blocks:** None (final verification task before `/sdd:review`). · **Wave:** 8 (end-to-end & concurrency verification).
- **Lane:** Own lane (`src/modules/catalog/catalog.integration.test.ts`, `tests/e2e/sku-catalog-partners.spec.ts`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, filter, and search SKU Categories, SKUs, SKU Packaging barcodes, Batches, Batch Hold statuses, and Partners on mobile and desktop
> **So that** every floor and management role can verify product details and lot holds without accidental catalog edits.
>
> — `spec.md §4, US-08, verbatim` · full text: [spec.md](../spec.md)

This task implements PostgreSQL 18 concurrency/security/media-compensation integration tests and desktop + Pixel 7 mobile Playwright E2E tests verifying `QG-1`, `QG-2`, and `QG-3`.

## Inlined context

> - **QG-1 (Data integrity & concurrency safety):** `0` active-SKU quota breaches (`> 200` on Free Custom Warehouse or `> 500` on Sandbox Warehouse), `0` duplicate codes/barcodes/batch keys under concurrent writes, and `0` post-use conversion or tracking-flag mutations (`Promise.all` bursts + `CatalogUsagePort` test doubles).
> - **QG-2 (Tenant isolation & upload security):** Hide-existence denials on non-member probes; role-split denials; invalid (`SVG`/spoofed/`> 2 MB`) and throttled (`16th` trailing-60s upload across warehouses) uploads blocked before UploadThing; `0` orphaned media keys on failed DB saves or unused SKU deletions.
> - **QG-3 (Interactive latency & responsive parity):** `CLS <= 0.1` and touch targets `>= 44px` on mobile (`< 768px`), plus end-to-end desktop + mobile Pixel 7 flows in `uk` (default) and `en`.
>
> — `sad.md §10, QG-1, QG-2 & QG-3, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Use synthetic `example.test` emails only in test fixtures (`data-model.md §Test fixtures`); inspect numeric `response.status` (never `response.statusText`); never assume local Windows sandbox has live Docker PG without guarding on `DATABASE_URL`.
>
> — `data-model.md & AGENTS.md, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [screens.md](../screens.md)) and follow it. Do not guess.

## Data delta

No DB changes (uses `buildTestSkuCategory`, `buildTestSku`, `buildTestSkuPackaging`, `buildTestBatch`, `buildTestBatchHoldEvent`, `buildTestPartner`, and `buildTestCatalogUsageProvider` helpers).

— `data-model.md §Test fixtures, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Tests all 29 catalog & partners operations end-to-end via service/Server Action boundaries and UI flows (`SCR-01`–`SCR-09`).

— `contracts/openapi.yaml & screens.md, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-02 (US-01) — domain invariant
> **Given** a SKU Category name is blank or matches an existing active or inactive SKU Category (trimmed, case-insensitively) in the active warehouse, a SKU Category is referenced by at least one active or inactive SKU, or a SKU Category is inactive
> **When** the WMS Operator / Dispatcher attempts to create or rename a SKU Category to a blank or colliding name, attempts to delete a SKU Category referenced by any SKU, or attempts to assign a new, reactivated, or edited SKU to an inactive SKU Category (other than keeping an existing SKU's already-assigned inactive category unchanged while editing other fields)
> **Then** the system blocks the action and explains in plain language that SKU Category names must be non-empty and unique (case-insensitively across active and inactive categories), referenced categories cannot be deleted until SKUs are reassigned, and inactive SKU Categories cannot accept new assignments or reactivations (while allowing edits to other fields or reassignment to an active category on already-assigned SKUs).
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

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

### AC-08 (US-04) — domain invariant
> **Given** an authorized WMS Operator / Dispatcher manages SKU Packaging for a SKU
> **When** the WMS Operator / Dispatcher attempts to add a new SKU Packaging tier to an inactive SKU, submits a non-integer or `< 2` conversion multiplier, submits a blank or case-insensitively colliding packaging tier name (across active or inactive tiers on the same SKU), submits a malformed barcode (non-ASCII, internal whitespace, or exceeding 64 characters), submits a barcode colliding with any active or inactive SKU or SKU Packaging barcode or matching any active or inactive Bin canonical address or 5-segment Bin address syntax in the warehouse, or attempts to change the conversion multiplier or hard-delete a SKU Packaging tier already referenced by stock or operational documents (evaluated via the cross-module usage boundary)
> **Then** the system blocks the action and explains plainly that new tiers require an active SKU, packaging multipliers must be integers `≥ 2`, warehouse barcodes must be unique, and conversion multipliers on referenced tiers are immutable (instructing the operator to deactivate the tier and add a new packaging tier instead).
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09b (US-05) — error
> **Given** an authorized WMS Operator / Dispatcher attempts to register, edit, or delete a Batch
> **When** the target SKU is inactive during new Batch creation or has `track_batches` disabled, the SKU has `requires_expiry` enabled and `expiry_date` is omitted, `expiry_date` is earlier than the provided manufacturing date, the batch number is blank or violates the 1–64 character uppercase ASCII lot format (no internal whitespace or unsupported characters), the normalized batch number matches any existing Batch (including case or outer whitespace variants) for that SKU in the warehouse, or the operator attempts to modify the batch number, edit dates, or hard-delete a Batch that already has stock, document references, or any Batch Hold history
> **Then** the system blocks the action without mutating or silently overwriting existing Batch data and explains the exact validation, duplicate-lot conflict, or post-use immutability invariant in plain language.
>
> — `spec.md §5, AC-09b, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Write `src/modules/catalog/catalog.integration.test.ts` testing concurrent `Promise.all` SKU quota (`200`/`500`) against PostgreSQL 18, concurrent cross-entity barcode collisions + topology Bin address collision (`ADR-0002`), 16th trailing-60s thumbnail upload throttling (`ADR-0004`), compensating cleanup (`0` leaked keys), `CatalogUsagePort` doubles (`AC-05`, `AC-08`, `AC-10`, `AC-11b`), and cross-tenant hide-existence / role-split RBAC.
- [ ] Write `tests/e2e/sku-catalog-partners.spec.ts` running across `desktop-chromium` and `mobile-chromium` (`Pixel 7`) verifying `uk` (default) + `en` flows: Categories, SKU + submit-time thumbnail upload + post-use field locks, SKU Packaging, Batch register + Supervisor Batch Hold/release, Partners directory, read-only role control hiding, `CLS <= 0.1`, and `>= 44px` mobile hit targets.
- [ ] Run full CI gate (`pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e`, `pnpm build`).

## Edge cases

| Case | Behaviour |
|---|---|
| 10 parallel `createSku` calls when 195 active SKUs exist on Custom Warehouse | Exactly 5 commit (`200` total) and 5 return `QUOTA_EXCEEDED` (`0` cap breaches, `0` leaked thumbnails) |
| External `<img>` returns HTTP 500 during catalog E2E browse | `MediaThumbnail` swaps to non-blocking fallback placeholder with `CLS <= 0.1` (`AC-06b`) |
| `Picker` or `Operator` navigates to catalog/detail on mobile | Read-only controls hidden per role matrix; touch targets `>= 44px` (`AC-12`, `AC-13`) |

## Definition of Done

- [ ] PG 18 concurrency/security integration tests and desktop + mobile Pixel 7 Playwright E2E tests pass.
- [ ] `CLS <= 0.1`, mobile touch targets `>= 44px`, and bilingual `uk`/`en` parity verified.
- [ ] Full gate (`pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e`, `pnpm build`) passes cleanly.
