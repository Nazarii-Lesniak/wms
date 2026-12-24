---
id: T3
title: "Implement audit domain rules, reason codes, and Zod schemas"
layer: "domain"
deps: []
blocks: ["T6", "T7", "T8", "T9"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08"]
files_hint:
  - "src/modules/audit/domain/constants.ts"
  - "src/modules/audit/domain/state-machines.ts"
  - "src/modules/audit/domain/variance-math.ts"
  - "src/modules/audit/domain/sod-policy.ts"
  - "src/modules/audit/domain/schemas.ts"
  - "src/modules/audit/domain/index.ts"
  - "src/modules/audit/domain/audit-domain.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Implement audit domain rules, reason codes, and Zod schemas

## Place in the sequence

- **Blocked by:** none · **Blocks:** T6 — Add inventory audit settlement facade and auditor read redaction, T7 — Add warehouses SoD counter, auditor revoke guard, and nav access, T8 — Build audit Drizzle repositories, redacted queries, and test fixtures, T9 — Implement campaign launch/cancel and blind recount use cases · **Wave:** 1 (parallel with T1).
- **Lane:** own lane (`src/modules/audit/domain/` — pure TypeScript, zero DB/framework imports).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to review each whole-`Bin` `Discrepancy Adjustment` (showing matched, shorted, omitted expected tuples counted as `0`, surplus, swapped-`Batch` pairs, `Batch Hold` / expiry badges, `Unmatched Finding` items, and any *"expected stock may have been viewed"* audit notice), re-link newly registered or activated catalog `SKU` / `Batch` items onto `Unmatched Finding` rows before approval, enforce `Account Holder`-level segregation of duties (with a visible badge in `Sandbox Warehouse` and a mandatory `Reason Code` exception for a sole active supervisor in `Custom Warehouse`), and either Approve atomically (re-verifying live `Stock Quant` `on_hand` balances, posting compensating `lost_and_found` entries in `Stock Ledger` stamped with `cycle_count_variance`, routing `defect` / `quarantine` findings and surplus expired or `Batch Hold` lots into `Quarantine`, and releasing only audit/`short_pick` `Freeze Hold`s) or Reject with a mandatory `Reason Code` (keeping the `Bin` frozen and spawning a mandatory `attempt + 1` recount that requires a different `Inventory Auditor` in `Custom Warehouse` whenever another active accepted `Inventory Auditor` exists)
> **So that** every variance—even ±1 `Base UoM`—is reconciled under independent, race-free supervisor oversight.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

Delivers the pure domain constants, canonical `Reason Code` catalogs, state machines, whole-`Bin` variance & direct-reclassification math, SoD/recount exclusion policies, and strict Zod 4 input schemas.

## Inlined context

> `discrepancy_adjustments.rejection_reason_code`: `count_suspected_error`, `unmatched_finding_typo`, `bin_condition_changed`, `partial_shelf_missed`, `other` (+ explanation required when `other`).
> `self_approval_reason_code`: `sole_active_supervisor_override`, `emergency_stock_release`, `other` (non-empty explanation `<= 500` mandatory for all codes).
> `warehouse_tasks.last_reclaim_reason_code`: existing + `stalled_recount`.
> `bin_freeze_holds.release_reason_code`: existing + `cycle_count_cancelled`.
> `approval_reason_code`: `'cycle_count_variance'`.
>
> — `data-model.md §Entities, reason code CHECK catalogs, abridged` · full text: [data-model.md](../data-model.md)

> **Hard rule:** `spec.md` §8 Q2 default constants — `MAX_CAMPAIGN_BINS = 100`, `PRIOR_VIEW_LOOKBACK_HOURS = 24`. `ManualFreezeReasonCode` uses the stricter 5-code subset (excluding `short_pick_discrepancy`).
>
> — `contracts/api-sync-report.md §Section A & adr/0005, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Aligns Zod 4 schemas strictly with `contracts/openapi.yaml` (`components/schemas`):
- `CycleCountCampaignLaunchInput` (`title` 1..120, `selectionMode`, `targetAisleFrom/To` `^[A-Z0-9]{1,4}$`, `binIds` max 100, `targetSkuIds`)
- `BlindCountSubmitInput` (`claimToken`, `confirmedEmptyBin`, `countedLines` with `qualityStatus: "good"`, integer `quantity >= 1`, `unmatchedFindings` with codes `<= 120`, note `<= 500`, `scannedSkuCode` or `linkedSkuId` required)
- `BlindRecountReclaimInput`, `ManualFreezeHoldCreateInput`, `FreezeHoldReleaseInput` (`manual_only` | `full_unblock`)
- `DiscrepancyAdjustmentApproveInput` (strict object — `z.strictObject(...)` rejecting unknown fields / partial-line approval), `DiscrepancyAdjustmentRejectInput`, `UnmatchedFindingRelinkInput`

— `contracts/openapi.yaml §components/schemas, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 — happy

> **Given** an authorized Warehouse Manager / Supervisor or WMS Operator / Dispatcher is working in an active warehouse with active `Storage` `Bin` locations (some optionally carrying `allocated`, `expected`, or pre-existing `Freeze Hold` states)
> **When** the actor launches a manual `Cycle Count Campaign` targeting selected `Storage` `Bin` locations, a `Storage` `Zone` / aisle range, or the `Storage` `Bin` locations holding selected `SKU` items at launch time (explicitly labeled as full-`Bin` counts), inspects campaign progress, or cancels an `open` (unstarted) campaign count
> **Then** the system places a `cycle_count` `Freeze Hold` on each newly locked `Storage` `Bin` (blocking new allocations, new putaways, and picking transfers from that `Bin` until resolved, matching `Soft Freeze` semantics), redirects in-flight `expected` commitments via `Soft Freeze`, warns on active `allocated` or `expected` balances without blocking launch, links overlapping `Bin` locations to any existing active `Blind Recount Task` or `Pending Review` `Discrepancy Adjustment` instead of creating duplicates, and on cancelling an `open` campaign-origin count releases only its `cycle_count` `Freeze Hold` while preserving any coexisting manual or `short_pick` `Freeze Hold` (when a cancelled campaign count was linked to a shared `Short-Pick`-origin or another campaign's active task or `Pending Review` adjustment, cancelling only detaches this campaign's link and does not cancel the shared task or release its hold; per-`Bin` cancellation sets campaign status to `Cancelled` when all counts are cancelled, or `Completed` with a cancelled-count indicator when all remaining counts settle).
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — error

> **Given** an authorized Warehouse Manager / Supervisor or WMS Operator / Dispatcher is launching or cancelling a `Cycle Count Campaign` in the active warehouse
> **When** the actor submits zero target `Bin` locations, explicitly selects a non-`Storage` or inactive `Bin` (whereas `Zone` / aisle-range expansion automatically skips inactive `Bin` locations and rejects only if zero active `Storage` `Bin` locations remain), selects `SKU` items whose union of active `Storage` `Bin` locations with positive `on_hand` balance is zero (`expected`-only bins do not qualify), exceeds the per-campaign `Bin` cap, or attempts to cancel a count that is already `in_progress`, awaiting `Discrepancy Adjustment` review, or a mandatory rejected `attempt + 1` recount
> **Then** the system blocks the action atomically with zero `Freeze Hold` or task mutations and explains in plain language which campaign target, cap, or lifecycle rule failed.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-03 — happy

> **Given** an authorized Inventory Auditor opens the shared task queue in an active warehouse containing an open `Blind Recount Task` (originating from a `Short-Pick`, a `Cycle Count Campaign`, or a rejected `attempt + 1` recount)
> **When** the Inventory Auditor claims the task atomically, views only the target `Bin` canonical address (with expected `SKU` lists and quantities hidden), scans every physically present `SKU` or `SKU Packaging` (with live `Base UoM` conversion preview), `Batch`, and `Quality Status` via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (where `Simulate Scan` exposes only the assigned `Bin` barcode and the general active warehouse catalog—never filtered by or revealing the `Bin`'s expected `Stock Quant` rows or `Batch` codes; unexpected catalog items found on the shelf are allowed), confirms the shelf is physically empty unconditionally if zero items are scanned, and submits a count whose quantities match every expected `(SKU, Batch, Quality Status)` tuple with zero `Unmatched Finding` items
> **Then** the system closes the `Blind Recount Task` automatically with zero variance, advances and closes any linked `Cycle Count Campaign` whose `Bin` counts are all settled, and automatically releases only `cycle_count` and `short_pick` `Freeze Hold` records on that `Bin` (keeping any coexisting manual supervisor `Freeze Hold` active).
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — happy

> **Given** an authorized Inventory Auditor is executing an `in_progress` `Blind Recount Task` on a `Storage` `Bin`
> **When** the Inventory Auditor submits a count that omits one or more expected `(SKU, Batch, Quality Status)` tuples, records a positive or negative quantity difference (even ±1 `Base UoM`), records a swapped `Batch` pair, or logs any `Unmatched Finding` (`defect` or `quarantine` stock in `Storage`, an unrecognized `Batch` code, or an inactive or unlisted `SKU` code)
> **Then** the system treats every omitted expected tuple explicitly as counted `0` (recording a negative variance equal to the missing balance), blocks zero-variance auto-close, creates exactly one whole-`Bin` `Discrepancy Adjustment` in `Pending Review` containing all matched, shorted, missing-in-full, surplus, and `Unmatched Finding` rows together, links any waiting `Cycle Count Campaign`, and keeps the `Bin`'s audit `Freeze Hold` active.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — error

> **Given** an authorized Inventory Auditor is claiming or executing a `Blind Recount Task` in the active warehouse
> **When** the Inventory Auditor scans a malformed barcode or a different `Bin` than assigned, enters a zero, non-integer, or negative quantity (every scanned count line requires an integer quantity of at least `1`; a physically empty shelf must use the unconditional empty-`Bin` confirmation), leaves `Batch` blank on a known batch-tracked `SKU` (an unrecognized code is allowed as an `Unmatched Finding`, whereas blank is blocked), attempts to submit zero scanned lines without checking the unconditional empty-`Bin` confirmation (identical UI regardless of whether expected stock exists), attempts to re-submit an already-closed count or a stale draft whose claim token was invalidated by supervisor reclaim, or attempts to claim a `Blind Recount Task` while already holding another `in_progress` floor task
> **Then** the system blocks the action atomically with a plain-language explanation without leaking whether the `Bin` holds expected stock (and without surfacing expected `Bin` items or `Batch` lists through `Simulate Scan`) and without altering task state or balances.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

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

## Checklist

- [ ] Add `src/modules/audit/domain/constants.ts` (enums, reason codes, `MAX_CAMPAIGN_BINS = 100`, `PRIOR_VIEW_LOOKBACK_HOURS = 24`, `MAX_SCAN_CODE_LENGTH = 120`, `MAX_AUDIT_NOTE_LENGTH = 500`, `AUDIT_APPROVAL_REASON_CODE = "cycle_count_variance"`, `AUDIT_WRITE_RATE_LIMIT = 60`).
- [ ] Add `src/modules/audit/domain/state-machines.ts` (campaign status computation: `cancelled` vs `completed` with `cancelledBinsCount > 0`; `canCancelCampaignBin`; adjustment single-winner transitions).
- [ ] Add `src/modules/audit/domain/variance-math.ts` (whole-`Bin` tuple diff with omitted expected = `0`, `outcomeTag` classification, swapped-`Batch` detection, direct reclass `min(expectedGood, found)` + excess `lost_and_found -> Quarantine`, approval-time warehouse-local calendar date expiry check, surplus `quarantine` routing for expired/`Batch Hold`).
- [ ] Add `src/modules/audit/domain/sod-policy.ts` (`evaluateApprovalSoD`, `evaluateRecountClaimExclusion`, `isPriorViewWithinLookback`).
- [ ] Add `src/modules/audit/domain/schemas.ts` (strict Zod 4 schemas mirroring `openapi.yaml`; `z.strictObject` on `approveInput` to reject partial-line approval; non-empty explanation rules).
- [ ] Export everything from `src/modules/audit/domain/index.ts`.
- [ ] Write comprehensive pure unit tests in `src/modules/audit/domain/audit-domain.test.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| Zero `countedLines` and zero `unmatchedFindings` with `confirmedEmptyBin: false` | Validation fails (`empty_bin_confirmation_required`) |
| `countedLines` with `quantity: 0`, `-1`, or `1.5`, or `qualityStatus !== "good"` | Validation fails (`VALIDATION_ERROR`) |
| Expected `good` = `2`, found `defect` = `5` for same `(SKU, Batch)` | Splits `2` direct `Storage -> Quarantine` reclass + `3` `lost_and_found -> Quarantine` |
| Surplus `good` whose `Batch` expired on warehouse-local date **today** at approval | Routed to `Quarantine` with `qualityStatus = "quarantine"` |
| Extra/unknown key (e.g. `lineIds`) passed in `approve` input | Rejected by `z.strictObject` (no partial-line approval) |

## Definition of Done

- [ ] `src/modules/audit/domain/audit-domain.test.ts` passes under `pnpm test:unit` covering all state transitions, variance/reclass splits, SoD/exclusion branches, expiry dates, and Zod boundary rejections.
- [ ] Zero imports from `drizzle-orm`, `next`, `@/shared/db/*`, or other modules inside `src/modules/audit/domain/`.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
