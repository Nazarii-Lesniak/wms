---
id: T9
title: "Implement Inventory cross-context IoC adapters and wire dual-tier facade + instrumentation"
layer: "wiring"
deps: ["T5", "T6", "T7", "T8"]
blocks: ["T10", "T11"]
acs: ["AC-01", "AC-02", "AC-03", "AC-05", "AC-07", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13"]
files_hint:
  - "src/modules/inventory/infrastructure/cross-module-adapters.ts"
  - "src/modules/inventory/service.ts"
  - "src/modules/inventory/index.ts"
  - "src/instrumentation.ts"
  - "src/modules/inventory/service.test.ts"
owner: "Tech Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Implement Inventory cross-context IoC adapters and wire dual-tier facade + instrumentation

## Place in the sequence

- **Blocked by:** T5, T6, T7, T8 · **Blocks:** T10 — Wire sibling hooks, T11 — Implement Server Actions & i18n · **Wave:** 4.
- **Lane:** Own lane (`service.ts`, `index.ts`, `cross-module-adapters.ts`, `src/instrumentation.ts`).

## Why (user story)

> **As a** Receiver, Picker / Storekeeper, WMS Operator / Dispatcher, or Loader / Shipper
> **I want** the system to suggest optimal target `Bin` locations via the four-tier `Putaway Rule` cascade, reserve, redirect upon `Soft Freeze`, or release expected stock commitments atomically, and expose service-level `Stock Ledger` posting primitives for `external_supplier`, `cart_user_<id>`, and `shipped`
> **So that** inbound putaways never exceed rack capacity, double-commit the same bin concurrently, or leave stranded expected stock when a bin is frozen, and Step 6–7 workflows can execute zero-sum receipts, cart picks/putbacks, and dispatches through one audited inventory boundary.
>
> — `spec.md §4, US-05, abridged` · full text: [spec.md](../spec.md)

This task wires the dual-tier public facade `src/modules/inventory/index.ts`, structured JSON logging (`durationMs`), live cross-module IoC adapters (`BinOccupancyPort`, `InventoryFreezeRedirectPort`, `CatalogUsagePort`), and cold-start `src/instrumentation.ts` registration.

## Inlined context

> **Chosen:** Option 1 (Dual-tier facade + `src/instrumentation.ts` IoC registration). It enables atomic multi-module transactions for Steps 6–9 without external rate-limit false positives, guarantees that cold-started `topology` and `catalog` Server Actions always enforce live `AC-12` inventory guards, and maintains zero circular imports in `biome.json`.
>
> — `adr/0009, Decision outcome, verbatim` · full text: [0009](../adr/0009-expose-dual-tier-inventory-facade-and-cold-start-ioc-wiring.md)

> **Hard rule:** `src/instrumentation.ts` registers live `BinOccupancyPort`, `InventoryFreezeRedirectPort`, and `CatalogUsagePort` on Node instance cold start so `topology` and `catalog` actions never run without live `AC-12` guards (`sad.md` §11).
>
> — `sad.md §11, Cold-start IoC risk, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([sad.md](../sad.md) · [spec.md](../spec.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — wires all 13 operations from `contracts/openapi.yaml` and `*InTx` Step 6–9 primitives behind `src/modules/inventory/index.ts`.

— `contracts/openapi.yaml, all operationIds, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-11 (US-01, US-02, US-03, US-04, US-05, US-06) — authorization
> **Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via Role Switcher to an operational role without mutation authority for the requested action
> **When** the caller requests inventory balances or Stock Ledger history for a non-member warehouse, attempts to manage Putaway Rule entries as any role other than System Administrator, attempts a `lost_and_found` adjustment as any role other than Warehouse Manager / Supervisor, attempts a manual bin-to-bin move as a role other than Picker / Storekeeper, attempts to invoke FEFO / FIFO Allocation service operations as a role other than WMS Operator / Dispatcher (or an authorized downstream workflow), attempts putaway suggestions or direct expected-stock commitment updates as a role other than Receiver, Picker / Storekeeper, or WMS Operator / Dispatcher (outside topology-triggered atomic `Soft Freeze` redirection), or invokes a virtual-location posting primitive (`external_supplier -> Bin`, `Bin <-> cart_user_<id>`, or `cart_user_<id> -> shipped`) as any role other than Receiver, Picker / Storekeeper, or Loader / Shipper respectively
> **Then** the system hides non-member warehouse existence completely and denies unauthorized role mutations with a clear authorization explanation without altering any stock or rule state.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement live `BinOccupancyPort`, `InventoryFreezeRedirectPort`, and `CatalogUsagePort` adapters in `src/modules/inventory/infrastructure/cross-module-adapters.ts`
- [ ] Wire external UI service functions (with `withTransaction`, `requireWarehouseContext`, structured JSON audit log + `durationMs`) and `*InTx` primitives in `src/modules/inventory/service.ts`
- [ ] Expose single public facade + `registerInventoryCrossModuleProviders()` in `src/modules/inventory/index.ts`
- [ ] Create/update `src/instrumentation.ts` for cold-start registration and verify with `service.test.ts` and `pnpm lint`

## Edge cases

| Case | Expected behaviour |
|---|---|
| `biome.json` `noImportCycles` check | `src/modules/inventory` imports `topology`/`catalog` only in `service.ts` / `cross-module-adapters.ts` or via setter injection with zero cycles. |
| Cold-started Server Action in `topology` or `catalog` | `src/instrumentation.ts` `register()` ensures `inventory` IoC adapters are bound before any request runs (`ADR-0009`). |
