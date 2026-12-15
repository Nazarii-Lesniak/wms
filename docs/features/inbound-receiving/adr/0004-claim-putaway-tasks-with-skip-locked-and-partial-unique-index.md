---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead"]
updated_at: "2026-12-15"
feature_size: "M"
ticket: "roadmap-step-6-inbound-receiving"
---

# 0004 — Claim Putaway Tasks with FOR UPDATE SKIP LOCKED and partial unique index

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Nazarii Lesniak, Architect

## Context

Multiple `Picker / Storekeeper` workers browse the same live `Putaway Task` queue and may click "Claim" on the same task simultaneously, or a single worker may attempt to claim two different tasks from two browser tabs at the exact same millisecond. AC-09 and AC-10 require zero double-claimed tasks and at most one active `In Progress` `Putaway Task` per worker per warehouse.

## Decision drivers

- Spec §6 NFR: 0 double-claimed `Putaway Task` records under concurrent claims.
- AC-09 & AC-10: at most one active `In Progress` `Putaway Task` per `Picker / Storekeeper` in the active warehouse at a time.
- `docs/adr/0003`: PostgreSQL 18 WebSocket pooled interactive transactions with `FOR UPDATE SKIP LOCKED` for task queues.

## Considered options

1. **`FOR UPDATE SKIP LOCKED` on claim + partial unique index `UNIQUE(warehouse_id, assigned_to_user_id) WHERE status = 'in_progress'`** — Lock the candidate open task row without blocking other claimers and let PostgreSQL enforce the single-active-task invariant atomically via a partial unique index.
2. **`FOR UPDATE SKIP LOCKED` on claim + dedicated per-worker active-task lock table** — Maintain a separate `worker_active_tasks(warehouse_id, user_id PRIMARY KEY, task_id)` table inserted/deleted alongside every claim, completion, abort, and reclaim.
3. **`FOR UPDATE SKIP LOCKED` on claim + transaction-scoped `pg_advisory_xact_lock(warehouse_id, user_id)` + application count check** — Serialize concurrent claims by the same worker via advisory locks and verify active task count in SQL before updating.

## Decision outcome

**Chosen:** Option 1 (`FOR UPDATE SKIP LOCKED` + partial unique index). Unlike Option 2, it avoids maintaining a duplicate lock table that can drift on abort/reclaim; unlike Option 3, the invariant is declaratively enforced on `warehouse_tasks` itself for every write path (even ad-hoc scripts or future Step 7 use cases) without hash-collision risk on advisory lock keys.

## Consequences

**Positive**
- Mathematically guarantees zero double-claims and at most one `In Progress` task per worker per warehouse under arbitrary concurrency.
- PostgreSQL unique violation (`23505`) maps cleanly to `APP_ERROR_CODES.CONFLICT` / `TASK_ALREADY_CLAIMED`.

**Negative**
- Relies on PostgreSQL-specific partial unique index syntax (acceptable because PostgreSQL 18 is a pinned §2 technical constraint).

**Neutral**
- Step 7 (`outbound-picking`) can extend the same `tasks` table and partial unique index strategy (or scope it by task-claiming policy) without redesigning the queue engine.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0003-orchestrate-cross-module-writes-in-single-database-transaction]]
