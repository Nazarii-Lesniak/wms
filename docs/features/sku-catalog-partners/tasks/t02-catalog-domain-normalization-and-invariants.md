---
id: T2
title: "Implement catalog domain normalization, capabilities, invariants, and error helpers"
layer: "domain"
deps: []
blocks: ["T6", "T7", "T8", "T9", "T10", "T11"]
acs: ["AC-01", "AC-02", "AC-04", "AC-08", "AC-09b", "AC-10b", "AC-11c", "AC-12", "AC-13"]
files_hint:
  - "src/modules/catalog/domain/"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T2 — Implement catalog domain normalization, capabilities, invariants, and error helpers

## Place in the sequence

- **Blocked by:** None · **Blocks:** T6 — Repositories, T7 — Batch/Partner/RateLimit repositories, T8 — Category/SKU/Thumbnail use cases, T9 — Packaging use cases, T10 — Batch & Hold use cases, T11 — Partners & Queries · **Wave:** 1 (pure domain — starts in parallel with T1, T3, T4, T5).
- **Lane:** Own lane (`src/modules/catalog/domain/`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to create SKUs with unique codes, optional normalized barcodes, integer Base UoM, optional metric weight/dimensions, and batch/expiry flags, edit mutable fields, softly deactivate or reactivate SKUs within active-SKU quotas, and hard-delete unused SKUs
> **So that** the warehouse product master stays accurate within Free-tier and Sandbox limits without corrupting inventory history.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task implements the pure-TypeScript domain rules for normalization, 5-segment Bin syntax guards, dual-role vs 9-role capabilities, closed `Base UoM` and `Reason Code` sets, metric/date/multiplier invariants, active-SKU quota caps (`200`/`500`), and typed domain error helpers.

## Inlined context

> `normalization.ts` (SKU code, barcode, batch_number, partner code, 5-segment Bin syntax guard), `capabilities.ts` (Operator write, Supervisor hold, 9-role read), `invariants.ts` (closed Base UoM set, Reason Codes, multiplier >= 2, post-use locks, quotas), `errors.ts` (catalog domain error helpers & quota constants 200/500).
>
> — `sad.md §5, Building block view, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Domain layer must stay framework-free pure TypeScript (`react`, `react-dom`, `next`, `drizzle-orm`, and `@/shared/db/*` forbidden by `biome.json`); `APP_ERROR_CODES` use `VALIDATION_ERROR`, `QUOTA_EXCEEDED`, `CONFLICT`, `FORBIDDEN`, `NOT_FOUND`, `RATE_LIMITED`, with `catalog.<reason>` details; barcodes matching `^[A-Z0-9]{2,8}-[A-Z0-9]{1,4}-[A-Z0-9]{1,4}-(?:[1-9][0-9]?)-[A-Z0-9]{1,4}$` must be rejected by pure-domain syntax validation (`ADR-0002`).
>
> — `biome.json & adr/0002, abridged` · full text: [ADR-0002](../adr/0002-enforce-warehouse-barcode-uniqueness-via-registry-and-topology-facade.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal pure-domain exports: `BASE_UOM_VALUES`, `BATCH_HOLD_REASON_CODES`, `BATCH_RELEASE_REASON_CODES`, `PARTNER_ROLE_TYPES`, `CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT = 200`, `SANDBOX_WAREHOUSE_ACTIVE_SKU_LIMIT = 500`, normalizers, `matchesBinAddressSyntax`, `canWriteCatalog`, `canManageBatchHold`, `canReadCatalog`.

— `contracts/openapi.yaml §components.schemas enums, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

### AC-04 (US-02) — error
> **Given** an authorized WMS Operator / Dispatcher is creating or editing a SKU in the active warehouse
> **When** the WMS Operator / Dispatcher submits a blank or malformed SKU code, an unsupported Base UoM value outside the closed catalog set, a SKU code colliding with any existing active or inactive SKU in that warehouse, a malformed barcode (non-ASCII, containing internal whitespace, or exceeding 64 characters), a barcode colliding with any active or inactive SKU or SKU Packaging barcode or matching any existing active or inactive Bin canonical address or 5-segment Bin address syntax in that warehouse, `requires_expiry` enabled while `track_batches` is disabled, or a non-positive or over-precision (> 2 decimal places) weight or dimension value
> **Then** the system blocks the save without mutating catalog records and identifies clearly which validation rule failed.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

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

### AC-10b (US-06) — error
> **Given** an authorized Warehouse Manager / Supervisor attempts to change a Batch Hold state
> **When** the Batch is already in the requested hold state, or the Reason Code or required `Other` explanation is missing or blank
> **Then** the system blocks the action without appending a history record and explains in plain language that the Batch is already in that state or that a valid Reason Code and explanation are required.
>
> — `spec.md §5, AC-10b, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Implement `src/modules/catalog/domain/normalization.ts` (trimmed case-preserving names, uppercase codes, leading-zero-preserving barcodes, blank->null optional barcode/email, 5-segment Bin syntax guard, 2-decimal metric validation, date validation).
- [ ] Implement `src/modules/catalog/domain/capabilities.ts` (9-role read parity, `wms_operator` write, `warehouse_manager` Batch Hold).
- [ ] Implement `src/modules/catalog/domain/invariants.ts` (closed 9-value `Base UoM`, 5 hold / 4 release `Reason Code` unions + mandatory `other` note `<= 500`, multiplier integer `>= 2`, quota limits `200`/`500`, post-use immutability checks).
- [ ] Implement `src/modules/catalog/domain/errors.ts` and `src/modules/catalog/domain/index.ts`.
- [ ] Write thorough pure unit tests in `src/modules/catalog/domain/*.test.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| Leading zeros in barcode `" 004820123a "` | Normalized to `"004820123A"`, preserving leading zeros; blank/whitespace becomes `null` |
| Barcode matching 5-segment Bin syntax `" stg-01-02-1-a "` | Normalized then rejected with `catalog.barcode_bin_collision` |
| Metric weight `"1.234"` or `"0"` | Rejected with field-level `VALIDATION_ERROR` (> 2 decimals or non-positive) |
| `reason_code = "other"` with whitespace-only note | Rejected as blank required explanation (`catalog.other_reason_note_required`) |

## Definition of Done

- [ ] Pure unit tests in `src/modules/catalog/domain/*.test.ts` pass for normalization, 5-segment Bin syntax guard, capabilities, UoM/Reason Code sets, metric/date invariants, and quota helpers.
- [ ] Zero forbidden imports (`react`, `next`, `drizzle-orm`, `@/shared/db/*`) in `src/modules/catalog/domain/`.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
