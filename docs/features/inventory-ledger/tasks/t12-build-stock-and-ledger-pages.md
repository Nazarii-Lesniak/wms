---
id: T12
title: "Build Inventory Stock & Reconciliation page (SCR-01) and Stock Ledger History page (SCR-02)"
layer: "ui"
deps: ["T10", "T11"]
blocks: ["T16"]
acs: ["AC-09", "AC-10", "AC-11"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/inventory/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/inventory/loading.tsx"
  - "src/app/[locale]/w/[warehouseId]/inventory/ledger/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/inventory/ledger/loading.tsx"
  - "src/modules/inventory/presentation/stock-list-client.tsx"
  - "src/modules/inventory/presentation/ledger-list-client.tsx"
  - "src/modules/inventory/presentation/inventory-pages.test.tsx"
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T12 — Build Inventory Stock & Reconciliation page (SCR-01) and Stock Ledger History page (SCR-02)

## Place in the sequence

- **Blocked by:** T10 — Wire sibling hooks, T11 — Implement Server Actions & i18n · **Blocks:** T16 — Add Playwright E2E tests · **Wave:** 5 (parallel with T13, T14).
- **Lane:** Own lane (`app/.../inventory/**` + `stock-list-client.tsx`, `ledger-list-client.tsx`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, filter, and search live `Stock Quant` balances (on-hand, allocated, available, expected, and quality status) by `Bin`, `SKU`, `Batch`, `Zone`, or quality status and inspect the immutable `Stock Ledger` history across physical `Bin` and `Virtual Location` movements on mobile and desktop
> **So that** every warehouse role has real-time, verifiable stock visibility and full traceability from receipt to shipment or adjustment.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task delivers `SCR-01` (Stock Quant & Reconciliation view) and `SCR-02` (Stock Ledger History view) as `force-dynamic` RSC pages with responsive Client Islands composing `docs/design-system.md` primitives.

## Inlined context

> **SCR-01 states:** `default`, `unplaced-alert`, `loading`, `empty`, `error`, `success` — composes `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `StatusBadge`, `DataTable`, `ErrorAlert`, `PageSkeleton`, `EmptyState`, `Button`, `Toast`.
> **SCR-02 states:** `default`, `loading`, `empty`, `error` — composes `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `StatusBadge`, `DataTable`, `ErrorAlert`, `PageSkeleton`, `EmptyState`, `Button`.
>
> — `screens.md §Screens, SCR-01 & SCR-02, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `force-dynamic` RSC (zero `use cache` on `warehouse_id` reads); `src/app/` never imports `drizzle-orm` or `@/shared/db/*`; mobile `< 768px` targets `>= 44px` and `CLS <= 0.1` (`AGENTS.md`, `spec.md` §6).
>
> — `sad.md §4 & §10, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [docs/design-system.md](../../../design-system.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Reads `listStockQuants` (`reconciliation`, `unplacedCommitmentsCount`, `items`, cursor `<= 100`) and `listStockLedgerEntries` (`boundaryTotals`, `items`, cursor `<= 100`).

— `contracts/openapi.yaml, listStockQuants & listStockLedgerEntries, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-10 (US-06) — happy
> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses the inventory stock and ledger views on mobile or desktop
> **When** the member browses, searches, or filters Stock Quant balances (on-hand, allocated, available, expected, and Quality Status: `good`, `defect`, or `quarantine`) by SKU, Batch, Zone, Bin, or Quality Status or inspects the Stock Ledger audit log (including Virtual Location endpoints such as `cart_user_<id>`, `external_supplier`, `shipped`, and `lost_and_found`)
> **Then** the system displays only records belonging to the active warehouse, renders localized labels (`uk` default, `en`), and exposes zero-sum reconciliation totals confirming that physical `Bin` and `cart_user_<id>` `Stock Quant` on-hand balances equal net `Stock Ledger` inflows minus outflows across all endpoints (with `external_supplier`, `shipped`, and `lost_and_found` summarized as signed ledger-aggregated boundary offsets rather than `Stock Quant` rows).
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Create `src/app/[locale]/w/[warehouseId]/inventory/page.tsx` and `loading.tsx` (`SCR-01` `force-dynamic` + `PageSkeleton`)
- [ ] Create `src/app/[locale]/w/[warehouseId]/inventory/ledger/page.tsx` and `loading.tsx` (`SCR-02` `force-dynamic` + `PageSkeleton`)
- [ ] Implement `stock-list-client.tsx` (reconciliation bar, `unplaced-alert` banner, `FilterBar`, `DataTable` with `tabular-nums`, role-gated action triggers, cursor pagination)
- [ ] Implement `ledger-list-client.tsx` (boundary net offsets summary, `FilterBar`, `DataTable`, cursor pagination)
- [ ] Write component tests in `inventory-pages.test.tsx`

## Edge cases

| Case | Expected behaviour |
|---|---|
| `unplacedCommitmentsCount > 0` after `Soft Freeze` | Renders `ErrorAlert` `unplaced-alert` banner on `SCR-01` (`AC-09`, `screens.md`). |
| Non-member accesses `/w/[warehouseId]/inventory` | Workspace guard returns hide-existence `Not Found` (`AC-11`). |
