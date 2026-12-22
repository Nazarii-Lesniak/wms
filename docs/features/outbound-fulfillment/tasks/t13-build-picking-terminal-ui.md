---
id: T13
title: "Build Snake-Route Picking Terminal (SCR-04)"
layer: "ui"
deps: ["T10", "T11"]
blocks: ["T16"]
acs: ["AC-04", "AC-05", "AC-06", "AC-15", "AC-16"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/outbound/[orderId]/pick/page.tsx"
  - "src/modules/outbound/presentation/picking-terminal.tsx"
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T13 — Build Snake-Route Picking Terminal (SCR-04)

## Place in the sequence

- **Blocked by:** `T10 — Wiring`, `T11 — Ports` · **Blocks:** `T16 — Concurrency & E2E tests` · **Wave:** 5 (parallel with `T12`, `T14`, `T15`).
- **Lane:** own lane (`outbound/[orderId]/pick/page.tsx`, `picking-terminal.tsx`).

## Why (user story)

> **As a** Picker / Storekeeper
> **I want** to claim a single-order picking task atomically from the shared queue (VIP-first), follow `Pick Sequence` snake-route order, scan `Bin` and `SKU` / `SKU Packaging` barcodes via 3-way input (`USB` keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`) to move bound stock into `cart_user_<id>`, report any `Short-Pick`, and drop off picked goods into an active `Packing` Zone `Bin` (`In Picking -> Picked`)
> **So that** orders are picked efficiently in physical walking order without double-claiming, stale-lot picks, or stalled floor workflows when shelf stock is short.
>
> — `spec.md §4, US-03, abridged` · full text: [spec.md](../spec.md)

This task builds `SCR-04` (Snake-Route Picking Terminal) with advisory `Pick Sequence` stops, 3-way `BarcodeScanInput`, inline `Short-Pick`/`Short-Shipped`/0-qty auto-cancel panels, `Order Cancelled` mid-pick handling, and `Packing` `Bin` drop-off.

## Inlined context

> `SCR-04 — Snake-Route Picking Terminal`: states `default`, `loading`, `empty (N/A)`, `warning` (inline `Short-Pick`, alternate stop added, `Short-Shipped` or 0-unit auto-cancel prompt), `validation` (malformed/wrong Bin/SKU/Batch, over-pick, missing `Reason Code`), `error` (**Order Cancelled** notice exiting to `SCR-03`, `LOCATION_FROZEN`/supervisor hold, invalid `Packing` `Bin`, `403`/`429`), `success`. Reuses `WorkspaceShell`, `ActiveCartBanner`, `BarcodeScanInput`, `TextField`, `SelectField`, `TextAreaField`, `StatusBadge`, `DataTable`, `ErrorAlert`, `Toast`, `Button`.
>
> — `screens.md §Screens, SCR-04, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Advisory `Pick Sequence` order permits scanning any remaining allocated `Bin` on the active order; sole active unfrozen `Packing` `Bin` is auto-preselected; touch targets `>= 44px` on mobile `< 768px`.
>
> — `spec.md §5 AC-04 & docs/design-system.md, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Calls `getOutboundOrder`, `recordPickTransfer`, `reportShortPick`, `confirmPickShortShip`, and `dropoffOrderToPacking`.

— `contracts/openapi.yaml, US-03 operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-04 — happy
> **Given** an authorized Picker / Storekeeper opens the shared task queue in an active warehouse containing an open picking task for an `Allocated` `Outbound Order` and at least one active unfrozen `Packing` Zone Bin
> **When** the Picker / Storekeeper claims the picking task (ordered VIP-first, then oldest), views allocated `Storage` Bin stops sorted in advisory `Pick Sequence` snake-route order (permitting scans of any remaining allocated `Bin` on the active order so a blocked aisle never stalls picking), scans each `Bin` and item via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (accepting a `SKU` or `SKU Packaging` barcode for non-batch items, and either a structured QR label encoding `SKU`, `Batch`, and expiry or a `SKU` / `SKU Packaging` scan paired with on-screen expected `Batch` confirmation for batch-tracked items, supporting both incremental single-scan increments and scan-plus-integer `Base UoM` quantity confirmation per stop) to transfer each picked quantity into `cart_user_<id>`, and drops off the completed order into an active unfrozen `Packing` Zone Bin (auto-preselected when only one active `Packing` Bin exists, otherwise scanned or selected)
> **Then** claiming atomically assigns the task to at most one Picker / Storekeeper (enforcing at most one active `In Progress` floor task per worker in the warehouse) and transitions the order to `In Picking`, each confirmed pick transfer atomically moves stock from the allocated `Storage` Bin into `cart_user_<id>` preserving an explicit per-order bound transit reservation and balanced `Stock Ledger` entries, and drop-off transfers the order's bound cart stock into the chosen `Packing` Bin and transitions the order to `Picked`.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-06 — error
> **Given** an authorized Picker / Storekeeper is claiming or executing a picking task in the active warehouse
> **When** the worker scans a malformed barcode, a `Bin` not allocated to the active order, a wrong `SKU`, or a wrong `Batch`, attempts to pick more than the allocated line quantity, encounters a previously allocated `Batch` that became expired (against the warehouse's local calendar date) or placed under `Batch Hold` or a source `Bin` that received `Soft Freeze` before pickup, attempts to drop off into a non-`Packing`, inactive, or `Soft Freeze` `Bin`, or attempts to complete picking as `Short-Shipped` with zero total picked units
> **Then** the system blocks the invalid scan or drop-off atomically with a clear plain-language explanation without mutating stock, blocks picking held or expired lots while automatically attempting alternate-Bin `FEFO / FIFO Allocation` (or placing the order on supervisor hold if no eligible stock exists), and refuses zero-unit `Short-Shipped` completion.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build RSC page `src/app/[locale]/w/[warehouseId]/outbound/[orderId]/pick/page.tsx` (`force-dynamic`).
- [ ] Build `picking-terminal.tsx` (`SCR-04`) composing `BarcodeScanInput` (with 1-tap `Simulate Scan` for next stop), inline `Short-Pick` / `Short-Shipped` / 0-qty auto-cancel panel, and `Packing` `Bin` drop-off selector.
- [ ] Handle mid-pick `Order Cancelled` error by disabling scan inputs and presenting a clear return-to-`SCR-03` CTA.
- [ ] Add Vitest component tests covering happy pick, `Short-Pick`, `Order Cancelled`, and `Packing` drop-off.

## Edge cases

| Case | Behaviour |
|---|---|
| Picker scans 2nd stop before 1st stop (blocked aisle) | Accepted seamlessly because `Pick Sequence` is advisory |
| Batch-tracked SKU scanned via standard SKU barcode | Prompts explicit on-screen expected `Batch` confirmation before submitting |
| Only 1 active unfrozen `Packing` `Bin` exists | Auto-preselected in drop-off control |

## Definition of Done

- [ ] Component tests pass for all `SCR-04` states (`default`, `warning`, `validation`, `error`, `success`)
- [ ] Touch targets `>= 44px` on `< 768px` mobile layout
- [ ] `pnpm typecheck` and `pnpm lint` clean
