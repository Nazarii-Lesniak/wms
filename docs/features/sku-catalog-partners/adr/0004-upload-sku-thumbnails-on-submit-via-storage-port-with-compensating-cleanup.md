---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-13"
feature_size: "M"
ticket: "sku-catalog-partners"
---

# 0004 — Upload SKU thumbnails on submit via StoragePort with compensating cleanup

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Nazarii Lesniak, Architect

## Context

`spec.md` (AC-06, AC-06b, §6.1) allows an optional single raster thumbnail (`JPEG`, `PNG`, `WebP`, `≤ 2 MB`) per SKU, validated via file header bytes, rate-limited to `15` uploads per trailing 60-second window per `Account Holder`, and stored on UploadThing Free (`2 GB` cap). `docs/adr/0003` prohibits external HTTP calls inside PostgreSQL transactions (`withTransaction()`).

## Decision drivers

- Zero orphaned media keys on cancelled forms, failed saves, replacements, or unused SKU deletions (`spec.md` §6 NFR, §7 KPI).
- Security against stored XSS (`SVG`/HTML) and spoofed MIME types (`spec.md` §6.1).
- Strict `$0` hosting ceiling (`2 GB` UploadThing Free cap) and `p95 ≤ 1500 ms` upload-to-confirm latency (`spec.md` §6 NFR).
- Zero external HTTP calls inside `withTransaction()` (`docs/adr/0003`).

## Considered options

1. **Server-side submit-time upload via `StoragePort` outside `withTransaction()` with compensating cleanup** — Materialize `src/shared/storage/` (`StoragePort` + UploadThing `7.x` adapter). On form submit, validate auth/role, size (`≤ 2 MB`), magic-byte header (`JPEG`/`PNG`/`WebP`), and durable `pg_advisory_xact_lock` trailing-60s rate limit (`15/min`), upload to UploadThing *before* opening `withTransaction()`, persist the opaque key in PostgreSQL, and execute compensating `deleteObject()` if the DB transaction fails (new key) or after commit (superseded/removed key).
2. **Dedicated multipart Route Handler for submit-time upload (`POST /api/w/[warehouseId]/catalog/skus`)** — Handle SKU create/edit submissions with attached thumbnails through a separate Next.js Route Handler instead of `"use server"` Server Actions, keeping non-thumbnail mutations on Server Actions.

## Decision outcome

**Chosen:** Option 1 (Server-side submit-time upload via `StoragePort`). Submitting the file only on form save guarantees zero orphaned media when a user cancels or abandons a form, allows strict server-side magic-byte inspection before any bytes reach UploadThing, and avoids requiring a background cron job on Vercel Free.

## Consequences

**Positive**
- Zero orphaned media on cancelled/abandoned forms without needing a scheduled garbage-collection job.
- Server-side file-header inspection blocks `SVG`, HTML, and spoofed files before external storage is touched.
- `StoragePort` in `src/shared/storage/` decouples `catalog` from UploadThing SDK specifics and enables deterministic in-memory test doubles in CI.

**Negative**
- Thumbnail bytes (`≤ 2 MB`) pass through the Next.js Server Action payload (`next.config.ts` `experimental.serverActions.bodySizeLimit` must accommodate `≥ 3 MB` for multipart overhead).
- If a compensating `deleteObject()` fails transiently after a DB error or replacement, the failed key must be logged with structured context for operational visibility.

**Neutral**
- External thumbnail reads on `SCR-01`/`SCR-02` render a non-blocking fallback placeholder if UploadThing is transiently unreachable (`AC-06b`).

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5, §6, §11
- Related ADR: [[0001-use-hybrid-ssr-and-server-actions-for-catalog-ui]]
