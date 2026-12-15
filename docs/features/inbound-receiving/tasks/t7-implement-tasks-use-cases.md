---
id: T7
title: "Implement tasks application use cases and public barrel"
layer: "app"
deps: ["T4", "T5"]
blocks: ["T8", "T9"]
acs: ["AC-09", "AC-10", "AC-11", "AC-12", "AC-13", "AC-14"]
files_hint:
  - "src/modules/tasks/application/putaway-use-cases.ts"
  - "src/modules/tasks/application/tasks-use-cases.test.ts"
  - "src/modules/tasks/index.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Implement tasks application use cases and public barrel

## Place in the sequence

- **Blocked by:** T4, T5 · **Blocks:** T8, T9 · **Wave:** 3 (parallel with T6).
- **Lane:** own lane (`src/modules/tasks/application/` and `src/modules/tasks/index.ts`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to reclaim a stalled `In Progress` `Putaway Task` with a mandatory `Reason Code` so that any stock held in the assigned worker's `cart_user_<id>` returns atomically to the task's source `Bin` (or an eligible active unfrozen `Bin` in the same source zone), target expected capacity is released, and the task returns to the open queue
> **So that** an abandoned device, role change, or off-shift worker never strands physical stock inside a virtual cart.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

Implements `tasks` application use cases (`createPutawayTaskInTx`, `claimPutawayTask`, `pickupPutawayTask`, `completePutawayTask`, `abortPutawayTask`, `reclaimPutawayTask`, `syncTasksAfterSoftFreezeInTx`, `stagedPutawayQuantity`) and exports `src/modules/tasks/index.ts`.

## Inlined context

> Claiming a `Needs Target Bin` task lazily re-evaluates `Putaway Rule` on claim to attach any newly available `Storage` `Bin`, or lets the worker pick via manual override with a `Reason Code` or abort.
>
> — `spec.md §5, AC-09, abridged` · full text: [spec.md](../spec.md)

> **Hard rule:** If zero active unfrozen `Bin` locations exist in that source zone while stock is held in `cart_user_<id>`, reclaim (and abort) is blocked with a clear plain-language error instructing the user to unfreeze or activate a source-zone `Bin` first.
>
> — `spec.md §5, AC-11, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Mutates `warehouse_tasks` and coordinates `stock_quants`, `stock_ledger_entries`, and `expected_commitments` via `@/modules/inventory` facade.

— `data-model.md §Entities, table warehouse_tasks, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Implements backing use cases for `listWarehouseTasks`, `claimPutawayTask`, `pickupPutawayTask`, `completePutawayTask`, `abortPutawayTask`, and `reclaimPutawayTask`.

— `contracts/openapi.yaml §paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-11 (US-06) — happy

> **Given** an `In Progress` `Putaway Task` is stalled while its assigned Picker / Storekeeper holds stock in `cart_user_<id>` (for example after an abandoned shift or lost device)
> **When** an authorized Warehouse Manager / Supervisor reclaims the stalled `Putaway Task` with a mandatory `Reason Code`
> **Then** the system atomically returns any task stock held in the worker's `cart_user_<id>` back to the task's source `Bin` (or an eligible active unfrozen `Bin` in the same source zone—`Receiving` or `Quarantine`—if the original became inactive or frozen; if zero active unfrozen `Bin` locations exist in that source zone while stock is held in `cart_user_<id>`, reclaim is blocked with a clear plain-language error instructing the supervisor to unfreeze or activate a source-zone `Bin` first; if the worker claimed the task but had not yet picked stock into `cart_user_<id>`, reclaim simply releases the assignment without a cart stock movement), releases any target `Storage` `Bin` expected-stock commitment, records any compensating `Stock Ledger` movement with the supervisor's `Reason Code`, and re-queues the `Putaway Task` as open for claiming.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `putaway-use-cases.ts`: `createPutawayTaskInTx`, `claimPutawayTask` (lazy `Needs Target Bin` re-eval), `pickupPutawayTask`, `completePutawayTask` (normal + manual override), `abortPutawayTask`, `reclaimPutawayTask`, `syncTasksAfterSoftFreezeInTx`, `stagedPutawayQuantity`
- [ ] Export public facade + `ActiveWorkProviderPort` / `BinOccupancyPort` / `CatalogUsagePort` adapters in `src/modules/tasks/index.ts`
- [ ] Write unit tests in `src/modules/tasks/application/tasks-use-cases.test.ts`

## Edge cases

| Case | Behaviour |
|---|---|
| `reclaimPutawayTask` when `picked_up_at IS NULL` | Releases `assigned_to_user_id` and re-queues `open` with zero `cart_user_<id>` ledger movement |
| `Soft Freeze` on suggested `Storage` `Bin` | `syncTasksAfterSoftFreezeInTx` updates `target_bin_id` to redirected `Bin` or sets `needs_target_bin = true` |

## Definition of Done

- [ ] Unit tests pass for all `tasks` use cases (`AC-09`, `AC-10`, `AC-11`, `AC-13`, `AC-14a/b`)
- [ ] `pnpm typecheck` and `pnpm lint` pass
