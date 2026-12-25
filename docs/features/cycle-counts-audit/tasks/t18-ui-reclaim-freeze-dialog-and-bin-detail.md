---
id: T18
title: "Build SCR-07 Reclaim & Freeze Hold Dialog and Bin detail hold panel"
layer: "ui"
deps: ["T13", "T14"]
blocks: ["T15", "T16", "T19", "T20"]
acs: ["AC-09", "AC-10", "AC-12"]
files_hint:
  - "src/modules/audit/presentation/reclaim-recount-dialog.tsx"
  - "src/modules/audit/presentation/freeze-hold-dialog.tsx"
  - "src/modules/topology/presentation/bin-detail-client.tsx"
  - "src/modules/audit/presentation/reclaim-freeze-ui.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "S"
status: "done"
step: "COMMIT"
---

# T18 — Build SCR-07 Reclaim & Freeze Hold Dialog and Bin detail hold panel

## Place in the sequence

- **Blocked by:** T13 — adjustment + hold ports, T14 — copy + polling + drafts · **Blocks:** T15 — SCR-01 + SCR-02 UI, T16 — SCR-03 + SCR-04 UI, T19 — PG18 integration tests, T20 — Playwright E2E tests · **Wave:** 7 (parallel with T17).
- **Lane:** own lane (`reclaim-recount-dialog.tsx`, `freeze-hold-dialog.tsx`, `bin-detail-client.tsx`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to reclaim a stalled `in_progress` `Blind Recount Task` with a mandatory `Reason Code` (returning it to `open`, discarding unsubmitted drafts, and keeping the `Bin` frozen), layer a manual supervisor `Freeze Hold` onto a `Bin` that already carries a `short_pick` or `cycle_count` `Freeze Hold`, and be blocked from manually unblocking a `Bin` while an active `Blind Recount Task` or pending `Discrepancy Adjustment` exists
> **So that** abandoned sessions never deadlock shelves and manual safety or quality holds are never cleared automatically by audit closures.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

Builds `SCR-07` (`ReclaimRecountDialog` + `FreezeHoldDialog`, desktop modal / mobile bottom sheet) and upgrades `BinDetailClient` to display independent origin-tagged holds (`manual`, `short_pick`, `cycle_count`) with safe `manual_only` release vs blocked `full_unblock`.

## Inlined context

> **SCR-07:** Reclaim a stalled `in_progress` `Blind Recount Task` (`Reason Code`, claim-token invalidation, hold preserved), layer a manual supervisor `Freeze Hold` onto an audit-frozen `Bin`, or release specifically a coexisting `manual` `Freeze Hold` while keeping audit/`short_pick` hold active.
>
> — `ux-flows.md §Screen inventory, SCR-07, abridged` · full text: [ux-flows.md](../ux-flows.md)

> **Reuse (`docs/design-system.md`):** `FormDialog`, `SelectField`, `TextAreaField` (`N / 500` counter), `StatusBadge`, `ErrorAlert`, `Toast`, `Button` (`>= 44px`). Reuses existing `src/modules/topology/presentation/bin-detail-client.tsx` surface.
>
> — `docs/design-system.md §Component inventory, abridged` · full text: [design-system.md](../../../design-system.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([ux-flows.md](../ux-flows.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes `reclaimBlindRecountTask` (`POST /recounts/{taskId}/reclaim`), `listBinFreezeHolds` (`GET /bins/{binId}/freeze-holds`), `layerManualFreezeHold` (`POST /bins/{binId}/freeze-holds`), and `releaseManualFreezeHold` (`POST /bins/{binId}/freeze-holds/{holdId}/release` with `mode: "manual_only" | "full_unblock"`).

— `contracts/openapi.yaml, reclaim & freeze-holds paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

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

### AC-12 — authorization

> **Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via `Role Switcher` to an operational role without mutation authority for the requested audit action
> **When** the caller reads campaigns, recounts, or adjustments for a non-member warehouse, attempts to launch or cancel a `Cycle Count Campaign` as a role other than `Warehouse Manager / Supervisor` or `WMS Operator / Dispatcher`, attempts to claim or submit a `Blind Recount Task` as a role other than `Inventory Auditor`, or attempts to re-link an `Unmatched Finding` row, approve or reject a `Discrepancy Adjustment`, reclaim a stalled `Blind Recount Task`, or manage manual `Freeze Hold` records as a role other than `Warehouse Manager / Supervisor`
> **Then** the system hides non-member warehouse existence completely and denies unauthorized or stale-tab role mutations with a clear authorization explanation without altering any campaign, task, `Freeze Hold`, or stock balance.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `src/modules/audit/presentation/reclaim-recount-dialog.tsx` (`FormDialog`, `TaskReclaimReasonCode` incl. `stalled_recount`, mandatory explanation when `other`, `<= 500` counter, warns that client drafts will be invalidated and `Freeze Hold` preserved).
- [ ] Build `src/modules/audit/presentation/freeze-hold-dialog.tsx` (lists active/past origin-tagged holds, allows layering `manual` hold with 5-code `ManualFreezeReasonCode` even when `short_pick`/`cycle_count` holds exist, distinguishes **Release manual hold only** vs **Full unblock** showing blocking recount/adjustment banner when blocked).
- [ ] Integrate origin-tagged active holds badge list + `FreezeHoldDialog` trigger cleanly into `src/modules/topology/presentation/bin-detail-client.tsx` (without breaking existing Step 3 `SoftFreezeDialog` flows; via prop/slot or thin barrel import respecting Biome `noImportCycles` — verify no `topology <-> audit` cycle!).
- [ ] Add `src/modules/audit/presentation/reclaim-freeze-ui.test.ts` validating `other`-explanation requirement, duplicate `manual` error message, and `manual_only` vs `full_unblock` payload modes.

## Edge cases

| Case | Behaviour |
|---|---|
| `topology` <-> `audit` import cycle risk in `bin-detail-client.tsx` | Pass active hold rows / callback prop from `app/[locale]/w/[warehouseId]/topology/` Server Component or reuse `topology`'s own freeze-hold service facade — zero Biome import cycle |
| Active `manual` hold coexists with `cycle_count` hold | Dialog disables/warns **Full unblock** while enabling **Release manual hold only** |
| Second `manual` hold attempt | Surfaces `LOCATION_FROZEN` error clearly without clearing existing holds |

## Definition of Done

- [ ] `src/modules/audit/presentation/reclaim-freeze-ui.test.ts` passes under `pnpm test:unit`.
- [ ] Zero Biome `noImportCycles` violations between `topology` and `audit`.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
