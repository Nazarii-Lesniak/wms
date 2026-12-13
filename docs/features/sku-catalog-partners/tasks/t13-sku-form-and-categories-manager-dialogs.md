---
id: T13
title: "Build SCR-03 (SKU Create/Edit Form) and SCR-04 (SKU Categories Manager) dialogs"
layer: "ui"
deps: ["T5", "T12"]
blocks: ["T16"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-06b"]
files_hint:
  - "src/modules/catalog/presentation/sku-form-dialog.tsx"
  - "src/modules/catalog/presentation/categories-manager-dialog.tsx"
  - "src/modules/catalog/presentation/catalog-dialogs.test.tsx"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T13 — Build SCR-03 (SKU Create/Edit Form) and SCR-04 (SKU Categories Manager) dialogs

## Place in the sequence

- **Blocked by:** T5 — 3 shared UI primitives & bilingual microcopy, T12 — Catalog facade, Zod & Server Actions · **Blocks:** T16 — SCR-01 & SCR-02 pages · **Wave:** 6 (parallel UI dialogs — runs alongside T14 and T15).
- **Lane:** Own lane (`sku-form-dialog.tsx`, `categories-manager-dialog.tsx`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to upload, replace, or remove a single optional raster thumbnail (≤ 2 MB) for a SKU outside inventory locks
> **So that** warehouse floor staff can visually confirm products on mobile and desktop screens without risking storage exhaustion or workspace security.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task builds the `SCR-03` (SKU Create / Edit Form with submit-time thumbnail replace/remove and post-use field locks) and `SCR-04` (SKU Categories Manager) Client Island dialogs, matching every declared state in `screens.md`.

## Inlined context

> - **SCR-03 (SKU Create / Edit Form):** Modal dialog (desktop) / bottom-sheet dialog (mobile `< 768px`). States: `default (create)` (`sku_code`, `name`, `category_id` active only, `description`, `base_uom`, `barcode`, metric dims, `CheckboxField` for `track_batches` & dependent `requires_expiry`, `ImageUploadField`), `default (edit — post-use locks)` (`sku_code` read-only; `base_uom` locked when used by packaging/batches/stock/docs; `track_batches`/`requires_expiry` locked when used by batches/stock/docs; `barcode` locked when used by stock/docs; retains existing inactive category), `loading` (`Button` pending), `validation` (`400 VALIDATION_ERROR`), `error (conflict)` (`409 CONFLICT`), `error (quota)` (`422 QUOTA_EXCEEDED`), `error (rate-limited)` (`429 RATE_LIMITED` showing `retry_after_seconds`), `error (forbidden / internal)`, `success`. Reuses: `FormDialog`, `TextField`, `SelectField`, `TextAreaField`, `CheckboxField`, `ImageUploadField`, `MediaThumbnail`, `ErrorAlert`, `Button`.
> - **SCR-04 (SKU Categories Manager):** Modal / bottom-sheet dialog. States: `default` (list active + inactive `StatusBadge` + `sku_count`, inline create/rename, `Deactivate` / `Reactivate` / `Delete`), `loading`, `empty`, `validation`, `error (conflict / forbidden)`, `success`. Reuses: `FormDialog`, `TextField`, `DataTable`, `StatusBadge`, `EmptyState`, `ErrorAlert`, `Button`.
>
> — `screens.md §Screens, SCR-03 & SCR-04, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Zero pre-save thumbnail upload before form submit (`AC-06`); mobile touch targets `>= 44px` (`min-h-11`); compose only existing `src/shared/ui/` primitives (`FormDialog`, `TextField`, `SelectField`, `TextAreaField`, `DataTable`, `StatusBadge`, `EmptyState`, `ErrorAlert`, `Button`) plus T5's `MediaThumbnail`, `ImageUploadField`, and `CheckboxField`.
>
> — `spec.md §6 & docs/design-system.md, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Invokes Server Actions from T12: `createSkuAction`, `updateSkuAction` (`FormData`), `createSkuCategoryAction`, `updateSkuCategoryAction`, `deactivateSkuCategoryAction`, `reactivateSkuCategoryAction`, `deleteSkuCategoryAction`.

— `contracts/openapi.yaml, operationIds createSku, updateSku, *SkuCategory*, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

## Checklist

- [ ] Build `SkuFormDialog` (`src/modules/catalog/presentation/sku-form-dialog.tsx`) covering `SCR-03` create, edit with post-use locks, dependent `requires_expiry` checkbox, `FormData` submission (`thumbnail`, `remove_thumbnail`), and localized field/quota/rate-limit error summaries.
- [ ] Build `CategoriesManagerDialog` (`src/modules/catalog/presentation/categories-manager-dialog.tsx`) covering `SCR-04` inline create/rename, active/inactive status toggle, empty-category delete, and `sku_count` display.
- [ ] Write component unit tests in `src/modules/catalog/presentation/catalog-dialogs.test.tsx`.

## Edge cases

| Case | Behaviour |
|---|---|
| User selects file then clicks Cancel on `SCR-03` | Zero upload Server Actions run; selected file preview is discarded (`AC-06`) |
| Existing SKU has an inactive assigned `category_id` during edit | Select preserves that inactive option unless reassigned to an active category (`AC-02`) |
| User unchecks `track_batches` while `requires_expiry` was checked | Automatically clears and disables `requires_expiry` (`AC-04`) |

## Definition of Done

- [ ] `SCR-03` and `SCR-04` Client Islands implement every `screens.md` state and pass `catalog-dialogs.test.tsx`.
- [ ] All interactive controls meet `min-h-11` (`>= 44px`) on mobile and reuse `src/shared/ui/`.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
