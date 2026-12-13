---
id: T4
title: "Materialize shared StoragePort, raster header-byte validator, and UploadThing adapter"
layer: "infra"
deps: []
blocks: ["T8", "T12"]
acs: ["AC-06", "AC-06b"]
files_hint:
  - "src/shared/storage/port.ts"
  - "src/shared/storage/uploadthing-adapter.ts"
  - "src/shared/storage/index.ts"
  - "src/shared/storage/port.test.ts"
  - "package.json"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Materialize shared StoragePort, raster header-byte validator, and UploadThing adapter

## Place in the sequence

- **Blocked by:** None · **Blocks:** T8 — Category/SKU/Thumbnail use cases, T12 — Service & Server Actions wiring · **Wave:** 1 (shared storage infra — starts in parallel with T1, T2, T3, T5).
- **Lane:** Own lane (`src/shared/storage/`, `package.json`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to upload, replace, or remove a single optional raster thumbnail (≤ 2 MB) for a SKU outside inventory locks
> **So that** warehouse floor staff can visually confirm products on mobile and desktop screens without risking storage exhaustion or workspace security.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task creates `src/shared/storage/` (`StoragePort`, server-side magic-byte inspection for `JPEG`/`PNG`/`WebP <= 2 MB`, and the UploadThing `7.x` adapter), guaranteeing safe submit-time media handling with zero database-transaction blocking.

## Inlined context

> Materialize `src/shared/storage/` (`StoragePort` + UploadThing `7.x` adapter). On form submit, validate auth/role, size (`≤ 2 MB`), magic-byte header (`JPEG`/`PNG`/`WebP`), and durable `pg_advisory_xact_lock` trailing-60s rate limit (`15/min`), upload to UploadThing *before* opening `withTransaction()`, persist the opaque key in PostgreSQL, and execute compensating `deleteObject()` if the DB transaction fails (new key) or after commit (superseded/removed key).
>
> — `adr/0004, Considered options, abridged` · full text: [ADR-0004](../adr/0004-upload-sku-thumbnails-on-submit-via-storage-port-with-compensating-cleanup.md)

> **Hard rule:** `drizzle-orm/neon-http` is forbidden; never open external HTTP calls (`UploadThing`) inside `withTransaction()`; server-side file header inspection must reject `SVG`, HTML, executables, spoofed MIME types, and files `> 2 MB`, storing only opaque server-generated keys (`<warehouseId>/<uuidv7>.<ext>`).
>
> — `spec.md §6.1 & sad.md §2, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [ADR-0004](../adr/0004-upload-sku-thumbnails-on-submit-via-storage-port-with-compensating-cleanup.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal shared storage facade (`src/shared/storage/index.ts`):
- `inspectAndValidateRasterThumbnail(bytes: Uint8Array, mimeHint?: string): Result<{ format: "jpeg" | "png" | "webp"; mimeType: string; extension: string; byteLength: number }, AppError>`
- `StoragePort`: `uploadObject({ warehouseId, objectId, bytes, mimeType }) => Promise<Result<{ key: string; url: string }, AppError>>`, `deleteObject(key: string) => Promise<void>`, `getPublicUrl(key: string) => string | null`.

— `sad.md §5 & §8, StoragePort, abridged` · full text: [sad.md](../sad.md)

## Acceptance criteria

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

- [ ] Install `uploadthing` (`^7.x`) in `package.json` (`BypassSandbox: true` per Windows pnpm rules during `/sdd:implement`).
- [ ] Create `src/shared/storage/port.ts` with `MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024`, binary magic-byte signatures for JPEG (`FF D8 FF`), PNG (`89 50 4E 47 0D 0A 1A 0A`), and WebP (`RIFF....WEBP`), SVG/text rejection, and `StoragePort` interface.
- [ ] Create `src/shared/storage/uploadthing-adapter.ts` wrapping UploadThing `UTApi` using server-generated opaque keys (`<warehouseId>/<uuidv7>.<ext>`) and structured failure logging on `deleteObject` errors.
- [ ] Export storage contract and helpers via `src/shared/storage/index.ts`.
- [ ] Write unit tests in `src/shared/storage/port.test.ts` covering valid JPEG/PNG/WebP headers, oversized `> 2 MB` rejection, `<svg>` / HTML / spoofed-extension rejection, empty files, and in-memory `StoragePort` behavior.

## Edge cases

| Case | Behaviour |
|---|---|
| `<svg>` payload renamed to `.png` with `image/png` MIME hint | Magic-byte inspector rejects because bytes do not match PNG signature (`catalog.invalid_thumbnail_format`) |
| `2,097,153` byte JPEG (> 2 MB) | Rejected before external storage call with `VALIDATION_ERROR` (`catalog.thumbnail_too_large`) |
| `UploadThing` env token unconfigured in local dev/CI unit tests | Adapter returns structured `INTERNAL_ERROR` / unit tests inject in-memory `StoragePort` double cleanly |

## Definition of Done

- [ ] `src/shared/storage/` exports `StoragePort`, `inspectAndValidateRasterThumbnail`, and UploadThing `7.x` adapter cleanly within Biome module rules.
- [ ] Unit tests in `src/shared/storage/port.test.ts` pass for JPEG/PNG/WebP header validation, SVG/spoofed/`> 2 MB` rejection, and adapter contract.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
