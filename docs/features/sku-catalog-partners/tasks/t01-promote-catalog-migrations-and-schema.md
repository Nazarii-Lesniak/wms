---
id: T1
title: "Promote catalog SQL migrations (01–08) and add Drizzle schema"
layer: "migration"
deps: []
blocks: ["T6", "T7", "T17"]
acs: ["AC-01", "AC-03", "AC-05", "AC-07", "AC-09", "AC-10", "AC-11"]
files_hint:
  - "docs/features/sku-catalog-partners/migrations/01_create_sku_categories.up.sql"
  - "docs/features/sku-catalog-partners/migrations/01_create_sku_categories.down.sql"
  - "docs/features/sku-catalog-partners/migrations/02_create_skus.up.sql"
  - "docs/features/sku-catalog-partners/migrations/02_create_skus.down.sql"
  - "docs/features/sku-catalog-partners/migrations/03_create_sku_packaging.up.sql"
  - "docs/features/sku-catalog-partners/migrations/03_create_sku_packaging.down.sql"
  - "docs/features/sku-catalog-partners/migrations/04_create_catalog_barcodes.up.sql"
  - "docs/features/sku-catalog-partners/migrations/04_create_catalog_barcodes.down.sql"
  - "docs/features/sku-catalog-partners/migrations/05_create_batches.up.sql"
  - "docs/features/sku-catalog-partners/migrations/05_create_batches.down.sql"
  - "docs/features/sku-catalog-partners/migrations/06_create_batch_hold_events.up.sql"
  - "docs/features/sku-catalog-partners/migrations/06_create_batch_hold_events.down.sql"
  - "docs/features/sku-catalog-partners/migrations/07_create_partners.up.sql"
  - "docs/features/sku-catalog-partners/migrations/07_create_partners.down.sql"
  - "docs/features/sku-catalog-partners/migrations/08_create_upload_rate_limit_events.up.sql"
  - "docs/features/sku-catalog-partners/migrations/08_create_upload_rate_limit_events.down.sql"
  - "src/shared/db/schema/catalog.ts"
  - "src/shared/db/schema/catalog.test.ts"
  - "src/shared/db/schema/index.ts"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Promote catalog SQL migrations (01–08) and add Drizzle schema

## Place in the sequence

- **Blocked by:** None · **Blocks:** T6 — Implement Drizzle category, SKU, barcode registry, and packaging repositories, T7 — Implement Drizzle batch, append-only hold event, partner, and upload rate-limit repositories, T17 — Add PostgreSQL 18 concurrency/security integration tests and desktop + mobile Playwright E2E suite · **Wave:** 1 (foundation — starts in parallel with T2, T3, T4, T5).
- **Lane:** `layer: migration` (serialized migration sequence; promotes staged SQL `01`–`08` into live `migrations/0013`–`0020`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to create SKUs with unique codes, optional normalized barcodes, integer Base UoM, optional metric weight/dimensions, and batch/expiry flags, edit mutable fields, softly deactivate or reactivate SKUs within active-SKU quotas, and hard-delete unused SKUs
> **So that** the warehouse product master stays accurate within Free-tier and Sandbox limits without corrupting inventory history.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task promotes the 8 staged transactional SQL migration pairs into live `migrations/` and adds the matching Drizzle ORM table definitions in `src/shared/db/schema/catalog.ts`.

## Inlined context

> **Chosen:** Option 1 (Dedicated `catalog_barcodes` registry table + pure-domain 5-segment Bin syntax guard + read-only `hasBinCanonicalAddressInTx` on `topology/index.ts`). A database-level `UNIQUE(warehouse_id, normalized_barcode)` constraint guarantees zero cross-entity barcode races.
>
> — `adr/0002, Decision outcome, abridged` · full text: [ADR-0002](../adr/0002-enforce-warehouse-barcode-uniqueness-via-registry-and-topology-facade.md)

> **Chosen:** Option 1 (Materialized `is_held` + `current_hold_reason_code` on `batches` updated atomically with append-only `batch_hold_events`). Mirrors `topology`'s `bins.is_frozen` + `bin_freeze_events` pattern.
>
> — `adr/0006, Decision outcome, abridged` · full text: [ADR-0006](../adr/0006-persist-batch-hold-state-with-append-only-hold-events.md)

> **Hard rule:** PostgreSQL 18, app-generated monotonic RFC 9562 UUIDv7 primary keys (`generateUuidV7()`), non-abbreviated `snake_case`, declarative `CHECK` constraints (zero triggers/SPs), and `ON DELETE CASCADE` on `warehouses(id)` and composite intra-warehouse FKs for atomic `Danger Zone` deletion.
>
> — `data-model.md §Overview & §Entities, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Promote staged SQL pairs into `migrations/0013`–`0020` and model identically in `src/shared/db/schema/catalog.ts`:

| Staged pair | Live prefix | Table & key constraints |
|---|---|---|
| `01_create_sku_categories.{up,down}.sql` | `0013_create_sku_categories` | `sku_categories`: `uq_sku_categories_warehouse_id_id`, `uq_sku_categories_warehouse_name_lower` |
| `02_create_skus.{up,down}.sql` | `0014_create_skus` | `skus`: `uq_skus_warehouse_id_id`, `uq_skus_warehouse_sku_code`, `CHECK (NOT requires_expiry OR track_batches)` |
| `03_create_sku_packaging.{up,down}.sql` | `0015_create_sku_packaging` | `sku_packaging`: `base_uom_multiplier >= 2`, `uq_sku_packaging_sku_tier_name_lower` |
| `04_create_catalog_barcodes.{up,down}.sql` | `0016_create_catalog_barcodes` | `catalog_barcodes`: `UNIQUE (warehouse_id, normalized_barcode)`, exclusive `sku_id` vs `sku_packaging_id` `CHECK` |
| `05_create_batches.{up,down}.sql` | `0017_create_batches` | `batches`: `UNIQUE (warehouse_id, sku_id, batch_number)`, materialized `is_held` + `current_hold_reason_code` `CHECK` |
| `06_create_batch_hold_events.{up,down}.sql` | `0018_create_batch_hold_events` | `batch_hold_events`: append-only (no `updated_at`), action-scoped `reason_code`, mandatory `other` `note` |
| `07_create_partners.{up,down}.sql` | `0019_create_partners` | `partners`: `UNIQUE (warehouse_id, partner_code)`, `role_type IN ('supplier','customer','both')` |
| `08_create_upload_rate_limit_events.{up,down}.sql` | `0020_create_upload_rate_limit_events` | `upload_rate_limit_events`: FK `account_holder_id -> users(id) CASCADE`, `(account_holder_id, created_at DESC)` |

— `data-model.md §Entities & §Indexes, all tables, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01 (US-01) — happy
> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse
> **When** the WMS Operator / Dispatcher creates a SKU Category with a non-empty single-string name (trimmed, preserving display case, unique case-insensitively across active and inactive SKU Categories in that warehouse), renames an existing SKU Category, softly deactivates or reactivates a SKU Category, or hard-deletes an empty SKU Category referenced by zero active and zero inactive SKUs
> **Then** the system records the SKU Category in that warehouse, confirms the change, preserves historical SKU links on deactivation, and permanently removes an empty SKU Category upon deletion.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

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

### AC-07 (US-04) — happy
> **Given** an authorized WMS Operator / Dispatcher manages SKU Packaging for a SKU in the active warehouse (the parent SKU must be active to add a new tier, while existing tiers may also be maintained, softly deactivated, or hard-deleted on an inactive SKU)
> **When** the WMS Operator / Dispatcher adds a SKU Packaging tier with a non-empty single-string tier name (trimmed, preserving display case, unique case-insensitively across active and inactive tiers for that SKU), an integer Base UoM conversion multiplier (`≥ 2`), an optional unique warehouse barcode (following the same trimmed uppercase printable ASCII 1–64 character rule preserving leading zeros; blank input treated as absent), and optional positive metric weight and dimensions (up to 2 decimal places), updates mutable packaging metadata (tier name, weight, dimensions, or barcode while unused), softly deactivates or reactivates a tier, or hard-deletes an unused SKU Packaging tier
> **Then** the system normalizes the packaging barcode, saves the SKU Packaging tier bound to that SKU, confirms creation, and persists allowed metadata edits or clean removals.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-09 (US-05) — happy
> **Given** an authorized WMS Operator / Dispatcher manages a Batch in the active warehouse (the target SKU must be active and have `track_batches` enabled to register a new Batch; existing strictly unused Batches may still be hard-deleted even if the parent SKU is later deactivated)
> **When** the WMS Operator / Dispatcher registers a Batch with a non-empty normalized batch number (trimmed uppercase ASCII alphanumeric or hyphen/underscore/dot/slash with no internal whitespace, 1–64 characters, unique per `(warehouse, SKU, batch_number)`), an optional manufacturing date, and an expiry date (mandatory when `requires_expiry` is enabled on the SKU, optional otherwise), or updates manufacturing/expiry dates or hard-deletes a strictly unused Batch that has zero stock, zero document references, and zero Batch Hold history records
> **Then** the system records the Batch in that warehouse with unheld status, displays its lot and expiry metadata alongside the SKU, persists allowed pre-use date corrections (enforcing `requires_expiry` and date order), and permanently removes strictly unused Batches upon deletion.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 (US-06) — happy
> **Given** an authorized Warehouse Manager / Supervisor inspects an existing Batch in the active warehouse (regardless of whether the parent SKU is currently active or inactive)
> **When** the Warehouse Manager / Supervisor places a Batch Hold on an unheld Batch using a hold Reason Code (`Quality / Contamination Hold`, `Supplier Recall`, `Damaged / Compromised Lot`, `Expired / Near-Expiry Hold`, or `Other`) or lifts an existing Batch Hold using a release Reason Code (`Issue Resolved / Cleared`, `Re-inspection Passed`, `Hold Placed in Error`, or `Other`), with a mandatory explanation when `Other` is selected
> **Then** the system updates the Batch Hold state, appends an immutable hold-history record containing actor, timestamp, action, Reason Code, and explanation/note, blocks new outbound allocations for that Batch while keeping stock visible, and surfaces any active allocations or open picking counts reported by the cross-module usage boundary.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-11 (US-07) — happy
> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse
> **When** the WMS Operator / Dispatcher creates a Partner in the unified directory with a unique normalized partner code (trimmed uppercase ASCII alphanumeric/hyphen/underscore, 1–40 characters, unique across active and inactive Partners in that warehouse), non-empty single-string name, role type (`supplier`, `customer`, or `both`), and optional structured contact fields (contact name, work email, and business phone), updates Partner fields, softly deactivates or reactivates a Partner, or hard-deletes a strictly unused Partner
> **Then** the system stores the Partner in that warehouse, confirms the update, allows soft deactivation even when open ASNs or outbound orders exist (keeping deactivated Partners visible on historical and existing open documents while excluding them from new document selection), and permanently removes strictly unused Partners upon deletion.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Promote `docs/features/sku-catalog-partners/migrations/01..08_*.{up,down}.sql` into `migrations/0013`–`0020` verbatim.
- [ ] Write Drizzle schema definitions, constraints, and exported record types in `src/shared/db/schema/catalog.ts` and re-export in `src/shared/db/schema/index.ts`.
- [ ] Add `src/shared/db/schema/catalog.test.ts` verifying table names, column names, check constraints, and foreign keys match `0013`–`0020`.
- [ ] Run migration up/down/up verification against PostgreSQL 18 when `DATABASE_URL` is configured.

## Edge cases

| Case | Behaviour |
|---|---|
| `Danger Zone` warehouse delete (`DELETE FROM warehouses`) | Composite tenant-safe `ON DELETE CASCADE` FKs across all 7 tenant-scoped catalog tables drop cleanly in any delete order |
| Partial `requires_expiry = TRUE` with `track_batches = FALSE` | DB `CHECK (NOT requires_expiry OR track_batches)` rejects inconsistent rows |
| Same barcode inserted across `skus` and `sku_packaging` | `uq_catalog_barcodes_warehouse_barcode` raises PG `23505` even under concurrent transactions |
| Schema unit tests run without live PG | `catalog.test.ts` inspects Drizzle table metadata purely without network calls |

## Definition of Done

- [ ] Staged migrations `01`–`08` are promoted to `migrations/0013`–`0020` and apply/rollback/re-apply cleanly against PostgreSQL 18.
- [ ] `src/shared/db/schema/catalog.ts` + `src/shared/db/schema/index.ts` compile and pass `src/shared/db/schema/catalog.test.ts`.
- [ ] Every Hard Rule inlined above holds (`non-abbreviated snake_case`, UUIDv7, no triggers/SPs).
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
