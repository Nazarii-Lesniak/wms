---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-08"
feature_size: "M"
ticket: "Step 2 — auth-warehouses-shell"
---

# 0005 — Use PostgreSQL Rate-Limit Buckets with Opportunistic Cleanup on Write

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Nazarii Lesniak (Architect / Owner)

## Context

`spec.md` §6.1 mandates rate limits across serverless Vercel instances: failed sign-in (`≤ 10` per 15 min per `(source IP, identifier)` and `≤ 50` per 15 min per source IP), registration (`≤ 10` total attempts per 15 min per source IP), and direct-add staff lookup (`≤ 10` per minute per `Account Holder`). All limits must survive Vercel serverless horizontal scaling while respecting the strict `$0` hosting ceiling and Neon Free's 5-minute scale-to-zero budget.

## Decision drivers

- Consistent cross-instance brute-force & enumeration protection (`spec.md` §6.1, `AC-02`, `AC-07`).
- Strict `$0` infrastructure ceiling and Neon Free 5-minute scale-to-zero preservation (no background cron or idle DB polling, `spec.md` §6, `docs/adr/0001`).
- Warm write latency p95 `≤ 400 ms` (`spec.md` §6).

## Considered options

1. **PostgreSQL durable fixed-window bucket table (`auth_rate_limits`) with atomic `INSERT ... ON CONFLICT DO UPDATE` and opportunistic expired-row cleanup on write** — Uses one row per `(scope, key_hash, window_start)` inside the existing PostgreSQL 18 pool, shares state across all Vercel serverless instances, and deletes expired rows opportunistically during write traffic with zero background cron jobs.
2. **PostgreSQL append-only attempt log table queried with rolling `COUNT(*)` over the 15-minute / 1-minute window** — Provides exact sliding-window semantics without fixed-window boundary bursts, but writes one row per attempt and requires wider range scans and heavier opportunistic deletes under brute-force bursts.
3. **PostgreSQL `UNLOGGED` bucket table (`CREATE UNLOGGED TABLE auth_rate_limits`)** — Avoids WAL overhead on high-volume auth bursts while keeping the same bucket schema, but truncates automatically on crash/failover recovery and is not replicated cleanly across Neon storage restarts.

## Decision outcome

**Chosen:** Option 1. A standard durable PostgreSQL bucket table with atomic `INSERT ... ON CONFLICT DO UPDATE` and opportunistic cleanup delivers globally consistent enforcement across all Vercel serverless instances at `$0` incremental cost, stays compact under bursts compared to an append-only attempt log (Option 2), avoids unexpected truncation on Neon compute restarts (Option 3), and preserves Neon Free's 5-minute scale-to-zero by avoiding any scheduled cleanup cron.

## Consequences

**Positive**
- Consistent rate-limit enforcement across all Vercel serverless instances and cold starts.
- Zero new infrastructure vendors, secrets, or network hops.
- Zero background DB polling; Neon suspends cleanly after 5 minutes of inactivity.

**Negative**
- Adds one lightweight indexed upsert query (~2–5 ms warm) to sign-in, registration, and direct-add attempts.
- Opportunistic cleanup leaves expired rows on disk during quiet periods until the next write (bounded and tiny relative to Neon Free's 1 GB storage).

**Neutral**
- Rate-limit keys hash `(scope, source_ip, identifier)` so raw emails or IP addresses are not stored in plaintext in the bucket table.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0002-disable-automatic-unverified-email-oauth-merging]]
