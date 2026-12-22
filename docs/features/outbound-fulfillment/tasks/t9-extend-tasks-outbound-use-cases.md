---
id: T9
title: "Extend tasks application use cases for pick, two-mode reclaim, and Putback"
layer: "app"
deps: ["T2", "T4", "T5"]
blocks: ["T10", "T11"]
acs: ["AC-03", "AC-04", "AC-12", "AC-13", "AC-13b", "AC-14", "AC-15"]
files_hint:
  - "src/modules/tasks/application/outbound-tasks.ts"
  - "src/modules/tasks/application/putback-tasks.ts"
  - "src/modules/tasks/application/index.ts"
  - "src/modules/tasks/index.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Extend tasks application use cases for pick, two-mode reclaim, and Putback

## Place in the sequence

- **Blocked by:** `T2 — Domain`, `T4 — Cross-module facades`, `T5 — Repositories` · **Blocks:** `T10 — Wiring`, `T11 — Ports` · **Wave:** 3 (parallel with `T6`, `T7`, `T8`).
- **Lane:** own lane (`src/modules/tasks/application/**`, `src/modules/tasks/index.ts`).

## Why (user story)

> **As a** Picker / Storekeeper
> **I want** to execute mandatory `Putback Task` records spawned by post-pick `Cancelled` orders (bound to the holding worker for `cart_user_<id>` origin, or claimable from the shared queue for `Packing` or `Expedition` origin) to return cancelled transit stock to `Putaway Rule`-suggested `Storage` `Bin` locations (with `Soft Freeze` redirection, `Needs Target Bin` fallback, or manual override with a mandatory `Reason Code`)
> **So that** cancelled outbound inventory returns promptly to sellable shelves and virtual carts and staging bins never accumulate orphaned stock.
>
> — `spec.md §4, US-07, verbatim` · full text: [spec.md](../spec.md)

This task extends `src/modules/tasks` with VIP-first `pick`/staging-`putback` claiming, two-mode stalled `In Picking` reclaim (`ADR-0005`), `Putback Task` pickup/complete/abort/`bound_pending` auto-promotion, and cart-origin reassignment.

## Inlined context

> Two-mode supervisor reclaim (`ADR-0005`): empty cart releases claim back to `open` (`In Picking -> Allocated`); non-empty cart lets supervisor choose **Cart Recovery** (bound cart-origin `Putback Task` + release unpicked allocations + re-attempt 100% allocation or fall back to `New`) vs **Post-Pick Cancel** (`Cancelled` + bound cart-origin `Putback Task`).
>
> — `sad.md §4, pillar 5 / ADR-0005, abridged` · full text: [ADR-0005](../adr/0005-support-two-mode-supervisor-reclaim-for-stalled-in-picking-tasks.md)

> **Hard rule:** `tasks` never imports `outbound` directly (strict acyclic imports per `ADR-0004`); order transitions during `pick` claim/reclaim/putback execute via callbacks/ports registered in `src/instrumentation.ts` (`T10`).
>
> — `ADR-0004 §Consequences, abridged` · full text: [ADR-0004](../adr/0004-extend-unified-warehouse-tasks-for-pick-putback-and-blind-recount.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [ADR-0004](../adr/0004-extend-unified-warehouse-tasks-for-pick-putback-and-blind-recount.md) · [ADR-0005](../adr/0005-support-two-mode-supervisor-reclaim-for-stalled-in-picking-tasks.md)) and follow it. Do not guess.

## Data delta

Reads/writes `warehouse_tasks` (`pick`, `putback`, `blind_recount`, `bound_pending`, `is_vip`, `outbound_order_id`) via `T5` and `@/modules/inventory` `*InTx` primitives via `T4`.

— `data-model.md §Entities, warehouse_tasks, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `GET /api/w/{warehouseId}/tasks` (`listOutboundWarehouseTasks`) · `POST .../tasks/{taskId}/claim` (`claimOutboundTask`) · `POST .../reclaim` (`reclaimOutboundTask`)
- `POST .../pickup` (`pickupPutbackTask`) · `POST .../complete` (`completePutbackTask`) · `POST .../abort` (`abortPutbackTask`) · `POST .../reassign-cart` (`reassignCartPutbackTask`)

— `contracts/openapi.yaml, tasks operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-13 — happy
> **Given** a post-pick `Cancelled` `Outbound Order` has spawned one mandatory `Putback Task` per distinct `(origin location, SKU, optional Batch)` tuple holding cancelled transit stock in `cart_user_<id>`, a `Packing` Bin, or an `Expedition` Bin (where `cart_user_<id>`-origin tasks start immediately `In Progress` bound to the holding worker—blocking new task claims until the cart is cleared—and staging-origin tasks start open in the shared queue)
> **When** an authorized Picker / Storekeeper executes a bound cart-origin `Putback Task` (or claims a staging-origin `Putback Task` from the shared queue, lazily re-evaluating `Putaway Rule` if in `Needs Target Bin`), confirms source pickup if staged in `Packing` or `Expedition`, and places the stock into the `Putaway Rule`-suggested `Storage` `Bin`—or follows automatic `Soft Freeze` redirection, recovers a `Needs Target Bin` task via manual override to another active unfrozen capacity-valid `Storage` `Bin` with a mandatory `Reason Code`, or aborts a staging-origin task returning any cart stock to the source staging `Bin`
> **Then** the system atomically clears the order's bound transit reservation, returns the stock to sellable `Available Stock` in the target `Storage` `Bin`, releases any expected-stock commitment, and records balanced zero-sum `Stock Ledger` entries.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

### AC-13b — error
> **Given** an authorized Picker / Storekeeper is claiming or executing a `Putback Task` in the active warehouse
> **When** the worker attempts to place putback stock into an inactive, `Soft Freeze`, non-`Storage`, wrong-SKU `static`, or over-capacity `Bin`, submits a manual target-`Bin` override without a valid `Reason Code` (or explanation when `other`), attempts to abort a cart-origin `Putback Task` (which must be completed or supervisor-reassigned after physical handoff), or attempts to claim a staging-origin `Putback Task` while already holding another `In Progress` floor task
> **Then** the system blocks the action atomically and explains the violated placement, override-reason, cart-ownership, or single-active-task rule in plain language without mutating `Stock Quant` balances or task state.
>
> — `spec.md §5, AC-13b, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `claimOutboundTaskUseCase` (VIP-first `SKIP LOCKED`, max-1 active task + `bound_pending` check, lazy `Putaway Rule` on staging `Putback`) and `reclaimOutboundTaskUseCase` (two-mode `ADR-0005`) in `src/modules/tasks/application/outbound-tasks.ts`.
- [ ] Implement `pickupPutbackTaskUseCase`, `completePutbackTaskUseCase` (auto-promoting next `bound_pending` cart task), `abortPutbackTaskUseCase` (blocking cart-origin), and `reassignCartPutbackTaskUseCase` (`cart_user_A -> cart_user_B`) in `putback-tasks.ts`.
- [ ] Export `*InTx` task creation/sync helpers (`createPickTaskInTx`, `spawnPutbackTasksInTx`, `upsertBlindRecountTaskInTx`, `syncPickTaskVipInTx`, `cancelOrderPickTaskInTx`) from `src/modules/tasks/index.ts`.
- [ ] Write integration tests verifying `bound_pending` auto-promotion, cart-origin abort block, and two-mode reclaim.

## Edge cases

| Case | Behaviour |
|---|---|
| Worker holding `bound_pending` cart putback tries to claim open task | Blocked with `TASK_ALREADY_CLAIMED` |
| Reassigning cart-origin `Putback Task` to busy worker | Blocked with `CONFLICT` naming target worker active task |
| Target `Storage` Bin receives `Soft Freeze` before placement | Auto-redirects via `Putaway Rule` or marks `needs_target_bin = true` |

## Definition of Done

- [ ] Integration tests pass for `AC-03`, `AC-04`, `AC-12`, `AC-13`, `AC-13b`, `AC-14`, `AC-15`
- [ ] Zero imports from `@/modules/outbound` inside `src/modules/tasks/**`
- [ ] `pnpm typecheck` and `pnpm lint` clean
