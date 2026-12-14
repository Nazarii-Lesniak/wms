---
id: T5
title: "Build 3 new shared UI primitives, register in design system, and add uk/en microcopy"
layer: "ui"
deps: []
blocks: ["T13", "T14", "T15", "T16"]
acs: ["AC-04", "AC-06", "AC-06b", "AC-12", "AC-13"]
files_hint:
  - "src/shared/ui/media-thumbnail.tsx"
  - "src/shared/ui/image-upload-field.tsx"
  - "src/shared/ui/checkbox-field.tsx"
  - "src/shared/ui/catalog-primitives.test.tsx"
  - "src/shared/ui/index.ts"
  - "docs/design-system.md"
  - "messages/uk.json"
  - "messages/en.json"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Build 3 new shared UI primitives, register in design system, and add uk/en microcopy

## Place in the sequence

- **Blocked by:** None · **Blocks:** T13 — SKU/Categories dialogs, T14 — Packaging/Batch/Hold dialogs, T15 — Partners page & dialog, T16 — Catalog & SKU Detail pages · **Wave:** 1 (UI foundation — starts in parallel with T1, T2, T3, T4).
- **Lane:** Own lane (`src/shared/ui/`, `docs/design-system.md`, `messages/`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to upload, replace, or remove a single optional raster thumbnail (≤ 2 MB) for a SKU outside inventory locks
> **So that** warehouse floor staff can visually confirm products on mobile and desktop screens without risking storage exhaustion or workspace security.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task builds and registers the 3 `NEW:` shared UI primitives declared in `screens.md` (`MediaThumbnail`, `ImageUploadField`, `CheckboxField`) and adds the bilingual `uk` (default) and `en` catalog and partners microcopy catalogs.

## Inlined context

> | Component | Why no existing primitive fits | Registered in design-system |
> |---|---|---|
> | `MediaThumbnail` | No shared primitive renders an optional product image (`<img>`) with an accessible non-blocking `onError` fallback placeholder and fixed layout box (`CLS <= 0.1`) required by `AC-06` and `AC-06b` across `SCR-01`, `SCR-02`, and `SCR-03`. | pending (`implement` registers `src/shared/ui/media-thumbnail.tsx`) |
> | `ImageUploadField` | `TextField` handles text/password inputs only, whereas `SCR-03` needs a touch-safe (`min-h-11`, `>= 44px`) submit-time raster file picker (`JPEG`/`PNG`/`WebP`, `<= 2 MB`) with local preview, Replace/Remove toggle (`remove_thumbnail`), and `aria-invalid`/`aria-describedby` error wiring (`AC-06`, `AC-06b`). | pending (`implement` registers `src/shared/ui/image-upload-field.tsx`) |
> | `CheckboxField` | `RoleCheckboxGroup` is tied to the 9-role array grid, whereas `SCR-03` needs standalone accessible boolean toggle/checkbox rows (`min-h-11`, label, helper hint, disabled/locked state) for `track_batches` and dependent `requires_expiry` (`AC-04`, `AC-05`). | pending (`implement` registers `src/shared/ui/checkbox-field.tsx`) |
>
> — `screens.md §New components, verbatim` · full text: [screens.md](../screens.md)

> **Hard rule:** `CLS <= 0.1` and touch targets `>= 44px` (`min-h-11`) on mobile (`< 768px`); compose Tailwind CSS v4 `@theme` tokens (`src/app/globals.css`); owner-approved `uk`/`en` UI copy with zero missing keys across locales (`src/shared/i18n/messages.test.ts`).
>
> — `spec.md §6 & AGENTS.md, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [docs/design-system.md](../../../design-system.md) · [spec.md](../spec.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Frontend microcopy catalogs (`messages/uk.json`, `messages/en.json`): adds `shell.nav.items.partners`, `catalog.*`, `partners.*`, bilingual `Base UoM` (`piece`..`set`), `Batch Hold` / release `Reason Code`s, Partner `role_type`s, and localized `catalog.*` error keys.

— `contracts/openapi.yaml §components.schemas enums & schemas, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-04 (US-02) — error
> **Given** an authorized WMS Operator / Dispatcher is creating or editing a SKU in the active warehouse
> **When** the WMS Operator / Dispatcher submits a blank or malformed SKU code, an unsupported Base UoM value outside the closed catalog set, a SKU code colliding with any existing active or inactive SKU in that warehouse, a malformed barcode (non-ASCII, containing internal whitespace, or exceeding 64 characters), a barcode colliding with any active or inactive SKU or SKU Packaging barcode or matching any existing active or inactive Bin canonical address or 5-segment Bin address syntax in that warehouse, `requires_expiry` enabled while `track_batches` is disabled, or a non-positive or over-precision (> 2 decimal places) weight or dimension value
> **Then** the system blocks the save without mutating catalog records and identifies clearly which validation rule failed.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Build `src/shared/ui/media-thumbnail.tsx` (fixed aspect box `CLS <= 0.1`, accessible `alt`, `onError` state switching cleanly to non-blocking fallback SVG icon/placeholder).
- [ ] Build `src/shared/ui/image-upload-field.tsx` (`accept="image/jpeg,image/png,image/webp"`, client preview via `URL.createObjectURL` with unmount revoke, Replace/Remove toggle setting `remove_thumbnail`, `min-h-11` buttons, `aria-invalid`/`aria-describedby`).
- [ ] Build `src/shared/ui/checkbox-field.tsx` (Radix Checkbox `@radix-ui/react-checkbox` with `min-h-11` label row, helper text, locked/disabled support).
- [ ] Export all 3 primitives in `src/shared/ui/index.ts`, register them with `file:line` anchors in `docs/design-system.md`, and write `src/shared/ui/catalog-primitives.test.tsx`.
- [ ] Add owner-approved bilingual `uk` and `en` keys in `messages/uk.json` and `messages/en.json` covering `shell.nav.items.partners`, all UI labels, enums, and `catalog.*` error codes; verify `src/shared/i18n/messages.test.ts` parity.

## Edge cases

| Case | Behaviour |
|---|---|
| `MediaThumbnail` image fails with 404/network error | `onError` switches cleanly to fallback placeholder inside the exact same fixed dimensions (`CLS = 0`) |
| `ImageUploadField` selected then cleared with Cancel | Zero external network uploads occur prior to form submit; local object URL is revoked on cleanup |
| Missing `uk` or `en` key across locales | Caught immediately by `src/shared/i18n/messages.test.ts` key-parity check |

## Definition of Done

- [ ] `MediaThumbnail`, `ImageUploadField`, and `CheckboxField` pass unit tests in `src/shared/ui/catalog-primitives.test.tsx`.
- [ ] All 3 primitives are exported in `src/shared/ui/index.ts` and registered with `file:line` anchors in `docs/design-system.md`.
- [ ] Bilingual `messages/uk.json` and `messages/en.json` catalog/partners keys pass `messages.test.ts`.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
