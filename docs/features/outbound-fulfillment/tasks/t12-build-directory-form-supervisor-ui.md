---
id: T12
title: "Build Outbound Orders Directory (SCR-01), Create/Edit (SCR-02), and Supervisor Dialog (SCR-09)"
layer: "ui"
deps: ["T3", "T10", "T11"]
blocks: ["T16"]
acs: ["AC-01", "AC-02", "AC-03", "AC-08", "AC-14", "AC-15"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/outbound/page.tsx"
  - "src/modules/outbound/presentation/outbound-orders-directory.tsx"
  - "src/modules/outbound/presentation/outbound-order-form-dialog.tsx"
  - "src/modules/outbound/presentation/supervisor-exception-dialog.tsx"
  - "messages/uk.json"
  - "messages/en.json"
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T12 — Build Outbound Orders Directory (SCR-01), Create/Edit (SCR-02), and Supervisor Dialog (SCR-09)

## Place in the sequence

- **Blocked by:** `T3 — Shared parcel labels`, `T10 — Wiring`, `T11 — Ports` · **Blocks:** `T16 — Concurrency & E2E tests` · **Wave:** 5 (parallel with `T13`, `T14`, `T15`).
- **Lane:** owns `outbound/page.tsx`, `SCR-01`/`SCR-02`/`SCR-09` components, and `messages/{uk,en}.json` outbound copy.

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to create a `New` `Outbound Order` for an active `Partner` (`customer` or `both`) with one or more `SKU` lines, edit or delete it while in `New`, run all-or-nothing 100% `FEFO / FIFO Allocation` (`New -> Allocated`), or cancel a pre-pick order releasing allocations immediately
> **So that** customer orders enter floor execution only when full sellable stock is reserved and pre-pick cancellations free shelf inventory cleanly.
>
> — `spec.md §4, US-01, abridged` · full text: [spec.md](../spec.md)

This task builds the localized RSC page and Client Components for `SCR-01` (directory + idle/visibility-gated polling), `SCR-02` (Create/Edit `FormDialog`), and `SCR-09` (5-mode Supervisor `FormDialog`), plus bilingual `uk`/`en` messages.

## Inlined context

> `SCR-01`: states `default`, `loading`, `empty`, `validation` (`INSUFFICIENT_STOCK` per-SKU deficits), `error` (`401`/`403`/`404`/`409`/`429`), `success`, `polling-paused` (`useIdleVisibilityGate(90_000)`). Reuses `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `DataTable`, `StatusBadge`, `PageSkeleton`, `EmptyState`, `ErrorAlert`, `ConfirmDialog`, `Toast`, `Button`.
> `SCR-02`: `FormDialog` (modal `>=768px` / bottom-sheet `<768px`) with `TextField`, `SelectField`, `TextAreaField`, `ErrorAlert`, `Button`.
> `SCR-09`: single mode-switched `FormDialog` supporting 5 modes (`checker_discrepancy` with Tier-1 preselected `Quarantine` `Bin`, `supervisor_hold`, `post_pick_cancel`, `reclaim_pick` two-mode, `reassign_cart_putback` with mandatory `CheckboxField`).
>
> — `screens.md §Screens, SCR-01, SCR-02 & SCR-09, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `responsive-both` (`< 768px` stacked cards & `>= 44px` touch targets, `CLS <= 0.1`); zero `use cache`; 0 background polling requests when tab hidden or idle `> 90s`; `uk` default + `en` copy.
>
> — `docs/design-system.md & spec.md §6, abridged` · full text: [design-system.md](../../../design-system.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Calls `listOutboundOrders`, `createOutboundOrder`, `updateNewOutboundOrder`, `deleteNewOutboundOrder`, `allocateOutboundOrder`, `cancelOutboundOrder`, `setOutboundOrderVip`, `resolveOutboundSupervisorHold`, `reclaimOutboundTask`, `reassignCartPutbackTask`, and `getOrderParcelLabelMetadata` (`SCR-07` re-print).

— `contracts/openapi.yaml, US-01/US-02/US-08 operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 — happy
> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse with an active customer Partner (tagged `customer` or `both`) and active catalog SKU items with sufficient `Available Stock` in active unfrozen `Storage` Bin locations
> **When** the WMS Operator / Dispatcher creates a `New` `Outbound Order` with one or more SKU lines (specified in integer `Base UoM` or valid active `SKU Packaging` multiples), edits or removes it while in `New`, executes all-or-nothing 100% `FEFO / FIFO Allocation` (`New` to `Allocated`), or cancels a pre-pick order (`New` or `Allocated` to `Cancelled`)
> **Then** the system persists the `Outbound Order` within that warehouse, reserves 100% of every line's requested quantity through the single-owner inventory boundary bound explicitly to that order, spawns one open single-order picking task in the shared queue upon `Allocated`, and on pre-pick cancellation atomically releases all shelf allocations back to `Available Stock` without spawning any `Putback Task`.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-14 — happy
> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses the `Outbound Order` directory or picking and `Putback Task` queues on mobile or desktop
> **When** the member browses, searches, or filters by status, Partner, SKU, VIP priority, `Short-Shipped` flag, discrepancy hold, or assignee
> **Then** the system displays only records belonging to the active warehouse in `uk` (default) or `en`, maintains full desktop and mobile parity, and pauses periodic queue auto-refresh whenever the browser tab is hidden or the user is idle for more than 90 seconds.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add localized `outbound` namespace keys to `messages/uk.json` and `messages/en.json`.
- [ ] Build RSC page `src/app/[locale]/w/[warehouseId]/outbound/page.tsx` (`force-dynamic`).
- [ ] Build `outbound-orders-directory.tsx` (`SCR-01`) with `useIdleVisibilityGate(90_000)` + TanStack Query, role-gated row actions, and `SCR-07` `Packed` re-print launch.
- [ ] Build `outbound-order-form-dialog.tsx` (`SCR-02`) using `react-hook-form` + Zod 4.
- [ ] Build `supervisor-exception-dialog.tsx` (`SCR-09`) supporting all 5 modes.
- [ ] Add Vitest component tests covering all declared `SCR-01`/`SCR-02`/`SCR-09` states.

## Edge cases

| Case | Behaviour |
|---|---|
| `allocateOutboundOrder` returns `INSUFFICIENT_STOCK` | Renders `ErrorAlert` listing exact per-SKU requested vs available shortfall while keeping order `New` |
| `SCR-09` `reassign_cart_putback` with unchecked handoff | Blocks submit inline with `CheckboxField` `aria-invalid` |
| Tab hidden or idle `> 90s` | Polling indicator switches to paused; `0` network requests fired |

## Definition of Done

- [ ] Component tests pass for `SCR-01`, `SCR-02`, and `SCR-09` across desktop & mobile states
- [ ] Zero raw internal error codes shown; `uk` and `en` keys complete
- [ ] `pnpm typecheck` and `pnpm lint` clean
