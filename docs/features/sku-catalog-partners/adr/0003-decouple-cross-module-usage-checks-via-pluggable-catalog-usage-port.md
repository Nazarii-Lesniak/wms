---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-13"
feature_size: "M"
ticket: "sku-catalog-partners"
---

# 0003 — Decouple cross-module usage checks via pluggable CatalogUsagePort

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Nazarii Lesniak, Architect

## Context

`sku-catalog-partners` ships in Wave 3 before `inventory` (Step 5), `inbound` (Step 6), and `outbound` (Step 7). However, `spec.md` (AC-05, AC-08, AC-10, AC-11b) requires `catalog` to block post-use mutations, hard-deletes, incompatible Partner role narrowing, and stock-bound SKU deactivations, and to surface active picking allocations when placing a `Batch Hold`.

## Decision drivers

- Wave 3 parallel-safety boundary (`docs/roadmap.md`, `spec.md` §1) — no premature placeholder tables for downstream modules.
- Single-owner inventory encapsulation (`docs/adr/0002`, `biome.json` blocks `@/shared/db/schema/inventory` outside `inventory/infrastructure`).
- Verifiability of all cross-context invariants (`AC-11b`) in Wave 3 CI via controlled test doubles.

## Considered options

1. **Pluggable `CatalogUsagePort` interface defaulting to `noopCatalogUsageProvider`** — Define `CatalogUsagePort` in `src/modules/catalog/application/ports.ts` (mirroring `topology`'s `BinOccupancyPort` and `warehouses`'s `ActiveWorkProviderPort`) with `setCatalogUsageProvider()` registration for Steps 5–7.
2. **Push-based usage flags/counters on `catalog` tables updated by downstream modules** — Store boolean/counter usage columns (e.g., `has_stock_or_documents`, `active_allocation_count`) on `catalog` tables and require `inventory`, `inbound`, and `outbound` to call `catalog` mutation hooks on every stock or document lifecycle event.

## Decision outcome

**Chosen:** Option 1 (Pluggable `CatalogUsagePort`). It avoids schema churn and ownership violations across `inventory`, `inbound`, and `outbound`, matches the proven Wave 3 pattern in `topology`, and lets Wave 3 unit/integration tests verify every `AC-11b` guard deterministically via test doubles.

## Consequences

**Positive**
- Zero premature placeholder tables or cross-module schema coupling.
- Consistent architectural pattern across `warehouses`, `topology`, and `catalog`.
- Enables deterministic testing of `AC-05`, `AC-08`, `AC-10`, and `AC-11b` in Wave 3 CI.

**Negative**
- Steps 5, 6, and 7 must wire their live usage providers into `setCatalogUsageProvider()` (or a composite provider) during bootstrap; forgetting to wire one would leave that check returning unused.

**Neutral**
- Live intra-module catalog references (`SKU Category -> SKU`, `SKU -> SKU Packaging`, `SKU -> Batch`, `Batch -> Batch Hold events`) are always queried directly inside `catalog`'s own PostgreSQL transaction, never through `CatalogUsagePort`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5, §11
- Related ADR: [[0006-persist-batch-hold-state-with-append-only-hold-events]]
