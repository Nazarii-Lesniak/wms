---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-13"
feature_size: "M"
ticket: "sku-catalog-partners"
---

# 0002 — Enforce warehouse barcode uniqueness via registry table and topology facade

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Nazarii Lesniak, Architect

## Context

`spec.md` (AC-04, AC-08) requires a single warehouse-wide unique normalized barcode pool across both `SKU` and `SKU Packaging` tiers (active and inactive), and requires rejecting any barcode that collides with an existing active or inactive `Bin` canonical address or matches the 5-segment Bin address syntax. Under Biome layer boundaries (`biome.json`), `catalog` cannot query `topology` tables directly.

## Decision drivers

- Zero duplicate codes or barcodes under concurrent writes (`spec.md` §6 NFR).
- Strict Biome 2 module encapsulation (`docs/adr/0002` — no cross-module DB schema imports).
- Fast normalized barcode lookup (`p95 ≤ 200 ms` up to 500 SKUs, `spec.md` §6 NFR).

## Considered options

1. **Dedicated `catalog_barcodes` registry table + pure-domain 5-segment Bin syntax guard + read-only `hasBinCanonicalAddressInTx` on `topology/index.ts`** — Maintain a single `UNIQUE(warehouse_id, normalized_barcode)` table owned by `catalog` (pointing to either `sku_id` or `sku_packaging_id`), validate against 5-segment Bin syntax in pure domain code, and call a narrow read-only `topology` facade method inside `withTransaction()`.
2. **Separate unique indexes on `skus.barcode` and `sku_packaging.barcode` with application-level cross-table checks** — Check both tables in application code under a warehouse row lock without a unified unique constraint.

## Decision outcome

**Chosen:** Option 1 (Dedicated `catalog_barcodes` registry table + `topology` facade). A database-level `UNIQUE(warehouse_id, normalized_barcode)` constraint guarantees zero cross-entity barcode races even without locking the entire warehouse on every packaging edit, while the narrow `topology` facade preserves Biome boundaries.

## Consequences

**Positive**
- PostgreSQL enforces cross-entity (`SKU` ↔ `SKU Packaging`) barcode uniqueness atomically at the storage layer.
- Barcode search (`AC-12`) can resolve any SKU or packaging barcode via a single indexed lookup on `catalog_barcodes`.
- Preserves strict module boundaries between `catalog` and `topology`.

**Negative**
- Adds one extra table (`catalog_barcodes`) and requires keeping it in sync on SKU/packaging create, barcode edit, and hard-delete within `withTransaction()`.
- Requires adding a small read-only `hasBinCanonicalAddressInTx` export to `src/modules/topology/index.ts`.

**Neutral**
- When a `SKU` or `SKU Packaging` tier is softly deactivated, its `catalog_barcodes` row remains reserved per `spec.md` §8 default until hard-deleted (if unused) or explicitly cleared before operational use.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0005-serialize-active-sku-quotas-with-warehouse-row-lock]]
