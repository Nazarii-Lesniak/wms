# Epic — global-ux-shell-dashboards-labels

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** N/A (no schema changes) · **API:** [openapi.yaml](../contracts/openapi.yaml) · **Screens:** [screens.md](../screens.md) · **ADRs:** [adr/](../adr/)

## Goal

Standardize global form, filter, modal, confirmation, table-action, and browser-local timestamp ergonomics across the bilingual (`uk`/`en`) RackLoop WMS workspace; align the Workspace Shell and upgrade the `Active Task/Cart Banner` to localized multi-role recovery; transform the Operational Overview into an action-ready dashboard for all nine operational roles while enforcing `Inventory Auditor` blind-count secrecy; and rebuild Barcode Label Printing into a wide two-column layout with deterministic zero-selected handling and direct print.

## Scope

- **In:** `src/shared/ui/` (including new `LocalTimestamp`), `src/shared/labels/`, `src/instrumentation.ts`, `src/modules/warehouses/`, `src/modules/analytics/`, `src/app/api/w/[warehouseId]/analytics/overview/*`, `src/app/globals.css`, `messages/{uk,en}/`, `docs/design-system.md`, and `tests/e2e/`.
- **Out:** Database schema migrations and operational module screen rewrites (Step 15 `operational-modules-ux-schema-rbac`), Demo Warehouse seed overhaul (Step 16 `sandbox-ukrainian-clean-seed`), restoring `warehouses.timezone`, or altering core ACID inventory invariants / Free-tier quotas.

## Task map

```mermaid
flowchart LR
    T1["T1 ui: shared primitives & LocalTimestamp"] --> T5["T5 ui: aligned shell & multi-role banner"]
    T1 --> T7["T7 ui: 9-role Overview dashboards"]
    T1 --> T8["T8 ui: 2-col LabelPrintDialog"]
    T2["T2 ui: ConfirmDialog pre-check & autofocus"] --> T9["T9 tests: parity, secrecy & E2E"]
    T3["T3 wiring: ActiveWorkProviderPort array"] --> T5
    T4["T4 app: Overview queues & instant scan"] --> T7
    T6["T6 ui: Warehouse Settings switch & quota"] --> T9
    T5 --> T9
    T7 --> T9
    T8 --> T9
```

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | Add LocalTimestamp and standardize shared form, filter, modal, and table primitives | ui | — | `LocalTimestamp` added/registered; `FilterBar`, `SelectField`, `TextField`, `TextAreaField`, `FormDialog`, `DataTable`, scrollbars upgraded & unit-tested |
| T2 | Upgrade ConfirmDialog with permanent-delete autofocus and pre-check blocker support | ui | — | Operational permanent-delete autofocuses `Cancel` with red icon + blocker banner + `Deactivate instead`; Step 13 `hideCancel` preserved; unit tests pass |
| T3 | Refactor ActiveWorkProviderPort to structured ActiveWorkItem[] and wire task + cart lookup | wiring | — | Port returns `readonly ActiveWorkItem[]` joining bin/order + checking virtual cart in one tx; zero raw English strings in `instrumentation.ts`; unit tests pass |
| T4 | Extend Operational Overview projections and add role-gated instant-scan lookup | app | — | `getOperationalOverview` returns `shiftActivity`, `nextOrders` (limit 5), `completedTodayCount`, blind-redacted `auditor`; `POST .../overview/scan` works & passes integration tests |
| T5 | Align Workspace Shell header/sidebar and upgrade localized multi-role ActiveCartBanner | ui | T1, T3 | Logo height = Header height, warehouse name left, centered wider Command Palette, active highlight, localized 1-role/multi-role banner chips; unit tests pass |
| T6 | Preserve /settings on warehouse switch and enforce Settings metadata/quota UX | ui | — | Switching warehouse keeps `/w/[id]/settings`; metadata edit `system_administrator`-only; `+ Create warehouse` available by account quota; tests pass |
| T7 | Rebuild Operational Overview dashboards for all 9 roles and remove 9s copy | ui | T1, T4 | Zero `9s` copy; `Online (updated just now)` + `↻`; clickable funnels/6 KPIs/shift activity; instant scan + top-5 queue; blind-redacted Auditor; unit tests pass |
| T8 | Rebuild LabelPrintDialog, SVG preview, and PDF layout into 820px 2-column print tool | ui | T1 | 820px 2-col layout, deterministic 0-selected vs pre-selected 1, fixed code/name/barcode text in preview & PDF, `#FFFFFF` Download PDF + Print, 50-label cap; tests pass |
| T9 | Run bilingual parity, WCAG contrast, integration secrecy/scan, and desktop/mobile E2E verification | tests | T1..T8 | Zero `9s`/`UTC` leaks, `messages-parity`, WCAG contrast, polling idle-pause, integration secrecy/scan, and desktop+mobile Playwright E2E all green |

## Risks / Hard rules

- **Zero DB migrations in Step 14:** `warehouses.timezone` stays retired; all server/DB timestamps remain `UTC` (`spec.md §3`, `ADR-0003`).
- **Inventory Auditor blind-count secrecy:** Expected stock quantities, SKU lists, pending Discrepancy Adjustment counts, and Short-Pick hints must never be returned to `inventory_auditor` (`spec.md §5 AC-10`, `ADR-0002`).
- **Backward-compatible shared primitives:** Changes in `src/shared/ui/` must not break existing tests across the 11 domain modules (`sad.md §11`).
- **Idle & visibility polling safety:** Preserve `90 s` idle pause and hidden-tab pause (`0` background requests while idle/hidden) to protect Neon Free's 100 CU-hrs/mo ceiling (`spec.md §6`).
