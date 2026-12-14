---
status: approved
feature_size: "M"
tool: "code"
updated_at: "2026-12-13"
---

# Screens — sku-catalog-partners

> The canonical **screen manifest** — every screen in every state — produced by `screens` (between
> `api` and `tasks`) and read by `tasks` (each `ui` task cites SCR ids + states), `implement`
> (builds the screen to the declared states) and `review` (the built screen must match this).
> Downstream stages reference **only this manifest** — never the raw Figma / `.pen` file.

## Source

- **Tool:** code (from `docs/design-system.md`)
- **File:** inline wireframes below

## Screens

### SCR-01 — Catalog & SKU List

- **Route:** `/[locale]/w/[warehouseId]/catalog` (URL query params: `category_id`, `is_active`, `track_batches`, `is_held`, `search`, `after`, `before`, `limit`)
- **Sources:** `spec.md` AC-01, AC-03, AC-05, AC-06, AC-06b, AC-12, AC-13; `sad.md` §4 (`ADR-0001`), §6 `US-08`; `ux-flows.md` `SCR-01`; `openapi.yaml` `listSkus`, `listSkuCategories`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Active member (any of 9 roles) opens catalog with ≥1 matching SKU; shows active-SKU quota summary (`200` Custom / `500` Sandbox), URL-synced `FilterBar` (`search` by SKU code, name, normalized SKU/packaging barcode, or batch number + `category_id`, `is_active`, `track_batches`, `is_held`), `DataTable` with `NEW: MediaThumbnail`, `Base UoM`, packaging count, held-batch badge, and role-gated actions (`+ SKU`, `Manage Categories` visible only to `WMS Operator / Dispatcher`, hidden for read-only roles) (AC-12, AC-13) | `LocaleLayout`, `BaseCursorSurface`, `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `DataTable`, `NEW: MediaThumbnail`, `StatusBadge`, `Button` | wireframe below (`SCR-01 default`) |
| loading | Initial SSR navigation or URL filter/search round-trip (`loading.tsx` / Suspense) keeping `CLS <= 0.1` | `LocaleLayout`, `WorkspaceShell`, `PageSkeleton` (`table` / `shell`) | wireframe below (`SCR-01 default` — skeleton) |
| empty (no skus) | Warehouse has 0 SKUs and no active filters (`items: []`) (AC-12) | `WorkspaceShell`, `EmptyState` (with `Create SKU` CTA for `WMS Operator / Dispatcher`; read-only hint for other roles) | wireframe below (`SCR-01 empty / no-match`) |
| empty (no filter match) | Active search/filter query matches 0 SKUs (`items: []` with active URL params) (AC-12) | `WorkspaceShell`, `FilterBar`, `EmptyState` (`Reset filters` CTA) | wireframe below (`SCR-01 empty / no-match`) |
| error (hide-existence 404) | `404 NOT_FOUND` (`catalog.resource_not_found`) — caller lacks active membership in target warehouse (AC-13) | `LocaleLayout`, `ErrorAlert` (non-disclosing denial / redirect without revealing tenant existence) | wireframe below (`SCR-01 error`) |
| error (load / invalid query) | `400 VALIDATION_ERROR` (malformed filter param) or `500 INTERNAL_ERROR` | `WorkspaceShell`, `ErrorAlert` (error + retry / reset filters CTA) | wireframe below (`SCR-01 error`) |
| error (media fallback) | External thumbnail URL transiently unreachable on view (`AC-06b`) | `NEW: MediaThumbnail` (`onError` non-blocking fallback placeholder preserving `CLS <= 0.1`) | wireframe below (`SCR-01 default` — thumb placeholder) |
| success | Returned after mutation from `SCR-02`, `SCR-03`, or `SCR-04` with confirmation `Toast` and refreshed quota counter | `WorkspaceShell`, `Toast` (success), `DataTable` | wireframe below (`SCR-01 default`) |

```text
+-------------------------------------------------------------------------+
| SCR-01 default — Desktop (>=1024px) inside WorkspaceShell               |
| Catalog   [Active SKUs: 14 / 200]   [Categories*] [+ Create SKU*]       |
| (opt) [Toast: SKU-001 created successfully]                             |
|-------------------------------------------------------------------------|
| FilterBar: [Search code/name/barcode/batch...] [Category v] [Active v]  |
|            [Batches v] [Held v] [Reset]                                 |
|-------------------------------------------------------------------------|
| DataTable (sticky header, tabular-nums):                                |
| Thumb | Code    | Name        | Category  | UoM   | Pack | Hold | Act |
| [img] | SKU-001 | Test Widget | Dry Goods | piece |  2   | None | View|
| [ph ] | SKU-002 | Cocoa 1kg   | Dry Goods | kg    |  1   | Held!| View|
| (* Categories & Create SKU controls hidden for non-Operator roles)      |
+-------------------------------------------------------------------------+

+-------------------------------------------+
| SCR-01 default — Mobile (<768px)          |
| Catalog           [Active: 14 / 200]      |
| [Categories*] [+ SKU*] (44px+ touch)      |
| [Search code/barcode...    ] [Filters (1)]|
|-------------------------------------------|
| +---------------------------------------+ |
| | [img] SKU-001 · Test Widget  [Active] | |
| | Cat: Dry Goods · piece · 2 pkg tiers  | |
| | Barcode: 4820000000017 · [0 Held]     | |
| | [Open Detail (44px+)]                 | |
| +---------------------------------------+ |
+-------------------------------------------+

+-------------------------------------------+
| SCR-01 empty / no-match                   |
| [EmptyState: No SKUs match your filters]  |
| Try clearing filters or create a new SKU. |
| [          Reset filters (44px+)        ] |
+-------------------------------------------+

+-------------------------------------------+
| SCR-01 error                              |
| ! [ErrorAlert: Resource not found /       |
|    Unable to load catalog]                |
| [            Retry / Go back            ] |
+-------------------------------------------+
```

### SCR-02 — SKU Detail & Sub-resources

- **Route:** `/[locale]/w/[warehouseId]/catalog/[skuId]` (preserves `SCR-01` query string on back-navigation link)
- **Sources:** `spec.md` AC-03, AC-05, AC-06, AC-06b, AC-07, AC-08, AC-09, AC-09b, AC-10, AC-11b, AC-12, AC-13; `sad.md` §6 `US-02/03`, `US-04`, `US-05`, `US-06`, `US-08`; `ux-flows.md` `SCR-02`; `openapi.yaml` `getSkuDetail`, `deactivateSku`, `reactivateSku`, `deleteSku`, `deactivateSkuPackaging`, `reactivateSkuPackaging`, `deleteSkuPackaging`, `deleteBatch`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Active member (any of 9 roles) inspects SKU metadata, `NEW: MediaThumbnail`, `Base UoM`, barcode, metric dims, tracking flags, `SKU Packaging` tiers table/cards, `Batches` table/cards, and newest-first `Batch Hold` history; role-gated buttons (`Edit*`, `Deactivate/Reactivate*`, `Delete*`, `+ Packaging*`, `+ Batch*` for `Operator`; `Place/Lift Hold**` for `Supervisor`; all mutation buttons hidden for read-only roles) + `ConfirmDialog` for lifecycle/delete actions (AC-12, AC-13) | `LocaleLayout`, `BaseCursorSurface`, `WorkspaceShell`, `ActiveCartBanner`, `NEW: MediaThumbnail`, `StatusBadge`, `DataTable`, `Button`, `ConfirmDialog` | wireframe below (`SCR-02 default`) |
| loading | Initial SSR load (`loading.tsx` / Suspense) keeping `CLS <= 0.1`; `Button` pending inside `ConfirmDialog` | `LocaleLayout`, `WorkspaceShell`, `PageSkeleton` (`card` / `table`), `ConfirmDialog`, `Button` (pending) | wireframe below (`SCR-02 default` — skeleton) |
| empty (no packaging / no batches) | SKU has `packaging_tiers: []` or `batches: []` (`track_batches` disabled explains lot tracking is off) (AC-12) | `WorkspaceShell`, `EmptyState` (inline per empty section with `+ Add Packaging*` or `+ Register Batch*` CTA when eligible) | wireframe below (`SCR-02 empty sections`) |
| error (hide-existence 404) | `404 NOT_FOUND` (`catalog.resource_not_found`) — non-member or SKU not in target warehouse (AC-13) | `LocaleLayout`, `WorkspaceShell`, `ErrorAlert`, `Button` (Back to Catalog) | wireframe below (`SCR-02 error`) |
| error (media fallback) | External thumbnail URL unreachable on view (`AC-06b`) | `NEW: MediaThumbnail` (non-blocking fallback placeholder) | wireframe below (`SCR-02 default` — thumb placeholder) |
| error (lifecycle conflict / quota / forbidden) | `409 CONFLICT` (`catalog.sku_has_stock_or_documents`, `catalog.sku_referenced`, `catalog.category_inactive`, `catalog.packaging_referenced`, `catalog.batch_post_use_immutable`), `422 QUOTA_EXCEEDED` on reactivation, or `403 FORBIDDEN` (`catalog.operator_required`) inside `ConfirmDialog` (AC-05, AC-08, AC-09b, AC-11b, AC-13) | `ConfirmDialog`, `ErrorAlert` (error/warning with plain-language guidance), `Button` | wireframe below (`SCR-02 confirm error`) |
| validation | N/A: `SCR-02` detail view and `ConfirmDialog` lifecycle prompts collect no text input (form validation lives in `SCR-03`, `SCR-05`, `SCR-06`, `SCR-07`) | — | — |
| success | Returned after `SCR-03`/`05`/`06`/`07` or `ConfirmDialog` action with `Toast`; displays persistent `ErrorAlert` (warning/info) when `placeBatchHold` returns `affected_active_allocations_count > 0` or `open_picking_tasks_count > 0` (AC-10) | `WorkspaceShell`, `Toast` (success), `ErrorAlert` (warning, conditional) | wireframe below (`SCR-02 default`) |

```text
+-------------------------------------------------------------------------+
| SCR-02 default (desktop & mobile stacked)                               |
| [<- Back to Catalog]                                                    |
| [MediaThumbnail] SKU-001 · Test Widget  [Active] [Batch Tracked]        |
| Actions: [Edit*] [Deactivate*] [Delete*] (Operator)                     |
| (opt) ! [ErrorAlert: 2 active allocations / 1 open pick task affected]  |
|-------------------------------------------------------------------------|
| Metadata: Category: Dry Goods | Base UoM: piece | Barcode: 482000000017 |
| Weight: 1.25 kg | Dims: 20×15×10 cm | Expiry Required: Yes              |
|-------------------------------------------------------------------------|
| SKU Packaging Tiers                          [+ Add Packaging Tier*]    |
| Box (×12 piece) | 4820000000123 | 15 kg | Active | [Edit*] [Deact.*]..  |
|-------------------------------------------------------------------------|
| Batches & Batch Hold History                 [+ Register Batch*]        |
| LOT-2026-01 | Mfg 2026-12-01 | Exp 2027-12-01 | [Held: Quality Hold]    |
|   Actions: [Edit Dates*] [Delete*] [Lift Hold**]                        |
|   Hold History (newest-first):                                          |
|     2026-12-13 09:30 | Hold | Quality Hold | Test Sup. | Moisture note  |
+-------------------------------------------------------------------------+

+-------------------------------------------------------------------------+
| SCR-02 empty sections                                                   |
| Packaging Tiers: [EmptyState: No packaging tiers configured] [+ Add*]   |
| Batches: [EmptyState: No batches registered / Lot tracking disabled]    |
+-------------------------------------------------------------------------+

+-------------------------------------------------------------------------+
| SCR-02 confirm error (409 / 422 / 403)                                  |
| ! [ErrorAlert: Remove unused packaging/batches first / Stock or open    |
|    documents exist — softly deactivate / Quota 200 reached]             |
| [Close (44px+)]                                                         |
+-------------------------------------------------------------------------+

+-------------------------------------------------------------------------+
| SCR-02 error (404 hide-existence)                                       |
| ! [ErrorAlert: SKU not found in this warehouse.]                        |
| [                 Back to Catalog List (44px+)                        ] |
+-------------------------------------------------------------------------+
```

### SCR-03 — SKU Create / Edit Form

- **Route / Modality:** Modal dialog (desktop) / bottom-sheet dialog (mobile `< 768px`) launched from `SCR-01` (create) or `SCR-02` (edit)
- **Sources:** `spec.md` AC-02, AC-03, AC-04, AC-05, AC-06, AC-06b, AC-13; `sad.md` §6 `Critical flow 1`, `US-02 / US-03` (`ADR-0002`, `ADR-0004`, `ADR-0005`); `ux-flows.md` `SCR-03`; `openapi.yaml` `createSku`, `updateSku`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (create) | `WMS Operator / Dispatcher` creates SKU: `sku_code`, `name`, `category_id` (active categories only, `AC-02`), `description`, `base_uom` (9-value enum), optional `barcode`, optional metric `weight_kg`/`length_cm`/`width_cm`/`height_cm`, `NEW: CheckboxField` for `track_batches` & `requires_expiry` (disabled unless `track_batches = true`), and `NEW: ImageUploadField` (submit-time only, `<= 2 MB` `JPEG`/`PNG`/`WebP`, `AC-06`) | `FormDialog`, `TextField`, `SelectField`, `TextAreaField`, `NEW: CheckboxField`, `NEW: ImageUploadField`, `NEW: MediaThumbnail`, `Button` | wireframe below (`SCR-03 default`) |
| default (edit — post-use locks) | `WMS Operator / Dispatcher` edits SKU: `sku_code` read-only (`AC-03`); `base_uom` locked if referenced by packaging/batches/stock/docs (`AC-05`); `track_batches`/`requires_expiry` locked if referenced by batches/stock/docs (`AC-05`); `barcode` locked if referenced by stock/docs (`AC-03`); existing inactive `category_id` retained unless changed (`AC-02`); `NEW: ImageUploadField` supports keep/replace/remove | `FormDialog`, `TextField`, `SelectField`, `TextAreaField`, `NEW: CheckboxField`, `NEW: ImageUploadField`, `NEW: MediaThumbnail`, `ErrorAlert` (info immutability hint), `Button` | wireframe below (`SCR-03 edit locks`) |
| loading | Submitting create/update SKU Server Action (header-byte inspection + rate-limit + outside-tx upload + DB save) | `FormDialog`, `Button` (pending/disabled) | wireframe below (`SCR-03 default` — pending) |
| validation | `400 VALIDATION_ERROR` — malformed `sku_code`/`barcode`/5-segment Bin syntax, invalid `base_uom`, `requires_expiry` without `track_batches`, non-positive or `> 2` decimal metrics, or `> 2 MB` / `SVG` / spoofed file header (AC-04, AC-06b) | `FormDialog`, `TextField` (`aria-invalid`), `SelectField` (`aria-invalid`), `NEW: CheckboxField`, `NEW: ImageUploadField` (`aria-invalid`), `ErrorAlert` (summary) | wireframe below (`SCR-03 error / validation`) |
| error (conflict) | `409 CONFLICT` — `catalog.sku_code_duplicate`, `catalog.barcode_duplicate`, `catalog.barcode_bin_collision`, `catalog.category_inactive`, or post-use immutability; newly uploaded thumbnail cleaned up via `StoragePort.deleteObject()` (`AC-02`, `AC-04`, `AC-05`, `AC-06`) | `FormDialog`, `ErrorAlert` (error), `TextField`, `Button` | wireframe below (`SCR-03 error / validation`) |
| error (quota) | `422 QUOTA_EXCEEDED` — `200` Custom (`catalog.custom_sku_quota_exceeded`) or `500` Sandbox (`catalog.sandbox_sku_quota_exceeded`) (`AC-05`) | `FormDialog`, `ErrorAlert` (warning/error), `Button` | wireframe below (`SCR-03 error / validation`) |
| error (rate-limited) | `429 RATE_LIMITED` (`catalog.upload_rate_limited`) — `> 15` thumbnail uploads in trailing 60s; shows exact `retry_after_seconds` wait time (`AC-06b`) | `FormDialog`, `ErrorAlert` (warning with seconds to wait), `Button` | wireframe below (`SCR-03 error / validation`) |
| error (forbidden / internal) | `403 FORBIDDEN` (`catalog.operator_required`, `AC-13`) or `500 INTERNAL_ERROR` (upload/DB failure with zero orphan) | `FormDialog`, `ErrorAlert` (error), `Button` | wireframe below (`SCR-03 error / validation`) |
| empty | N/A: modal form has no data collection to be empty | — | — |
| success | N/A: closes dialog and navigates/refreshes `SCR-01` or `SCR-02` with confirmation `Toast` (AC-03, AC-06) | — | — |

```text
+-----------------------------------------------------+
| SCR-03 default (Create / Edit SKU)              [X] |
|-----------------------------------------------------|
| SKU Code * [SKU-001_____]  Base UoM * [piece    v]  |
| Name *     [Test Widget__________________________]  |
| Category   [Dry Goods                           v]  |
| Barcode    [4820000000017________________________]  |
| Weight kg [1.25]  L [20]  W [15]  H [10] cm         |
| [x] Track Batches   [x] Requires Expiry             |
| Thumbnail (JPEG/PNG/WebP <= 2 MB, uploaded on save) |
| [MediaThumbnail] [Choose / Replace] [Remove]        |
| Description [____________________________________]  |
| [Cancel (44px+)]           [Save SKU (primary)]     |
+-----------------------------------------------------+

+-----------------------------------------------------+
| SCR-03 edit locks (Post-use immutability)       [X] |
|-----------------------------------------------------|
| i [ErrorAlert info: Base UoM and batch flags locked |
|    after packaging, batches, stock, or docs exist.] |
| SKU Code (locked) [SKU-001]  Base UoM (locked)      |
| [x] Track Batches (locked)   [x] Requires Expiry    |
+-----------------------------------------------------+

+-----------------------------------------------------+
| SCR-03 error / validation                       [X] |
|-----------------------------------------------------|
| ! [ErrorAlert: Barcode collides with Bin address /  |
|    Quota 200 reached / Rate limit: wait 24s /       |
|    Only JPEG, PNG, or WebP <= 2 MB allowed]         |
| Barcode [STG-01-01-1-A___________________________]  |
| * Matches Bin address syntax or existing barcode    |
+-----------------------------------------------------+
```

### SCR-04 — SKU Categories Manager

- **Route / Modality:** Modal dialog (desktop) / bottom-sheet dialog (mobile `< 768px`) launched from `SCR-01`
- **Sources:** `spec.md` AC-01, AC-02, AC-13; `sad.md` §6 `US-01`; `ux-flows.md` `SCR-04`; `openapi.yaml` `listSkuCategories`, `createSkuCategory`, `updateSkuCategory`, `deactivateSkuCategory`, `reactivateSkuCategory`, `deleteSkuCategory`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `WMS Operator / Dispatcher` views warehouse categories (active + inactive `StatusBadge` + `sku_count`), inline create/rename form, and per-row `Rename` / `Deactivate` / `Reactivate` / `Delete` actions (AC-01) | `FormDialog`, `TextField`, `DataTable`, `StatusBadge`, `Button` | wireframe below (`SCR-04 default`) |
| loading | Creating, renaming, toggling status, or deleting a category | `FormDialog`, `Button` (pending/disabled) | wireframe below (`SCR-04 default` — pending) |
| empty | Warehouse has 0 SKU Categories (`items: []`) | `FormDialog`, `TextField`, `EmptyState` (prompting first category creation), `Button` | wireframe below (`SCR-04 empty`) |
| validation | `400 VALIDATION_ERROR` — blank or `> 80`-char trimmed category name (AC-02) | `FormDialog`, `TextField` (`aria-invalid` + inline error), `Button` | wireframe below (`SCR-04 error / validation`) |
| error (conflict / forbidden) | `409 CONFLICT` — `catalog.category_name_duplicate` (case-insensitive across active+inactive) or `catalog.category_referenced_by_skus` (instructs reassigning SKUs first, `AC-02`); `403 FORBIDDEN` (`catalog.operator_required`) | `FormDialog`, `ErrorAlert` (error), `Button` | wireframe below (`SCR-04 error / validation`) |
| success | Updates category list inline with `Toast` confirmation and refreshes `SCR-01` category filter options | `FormDialog`, `Toast` (success), `DataTable` | wireframe below (`SCR-04 default`) |

```text
+-----------------------------------------------------+
| SCR-04 default (SKU Categories Manager)         [X] |
|-----------------------------------------------------|
| New / Rename Category: [Dry Goods____] [Add/Save]   |
|-----------------------------------------------------|
| Dry Goods      [Active]   14 SKUs | [Ren] [Deact]   |
| Seasonal       [Inactive]  0 SKUs | [Ren] [React][X]|
| [Close (44px+)]                                     |
+-----------------------------------------------------+

+-----------------------------------------------------+
| SCR-04 empty                                    [X] |
|-----------------------------------------------------|
| New Category: [______________________] [Add]        |
| [EmptyState: No SKU categories created yet]         |
+-----------------------------------------------------+

+-----------------------------------------------------+
| SCR-04 error / validation                       [X] |
|-----------------------------------------------------|
| ! [ErrorAlert: Name already exists (case-insensitive)|
|    / Reassign 14 SKUs before deleting category]     |
| Category name [__________________________________]  |
| * Category name must be 1-80 characters             |
+-----------------------------------------------------+
```

### SCR-05 — SKU Packaging Form

- **Route / Modality:** Modal dialog (desktop) / bottom-sheet dialog (mobile `< 768px`) launched from `SCR-02`
- **Sources:** `spec.md` AC-07, AC-08, AC-13; `sad.md` §6 `US-04` (`ADR-0002`); `ux-flows.md` `SCR-05`; `openapi.yaml` `createSkuPackaging`, `updateSkuPackaging`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (create) | `WMS Operator / Dispatcher` adds a `SKU Packaging` tier on an active parent SKU: `tier_name`, integer `base_uom_multiplier` (`>= 2`), optional `barcode`, optional positive metric `weight_kg` / `length_cm` / `width_cm` / `height_cm` (AC-07) | `FormDialog`, `TextField`, `Button` | wireframe below (`SCR-05 default`) |
| default (edit — post-use multiplier/barcode lock) | `WMS Operator / Dispatcher` edits an existing tier (allowed even on an inactive parent SKU); `base_uom_multiplier` and `barcode` rendered read-only with plain-language hint once referenced by stock or operational documents (AC-07, AC-08) | `FormDialog`, `TextField`, `ErrorAlert` (info lock hint when used), `Button` | wireframe below (`SCR-05 default`) |
| loading | Submitting create/update packaging Server Action | `FormDialog`, `Button` (pending/disabled) | wireframe below (`SCR-05 default` — pending) |
| validation | `400 VALIDATION_ERROR` — blank/overlong `tier_name`, non-integer or `< 2` `base_uom_multiplier`, malformed barcode / 5-segment Bin syntax, or non-positive / `> 2`-decimal metrics (AC-08) | `FormDialog`, `TextField` (`aria-invalid` + inline error), `ErrorAlert` (summary) | wireframe below (`SCR-05 error / validation`) |
| error (conflict / forbidden) | `409 CONFLICT` — `catalog.parent_sku_inactive` (on add), `catalog.packaging_tier_name_duplicate`, `catalog.barcode_duplicate`, `catalog.barcode_bin_collision`, `catalog.packaging_multiplier_immutable`, or `catalog.packaging_barcode_immutable` (instructs deactivating tier and adding a new tier, `AC-08`); `403 FORBIDDEN` (`catalog.operator_required`, `AC-13`) | `FormDialog`, `ErrorAlert` (error), `TextField`, `Button` | wireframe below (`SCR-05 error / validation`) |
| empty | N/A: modal form has no data collection to be empty | — | — |
| success | N/A: closes dialog and refreshes `SCR-02` with confirmation `Toast` (AC-07) | — | — |

```text
+-----------------------------------------------------+
| SCR-05 default (Create / Edit SKU Packaging)    [X] |
|-----------------------------------------------------|
| Tier Name *       [Box___________________________]  |
| Base UoM Mult *   [12___] (integer >= 2)            |
| Barcode           [4820000000123_________________]  |
| Weight kg [15.0]  L [40]  W [30]  H [25] cm         |
| [Cancel (44px+)]        [Save Packaging (primary)]  |
+-----------------------------------------------------+

+-----------------------------------------------------+
| SCR-05 error / validation                       [X] |
|-----------------------------------------------------|
| ! [ErrorAlert: Parent SKU must be active / Barcode  |
|    collides / Multiplier locked after use —         |
|    deactivate tier and add a new one instead]       |
| Base UoM Mult *   [1____]                           |
| * Multiplier must be an integer >= 2                |
+-----------------------------------------------------+
```

### SCR-06 — Batch Register / Edit Form

- **Route / Modality:** Modal dialog (desktop) / bottom-sheet dialog (mobile `< 768px`) launched from `SCR-02`
- **Sources:** `spec.md` AC-09, AC-09b, AC-13; `sad.md` §6 `US-05`; `ux-flows.md` `SCR-06`; `openapi.yaml` `createBatch`, `updateBatchDates`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (register) | `WMS Operator / Dispatcher` registers a Batch on an active `track_batches = true` SKU: normalized `batch_number` (`1–64` uppercase ASCII), optional `manufactured_date`, `expiry_date` (marked required when `requires_expiry = true`) (AC-09) | `FormDialog`, `TextField`, `Button` | wireframe below (`SCR-06 default`) |
| default (edit pre-use dates) | `WMS Operator / Dispatcher` corrects `manufactured_date` / `expiry_date` on a strictly unused Batch (zero stock, zero docs, zero hold history); `batch_number` read-only (AC-09, AC-09b) | `FormDialog`, `TextField` (read-only `batch_number` + date fields), `Button` | wireframe below (`SCR-06 default`) |
| loading | Submitting register/update Batch Server Action | `FormDialog`, `Button` (pending/disabled) | wireframe below (`SCR-06 default` — pending) |
| validation | `400 VALIDATION_ERROR` — blank or malformed `batch_number`, omitted `expiry_date` when `requires_expiry = true`, or `expiry_date < manufactured_date` (AC-09b) | `FormDialog`, `TextField` (`aria-invalid` + inline error), `ErrorAlert` (summary) | wireframe below (`SCR-06 error / validation`) |
| error (conflict / forbidden) | `409 CONFLICT` — `catalog.parent_sku_inactive`, `catalog.sku_batch_tracking_disabled`, `catalog.batch_number_duplicate`, or `catalog.batch_post_use_immutable` (AC-09b); `403 FORBIDDEN` (`catalog.operator_required`, `AC-13`) | `FormDialog`, `ErrorAlert` (error), `Button` | wireframe below (`SCR-06 error / validation`) |
| empty | N/A: modal form has no data collection to be empty | — | — |
| success | N/A: closes dialog and refreshes `SCR-02` with confirmation `Toast` (AC-09) | — | — |

```text
+-----------------------------------------------------+
| SCR-06 default (Register / Edit Batch)          [X] |
|-----------------------------------------------------|
| Batch Number * [LOT-2026-01______________________]  |
| Manufactured   [2026-12-01]                         |
| Expiry Date *  [2027-12-01] (req. if SKU requires)  |
| [Cancel (44px+)]            [Save Batch (primary)]  |
+-----------------------------------------------------+

+-----------------------------------------------------+
| SCR-06 error / validation                       [X] |
|-----------------------------------------------------|
| ! [ErrorAlert: Duplicate lot number / Batch already |
|    has stock, documents, or hold history]           |
| Expiry Date *  [2026-11-01]                         |
| * Expiry date cannot precede manufacturing date     |
+-----------------------------------------------------+
```

### SCR-07 — Batch Hold / Release Dialog

- **Route / Modality:** Modal dialog (desktop) / bottom-sheet dialog (mobile `< 768px`) launched from `SCR-02` by `Warehouse Manager / Supervisor`
- **Sources:** `spec.md` AC-10, AC-10b, AC-13; `sad.md` §6 `Critical flow 2`, `US-06` (`ADR-0006`); `ux-flows.md` `SCR-07`; `openapi.yaml` `placeBatchHold`, `releaseBatchHold`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (place hold) | `Warehouse Manager / Supervisor` places hold on an unheld Batch (regardless of parent SKU active status); `SelectField` exposes the 5 hold `Reason Code`s + optional `TextAreaField` (`<= 500` chars) (AC-10) | `FormDialog`, `SelectField`, `TextAreaField`, `Button` | wireframe below (`SCR-07 default`) |
| default (lift hold) | `Warehouse Manager / Supervisor` lifts hold on a held Batch; `SelectField` exposes the 4 release `Reason Code`s + optional `TextAreaField` (`<= 500` chars) (AC-10) | `FormDialog`, `SelectField`, `TextAreaField`, `Button` | wireframe below (`SCR-07 default`) |
| default (`Other` selected) | `reason_code === "other"` switches explanation `TextAreaField` to required non-blank (`1..500` chars with counter) (AC-10) | `FormDialog`, `SelectField`, `TextAreaField` (required), `Button` | wireframe below (`SCR-07 default`) |
| loading | Submitting place/lift Batch Hold Server Action | `FormDialog`, `Button` (pending/disabled) | wireframe below (`SCR-07 default` — pending) |
| validation | `400 VALIDATION_ERROR` — missing/invalid `Reason Code` or blank explanation when `other` is selected (zero audit row appended; AC-10b) | `FormDialog`, `SelectField` (`aria-invalid`), `TextAreaField` (`aria-invalid` + inline error) | wireframe below (`SCR-07 error / validation`) |
| error (conflict / forbidden) | `409 CONFLICT` — `catalog.batch_already_held` or `catalog.batch_not_held` (same-state transition blocked, zero audit row appended; AC-10b); `403 FORBIDDEN` (`catalog.supervisor_required`, `AC-13`) | `FormDialog`, `ErrorAlert` (error), `Button` | wireframe below (`SCR-07 error / validation`) |
| empty | N/A: modal action form has no data collection to be empty | — | — |
| success | N/A: closes dialog and refreshes `SCR-02` with confirmation `Toast` and surfaces any affected active allocations / open pick tasks reported by `CatalogUsagePort` (AC-10) | — | — |

```text
+-----------------------------------------------------+
| SCR-07 default (Place / Lift Batch Hold)        [X] |
|-----------------------------------------------------|
| Batch: LOT-2026-01 (SKU-001)                        |
| Reason Code *                                       |
| [Quality / Contamination Hold                  v ]  |
| (Hold: 5 codes; Release: 4 codes)                   |
|                                                     |
| Explanation / Note (required for Other, <= 500)     |
| [Moisture detected on outer carton inspection.___]  |
|                                         44 / 500    |
| [Cancel (44px+)]       [Confirm Hold (primary)]     |
+-----------------------------------------------------+

+-----------------------------------------------------+
| SCR-07 error / validation                       [X] |
|-----------------------------------------------------|
| ! [ErrorAlert: Batch is already held / Supervisor   |
|    role required]                                   |
| Explanation / Note *                                |
| [                                                ]  |
| * Explanation is required when Reason is Other      |
+-----------------------------------------------------+
```

### SCR-08 — Partners Directory

- **Route:** `/[locale]/w/[warehouseId]/partners` (URL query params: `role_type`, `is_active`, `search`, `after`, `before`, `limit`)
- **Sources:** `spec.md` AC-11, AC-11b, AC-12, AC-13; `sad.md` §6 `US-07`, `US-08`; `ux-flows.md` `SCR-08`; `openapi.yaml` `listPartners`, `deactivatePartner`, `reactivatePartner`, `deletePartner`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Active member (any of 9 roles) opens Partners Directory; shows URL-synced `FilterBar` (`search` partner code/name + `role_type` + `is_active`), `DataTable` (desktop table / mobile stacked cards) with `partner_code`, `name`, `role_type` & status `StatusBadge`s, optional contact info, and `Operator`-only controls (`+ Partner`, `Edit`, `Deactivate`/`Reactivate`, `Delete` via `ConfirmDialog`; hidden for non-Operator roles) (AC-11, AC-12, AC-13) | `LocaleLayout`, `BaseCursorSurface`, `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `DataTable`, `StatusBadge`, `Button`, `ConfirmDialog` | wireframe below (`SCR-08 default`) |
| loading | Initial SSR load (`loading.tsx` / Suspense) keeping `CLS <= 0.1`; `Button` pending in `ConfirmDialog` | `LocaleLayout`, `WorkspaceShell`, `PageSkeleton` (`table` / `shell`), `ConfirmDialog`, `Button` (pending) | wireframe below (`SCR-08 default` — skeleton) |
| empty (no partners) | Warehouse has 0 Partners and no active filters (`items: []`) (AC-12) | `WorkspaceShell`, `EmptyState` (with `Create Partner` CTA for `WMS Operator / Dispatcher`) | wireframe below (`SCR-08 empty / no-match`) |
| empty (no filter match) | Active search/filter query matches 0 Partners (`items: []`) (AC-12) | `WorkspaceShell`, `FilterBar`, `EmptyState` (`Reset filters` CTA) | wireframe below (`SCR-08 empty / no-match`) |
| error (hide-existence 404 / load / delete conflict / forbidden) | `404 NOT_FOUND` (`catalog.resource_not_found`, AC-13), `400`/`500` load failure, `409 CONFLICT` (`catalog.partner_referenced_by_documents` instructing soft deactivate instead, `AC-11b`) inside `ConfirmDialog`, or `403 FORBIDDEN` (`catalog.operator_required`) | `WorkspaceShell`, `ConfirmDialog`, `ErrorAlert` (error + retry / reset / close CTA), `Button` | wireframe below (`SCR-08 error`) |
| validation | N/A: directory view and `ConfirmDialog` lifecycle prompts collect no text input (form validation lives in `SCR-09`) | — | — |
| success | Returned after `SCR-09` or `ConfirmDialog` action with confirmation `Toast` (AC-11) | `WorkspaceShell`, `Toast` (success), `DataTable` | wireframe below (`SCR-08 default`) |

```text
+-------------------------------------------------------------------------+
| SCR-08 default — Desktop (>=1024px) inside WorkspaceShell               |
| Partners Directory                                    [+ Add Partner*]  |
|-------------------------------------------------------------------------|
| FilterBar: [Search code or name...] [Role Type v] [Active v] [Reset]    |
|-------------------------------------------------------------------------|
| DataTable (sticky header):                                              |
| Code    | Name              | Role     | Contact             | Status   |
| SUP-001 | Test Supplier LLC | Supplier | partner@example.test| [Active] |
|         |                   |          |                     | [Edit*..]|
+-------------------------------------------------------------------------+

+-------------------------------------------+
| SCR-08 empty / no-match                   |
| [EmptyState: No partners found]           |
| [      Create Partner* / Reset (44px+)  ] |
+-------------------------------------------+

+-------------------------------------------+
| SCR-08 error (404 / 409 delete / load)    |
| ! [ErrorAlert: Partner referenced by      |
|    documents — softly deactivate instead] |
| [          Close / Retry (44px+)        ] |
+-------------------------------------------+
```

### SCR-09 — Partner Create / Edit Form

- **Route / Modality:** Modal dialog (desktop) / bottom-sheet dialog (mobile `< 768px`) launched from `SCR-08`
- **Sources:** `spec.md` AC-11, AC-11b, AC-11c, AC-13; `sad.md` §6 `US-07`; `ux-flows.md` `SCR-09`; `openapi.yaml` `createPartner`, `updatePartner`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (create / edit) | `WMS Operator / Dispatcher` enters `partner_code` (`1–40` uppercase ASCII), `name` (`1–120` chars), `role_type` (`supplier` / `customer` / `both`), and optional `contact_name`, `work_email`, `business_phone` (AC-11) | `FormDialog`, `TextField`, `SelectField`, `Button` | wireframe below (`SCR-09 default`) |
| loading | Submitting create/update Partner Server Action | `FormDialog`, `Button` (pending/disabled) | wireframe below (`SCR-09 default` — pending) |
| validation | `400 VALIDATION_ERROR` — blank/malformed `partner_code`, blank `name`, invalid `role_type`, or malformed non-blank `work_email` (AC-11c) | `FormDialog`, `TextField` (`aria-invalid` + inline error), `SelectField` (`aria-invalid`) | wireframe below (`SCR-09 error / validation`) |
| error (conflict / forbidden) | `409 CONFLICT` — `catalog.partner_code_duplicate` (across active+inactive Partners, `AC-11c`) or `catalog.partner_role_narrowing_blocked` (removing `supplier`/`customer` when inbound ASNs / outbound orders reference Partner, `AC-11b`); `403 FORBIDDEN` (`catalog.operator_required`, `AC-13`) | `FormDialog`, `ErrorAlert` (error), `SelectField`, `Button` | wireframe below (`SCR-09 error / validation`) |
| empty | N/A: modal form has no data collection to be empty | — | — |
| success | N/A: closes dialog and refreshes `SCR-08` with confirmation `Toast` (AC-11) | — | — |

```text
+-----------------------------------------------------+
| SCR-09 default (Create / Edit Partner)          [X] |
|-----------------------------------------------------|
| Partner Code * [SUP-001__________________________]  |
| Name *         [Test Supplier LLC________________]  |
| Role Type *    [Supplier                       v ]  |
| Contact Name   [Test Contact_____________________]  |
| Work Email     [partner@example.test_____________]  |
| Business Phone [+380000000000____________________]  |
| [Cancel (44px+)]           [Save Partner (primary)] |
+-----------------------------------------------------+

+-----------------------------------------------------+
| SCR-09 error / validation                       [X] |
|-----------------------------------------------------|
| ! [ErrorAlert: Duplicate code / Cannot remove       |
|    supplier role while inbound ASNs reference it]   |
| Work Email     [invalid-email]                      |
| * Enter a valid work email address                  |
+-----------------------------------------------------+
```

## New components

| Component | Why no existing primitive fits | Registered in design-system |
|---|---|---|
| `MediaThumbnail` | No shared primitive renders an optional product image (`<img>`) with an accessible non-blocking `onError` fallback placeholder and fixed layout box (`CLS <= 0.1`) required by `AC-06` and `AC-06b` across `SCR-01`, `SCR-02`, and `SCR-03`. | pending (`implement` registers `src/shared/ui/media-thumbnail.tsx`) |
| `ImageUploadField` | `TextField` handles text/password inputs only, whereas `SCR-03` needs a touch-safe (`min-h-11`, `>= 44px`) submit-time raster file picker (`JPEG`/`PNG`/`WebP`, `<= 2 MB`) with local preview, Replace/Remove toggle (`remove_thumbnail`), and `aria-invalid`/`aria-describedby` error wiring (`AC-06`, `AC-06b`). | pending (`implement` registers `src/shared/ui/image-upload-field.tsx`) |
| `CheckboxField` | `RoleCheckboxGroup` is tied to the 9-role array grid, whereas `SCR-03` needs standalone accessible boolean toggle/checkbox rows (`min-h-11`, label, helper hint, disabled/locked state) for `track_batches` and dependent `requires_expiry` (`AC-04`, `AC-05`). | pending (`implement` registers `src/shared/ui/checkbox-field.tsx`) |
