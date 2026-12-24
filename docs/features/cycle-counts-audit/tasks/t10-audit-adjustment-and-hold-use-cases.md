---
id: T10
title: "Implement adjustment settlement, freeze-hold facades, and audit service"
layer: "app"
deps: ["T6", "T7", "T8", "T9"]
blocks: ["T11", "T12", "T13", "T14"]
acs: ["AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13"]
files_hint:
  - "src/modules/audit/application/adjustment-use-cases.ts"
  - "src/modules/audit/service.ts"
  - "src/modules/audit/index.ts"
  - "src/modules/audit/application/adjustment-use-cases.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T10 — Implement adjustment settlement, freeze-hold facades, and audit service

## Place in the sequence

- **Blocked by:** T6 — inventory settle + redact, T7 — warehouses SoD + nav, T8 — audit repos, T9 — campaign + recount use cases · **Blocks:** T11 — IoC + prior-view wiring, T12 — campaign + recount ports, T13 — adjustment + hold ports, T14 — copy + polling + drafts · **Wave:** 5.
- **Lane:** own lane (`src/modules/audit/application/adjustment-use-cases.ts`, `service.ts`, `index.ts`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to review each whole-`Bin` `Discrepancy Adjustment` (showing matched, shorted, omitted expected tuples counted as `0`, surplus, swapped-`Batch` pairs, `Batch Hold` / expiry badges, `Unmatched Finding` items, and any *"expected stock may have been viewed"* audit notice), re-link newly registered or activated catalog `SKU` / `Batch` items onto `Unmatched Finding` rows before approval, enforce `Account Holder`-level segregation of duties (with a visible badge in `Sandbox Warehouse` and a mandatory `Reason Code` exception for a sole active supervisor in `Custom Warehouse`), and either Approve atomically (re-verifying live `Stock Quant` `on_hand` balances, posting compensating `lost_and_found` entries in `Stock Ledger` stamped with `cycle_count_variance`, routing `defect` / `quarantine` findings and surplus expired or `Batch Hold` lots into `Quarantine`, and releasing only audit/`short_pick` `Freeze Hold`s) or Reject with a mandatory `Reason Code` (keeping the `Bin` frozen and spawning a mandatory `attempt + 1` recount that requires a different `Inventory Auditor` in `Custom Warehouse` whenever another active accepted `Inventory Auditor` exists)
> **So that** every variance—even ±1 `Base UoM`—is reconciled under independent, race-free supervisor oversight.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

Implements `relinkUnmatchedFinding`, `approveDiscrepancyAdjustment`, `rejectDiscrepancyAdjustment`, adjustment queries, freeze-hold facades, and wires the `src/modules/audit/service.ts` composition root + `index.ts` public barrel.

## Inlined context

> **Approve:** check dynamic `Account Holder` SoD (block self-approval if ≥1 other active supervisor/`Owner` in `Custom Warehouse`; sole supervisor needs override `Reason Code` + note + `sole_supervisor_self_approved`; `Sandbox Warehouse` gets `sandbox_self_approved`), verify all `Unmatched Finding` rows linked, call `settleAuditDiscrepancyInTx`, release `cycle_count`/`short_pick` holds only, advance campaigns. **Reject:** mandatory `Reason Code`, keep `Bin` frozen, spawn open `attempt + 1` `Blind Recount Task` with `prior_auditor_user_id`.
>
> — `sad.md §6, Flow US-03 & Critical flow 2, abridged` · full text: [sad.md](../sad.md)

> Structured JSON logs: `module: "audit"`, `operation`, `warehouseId`, `actorUserId`, `durationMs`, `outcome`.
>
> — `sad.md §8, Logging, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DDL changes. Orchestrates transactions across `discrepancy_adjustments`, `unmatched_findings`, `cycle_count_campaign_bins`, `cycle_count_campaigns`, `warehouse_tasks` (T5), `bin_freeze_holds` (T4), and `stock_quants` / `stock_ledger_entries` (T6).

## API contract

Exposes `listDiscrepancyAdjustments`, `getDiscrepancyAdjustment`, `relinkUnmatchedFinding`, `approveDiscrepancyAdjustment`, `rejectDiscrepancyAdjustment`, plus `listBinFreezeHolds`, `layerManualFreezeHold`, `releaseManualFreezeHold` and `inspectActiveAuditBlockersInTx` / `recordNonRedactedBalanceViewInTx` helpers via `src/modules/audit/service.ts` and `index.ts`. Errors: `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN` (`segregation_of_duties_violation`), `NOT_FOUND`, `CONFLICT`, `INSUFFICIENT_STOCK` (`allocated_stock_protected`), `LOCATION_FROZEN`, `RATE_LIMITED`.

— `contracts/openapi.yaml, adjustments & freeze-holds paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-06 — happy

> **Given** an authorized Warehouse Manager / Supervisor opens a whole-`Bin` `Discrepancy Adjustment` in `Pending Review` (displaying matched, shorted, omitted-as-`0`, surplus, swapped-`Batch` pairs, `Batch Hold` and warehouse-local expiry badges, `Unmatched Finding` items, `static`-bin and weight-limit advisory warnings, and any *"expected stock may have been viewed"* audit badge)
> **When** the Warehouse Manager / Supervisor either chooses **Approve** (automatically stamping the `cycle_count_variance` `Reason Code`, using one auto-preselected default active unfrozen `Quarantine` Zone `Bin` at the adjustment level with optional per-row override when multiple exist for any `defect` or `quarantine` `Unmatched Finding` or surplus expired / `Batch Hold` lot, and re-linking any `SKU` / `Batch` newly registered or activated by a `WMS Operator / Dispatcher` onto its `Unmatched Finding` row before settling — whereas typoed or false findings with no real catalog item must be handled via **Reject** for a clean recount, never silently deleted) or chooses **Reject** with a mandatory `Reason Code` (plus free-text explanation when `other`)
> **Then** on **Approve**, the system re-verifies the live `Stock Quant` `on_hand` balance per `(SKU, Batch, Quality Status)` tuple against the count submission baseline (ignoring unrelated `allocated` or `expected` counter changes while still enforcing live `on_hand >= allocated`), evaluates `Batch` expiry for surplus routing against the warehouse-local calendar date **at Approval time**, atomically posts balanced zero-sum compensating `Bin <-> lost_and_found` `Stock Ledger` entries referencing the `Discrepancy Adjustment` and `cycle_count_variance` `Reason Code` (assigning `quarantine` `Quality Status` to surplus expired / `Batch Hold` lots, `defect` to physically damaged findings, and `quarantine` to suspect findings; when expected `good` units are physically found as `defect` / `quarantine`, reclassifying up to the minimum of expected `good` and found units directly via `Storage -> Quarantine Zone Bin` and posting any excess via `lost_and_found -> Quarantine Zone Bin`; and routing newly discovered `defect` / `quarantine` or surplus expired / `Batch Hold` units via `lost_and_found -> Quarantine Zone Bin`), advances and closes linked `Cycle Count Campaign` records when all their `Bin` counts settle, and releases only `cycle_count` and `short_pick` `Freeze Hold` records (leaving any manual supervisor `Freeze Hold` active); on **Reject**, the system closes `attempt N` as rejected, keeps the `Bin` frozen, and spawns a fresh `open` `Blind Recount Task` (`attempt + 1`) that in a `Custom Warehouse` blocks the prior `Account Holder` from claiming it—evaluated dynamically **at Claim time**—whenever at least one other active accepted member (excluding `Pending Invitation` seats and deactivated memberships) holds `Inventory Auditor` or `Warehouse Owner` authority (otherwise allowing same-auditor recount with an audit badge; in a `Sandbox Warehouse`, allowing same-auditor claim with a warning badge).
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — domain invariant

> **Given** a `Warehouse Manager / Supervisor` is reviewing one or more whole-`Bin` `Discrepancy Adjustment` records in an active warehouse
> **When** any actor attempts partial-line approval inside one `Bin` count, attempts to approve a negative variance or `Storage -> Quarantine` reclassification that would reduce physical `good` `on_hand` below `allocated`, attempts to approve an adjustment whose live `Stock Quant` `on_hand` balance per `(SKU, Batch, Quality Status)` drifted since count submission, submits concurrent duplicate Approve or Reject decisions, attempts to approve an unrecognized `Batch`, inactive `SKU`, or unlisted `SKU` `Unmatched Finding` before it is registered or activated by a `WMS Operator / Dispatcher` and re-linked to the finding row, or attempts to route a `defect`, `quarantine`, or surplus expired / `Batch Hold` finding when zero active unfrozen `Quarantine` Zone `Bin` locations exist
> **Then** the system blocks the settlement atomically and names the violated whole-`Bin` decision, `allocated` protection (directing the supervisor to cancel or re-allocate the blocking `Outbound Order` first or reject for a fresh recount), stale-snapshot, single-winner, catalog-registration, or `Quarantine` availability invariant in plain language, while never blocking a valid physically confirmed surplus solely due to rack weight limits or `static`-bin primary-`SKU` preferences (displaying an advisory warning instead).
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — authorization

> **Given** a `Discrepancy Adjustment` in `Pending Review` was submitted by a specific `Account Holder`
> **When** the same `Account Holder` switches active role to `Warehouse Manager / Supervisor` via `Role Switcher` and attempts to approve their own count
> **Then** in a `Custom Warehouse`, the system denies self-approval based on `Account Holder` identity whenever at least one other active accepted member (excluding `Pending Invitation` seats and deactivated memberships) holds `Warehouse Manager / Supervisor` or `Warehouse Owner` authority, and permits self-approval for a sole active supervisor only with a mandatory `Reason Code`, non-empty explanation, and a permanent `sole-supervisor self-approved` audit badge; in a `Sandbox Warehouse`, the system permits self-approval with a visible `sandbox self-approved` audit badge.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — happy

> **Given** an authorized Warehouse Manager / Supervisor manages an active warehouse with an `in_progress` `Blind Recount Task` or an audit-frozen `Bin` carrying a `short_pick` or `cycle_count` `Freeze Hold`
> **When** the Warehouse Manager / Supervisor reclaims the stalled `in_progress` `Blind Recount Task` with a mandatory `Reason Code`, or layers a manual supervisor `Freeze Hold` (such as damaged rack or contamination hold) with a mandatory `Reason Code` onto that audit-frozen `Bin`
> **Then** reclaiming atomically returns the `Blind Recount Task` to `open`, invalidates the active claim token so any client-held unsubmitted draft scans (stored strictly on the client per claim token with zero server writes per scan) are discarded and rejected on sync/submit, and preserves the `Bin`'s active `Freeze Hold`; layering adds the independent manual `Freeze Hold` alongside the active audit hold without forcing a temporary unfreeze window (while attempting to place a second manual `Freeze Hold` on a `Bin` that already carries an active manual `Freeze Hold` remains rejected).
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — domain invariant

> **Given** a `Bin` in an active warehouse holds an active (`open` or `in_progress`) `Blind Recount Task`, a `Pending Review` `Discrepancy Adjustment`, or a manual supervisor `Freeze Hold` coexisting with an audit `Freeze Hold`
> **When** a `Warehouse Manager / Supervisor` attempts to manually unblock the `Bin` while the count or pending adjustment is unresolved, or when an audit `Freeze Hold` releases automatically upon count closure or approval while a manual supervisor `Freeze Hold` remains active
> **Then** the system blocks the premature manual unblock of the `Bin` and explains that the active recount or pending adjustment must be resolved first (while still permitting a `Warehouse Manager / Supervisor` to release specifically a coexisting `manual` `Freeze Hold` record once its physical cause is resolved, keeping the active audit/`short_pick` `Freeze Hold` and `Soft Freeze` intact until the count settles), and preserves `Soft Freeze` on the `Bin` whenever any manual supervisor `Freeze Hold` or other active audit `Freeze Hold` remains.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Implement `src/modules/audit/application/adjustment-use-cases.ts` (`relinkUnmatchedFinding`, `approveDiscrepancyAdjustment`, `rejectDiscrepancyAdjustment`, `listDiscrepancyAdjustments`, `getDiscrepancyAdjustment` upserting prior-view log only when `activeRole !== "inventory_auditor"`).
- [ ] Compose `buildDefaultAuditPorts`, `withAuditLog`, and all public functions in `src/modules/audit/service.ts` (wiring `withResultTransaction()`, `topology`, `tasks`, `inventory`, `warehouses`, `catalog`, and `audit` repos).
- [ ] Export `inspectActiveAuditBlockersInTx` and `recordNonRedactedBalanceViewInTx` for `src/instrumentation.ts` (T11).
- [ ] Re-export domain + public service types/functions from `src/modules/audit/index.ts`.
- [ ] Write unit tests in `src/modules/audit/application/adjustment-use-cases.test.ts` covering SoD branches, unlinked finding block, concurrent double-decision rejection, `Quarantine` override resolution, Reject `attempt + 1`, and audit-only hold release.

## Edge cases

| Case | Behaviour |
|---|---|
| Unlinked `unknown_batch` or `inactive_or_unlisted_sku` finding on Approve | Blocked with `CONFLICT` until Dispatcher creates/activates catalog item and Supervisor re-links |
| Typoed `Unmatched Finding` with no real catalog item | Must use **Reject** (never silently delete finding) |
| Concurrent Approve + Reject race | First locked winner commits; loser gets `CONFLICT` |
| Non-auditor reads `getDiscrepancyAdjustment` | Upserts `audit_balance_view_logs`; `inventory_auditor` returns redacted detail with zero upsert |

## Definition of Done

- [ ] `src/modules/audit/application/adjustment-use-cases.test.ts` passes under `pnpm test:unit`.
- [ ] `src/modules/audit/index.ts` exposes the clean public barrel with zero internal leaks.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
