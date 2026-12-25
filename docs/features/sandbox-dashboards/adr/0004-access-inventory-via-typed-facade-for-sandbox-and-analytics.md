---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
ticket: "Step 9 — sandbox-dashboards"
---

# 0004 — Access inventory via typed facade for sandbox and analytics

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Architect, Nazarii Lesniak

## Context

Foundational ADR-0002 and `biome.json` enforce a strict single-owner inventory boundary: `@/shared/db/schema/inventory` and `@/shared/db/schema/inventory/*` are forbidden everywhere outside `src/modules/inventory/infrastructure/**` and `src/shared/db/**`, and `noImportCycles` is an error. Both new modules in Step 9 need inventory access: `src/modules/analytics` needs indexed read-only projections (`Fill Rate` stock presence, `ABC Classification`, `Dead Stock`, daily external flow trends, `lost_and_found` / `Quarantine` shrinkage, and Overview stocked counts), and `src/modules/sandbox` needs transactional wipe, deterministic baseline seeding, and zero-discrepancy reconciliation inside `withResultTransaction`.

## Decision drivers

- Preserve foundational ADR-0002's single-owner inventory invariant and zero Biome rule regressions (`pnpm lint`).
- Keep compile-time TypeScript 7 type safety across Drizzle queries and `DatabaseTransaction` propagation.
- Prevent circular imports between `inventory`, `analytics`, and `sandbox`.

## Considered options

1. **Expose narrow, typed facade functions on `@/modules/inventory`** — Add read-only indexed analytics query functions (consumed by `analytics`) and transaction-scoped wipe/seed/reconcile helpers (consumed by `sandbox`) to `src/modules/inventory/index.ts`, maintaining a strict acyclic graph (`analytics -> inventory`, `sandbox -> inventory`).
2. **Expose coarse row-list getters on `@/modules/inventory` and aggregate in `analytics` TypeScript** — Keep `@/shared/db/schema/inventory` behind `@/modules/inventory`, fetch raw 90-day `Stock Ledger` and `Stock Quant` rows into application memory, and run `ABC Classification`, `Dead Stock`, and daily flow grouping in `analytics` TypeScript.
3. **Introduce PostgreSQL database views (`v_analytics_*`) queried via raw SQL** — Define SQL views in migrations and query them from `analytics` without importing Drizzle inventory schemas.

## Decision outcome

**Chosen:** Option 1. Keeping every inventory query and mutation behind `@/modules/inventory` preserves the repository's core single-owner invariant with zero Biome exceptions, maintains full Drizzle/TypeScript 7 type checking, and centralizes all `Stock Quant` / `Stock Ledger` / `Putaway Rule` schema coupling in one module.

## Consequences

**Positive**
- Zero changes to `biome.json` security/layer guardrails; `noImportCycles` remains cleanly satisfied.
- Any future schema evolution on `stock_quants` or `stock_ledger_entries` updates queries in `src/modules/inventory/infrastructure/` alone.
- `sandbox` reuses `inventory`'s own ledger/quant reconciliation primitives to guarantee `AC-03` (0 discrepancy).

**Negative**
- Adds a modest set of analytics-projection and sandbox-reset exports to `src/modules/inventory/index.ts`, slightly widening the inventory facade surface.

**Neutral**
- Read-only projections live in dedicated files under `src/modules/inventory/infrastructure/analytics-queries.ts` and `sandbox-seed-repository.ts` to avoid cluttering operational mutation code.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0003-use-xact-advisory-locks-and-additive-migrations-for-sandbox-reset]]
