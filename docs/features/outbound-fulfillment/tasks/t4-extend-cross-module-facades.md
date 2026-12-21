---
id: T4
title: "Extend auth, inventory, topology, and warehouses cross-module facades"
layer: "infra"
deps: ["T1", "T2"]
blocks: ["T6", "T7", "T8", "T9", "T10"]
acs: ["AC-03", "AC-04", "AC-05", "AC-08", "AC-09", "AC-11", "AC-13", "AC-14", "AC-15", "AC-16"]
files_hint:
  - "src/modules/auth/domain/policies.ts"
  - "src/modules/auth/infrastructure/rate-limit-repository.ts"
  - "src/modules/inventory/index.ts"
  - "src/modules/inventory/application/ports.ts"
  - "src/modules/inventory/application/manual-stock-move.ts"
  - "src/modules/inventory/application/outbound-transfers.ts"
  - "src/modules/inventory/infrastructure/"
  - "src/modules/topology/application/ports.ts"
  - "src/modules/topology/application/"
  - "src/modules/warehouses/domain/roles.ts"
  - "src/modules/warehouses/presentation/module-access.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Extend auth, inventory, topology, and warehouses cross-module facades

## Place in the sequence

- **Blocked by:** `T1 — Promote migrations & schemas`, `T2 — Implement domain engine` · **Blocks:** `T6`, `T7`, `T8`, `T9`, `T10` · **Wave:** 2 (parallel with `T5` repositories).
- **Lane:** own lane across `auth`, `inventory`, `topology`, `warehouses` (no file overlap with `T5`).

## Why (user story)

> **As a** Loader / Shipper
> **I want** to scan every distinct `Shipping Parcel` label (`1/N` through `N/N`) staged at the `Expedition` Zone `Bin` and atomically confirm truck loading (`Packed -> Shipped`), writing off the order's bound transit stock to Virtual Location `shipped`
> **So that** incomplete multi-box shipments and duplicate write-offs are prevented and every dispatched unit balances to zero in the `Stock Ledger`.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task adds the 7 trusted `@/modules/inventory` `*InTx` outbound primitives, upgrades `ReservationRelocationPort` to pre-move `Result<void, AppError>` inside `withResultTransaction`, extends `BinOccupancyPort` for last-bin protection, adds `outbound_write` rate limiting in `auth`, and enables all-9-role outbound visibility in `warehouses`.

## Inlined context

> Add 7 trusted `*InTx` primitives to `inventory`: `transferAllocatedToCartInTx`, `transferCartToStagingBinInTx`, `transferStagingBinToStagingBinInTx`, `dispatchFromExpeditionBinInTx`, `transferBetweenVirtualCartsInTx`, `writeOffAllocatedShortageInTx`, and `moveAllocatedToQuarantineInTx` (accepting `qualityStatus: "defect" | "quarantine"`). Keep `stock_quants.quantity_allocated` raised on physical `Storage`, `Packing`, and `Expedition` bins; `cart_user_<id>` keeps `quantity_allocated = 0`.
>
> — `sad.md §4, pillar 3 / ADR-0003, abridged` · full text: [ADR-0003](../adr/0003-track-per-order-bound-transit-in-outbound-with-aggregate-bin-allocations.md)

> Upgrade `ReservationRelocationPort` from post-move `Promise<void>` to a pre-move guard `Result<void, AppError>` running inside `withResultTransaction` in `inventory` before `updateQuantBalancesInTx`; extend `BinOccupancyPort` for last active `Packing`/`Expedition`/`Quarantine` bin; add `"receiver"` and `"inventory_auditor"` to `outbound.allowedRoles` and remove `"outbound"` from `UPCOMING_MODULE_SEGMENTS`.
>
> — `sad.md §4, pillar 7 & §5 / ADR-0007, abridged` · full text: [ADR-0007](../adr/0007-wire-outbound-ac-16-cross-context-guards-through-composition-root.md)

> **Hard rule:** Only `src/modules/inventory/infrastructure/**` may import `@/shared/db/schema/inventory`; strict lock order `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`.
>
> — `docs/adr/0002 & docs/adr/0003, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [ADR-0003](../adr/0003-track-per-order-bound-transit-in-outbound-with-aggregate-bin-allocations.md) · [ADR-0007](../adr/0007-wire-outbound-ac-16-cross-context-guards-through-composition-root.md)) and follow it. Do not guess.

## Data delta

Uses `auth_rate_limits` (`scope = 'outbound_write'`) and `stock_ledger_entries` (6 new outbound reason codes) promoted in `T1`.

— `data-model.md §Entities, Existing tables extended, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface (supplies `RATE_LIMITED`, `INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, and `CONFLICT` errors to downstream use cases).

## Acceptance criteria

### AC-15 — authorization
> **Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via `Role Switcher` to an operational role without mutation authority for the requested outbound action
> **When** the caller reads outbound orders, parcels, or tasks for a non-member warehouse, attempts order creation, editing, deletion, allocation, or pre-pick cancellation as a role other than `WMS Operator / Dispatcher` (with pre-pick cancellation also permitted for `Warehouse Manager / Supervisor`), attempts VIP priority toggle, post-pick cancellation, `Checker` discrepancy or hold resolution, or stalled task reclaim as a role other than `Warehouse Manager / Supervisor`, attempts picking or `Putback Task` execution as a role other than `Picker / Storekeeper`, attempts order checking or discrepancy flagging as a role other than `Checker`, attempts parceling or `Expedition` staging as a role other than `Packer` (with `Packed` parcel label re-printing permitted for `Packer` and `Loader / Shipper`), or attempts parcel load verification or `Shipped` write-off as a role other than `Loader / Shipper`
> **Then** the system hides non-member warehouse existence completely and denies unauthorized or stale-tab role mutations with a clear authorization explanation without mutating any order, task, or stock balance.
>
> — `spec.md §5, AC-15, verbatim` · full text: [spec.md](../spec.md)

### AC-16 — cross-context
> **Given** `outbound-fulfillment` operates alongside `inventory`, `topology`, `catalog`, `tasks`, and `warehouses` in the same warehouse
> **When** (a) a Picker / Storekeeper manually moves `allocated` `Storage` stock between physical `Storage` Bin locations; (b) a Warehouse Manager / Supervisor places `Soft Freeze` on or attempts to deactivate a `Bin` that is the last active `Packing` or `Expedition` `Bin` while in-flight outbound orders exist (or the last active `Quarantine` `Bin` while open `Checker` discrepancy holds exist), or places `Soft Freeze` on a `Storage` `Bin` holding unpicked `Allocated` stock or targeted by an open `Putback Task`; (c) a Warehouse Manager / Supervisor places a `Batch Hold` on a `Batch` (or a `Batch` passes its expiry date in warehouse-local time) on any unshipped `Outbound Order` (`Allocated`, `In Picking`, `Picked`, `Checked`, or `Packed`); (d) a System Administrator attempts to revoke a member's `Picker / Storekeeper` role or remove the member, or an invited Account Holder attempts voluntary warehouse departure, while holding an `In Progress` picking or `Putback Task` or non-empty `cart_user_<id>`; (e) a member holding an `In Progress` picking or `Putback Task` or non-empty `cart_user_<id>` switches active role via `Role Switcher`; or (f) outbound fulfillment stages bound transit stock across `cart_user_<id>`, `Packing` Zone `Bin`, and `Expedition` Zone `Bin` locations and executes final dispatch from an `Expedition` Zone `Bin` to Virtual Location `shipped`
> **Then** (a) the manual move atomically updates affected `Allocated` `Outbound Order` allocation pointers to the destination `Bin` (oldest order first on split allocations) while blocking manual moves of stock currently allocated to an active `In Picking` order; (b) deactivating or freezing the last active `Packing` or `Expedition` `Bin` with in-flight orders (or the last active `Quarantine` `Bin` with open discrepancy holds) is blocked, while `Soft Freeze` on a `Storage` `Bin` redirects `Putback Task` targets immediately and resolves unpicked `Allocated` outbound lines lazily at picking claim or scan via alternate-Bin re-allocation (or supervisor hold if no eligible stock exists); (c) `Batch Hold` or warehouse-local expiry blocks picking at claim or scan (triggering alternate-Bin re-allocation or supervisor hold) and blocks `Picked -> Checked`, `Checked -> Packed`, and `Packed -> Shipped` transitions by placing the order on supervisor hold so recalled or expired lots never leave the dock; (d) role revocation, member removal, and voluntary departure are blocked until the active task and cart are cleared or supervisor-reclaimed; (e) the workspace shell displays the persistent `Active Task/Cart Banner` with a resume action until cleared; and (f) all bound transit transfers (`cart_user_<id>` to `Packing` `Bin` to `Expedition` `Bin`) and `Loader / Shipper` final write-offs (`Expedition` `Bin` to `shipped`) execute exclusively through the extended single-owner `inventory` boundary preserving zero-sum `Stock Ledger` reconciliation.
>
> — `spec.md §5, AC-16, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add `outbound_write` (`<= 60/min`) scope to `src/modules/auth/domain/policies.ts` and `rate-limit-repository.ts`.
- [ ] Implement the 7 trusted `*InTx` primitives in `src/modules/inventory/application/outbound-transfers.ts` and export from `src/modules/inventory/index.ts`.
- [ ] Upgrade `ReservationRelocationPort` to return `Promise<Result<void, AppError>>` and invoke it pre-move inside `createManualStockMoveUseCase` (default no-op returns `ok(undefined)` so existing callers stay green).
- [ ] Extend `BinOccupancyPort` in `src/modules/topology/application/ports.ts` to guard last active `Packing`/`Expedition`/`Quarantine` bins.
- [ ] Add `"receiver"` and `"inventory_auditor"` to `outbound.allowedRoles` in `src/modules/warehouses/domain/roles.ts` and remove `"outbound"` from `UPCOMING_MODULE_SEGMENTS`.
- [ ] Add unit & integration tests covering all 7 `*InTx` primitives and zero-sum `Stock Ledger` entries.

## Edge cases

| Case | Behaviour |
|---|---|
| `transferCartToStagingBinInTx` into `Packing` Bin | Increments both `quantity_on_hand` and `quantity_allocated` on the `Packing` Bin, decrements `cart_user_<id>` `quantity_on_hand`, posts balanced `pick` ledger entry |
| `dispatchFromExpeditionBinInTx` | Decrements both `quantity_on_hand` and `quantity_allocated` on `Expedition` Bin, posts `dispatch` entry to `shipped` |
| `moveAllocatedToQuarantineInTx` | Decrements `quantity_on_hand` & `quantity_allocated` on staging Bin, increments `Quarantine` Bin with `qualityStatus: "defect" | "quarantine"`, `quantity_allocated = 0` |

## Definition of Done

- [ ] Unit and integration tests pass for all 7 `*InTx` primitives, `outbound_write` limiter, `ReservationRelocationPort`, `BinOccupancyPort`, and `warehouses` role visibility
- [ ] Biome single-owner inventory boundary clean
- [ ] `pnpm typecheck` and `pnpm lint` clean
