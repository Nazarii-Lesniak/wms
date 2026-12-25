---
id: T17
title: "Build SCR-05 Adjustments Queue and SCR-06 Review & Settlement UI"
layer: "ui"
deps: ["T13", "T14"]
blocks: ["T19", "T20"]
acs: ["AC-06", "AC-07", "AC-08", "AC-11", "AC-12"]
files_hint:
  - "src/modules/audit/presentation/adjustments-queue-client.tsx"
  - "src/modules/audit/presentation/adjustment-review-client.tsx"
  - "src/app/[locale]/w/[warehouseId]/audit/adjustments/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/audit/adjustments/[adjustmentId]/page.tsx"
  - "src/modules/audit/presentation/adjustments-ui.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T17 — Build SCR-05 Adjustments Queue and SCR-06 Review & Settlement UI

## Place in the sequence

- **Blocked by:** T13 — adjustment + hold ports, T14 — copy + polling + drafts · **Blocks:** T19 — PG18 integration tests, T20 — Playwright E2E tests · **Wave:** 7 (parallel with T18).
- **Lane:** own lane (`adjustments-queue-client.tsx`, `adjustment-review-client.tsx`, `/audit/adjustments/*`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to review each whole-`Bin` `Discrepancy Adjustment` (showing matched, shorted, omitted expected tuples counted as `0`, surplus, swapped-`Batch` pairs, `Batch Hold` / expiry badges, `Unmatched Finding` items, and any *"expected stock may have been viewed"* audit notice), re-link newly registered or activated catalog `SKU` / `Batch` items onto `Unmatched Finding` rows before approval, enforce `Account Holder`-level segregation of duties (with a visible badge in `Sandbox Warehouse` and a mandatory `Reason Code` exception for a sole active supervisor in `Custom Warehouse`), and either Approve atomically (re-verifying live `Stock Quant` `on_hand` balances, posting compensating `lost_and_found` entries in `Stock Ledger` stamped with `cycle_count_variance`, routing `defect` / `quarantine` findings and surplus expired or `Batch Hold` lots into `Quarantine`, and releasing only audit/`short_pick` `Freeze Hold`s) or Reject with a mandatory `Reason Code` (keeping the `Bin` frozen and spawning a mandatory `attempt + 1` recount that requires a different `Inventory Auditor` in `Custom Warehouse` whenever another active accepted `Inventory Auditor` exists)
> **So that** every variance—even ±1 `Base UoM`—is reconciled under independent, race-free supervisor oversight.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

Builds `SCR-05` (Discrepancy Adjustments Queue & History with full `Inventory Auditor` redaction) and `SCR-06` (whole-`Bin` Supervisor Review & Settlement with inline `Unmatched Finding` re-link, default + per-row `Quarantine` `Bin` selection, badges, advisories, and atomic Approve/Reject).

## Inlined context

> **SCR-05:** Browse, search, and filter `Pending Review`, `Approved`, `Rejected` records with idle/visibility-gated refresh; strictly redacts detail rows, outcome tags, expected `SKU` lists, and variance numbers for `Inventory Auditor` (search ignores redacted fields).
> **SCR-06:** Whole-`Bin` `Warehouse Manager / Supervisor` review showing all tuples, `Batch Hold`/expiry badges, `Unmatched Finding`s, advisory warnings, prior-view badge, inline re-link, default/per-row `Quarantine` `Bin` selection, and atomic **Approve** or **Reject**.
>
> — `ux-flows.md §Screen inventory, SCR-05 & SCR-06, abridged` · full text: [ux-flows.md](../ux-flows.md)

> **Reuse (`docs/design-system.md`):** `DataTable`, `FilterBar`, `FormDialog`, `SelectField`, `TextAreaField` (`N / 500` counter), `StatusBadge`, `ErrorAlert`, `EmptyState`, `PageSkeleton`, `Toast`, `Button` (`>= 44px`).
>
> — `docs/design-system.md §Component inventory, abridged` · full text: [design-system.md](../../../design-system.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([ux-flows.md](../ux-flows.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes `listDiscrepancyAdjustments` (`GET /adjustments`), `getDiscrepancyAdjustment` (`GET /adjustments/{adjustmentId}`), `relinkUnmatchedFinding` (`POST .../relink`), `approveDiscrepancyAdjustment` (`POST .../approve`), and `rejectDiscrepancyAdjustment` (`POST .../reject`). Never sends partial-line approval keys.

— `contracts/openapi.yaml, adjustments paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

## Checklist

- [ ] Build `adjustments-queue-client.tsx` (`SCR-05`: URL-synced `FilterBar` omitting `skuId` filter when `activeRole === "inventory_auditor"`, `DataTable` with `useAuditPolling`, redacted row view hiding outcome/variance/actor/prior-view fields for `inventory_auditor`, links to `SCR-06` detail).
- [ ] Build `adjustment-review-client.tsx` (`SCR-06`: for `inventory_auditor`, renders strictly own `submittedLines` raw count; for supervisor, displays whole-`Bin` `tabular-nums` comparison table, `matched`/`shorted`/`missing_in_full`/`surplus` + swapped-`Batch` + `Batch Hold` + expiry badges, advisory warnings for weight/`static` bin, `"expected stock may have been viewed"` notice, `sole-supervisor self-approved` / `sandbox self-approved` badges, inline `Unmatched Finding` re-link dialog, adjustment-level default active unfrozen `Quarantine` `Bin` picker with optional per-row overrides, whole-`Bin` **Approve** flow requiring `selfApprovalReasonCode` + explanation when `requiresSoleSupervisorOverride`, and **Reject** dialog requiring `rejectionReasonCode` + note for `other`).
- [ ] Add thin App Router pages `audit/adjustments/page.tsx` and `audit/adjustments/[adjustmentId]/page.tsx` (`force-dynamic`, zero `use cache`).
- [ ] Add `src/modules/audit/presentation/adjustments-ui.test.ts` testing redacted rendering guards, sole-supervisor override validation, and Quarantine override payload shaping.

## Edge cases

| Case | Behaviour |
|---|---|
| `canSelfApprove === false` and `requiresSoleSupervisorOverride === false` | Approve action explains `Account Holder` SoD block clearly (Reject remains available) |
| Zero active unfrozen `Quarantine` `Bin`s when routing `defect`/`quarantine`/expired surplus | Surfaces `ErrorAlert` directing supervisor to add/unfreeze a `Quarantine` `Bin` or Reject |
| `approve` returns `INSUFFICIENT_STOCK` (`allocated_stock_protected`) | Persistent `ErrorAlert` directs supervisor to cancel/re-allocate blocking `Outbound Order` or Reject |

## Definition of Done

- [ ] `src/modules/audit/presentation/adjustments-ui.test.ts` passes under `pnpm test:unit`.
- [ ] Redacted `SCR-05` and `SCR-06` views never render expected quantities, variance numbers, or outcome tags for `inventory_auditor`.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
