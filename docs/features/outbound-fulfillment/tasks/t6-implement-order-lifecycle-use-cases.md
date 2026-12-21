---
id: T6
title: "Implement outbound order CRUD, FEFO/FIFO allocation, cancel, and VIP use cases"
layer: "app"
deps: ["T2", "T4", "T5"]
blocks: ["T10", "T11"]
acs: ["AC-01", "AC-02", "AC-03", "AC-14", "AC-15"]
files_hint:
  - "src/modules/outbound/application/schemas.ts"
  - "src/modules/outbound/application/order-lifecycle.ts"
  - "src/modules/outbound/application/order-queries.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T6 — Implement outbound order CRUD, FEFO/FIFO allocation, cancel, and VIP use cases

## Place in the sequence

- **Blocked by:** `T2 — Domain`, `T4 — Cross-module facades`, `T5 — Repositories` · **Blocks:** `T10 — Wiring`, `T11 — Ports` · **Wave:** 3 (parallel with `T7`, `T8`, `T9`).
- **Lane:** own lane (`src/modules/outbound/application/{schemas,order-lifecycle,order-queries}.ts`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to create a `New` `Outbound Order` for an active `Partner` (`customer` or `both`) with one or more `SKU` lines (in integer `Base UoM` or valid active `SKU Packaging` multiples), edit or delete it while in `New`, run all-or-nothing 100% `FEFO / FIFO Allocation` (`New -> Allocated`), or cancel a pre-pick order (`New` or `Allocated` to `Cancelled`) releasing allocations immediately
> **So that** customer orders enter floor execution only when full sellable stock is reserved and pre-pick cancellations free shelf inventory cleanly without creating unnecessary floor work.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task implements order CRUD (`New`), 100% all-or-nothing `FEFO / FIFO Allocation`, VIP priority toggle, pre-pick & post-pick cancellation (with bound/staging `Putback Task` spawning), and read queries.

## Inlined context

> Post-pick cancel (`In Picking`..`Packed`): acquire `lockWarehouseForUpdate`, lock `Outbound Order` & any active picking task, cancel active picking task immediately, release unpicked `Storage` allocations, void active parcels, suggest `Storage` `Bin` locations via `Putaway Rule` (or `Needs Target Bin`), spawn `Putback Task` per `(origin, SKU, optional Batch)` (first cart-origin `in_progress`, sibling cart-origin `bound_pending`, staging-origin `open`), set status `cancelled` with `Reason Code`.
>
> — `sad.md §6, Critical flow 3 & US-01, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Every mutation re-verifies active role via `assertRole` and consumes `outbound_write` rate limit (`<= 60/min`); p95 ≤ 400 ms for allocation & post-pick cancel, ≤ 200 ms for directory browse.
>
> — `spec.md §6 & §6.1, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Reads/writes `outbound_orders`, `outbound_order_lines`, `outbound_order_allocations`, `outbound_shipping_parcels`, `warehouse_tasks` via `T5` repositories and `stock_quants`/`expected_commitments` via `T4` `@/modules/inventory` facade.

— `data-model.md §Entities, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `GET /api/w/{warehouseId}/outbound/orders` (`listOutboundOrders`) · `POST` (`createOutboundOrder`) · `GET .../orders/{orderId}` (`getOutboundOrder`) · `PATCH` (`updateNewOutboundOrder`) · `DELETE` (`deleteNewOutboundOrder`)
- `POST .../allocate` (`allocateOutboundOrder`) · `POST .../cancel` (`cancelOutboundOrder`) · `POST .../vip` (`setOutboundOrderVip`)
- Errors: `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 INSUFFICIENT_STOCK` / `CONFLICT`, `429 RATE_LIMITED`.

— `contracts/openapi.yaml, US-01/US-02/US-08 operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 — happy
> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse with an active customer Partner (tagged `customer` or `both`) and active catalog SKU items with sufficient `Available Stock` in active unfrozen `Storage` Bin locations
> **When** the WMS Operator / Dispatcher creates a `New` `Outbound Order` with one or more SKU lines (specified in integer `Base UoM` or valid active `SKU Packaging` multiples), edits or removes it while in `New`, executes all-or-nothing 100% `FEFO / FIFO Allocation` (`New` to `Allocated`), or cancels a pre-pick order (`New` or `Allocated` to `Cancelled`)
> **Then** the system persists the `Outbound Order` within that warehouse, reserves 100% of every line's requested quantity through the single-owner inventory boundary bound explicitly to that order, spawns one open single-order picking task in the shared queue upon `Allocated`, and on pre-pick cancellation atomically releases all shelf allocations back to `Available Stock` without spawning any `Putback Task`.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — error
> **Given** an authorized WMS Operator / Dispatcher is creating, editing, allocating, or cancelling an `Outbound Order` in the active warehouse
> **When** the WMS Operator / Dispatcher selects an inactive or supplier-only Partner, submits zero lines or duplicate SKU lines, enters a non-positive or non-integer `Base UoM` quantity, references an inactive SKU or mismatched `SKU Packaging`, attempts to edit or remove an order after it has left `New`, or attempts to allocate an order when any line lacks sufficient eligible `good` `Available Stock` in active unfrozen `Storage` Bin locations (excluding expired lots in warehouse-local time and `Batch Hold` lots)
> **Then** the system blocks the action atomically with zero allocation mutations, keeps the order in `New` on allocation shortfall, and explains in plain language which validation rule failed or the exact per-SKU available shortfall.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-03 — happy
> **Given** an authorized Warehouse Manager / Supervisor is reviewing active `Outbound Order` records and floor picking tasks in the active warehouse
> **When** the Warehouse Manager / Supervisor toggles VIP priority on a `New` or `Allocated` order, resolves a `Soft Freeze`, `Batch Hold`, or expired-lot supervisor hold (during picking or after picking at `Picked`, `Checked`, or `Packed`—by triggering re-allocation or resuming once the bin is unfrozen, the `Batch Hold` is lifted, or eligible stock is replenished; approving `Short-Shipped` with a mandatory `Reason Code` when at least 1 eligible `good` unit remains; or cancelling the order with a mandatory `Reason Code`), cancels a post-pick order (`In Picking`, `Picked`, `Checked`, or `Packed` to `Cancelled`) with a mandatory `Reason Code` (or explanation when `other`), or reclaims a stalled `In Picking` picking task with a mandatory `Reason Code`
> **Then** toggling VIP priority moves the order's open picking task ahead of standard-priority tasks in the shared queue; resolving a `Soft Freeze`, `Batch Hold`, or expired-lot supervisor hold cleanly resumes fulfillment, advances `Short-Shipped` without leaving frozen, held, or expired lots in the shipment, or cancels with allocation release, `Quarantine` routing for already-picked expired or held lots, and `Putback Task` for remaining unaffected `good` units; post-pick cancellation atomically invalidates any active picking task (immediately blocking further pick scans or drop-offs with a clear "Order Cancelled" notice), releases any remaining unpicked shelf allocations, snapshots all order stock currently held in `cart_user_<id>`, `Packing`, or `Expedition`, and spawns mandatory `Putback Task` work (binding cart-origin `Putback Task` records to the holding worker, where supervisor reassignment to another free `Picker / Storekeeper` after confirming physical handoff atomically transfers the bound cart stock between the two virtual carts with balanced `Stock Ledger` entries); and reclaiming an `In Picking` task (available to the supervisor immediately at any time with a mandatory `Reason Code`, with no mandatory idle timer) releases an empty claim back to the open queue or recovers held cart stock cleanly without stranding virtual-cart balances.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Define Zod 4 input/output schemas in `src/modules/outbound/application/schemas.ts`.
- [ ] Implement `createOutboundOrderUseCase`, `updateNewOutboundOrderUseCase`, `deleteNewOutboundOrderUseCase`, `allocateOutboundOrderUseCase`, `cancelOutboundOrderUseCase`, and `setOutboundOrderVipUseCase` in `order-lifecycle.ts`.
- [ ] Implement `listOutboundOrdersUseCase` and `getOutboundOrderUseCase` in `order-queries.ts`.
- [ ] Write unit & integration tests verifying 100% all-or-nothing rollback on shortfall, VIP task sync, and post-pick multi-SKU cart `bound_pending` spawning.

## Edge cases

| Case | Behaviour |
|---|---|
| Allocation shortfall on 1 of 3 lines | Entire transaction rolls back; order stays `New`; `INSUFFICIENT_STOCK` `details.shortfalls` lists exact per-SKU deficits |
| `WMS Operator / Dispatcher` attempts post-pick cancel | Denied with `FORBIDDEN` (Supervisor-only) |
| Post-pick cancel of `In Picking` order with 3 SKUs in `cart_user_<id>` | Cancels `pick` task, creates 1st `Putback Task` as `in_progress` and 2nd/3rd as `bound_pending` bound to holding worker |

## Definition of Done

- [ ] Use-case unit and integration tests pass for `AC-01`, `AC-02`, `AC-03`, `AC-14`, `AC-15`
- [ ] Zero direct `stock_quants` imports outside `inventory`
- [ ] `pnpm typecheck` and `pnpm lint` clean
