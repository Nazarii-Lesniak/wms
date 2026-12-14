---
id: T13
title: "Build Manual Move (SCR-03), Lost & Found Adjustment (SCR-04), and FEFO Preview (SCR-08) dialogs"
layer: "ui"
deps: ["T11"]
blocks: ["T16"]
acs: ["AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-11"]
files_hint:
  - "src/modules/inventory/presentation/manual-move-dialog.tsx"
  - "src/modules/inventory/presentation/lost-and-found-dialog.tsx"
  - "src/modules/inventory/presentation/fefo-preview-drawer.tsx"
  - "src/modules/inventory/presentation/inventory-dialogs.test.tsx"
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T13 — Build Manual Move (SCR-03), Lost & Found Adjustment (SCR-04), and FEFO Preview (SCR-08) dialogs

## Place in the sequence

- **Blocked by:** T11 — Implement Inventory Zod schemas, error mapping, Server Actions, and uk/en i18n catalog · **Blocks:** T16 — Add Playwright E2E tests · **Wave:** 5 (parallel with T12, T14).
- **Lane:** Own lane (`manual-move-dialog.tsx`, `lost-and-found-dialog.tsx`, `fefo-preview-drawer.tsx`).

## Why (user story)

> **As a** Picker / Storekeeper
> **I want** to move physical stock in integer `Base UoM` (or valid `SKU Packaging` multiples) between active, unfrozen physical `Bin` locations—transferring `Available Stock` first and, when needed, unheld `allocated` stock together with its reservation—subject to `Quarantine`, `static`-bin, and metric capacity rules on mobile or desktop
> **So that** rack consolidation, replenishment, and quarantine isolation work smoothly on the warehouse floor without stranding active outbound picks or overloading shelves.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task builds the three stock-operation modal/drawer Client Islands (`SCR-03`, `SCR-04`, `SCR-08`) composing `docs/design-system.md` primitives.

## Inlined context

> **SCR-03 states:** `default`, `loading`, `validation`, `error`, `success` (`FormDialog`, `TextField`, `SelectField`, `ErrorAlert`, `Button`, `Toast`).
> **SCR-04 states:** `default`, `loading`, `validation`, `error`, `success` (`FormDialog`, `SelectField`, `TextField`, `TextAreaField`, `ErrorAlert`, `Button`, `Toast`).
> **SCR-08 states:** `default`, `loading`, `empty` (partial 0 units), `validation`, `error` (`all_or_nothing` shortfall), `success` (`FormDialog`, `SelectField`, `TextField`, `Button`, `DataTable`, `StatusBadge`, `PageSkeleton`, `EmptyState`, `ErrorAlert`).
>
> — `screens.md §Screens, SCR-03, SCR-04 & SCR-08, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `SCR-08` is strictly read-only in Step 5 — zero execute or release buttons (`screens.md`, `spec.md` §3).
>
> — `screens.md §Screens, SCR-08, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [docs/design-system.md](../../../design-system.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Calls Server Actions `createManualStockMove`, `createLostAndFoundAdjustment`, and `previewFefoFifoAllocation` (`contracts/openapi.yaml`).

— `contracts/openapi.yaml, createManualStockMove / createLostAndFoundAdjustment / previewFefoFifoAllocation, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-03 (US-02) — happy
> **Given** an authorized Warehouse Manager / Supervisor is working in an active warehouse with an active, unfrozen physical Bin and an active SKU (and Batch when the SKU tracks batches)
> **When** the Warehouse Manager / Supervisor submits a positive or negative compensating adjustment of an integer Base UoM quantity for a specific Quality Status (`good`, `defect`, or `quarantine`, with any `defect` or `quarantine` positive adjustment placed strictly in a `Quarantine` Zone Bin, referencing an existing active `Batch` owned by the catalog when the SKU tracks batches) against the `lost_and_found` Virtual Location with a valid Reason Code (`opening_balance`, `found_stock`, `damage_write_off`, `missing_write_off`, `cycle_count_variance`, or `other` paired with a non-empty explanation)
> **Then** the system atomically updates the physical Bin's Stock Quant on-hand balance (keeping all Stock Quant counters strictly non-negative, and initializing the Stock Quant's single earliest-receipt timestamp to the current time if on-hand was zero), appends an immutable zero-sum Stock Ledger entry pair referencing the Reason Code, actor, and `lost_and_found` boundary endpoint (tracking `lost_and_found` strictly as a signed ledger-aggregated boundary endpoint with no Stock Quant row), and confirms the updated balance while keeping `lost_and_found` excluded from allocatable shelf stock.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `manual-move-dialog.tsx` (`SCR-03`) with `SKU Packaging` -> `Base UoM` preview and scan-ready inputs
- [ ] Implement `lost-and-found-dialog.tsx` (`SCR-04`) with conditional required `reasonExplanation` when `reasonCode === "other"`
- [ ] Implement `fefo-preview-drawer.tsx` (`SCR-08`) with read-only slices table and excluded-lots reasons
- [ ] Cover all declared states (`default`, `loading`, `empty`, `validation`, `error`, `success`) in `inventory-dialogs.test.tsx`

## Edge cases

| Case | Expected behaviour |
|---|---|
| `SCR-08` `partial` mode returns `0` allocated units | Renders `EmptyState` + full `shortfallQuantity` + `excludedLots` table (`AC-07`, `screens.md`). |
| `SCR-03` or `SCR-04` receives `423 LOCATION_FROZEN` / `409 CONFLICT` / `429 RATE_LIMITED` | Renders accessible `ErrorAlert` (`role="alert"`) inside `FormDialog` without closing (`screens.md`). |
