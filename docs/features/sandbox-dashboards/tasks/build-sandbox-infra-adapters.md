---
id: T10
title: "Build sandbox wipe orchestrator, advisory-lock, and auth_rate_limits cooldown adapters"
layer: "infra"
deps: ["T1", "T2", "T7"]
blocks: ["T11"]
acs: ["AC-02", "AC-03", "AC-04", "AC-07"]
files_hint: ["src/modules/sandbox/infrastructure"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T10 — Build `sandbox` wipe orchestrator, advisory-lock, and `auth_rate_limits` cooldown adapters

## Place in the sequence

- **Blocked by:** T1 — Promote migration 01, T2 — Promote migration 02, T7 — Add inventory sandbox facade · **Blocks:** T11 — Implement sandbox use-cases · **Wave:** 3 (runs once migrations `0051`–`0052` and `inventory` sandbox facade exist).
- **Lane:** Own lane (`src/modules/sandbox/infrastructure`).

## Why (user story)

> **As a** Warehouse Owner
> **I want** to trigger a 1-click `Sandbox Reset` with a simple confirmation (without typing the warehouse name, while warning if active floor work or cart stock exists), keep my `Sandbox Warehouse` strictly solo (no additional members or `Pending Invitations`), and still be able to delete it permanently through `Danger Zone` if desired
> **So that** I can repeat the demonstration cleanly from a valid workspace address without risking data loss on any `Custom Warehouse` or interrupting another person's shift.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task implements the PostgreSQL infrastructure adapters for child-to-parent operational wiping (preserving warehouse identity, owner membership, and `audit_balance_view_logs`), baseline seeding across domain tables, `auth_rate_limits` commit-only cooldown tracking, and preflight active-work inspection.

## Inlined context

> Wipe operational rows child-to-parent (preserve warehouse, owner, balance-view logs). ... Update `sandbox_seeded_at`, record cooldown event, commit tx.
>
> — `sad.md §6, Critical flow 1, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Record `sandbox_reset_short` (`1/60s`) and `sandbox_reset_daily` (`10/24h`) strictly on reset commit; initial creation, failed lock/cooldown, and `Danger Zone` deletion never write to those scopes. Access inventory tables strictly via `@/modules/inventory` facade (`ADR-0004`). Preserve `audit_balance_view_logs` across `Sandbox Reset` (`AC-04`).
>
> — `data-model.md §Entities, auth_rate_limits & audit_balance_view_logs, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [ADR-0003](../adr/0003-use-xact-advisory-locks-and-additive-migrations-for-sandbox-reset.md) · [ADR-0004](../adr/0004-access-inventory-via-typed-facade-for-sandbox-and-analytics.md)) and follow it. Do not guess.

## Data delta

Touches `warehouses.sandbox_seeded_at` (`T1`), `auth_rate_limits` scopes `'sandbox_reset_short'` & `'sandbox_reset_daily'` (`T2`), and wipes/seeds child-to-parent across operational tables (`audit`, `outbound`, `tasks`, `inbound`, `inventory` via facade, `catalog`, `topology`, non-owner `warehouse_memberships`, `warehouse_invitations`). Preserves `warehouses` row, owner `warehouse_memberships`, and `audit_balance_view_logs`.

— `data-model.md §Entities, warehouses & auth_rate_limits, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-02 — domain invariant

> **Given** an `Account Holder` already owns a `Sandbox Warehouse` or double-triggers the launch action simultaneously
> **When** the launch action is processed
> **Then** the system enforces the invariant of at most one `Sandbox Warehouse` per `Account Holder`, opens the existing `Sandbox Warehouse` rather than creating a duplicate, and leaves the `Account Holder`'s Free-tier `Custom Warehouse` quota unchanged.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-03 — cross-context

> **Given** a `Sandbox Warehouse` has just been created or reset
> **When** inventory reconciliation, task queues, `Freeze Hold` status, and `Putaway Task` commitments are inspected across modules
> **Then** every `Stock Quant` balance matches posted `Stock Ledger` history with zero discrepancy across physical `Bin`s and `Virtual Location`s, at most one in-progress task is assigned to the `Warehouse Owner`, every frozen `Bin` carries a matching active `Freeze Hold`, and every open `Putaway Task` carries its corresponding expected-stock commitment.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — happy path

> **Given** a `Warehouse Owner` is inside their `Sandbox Warehouse` after modifying stock, documents, or floor tasks
> **When** the `Warehouse Owner` confirms `Sandbox Reset` through the simple confirmation dialog (which warns only when the `Warehouse Owner` holds an active in-progress task or non-empty virtual cart and does not require typing the warehouse name)
> **Then** the system atomically wipes all operational records belonging exclusively to that `Sandbox Warehouse` while preserving the warehouse identity, name, configured time zone, owner membership, and prior non-redacted balance-view logs (so blind-count prior-view safeguards remain intact), re-seeds the fresh relative-dated ~95-day baseline (consuming zero external image-storage quota), redirects to the warehouse home screen under the `Warehouse Manager / Supervisor` active role, clears any stale active work banner, and confirms that the reset succeeded.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — error

> **Given** a `Sandbox Reset` is already in progress for that `Sandbox Warehouse` or the owner triggered a reset within the cooldown window (initial `Sandbox Warehouse` creation and `Danger Zone` deletion do not consume the reset cooldown budget)
> **When** the `Warehouse Owner` triggers `Sandbox Reset` again (or another tab submits a concurrent mutation during an active reset)
> **Then** the system immediately rejects the duplicate reset with a wait message until the active reset or cooldown finishes, and immediately rejects any concurrent floor mutation on the resetting warehouse with a conflict notice rather than queuing it onto newly re-seeded records, leaving zero partial or inconsistent data.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Create `src/modules/sandbox/infrastructure/cooldown-repository.ts` reading/recording `sandbox_reset_short` (60 s) and `sandbox_reset_daily` (10 / 24 h) in `auth_rate_limits` with SHA-256 `owner_id` key hashing (read-only check separate from commit-only record).
- [ ] Create `src/modules/sandbox/infrastructure/sandbox-wipe-and-seed-repository.ts` deleting child-to-parent in FK-safe order (`ON DELETE RESTRICT` safe), calling `wipeWarehouseInventoryInTx` / `seedSandboxInventoryInTx` / `reconcileSandboxInventoryInTx` from `@/modules/inventory`, updating `warehouses.sandbox_seeded_at`, and resetting owner `active_role` to `'warehouse_manager'`.
- [ ] Create `src/modules/sandbox/infrastructure/sandbox-preflight-repository.ts` inspecting owner active `in_progress` task, owner cart count (via `@/modules/inventory`), and non-blocking advisory lock probe.
- [ ] Create `src/modules/sandbox/infrastructure/index.ts` and `sandbox-infra.test.ts` (including non-PII factory `createTestSandboxUser`).

## Edge cases

| Case | Behaviour |
|---|---|
| `sandbox` DB holds `ON DELETE RESTRICT` rows across audit/outbound/inbound/tasks | Child-to-parent wipe removes leaf records first so zero FK violations fire. |
| `audit_balance_view_logs` row exists before Reset | Row and exact `last_viewed_at` timestamp remain intact after Reset. |
| Pre-Step-9 legacy non-owner member exists on Reset | Removed during explicit owner `Sandbox Reset` (owner membership preserved). |
| `uq_warehouses_one_sandbox_per_owner` triggers `23505` on double-launch | Adapter catches `23505` and fetches existing Sandbox Warehouse cleanly. |

## Definition of Done

- [ ] Wipe-and-seed adapter preserves `warehouses.{id,name,timezone,owner_id}`, owner membership, and `audit_balance_view_logs`.
- [ ] Cooldown adapter separates preflight/check from commit-only write (`sandbox_reset_short` 60 s, `sandbox_reset_daily` 10 / 24 h).
- [ ] Zero imports from `@/shared/db/schema/inventory` (`pnpm lint` clean).
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
