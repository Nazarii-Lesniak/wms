---
id: T2
title: "Promote migration 02 (auth_rate_limits scopes) and sync Drizzle schema"
layer: "migration"
deps: ["T1"]
blocks: ["T3", "T10", "T12"]
acs: ["AC-07", "AC-18"]
files_hint: ["docs/features/sandbox-dashboards/migrations/02_alter_auth_rate_limits_add_sandbox_analytics_scopes.up.sql", "docs/features/sandbox-dashboards/migrations/02_alter_auth_rate_limits_add_sandbox_analytics_scopes.down.sql", "src/shared/db/schema/auth.ts"]
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "S"
status: "done"
step: "COMMIT"
---

# T2 — Promote migration 02 (`auth_rate_limits` scopes) and sync Drizzle schema

## Place in the sequence

- **Blocked by:** T1 — Promote migration 01 · **Blocks:** T3 — Promote migration 03, T10 — Build sandbox infra adapters, T12 — Implement analytics use-cases · **Wave:** 2 (sequential migration chain `T1 → T2 → T3`).
- **Lane:** `layer: migration` (serialized between T1 and T3; promotes staged pair into `migrations/0052_alter_auth_rate_limits_add_sandbox_analytics_scopes.{up,down}.sql`).

## Why (user story)

> **As a** Warehouse Owner
> **I want** to trigger a 1-click `Sandbox Reset` with a simple confirmation (without typing the warehouse name, while warning if active floor work or cart stock exists), keep my `Sandbox Warehouse` strictly solo (no additional members or `Pending Invitations`), and still be able to delete it permanently through `Danger Zone` if desired
> **So that** I can repeat the demonstration cleanly from a valid workspace address without risking data loss on any `Custom Warehouse` or interrupting another person's shift.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task extends the durable PostgreSQL `auth_rate_limits` scope CHECK constraint so serverless-safe cooldown buckets for `Sandbox Reset` and Analytical Dashboard manual refresh persist across instances.

## Inlined context

> Cooldown ceilings locked from `spec.md` §8 #2: Sandbox Reset = 1 per 60s (`sandbox_reset_short`) and 10 per 24h (`sandbox_reset_daily`) per Account Holder (recorded strictly on commit; initial creation and Danger Zone deletion are exempt); Analytical Dashboard manual refresh = 1 per 5s (`analytics_manual_refresh`) per `(warehouse, user)` (checked and recorded strictly when `refresh=true`).
>
> — `contracts/openapi.yaml, info.description, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

> Zero external infrastructure (`$0` ceiling — no Redis). ... reuse the existing PostgreSQL 18 `auth_rate_limits` table.
>
> — `adr/0003-use-xact-advisory-locks-and-additive-migrations-for-sandbox-reset.md §Decision drivers / Decision outcome, abridged` · full text: [ADR-0003](../adr/0003-use-xact-advisory-locks-and-additive-migrations-for-sandbox-reset.md)

> **Hard rule:** Paired transactional raw SQL files (`NNNN_<verb>_<entity>.up.sql` + `.down.sql`) tracked in `_schema_migrations`.
>
> — `AGENTS.md §Directory Map, migrations, verbatim`

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [ADR-0003](../adr/0003-use-xact-advisory-locks-and-additive-migrations-for-sandbox-reset.md)) and follow it. Do not guess.

## Data delta

Staged pair: `docs/features/sandbox-dashboards/migrations/02_alter_auth_rate_limits_add_sandbox_analytics_scopes.up.sql` / `.down.sql` (promoted to live `migrations/0052_alter_auth_rate_limits_add_sandbox_analytics_scopes.{up,down}.sql`).

| Column / Constraint | Type / Definition | Constraints | Change |
|---|---|---|---|
| `chk_auth_rate_limits_scope` | `scope IN ('sign_in_pair', 'sign_in_ip', 'sign_up_ip', 'direct_add_user', 'inbound_tasks_write', 'outbound_write', 'sandbox_reset_short', 'sandbox_reset_daily', 'analytics_manual_refresh')` | CHECK on `auth_rate_limits.scope` (`VARCHAR(32)`) | altered |

— `data-model.md §Entities, table auth_rate_limits, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-07 — error

> **Given** a `Sandbox Reset` is already in progress for that `Sandbox Warehouse` or the owner triggered a reset within the cooldown window (initial `Sandbox Warehouse` creation and `Danger Zone` deletion do not consume the reset cooldown budget)
> **When** the `Warehouse Owner` triggers `Sandbox Reset` again (or another tab submits a concurrent mutation during an active reset)
> **Then** the system immediately rejects the duplicate reset with a wait message until the active reset or cooldown finishes, and immediately rejects any concurrent floor mutation on the resetting warehouse with a conflict notice rather than queuing it onto newly re-seeded records, leaving zero partial or inconsistent data.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-18 — error

> **Given** an actor supplies an unsupported period value or `Dead Stock` threshold, or presses manual refresh again before the short refresh cooldown ends
> **When** the Analytical Dashboard processes the request
> **Then** the system rejects the invalid filter explicitly (never silently substituting a default value) with a clear message stating that period and `Dead Stock` threshold must be `7 / 30 / 90` days and `30 / 60 / 90` days respectively, and enforces the manual-refresh cooldown on the server using durable shared state (alongside temporarily disabling the refresh button in the interface) so repeated refreshes across tabs or serverless instances wait briefly before running again.
>
> — `spec.md §5, AC-18, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Copy staged `02_alter_auth_rate_limits_add_sandbox_analytics_scopes.{up,down}.sql` to live `migrations/0052_alter_auth_rate_limits_add_sandbox_analytics_scopes.{up,down}.sql`.
- [ ] Update `chk_auth_rate_limits_scope` in `src/shared/db/schema/auth.ts` to match all 9 scope literals verbatim.
- [ ] Run migration up → down → up against PostgreSQL 18 (verify `.down.sql` deletes new scope rows before restoring the 6-value CHECK).

## Edge cases

| Case | Behaviour |
|---|---|
| Rollback runs while `analytics_manual_refresh` rows exist | `.down.sql` deletes rows for the 3 new scopes before re-adding the 6-scope CHECK, so rollback succeeds cleanly. |
| Unknown scope value inserted | Rejected by `chk_auth_rate_limits_scope` (`23514`). |

## Definition of Done

- [ ] Staged migration `02` promoted to `migrations/0052_alter_auth_rate_limits_add_sandbox_analytics_scopes.{up,down}.sql` and applies/reverts cleanly.
- [ ] `src/shared/db/schema/auth.ts` CHECK matches SQL verbatim (all 9 scopes, max length 24 <= `VARCHAR(32)`).
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
