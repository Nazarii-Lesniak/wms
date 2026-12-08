---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-08"
feature_size: "M"
ticket: "Step 2 — auth-warehouses-shell"
---

# 0004 — Enforce Free-Tier Quotas and Single-Use Invitations with PostgreSQL Row-Level Locking

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Nazarii Lesniak (Architect / Owner)

## Context

`auth-warehouses-shell` must guarantee zero quota overcommits under concurrent requests (`spec.md` §6): at most 1 owned `Custom Warehouse` per Free-tier `Account Holder` (`AC-06`), at most 5 `Seat`s per `Custom Warehouse` counting active members plus unexpired `Pending Invitation`s (`AC-08`), and zero duplicate redemptions of a single-use `Pending Invitation` link (`AC-04`, `AC-08`). Under standard `READ COMMITTED` isolation without explicit locking, two parallel requests can both read `count < limit` and both insert.

## Decision drivers

- 0 quota overcommits and 0 duplicate invitation redemptions under concurrent load (`spec.md` §6, §7).
- Warm write latency p95 `≤ 400 ms` (`spec.md` §6).
- Alignment with `docs/adr/0003` (interactive `withTransaction()` over `pg.Pool` / Neon WebSocket `Pool`, deterministic row-lock ordering, zero business-logic SQL triggers).

## Considered options

1. **PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) on parent owner/warehouse rows + atomic conditional `UPDATE` on invitation redemption inside `withTransaction()`** — Lock the `users` row before counting/inserting an owned `Custom Warehouse`; lock the `warehouses` row before counting active members + unexpired `Pending Invitation`s and inserting a new `Seat` or invitation; redeem an invitation with an atomic `UPDATE ... WHERE token_hash = $1 AND status = 'pending' AND expires_at > now() RETURNING *` after locking the parent `warehouses` row.
2. **`SERIALIZABLE` transaction isolation with application-level retry loop** — Prevents phantom writes without explicit `FOR UPDATE`, but introduces serialization-failure (`40001`) retry boilerplate and unpredictable tail latency under contention.
3. **Transaction-scoped advisory locks (`pg_advisory_xact_lock(hashtext(...))`)** — Serializes concurrent quota checks without locking `users`/`warehouses` rows, but relies on hashed synthetic keys outside PostgreSQL's foreign-key and lock-order model and risks rare 32-bit hash collisions.

## Decision outcome

**Chosen:** Option 1. Locking the concrete parent row (`users` for owned-warehouse creation; `warehouses` for 5-`Seat` operations, staff edits, and `Danger Zone` deletion) in deterministic parent-first order directly extends `docs/adr/0003`, guarantees exact quota counts with zero retry loops, and pairs with an atomic conditional `UPDATE` to make single-use invitation redemption race-proof.

## Consequences

**Positive**
- Provably 0 quota overcommits and 0 duplicate invite redemptions under concurrent integration tests in CI.
- Lock scope is strictly per-user or per-warehouse, so different tenants never block one another.
- Consistent with `docs/adr/0003` deterministic lock ordering and zero hidden SQL trigger logic.

**Negative**
- Concurrent administrative mutations on the *same* warehouse serialize briefly on the `warehouses` row lock (negligible at 5-seat Free scale, well under p95 `≤ 400 ms`).

**Neutral**
- Expired `Pending Invitation` rows remain queryable in history while contributing `0` to the active `Seat` count (`status = 'pending' AND expires_at > now()`).

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0003-scope-tenant-context-by-warehouse-url-path-and-db-active-role]]
