---
status: approved
feature_size: "L"
tool: "code"
updated_at: "2026-12-14"
---

# Screens — inventory-ledger

> The canonical **screen manifest** — every screen in every state — produced by `screens` (between
> `api` and `tasks`) and read by `tasks` (each `ui` task cites SCR ids + states), `implement`
> (builds the screen to the declared states) and `review` (the built screen must match this).
> Downstream stages reference **only this manifest** — never the raw design file.

## Source

- **Tool:** `code` (from `docs/design-system.md`)
- **File:** inline markdown wireframes below

## Screens

### SCR-01 — Inventory Stock & Reconciliation View

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| `default` | Authenticated warehouse member loads active-warehouse Stock Quants (`<= 100` rows/page) + zero-sum reconciliation summary + role-gated action triggers | `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `StatusBadge`, `DataTable`, `Button` | Wireframe below |
| `unplaced-alert` | Active `expected_commitments` with `is_unplaced = true` exist after `Soft Freeze` redirect (`AC-09`) | `WorkspaceShell`, `ErrorAlert`, `StatusBadge`, `DataTable` | Wireframe below |
| `loading` | Initial SSR stream or cursor/filter transition | `WorkspaceShell`, `PageSkeleton` (table) | Inline Suspense (`CLS <= 0.1`) |
| `empty` | No Stock Quants exist or current search/filters (`SKU`, `Batch`, `Zone`, `Bin`, `Quality Status`, `unplacedOnly`) match zero rows (`US-06` Flow) | `WorkspaceShell`, `FilterBar`, `EmptyState`, `Button` (Reset filters) | Wireframe below |
| `error` | Non-member warehouse (`404 NOT_FOUND` hide-existence), expired session (`401 UNAUTHORIZED`), or load failure | `WorkspaceShell`, `ErrorAlert` (with retry / back CTA) | Standardized `ErrorAlert` |
| `validation` | `N/A: Read-only directory view; filter inputs clamp to valid enums/cursor <= 100.` | — | — |
| `success` | Return from `SCR-03` move or `SCR-04` adjustment shows transient confirmation | `Toast` (`aria-live="polite"`) | Transient toast overlay |

```text
+--------------------------------------------------------------------------+
| WorkspaceShell [Inventory]  Role: Picker / Storekeeper | [uk|en]         |
| ActiveCartBanner (hidden unless active cart/task exists)                 |
+--------------------------------------------------------------------------+
| Inventory Stock & Reconciliation                                         |
| [Move Stock (SCR-03)] [Adjust (SCR-04)] [FEFO Preview (SCR-08)] [Ledger] |
+--------------------------------------------------------------------------+
| Reconciliation: On-hand 1,240 | Boundary Delta +1,240 | Discrepancy: 0   |
| (Optional ErrorAlert: 1 expected commitment unplaced after Soft Freeze)   |
+--------------------------------------------------------------------------+
| FilterBar: [Search SKU/Bin/Batch] [Zone v] [Quality v] [Unplaced] [Reset]|
+--------------------------------------------------------------------------+
| DataTable (desktop table / mobile <768px stacked cards, tabular-nums):   |
| Bin / Cart | SKU | Batch | Quality | On-Hand | Alloc | Avail | Exp | Flag|
| A-01-1-A   | SKU1| B-01  | good    |     100 |    20 |    80 |  10 |  -  |
+--------------------------------------------------------------------------+
| [Prev Cursor]                                       Page <=100 [Next ->] |
+--------------------------------------------------------------------------+
```

### SCR-02 — Stock Ledger History View

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| `default` | Authenticated warehouse member views immutable double-entry `Stock Ledger` entries (`<= 100` rows/page) across physical `Bin` and `Virtual Location` endpoints (`external_supplier`, `cart_user_<id>`, `shipped`, `lost_and_found`) + signed boundary net offsets | `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `StatusBadge`, `DataTable`, `Button` | Wireframe below |
| `loading` | Initial SSR stream or cursor/filter transition | `WorkspaceShell`, `PageSkeleton` (table) | Inline Suspense (`CLS <= 0.1`) |
| `empty` | Zero ledger entries recorded or current filters (`SKU`, `Batch`, `LocationType`, `MovementKind`, `ReasonCode`) match zero rows | `WorkspaceShell`, `FilterBar`, `EmptyState`, `Button` (Reset filters) | Wireframe below |
| `error` | Non-member warehouse (`404 NOT_FOUND` hide-existence), expired session (`401 UNAUTHORIZED`), or load failure | `WorkspaceShell`, `ErrorAlert` | Standardized `ErrorAlert` |
| `validation` | `N/A: Read-only audit history view; filter inputs clamp to valid enums/cursor <= 100.` | — | — |
| `success` | `N/A: Read-only audit history view; zero mutations.` | — | — |

```text
+--------------------------------------------------------------------------+
| WorkspaceShell [Stock Ledger]                  [<- Back to Stock SCR-01] |
+--------------------------------------------------------------------------+
| Boundary Net Offsets:                                                    |
| external_supplier: -1,200 | shipped: +400 | lost_and_found: -440         |
+--------------------------------------------------------------------------+
| FilterBar: [Search Ref/SKU] [LocType v] [Movement v] [Reason v] [Reset]  |
+--------------------------------------------------------------------------+
| DataTable (desktop table / mobile <768px stacked cards, tabular-nums):   |
| Time | Kind | From -> To | SKU | Batch | Quality | Qty | Actor | Reason  |
| 10:15| adj  | lost_and_found -> A-01-1-A | SKU1 | - | good | 12 | ...    |
+--------------------------------------------------------------------------+
| [Prev Cursor]                                       Page <=100 [Next ->] |
+--------------------------------------------------------------------------+
```

### SCR-03 — Manual Bin-to-Bin Move Form

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| `default` | `Picker / Storekeeper` opens move modal/bottom-sheet from `SCR-01` (optionally pre-filled from a `Stock Quant` row or barcode input) | `FormDialog`, `TextField`, `SelectField`, `Button` | Wireframe below |
| `loading` | Server Action `createManualStockMove` in flight | `FormDialog` (pending), `Button` (disabled spinner) | Standard `FormDialog` pending |
| `empty` | `N/A: Mutation form opened from SCR-01 with no list dataset.` | — | — |
| `validation` | Client/server Zod check fails (`quantity <= 0`, self-move, missing `Batch` for batch-tracked SKU, mismatched `SKU Packaging`) (`400 VALIDATION_ERROR`) | `FormDialog`, `TextField` (invalid), `SelectField` (invalid), `ErrorAlert` | Standard `TextField`/`ErrorAlert` |
| `error` | Role denial (`403 FORBIDDEN`), frozen/inactive/virtual location (`423 LOCATION_FROZEN`), insufficient stock (`422 INSUFFICIENT_STOCK`), Quarantine/Batch-Hold/static-bin/weight-dimension overflow (`409 CONFLICT`), or rate limit (`429 RATE_LIMITED`) | `FormDialog`, `ErrorAlert` (`role="alert"`) | Wireframe below |
| `success` | Atomic move + FIFO lineage + ledger entry committed (`201`) -> closes sheet, refreshes `SCR-01` preserving filters, triggers confirmation | `Toast` (`aria-live="polite"`) | Transient toast on `SCR-01` |

```text
+--------------------------------------------------+
| FormDialog: Manual Bin-to-Bin Move           [X] |
| (ErrorAlert: domain conflict / freeze / cap msg) |
+--------------------------------------------------+
| Source Bin *     [ A-01-1-A            ] [Scan]  |
| SKU *            [ SKU-001 (piece)     v]        |
| Batch (if track) [ B-2026-01           v]        |
| Quality Status * [ good                v]        |
| Packaging        [ Base UoM (x1)       v]        |
| Quantity *       [ 5                   ] (Base:5)|
| Destination Bin* [ A-02-1-B            ] [Scan]  |
+--------------------------------------------------+
| [Cancel]                          [Move Stock ->]|
+--------------------------------------------------+
```

### SCR-04 — Lost & Found Adjustment Form

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| `default` | `Warehouse Manager / Supervisor` opens adjustment modal/bottom-sheet from `SCR-01` (`Bin`, `SKU`, optional `Batch`, `Quality Status`, signed integer delta, `Reason Code`, optional explanation) | `FormDialog`, `SelectField`, `TextField`, `TextAreaField`, `Button` | Wireframe below |
| `loading` | Server Action `createLostAndFoundAdjustment` in flight | `FormDialog` (pending), `Button` (disabled spinner) | Standard `FormDialog` pending |
| `empty` | `N/A: Mutation form opened from SCR-01 with no list dataset.` | — | — |
| `validation` | Zero delta, non-integer quantity, missing `Batch` for batch-tracked SKU, invalid `Reason Code`, or empty `reasonExplanation` when `reasonCode = other` (`400 VALIDATION_ERROR`) | `FormDialog`, `TextField` (invalid), `TextAreaField` (invalid), `ErrorAlert` | Standard `TextAreaField`/`ErrorAlert` |
| `error` | Role denial (`403 FORBIDDEN`), inactive/virtual/frozen Bin (`423 LOCATION_FROZEN`), positive `defect`/`quarantine` outside `Quarantine` Zone or negative delta below `allocated` (`409 CONFLICT`), or rate limit (`429 RATE_LIMITED`) | `FormDialog`, `ErrorAlert` (`role="alert"`) | Wireframe below |
| `success` | Atomic `Stock Quant` update + zero-sum `lost_and_found` ledger pair committed (`201`) -> closes sheet, refreshes `SCR-01`, shows confirmation | `Toast` (`aria-live="polite"`) | Transient toast on `SCR-01` |

```text
+--------------------------------------------------+
| FormDialog: Lost & Found Adjustment          [X] |
| (ErrorAlert: Quarantine / allocated / frozen msg)|
+--------------------------------------------------+
| Physical Bin *   [ A-01-1-A            v]        |
| SKU *            [ SKU-001 (piece)     v]        |
| Batch (if track) [ B-2026-01           v]        |
| Quality Status * [ good                v]        |
| Quantity Delta * [ +12  (or -3)        ]         |
| Reason Code *    [ opening_balance     v]        |
| Explanation      [ Required if reason = other   ]|
+--------------------------------------------------+
| [Cancel]                    [Post Adjustment ->] |
+--------------------------------------------------+
```

### SCR-05 — Putaway Rules Directory

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| `default` | Authenticated warehouse member views Putaway Rules (`static_bin` primary-SKU bindings and `dynamic` rules, priority rank, active badge, reference-lock status); `System Administrator` sees Create / Edit / Deactivate / Reactivate / Delete actions | `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `StatusBadge`, `DataTable`, `Button` | Wireframe below |
| `loading` | Initial SSR stream or cursor/filter transition | `WorkspaceShell`, `PageSkeleton` (table) | Inline Suspense (`CLS <= 0.1`) |
| `empty` | Zero Putaway Rules configured or current filters (`Rule Kind`, `Active`, `SKU`, `Category`, `Static Bin`) match zero rows | `WorkspaceShell`, `FilterBar`, `EmptyState`, `Button` (Create Rule or Reset) | Wireframe below |
| `error` | Non-member warehouse (`404 NOT_FOUND`), expired session (`401 UNAUTHORIZED`), or load failure | `WorkspaceShell`, `ErrorAlert` | Standardized `ErrorAlert` |
| `validation` | `N/A: Read-only directory view; filter inputs clamp to valid enums/cursor <= 100.` | — | — |
| `success` | Return from `SCR-06` save or `SCR-07` lifecycle action shows transient confirmation | `Toast` (`aria-live="polite"`) | Transient toast overlay |

```text
+--------------------------------------------------------------------------+
| WorkspaceShell [Putaway Rules]          [+ Create Rule (SCR-06)]         |
+--------------------------------------------------------------------------+
| FilterBar: [Rule Kind v] [Status v] [SKU / Category / Bin v] [Reset]     |
+--------------------------------------------------------------------------+
| DataTable (desktop table / mobile <768px stacked cards, tabular-nums):   |
| Rank | Kind       | Scope / Target        | Mixing | Status | Actions  |
|    1 | static_bin | SKU-001 -> A-01-1-A   | No/Yes | Active | Edit/Off |
|   10 | dynamic    | Cat:Beverage, Tier 1-3| Yes/No | Active | Edit/Del |
+--------------------------------------------------------------------------+
| [Prev Cursor]                                       Page <=100 [Next ->] |
+--------------------------------------------------------------------------+
```

### SCR-06 — Putaway Rule Create / Edit Form

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| `default` | `System Administrator` opens create or pre-filled edit modal/bottom-sheet from `SCR-05`, toggling between `static_bin` binding and `dynamic` Storage rule | `FormDialog`, `SelectField`, `TextField`, `CheckboxField`, `Button` | Wireframe below |
| `loading` | Server Action `createPutawayRule` or `updatePutawayRule` in flight | `FormDialog` (pending), `Button` (disabled spinner) | Standard `FormDialog` pending |
| `empty` | `N/A: Mutation form opened from SCR-05 with no list dataset.` | — | — |
| `validation` | Non-positive `priorityRank`, invalid `Tier Level` (`min > max` or outside `1..99`), missing scope (`SKU`/`Category`), or dynamic rule missing any placement constraint (`400 VALIDATION_ERROR`) | `FormDialog`, `TextField` (invalid), `SelectField` (invalid), `ErrorAlert` | Standard `TextField`/`ErrorAlert` |
| `error` | Role denial (`403 FORBIDDEN`), inactive SKU/Category/Bin, dynamic Bin selected for `static_bin`, non-`Storage` target Zone, or duplicate active primary SKU on same static Bin (`409 CONFLICT`), or rate limit (`429 RATE_LIMITED`) | `FormDialog`, `ErrorAlert` (`role="alert"`) | Wireframe below |
| `success` | Putaway Rule persisted (`201`/`200`) -> closes sheet, refreshes `SCR-05`, triggers confirmation | `Toast` (`aria-live="polite"`) | Transient toast on `SCR-05` |

```text
+--------------------------------------------------+
| FormDialog: Create / Edit Putaway Rule       [X] |
| (ErrorAlert: duplicate static Bin / non-Storage) |
+--------------------------------------------------+
| Rule Kind *      [ dynamic / static_bin   v]     |
| Static Bin       [ A-01-1-A (static only) v]     |
| SKU Scope        [ SKU-001                v]     |
| Category Scope   [ Beverage               v]     |
| Target Zone      [ Storage Zone A         v]     |
| Tier Range       [ Min: 1 ]  to  [ Max: 3 ]      |
| Priority Rank *  [ 10                     ]      |
| [x] Allow Mixed SKU    [ ] Allow Mixed Batch     |
+--------------------------------------------------+
| [Cancel]                          [Save Rule ->] |
+--------------------------------------------------+
```

### SCR-07 — Putaway Rule Lifecycle Confirmation Dialog

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| `default` | `System Administrator` chooses Soft Deactivate, Reactivate, or Hard Delete from `SCR-05` | `ConfirmDialog`, `StatusBadge`, `Button` | Wireframe below |
| `loading` | Server Action `updatePutawayRule` (active toggle) or `deletePutawayRule` in flight | `ConfirmDialog` (pending), `Button` (disabled spinner) | Standard `ConfirmDialog` pending |
| `empty` | `N/A: Confirmation dialog for a single selected Putaway Rule.` | — | — |
| `validation` | `N/A: No free-text inputs; action operates on selected ruleId.` | — | — |
| `error` | Role denial (`403 FORBIDDEN`), referenced rule blocking hard delete with soft-deactivation suggestion (`409 CONFLICT`), or rate limit (`429 RATE_LIMITED`) | `ConfirmDialog`, `ErrorAlert` (`role="alert"`), `Button` (Switch to Soft Deactivate) | Wireframe below |
| `success` | Soft toggle (`200`) or unreferenced delete (`204`) committed -> closes dialog, refreshes `SCR-05`, shows confirmation | `Toast` (`aria-live="polite"`) | Transient toast on `SCR-05` |

```text
+--------------------------------------------------+
| ConfirmDialog: Delete / Deactivate Rule      [X] |
+--------------------------------------------------+
| Rule: dynamic | Cat: Beverage | Rank: 10         |
| Are you sure you want to permanently delete?     |
| (ErrorAlert on 409: Rule referenced by ledger or |
|  expected stock — use Soft Deactivate instead)   |
+--------------------------------------------------+
| [Cancel]        [Soft Deactivate] [Confirm Del]  |
+--------------------------------------------------+
```

### SCR-08 — FEFO / FIFO Lot-Order Preview Drawer

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| `default` | Warehouse member opens read-only FEFO/FIFO simulation drawer/modal from `SCR-01` and selects `SKU`, positive integer `Base UoM` qty, and mode (`all_or_nothing` / `partial`) — zero execute/release controls in Step 5 | `FormDialog`, `SelectField`, `TextField`, `Button`, `DataTable`, `StatusBadge` | Wireframe below |
| `loading` | Simulation query `previewFefoFifoAllocation` running | `FormDialog`, `PageSkeleton` (table), `Button` (pending) | Standard `PageSkeleton` |
| `empty` | `partial` mode yields `0` eligible units (all stock expired/held/frozen/non-good) — renders `0` allocated slices, full shortfall, and excluded-lot reasons (`AC-07`) | `FormDialog`, `EmptyState`, `StatusBadge`, `DataTable` (excluded lots) | Wireframe below |
| `validation` | Non-positive/non-integer quantity or inactive `SKU` (`400 VALIDATION_ERROR`) | `FormDialog`, `TextField` (invalid), `SelectField` (invalid) | Standard `TextField` inline error |
| `error` | Non-member warehouse (`404 NOT_FOUND`), expired session (`401`), or `all_or_nothing` shortfall (`422 INSUFFICIENT_STOCK` displaying exact shortfall and excluded-lot reasons) | `FormDialog`, `ErrorAlert` (`role="alert"`), `DataTable` (excluded lots) | Wireframe below |
| `success` | Full or partial simulation slices returned (`200`) -> displays ordered `(Bin, SKU, Batch, Quality Status, qty)` slices and excluded reasons cleanly | `FormDialog`, `DataTable`, `StatusBadge` | Wireframe below |

```text
+------------------------------------------------------------+
| FormDialog: FEFO / FIFO Lot-Order Preview (Read-Only)  [X] |
+------------------------------------------------------------+
| SKU * [ SKU-001 (expiry) v]  Qty * [ 15 ]  Mode [ partial v]|
| [Run Preview]                                              |
+------------------------------------------------------------+
| Simulated Slices (Shortfall: 0):                           |
| Bin      | Batch   | Expiry     | Quality | Qty (Base UoM) |
| A-01-1-A | B-01    | 2026-12-20 | good    |             15 |
| Excluded Lots:                                             |
| B-02 (A-01-2-A): expired (warehouse local date 2026-12-14) |
+------------------------------------------------------------+
|                                                    [Close] |
+------------------------------------------------------------+
```

## New components

None — all screens compose the existing `docs/design-system.md` inventory.
