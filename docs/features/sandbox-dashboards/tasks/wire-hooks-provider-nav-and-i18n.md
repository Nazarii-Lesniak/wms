---
id: T14
title: "Wire instrumentation.ts hook, lifted PollingQueryProvider, nav access, and bilingual copy keys"
layer: "wiring"
deps: ["T6", "T12"]
blocks: ["T16", "T17", "T18", "T19", "T20"]
acs: ["AC-08", "AC-16", "AC-19", "AC-20"]
files_hint: ["src/instrumentation.ts", "src/app/[locale]/w/[warehouseId]/layout.tsx", "src/modules/warehouses/domain/roles.ts", "src/modules/warehouses/presentation/module-access.ts", "messages/uk.json", "messages/en.json"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T14 — Wire `instrumentation.ts` hook, lifted `PollingQueryProvider`, nav access, and bilingual copy keys

## Place in the sequence

- **Blocked by:** T6 — Extend audit balance-view logger, T12 — Implement analytics use-cases · **Blocks:** T16–T19 UI tasks and T20 tests · **Wave:** 6 (runs in parallel with T13 and T15).
- **Lane:** Own lane (single owner for `messages/uk.json`, `messages/en.json`, `layout.tsx`, and `src/instrumentation.ts`, keeping `T16`–`T19` free of copy-file conflicts).

## Why (user story)

> **As an** Account Holder, Inventory Auditor, or Warehouse Manager / Supervisor
> **I want** non-members hidden from warehouse metrics, non-management roles blocked from the Analytical Dashboard, non-redacted balance views logged accurately when management loads stock-bearing dashboards, and prior role dashboard state cleared immediately upon switching roles
> **So that** tenant isolation, role boundaries, and blind-count integrity hold end-to-end across direct navigation and `Role Switcher` transitions.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task connects the 10-minute deduplicated balance-view hook in `src/instrumentation.ts`, lifts `<PollingQueryProvider>` above `<WorkspaceShellClient>` so role/warehouse switches can call `queryClient.clear()`, unlocks `"analytics"` navigation for management roles, and drafts the bilingual `uk`/`en` translation keys.

## Inlined context

> Lift `<PollingQueryProvider>` above `<WorkspaceShellClient>` so role and warehouse switches immediately execute `queryClient.clear()` (preventing `Inventory Auditor` metric flash per `AC-20`).
>
> — `sad.md §4, Strategic choice 2, abridged` · full text: [sad.md](../sad.md)

> Remove `"analytics"` from `UPCOMING_MODULE_SEGMENTS` and flip `availableInStep2` during `sdd:implement`.
>
> — `screens.md §SCR-07, Routes / entry, verbatim` · full text: [screens.md](../screens.md)

> **Hard rule:** Meaningful UI copy in `messages/uk.json` (default) and `messages/en.json` requires owner approval before finalizing UI tasks (`spec.md` §8 #1). Register `setAnalyticsBalanceViewLogger` via `src/instrumentation.ts` (`ADR-0005`).
>
> — `AGENTS.md & spec.md §8 #1 & ADR-0005, abridged` · full text: [ADR-0005](../adr/0005-enforce-server-side-auditor-redaction-and-deduped-balance-view-hook.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [screens.md](../screens.md) · [ADR-0002](../adr/0002-use-hybrid-rsc-tanstack-query-and-zero-dep-svg-charts.md) · [ADR-0005](../adr/0005-enforce-server-side-auditor-redaction-and-deduped-balance-view-hook.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — composition/wiring only.

## Acceptance criteria

### AC-08 — happy path

> **Given** a member holds active role `Warehouse Manager / Supervisor` or `System Administrator` in a warehouse
> **When** the member opens Operational Overview
> **Then** the system shows live active task counts grouped by task type and status, `ASN` and `Outbound Order` document progress counts, stocked active `SKU` and `Bin` summary counts, frozen `Bin` count (including `Short-Pick` freeze counts and reasons), outbound shortage alerts, pending `Discrepancy Adjustment` count, a `Sandbox Warehouse` age notice once the most recent seed exceeds the fixed system age threshold (default 14 days, showing the `Sandbox Reset` shortcut strictly to the `Warehouse Owner` while viewing as `Warehouse Manager / Supervisor` or `System Administrator`—never cluttering floor or `Inventory Auditor` views), and quick actions strictly limited to commands the active role is permitted to run (so `System Administrator` does not see supervisor-only approval, freeze, or campaign launch actions, and `Warehouse Manager / Supervisor` does not see admin-only staff or settings actions).
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-16 — happy path

> **Given** a warehouse has external supplier receipts, customer dispatches, `Quarantine` supplier returns, internal moves, putaways, picks, putbacks, and same-`Bin` quality conversions across the selected period
> **When** an authorized `Warehouse Manager / Supervisor` or `System Administrator` loads the Analytical Dashboard, changes filters, or presses manual refresh
> **Then** the system displays inbound-versus-outbound movement trends strictly within the selected single `Base UoM` family (matching `ABC Classification` so incompatible units are never summed together) in daily calendar buckets in the warehouse's configured time zone—including zero-activity days and the current partial day as a continuous axis—counting only external supplier receipts as inbound (excluding opening-balance seeds) and customer dispatches as outbound, reporting `Return to Supplier` outflows from `Quarantine` as a separate counter or series (never netted from inbound or merged into customer dispatches), excluding internal transfers and same-`Bin` quality conversions, and updating only on visit, filter change, or manual refresh with no automatic 9-second background polling.
>
> — `spec.md §5, AC-16, verbatim` · full text: [spec.md](../spec.md)

### AC-19 — authorization

> **Given** an actor holds active role `Inventory Auditor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, or `Loader / Shipper`—or is an `Account Holder` with no active membership in the target warehouse
> **When** the actor navigates directly to the Analytical Dashboard or requests its underlying metrics
> **Then** the system denies access to non-management members with a clear role-restriction explanation and hides the warehouse's existence from non-members without leaking any count, `SKU`, or metadata.
>
> — `spec.md §5, AC-19, verbatim` · full text: [spec.md](../spec.md)

### AC-20 — cross-context

> **Given** a `Warehouse Manager / Supervisor` or `System Administrator` views balance-bearing Operational Overview or Analytical Dashboard data and subsequently switches active role to `Inventory Auditor` via `Role Switcher`
> **When** the role transition completes and the actor later views Operational Overview or submits a `Blind Recount Task` within the existing 24-hour audit lookback window
> **Then** the system immediately clears cached dashboard data from the previous role so manager metrics never flash inside the `Inventory Auditor` view, logs non-redacted balance views exclusively for `Warehouse Manager / Supervisor` and `System Administrator` (deduplicated to at most one recorded view per actor and warehouse every 10 minutes during automatic Overview refreshes, and never logged for `Inventory Auditor` or other floor roles), and preserves the earlier non-redacted balance-view timestamp so the submitted blind count carries the *"expected stock may have been viewed"* notice for supervisor review.
>
> — `spec.md §5, AC-20, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Register `setAnalyticsBalanceViewLogger` in `src/instrumentation.ts` calling `recordManagementDashboardBalanceView` (`minIntervalMinutes: 10`).
- [ ] Lift `<PollingQueryProvider>` above `<WorkspaceShellClient>` in `src/app/[locale]/w/[warehouseId]/layout.tsx` and pass `isSandbox` / `sandboxSeededAt` props onto `WorkspaceShellClient` / `accessibleWarehouses`.
- [ ] Remove `"analytics"` from `UPCOMING_MODULE_SEGMENTS` (`src/modules/warehouses/presentation/module-access.ts`) and set `availableInStep2: true` on `analytics` in `src/modules/warehouses/domain/roles.ts` (update `module-access.test.ts` / `roles.test.ts`).
- [ ] Draft all `sandbox.*`, `overview.*`, `analytics.*`, and `errors.reasons.*` keys in `messages/uk.json` and `messages/en.json` with 100% key parity and obtain owner copy approval (`spec.md` §8 #1).

## Edge cases

| Case | Behaviour |
|---|---|
| Missing key between `messages/uk.json` and `messages/en.json` | Key-parity test fails before commit. |
| `WorkspaceShellClient` rendered inside existing unit tests | Confirm existing tests still pass once `<PollingQueryProvider>` wraps `<WorkspaceShellClient>`. |

## Definition of Done

- [ ] `setAnalyticsBalanceViewLogger` wired in `src/instrumentation.ts`.
- [ ] `<PollingQueryProvider>` wraps `<WorkspaceShellClient>` in `layout.tsx`.
- [ ] `"analytics"` removed from `UPCOMING_MODULE_SEGMENTS` and visible exclusively to `system_administrator` and `warehouse_manager`.
- [ ] `messages/uk.json` and `messages/en.json` pass 100% key-parity check (owner approved copy).
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
