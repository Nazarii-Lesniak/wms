---
id: T18
title: "Build SCR-04 Operational Overview UI with 9 s / 90 s idle-gated polling"
layer: "ui"
deps: ["T13", "T14", "T15"]
blocks: ["T20"]
acs: ["AC-08", "AC-09", "AC-10", "AC-11", "AC-20"]
files_hint: ["src/modules/analytics/presentation/overview", "src/modules/analytics/index.ts", "src/app/[locale]/w/[warehouseId]/page.tsx"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T18 — Build `SCR-04` Operational Overview UI with 9 s / 90 s idle-gated polling

## Place in the sequence

- **Blocked by:** T13 — Add Route Handlers, T14 — Wire hooks, lifted provider, nav access, and i18n, T15 — Build shared KPI and SVG chart primitives · **Blocks:** T20 — Verify integration, benchmark, and E2E · **Wave:** 7 (parallel with T16; serialized with T19 on `src/modules/analytics/index.ts`).
- **Lane:** Shares `src/modules/analytics/index.ts` with T19 (serialized because `src/app/` cannot deep-import `@/modules/*/*`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** the warehouse home screen to display role-appropriate live queues, document progress, active work status, and quick actions that refresh automatically only while I actively view the tab—while strictly hiding expected stock balances and variance hints from `Inventory Auditor`
> **So that** I can spot bottlenecks and resume work immediately on mobile or desktop without draining idle compute resources or compromising blind cycle counts.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task replaces the static placeholder in `src/app/[locale]/w/[warehouseId]/page.tsx` with the role-adapted `SCR-04` Operational Overview client powered by `useIdleVisibilityGate` (`9_000 ms` / `90_000 ms`), `MetricCard`, and owner-only Sandbox age-nudge trigger (`ageDays > 14`).

## Inlined context

> `SCR-04` — Operational Overview (`/[locale]/w/[warehouseId]`, `9_000 ms` / `90_000 ms` `useIdleVisibilityGate`): states `default-management`, `default-floor` (6 roles), `default-auditor` (strictly redacted recount queue, zero `sandboxAgeNotice`), `loading` (`PageSkeleton`, `CLS <= 0.1`), `empty`, `error` (`401`, `404`, retry), `polling-paused`. Uses `NEW: MetricCard`.
>
> — `screens.md §SCR-04, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Key TanStack Query cache by `["analytics", "overview", warehouseId, activeRole]`; pause polling completely when tab is hidden or idle `> 90 s` (`AC-11`); check numeric `response.status`; show `Sandbox Reset` age-nudge CTA strictly when `isSandbox && isOwner && ageDays > 14` inside `viewKind: "management"`.
>
> — `adr/0002-use-hybrid-rsc-tanstack-query-and-zero-dep-svg-charts.md & screens.md §SCR-04, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes `GET /api/w/{warehouseId}/analytics/overview` (`getOperationalOverview`) returning `viewKind: "management" | "floor" | "auditor"`.

— `contracts/openapi.yaml, operationId getOperationalOverview, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-08 — happy path

> **Given** a member holds active role `Warehouse Manager / Supervisor` or `System Administrator` in a warehouse
> **When** the member opens Operational Overview
> **Then** the system shows live active task counts grouped by task type and status, `ASN` and `Outbound Order` document progress counts, stocked active `SKU` and `Bin` summary counts, frozen `Bin` count (including `Short-Pick` freeze counts and reasons), outbound shortage alerts, pending `Discrepancy Adjustment` count, a `Sandbox Warehouse` age notice once the most recent seed exceeds the fixed system age threshold (default 14 days, showing the `Sandbox Reset` shortcut strictly to the `Warehouse Owner` while viewing as `Warehouse Manager / Supervisor` or `System Administrator`—never cluttering floor or `Inventory Auditor` views), and quick actions strictly limited to commands the active role is permitted to run (so `System Administrator` does not see supervisor-only approval, freeze, or campaign launch actions, and `Warehouse Manager / Supervisor` does not see admin-only staff or settings actions).
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — happy path

> **Given** a member holds active floor or operator role `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, or `Loader / Shipper`
> **When** the member opens Operational Overview on mobile or desktop
> **Then** the system omits restricted management stock metrics server-side (not merely hiding them in the interface) and returns only each role's actionable queue counts, their current active assigned task or virtual cart status matching the `Active Task/Cart Banner`, and direct shortcuts to resume work: `WMS Operator / Dispatcher` (`Draft`/`Expected`/`Discrepancy` `ASN`s, `New`/`Allocated` `Outbound Order`s, unassigned tasks), `Receiver` (`Expected`/`In Receiving` `ASN`s, dock tasks), `Picker / Storekeeper` (open `Putaway Task`s, `Putback Task`s, pick tasks, `Needs Target Bin` count), `Checker` (`Picked` orders awaiting verification), `Packer` (`Checked` orders awaiting packing), and `Loader / Shipper` (`Packed` orders awaiting loading and dispatch).
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — domain invariant

> **Given** a member holds active role `Inventory Auditor`
> **When** the member opens Operational Overview
> **Then** the system enforces blind-count secrecy by hiding expected stock balances, `SKU` lists, pending `Discrepancy Adjustment` counts, `Short-Pick` freeze counts or reasons, and outbound shortage alerts, displaying only generic personal `Blind Recount Task` queue counts and active recount status.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — happy path

> **Given** a member has Operational Overview open in a browser tab
> **When** the tab remains visible with recent user activity versus becomes hidden or sits idle past 90 seconds
> **Then** the system refreshes operational summary data every 9 seconds while visible and active, pauses automatic refreshes once hidden or idle past 90 seconds, and resumes cleanly upon returning to the tab or interacting again.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-20 — cross-context

> **Given** a `Warehouse Manager / Supervisor` or `System Administrator` views balance-bearing Operational Overview or Analytical Dashboard data and subsequently switches active role to `Inventory Auditor` via `Role Switcher`
> **When** the role transition completes and the actor later views Operational Overview or submits a `Blind Recount Task` within the existing 24-hour audit lookback window
> **Then** the system immediately clears cached dashboard data from the previous role so manager metrics never flash inside the `Inventory Auditor` view, logs non-redacted balance views exclusively for `Warehouse Manager / Supervisor` and `System Administrator` (deduplicated to at most one recorded view per actor and warehouse every 10 minutes during automatic Overview refreshes, and never logged for `Inventory Auditor` or other floor roles), and preserves the earlier non-redacted balance-view timestamp so the submitted blind count carries the *"expected stock may have been viewed"* notice for supervisor review.
>
> — `spec.md §5, AC-20, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `src/modules/analytics/presentation/overview/operational-overview-client.tsx` (dispatches `management`, `floor` for 6 roles, `auditor` views; uses `useIdleVisibilityGate` `9_000`/`90_000`, `MetricCard`, `StatusBadge`, `ErrorAlert`, `EmptyState`, `PageSkeleton`, `Toast`; renders `SandboxResetDialog` from `@/modules/sandbox` on owner age-nudge click).
- [ ] Export `OperationalOverviewClient` from `src/modules/analytics/index.ts`.
- [ ] Replace `src/app/[locale]/w/[warehouseId]/page.tsx` with thin RSC loader calling `getOperationalOverview` and rendering `<OperationalOverviewClient>`.
- [ ] Add unit tests verifying polling pause when hidden/idle `> 90 s`, clean resume, and `auditor` view rendering zero management fields.

## Edge cases

| Case | Behaviour |
|---|---|
| `activeRole` switches to `inventory_auditor` | Renders `PageSkeleton` while refetching `auditor` DTO (never shows stale manager metrics). |
| Tab hidden or idle `> 90 s` | `refetchInterval` returns `false`; `StatusBadge` shows `Paused` state. |
| Zero open tasks/documents in role queue | Renders `EmptyState` with primary shortcut. |

## Definition of Done

- [ ] `SCR-04` implements all 8 states from `screens.md` on `375px` mobile and `>= 1024px` desktop (`>= 44 px` touch targets, `CLS <= 0.1`).
- [ ] Polling unit tests confirm 9 s active refresh, 0 requests when hidden/idle `> 90 s`, and clean resume.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
