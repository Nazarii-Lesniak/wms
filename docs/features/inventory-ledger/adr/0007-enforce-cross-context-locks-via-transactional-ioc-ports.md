---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-14"
feature_size: "L"
ticket: "inventory-ledger"
---

# 0007 — Enforce Cross-Context Locks and Reservation Relocation via Transactional IoC Ports

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Nazarii Lesniak (Architect / Tech Lead)

## Context

`spec.md` `AC-12` requires live cross-context invariants across `topology`, `catalog`, and `inventory`: (a) `topology` must block `Bin` deactivation, hard deletion, `static <-> dynamic` mode flips, and capacity-limit tightening below current stock/expected load or `Putaway Rule` references; (b) `catalog` must block `SKU` / `SKU Packaging` / `Batch` post-use changes, `SKU Category` deactivation/deletion when referenced by `Putaway Rule` entries, and clearing or tightening `SKU` metric weight/dimensions beyond the remaining limits of any physical `Bin` (including `Soft Freeze`, excluding `Virtual Location`) holding positive `on-hand` or `expected` stock; and (c) moving `allocated` stock manually (`US-03`) must atomically notify outbound reservation relocation (`spec.md` §8 Open Question 2) without creating premature Step 7 `outbound` tables (`spec.md` §3 Non-goals).

## Decision drivers

- `spec.md` `AC-12`, §3 Non-goals, §8 Open Question 2: Full live enforcement of topology/catalog locks in Step 5 and clean reservation relocation without premature Outbound tables.
- `docs/adr/0002` & `biome.json`: Zero circular cross-module imports (`noImportCycles: "error"`).
- `docs/adr/0003`: All cross-context checks and hooks must participate in the caller's single `withTransaction()` boundary.

## Considered options

1. **Wire and extend `BinOccupancyPort` (`topology`) and `CatalogUsagePort` (`catalog`), plus expose `ReservationRelocationPort` (`inventory`, defaulting to no-op in Step 5)** — `inventory` registers live transactional providers into `topology` (`setBinOccupancyProvider`, extended to guard `updateBin` mode flips and capacity tightening) and `catalog` (`setCatalogUsageProvider`, extended to guard `SKU Category` rule references and `SKU` weight/dimension capacity checks across physical `Bin`s), while defining `ReservationRelocationPort` in `src/modules/inventory/application/ports.ts` (no-op in Step 5, wired live by Step 7 `outbound` to reassign split multi-order allocations oldest-first).
2. **Centralize cross-context port interfaces and runtime provider registry in `src/shared/ports/`** — Moves `BinOccupancyPort`, `CatalogUsagePort`, and `ReservationRelocationPort` contracts out of individual domain modules into a neutral shared kernel directory so sibling modules resolve adapters symmetrically without touching `topology` or `catalog` port files.

## Decision outcome

**Chosen:** Option 1 (Transactional IoC ports across `topology`, `catalog`, and `outbound`). It enforces every `AC-12(a)` and `AC-12(b)` cross-context invariant synchronously inside `withTransaction()`, honors `spec.md` §3 Non-goals and §8 Open Question 2 by keeping `outbound` schema details out of Step 5, and mirrors the exact `BinOccupancyPort` / `CatalogUsagePort` IoC precedent established in Wave 3.

## Consequences

**Positive**
- Zero circular dependencies between `topology`, `catalog`, `inventory`, and future `outbound`.
- Preserves Wave 3 module isolation while closing all brownfield gaps identified in `topology/application/bins-use-cases.ts` (`updateBin`) and `catalog/application/skus-use-cases.ts` / `categories-use-cases.ts`.

**Negative**
- Requires targeted port extensions in `src/modules/topology` (`updateBin` guard) and `src/modules/catalog` (`updateSku` metric capacity check and `deactivateSkuCategory` / `deleteSkuCategory` usage check).
- Step 5 verifies `ReservationRelocationPort` invocation via unit/integration test doubles until Step 7 `outbound` wires the live SQL relocator.

**Neutral**
- `topology` and `catalog` continue to default their ports to `noop*` in isolated unit tests, while runtime composition wires `inventory`'s live providers.

## Links

- Spec: [[../spec.md]] (`US-01`, `US-03`, `US-05`, `AC-12`, §3, §8)
- SAD: [[../sad.md]] §4, §5, §6
- Related ADR: [[./0006-track-expected-commitments-and-redirect-atomically-on-soft-freeze.md]]
