---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-13"
feature_size: "M"
ticket: "sku-catalog-partners"
---

# 0006 — Persist Batch Hold state with append-only hold events

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Nazarii Lesniak, Architect

## Context

`spec.md` (AC-10, AC-10b, AC-12, §6.1) requires `Warehouse Manager / Supervisor`-exclusive `Batch Hold` placement and release with mandatory `Reason Code` (and free-text explanation for `Other`), an immutable newest-first audit history, fast filtering by hold status (`p95 ≤ 200 ms`), and downstream FEFO allocation blocking in Steps 5–7.

## Decision drivers

- Browse/filter latency `p95 ≤ 200 ms` and Batch Hold write + audit append `p95 ≤ 250 ms` (`spec.md` §6 NFR).
- Strict append-only accountability trail (`spec.md` §6.1 abuse cases).
- Clean read contract for downstream `inventory` / `outbound` FEFO allocation filtering.

## Considered options

1. **Materialized `is_held` + `current_hold_reason_code` on `batches` updated atomically with append-only `batch_hold_events`** — Store current hold state directly on `batches`, lock the batch row `FOR UPDATE` in `withTransaction()`, reject same-state transitions (`AC-10b`), update `batches`, and `INSERT` an immutable row into `batch_hold_events`.
2. **Pure event-sourced read from `batch_hold_events`** — Omit hold columns on `batches` and compute current hold status via a lateral/window join on every catalog filter and FEFO allocation query.

## Decision outcome

**Chosen:** Option 1 (Materialized hold state on `batches` + append-only `batch_hold_events`). It keeps catalog filtering and downstream FEFO allocation queries simple and indexed (`O(1)` per batch), while `withTransaction()` + `FOR UPDATE` guarantees the materialized state and append-only audit log can never diverge.

## Consequences

**Positive**
- Fast `p95 ≤ 200 ms` filtering by `Batch Hold` status on `SCR-01` and `SCR-02` without lateral subqueries.
- Mirrors `topology`'s `bins.is_frozen` + `bin_freeze_events` pattern.
- Guarantees atomic state-transition validation (`AC-10b`) under concurrent supervisor clicks.

**Negative**
- Requires updating two tables (`batches` + `batch_hold_events`) inside `withTransaction()` on every hold/release action.

**Neutral**
- Any `Batch` with `≥ 1` row in `batch_hold_events` becomes permanently ineligible for date edits or hard-deletion (`AC-09b`), even if the hold is later lifted.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5, §6
- Related ADR: [[0003-decouple-cross-module-usage-checks-via-pluggable-catalog-usage-port]]
