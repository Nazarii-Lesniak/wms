---
id: T7
title: "Add warehouses SoD counter, auditor revoke guard, and nav access"
layer: "app"
deps: ["T3"]
blocks: ["T9", "T10"]
acs: ["AC-06", "AC-08", "AC-11", "AC-12", "AC-13"]
files_hint:
  - "src/modules/warehouses/infrastructure/membership-repository.ts"
  - "src/modules/warehouses/application/staff-management.ts"
  - "src/modules/warehouses/application/warehouse-lifecycle.ts"
  - "src/modules/warehouses/domain/roles.ts"
  - "src/modules/warehouses/presentation/module-access.ts"
  - "src/modules/warehouses/service.ts"
  - "src/modules/warehouses/application/staff-and-invitations.test.ts"
  - "src/modules/warehouses/domain/warehouses-domain.test.ts"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Add warehouses SoD counter, auditor revoke guard, and nav access

## Place in the sequence

- **Blocked by:** T3 — Implement audit domain rules, reason codes, and Zod schemas · **Blocks:** T9 — Implement campaign launch/cancel and blind recount use cases, T10 — Implement adjustment settlement, freeze-hold facades, and audit service · **Wave:** 2 (parallel with T2, T4, T5, T6).
- **Lane:** own lane (`src/modules/warehouses/`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, search, and filter tenant-scoped `Cycle Count Campaign`, `Blind Recount Task`, and `Discrepancy Adjustment` records in `uk` (default) or `en` across mobile and desktop with idle/visibility-gated auto-refresh (redacting campaign target-`SKU` filters/labels, expected quantities, and all variance numbers whenever the active role is `Inventory Auditor`)
> **So that** every operational role has accurate audit visibility without exposing blind-count answers or exhausting free-tier compute limits.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

Adds `countOtherActiveRoleHoldersInTx` for dynamic `Account Holder`-level SoD and `attempt + 1` exclusion, extends the active-work revocation guard to `inventory_auditor`, and unlocks the `audit` navigation destination for all 9 operational roles.

## Inlined context

> `warehouses` exposes a narrow transactional helper (`countOtherActiveRoleHoldersInTx`) consumed by `audit`. Always reflects current active memberships (never stale after staff removal or invitation acceptance).
>
> — `adr/0006-account-holder-sod-and-dynamic-claim-time-recount-exclusion.md §Decision outcome & §Neutral, abridged` · full text: [adr/0006](../adr/0006-account-holder-sod-and-dynamic-claim-time-recount-exclusion.md)

> Extending `warehouses` active-work revocation guard to `inventory_auditor` touches shared staff-management code — Reuse existing `ActiveWorkProviderPort` (`src/instrumentation.ts`) and add targeted integration tests for both `picker` and `inventory_auditor` revocation.
>
> — `sad.md §11, row 3, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [adr/0006](../adr/0006-account-holder-sod-and-dynamic-claim-time-recount-exclusion.md)) and follow it. Do not guess.

## Data delta

No DB changes (reads existing `warehouse_memberships` and `warehouses.is_sandbox` / workspace kind).

## API contract

Internal module facades exported on `@/modules/warehouses` (`service.ts`): `countOtherActiveRoleHoldersInTx(transaction, warehouseId, excludedUserId, targetRole)` counting active accepted memberships where `user_id <> excludedUserId AND (is_owner = TRUE OR targetRole = ANY(granted_roles))` (excluding `Pending Invitation` & deactivated seats). Updates `WORKSPACE_NAVIGATION_GROUPS` (`audit`: `availableInStep2: true`, `allowedRoles: ALL_ROLES`).

— `adr/0006 & spec.md §5 AC-06/AC-08/AC-11, abridged` · full text: [adr/0006](../adr/0006-account-holder-sod-and-dynamic-claim-time-recount-exclusion.md)

## Acceptance criteria

### AC-06 — happy

> **Given** an authorized Warehouse Manager / Supervisor opens a whole-`Bin` `Discrepancy Adjustment` in `Pending Review` (displaying matched, shorted, omitted-as-`0`, surplus, swapped-`Batch` pairs, `Batch Hold` and warehouse-local expiry badges, `Unmatched Finding` items, `static`-bin and weight-limit advisory warnings, and any *"expected stock may have been viewed"* audit badge)
> **When** the Warehouse Manager / Supervisor either chooses **Approve** (automatically stamping the `cycle_count_variance` `Reason Code`, using one auto-preselected default active unfrozen `Quarantine` Zone `Bin` at the adjustment level with optional per-row override when multiple exist for any `defect` or `quarantine` `Unmatched Finding` or surplus expired / `Batch Hold` lot, and re-linking any `SKU` / `Batch` newly registered or activated by a `WMS Operator / Dispatcher` onto its `Unmatched Finding` row before settling — whereas typoed or false findings with no real catalog item must be handled via **Reject** for a clean recount, never silently deleted) or chooses **Reject** with a mandatory `Reason Code` (plus free-text explanation when `other`)
> **Then** on **Approve**, the system re-verifies the live `Stock Quant` `on_hand` balance per `(SKU, Batch, Quality Status)` tuple against the count submission baseline (ignoring unrelated `allocated` or `expected` counter changes while still enforcing live `on_hand >= allocated`), evaluates `Batch` expiry for surplus routing against the warehouse-local calendar date **at Approval time**, atomically posts balanced zero-sum compensating `Bin <-> lost_and_found` `Stock Ledger` entries referencing the `Discrepancy Adjustment` and `cycle_count_variance` `Reason Code` (assigning `quarantine` `Quality Status` to surplus expired / `Batch Hold` lots, `defect` to physically damaged findings, and `quarantine` to suspect findings; when expected `good` units are physically found as `defect` / `quarantine`, reclassifying up to the minimum of expected `good` and found units directly via `Storage -> Quarantine Zone Bin` and posting any excess via `lost_and_found -> Quarantine Zone Bin`; and routing newly discovered `defect` / `quarantine` or surplus expired / `Batch Hold` units via `lost_and_found -> Quarantine Zone Bin`), advances and closes linked `Cycle Count Campaign` records when all their `Bin` counts settle, and releases only `cycle_count` and `short_pick` `Freeze Hold` records (leaving any manual supervisor `Freeze Hold` active); on **Reject**, the system closes `attempt N` as rejected, keeps the `Bin` frozen, and spawns a fresh `open` `Blind Recount Task` (`attempt + 1`) that in a `Custom Warehouse` blocks the prior `Account Holder` from claiming it—evaluated dynamically **at Claim time**—whenever at least one other active accepted member (excluding `Pending Invitation` seats and deactivated memberships) holds `Inventory Auditor` or `Warehouse Owner` authority (otherwise allowing same-auditor recount with an audit badge; in a `Sandbox Warehouse`, allowing same-auditor claim with a warning badge).
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — authorization

> **Given** a `Discrepancy Adjustment` in `Pending Review` was submitted by a specific `Account Holder`
> **When** the same `Account Holder` switches active role to `Warehouse Manager / Supervisor` via `Role Switcher` and attempts to approve their own count
> **Then** in a `Custom Warehouse`, the system denies self-approval based on `Account Holder` identity whenever at least one other active accepted member (excluding `Pending Invitation` seats and deactivated memberships) holds `Warehouse Manager / Supervisor` or `Warehouse Owner` authority, and permits self-approval for a sole active supervisor only with a mandatory `Reason Code`, non-empty explanation, and a permanent `sole-supervisor self-approved` audit badge; in a `Sandbox Warehouse`, the system permits self-approval with a visible `sandbox self-approved` audit badge.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — happy

> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses `Cycle Count Campaign`, `Blind Recount Task`, `Discrepancy Adjustment`, or inventory stock and ledger screens on mobile or desktop
> **When** the member browses, searches, or filters records by status, `Zone`, `Bin`, `SKU`, or assignee
> **Then** the system shows only active-warehouse records in `uk` (default) or `en` with full desktop and mobile parity, pauses periodic queue refresh when the browser tab is hidden or the user is idle for more than 90 seconds, and whenever the active role is `Inventory Auditor`, hides and redacts campaign titles/labels when `SKU`-scoped, campaign target-`SKU` filters/criteria, expected `SKU` lists, `Stock Quant` balances, `Stock Ledger` quantities, `Discrepancy Adjustment` detail rows and outcome tags (`matched`, `shorted`, `missing-in-full`, `surplus`), and all variance amounts (both pending and settled)—showing only campaign status/progress counts, `Bin` addresses, adjustment status (`Pending Review` / `Approved` / `Rejected`), timestamps, and the auditor's own submitted raw count lines, while ensuring search and filter queries never match redacted fields.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — authorization

> **Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via `Role Switcher` to an operational role without mutation authority for the requested audit action
> **When** the caller reads campaigns, recounts, or adjustments for a non-member warehouse, attempts to launch or cancel a `Cycle Count Campaign` as a role other than `Warehouse Manager / Supervisor` or `WMS Operator / Dispatcher`, attempts to claim or submit a `Blind Recount Task` as a role other than `Inventory Auditor`, or attempts to re-link an `Unmatched Finding` row, approve or reject a `Discrepancy Adjustment`, reclaim a stalled `Blind Recount Task`, or manage manual `Freeze Hold` records as a role other than `Warehouse Manager / Supervisor`
> **Then** the system hides non-member warehouse existence completely and denies unauthorized or stale-tab role mutations with a clear authorization explanation without altering any campaign, task, `Freeze Hold`, or stock balance.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — cross-context

> **Given** `cycle-counts-audit` operates alongside `outbound`, `inventory`, `topology`, `warehouses`, and `tasks` in the same warehouse
> **When** (a) outbound `Short-Pick` places a `short_pick` `Freeze Hold` and queues a deduplicated `Blind Recount Task` on a `Bin` later targeted by a `Cycle Count Campaign`; (b) a `Warehouse Manager / Supervisor` submits a manual `lost_and_found` adjustment against a `Soft Freeze` `Bin` versus approving a `Discrepancy Adjustment` against an audit-frozen `Bin`; (c) a `cycle_count` `Freeze Hold` is placed on a `Storage` `Bin` holding `expected` `Putaway Task` or `Putback Task` commitments, or an actor attempts to edit, deactivate, or remove a `Bin` with any active `Freeze Hold`, active `Blind Recount Task`, or pending `Discrepancy Adjustment`; (d) a `System Administrator` attempts to revoke a member's `Inventory Auditor` role or remove the member, or an invited `Account Holder` attempts voluntary warehouse departure, while holding an `in_progress` `Blind Recount Task`; (e) an `Account Holder` holding an `in_progress` `Blind Recount Task` switches active role via `Role Switcher`, or accesses any **non-redacted** balance-bearing view (`inventory` stock/ledger, `inbound` `ASN`/`Putaway Task`, `outbound` `Outbound Order` and picking queues, `Cycle Count Campaign` target-`SKU` details, or `Discrepancy Adjustment` reviews/history — never redacted `Inventory Auditor` routes) before submitting a blind count; or (f) a dual-role worker holding an active `Putaway Task`, picking task, or `Putback Task` attempts to claim a `Blind Recount Task`
> **Then** (a) the `Cycle Count Campaign` links to the single existing `Blind Recount Task` without creating duplicate active tasks on that `Bin`; (b) manual `lost_and_found` adjustments stay blocked on `Soft Freeze` `Bin` locations while approved `Discrepancy Adjustment` settlements post atomically through the extended single-owner `inventory` boundary against the count's active audit `Freeze Hold`; (c) `topology` triggers `inventory` `expected`-commitment redirection on `cycle_count` freeze, and `Bin` edit, deactivation, or removal stays blocked until every hold, count, and pending adjustment clears; (d) role revocation, member removal, and voluntary departure are blocked until the `in_progress` `Blind Recount Task` is submitted or supervisor-reclaimed; (e) the shell displays the persistent `Active Task/Cart Banner` until cleared, and non-redacted prior access tracked at `(Account Holder, warehouse)` granularity stamps a visible *"expected stock may have been viewed"* audit notice on the submitted count; and (f) the single-active-task-per-worker rule applies uniformly across `Putaway Task`, picking, `Putback Task`, and `Blind Recount Task`.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add `countOtherActiveRoleHoldersInTx` to `src/modules/warehouses/infrastructure/membership-repository.ts` (counts `isOwner` + `grantedRoles` matching `warehouse_manager` or `inventory_auditor`, excludes `excludedUserId`, ignores `warehouse_invitations` and inactive/deactivated rows).
- [ ] Export `countOtherActiveRoleHoldersInTx` from `src/modules/warehouses/service.ts`.
- [ ] Update `src/modules/warehouses/application/staff-management.ts` lines 289–305 so revoking `picker` **or** `inventory_auditor` checks `hasActiveWorkInTx`, and update conflict messages in `staff-management.ts` and `warehouse-lifecycle.ts` to reference active tasks, recounts, or non-empty carts.
- [ ] Update `src/modules/warehouses/domain/roles.ts` (`audit` item: `availableInStep2: true`, `allowedRoles: ALL_ROLES`) and align `src/modules/warehouses/presentation/module-access.ts` if needed.
- [ ] Update `src/modules/warehouses/application/staff-and-invitations.test.ts` and `src/modules/warehouses/domain/warehouses-domain.test.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| `Pending Invitation` holds `warehouse_manager` or `inventory_auditor` | Excluded from `countOtherActiveRoleHoldersInTx` |
| `Warehouse Owner` has not explicitly toggled `inventory_auditor` in `grantedRoles` | Still counted via `isOwner = TRUE` (unrestricted `Role Switcher`) |
| Dual-role member holds `in_progress` `Blind Recount Task`, admin revokes `inventory_auditor` | Blocked with `CONFLICT` until submitted or supervisor-reclaimed |

## Definition of Done

- [ ] `staff-and-invitations.test.ts` and `warehouses-domain.test.ts` pass under `pnpm test:unit` (including `inventory_auditor` revocation block & 9-role `audit` nav).
- [ ] `pnpm typecheck` and `pnpm lint` clean.
