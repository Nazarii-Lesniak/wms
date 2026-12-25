---
id: T1
title: "Promote migration 01 (warehouses.sandbox_seeded_at + unique sandbox index) and sync Drizzle schema"
layer: "migration"
deps: []
blocks: ["T2", "T9", "T10", "T11"]
acs: ["AC-01", "AC-02", "AC-08"]
files_hint: ["docs/features/sandbox-dashboards/migrations/01_alter_warehouses_sandbox_lifecycle.up.sql", "docs/features/sandbox-dashboards/migrations/01_alter_warehouses_sandbox_lifecycle.down.sql", "src/shared/db/schema/warehouses.ts"]
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Promote migration 01 (`warehouses.sandbox_seeded_at` + unique sandbox index) and sync Drizzle schema

## Place in the sequence

- **Blocked by:** — · **Blocks:** T2 — Promote migration 02, T9 — Enforce solo-sandbox member guards and shared lock, T10 — Build sandbox infra adapters, T11 — Implement sandbox use-cases · **Wave:** 1 (foundation migration; runs in parallel with T4–T7 and T15).
- **Lane:** `layer: migration` (serialized strictly ahead of T2 and T3; `implement` promotes the staged pair into `migrations/0051_alter_warehouses_sandbox_lifecycle.{up,down}.sql`).

## Why (user story)

> **As an** Account Holder
> **I want** to launch my own personal `Sandbox Warehouse` on demand from onboarding or the warehouse switcher without consuming my Free-tier `Custom Warehouse` quota
> **So that** I can evaluate the entire warehouse workflow and dashboards within five minutes on realistic, relative-dated data that balances to zero discrepancy.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task adds the database column, CHECK constraint, and partial unique index enforcing at most one `Sandbox Warehouse` per `Account Holder` and persisting its latest seed timestamp for age-nudge evaluation.

## Inlined context

> Wrap `Sandbox Reset` in a single `withResultTransaction` acquiring non-blocking `pg_try_advisory_xact_lock(key)` (exclusive) ... Add paired migrations `0051+` for: partial unique index `uq_warehouses_one_sandbox_per_owner`, `warehouses.sandbox_seeded_at` ...
>
> — `adr/0003-use-xact-advisory-locks-and-additive-migrations-for-sandbox-reset.md §Considered options, option 1, abridged` · full text: [ADR-0003](../adr/0003-use-xact-advisory-locks-and-additive-migrations-for-sandbox-reset.md)

> Legacy pre-Step-9 sandboxes fall back to `COALESCE(sandbox_seeded_at, created_at)` for the 14-day default age-nudge check (`AC-08`).
>
> — `data-model.md §Entities, table warehouses, abridged` · full text: [data-model.md](../data-model.md)

> **Hard rule:** Paired transactional raw SQL files (`NNNN_<verb>_<entity>.up.sql` + `.down.sql`) tracked in `_schema_migrations`.
>
> — `AGENTS.md §Directory Map, migrations, verbatim`

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [ADR-0003](../adr/0003-use-xact-advisory-locks-and-additive-migrations-for-sandbox-reset.md)) and follow it. Do not guess.

## Data delta

Staged pair: `docs/features/sandbox-dashboards/migrations/01_alter_warehouses_sandbox_lifecycle.up.sql` / `.down.sql` (promoted to live `migrations/0051_alter_warehouses_sandbox_lifecycle.{up,down}.sql` during `implement`).

| Column / Constraint / Index | Type / Definition | Constraints | Change |
|---|---|---|---|
| `sandbox_seeded_at` | `TIMESTAMPTZ` | nullable | added |
| `chk_warehouses_sandbox_seeded_at` | `CHECK (is_sandbox = TRUE OR sandbox_seeded_at IS NULL)` | table check | added |
| `uq_warehouses_one_sandbox_per_owner` | `UNIQUE INDEX (owner_id) WHERE is_sandbox = TRUE` | partial unique | added |

— `data-model.md §Entities, table warehouses, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01 — happy path

> **Given** an authenticated `Account Holder` owns zero `Sandbox Warehouse` records (whether or not they already own one Free-tier `Custom Warehouse`)
> **When** the `Account Holder` chooses to launch a `Sandbox Warehouse` from onboarding or the warehouse switcher
> **Then** the system creates a solo `Sandbox Warehouse` excluded from the Free-tier `Custom Warehouse` limit, opens it on the warehouse home screen with `Warehouse Manager / Supervisor` as the initial active role and the unrestricted `Role Switcher` enabled across all 9 roles, and populates a deterministic baseline (using no external uploaded image assets so zero file-storage quota is consumed) containing roughly 35 active `Bin`s across all 5 `Zone`s (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`), roughly 24 `SKU`s spanning at least 2 `Base UoM` families (with `SKU Packaging`, `Batch` expiry dates, and 1 active `Batch Hold` on a `Storage` lot), 6 `Partner`s, roughly 15 to 20 static and dynamic `Putaway Rule`s, live documents spanning every operational stage (3 `ASN`s in `Expected`, `In Receiving`, and `Discrepancy`; 1 physical `quarantine`-status lot inside the `Quarantine` `Zone`; 4 `Outbound Order`s in `New`, highest-priority VIP `Allocated`, `Checked`, and `Packed`; 1 active `Cycle Count Campaign` with a `Blind Recount Task` holding an audit `Freeze Hold` on its `Bin`; 1 separate `Short-Pick`-frozen `Bin`—2 frozen `Bin`s in total; historical `Checker` packing discrepancy entries; completed accurate, variance, rejected-superseded, and pending-review recount/adjustment records; `opening_balance` entries distinct from write-off shrinkage, `Quarantine` `Write-off / Scrap`, and `Return to Supplier` entries; and slow-moving plus expired `good` `Storage` lots aged beyond 90 days), and roughly 180 to 250 relative-dated `Stock Ledger` entries spanning roughly 95 days so every flow and `ABC Classification` window (`7 / 30 / 90` days) and every `Dead Stock` threshold (`30 / 60 / 90` days) displays non-empty results immediately.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — domain invariant

> **Given** an `Account Holder` already owns a `Sandbox Warehouse` or double-triggers the launch action simultaneously
> **When** the launch action is processed
> **Then** the system enforces the invariant of at most one `Sandbox Warehouse` per `Account Holder`, opens the existing `Sandbox Warehouse` rather than creating a duplicate, and leaves the `Account Holder`'s Free-tier `Custom Warehouse` quota unchanged.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — happy path

> **Given** a member holds active role `Warehouse Manager / Supervisor` or `System Administrator` in a warehouse
> **When** the member opens Operational Overview
> **Then** the system shows live active task counts grouped by task type and status, `ASN` and `Outbound Order` document progress counts, stocked active `SKU` and `Bin` summary counts, frozen `Bin` count (including `Short-Pick` freeze counts and reasons), outbound shortage alerts, pending `Discrepancy Adjustment` count, a `Sandbox Warehouse` age notice once the most recent seed exceeds the fixed system age threshold (default 14 days, showing the `Sandbox Reset` shortcut strictly to the `Warehouse Owner` while viewing as `Warehouse Manager / Supervisor` or `System Administrator`—never cluttering floor or `Inventory Auditor` views), and quick actions strictly limited to commands the active role is permitted to run (so `System Administrator` does not see supervisor-only approval, freeze, or campaign launch actions, and `Warehouse Manager / Supervisor` does not see admin-only staff or settings actions).
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Copy staged `docs/features/sandbox-dashboards/migrations/01_alter_warehouses_sandbox_lifecycle.{up,down}.sql` to live `migrations/0051_alter_warehouses_sandbox_lifecycle.{up,down}.sql` (verify highest existing number is `0050`).
- [ ] Mirror `sandboxSeededAt`, `chk_warehouses_sandbox_seeded_at`, and `uq_warehouses_one_sandbox_per_owner` in `src/shared/db/schema/warehouses.ts`.
- [ ] Run migration up → down → up against PostgreSQL 18 (`postgres:18-alpine`) and verify `INSERT` of a second `is_sandbox = TRUE` row for the same `owner_id` fails with unique violation `23505`.

## Edge cases

| Case | Behaviour |
|---|---|
| `Custom Warehouse` receives non-null `sandbox_seeded_at` | Rejected by `chk_warehouses_sandbox_seeded_at` (`23514`). |
| Pre-Step-9 `Sandbox Warehouse` exists with `sandbox_seeded_at IS NULL` | Allowed by constraint; age check falls back to `COALESCE(sandbox_seeded_at, created_at)`. |
| Duplicate `is_sandbox = TRUE` insert for same `owner_id` | Rejected by `uq_warehouses_one_sandbox_per_owner` (`23505`). |

## Definition of Done

- [ ] Staged migration `01` promoted to `migrations/0051_alter_warehouses_sandbox_lifecycle.{up,down}.sql` and applies/reverts cleanly (`up -> down -> up`).
- [ ] `src/shared/db/schema/warehouses.ts` matches SQL column, CHECK, and partial unique index names verbatim.
- [ ] Constraint check test covers `23505` (duplicate sandbox) and `23514` (`Custom Warehouse` with `sandbox_seeded_at`).
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
