---
id: T4
title: "Standardize 6 operational modules to UTC and clean Sandbox Reset copy"
layer: "app"
deps: ["T1"]
blocks: ["T9", "T10", "T12"]
acs: ["AC-07", "AC-08"]
files_hint:
  - "src/shared/db/schema/warehouses.ts"
  - "src/modules/inbound/"
  - "src/modules/inventory/"
  - "src/modules/outbound/"
  - "src/modules/audit/"
  - "src/modules/analytics/"
  - "src/modules/sandbox/"
  - "messages/uk/analytics.json"
  - "messages/en/analytics.json"
owner: "Nazarii Lesniak"
estimate: "L"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Standardize 6 operational modules to UTC and clean Sandbox Reset copy

## Place in the sequence

- **Blocked by:** T1 (Drop `warehouses.timezone` migration + `warehouses` CRUD) · **Blocks:** T9, T10, T12 · **Wave:** 2.
- **Lane:** Compile-coupled lane with T1 via `src/shared/db/schema/warehouses.ts`.

## Why (user story)

> **As an** Account Holder, Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** per-warehouse timezone removed completely (standardizing operational date cutoffs to UTC and cleaning demo-reset copy)
> **So that** all operational workflows evaluate calendar-day and batch-expiry boundaries deterministically with zero unused timezone configuration.
>
> — `spec.md §4, US-03, abridged` · full text: [spec.md](../spec.md)

This task removes every remaining `timezone` reference across `inbound`, `inventory`, `outbound`, `audit`, `analytics`, `sandbox`, and ~50 test fixtures, standardizes calendar-day and batch-expiry checks to UTC, and cleans `Sandbox Reset` copy in `messages/{uk,en}/analytics.json`.

## Inlined context

> **Chosen:** Option 1 (`ADR-0003`). Replace `AT TIME ZONE ${timezone}` and local-date helpers across `inbound`, `inventory`, `outbound`, `audit`, `analytics`, and `sandbox` with deterministic UTC helpers, display a UTC badge on daily analytics and expiry views, and keep general event timestamps formatted in browser-local time.
>
> — `adr/0003-drop-warehouses-timezone-and-standardize-utc.md §Decision outcome, ADR-0003, abridged` · full text: [ADR-0003](../adr/0003-drop-warehouses-timezone-and-standardize-utc.md)

> **Hard rule:** `0` orphaned timezone references across UI, domain, and schema; update Ukrainian Demo Reset copy to `"Відновлює базовий набір даних, зберігаючи сам склад, його назву та журнали перегляду залишків."` (and English equivalent removing "95-day" and "timezone").
>
> — `idea-brief.md §5 & spec.md §6, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code -> read [spec.md](../spec.md), [ADR-0003](../adr/0003-drop-warehouses-timezone-and-standardize-utc.md), [data-model-2026-12-29.md](../_audit/data-model-2026-12-29.md).

## Data delta

| Column | Type | Constraints | Change |
|---|---|---|---|
| `warehouses.timezone` | — | dropped in T1 | removed from all SQL queries (`AT TIME ZONE`) and repository lookups across 6 modules |

— `data-model.md §Entities, table warehouses, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `GET /api/v1/warehouses/{warehouseId}/inventory/stock` (`listInventoryStockBalances`) -> returns `utc_cutoff_date` (`YYYY-MM-DD` UTC).
- `POST /api/v1/warehouses/{warehouseId}/sandbox/reset` (`resetSandboxWarehouse`) -> re-seeds UTC baseline dates.

— `contracts/openapi.yaml, listInventoryStockBalances & resetSandboxWarehouse, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-08 — cross-context

> **Given** per-warehouse timezone configuration has been retired across the platform while operational workflows continue processing expiry-tracked stock, analytics, and floor confirmations
> **When** inbound receiving, inventory `FEFO / FIFO Allocation`, outbound picking, checking, packing, and shipping, cycle-count discrepancy expiry routing, analytical daily flow trends, or `Sandbox Warehouse` seeding evaluate calendar-day or batch-expiry cutoffs, OR when a floor worker opens an operational confirmation dialog outside Settings and `Danger Zone` (such as outbound, topology, catalog, inventory, or sandbox operational modals)
> **Then** all seven operational modules evaluate calendar-day boundaries and batch-expiry stock-safety cutoffs deterministically in UTC with zero reliance on a per-warehouse timezone setting (displaying a clear UTC indicator on daily analytics and expiry views while keeping general operational event timestamps formatted in the user's browser-local time), and all operational floor confirmation dialogs outside Settings and `Danger Zone` retain their explicit `Cancel` button alongside the close button for mobile bottom-sheet safety.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Replace timezone lookups with deterministic UTC date helpers in `src/modules/inbound/` (`batch-expiry-rules.ts`, `lookup-repository.ts`, `receiving-use-cases.ts`, `service.ts`)
- [ ] Replace timezone lookups with UTC in `src/modules/inventory/` (`fefo-fifo-selector.ts`, `analytics-queries.ts` `AT TIME ZONE 'UTC'`, `cross-module-adapters.ts`, `service.ts`)
- [ ] Replace timezone lookups with UTC in `src/modules/outbound/` (`picking.ts`, `checking.ts`, `packing-and-shipping.ts`, `short-pick.ts`, `supervisor-holds.ts`, `order-lifecycle.ts`, `cross-module-adapters.ts`, `service.ts`)
- [ ] Replace timezone lookups with UTC in `src/modules/audit/` (`adjustment-use-cases.ts`, `service.ts`)
- [ ] Replace timezone lookups with UTC in `src/modules/analytics/` (`calculations.ts`, `analytics-use-cases.ts`, `analytics-read-repository.ts`, `service.ts`, plus UTC badge on daily flow chart) and `src/modules/sandbox/` (`sandbox-use-cases.ts`, `sandbox-wipe-and-seed-repository.ts`, `service.ts`)
- [ ] Clean `Sandbox Reset` copy & update `Online`/`Offline` polling badge strings in `messages/{uk,en}/analytics.json`
- [ ] Update ~50 unit/integration test fixtures removing `timezone` and asserting UTC boundaries

## Edge cases

| Case | Behaviour |
|---|---|
| Batch `expiry_date` equals current UTC `YYYY-MM-DD` at 00:30 UTC (02:30 Kyiv) | Evaluated deterministically against UTC `YYYY-MM-DD` across receiving, FEFO allocation, picking, and audit |
| General event timestamps in ledger/audit tables | Continue formatting in browser-local time while daily analytics & expiry views display explicit `UTC` indicator |

## Definition of Done

- [ ] `grep` across `src/` and `messages/` finds `0` orphaned per-warehouse `timezone` references (excluding Drizzle `TIMESTAMPTZ` `withTimezone: true`)
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, and `pnpm test:integration` pass 100%
