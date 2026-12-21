---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-21"
feature_size: "L"
ticket: "Step 7 — outbound-fulfillment"
---

# 0005 — Support two-mode supervisor reclaim for stalled In Picking tasks with non-empty virtual carts

- **Status:** Accepted
- **Date:** 2026-12-21
- **Deciders:** Architect, Nazarii Lesniak

## Context

`spec.md` §8 Open Question #2 (due before `sdd:design`) asked how a `Warehouse Manager / Supervisor` should reclaim a stalled `In Picking` task (with no mandatory idle timer, requiring a `Reason Code`) when the assigned `Picker / Storekeeper` has already scanned items into `cart_user_<id>`. Leaving cart balances orphaned violates zero-stranded-cart integrity, whereas forcing cancellation on every stalled pick loses legitimate customer orders unnecessarily.

## Decision drivers

- Spec AC-03: supervisor can reclaim stalled `In Picking` tasks immediately with a mandatory `Reason Code` without stranding virtual-cart balances.
- Spec §6 NFR: 0 stranded virtual-cart balances after cancellation or reclaim.
- Operational flexibility for manual-rack teams when a picker's device dies or shift ends mid-pick.

## Considered options

1. **Two-mode supervisor reclaim (when cart is non-empty)** — If `cart_user_<id>` holds zero units for the order, release the claim back to `open` (`In Picking -> Allocated`). If `cart_user_<id>` holds already-picked units, let the supervisor choose between:
   - **Cart Recovery:** cancel the active picking task, spawn a bound cart-origin `Putback Task` (immediately `In Progress` for the holding worker—or supervisor-reassignable after physical handoff), release remaining unpicked shelf allocations, and immediately attempt 100% `FEFO / FIFO Allocation` back to `Allocated` (spawning a fresh open picking task) or fall back to `New` awaiting putback if shelf stock is insufficient.
   - **Post-Pick Cancel:** transition the order to `Cancelled`, release unpicked shelf allocations, and spawn the bound cart-origin `Putback Task`.
2. **Always Post-Pick Cancel when cart is non-empty** — Refuse order recovery whenever any unit is in `cart_user_<id>`, forcing the supervisor to cancel and manually recreate the order.

## Decision outcome

**Chosen:** Option 1. Two-mode reclaim gives supervisors a safe, deterministic path to preserve urgent customer orders via Cart Recovery while still offering immediate Post-Pick Cancel, and guarantees zero stranded virtual-cart balances in every branch. This resolves `spec.md` §8 Open Question #2.

## Consequences

**Positive**
- Resolves `spec.md` §8 OQ #2 cleanly without sacrificing operational flexibility or cart integrity.
- Reuses the exact same bound cart-origin `Putback Task` and `cart_user_A -> cart_user_B` supervisor reassignment machinery as post-pick cancellation.

**Negative**
- Introduces an `In Picking -> Allocated` / `In Picking -> New` recovery transition in the `Outbound Order` state machine that must be thoroughly covered in unit and integration tests.

**Neutral**
- If a single `Picker / Storekeeper` had multiple SKUs in `cart_user_<id>` for that order, Cart Recovery spawns one bound `Putback Task` per `(cart_user_<id>, SKU, optional Batch)` tuple; since `uq_warehouse_tasks_single_active_per_worker` allows at most one `in_progress` row per worker, the first cart-origin `Putback Task` starts `in_progress` and any sibling cart-origin `Putback Task` rows for the same worker are queued as `bound_pending` / worker-reserved (auto-promoted upon completion of the active cart-origin task, blocking all other non-cart claims until the cart is empty).

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §6
- Related ADR: [[0004-extend-unified-warehouse-tasks-for-pick-putback-and-blind-recount]], [[0006-orchestrate-outbound-writes-synchronously-in-acid-transactions-with-single-winner-shipped-and-non-destructive-supervisor-holds]]
