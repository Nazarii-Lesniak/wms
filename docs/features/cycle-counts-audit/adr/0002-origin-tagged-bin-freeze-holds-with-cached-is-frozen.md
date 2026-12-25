---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-23"
feature_size: "M"
ticket: "Step 8 (cycle-counts-audit)"
---

# 0002 — Model independent origin-tagged bin freeze holds with cached bins.is_frozen

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Architect, Nazarii Lesniak

## Context

Prior steps modeled `Soft Freeze` as a single boolean `bins.is_frozen` plus an append-only `bin_freeze_events` log. Step 8 requires `manual` supervisor holds (e.g., damaged rack) to coexist with `short_pick` and `cycle_count` holds so auto-unfreeze on count closure never clears a manual hold, while also allowing a supervisor to release a coexisting `manual` hold specifically during an active count.

## Decision drivers

- `spec.md` AC-01, AC-03, AC-06, AC-09, AC-10: independent coexistence of `manual`, `short_pick`, and `cycle_count` holds; reject duplicate active `manual` holds; block full `Bin` unblock during active recounts or pending adjustments.
- `spec.md` §6 NFR: 0 manually locked `Freeze Hold` records cleared on audit close.
- Backward compatibility with Steps 3–7 queries reading `bins.is_frozen`.

## Considered options

1. **Normalized `bin_freeze_holds` table (`hold_origin`: `manual` | `short_pick` | `cycle_count`) + atomically maintained cached `bins.is_frozen` boolean** — Partial unique index enforces at most 1 active `manual` hold per `Bin`; every hold acquire/release updates `bins.is_frozen = EXISTS(active holds)` in the same transaction.
2. **Replace `bins.is_frozen` boolean with a `JSONB` hold array on `bins`** — Avoids a join table, but complicates partial-unique constraints, foreign-key references to campaigns/tasks, and indexed lookups by hold origin.
3. **Derive `is_frozen` strictly via `EXISTS(...)` subquery without caching on `bins`** — Requires refactoring every Step 3–7 query (`FEFO / FIFO Allocation`, putaway cascade, topology filters) and adds join overhead on hot picking paths.

## Decision outcome

**Chosen:** Option 1. Preserves 100% read compatibility with Steps 3–7 (`bins.is_frozen`) while giving PostgreSQL relational integrity, partial-unique `manual` hold enforcement, and clean audit-only release semantics.

## Consequences

**Positive**
- Zero breaking changes to Step 3–7 `bins.is_frozen` readers (`FEFO / FIFO Allocation`, putaway, outbound).
- Enforces at most one active `manual` hold per `Bin` at the database level while allowing `manual` + `short_pick`/`cycle_count` coexistence.

**Negative**
- Requires a data backfill in the forward migration for any currently frozen `bins` row (`is_frozen = TRUE`) to seed a matching active `bin_freeze_holds` row.

**Neutral**
- `topology` owns `bin_freeze_holds` and exposes transactional acquire/release facade methods consumed by `outbound` and `audit`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0003-extend-warehouse-tasks-and-link-campaigns-via-join-table]]
