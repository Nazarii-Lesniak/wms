---
id: T10
title: "Wire sibling hooks in warehouses roles, topology occupancy/freeze redirect, and catalog usage checks"
layer: "ports"
deps: ["T9"]
blocks: ["T12", "T15"]
acs: ["AC-10", "AC-12"]
files_hint:
  - "src/modules/warehouses/domain/roles.ts"
  - "src/modules/topology/application/ports.ts"
  - "src/modules/topology/application/bins-use-cases.ts"
  - "src/modules/topology/application/soft-freeze-use-cases.ts"
  - "src/modules/topology/service.ts"
  - "src/modules/catalog/application/ports.ts"
  - "src/modules/catalog/application/skus-use-cases.ts"
  - "src/modules/catalog/application/categories-use-cases.ts"
  - "src/modules/catalog/service.ts"
owner: "Tech Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T10 — Wire sibling hooks in warehouses roles, topology occupancy/freeze redirect, and catalog usage checks

## Place in the sequence

- **Blocked by:** T9 — Implement Inventory cross-context IoC adapters and wire dual-tier facade + instrumentation · **Blocks:** T12 — Build SCR-01 & SCR-02, T15 — Add PostgreSQL 18 integration tests · **Wave:** 4 (parallel with T11).
- **Lane:** Sibling-ports lane (`warehouses/domain/roles.ts`, `topology/**`, `catalog/**`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, filter, and search live `Stock Quant` balances by `Bin`, `SKU`, `Batch`, `Zone`, or quality status and inspect the immutable `Stock Ledger` history across physical `Bin` and `Virtual Location` movements on mobile and desktop
> **So that** every warehouse role has real-time, verifiable stock visibility and full traceability from receipt to shipment or adjustment.
>
> — `spec.md §4, US-06, abridged` · full text: [spec.md](../spec.md)

This task unlocks `inventory` navigation for all 9 operational roles (`AC-10`) and wires live `AC-12(a)` (`topology` `updateBin` & `Soft Freeze` redirect) and `AC-12(b)` (`catalog` `SKU` weight/dim capacity & `SKU Category` rule checks).

## Inlined context

> **Chosen:** Option 1 (Transactional IoC ports across `topology`, `catalog`, and `outbound`). It enforces every `AC-12(a)` and `AC-12(b)` cross-context invariant synchronously inside `withTransaction()`, honors `spec.md` §3 Non-goals and §8 Open Question 2 by keeping `outbound` schema details out of Step 5, and mirrors the exact `BinOccupancyPort` / `CatalogUsagePort` IoC precedent established in Wave 3.
>
> — `adr/0007, Decision outcome, verbatim` · full text: [0007](../adr/0007-enforce-cross-context-locks-via-transactional-ioc-ports.md)

> **Brownfield sibling gaps:** `warehouses/domain/roles.ts` gates nav item `"inventory"` to 4 roles instead of all 9; `topology` `updateBin` and `softFreeze` lack occupancy/redirect hooks; `catalog` lacks `SKU` weight/dimension stock-capacity and `Category` putaway-rule checks.
>
> — `sad.md §3, brownfield note, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — extends `BinOccupancyPort`, `InventoryFreezeRedirectPort` (`topology`), and `CatalogUsagePort` (`catalog`) inside existing module transactions (`AC-12`).

— `contracts/api-sync-report.md §Section B, item 4, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

## Acceptance criteria

### AC-12 (US-01, US-03, US-05) — cross-context
> **Given** the inventory-ledger context is active alongside topology, catalog, and downstream reservation workflows in the same warehouse
> **When** (a) an actor attempts to deactivate, hard-delete, flip between dynamic and static storage modes, or tighten capacity limits below current load on a Bin that holds Stock Quant balances (on-hand, allocated, or expected), Stock Ledger history, or active or softly deactivated historical Putaway Rule references; (b) an actor attempts to edit locked SKU units or tracking flags, SKU Packaging multipliers, or Batch dates after inventory usage, deactivate or hard-delete a SKU or SKU Category referenced by a Putaway Rule, or clear or increase SKU metric weight or dimensions beyond the remaining limits of any physical Bin (including `Soft Freeze` Bins, excluding Virtual Locations) currently holding positive `on-hand` or `expected` stock for that SKU; or (c) a Picker / Storekeeper manually moves allocated stock from one physical Bin to another while unpicked reservations exist
> **Then** topology and catalog enforce live cross-context locks via their occupancy and usage boundaries, topology `Soft Freeze` atomically invokes inventory's expected-stock redirect boundary within the same transaction when `expected` balances exist on the newly frozen Bin, and the manual move atomically notifies the reservation relocation boundary (reassigning split multi-order allocations deterministically oldest-first) so downstream picking targets the new Bin without stranding reservations.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Grant `"inventory"` navigation access to all 9 operational roles in `src/modules/warehouses/domain/roles.ts` (`AC-10`)
- [ ] Extend `BinOccupancyPort` and add `InventoryFreezeRedirectPort` in `src/modules/topology/application/ports.ts`, `bins-use-cases.ts`, `soft-freeze-use-cases.ts`, and `service.ts` (`AC-12a`)
- [ ] Extend `CatalogUsagePort` in `src/modules/catalog/application/ports.ts`, `skus-use-cases.ts`, `categories-use-cases.ts`, and `service.ts` (`AC-12b`)
- [ ] Update/add unit tests in `warehouses`, `topology`, and `catalog` confirming existing tests stay green

## Edge cases

| Case | Expected behaviour |
|---|---|
| Tightening `Bin` `maxWeightKg` below `on-hand + expected` weight | `topology` `updateBin` rejects with `CONFLICT` (`AC-12a`). |
| Clearing `SKU` weight when a `Soft Freeze` `Bin` holds positive stock and has weight limit | `catalog` `updateSku` rejects with `CONFLICT` (`AC-12b`). |
| `topology` `softFreezeBin` on a `Bin` with `expected` commitments | Synchronously invokes `InventoryFreezeRedirectPort` inside same `tx` (`AC-12a`, `ADR-0006`). |
