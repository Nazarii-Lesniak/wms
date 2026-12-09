---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-09"
feature_size: "M"
ticket: "warehouse-topology"
---

# 0006 — Expose Typed Topology Facade with Isolated Automatic Freeze and Minimal Warehouses Extensions

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** Nazarii Lesniak (Owner / Architect)

## Context

Our brownfield scan of Step 2 (`auth-warehouses-shell`) revealed two integration gaps affecting `warehouse-topology`: (1) the Workspace Shell navigation item for `topology` in `src/modules/warehouses/domain/roles.ts` is currently marked `availableInStep2: false` and restricted to only `system_administrator` and `warehouse_manager`, whereas `spec.md` `AC-13` and `ux-flows.md` grant read-only topology browsing to **all 9 active warehouse roles**; and (2) `WarehouseRepository.lockWarehouseRowForUpdate` is not yet exposed on `src/modules/warehouses/index.ts`, which `ADR-0003` needs for lock-ordered quota serialization. Meanwhile, `src/modules/topology/index.ts` must serve both Wave 3 UI flows and future Steps 5–9 consumers (`inventory`, `tasks`, `audit`, `sandbox`, `analytics`), including `AC-10`'s reservation of `Short-Pick Discrepancy` exclusively for downstream automatic freezes.

## Decision drivers

- **All-9-roles read-only access** (`spec.md` §5 AC-13, `ux-flows.md`): Every active warehouse role must reach `SCR-01` and `SCR-03` from Workspace Shell navigation with role-gated mutation controls hidden.
- **Strict RBAC isolation of automatic vs manual Soft Freeze** (`spec.md` §5 AC-10, AC-12, §6.1): Manual freeze UI (`SCR-07`) must accept only the 5 manual freeze Reason Codes and require active role `Warehouse Manager / Supervisor`, whereas Steps 7–8 short-pick discrepancies originate from a `Picker / Storekeeper` or `Inventory Auditor` inside a task/inventory transaction.
- **Single-owner table encapsulation & Biome boundaries** (`docs/adr/0002`, `src/modules/AGENTS.md`): `topology` must call `warehouses` via its public facade rather than querying `warehouses` directly.
- **Cohesive transactional domain** (`spec.md` §5 AC-02..AC-09): `Zone` immutability/deletion, `Bin` quotas, and `Soft Freeze` history share invariants and locks within one vertical module (`src/modules/topology`).

## Considered options

1. **Single cohesive `src/modules/topology` module with a typed public facade separating manual `softFreezeBin` from internal transactional `applyAutomaticShortPickFreeze(tx, ...)`, plus two targeted `src/modules/warehouses` extensions (enable 9-role `topology` nav item + export `lockWarehouseForUpdate(tx, warehouseId)`)** — Keeps `Zone`, `Bin`, and `Soft Freeze` invariants in one module; makes `short_pick_discrepancy` unrepresentable in `SCR-07` manual inputs at the type and Zod levels; limits Step 2 edits to two small, regression-tested touchpoints.
2. **Unified `softFreezeBin` function taking an `allowSystemReasonCode?: boolean` option flag alongside the same `warehouses` extensions** — Reduces exported facade methods by one, but mixes manual Supervisor RBAC + self-owned transaction handling with system-initiated cross-module `tx` participation (triggered by a Picker on short-pick), increasing authorization bug risk.
3. **Split `zones` and `bins` into separate modules or let `topology/infrastructure` lock `warehouses` table directly** — Avoids adding `lockWarehouseForUpdate` to `warehouses/index.ts` (though `roles.ts` must still be updated for 9 roles), at the cost of breaking single-owner table encapsulation for `warehouses` or adding artificial cross-module coordination for populated-Zone invariants.

## Decision outcome

**Chosen:** Option 1 (Single cohesive `src/modules/topology` facade with isolated `applyAutomaticShortPickFreeze(tx, ...)` and minimal `warehouses` extensions). Separating manual Supervisor freeze from internal transactional automatic freeze enforces `AC-10` and `AC-12` by construction in TypeScript and Zod, while exporting `lockWarehouseForUpdate` and widening the `topology` navigation entry to all 9 roles keeps Step 2 changes minimal and strictly encapsulated.

## Consequences

**Positive**
- `SCR-07` cannot submit `short_pick_discrepancy` even via crafted Server Action payloads because manual and automatic freeze Reason Code unions are distinct types.
- All 9 active warehouse roles gain immediate Workspace Shell access to `/[locale]/w/[warehouseId]/topology` with the `"Coming soon"` placeholder removed (`AC-13`).
- `warehouses` retains exclusive ownership of `warehouses` SQL queries while exposing `lockWarehouseForUpdate(tx, warehouseId)` cleanly to `topology` (`ADR-0003`).
- Future `sandbox` (Step 9) and `inventory`/`tasks`/`audit` (Steps 5–8) consume one cohesive `@/modules/topology` facade without deep imports.

**Negative**
- Introduces two small modifications to the already-shipped `src/modules/warehouses` module (`roles.ts`/`module-access.ts` and `service.ts`/`index.ts`), requiring regression coverage in `warehouses` tests.

**Neutral**
- `applyAutomaticShortPickFreeze(tx, ...)` is exported on `@/modules/topology` and unit/integration-tested in Step 3 so Steps 7–8 can call it directly without altering `topology` internals later.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §5
- Related ADR: [[0003-serialize-bin-quotas-and-pick-sequences-via-warehouse-row-locking]], [[0004-isolate-wave-3-occupancy-guards-behind-transactional-bin-occupancy-port]]
