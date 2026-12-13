---
id: T7
title: "Implement Drizzle batch, append-only hold event, partner, and upload rate-limit repositories"
layer: "infra"
deps: ["T1", "T2"]
blocks: ["T10", "T11"]
acs: ["AC-06b", "AC-09", "AC-09b", "AC-10", "AC-10b", "AC-11", "AC-11c", "AC-12"]
files_hint:
  - "src/modules/catalog/infrastructure/batch-repository.ts"
  - "src/modules/catalog/infrastructure/partner-repository.ts"
  - "src/modules/catalog/infrastructure/upload-rate-limit-repository.ts"
  - "src/modules/catalog/infrastructure/index.ts"
  - "src/modules/catalog/infrastructure/batch-partner-ratelimit-repos.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Implement Drizzle batch, append-only hold event, partner, and upload rate-limit repositories

## Place in the sequence

- **Blocked by:** T1 — Promote catalog SQL migrations and Drizzle schema, T2 — Domain normalization and invariants · **Blocks:** T10 — Batches & Batch Holds use cases, T11 — Partners & Queries · **Wave:** 2 (infrastructure — runs in parallel with T6).
- **Lane:** Own lane (`batch-repository.ts`, `partner-repository.ts`, `upload-rate-limit-repository.ts`, `infrastructure/index.ts`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to place or lift a Batch Hold with a mandatory Reason Code, inspect the append-only hold history, and see any affected active allocations
> **So that** quarantined or recalled lots are immediately blocked from new outbound allocations with an accountable audit trail.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task implements the PostgreSQL 18 Drizzle repositories for `batches`, strictly append-only `batch_hold_events`, `partners`, and the advisory-locked `upload_rate_limit_events` trailing-60-second `15/min` rate limiter.

## Inlined context

> `batch-repository.ts` (Drizzle queries for `batches` + `batch_hold_events`), `partner-repository.ts` (Drizzle queries for `partners`), `upload-rate-limit-repository.ts` (`pg_advisory_xact_lock` trailing-60s `15/min` upload rate limiter).
>
> — `sad.md §5, Building block view, abridged` · full text: [sad.md](../sad.md)

> **Chosen:** Option 1 (`batches` materialized hold state + append-only `batch_hold_events`). Lock target batch row `FOR UPDATE`, update `batches`, and `INSERT` an immutable row into `batch_hold_events`. Any `Batch` with `>= 1` row in `batch_hold_events` becomes permanently ineligible for date edits or hard-deletion.
>
> — `adr/0006, Decision outcome & Neutral consequences, abridged` · full text: [ADR-0006](../adr/0006-persist-batch-hold-state-with-append-only-hold-events.md)

> **Hard rule:** `upload_rate_limit_events` uses `pg_advisory_xact_lock` keyed per `Account Holder`, rejects attempts exceeding `15` in trailing 60 seconds with `retryAfterSeconds`, and opportunistically deletes expired rows (`<= NOW() - INTERVAL '60 seconds'`); `batch_hold_events` exposes zero update/delete methods (`data-model.md`).
>
> — `data-model.md §Entities, upload_rate_limit_events & batch_hold_events, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md)) and follow it. Do not guess.

## Data delta

Queries and mutates `batches`, `batch_hold_events`, `partners`, and `upload_rate_limit_events` (`0017`–`0020`):
- `batches`: `uq_batches_warehouse_sku_batch_number`, `idx_batches_warehouse_expiry_date`, `idx_batches_warehouse_held_sku`, `FOR UPDATE` row lock.
- `batch_hold_events`: append-only `INSERT` + newest-first `ORDER BY created_at DESC, id DESC` with `LEFT JOIN users` for `actorDisplayName`.
- `partners`: `uq_partners_warehouse_partner_code`, `idx_partners_warehouse_role_active`, keyset directory pagination + code/name search.
- `upload_rate_limit_events`: advisory lock per `accountHolderId`, count trailing 60s, record attempt, opportunistic pruning of expired rows.

— `data-model.md §Entities & §Indexes, Aggregate 2, Aggregate 3 & rate limit, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface (supplies repository contracts consumed by T10 and T11 use cases; partner filters align with `listPartners`).

— `contracts/openapi.yaml §paths /partners & /batches, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-06b (US-03) — error
> **Given** an authorized WMS Operator / Dispatcher attempts to upload a SKU thumbnail
> **When** the file exceeds `2 MB`, uses a disallowed or spoofed format (including `SVG` or mismatched file header bytes), exceeds the upload rate limit (`15` uploads per trailing 60-second window per Account Holder), or an external media read transiently fails during catalog viewing
> **Then** the system blocks invalid or throttled uploads on save with a clear plain-language explanation (including wait seconds when rate-limited) without uploading to external storage or mutating the SKU, and renders a non-blocking fallback placeholder when an external thumbnail is temporarily unreachable.
>
> — `spec.md §5, AC-06b, verbatim` · full text: [spec.md](../spec.md)

### AC-09 (US-05) — happy
> **Given** an authorized WMS Operator / Dispatcher manages a Batch in the active warehouse (the target SKU must be active and have `track_batches` enabled to register a new Batch; existing strictly unused Batches may still be hard-deleted even if the parent SKU is later deactivated)
> **When** the WMS Operator / Dispatcher registers a Batch with a non-empty normalized batch number (trimmed uppercase ASCII alphanumeric or hyphen/underscore/dot/slash with no internal whitespace, 1–64 characters, unique per `(warehouse, SKU, batch_number)`), an optional manufacturing date, and an expiry date (mandatory when `requires_expiry` is enabled on the SKU, optional otherwise), or updates manufacturing/expiry dates or hard-deletes a strictly unused Batch that has zero stock, zero document references, and zero Batch Hold history records
> **Then** the system records the Batch in that warehouse with unheld status, displays its lot and expiry metadata alongside the SKU, persists allowed pre-use date corrections (enforcing `requires_expiry` and date order), and permanently removes strictly unused Batches upon deletion.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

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

### AC-10b (US-06) — error
> **Given** an authorized Warehouse Manager / Supervisor attempts to change a Batch Hold state
> **When** the Batch is already in the requested hold state, or the Reason Code or required `Other` explanation is missing or blank
> **Then** the system blocks the action without appending a history record and explains in plain language that the Batch is already in that state or that a valid Reason Code and explanation are required.
>
> — `spec.md §5, AC-10b, verbatim` · full text: [spec.md](../spec.md)

### AC-11 (US-07) — happy
> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse
> **When** the WMS Operator / Dispatcher creates a Partner in the unified directory with a unique normalized partner code (trimmed uppercase ASCII alphanumeric/hyphen/underscore, 1–40 characters, unique across active and inactive Partners in that warehouse), non-empty single-string name, role type (`supplier`, `customer`, or `both`), and optional structured contact fields (contact name, work email, and business phone), updates Partner fields, softly deactivates or reactivates a Partner, or hard-deletes a strictly unused Partner
> **Then** the system stores the Partner in that warehouse, confirms the update, allows soft deactivation even when open ASNs or outbound orders exist (keeping deactivated Partners visible on historical and existing open documents while excluding them from new document selection), and permanently removes strictly unused Partners upon deletion.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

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

## Checklist

- [ ] Implement `BatchRepository` (`findByIdInTxForUpdate`, `createInTx`, `updateDatesInTx`, `deleteInTx`, `updateHoldStateInTx`, `countHoldEventsInTx`, `appendHoldEventInTx`, `listBySkuWithEvents`).
- [ ] Implement `PartnerRepository` (`findByIdInTxForUpdate`, `createInTx`, `updateInTx`, `setActiveInTx`, `deleteInTx`, `listDirectory` with role/status filters and keyset cursor pagination).
- [ ] Implement `UploadRateLimitRepository` (`consumeThumbnailUploadAttempt` matching `topology/infrastructure/bulk-rate-limit-repository.ts` using `pg_advisory_xact_lock`, trailing 60s window `15` limit, exact `retryAfterSeconds`, opportunistic pruning).
- [ ] Re-export all infrastructure classes and types in `src/modules/catalog/infrastructure/index.ts`.
- [ ] Add unit tests in `src/modules/catalog/infrastructure/batch-partner-ratelimit-repos.test.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| Actor user deleted after placing Batch Hold | `LEFT JOIN users` returns `actorDisplayName: null`; timeline falls back gracefully (`actor_user_id` is `ON DELETE SET NULL`) |
| 16th upload attempt across two warehouses within 60s | `UploadRateLimitRepository` blocks with `allowed: false` and `retryAfterSeconds >= 1` (`AC-06b`) |
| Batch has ≥ 1 `batch_hold_events` row even after hold released | `countHoldEventsInTx` returns `>= 1` so T10 blocks post-use date edit and hard-delete (`AC-09b`) |

## Definition of Done

- [ ] `BatchRepository`, append-only `batch_hold_events`, `PartnerRepository`, and `UploadRateLimitRepository` enforce strict `warehouse_id` / `account_holder_id` scoping.
- [ ] Unit tests in `src/modules/catalog/infrastructure/batch-partner-ratelimit-repos.test.ts` pass cleanly.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
