---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-14"
feature_size: "L"
ticket: "inventory-ledger"
---

# 0009 — Expose Dual-Tier Inventory Facade (External UI Actions + In-Transaction Step 6-9 Primitives) with Cold-Start IoC Registration

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Nazarii Lesniak (Architect / Tech Lead)

## Context

`src/modules/inventory` must serve both user-facing Step 5 UI workflows (`SCR-01`–`SCR-08`, subject to `≤ 60 req/min` write rate limiting per `spec.md` §6.1) and high-throughput internal transactional calls from Steps 6–9 (`inbound`, `outbound`, `tasks`, `audit`, `sandbox`, `analytics`, which must execute inside the caller's `withTransaction()` without rate-limit throttling). Simultaneously, `topology` and `catalog` must execute live `inventory` occupancy, `Soft Freeze` redirect, and capacity/rule checks (`AC-12`) even on cold-started Vercel serverless Server Actions where `/inventory` has not been visited, without creating static `topology -> inventory` or `catalog -> inventory` import cycles banned by `biome.json` (`noImportCycles: "error"`).

## Decision drivers

- `spec.md` §6.1 & `AC-11` / `AC-13`: External write rate limiting (`≤ 60 req/min`) must not throttle internal batch `FEFO / FIFO Allocation` or `expected` commitment primitives, while all service boundaries must re-verify roles/workflows.
- `docs/adr/0002`, `docs/adr/0003`, & `biome.json`: Strict `noImportCycles: "error"`, single `src/modules/inventory/index.ts` facade, and shared `DatabaseTransaction` (`tx`) participation across sibling modules.

## Considered options

1. **Dual-tier public `index.ts` facade (external UI/query/action APIs + trusted `*InTx` Step 6–9 primitives) paired with Next.js `src/instrumentation.ts` cold-start IoC registration** — Separates rate-limited `(userId, warehouseId)` UI entrypoints from unthrottled `(tx, actorContext, input)` primitives (`allocateAvailableStockInTx`, `releaseAllocatedStockInTx`, `suggestPutawayBinInTx`, `reserveExpectedStockInTx`, `redirectExpectedOnSoftFreezeInTx`, `releaseExpectedStockInTx`, `postSupplierReceiptInTx`, `postCartPickInTx`, `postCartPutbackInTx`, `postCartDispatchInTx`), and invokes idempotent `registerInventoryCrossModuleProviders()` inside `src/instrumentation.ts` (`register()`), `workspace-guard.ts`, and integration test setup.
2. **Dual-tier public `index.ts` facade with per-route and per-Server-Action IoC registration wrappers inside `src/app/` and presentation entrypoints** — Keeps the identical `*InTx` primitives and external UI APIs, but triggers `registerInventoryCrossModuleProviders()` explicitly inside `src/app/[locale]/w/[warehouseId]/layout.tsx` and every `topology`/`catalog` Server Action wrapper rather than introducing `src/instrumentation.ts`.

## Decision outcome

**Chosen:** Option 1 (Dual-tier facade + `src/instrumentation.ts` IoC registration). It enables atomic multi-module transactions for Steps 6–9 without external rate-limit false positives, guarantees that cold-started `topology` and `catalog` Server Actions always enforce live `AC-12` inventory guards, and maintains zero circular imports in `biome.json`.

## Consequences

**Positive**
- Atomic cross-module persistence for Steps 6–9 (`inbound`, `outbound`, `tasks`, `audit`, `sandbox`) over one shared PostgreSQL transaction handle.
- Zero cold-start bypass of `BinOccupancyPort`, `InventoryFreezeRedirectPort`, or `CatalogUsagePort` on Vercel serverless invocations.

**Negative**
- Introduces `src/instrumentation.ts` for runtime provider wiring and requires integration tests exercising `topology`/`catalog` cross-context locks to invoke `registerInventoryCrossModuleProviders()` in test setup.

**Neutral**
- `src/app/` remains strictly routing-only and imports `inventory` exclusively via `@/modules/inventory`.

## Links

- Spec: [[../spec.md]] (`US-04`, `US-05`, `AC-11`, `AC-12`, `AC-13`, §6.1)
- SAD: [[../sad.md]] §5, §6, §8
- Related ADR: [[./0007-enforce-cross-context-locks-via-transactional-ioc-ports.md]]
