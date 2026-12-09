---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-09"
feature_size: "M"
ticket: "warehouse-topology"
---

# 0005 — Enforce Bulk Generation Rate Limit via PostgreSQL Sliding-Window Attempt Log

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** Nazarii Lesniak (Owner / Architect)

## Context

`AC-06b` and `spec.md` §6.1 require a durable, cross-instance **trailing 60-second** rate limit of at most `10` Bulk Bin Generator submission attempts per minute per `Account Holder`, counting both successful and rejected attempts across Custom and Sandbox Warehouses combined, and returning how many seconds the user must wait before retrying. On Vercel Free, consecutive requests may hit different serverless instances (ruling out in-memory limiters), `$0` hosting rules out Redis, and Step 2's existing `auth_rate_limits` table is owned by `auth` with fixed clock-aligned buckets (`Math.floor(now / windowMs) * windowMs`).

## Decision drivers

- **Exact trailing 60-second window semantics** (`spec.md` §5 AC-06b, §6.1): Prevent fixed-window boundary double-bursts (`10` attempts at `:59` + `10` at `:01`) and compute accurate wait seconds until the oldest in-window attempt expires.
- **Count both successful and rejected attempts** (`spec.md` §5 AC-06b): A rolled-back bulk batch (quota cap, invalid range, or canonical address collision) must still consume one attempt slot.
- **Zero-budget serverless compatibility** (`docs/adr/0001`, Neon Free 5-minute scale-to-zero): Durable across Vercel instances in PostgreSQL 18 without paid Redis or background cron jobs that prevent Neon suspend.
- **Module decoupling** (`docs/adr/0002`): Keep operational topology throttling independent from `auth`'s authentication brute-force schema (`chk_auth_rate_limits_scope`).

## Considered options

1. **Topology-owned PostgreSQL sliding-window attempt log (`topology_bulk_rate_limit_events`) executed in a dedicated short pre-flight transaction with per-user `pg_advisory_xact_lock` and opportunistic cleanup** — Stores `(id, user_id, attempted_at)` indexed on `(user_id, attempted_at DESC)`. Before the bulk-generation transaction opens, a short transaction locks per user, deletes expired rows (`attempted_at <= now - 60s`), counts rows in `(now - 60s, now]`, rejects with `RATE_LIMITED` and exact `retryAfterSeconds = ceil((oldestAttempt + 60s - now) / 1000)` when `>= 10`, or inserts 1 row and commits so rejected batches remain counted.
2. **Extend Step 2's `auth_rate_limits` table and `auth.consumeRateLimit` facade with a new `topology_bulk_generate` scope** — Reuses existing code (~20 LOC + `chk_auth_rate_limits_scope` migration), but uses aligned fixed 60-second windows (permitting 2x boundary bursts unless `auth_rate_limits` itself is refactored) and couples `topology` operational throttling to `auth`.
3. **Introduce a new generic sliding-window rate-limiter in `src/shared/rate-limit/`** — Centralizes sliding-window logic for hypothetical future modules, at the cost of expanding Step 3 scope into `src/shared/` while leaving two parallel rate-limit mechanisms alongside `auth_rate_limits`.

## Decision outcome

**Chosen:** Option 1 (Topology-owned `topology_bulk_rate_limit_events` sliding-window log with pre-flight transaction and opportunistic cleanup). It satisfies `AC-06b`'s exact trailing 60-second window and rejected-attempt accounting across all Vercel instances at `$0` cost, preserves Neon Free scale-to-zero with zero cron jobs, avoids touching `auth` schema, and stays well within the `p95 <= 800 ms` Bulk Bin Generator latency budget.

## Consequences

**Positive**
- Exact trailing 60-second enforcement with zero fixed-window boundary bursts and accurate `retryAfterSeconds` calculation.
- Pre-flight commit guarantees that attempts rejected for quota overflow, inverted ranges, or address collisions still count toward the 10-attempt limit.
- Opportunistic deletion on write keeps the table tiny (at most 10 active rows per active administrator) without scheduled cron jobs that would wake Neon Free.
- Zero schema coupling with `src/modules/auth`.

**Negative**
- Adds one small table (`topology_bulk_rate_limit_events`) and one extra short pre-flight database round-trip (~10–25 ms) per Bulk Bin Generator submission.
- Slightly more SQL than a fixed-window counter upsert.

**Neutral**
- `pg_advisory_xact_lock` is scoped strictly to the short pre-flight rate-limit transaction (separate from the main `warehouses -> bins` topology transaction), so it cannot deadlock with the repository's table lock hierarchy.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §6, §8
- Related ADR: `docs/features/auth-warehouses-shell/adr/0005-*` (Step 2 opportunistic DB rate-limit cleanup precedent)
