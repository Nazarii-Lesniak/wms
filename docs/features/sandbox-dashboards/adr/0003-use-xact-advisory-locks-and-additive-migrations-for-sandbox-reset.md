---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
ticket: "Step 9 — sandbox-dashboards"
---

# 0003 — Use xact advisory locks and additive migrations for Sandbox Reset and analytics

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Architect, Nazarii Lesniak

## Context

`spec.md` §8 deferred two pre-design questions: (1) which paired SQL migrations (`0051+`) are needed within size `M` for single-Sandbox uniqueness, reset coordination, durable serverless-safe cooldowns, age-nudge tracking, and 90-day analytics latency (`≤ 600 ms`); and (2) how to handle any legacy pre-Step-9 `Sandbox Warehouse` that might hold extra invited members. In addition, `AC-07` requires immediate conflict rejection (zero queuing onto re-seeded IDs) for duplicate resets and concurrent floor mutations during an active `Sandbox Reset`.

## Decision drivers

- `AC-02` requires at most one `Sandbox Warehouse` per `Account Holder` even under simultaneous double-triggers.
- `AC-04` and `AC-07` require atomic child-to-parent wipe-and-reseed (preserving `warehouses`, owner `warehouse_memberships`, and `audit_balance_view_logs`), immediate conflict rejection of concurrent mutations/resets, and durable cooldowns safe across Vercel serverless instances.
- `spec.md` §6 requires p95 ≤ 250 ms Overview and p95 ≤ 600 ms 90-day Analytical Dashboard reads against 100 `Bin`s / 200 `SKU`s / 10,000 ledger rows on Neon Free PostgreSQL 18.
- Zero external infrastructure (`$0` ceiling — no Redis).

## Considered options

1. **Transaction-scoped PostgreSQL advisory locks + minimal additive paired migrations (`0051+`)** — Wrap `Sandbox Reset` in a single `withResultTransaction` acquiring non-blocking `pg_try_advisory_xact_lock(key)` (exclusive), while Sandbox floor mutations acquire `pg_try_advisory_xact_lock_shared(key)` (shared — concurrent floor mutations never block each other, `Custom Warehouse` is a zero-cost no-op, and any collision during Reset returns immediate `CONFLICT`; locks auto-release on commit/rollback/crash). Add paired migrations `0051+` for: partial unique index `uq_warehouses_one_sandbox_per_owner`, `warehouses.sandbox_seeded_at`, extended `auth_rate_limits.scope` CHECK values (`sandbox_reset_short`, `sandbox_reset_daily`, `analytics_manual_refresh`), and 4 composite analytics indexes (`stock_ledger_entries`, `warehouse_tasks`, `bin_freeze_holds`, `outbound_orders`). For legacy pre-Step-9 extra Sandbox members: block new invites/direct-add with no silent eviction in Settings; restrict Reset strictly to `Warehouse Owner` (preserving owner membership and `audit_balance_view_logs`, and removing non-owner memberships/invitations only if the owner explicitly triggers Reset).
2. **Persisted `warehouses.reset_in_progress_at` lease column + dedicated cooldown table** — Commit a pre-reset lease flag, run wipe/reseed, and clear the flag afterward with stale-lease expiry recovery.
3. **`SELECT ... FOR UPDATE NOWAIT` on the `warehouses` row across Reset and all Sandbox floor mutations** — Avoid advisory locks by taking a row-level `FOR UPDATE NOWAIT` lock on `warehouses`.

## Decision outcome

**Chosen:** Option 1. Transaction-scoped advisory locks (`pg_try_advisory_xact_lock` / `_shared`) guarantee immediate `CONFLICT` rejection during an active reset with zero stale-lock risk on serverless crashes, allow normal concurrent floor writes on a Sandbox without serializing them on the `warehouses` row (unlike Option 3), and reuse the existing PostgreSQL 18 `auth_rate_limits` table plus 4 targeted composite indexes at `$0` infrastructure cost.

## Consequences

**Positive**
- Zero orphaned lock state on Vercel function crash or Neon WebSocket disconnect because PostgreSQL releases `xact` advisory locks automatically on transaction end.
- Zero runtime overhead on `Custom Warehouse` mutations (shared advisory lock is skipped when `is_sandbox = false`).
- Single-Sandbox invariant is enforced structurally at the database level (`uq_warehouses_one_sandbox_per_owner`), making concurrent double-launch races safe.

**Negative**
- Requires adding a thin sandbox-reset shared-lock check in the shared warehouse write guard (or `requireWarehouseContext` mutation helper) for `is_sandbox = true` warehouses.
- Extends `migrations/` with 2–3 small additive paired migrations (`0051+`) staged in `data-model`.

**Neutral**
- Exact cooldown ceilings (`60 s / 10 per 24 h` reset and `5 s` analytics refresh) remain configurable constants locked before `sdd:api` (`spec.md` §8).

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0004-access-inventory-via-typed-facade-for-sandbox-and-analytics]]
