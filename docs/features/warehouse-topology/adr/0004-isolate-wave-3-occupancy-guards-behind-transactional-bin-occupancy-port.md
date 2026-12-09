---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-09"
feature_size: "M"
ticket: "warehouse-topology"
---

# 0004 — Isolate Wave 3 Occupancy Guards Behind a Transactional `BinOccupancyPort`

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** Nazarii Lesniak (Owner / Architect)

## Context

`warehouse-topology` (Wave 3) must block soft deactivation of any `Bin` holding current inventory balance (`on_hand`, `allocated`, or `expected`) or referenced by an open warehouse task, and must block hard-deletion of any `Bin` with any current or historical inventory movement, open or completed task, or `Soft Freeze` history record (`AC-07`, `AC-09`). While `Soft Freeze` history lives directly in `bin_freeze_events` and is checked live in Step 3, the `inventory` and `tasks` modules ship later in Steps 5–7 and will themselves import `@/modules/topology`, making direct imports from `topology` into `inventory` or `tasks` illegal under Biome's `noImportCycles: "error"`.

## Decision drivers

- **Wave 3 parallel safety & zero placeholder tables** (`spec.md` §1, §5 AC-09): Step 3 must ship cleanly without premature `stock_quants`, `stock_ledger`, or `tasks` tables, while verifying all occupied/historical guard branches via controlled test doubles.
- **Acyclic module graph** (`biome.json` `noImportCycles: "error"`, `docs/adr/0002`): Downstream operational modules (`inventory`, `tasks`, `inbound`, `outbound`, `audit`) depend on `@/modules/topology`; `topology` must never import them.
- **Transactional consistency when wired in Steps 5–7** (`docs/adr/0003`): Occupancy checks must run inside the same `withTransaction()` boundary as the `bins` row lock so stock cannot arrive between check and deactivation.
- **Consistency with Step 2 IoC precedent** (`docs/features/auth-warehouses-shell/sad.md` ADR-0006 `ActiveWorkProviderPort`): Matches the established inversion-of-control pattern already used by `src/modules/warehouses`.

## Considered options

1. **Read-only IoC `BinOccupancyPort` owned by `topology/application/ports.ts` (returning pure `BinOccupancySnapshot` defined in `topology/domain/`), executed inside the caller's `DatabaseTransaction` (`tx`), defaulting to `noopBinOccupancyProvider` in Wave 3** — Checks `bin_freeze_events` live and delegates stock/task occupancy & history to `BinOccupancyPort.getBinOccupancy(warehouseId, binId, tx)`; unit and integration tests inject controlled test doubles for every `AC-09` invariant; Steps 5–7 register a real composite adapter querying `stock_quants`, `stock_ledger`, and `tasks` inside `tx`.
2. **Denormalized occupancy counters and history flags stored on `bins` (`active_occupancy_count`, `has_operational_history`) pushed by `inventory`/`tasks` via `topology` facade** — Avoids runtime IoC provider wiring and keeps deactivation/delete queries purely local to `topology`, at the cost of adding premature operational columns in Step 3, coupling every hot-path stock movement and task state change to extra `bins` row writes (lock contention), and risking permanent counter drift if any future write path misses a decrement.

## Decision outcome

**Chosen:** Option 1 (Transactional read-only IoC `BinOccupancyPort`). It preserves `inventory` and `tasks` as single sources of truth for stock and task state, requires zero premature columns or placeholder tables in Step 3, keeps the module dependency graph strictly acyclic under Biome, runs inside `withTransaction()` for race-free future enforcement, and follows Step 2's proven `ActiveWorkProviderPort` pattern.

## Consequences

**Positive**
- Zero circular imports between `topology` and future `inventory`/`tasks` modules (`biome.json` stays green).
- Zero premature Step 5–7 columns or placeholder tables in Step 3 migrations.
- `AC-09` occupied and historical guard paths are 100% deterministically testable in Step 3 unit and integration tests using controlled test doubles.
- When Steps 5–7 wire the live adapter, occupancy verification shares the same `DatabaseTransaction` (`tx`) after locking the target `bins` row (obeying `bins/locations -> stock_quants -> stock_ledger` lock order).

**Negative**
- Requires explicit composition/registration wiring (`setBinOccupancyProvider(...)`) when Steps 5–7 ship; forgetting to register the live provider would leave the Wave 3 no-op default active (tracked in §11 Risks).
- Port interface lives in `topology/application/ports.ts` (referencing `DatabaseTransaction`) while the pure value object `BinOccupancySnapshot` stays in `topology/domain/` to respect Biome's prohibition on `@/shared/db/*` inside `domain/`.

**Neutral**
- `Soft Freeze` history checks are NOT delegated to `BinOccupancyPort` — they always execute live against `bin_freeze_events` inside `topology/infrastructure/`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5, §11
- Related ADR: [[0002-model-physical-topology-as-dedicated-zones-bins-and-append-only-freeze-events]], `docs/features/auth-warehouses-shell/adr/0006-*` (`ActiveWorkProviderPort` precedent)
