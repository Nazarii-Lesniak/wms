---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-23"
feature_size: "M"
ticket: "Step 8 (cycle-counts-audit)"
---

# 0003 — Extend warehouse_tasks for blind recounts and link campaigns via join table

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Architect, Nazarii Lesniak

## Context

Step 7 already added `task_type = 'blind_recount'` to `warehouse_tasks` with `uq_warehouse_tasks_open_blind_recount_per_bin` and `uq_warehouse_tasks_single_active_per_worker`, but restricted `source_origin` strictly to `'short_pick_freeze'`. Step 8 adds manual `Cycle Count Campaign` launches, overlapping campaign-to-existing-task or `Pending Review` adjustment links, supervisor reclaim with client-draft invalidation, and rejected `attempt + 1` recounts.

## Decision drivers

- `spec.md` AC-01, AC-03, AC-06, AC-09, AC-13(a)(f): at most 1 active `Blind Recount Task` per `Bin`; single active task per worker across `putaway`, `pick`, `putback`, and `blind_recount`; detach-only cancel for shared tasks.
- `spec.md` §6 NFR: 0 duplicate active `Blind Recount Task` records per `Bin` and 0 double-claimed recounts.

## Considered options

1. **Extend `warehouse_tasks` (`source_origin` adding `cycle_count_campaign` and `recount_rejection`, plus `claim_token`, `attempt_number`, `prior_auditor_user_id`) + `cycle_count_campaign_bins` join table** — Reuses `FOR UPDATE SKIP LOCKED`, `uq_warehouse_tasks_open_blind_recount_per_bin`, and `uq_warehouse_tasks_single_active_per_worker`; `cycle_count_campaign_bins` links a campaign `Bin` to either an active `warehouse_task_id` or a `Pending Review` `discrepancy_adjustment_id`.
2. **Create a separate `audit_recount_tasks` table inside `audit`** — Duplicates queue claiming logic and breaks `uq_warehouse_tasks_single_active_per_worker`, requiring cross-table locking to prevent dual-role workers from holding a pick and a recount simultaneously.

## Decision outcome

**Chosen:** Option 1. Keeps one authoritative floor task queue (`warehouse_tasks`) enforcing both uniqueness invariants natively in PostgreSQL while letting multiple campaigns share one underlying `Bin` count or `Pending Review` adjustment cleanly.

## Consequences

**Positive**
- Enforces single-active-task-per-worker and single-active-recount-per-bin natively via existing partial unique indexes.
- Reuses `tasks` queue indexing and `ActiveWorkProviderPort` with minimal extension.

**Negative**
- Widens `warehouse_tasks` check constraints (`chk_warehouse_tasks_source_origin_ref`) in migration `0043+`.

**Neutral**
- `claim_token` is rotated on every claim and supervisor reclaim so stale client drafts are rejected deterministically.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0001-dual-surface-nextjs-app-router-and-client-draft-terminal]], [[0002-origin-tagged-bin-freeze-holds-with-cached-is-frozen]]
