---
id: T10
title: "Build SCR-06 (Lifecycle & Zone Delete Confirm) and SCR-07 (Soft Freeze / Unblock) dialogs"
layer: "ui"
deps: ["T4", "T8"]
blocks: ["T11"]
acs: ["AC-02", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12"]
files_hint:
  - "src/modules/topology/presentation/topology-confirm-dialog.tsx"
  - "src/modules/topology/presentation/soft-freeze-dialog.tsx"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T10 — Build SCR-06 (Lifecycle & Zone Delete Confirm) and SCR-07 (Soft Freeze / Unblock) dialogs

## Place in the sequence

- **Blocked by:** T4 — Build 4 new shared UI primitives, register in design system, and add uk/en microcopy, T8 — Wire topology service, public facade, Zod schemas, Server Actions, and error mapping · **Blocks:** T11 — Build SCR-01 (Topology Directory) and SCR-03 (Bin Detail & Freeze History) pages · **Wave:** 5 (UI dialogs — runs in parallel with T9).
- **Lane:** Own lane (`topology-confirm-dialog.tsx`, `soft-freeze-dialog.tsx` — disjoint from T9).

## Why (user story)

> **As a** System Administrator
> **I want** to hard-delete an unused empty Bin or softly deactivate and later reactivate a Bin subject to occupancy and active-Bin quota guards
> **So that** obsolete rack locations leave active operations without breaking historical inventory records or permanently wasting Free-tier Bin slots.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task builds the lifecycle/zone-delete confirmation dialog (`SCR-06`) and Supervisor Soft Freeze/unblock dialog (`SCR-07`) reusing `ConfirmDialog`, `FormDialog`, `SelectField`, `TextAreaField`, `ErrorAlert`, and `Button` from `src/shared/ui/`.

## Inlined context

> - **SCR-06 (Bin Lifecycle & Zone Delete Confirmation Dialog):** states `default (4 modes: delete empty Zone, deactivate active Bin, reactivate inactive Bin, hard-delete unused Bin)`, `loading`, `error (conflict: populated Zone / active stock / open tasks / has history — softly deactivate instead / already active or inactive)`, `error (frozen: 423)`, `error (quota: 100 Custom / 200 Sandbox)`, `error (forbidden)`. Components: `ConfirmDialog`, `ErrorAlert`, `Button`.
> - **SCR-07 (Soft Freeze / Unblock Dialog):** states `default (freeze — strictly 5 manual Reason Codes, excluding short_pick_discrepancy)`, `default (unblock — 4 Reason Codes)`, `default (Other selected — mandatory non-blank note with 500-char counter)`, `loading`, `validation`, `error (conflict: inactive / already frozen / already unfrozen)`, `error (forbidden: Supervisor required)`. Components: `FormDialog`, `SelectField`, `TextAreaField`, `ErrorAlert`, `Button`.
>
> — `screens.md §Screens, SCR-06 & SCR-07, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `SCR-07` freeze dropdown must never expose `short_pick_discrepancy` (`ADR-0006`); on success, propagate `zoneTypeReadinessWarning` back to `SCR-01`/`SCR-03` so the non-blocking readiness `ErrorAlert` (warning) renders alongside the confirmation `Toast` (`AC-07`, `AC-10`).
>
> — `adr/0006 & screens.md SCR-06/SCR-07, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Invokes Server Actions from T8 corresponding to:
- `deleteZone`, `deactivateBin`, `reactivateBin`, `deleteBin` (`SCR-06`) — errors: `403`, `409`, `422`, `423`; `deactivateBin` / `deleteBin` return `zone_type_readiness_warning`.
- `softFreezeBin`, `unblockBin` (`SCR-07`) — fields: `reason_code`, `note`; errors: `400`, `403`, `409`; `softFreezeBin` returns `zone_type_readiness_warning`.

— `contracts/openapi.yaml, operationIds deleteZone, deactivateBin, reactivateBin, deleteBin, softFreezeBin, unblockBin, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-02 (US-01) — domain invariant

> **Given** a Zone in the active warehouse already contains at least one Bin (active or inactive)
> **When** the System Administrator attempts to change the Zone's code or operational type, or attempts to delete the Zone
> **Then** the system blocks the action atomically and explains in plain language that a populated Zone's code and operational type are immutable and that a Zone must contain zero active and zero inactive Bins before it can be deleted.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-07 (US-04) — happy

> **Given** an authorized System Administrator manages an unfrozen Bin
> **When** the System Administrator hard-deletes an unused empty Bin (active or already inactive, with zero current or historical inventory movements, zero open or completed warehouse tasks, and zero Soft Freeze history records), or softly deactivates an active Bin with zero current stock balance and zero open warehouse tasks and later reactivates it while active-Bin quota remains
> **Then** the system permanently removes the unused Bin or marks the deactivated Bin inactive (excluding it from active operations and freeing one slot in the active-Bin quota), displays a non-blocking readiness warning if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type, and restores the Bin to active status upon reactivation.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-08 (US-04) — domain invariant

> **Given** a Custom Warehouse has reached 100 active Bins, a Bin currently has an active Soft Freeze, or a Bin is inactive
> **When** the System Administrator attempts to create a new Bin or reactivate an inactive Bin at the quota cap (including under concurrent requests), attempts to edit, deactivate, or delete a currently frozen Bin, or attempts to edit mutable attributes of an inactive Bin
> **Then** the system blocks the action and explains plainly that the Free-tier 100-active-Bin quota is full, that a Warehouse Manager / Supervisor must lift the Soft Freeze before topology changes are allowed, or that an inactive Bin must be reactivated before its attributes can be edited.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 (US-04) — cross-context

> **Given** a Bin holds any inventory balance (on-hand, allocated, or expected stock) or is referenced by an open warehouse task in downstream operational modules, or has any historical inventory movement, completed task, or Soft Freeze history record (evaluated live for Soft Freeze history and via a pluggable cross-module occupancy boundary defaulting to unoccupied in Wave 3 until Steps 5–7 wire live inventory and task sources), or a System Administrator is working in the Sandbox Warehouse
> **When** the System Administrator attempts to deactivate a currently occupied or open-task-referenced Bin, attempts to hard-delete a Bin with any current or historical movement, task, or Soft Freeze history record, or creates or reactivates Bins in the Sandbox Warehouse
> **Then** the system blocks deactivation of the occupied or open-task-referenced Bin naming the active stock or task occupancy invariant (verified in Step 3 via controlled test doubles for stock/task occupancy), blocks hard-deletion of any historically used or previously frozen Bin instructing the administrator to softly deactivate it instead to preserve audit history, and enforces an independent 200-active-Bin ceiling inside the Sandbox Warehouse without counting Sandbox Bins against the Custom Warehouse Free-tier 100-Bin cap (blocking further Sandbox additions at 200 with guidance to deactivate Bins or reset the Sandbox).
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 (US-05) — happy

> **Given** an authorized Warehouse Manager / Supervisor views an active Bin in the active warehouse
> **When** the Warehouse Manager / Supervisor places a Soft Freeze on an unfrozen Bin using a freeze Reason Code (`Damaged Rack / Safety Hazard`, `Quality / Contamination Hold`, `Inventory Discrepancy / Cycle Count`, `Blocked Access / Maintenance`, or `Other`; with `Short-Pick Discrepancy` reserved for downstream automatic freezes) or lifts an existing Soft Freeze using an unblock Reason Code (`Issue Resolved / Repaired`, `Count / Audit Verified`, `Freeze Placed in Error`, or `Other`), providing a mandatory explanation when `Other` is chosen (and an optional note for other codes)
> **Then** the system updates the Bin's Soft Freeze state, appends an immutable freeze history record containing actor, timestamp, action, Reason Code, and explanation/note, confirms the change, and displays a non-blocking readiness warning if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-11 (US-05) — error

> **Given** an authorized Warehouse Manager / Supervisor attempts to change a Bin's Soft Freeze state
> **When** the target Bin is inactive, the target Bin is already in the requested freeze state (freezing an already-frozen Bin or unblocking an already-unfrozen Bin), or the submitted Reason Code or required `Other` explanation is missing or blank
> **Then** the system blocks the action without appending a history record and explains in plain language that only active Bins can be frozen, the Bin is already in that state, or a valid Reason Code and non-empty explanation are required.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-12 (US-05) — authorization

> **Given** an active warehouse member whose current selected role in the warehouse is not Warehouse Manager / Supervisor (such as System Administrator or Picker / Storekeeper) attempts to freeze or unblock a Bin, or a member whose current selected role is not System Administrator attempts to create, edit, deactivate, or delete a Zone or Bin
> **When** the member submits the unauthorized action
> **Then** the system re-verifies the caller's active role and warehouse membership, denies the action in plain language, and leaves the Zone or Bin state unchanged.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `TopologyConfirmDialog` (`SCR-06`) in `src/modules/topology/presentation/topology-confirm-dialog.tsx` supporting all 4 confirmation modes, pending state, domain-invariant/quota/frozen/forbidden `ErrorAlert` blocks, and success callback with `zoneTypeReadinessWarning`.
- [ ] Implement `SoftFreezeDialog` (`SCR-07`) in `src/modules/topology/presentation/soft-freeze-dialog.tsx` supporting freeze (strictly 5 manual Reason Codes) and unblock (4 Reason Codes), dynamic mandatory `Other` note validation with live `500`-char counter, conflict/forbidden `ErrorAlert`, and success callback with `zoneTypeReadinessWarning`.
- [ ] Add component unit tests in `src/modules/topology/presentation/lifecycle-and-freeze-dialogs.test.tsx` verifying `short_pick_discrepancy` is absent from `SCR-07`, `Other` requires non-blank text, and all `SCR-06`/`SCR-07` error/loading/success states work.

## Edge cases

| Case | Behaviour |
|---|---|
| `SCR-07` user selects `other` and enters `"   "` (spaces only) | Inline validation blocks submission with `aria-invalid="true"` and required explanation message. |
| `SCR-06` hard-delete returns `409 topology.bin_has_history_use_deactivate` | Displays plain-language `ErrorAlert` instructing administrator to softly deactivate instead to preserve audit history. |
| `SCR-06` reactivate at Sandbox 200-Bin ceiling | Displays `ErrorAlert` with guidance to deactivate Bins or reset the Sandbox Warehouse. |

## Definition of Done

- [ ] `SCR-06` and `SCR-07` Client Islands implement every state declared in `screens.md` reusing `src/shared/ui/` primitives.
- [ ] Unit tests in `src/modules/topology/presentation/lifecycle-and-freeze-dialogs.test.tsx` pass.
- [ ] Every Hard Rule inlined above still holds (`short_pick_discrepancy` excluded from `SCR-07`, `>= 44px` buttons).
- [ ] `pnpm typecheck` and `pnpm lint` pass cleanly.
