---
id: T11
title: "Implement sandbox status, provision, preflight, and reset use-cases and facade"
layer: "app"
deps: ["T1", "T4", "T7", "T9", "T10"]
blocks: ["T13", "T16"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-07"]
files_hint: ["src/modules/sandbox/application", "src/modules/sandbox/service.ts", "src/modules/sandbox/index.ts"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T11 — Implement `sandbox` status, provision, preflight, and reset use-cases and facade

## Place in the sequence

- **Blocked by:** T1 — Promote migration 01, T4 — Build sandbox baseline domain, T7 — Add inventory sandbox facade, T9 — Enforce solo-sandbox member guards and shared lock, T10 — Build sandbox infra adapters · **Blocks:** T13 — Add Route Handlers, T16 — Build `SCR-01`/`SCR-02`/`SCR-03` UI · **Wave:** 4.
- **Lane:** Shares `src/modules/sandbox/index.ts` with T16 (serialized — T16 waits on T11).

## Why (user story)

> **As a** Warehouse Owner
> **I want** to trigger a 1-click `Sandbox Reset` with a simple confirmation (without typing the warehouse name, while warning if active floor work or cart stock exists), keep my `Sandbox Warehouse` strictly solo (no additional members or `Pending Invitations`), and still be able to delete it permanently through `Danger Zone` if desired
> **So that** I can repeat the demonstration cleanly from a valid workspace address without risking data loss on any `Custom Warehouse` or interrupting another person's shift.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task wires the 4 `sandbox` application use-cases (`getCurrentSandboxStatus`, `provisionSandboxWarehouse`, `getSandboxResetPreflight`, `resetSandboxWarehouse`) with structured duration logging (`module: "sandbox"`), atomic `withResultTransaction`, exclusive advisory locking, commit-only cooldowns, and cross-context reconciliation.

## Inlined context

> Begin tx and try `pg_try_advisory_xact_lock` (exclusive) → Wipe operational rows child-to-parent (preserve warehouse, owner, balance-view logs) → Wipe and re-seed Inventory via single-owner facade → verify zero ledger drift → Update `sandbox_seeded_at`, record cooldown event, commit tx.
>
> — `sad.md §6, Critical flow 1, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Hide existence (`404`) from non-members; deny non-owners (including non-owner `system_administrator`) with `sandbox.owner_required` and `Custom Warehouse` targets with `sandbox.not_sandbox_warehouse`; emit structured JSON duration logs (`module: "sandbox"`). Initial creation and failed lock/cooldown/rollback never consume cooldown budget.
>
> — `sad.md §8 & contracts/openapi.yaml, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Uses `warehouses`, `warehouse_memberships`, `auth_rate_limits`, and operational tables via `T10` adapters and `@/modules/inventory` (`T7`). No new schema changes.

## API contract

Implements service backing for:
- `getCurrentSandboxStatus` → `{ exists, warehouse }`.
- `provisionSandboxWarehouse` → `{ created, warehouse, initialActiveRole: "warehouse_manager", unrestrictedRoleSwitcher: true, redirectPath, baselineSummary, reconciliation }` · errors: `500 sandbox.provision_failed`.
- `getSandboxResetPreflight` → `{ warehouseId, warehouseName, sandboxSeededAt, ageDays, ageNudgeThresholdDays: 14, requiresVerbatimName: false, activeWorkWarning, isResetInProgress, cooldown }` · errors: `403 sandbox.owner_required`, `403 sandbox.not_sandbox_warehouse`, `404`.
- `resetSandboxWarehouse` → `{ warehouse, activeRole: "warehouse_manager", clearActiveWorkBanner: true, clearClientCache: true, redirectPath, baselineSummary, reconciliation, cooldown }` · errors: `403`, `404`, `409 sandbox.reset_in_progress`, `429 sandbox.reset_cooldown_active`, `500 sandbox.reset_failed`.

— `contracts/openapi.yaml, paths /api/sandbox & /api/w/{warehouseId}/sandbox/*, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

### AC-05 — authorization

> **Given** an actor is either not the `Warehouse Owner` of the target `Sandbox Warehouse` (including another `Account Holder` or a non-owner `System Administrator`) or targets any `Custom Warehouse`
> **When** the actor attempts to trigger `Sandbox Reset`
> **Then** the system blocks the action (hiding existence from non-members and denying non-owners) and explains that `Sandbox Reset` is strictly restricted to the `Warehouse Owner` of a `Sandbox Warehouse` and can never run on a `Custom Warehouse`.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — error

> **Given** a `Sandbox Reset` is already in progress for that `Sandbox Warehouse` or the owner triggered a reset within the cooldown window (initial `Sandbox Warehouse` creation and `Danger Zone` deletion do not consume the reset cooldown budget)
> **When** the `Warehouse Owner` triggers `Sandbox Reset` again (or another tab submits a concurrent mutation during an active reset)
> **Then** the system immediately rejects the duplicate reset with a wait message until the active reset or cooldown finishes, and immediately rejects any concurrent floor mutation on the resetting warehouse with a conflict notice rather than queuing it onto newly re-seeded records, leaving zero partial or inconsistent data.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Create `src/modules/sandbox/application/ports.ts`, `sandbox-use-cases.ts`, and `sandbox-use-cases.test.ts` (mocked ports testing every branch & error code).
- [ ] Create `src/modules/sandbox/service.ts` wrapping calls with `withResultTransaction`, `tryAcquireSandboxResetExclusiveLockInTx` (from `@/modules/warehouses`), and structured JSON duration logging (`module: "sandbox"`).
- [ ] Export public service API and DTO types from `src/modules/sandbox/index.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| Simultaneous double-launch of `provisionSandboxWarehouse` | Second call catches `23505` / finds existing row and returns `{ created: false, warehouse, baselineSummary: null, reconciliation: null }`. |
| Non-owner `system_administrator` calls `resetSandboxWarehouse` | Returns `FORBIDDEN` with `reason: "sandbox.owner_required"`. |
| Seed/reconciliation throws mid-transaction | `withResultTransaction` rolls back 100%, returns `INTERNAL_ERROR` (`sandbox.reset_failed` / `sandbox.provision_failed`), cooldown unconsumed. |
| Active lock held during Reset | Returns `CONFLICT` (`sandbox.reset_in_progress`), cooldown unconsumed. |

## Definition of Done

- [ ] Unit tests cover `AC-01`–`AC-05` and `AC-07` including rollback, non-member `404`, non-owner `403`, `Custom Warehouse` `403`, cooldown `429` with `retryAfterSeconds`, and lock `409`.
- [ ] Initial provisioning returns `created: true` once and `created: false` thereafter without consuming reset cooldown.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
