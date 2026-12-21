---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead"]
updated_at: "2026-12-15"
feature_size: "M"
ticket: "roadmap-step-6-inbound-receiving"
---

# 0007 — Compose cross-module IoC ports in src/instrumentation.ts Composition Root

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Nazarii Lesniak, Architect

## Context

Brownfield analysis revealed that `src/instrumentation.ts` currently invokes `registerInventoryCrossModuleProviders()`, which registers single-slot setters (`setBinOccupancyProvider` in `topology` and `setCatalogUsageProvider` in `catalog`) with hardcoded `hasOpenTasks: false` and `hasInboundAsnReferences: false`, while `warehouses`'s `setActiveWorkProvider` remains a no-op (and is currently non-transactional and only consulted by the read-only `ActiveCartBanner`, never by `updateMemberRoles`, `removeWarehouseMember`, or `leaveWarehouse`). Furthermore, `topology`'s `InventoryFreezeRedirectPort` currently returns only `{ redirectedCount, unplacedCount }` without the commitment-to-targetBin mappings needed to update `Putaway Task` records on `Soft Freeze`. Step 6 (`inbound` and `tasks`) must participate cleanly in all of these checks and prevent `inventory` manual bin-to-bin moves from poaching stock staged for open `Putaway Task` records (AC-14a–f).

## Decision drivers

- AC-14 (a–f): cross-context invariants spanning `inventory`, `topology`, `catalog`, `warehouses`, `inbound`, and `tasks`, including transactional AC-14(d) role-revocation/removal/departure blocking and AC-14(b) `Soft Freeze` task redirection.
- `docs/adr/0002` & `biome.json`: `noImportCycles: "error"` and strict 4-layer vertical module isolation; no module may import another module's internals.
- Extensibility for Step 7 (`outbound-picking`) and Step 8 (`audit`), which will also plug into `BinOccupancyPort`, `CatalogUsagePort`, and `ActiveWorkProviderPort`.

## Considered options

1. **Central Composition Root in `src/instrumentation.ts` + transactional port extensions** — Each module exports its own read/reaction adapter via its public barrel (`inventory.hasNonEmptyVirtualCartInTx`, `tasks.activeTaskAdapter`, `tasks.syncTasksAfterSoftFreezeInTx`, `tasks.stagedPutawayQuantity`, `inbound.catalogUsageAdapter`); `src/instrumentation.ts` composes them into unified implementations of `BinOccupancyPort`, `CatalogUsagePort`, `ActiveWorkProviderPort` (extended with transactional `hasActiveWorkInTx` called inside `warehouses` staff/leave mutations), `InventoryFreezeRedirectProvider` (extended to pass redirected/unplaced commitment mappings to `tasks`), and a new `StagedPutawayGuardPort` on `inventory`.
2. **Additive multi-listener arrays inside each port owner (`warehouses`, `topology`, `catalog`)** — Convert each single-slot setter into a `registerXProvider()` array that each module appends to on import side-effects.
3. **Per-request dependency injection wired in `src/app/` Route Handlers and Server Actions** — Pass composed port objects explicitly as function arguments from `src/app/` into every service call.

## Decision outcome

**Chosen:** Option 1 (Central Composition Root in `src/instrumentation.ts` + transactional port extensions). Unlike Option 2, it avoids fragile module-import-order side effects in Next.js serverless bundles; unlike Option 3, it keeps thin `src/app/` routes clean and ensures every use case (including nested cross-module calls) always sees the full composed guards.

## Consequences

**Positive**
- Zero circular dependencies; satisfies Biome `noImportCycles: "error"` and `docs/adr/0002` layer rules.
- Step 7 (`outbound-picking`) and Step 8 (`audit`) simply register additional contributors in `src/instrumentation.ts` without touching existing modules.

**Negative**
- Adds wiring boilerplate in `src/instrumentation.ts` and requires integration tests to initialize the Composition Root before running cross-module scenarios.

**Neutral**
- `registerInventoryCrossModuleProviders()` is refactored or wrapped by a top-level `registerWorkspaceCrossModuleProviders()` in `src/instrumentation.ts`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0003-orchestrate-cross-module-writes-in-single-database-transaction]]
