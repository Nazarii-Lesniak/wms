---
id: T15
title: "Extend Picking & Putback Queue (SCR-03) and build Putback Terminal (SCR-10)"
layer: "ui"
deps: ["T3", "T10", "T11"]
blocks: ["T16"]
acs: ["AC-03", "AC-04", "AC-12", "AC-13", "AC-13b", "AC-14", "AC-15", "AC-16"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/tasks/[taskId]/putback/page.tsx"
  - "src/modules/tasks/presentation/task-queue-view.tsx"
  - "src/modules/tasks/presentation/putback-terminal.tsx"
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T15 — Extend Picking & Putback Queue (SCR-03) and build Putback Terminal (SCR-10)

## Place in the sequence

- **Blocked by:** `T3 — Shared parcel labels`, `T10 — Wiring`, `T11 — Ports` · **Blocks:** `T16 — Concurrency & E2E tests` · **Wave:** 5 (parallel with `T12`, `T13`, `T14`).
- **Lane:** own lane (`tasks/[taskId]/putback/page.tsx`, `src/modules/tasks/presentation/**`).

## Why (user story)

> **As a** Picker / Storekeeper
> **I want** to execute mandatory `Putback Task` records spawned by post-pick `Cancelled` orders (bound to the holding worker for `cart_user_<id>` origin, or claimable from the shared queue for `Packing` or `Expedition` origin) to return cancelled transit stock to `Putaway Rule`-suggested `Storage` `Bin` locations (with `Soft Freeze` redirection, `Needs Target Bin` fallback, or manual override with a mandatory `Reason Code`)
> **So that** cancelled outbound inventory returns promptly to sellable shelves and virtual carts and staging bins never accumulate orphaned stock.
>
> — `spec.md §4, US-07, verbatim` · full text: [spec.md](../spec.md)

This task extends the unified task queue (`SCR-03`) for VIP-first `pick`, `putback`, `blind_recount`, `bound_pending`, and supervisor reclaim/reassign launches, and builds `SCR-10` (Putback Task Execution Terminal).

## Inlined context

> `SCR-03 — Picking & Putback Task Queue`: states `default` (VIP-first `is_vip DESC, created_at ASC`, `bound_pending` badge), `loading`, `empty`, `warning` (max-1 active task / cart-bound disables Claim), `error` (`TASK_ALREADY_CLAIMED`, `403`, `429`), `success`, `polling-paused` (`90s`).
> `SCR-10 — Putback Task Execution Terminal`: cart-origin starts at Step 2 placement with Abort disabled/blocked; staging-origin starts at Step 1 source pickup with Abort enabled; handles `Soft Freeze` auto-redirect, `Needs Target Bin` override + `Reason Code`, and auto-promotion of next sibling `bound_pending` task.
>
> — `screens.md §Screens, SCR-03 & SCR-10, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `ActiveCartBanner` must route `pick` tasks to `/w/<id>/outbound/<orderId>/pick` (`SCR-04`) and `putback` tasks to `/w/<id>/tasks/<taskId>/putback` (`SCR-10`); zero background polling when hidden or idle `> 90s`.
>
> — `ADR-0007 & spec.md §6, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Calls `listOutboundWarehouseTasks`, `claimOutboundTask`, `pickupPutbackTask`, `completePutbackTask`, `abortPutbackTask` (and launches `SCR-09` for `reclaimOutboundTask` / `reassignCartPutbackTask`).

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

- [ ] Extend `src/modules/tasks/presentation/task-queue-view.tsx` (`SCR-03`) with VIP badge/filter, `taskType` filter (`pick`/`putback`/`putaway`/`blind_recount`), `bound_pending` status badge, Claim/Resume routing, and Supervisor Reclaim/Reassign triggers (`SCR-09`).
- [ ] Build RSC page `src/app/[locale]/w/[warehouseId]/tasks/[taskId]/putback/page.tsx` (`force-dynamic`).
- [ ] Build `src/modules/tasks/presentation/putback-terminal.tsx` (`SCR-10`) handling cart-origin vs staging-origin steps, `Soft Freeze` redirect warning, `Needs Target Bin` manual override, sibling `bound_pending` auto-advance, and cart-origin abort block.
- [ ] Add Vitest component tests covering `SCR-03` and `SCR-10`.

## Edge cases

| Case | Behaviour |
|---|---|
| Completing 1st cart-origin `Putback Task` when sibling `bound_pending` exists | Transitions directly to the newly promoted `Putback Task` on `SCR-10` with toast |
| Cart-origin `Putback Task` opened on `SCR-10` | Abort button hidden/disabled with helper text pointing to Supervisor reassignment (`SCR-09`) |
| `Soft Freeze` hit on suggested `Storage` `Bin` | Displays warning `ErrorAlert` showing redirected `Storage` `Bin` or `Needs Target Bin` override prompt |

## Definition of Done

- [ ] Component tests pass for `SCR-03` and `SCR-10` across all declared states
- [ ] `pnpm typecheck` and `pnpm lint` clean
