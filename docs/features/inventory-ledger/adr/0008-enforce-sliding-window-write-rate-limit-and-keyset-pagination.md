---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-14"
feature_size: "L"
ticket: "inventory-ledger"
---

# 0008 — Enforce Sliding-Window Write Rate Limiting in PostgreSQL and Keyset Cursor Pagination

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Nazarii Lesniak (Architect / Tech Lead)

## Context

`spec.md` §6.1 requires rate-limiting external Step 5 write mutations (`manual bin-to-bin moves`, `lost_and_found` adjustments, and `Putaway Rule` create/edit/deactivate/reactivate/delete) to `≤ 60 write requests per minute per (Account Holder, warehouse)` without throttling internal batch calls to `FEFO / FIFO Allocation` or `expected` commitment primitives from Steps 6–9, while keeping `Stock Quant` and `Stock Ledger` browse/filter views (`SCR-01`, `SCR-02`) within `p95 ≤ 200 ms` up to 5,000+ ledger rows using bounded cursor pagination (`≤ 100` rows per page) under a `$0/mo` hosting ceiling (`docs/adr/0001`).

## Decision drivers

- `spec.md` §6: `p95 ≤ 200 ms` stock balance & `Stock Ledger` browse/filter up to 5,000 rows; `≥ 25 req/s` throughput.
- `spec.md` §6.1: `≤ 60 write requests/min per (Account Holder, warehouse)` on external Step 5 writes without throttling internal batch calls; bounded `≤ 100` rows/page cursor pagination.
- `docs/adr/0001`: Zero paid Redis or external rate-limiting services (`$0/mo`).

## Considered options

1. **PostgreSQL sliding-window event log (`inventory_write_rate_limit_events`) with `pg_advisory_xact_lock` at the external write boundary + composite keyset cursor pagination (`≤ 100` rows/page)** — Mirrors `topology_bulk_rate_limit_events` and `upload_rate_limit_events`, keyed by `(account_holder_id, warehouse_id, attempted_at)` inside a short pre-flight transaction invoked strictly on external Step 5 writes, paired with keyset cursor pagination (`(created_at DESC, id DESC)` on ledger; `(canonical_address ASC, sku_code ASC, id ASC)` on quants) and SQL aggregate reconciliation.
2. **Fixed 1-minute bucket counter table + SQL `LIMIT/OFFSET` pagination** — Increments a single counter per minute bucket and slices query pages with `OFFSET`.

## Decision outcome

**Chosen:** Option 1 (Sliding-window PostgreSQL event log + keyset cursor pagination). It eliminates 2× minute-boundary burst spikes, keeps internal Step 6–9 batch primitives completely unthrottled by gating only external Step 5 write actions, reuses the exact advisory-lock + opportunistic pruning pattern from `topology` and `catalog` at `$0` cost, and avoids `OFFSET` degradation as `stock_ledger_entries` grows past 5,000 rows.

## Consequences

**Positive**
- Exact 60-second sliding-window enforcement per `(Account Holder, warehouse)` with zero external Redis cost.
- `O(1)` index seek per cursor page (`≤ 100` rows) sustaining `p95 ≤ 200 ms` on `SCR-01` and `SCR-02`.

**Negative**
- Adds one lightweight rate-limit table and a brief pre-flight DB round-trip before external Step 5 write transactions.

**Neutral**
- Opportunistic pruning removes expired rate-limit rows older than 60 seconds during `consumeWriteAttempt` so table size remains negligible in Neon Free.

## Links

- Spec: [[../spec.md]] (`US-01`, `US-02`, `US-03`, `US-06`, `AC-10`, §6, §6.1)
- SAD: [[../sad.md]] §4, §5, §8
- Related ADR: `docs/features/warehouse-topology/adr/0005-enforce-bulk-generation-rate-limit-via-postgresql-sliding-window-log.md`
