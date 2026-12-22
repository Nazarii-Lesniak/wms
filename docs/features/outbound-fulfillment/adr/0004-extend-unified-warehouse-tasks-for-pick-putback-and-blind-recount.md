---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-21"
feature_size: "L"
ticket: "Step 7 — outbound-fulfillment"
---

# 0004 — Extend unified warehouse_tasks table for pick, putback, and deduplicated blind_recount

- **Status:** Accepted
- **Date:** 2026-12-21
- **Deciders:** Architect, Nazarii Lesniak

## Context

Step 6 introduced `src/modules/tasks` and `warehouse_tasks` scoped initially to `task_type = 'putaway'`, with a partial unique index `uq_warehouse_tasks_single_active_per_worker` (`WHERE status = 'in_progress'`) and `FOR UPDATE SKIP LOCKED` claiming. Step 7 requires single-order VIP-first `pick` tasks, mandatory `putback` tasks (bound cart-origin and open staging-origin), and a deduplicated `blind_recount` trigger (`≤ 1` open blind recount per `Short-Pick` frozen `Bin` for Step 8), while enforcing at most one active `In Progress` floor task per `Picker / Storekeeper` across all floor task types (AC-04, AC-12, AC-13b).

## Decision drivers

- Spec AC-04, AC-05, AC-12, AC-13b: zero double-claimed tasks, max-1 `In Progress` floor task per worker across `Putaway`, `Pick`, and `Putback`, VIP-first picking queue ordering, and ≤ 1 open `blind_recount` task per `Short-Pick` `Bin`.
- Spec §6 NFR: p95 ≤ 200 ms queue browse/filter up to 2,000 tasks.
- Step 8 (`audit`) readiness: `blind_recount` tasks queued by Step 7 are directly consumed by Step 8 without a separate handoff table.

## Considered options

1. **Extend existing `warehouse_tasks` table and `tasks` module** — Relax `chk_warehouse_tasks_*` constraints via paired SQL migration to support `task_type IN ('putaway', 'pick', 'putback', 'blind_recount')` and `status IN ('open', 'in_progress', 'bound_pending', 'completed', 'cancelled')`, add `is_vip` priority sorting, `outbound_order_id`, and `source_origin` (`outbound_order`, `outbound_cancel_cart`, `outbound_cancel_staging`, `short_pick_freeze`), plus partial unique index `UNIQUE(warehouse_id, source_bin_id) WHERE task_type = 'blind_recount' AND status IN ('open', 'in_progress')`.
2. **Create separate `outbound_picking_tasks` and `outbound_putback_tasks` tables inside `outbound`** — Isolate outbound task schemas from `warehouse_tasks` and enforce the max-1 active task invariant via application-level cross-table checks.

## Decision outcome

**Chosen:** Option 1. Extending `warehouse_tasks` lets the single existing PostgreSQL partial unique index (`uq_warehouse_tasks_single_active_per_worker`) atomically enforce max-1 `In Progress` floor task across `Putaway`, `Pick`, and `Putback` under `FOR UPDATE SKIP LOCKED`, while natively deduplicating `Short-Pick` `blind_recount` triggers with a partial unique index.

## Consequences

**Positive**
- Database-level guarantee of zero double-claims and max-1 active task across all floor task types with zero cross-table race conditions.
- Reuses `tasks` module polling (`SCR-03`), `ActiveWorkProviderPort`, and `Soft Freeze` target redirection (`syncTasksAfterSoftFreezeInTx`) for `Putback Task` records.
- Step 8 (`audit`) reads `task_type = 'blind_recount'` directly from `warehouse_tasks`.

**Negative**
- `warehouse_tasks` carries type-specific nullable columns and `CHECK` constraints (`putaway`/`putback` vs `pick` vs `blind_recount`) that must be carefully validated in migrations.
- `tasks` and `outbound` must respect strict acyclic imports (`outbound` calls `tasks` facade; `tasks` never imports `outbound`, using callbacks/ports registered in `src/instrumentation.ts` if needed).

**Neutral**
- For `cart_user_<id>`-origin `Putback Task` records spawned on post-pick cancel or Cart Recovery reclaim, the first tuple is inserted directly with `status = 'in_progress'` and `assigned_to_user_id = holdingUserId` in the same transaction that cancels the worker's `In Picking` task; any sibling cart-origin tuples for the same worker are inserted with `status = 'bound_pending'` and `assigned_to_user_id = holdingUserId` (relaxing `chk_warehouse_tasks_status` and `chk_warehouse_tasks_open_unassigned`), auto-promoting the next `bound_pending` task to `in_progress` upon completion and blocking all non-cart claims until `cart_user_<id>` is empty.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0005-support-two-mode-supervisor-reclaim-for-stalled-in-picking-tasks]], [[0007-wire-outbound-ac-16-cross-context-guards-through-composition-root]]
