---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-21"
feature_size: "L"
ticket: "Step 7 — outbound-fulfillment"
---

# 0007 — Wire outbound AC-16 cross-context guards through the central src/instrumentation.ts Composition Root

- **Status:** Accepted
- **Date:** 2026-12-21
- **Deciders:** Architect, Nazarii Lesniak

## Context

`outbound-fulfillment` AC-16 enforces cross-module invariants owned by other domains: (a) `inventory` manual `Storage` moves must retarget `Allocated` order pointers oldest-first and block moves of `In Picking` stock; (b) `topology` bin deactivation and `Soft Freeze` must block removing/freezing the last active `Packing`/`Expedition` bin with in-flight orders or the last active `Quarantine` bin with open `Checker` discrepancy holds; (c) `catalog` must know when `SKU`, `SKU Packaging`, `Batch`, or `Partner` records are referenced by outbound orders; and (d) `warehouses` must display the `Active Task/Cart Banner` and block revoking `Picker / Storekeeper`, removing members, or voluntary departure while holding an active picking/`Putback Task` or non-empty `cart_user_<id>`. Biome enforces `noImportCycles: "error"`.

## Decision drivers

- Biome 2 `noImportCycles: "error"` and `noRestrictedImports` (`docs/adr/0002`).
- Existing `src/instrumentation.ts` Composition Root established in Step 6 (`inbound-receiving` ADR-0007).
- Spec AC-16a–e: zero orphaned allocation pointers, zero deadlocked staging/quarantine zones, and zero stranded virtual carts on role revocation or departure.

## Considered options

1. **Extend existing IoC ports in `src/instrumentation.ts`** — Wire `outbound` adapters into an upgraded `setReservationRelocationProvider` (`inventory`, returning `Result<void, AppError>` inside `withResultTransaction` before `updateQuantBalancesInTx` so `In Picking` moves roll back cleanly), `setBinOccupancyProvider` (`topology`), `setCatalogUsageProvider` (`catalog`), and `setActiveWorkProvider` (`warehouses`, branching `summary`/`resumePath` by `task_type` and covering `bound_pending`), composing `inventory` + `inbound` + `tasks` + `outbound` in one central Composition Root.
2. **Introduce a dedicated `src/shared/guards/` cross-module mediator or PostgreSQL triggers/views** — Move shared cross-context guard interfaces into `src/shared/` or enforce occupancy/relocation guards via database triggers instead of the `src/instrumentation.ts` Composition Root.

## Decision outcome

**Chosen:** Option 1. Composing `outbound` adapters inside `src/instrumentation.ts` satisfies every AC-16 cross-context invariant transactionally while keeping the module dependency graph strictly acyclic under Biome 2.

## Consequences

**Positive**
- Zero circular dependencies; `inventory`, `topology`, `catalog`, and `warehouses` remain decoupled from `outbound`.
- Reuses `ReservationRelocationPort`, `BinOccupancyPort`, `CatalogUsagePort`, and `ActiveWorkProviderPort` already defined in the codebase.

**Negative**
- Integration test suites that exercise cross-module guards directly must invoke `registerWorkspaceCrossModuleProviders()` in test setup (matching Step 6's integration test pattern).

**Neutral**
- `topology` `BinOccupancyPort` is extended with a `canFreezeOrDeactivateZoneBinInTx` check so last-active `Packing`, `Expedition`, and `Quarantine` bin protection runs inside the same transaction as `softFreezeBin` and `deactivateBin`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0004-extend-unified-warehouse-tasks-for-pick-putback-and-blind-recount]]
