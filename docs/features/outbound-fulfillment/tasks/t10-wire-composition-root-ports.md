---
id: T10
title: "Wire outbound AC-16 IoC ports in src/instrumentation.ts and public barrel"
layer: "wiring"
deps: ["T4", "T5", "T6", "T7", "T8", "T9"]
blocks: ["T12", "T13", "T14", "T15", "T16"]
acs: ["AC-16"]
files_hint:
  - "src/modules/outbound/infrastructure/cross-module-adapters.ts"
  - "src/modules/outbound/index.ts"
  - "src/instrumentation.ts"
owner: "Tech Lead"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T10 — Wire outbound AC-16 IoC ports in src/instrumentation.ts and public barrel

## Place in the sequence

- **Blocked by:** `T4`, `T5`, `T6`, `T7`, `T8`, `T9` · **Blocks:** `T12`, `T13`, `T14`, `T15`, `T16` · **Wave:** 4 (parallel with `T11` ports).
- **Lane:** own lane (`src/instrumentation.ts`, `src/modules/outbound/index.ts`, `cross-module-adapters.ts`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to mark or clear VIP priority on `New` or `Allocated` `Outbound Order` records, resolve `Checker` discrepancy holds, resolve `Soft Freeze`, `Batch Hold`, or expired-lot supervisor holds, reclaim stalled `In Picking` tasks and virtual carts, and cancel post-pick orders
> **So that** urgent orders jump the queue and every floor exception, bin freeze, lot hold, or late cancellation is resolved under auditable supervisor oversight with zero stranded transit stock.
>
> — `spec.md §4, US-02, abridged` · full text: [spec.md](../spec.md)

This task wires all AC-16 cross-module IoC adapters (`ReservationRelocationPort`, `BinOccupancyPort`, `CatalogUsagePort`, `ActiveWorkProviderPort`, and `tasks -> outbound` callbacks) in `src/instrumentation.ts` and exposes `src/modules/outbound/index.ts`.

## Inlined context

> `outbound` registers adapters in `src/instrumentation.ts` for: (1) `ReservationRelocationPort` (retarget `Allocated` pointers oldest-first on manual `Storage` bin moves; block & rollback moves of `In Picking` stock — AC-16a); (2) `BinOccupancyPort` (block deactivating/freezing last active `Packing`/`Expedition` bin with in-flight orders or last active `Quarantine` bin with open `Checker` discrepancy holds — AC-16b); (3) `CatalogUsagePort` (outbound references for `SKU`, `SKU Packaging`, `Batch`, `Partner`); (4) `ActiveWorkProviderPort` (branch `summary` & `resumePath` by `task_type` so `pick` routes to `/w/<id>/outbound/<orderId>/pick` and `putaway`/`putback` route to `/w/<id>/tasks/...`, treating `in_progress` + `bound_pending` + non-empty `cart_user_<id>` as active work — AC-16d/e).
>
> — `sad.md §4, pillar 7 / ADR-0007, abridged` · full text: [ADR-0007](../adr/0007-wire-outbound-ac-16-cross-context-guards-through-composition-root.md)

> **Hard rule:** Every integration test suite touching `outbound`, `tasks`, `inventory`, `topology`, or `warehouses` must call `registerWorkspaceCrossModuleProviders()` so AC-16 guards are never silently bypassed.
>
> — `sad.md §11, Risk 4, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [ADR-0007](../adr/0007-wire-outbound-ac-16-cross-context-guards-through-composition-root.md)) and follow it. Do not guess.

## Data delta

No DB changes (reads `outbound_orders`, `outbound_order_lines`, `outbound_order_allocations`, `outbound_discrepancies`, `warehouse_tasks` via `T5` repositories).

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-16 — cross-context
> **Given** `outbound-fulfillment` operates alongside `inventory`, `topology`, `catalog`, `tasks`, and `warehouses` in the same warehouse
> **When** (a) a Picker / Storekeeper manually moves `allocated` `Storage` stock between physical `Storage` Bin locations; (b) a Warehouse Manager / Supervisor places `Soft Freeze` on or attempts to deactivate a `Bin` that is the last active `Packing` or `Expedition` `Bin` while in-flight outbound orders exist (or the last active `Quarantine` `Bin` while open `Checker` discrepancy holds exist), or places `Soft Freeze` on a `Storage` `Bin` holding unpicked `Allocated` stock or targeted by an open `Putback Task`; (c) a Warehouse Manager / Supervisor places a `Batch Hold` on a `Batch` (or a `Batch` passes its expiry date in warehouse-local time) on any unshipped `Outbound Order` (`Allocated`, `In Picking`, `Picked`, `Checked`, or `Packed`); (d) a System Administrator attempts to revoke a member's `Picker / Storekeeper` role or remove the member, or an invited Account Holder attempts voluntary warehouse departure, while holding an `In Progress` picking or `Putback Task` or non-empty `cart_user_<id>`; (e) a member holding an `In Progress` picking or `Putback Task` or non-empty `cart_user_<id>` switches active role via `Role Switcher`; or (f) outbound fulfillment stages bound transit stock across `cart_user_<id>`, `Packing` Zone `Bin`, and `Expedition` Zone `Bin` locations and executes final dispatch from an `Expedition` Zone `Bin` to Virtual Location `shipped`
> **Then** (a) the manual move atomically updates affected `Allocated` `Outbound Order` allocation pointers to the destination `Bin` (oldest order first on split allocations) while blocking manual moves of stock currently allocated to an active `In Picking` order; (b) deactivating or freezing the last active `Packing` or `Expedition` `Bin` with in-flight orders (or the last active `Quarantine` `Bin` with open discrepancy holds) is blocked, while `Soft Freeze` on a `Storage` `Bin` redirects `Putback Task` targets immediately and resolves unpicked `Allocated` outbound lines lazily at picking claim or scan via alternate-Bin re-allocation (or supervisor hold if no eligible stock exists); (c) `Batch Hold` or warehouse-local expiry blocks picking at claim or scan (triggering alternate-Bin re-allocation or supervisor hold) and blocks `Picked -> Checked`, `Checked -> Packed`, and `Packed -> Shipped` transitions by placing the order on supervisor hold so recalled or expired lots never leave the dock; (d) role revocation, member removal, and voluntary departure are blocked until the active task and cart are cleared or supervisor-reclaimed; (e) the workspace shell displays the persistent `Active Task/Cart Banner` with a resume action until cleared; and (f) all bound transit transfers (`cart_user_<id>` to `Packing` `Bin` to `Expedition` `Bin`) and `Loader / Shipper` final write-offs (`Expedition` `Bin` to `shipped`) execute exclusively through the extended single-owner `inventory` boundary preserving zero-sum `Stock Ledger` reconciliation.
>
> — `spec.md §5, AC-16, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `outbound` IoC adapters in `src/modules/outbound/infrastructure/cross-module-adapters.ts`.
- [ ] Export public facade barrel in `src/modules/outbound/index.ts`.
- [ ] Wire all 4 ports + `tasks -> outbound` order-transition hook in `src/instrumentation.ts`.
- [ ] Add integration tests verifying AC-16a (oldest-first retarget + `In Picking` block), AC-16b (last `Packing`/`Expedition`/`Quarantine` bin block), `CatalogUsagePort`, and AC-16d/e (`ActiveWorkProviderPort`).

## Edge cases

| Case | Behaviour |
|---|---|
| Manual `Storage` move of split stock allocated across 2 `Allocated` orders | Retargets oldest order (`created_at ASC, id ASC`) first, splitting allocation row if partial |
| Manual `Storage` move touching stock allocated to `In Picking` order | Pre-move port returns `err(CONFLICT)` rolling back the entire transaction |
| Member holds `bound_pending` cart putback and Admin tries to revoke `Picker / Storekeeper` | `ActiveWorkProviderPort` reports active work and blocks role revocation |

## Definition of Done

- [ ] Integration tests pass for AC-16a, AC-16b, AC-16d, AC-16e, and `CatalogUsagePort`
- [ ] Zero Biome import cycles across all 11 modules
- [ ] `pnpm typecheck` and `pnpm lint` clean
