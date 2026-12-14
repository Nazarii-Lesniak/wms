---
status: draft
feature_size: "M"
updated_at: "2026-12-13"
---

# UX flows — sku-catalog-partners

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `clarify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** `responsive-both` — per `docs/design-system.md`, 100% functional parity across warehouse-floor mobile phones and dispatcher/manager desktop screens.
- **Navigation & Modality:** Catalog (`SCR-01`) and Partners (`SCR-08`) live as dedicated workspace routes, with `SCR-02` as the SKU detail view. Create/edit forms (`SCR-03`, `SCR-05`, `SCR-06`, `SCR-07`, `SCR-09`) and Category management (`SCR-04`) open as modal dialogs on desktop and bottom-sheet drawers on mobile (`< 768px`) so operators keep list/detail context.
- **Role-gated affordances:** Read-only roles (`AC-12`, `AC-13`) can browse and search `SCR-01`, `SCR-02`, and `SCR-08` with all create/edit/delete/hold controls hidden.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Catalog & SKU List | Browse, filter, and search SKUs, categories, packaging barcodes, and batch hold status | Workspace navigation | `SCR-02`, `SCR-03`, `SCR-04`, `SCR-08` |
| SCR-02 | SKU Detail & Sub-resources | Inspect SKU metadata, thumbnail, packaging tiers, batches, and hold history | `SCR-01` row/card click | `SCR-01`, `SCR-03`, `SCR-05`, `SCR-06`, `SCR-07` |
| SCR-03 | SKU Create / Edit Form | Create or edit SKU metadata and attach/replace/remove thumbnail on save | `SCR-01` (Create) or `SCR-02` (Edit) | `SCR-01` or `SCR-02` |
| SCR-04 | SKU Categories Manager | Create, rename, deactivate/reactivate, and delete empty SKU Categories | `SCR-01` Manage Categories | `SCR-01` |
| SCR-05 | SKU Packaging Form | Add or edit SKU Packaging tier (`multiplier >= 2`, optional barcode, dimensions) | `SCR-02` Packaging section | `SCR-02` |
| SCR-06 | Batch Register / Edit Form | Register a new Batch or edit dates on an unused Batch | `SCR-02` Batches section | `SCR-02` |
| SCR-07 | Batch Hold / Release Dialog | Place or lift a Batch Hold with mandatory Reason Code and view hold history | `SCR-02` Batch row action | `SCR-02` |
| SCR-08 | Partners Directory | Browse, filter, and search unified Partners (`supplier`, `customer`, `both`) | Workspace navigation | `SCR-01`, `SCR-09` |
| SCR-09 | Partner Create / Edit Form | Create or edit Partner code, name, role type, and optional contact fields | `SCR-08` (Create / Edit) | `SCR-08` |

## Flows

### Flow: US-01 — Manage SKU Categories

```mermaid
flowchart TD
    A[SCR-01 Catalog List] -->|Open Categories| B[SCR-04 Categories Manager]
    B -->|Create or Rename| C{Name valid and unique?}
    C -->|Yes| D[SCR-04 Category saved]
    C -->|No: blank or duplicate| E[SCR-04 Inline validation error]
    B -->|Deactivate or Reactivate| F[SCR-04 Status updated, SKU links kept]
    B -->|Delete| G{Zero SKUs reference it?}
    G -->|Yes| H[SCR-04 Category permanently deleted]
    G -->|No: referenced by SKU| I[SCR-04 Blocked: reassign SKUs first]
```

An authorized WMS Operator / Dispatcher opens `SCR-04 Categories Manager` from `SCR-01 Catalog List`. Creating or renaming a category checks that the trimmed name is non-empty and case-insensitively unique across active and inactive categories in the warehouse; valid names save immediately, while blank or colliding names show a plain-language validation error. Softly deactivating or reactivating a category updates its status while preserving existing SKU links (inactive categories cannot be assigned to new or edited SKUs). Deleting a category succeeds only when zero active or inactive SKUs reference it; otherwise, the system blocks deletion and instructs the operator to reassign those SKUs first.

### Flow: US-02 — Manage SKU lifecycle and quotas

```mermaid
flowchart TD
    A[SCR-01 Catalog List] -->|Create SKU| B[SCR-03 SKU Form]
    C[SCR-02 SKU Detail] -->|Edit SKU| B
    B -->|Submit| D{Valid fields, unique code/barcode, quota available?}
    D -->|Yes| E[SCR-02 SKU saved]
    D -->|No: validation, duplicate, or quota cap| F[SCR-03 Blocked with specific error]
    C -->|Deactivate or Reactivate| G{Deactivate: zero stock/docs? Reactivate: quota and active category?}
    G -->|Yes| H[SCR-02 Status updated]
    G -->|No| I[SCR-02 Blocked with invariant explanation]
    C -->|Hard Delete| J{Zero packaging, batches, stock, or docs?}
    J -->|Yes| K[SCR-01 SKU permanently deleted]
    J -->|No| L[SCR-02 Blocked: remove children or deactivate]
```

An authorized WMS Operator / Dispatcher opens `SCR-03 SKU Form` from `SCR-01` (to create) or `SCR-02` (to edit). On submit, the system validates normalized SKU code, closed-set `Base UoM`, optional normalized barcode (checking uniqueness against SKUs, packaging, and Bin addresses), active category assignment, metric weight/dimensions, and `track_batches`/`requires_expiry` rules, while serializing active-SKU quota checks (200 Custom / 500 Sandbox) on creation or reactivation. Changing `Base UoM` or `track_batches`/`requires_expiry` is blocked once child packaging, batches, stock, or documents exist. From `SCR-02`, soft deactivation is blocked if active stock or open documents exist, and hard deletion is blocked unless zero packaging tiers, batches, stock, and documents reference the SKU.

### Flow: US-03 — Manage optional SKU thumbnails

```mermaid
flowchart TD
    A[SCR-03 SKU Form] -->|Attach, Replace, or Remove image| B{Submit form?}
    B -->|Cancel or abandon| C[SCR-02 No upload, zero orphaned media]
    B -->|Submit| D{Valid JPEG/PNG/WebP <= 2 MB and within rate limit?}
    D -->|No| E[SCR-03 Blocked with wait time or format error]
    D -->|Yes| F[Upload media outside DB lock then persist SKU]
    F -->|SKU save succeeds| G[SCR-02 Thumbnail shown, old media cleaned up]
    F -->|SKU save fails| H[SCR-03 New media rolled back, error shown]
    G -->|External read fails on view| I[SCR-02 Fallback placeholder shown]
```

Inside `SCR-03 SKU Form`, an operator can attach, replace, or remove a single raster thumbnail. No external upload occurs until the operator submits the form, ensuring zero orphaned media if the form is cancelled or abandoned. On submit, the system validates format (`JPEG`, `PNG`, `WebP` via header bytes), size (`<= 2 MB`), and the per-user upload rate limit (`15` per trailing 60s), blocking invalid or throttled requests before touching external storage. Validated uploads execute outside database stock locks prior to SKU persistence; if SKU persistence fails, compensating cleanup removes the newly uploaded object, and if it succeeds, any superseded/removed object is cleaned up. When viewing `SCR-01` or `SCR-02`, a temporarily unreachable external thumbnail renders a non-blocking fallback placeholder.

### Flow: US-04 — Configure SKU Packaging conversions

```mermaid
flowchart TD
    A[SCR-02 SKU Detail] -->|Add Tier| B{Parent SKU active?}
    B -->|No| C[SCR-02 Blocked: SKU must be active]
    B -->|Yes| D[SCR-05 Packaging Form]
    A -->|Edit Tier| D
    D -->|Submit| E{Unique tier name, int multiplier >= 2, unique barcode?}
    E -->|Yes| F[SCR-02 Packaging tier saved]
    E -->|No: invalid, duplicate, or multiplier changed after use| G[SCR-05 Blocked with invariant message]
    A -->|Deactivate or Reactivate Tier| H[SCR-02 Tier status updated]
    A -->|Delete Tier| I{Zero stock or document references?}
    I -->|Yes| J[SCR-02 Tier permanently deleted]
    I -->|No| K[SCR-02 Blocked: deactivate instead]
```

From `SCR-02 SKU Detail`, adding a new `SKU Packaging` tier requires an active parent SKU, whereas editing, deactivating, or deleting existing tiers is also allowed on an inactive SKU. In `SCR-05 Packaging Form`, the operator enters a unique tier name (case-insensitive per SKU), an integer `Base UoM` multiplier (`>= 2`), an optional unique warehouse barcode, and optional metric weight/dimensions; changing the multiplier on a tier already referenced by stock or documents is blocked. From `SCR-02`, tiers can be softly deactivated/reactivated anytime, or hard-deleted only when strictly unused.

### Flow: US-05 — Register and manage unused Batches

```mermaid
flowchart TD
    A[SCR-02 SKU Detail] -->|Register Batch| B{SKU active and track_batches enabled?}
    B -->|No| C[SCR-02 Blocked: ineligible SKU]
    B -->|Yes| D[SCR-06 Batch Form]
    A -->|Edit Dates on Batch| E{Zero stock, docs, and hold history?}
    E -->|No| F[SCR-02 Blocked: post-use immutable]
    E -->|Yes| D
    D -->|Submit| G{Valid/unique batch_number, expiry rules, date order?}
    G -->|Yes| H[SCR-02 Batch saved unheld]
    G -->|No| I[SCR-06 Blocked with validation/duplicate error]
    A -->|Delete Batch| J{Zero stock, docs, and hold history?}
    J -->|Yes| K[SCR-02 Batch permanently deleted]
    J -->|No| L[SCR-02 Blocked: post-use immutable]
```

From `SCR-02 SKU Detail`, registering a new `Batch` requires an active SKU with `track_batches` enabled. In `SCR-06 Batch Form`, the operator provides a normalized `batch_number` (unique per warehouse + SKU, immutable after creation), optional manufacturing date, and expiry date (mandatory when `requires_expiry` is enabled, and never earlier than manufacturing date). Editing dates or hard-deleting a `Batch` is permitted only while it has zero stock, zero document references, and zero `Batch Hold` history records (even if the parent SKU was later deactivated).

### Flow: US-06 — Place and lift Batch Holds

```mermaid
flowchart TD
    A[SCR-02 SKU Detail] -->|Place or Lift Hold as Supervisor| B[SCR-07 Batch Hold Dialog]
    B -->|Select Reason Code and note| C{State changed and Reason Code valid?}
    C -->|Yes| D[SCR-02 Hold updated, audit appended, active allocations shown]
    C -->|No: same state or missing Other note| E[SCR-07 Blocked with validation error]
```

An authorized `Warehouse Manager / Supervisor` opens `SCR-07 Batch Hold Dialog` for any existing `Batch` from `SCR-02` (whether the parent SKU is active or inactive) and inspects its append-only hold history. To place or lift a hold, the supervisor selects a valid `Reason Code` (providing a mandatory explanation when `Other` is chosen). If the Batch is not already in the requested state, the system updates the hold state, appends an immutable audit record, blocks new outbound allocations while keeping stock visible, and surfaces any active allocations or open picking counts.

### Flow: US-07 — Maintain unified Partners directory

```mermaid
flowchart TD
    A[SCR-08 Partners Directory] -->|Create or Edit Partner| B[SCR-09 Partner Form]
    B -->|Submit| C{Valid code/name/email, unique code, allowed role narrowing?}
    C -->|Yes| D[SCR-08 Partner saved]
    C -->|No| E[SCR-09 Blocked with validation or role-narrowing error]
    A -->|Deactivate or Reactivate| F[SCR-08 Status updated, open/historical docs preserved]
    A -->|Delete Partner| G{Zero inbound or outbound document references?}
    G -->|Yes| H[SCR-08 Partner permanently deleted]
    G -->|No| I[SCR-08 Blocked: deactivate instead]
```

From `SCR-08 Partners Directory`, an authorized WMS Operator / Dispatcher opens `SCR-09 Partner Form` to create or edit a Partner with a normalized unique partner code, non-empty name, role type (`supplier`, `customer`, or `both`), and optional contact fields (contact name, validated work email, business phone). Narrowing a Partner's role type is blocked if existing inbound ASNs or outbound orders depend on the removed role. Soft deactivation is permitted even when open documents exist (preserving historical and open-document traceability while excluding the Partner from new document selection), whereas hard deletion is allowed only when zero document references exist.

### Flow: US-08 — Browse and search catalog read-only

```mermaid
flowchart TD
    A[SCR-01 Catalog List] -->|Filter or search SKU/barcode/batch| B[SCR-01 Filtered results]
    B -->|Select SKU| C[SCR-02 SKU Detail]
    A -->|Switch to Partners| D[SCR-08 Partners Directory]
    D -->|Filter by role or search| E[SCR-08 Filtered partners]
    C -->|Read-only role| F[SCR-02 Edit/Delete/Hold controls hidden]
```

Any active warehouse member opens `SCR-01 Catalog List` or `SCR-08 Partners Directory` on desktop or mobile, filters by category, active status, batch-tracking, Batch Hold status, or Partner role type, and searches by SKU code, name, normalized SKU/packaging barcode, batch number, or Partner code/name. Selecting a SKU opens `SCR-02 SKU Detail` showing metadata, thumbnail preview, `Base UoM`, packaging multipliers/barcodes, batches, active Batch Hold Reason Code, and newest-first hold history. Mutation controls (create, edit, delete, Batch Hold) remain hidden for roles without permission.

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow US-01 → Create/Rename/Deactivate/Delete in `SCR-04` | Happy path for SKU Category lifecycle |
| AC-02 | Flow US-01 → Validation & reference block branches in `SCR-04`; Flow US-02 → Category assignment check | Blank/duplicate category names, referenced delete, inactive category assignment |
| AC-03 | Flow US-02 → `SCR-03` submit + `SCR-02` deactivate/delete | Happy path for SKU create, edit, deactivate/reactivate, hard-delete |
| AC-04 | Flow US-02 → `SCR-03` validation & collision branch | Code/UoM/barcode/Bin-syntax/expiry/dimension validation errors |
| AC-05 | Flow US-02 → `SCR-03` quota branch + `SCR-02` deactivate/edit invariants | Active-SKU cap (200/500), stock/doc deactivation block, post-use UoM/batch flag lock |
| AC-06 | Flow US-03 → `SCR-03` submit upload & compensating cleanup | Submit-on-save upload, replacement, removal, zero-orphan cancel |
| AC-06b | Flow US-03 → `SCR-03` validation/rate-limit branch + `SCR-02` fallback placeholder | `> 2 MB`, spoofed header/SVG, 15/min rate limit, unreachable media fallback |
| AC-07 | Flow US-04 → `SCR-05` submit + `SCR-02` tier actions | Happy path for SKU Packaging tiers |
| AC-08 | Flow US-04 → `SCR-02` active-SKU gate, `SCR-05` invariant branch, `SCR-02` delete gate | Inactive parent block, multiplier `>= 2`, barcode uniqueness, post-use multiplier lock |
| AC-09 | Flow US-05 → `SCR-06` register/edit + `SCR-02` delete | Happy path for Batch registration and pre-use date edit/delete |
| AC-09b | Flow US-05 → `SCR-02` eligibility/post-use gates + `SCR-06` validation branch | Inactive/non-batch SKU, missing expiry, date order, duplicate/malformed lot, post-use lock |
| AC-10 | Flow US-06 → `SCR-07` Place/Lift Hold | Supervisor hold/release with Reason Code, audit append, active allocation display |
| AC-10b | Flow US-06 → `SCR-07` validation branch | Same-state block, missing Reason Code or `Other` explanation |
| AC-11 | Flow US-07 → `SCR-09` submit + `SCR-08` deactivate/delete | Happy path for unified Partners directory |
| AC-11b | Flow US-02 → `SCR-02` delete gate; Flow US-07 → `SCR-09` role-narrowing & `SCR-08` delete gate | Cross-context RESTRICT on SKU/Packaging/Partner delete and incompatible role narrowing |
| AC-11c | Flow US-07 → `SCR-09` validation & duplicate branch | Blank/malformed/duplicate partner code, blank name, malformed work email |
| AC-12 | Flow US-08 → `SCR-01`, `SCR-02`, `SCR-08` browse/filter/search | Read-only browse, filter, normalized barcode search, hidden mutation controls |
| AC-13 | Flow US-08 → `SCR-01`, `SCR-02`, `SCR-08` role-gated controls | Per-operation membership/role enforcement and tenant isolation |
