---
status: approved
feature_size: "L"
tool: "code"
updated_at: "2026-12-21"
---

# Screens — outbound-fulfillment

> The canonical **screen manifest** — every screen in every state — produced by `screens` (between
> `api` and `tasks`) and read by `tasks` (each `ui` task cites SCR ids + states), `implement`
> (builds the screen to the declared states) and `review` (the built screen must match this).
> Downstream stages reference **only this manifest** — never the raw Figma / `.pen` file.

## Source

- **Tool:** code (from `docs/design-system.md`)
- **File:** «inline wireframes below»

## Screens

### SCR-01 — Outbound Orders Directory

**Routes / entry:** `/[locale]/w/[warehouseId]/outbound` (from `WorkspaceShell` -> Outbound; returns from `SCR-02`, `SCR-05`, `SCR-06`, `SCR-07`, `SCR-08`, `SCR-09`).
**Operations:** `listOutboundOrders`, `getOutboundOrder`, `deleteNewOutboundOrder`, `allocateOutboundOrder`, `cancelOutboundOrder` (pre-pick), `setOutboundOrderVip`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authenticated member (any of 9 roles) loads active warehouse `Outbound Order` records (`AC-14`, `US-08`); role-gated row actions visible (no hover-only traps) | `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `DataTable`, `StatusBadge`, `Button` | wireframe below |
| loading | Initial SSR/hydration or cursor/filter refetch | `WorkspaceShell`, `PageSkeleton` | wireframe below |
| empty | Zero `Outbound Order` records exist or current filter matches 0 rows (`AC-14`) | `WorkspaceShell`, `FilterBar`, `EmptyState`, `Button` | wireframe below |
| validation | Pre-pick cancel/delete/allocate shortfall confirmation blocked with per-SKU `INSUFFICIENT_STOCK` deficits (`AC-02`: order stays `New`) | `WorkspaceShell`, `DataTable`, `ErrorAlert`, `ConfirmDialog`, `Button` | wireframe below |
| error | Non-member `404` hide-existence, `401` unauthenticated, `403` stale/unauthorized role (e.g., non-Dispatcher allocate or non-Supervisor VIP/cancel), `409` order past `New`/`Allocated` (redirect post-pick cancel to `SCR-09`), `429` `RATE_LIMITED`, or failed load (`AC-02`, `AC-15`) | `WorkspaceShell`, `ErrorAlert`, `Button` | wireframe below |
| success | `New` deleted, `New -> Allocated` (1 open `pick` task queued), pre-pick `Cancelled` (allocations freed, zero `Putback Task`), or VIP priority toggled (`AC-01`, `AC-03`) | `Toast`, `DataTable`, `StatusBadge` | wireframe below |
| polling-paused | Browser tab hidden or user idle `> 90s` (`AC-14`: 0 background polling requests; 8–10s active interval otherwise) | `WorkspaceShell`, `StatusBadge` (passive indicator) | wireframe below |

```text
+-------------------------------------------------------------------------+
| WorkspaceShell [Outbound Orders | Picking / Putback Queue] [uk/en][Role]|
| ActiveCartBanner (if In Progress / bound_pending task or non-empty cart)|
+-------------------------------------------------------------------------+
| FilterBar: [Search Order# / SKU...] [Status v] [Partner v] [VIP]        |
|            [Short-Shipped] [Hold Kind v] [Assignee v] [Reset]           |
| Header Actions (role-gated): [+ New Order (Dispatcher)] [Poll: Live/90s]|
+-------------------------------------------------------------------------+
| ErrorAlert (INSUFFICIENT_STOCK per-SKU deficits / 403 / 409 / 429)      |
+-------------------------------------------------------------------------+
| DataTable (desktop sticky table / <768px stacked cards, >=44px CTAs):   |
| Order#        | Partner   | Status      | Flags         | Parcels | Act |
| OUT-2026-0001 | Cust A    | [Allocated] | [VIP]         | 0       | ... |
|  -> Dispatcher: [Pre-Pick Cancel] | Supervisor: [VIP Off][Pre-Pick Cxl] |
| OUT-2026-0002 | Cust B    | [New]       | —             | 0       | ... |
|  -> Dispatcher: [Edit][Allocate 100%][Delete][Cancel] | Sup: [VIP][Cxl] |
| OUT-2026-0003 | Cust C    | [Picked]    | [Discrepancy] | 0       | ... |
|  -> Checker: [Verify] | Supervisor: [Resolve Hold (SCR-09)][Cancel]     |
| OUT-2026-0004 | Cust D    | [Checked]   | [Short-Ship]  | 0       | ... |
|  -> Packer: [Pack & Stage (SCR-06)] | Supervisor: [Cancel (SCR-09)]     |
| OUT-2026-0005 | Cust E    | [Packed]    | —             | 2       | ... |
|  -> Loader: [Load & Ship (SCR-08)] [Re-print] | Packer: [Re-print]      |
| OUT-2026-0006 | Cust F    | [Shipped]   | —             | 1       |View |
| (Read-only roles: View only; terminal Shipped/Cancelled: View only)     |
+-------------------------------------------------------------------------+
| Cursor Pagination: [Prev] [Next]  (has_prev / has_next)                 |
+-------------------------------------------------------------------------+
```

---

### SCR-02 — Outbound Order Create / Edit Form

**Modality:** `FormDialog` (centered modal `>= 768px`, bottom-sheet drawer `< 768px`).
**Operations:** `createOutboundOrder`, `updateNewOutboundOrder`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `WMS Operator / Dispatcher` opens Create (`New`) or Edit (`New` pre-filled) dialog from `SCR-01` (`AC-01`) | `FormDialog`, `TextField`, `SelectField`, `TextAreaField`, `Button` | wireframe below |
| loading | Submitting `createOutboundOrder` or `updateNewOutboundOrder` | `FormDialog`, `Button` (pending/disabled) | wireframe below |
| empty | N/A — form always initializes with at least 1 SKU line row (`minItems: 1`) | — | — |
| validation | Invalid `orderNumber` format (`^[A-Z0-9_-]{1,40}$`), inactive or supplier-only `Partner`, zero or duplicate `SKU` lines, non-positive/non-integer `Base UoM` quantity, inactive `SKU`, mismatched `SKU Packaging`, or `notes > 1000` chars (`AC-02`) | `FormDialog`, `ErrorAlert` (summary), `TextField`, `SelectField`, `TextAreaField` (`aria-invalid`) | wireframe below |
| error | `401` session expired, `403` stale/non-Dispatcher role, `404` non-member warehouse, `409` duplicate `orderNumber` or order already left `New`, `429` `RATE_LIMITED` (`AC-02`, `AC-15`) | `FormDialog`, `ErrorAlert`, `Button` | wireframe below |
| success | `New` `Outbound Order` persisted with zero stock mutation; returns to `SCR-01` preserving active filters | `Toast`, `FormDialog` (closed) | wireframe below |

```text
+---------------------------------------------------------+
| FormDialog (modal >=768px / bottom-sheet <768px)        |
| Title: Create / Edit New Outbound Order             [X] |
+---------------------------------------------------------+
| ErrorAlert (validation summary / 403 / 409 / 429)       |
| [Order Number * (A-Z0-9_-, max 40; locked on Edit)]     |
| [Customer Partner * (active: customer | both) v]        |
| [Notes (0 / 1000)]                                      |
|                                                         |
| Requested SKU Lines (min 1, unique SKU):                |
|  1. [SKU * (active) v] [Packaging (optional) v]         |
|     [Quantity * (int Base UoM / pack mult)]   [Remove]  |
|  [+ Add SKU Line (>=44px)]                              |
+---------------------------------------------------------+
| Sticky Footer (>=44px): [Cancel]       [Save New Order] |
+---------------------------------------------------------+
```

---

### SCR-03 — Picking & Putback Task Queue

**Routes / entry:** `/[locale]/w/[warehouseId]/tasks` (reuses Step 6 unified queue extended for `pick`, `putback`, `putaway`, `blind_recount`, `bound_pending`, and VIP-first ordering; returns from `SCR-04`, `SCR-09`, `SCR-10`, or `ActiveCartBanner`).
**Operations:** `listOutboundWarehouseTasks`, `claimOutboundTask`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authenticated member (any of 9 roles) browses VIP-first (`is_vip DESC, created_at ASC`) unified task queue (`AC-04`, `AC-13`, `AC-14`, `US-08`); cart-origin `Putback Task` records (`in_progress` and `bound_pending`) show worker binding | `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `DataTable`, `StatusBadge`, `Button` | wireframe below |
| loading | Initial SSR/hydration or queue refetch | `WorkspaceShell`, `PageSkeleton` | wireframe below |
| empty | Zero tasks match current filters (`AC-14`) | `WorkspaceShell`, `FilterBar`, `EmptyState`, `Button` | wireframe below |
| warning | Worker already holds an active `In Progress` or `bound_pending` cart-origin `Putback Task` — Claim buttons disabled with clear notice & Resume CTA (`AC-12`, `AC-13b`, `AC-16e`) | `WorkspaceShell`, `ActiveCartBanner`, `ErrorAlert` (`warning`), `Button` | wireframe below |
| error | `401`, `403` non-Picker claim, `404` non-member, `409` `TASK_ALREADY_CLAIMED` / max-1 active task race, `429` `RATE_LIMITED`, or failed load (`AC-12`, `AC-13b`, `AC-15`) | `WorkspaceShell`, `ErrorAlert`, `Button` | wireframe below |
| success | Picking task claimed (`-> SCR-04`, order `Allocated -> In Picking`) or staging-origin `Putback Task` claimed (`-> SCR-10`, lazy `Putaway Rule` eval if `Needs Target Bin`) (`AC-04`, `AC-13`) | `Toast`, `StatusBadge` | wireframe below |
| polling-paused | Browser tab hidden or user idle `> 90s` (`AC-14`: 0 background polling requests; 8–10s active interval otherwise) | `WorkspaceShell`, `StatusBadge` (passive indicator) | wireframe below |

```text
+-------------------------------------------------------------------------+
| WorkspaceShell [Outbound Orders | Picking / Putback Queue] [uk/en][Role]|
| ActiveCartBanner (if In Progress / bound_pending task or non-empty cart)|
+-------------------------------------------------------------------------+
| FilterBar: [Task Type v (All|Pick|Putback|Putaway|Blind Recount)]       |
|            [Status v (Open|In Progress|Bound Pending|Done)] [VIP Only]  |
|            [Order# / Assignee v] [Reset]            [Poll: Live / 90s]  |
+-------------------------------------------------------------------------+
| ErrorAlert (warning if max-1 active task / cart-bound, or 409/403/429)  |
+-------------------------------------------------------------------------+
| DataTable (desktop sticky table / <768px stacked cards, >=44px CTAs):   |
| Type     | Order / Ref   | Priority | Status         | Worker  | Action |
| [Pick]   | OUT-2026-0001 | [VIP]    | [Open]         | —       | [Claim]|
| [Pick]   | OUT-2026-0004 | Standard | [In Progress]  | Picker1 | [Resm] |
|          |               |          |                | -> Sup: [Reclaim]|
| [Putback]| OUT-2026-0007 | Cart     | [In Progress]  | Picker2 | [Resm] |
|          | (bound)       |          |                | -> Sup:[Reassign]|
| [Putback]| OUT-2026-0007 | Cart #2  | [Bound Pending]| Picker2 | Queued |
| [Putback]| OUT-2026-0007 | Packing  | [Open] (Needs) | —       | [Claim]|
| [Recount]| Bin A-01-02   | —        | [Open] (Step 8)| —       | View   |
+-------------------------------------------------------------------------+
| Cursor Pagination: [Prev] [Next]  (has_prev / has_next)                 |
+-------------------------------------------------------------------------+
```

---

### SCR-04 — Snake-Route Picking Terminal

**Routes / entry:** `/[locale]/w/[warehouseId]/outbound/[orderId]/pick` (from `SCR-03` Claim/Resume or `ActiveCartBanner`).
**Operations:** `getOutboundOrder`, `recordPickTransfer`, `reportShortPick`, `confirmPickShortShip`, `dropoffOrderToPacking`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Picker / Storekeeper` executes `In Picking` task; stops sorted in advisory `Pick Sequence` snake-route order (any remaining allocated `Bin` scan allowed); 3-way scan (`USB` wedge, camera, 1-tap `Simulate Scan`) supports SKU/Packaging or structured QR / SKU+expected `Batch` confirm + incremental or integer `Base UoM` qty (`AC-04`) | `WorkspaceShell`, `ActiveCartBanner`, `BarcodeScanInput`, `TextField`, `SelectField`, `StatusBadge`, `DataTable`, `Button` | wireframe below |
| loading | Loading order stops or submitting `recordPickTransfer`, `reportShortPick`, `confirmPickShortShip`, or `dropoffOrderToPacking` | `PageSkeleton`, `Button` (pending/disabled) | wireframe below |
| empty | N/A — active `In Picking` task always holds `>= 1` allocated stop or already-picked cart stock ready for `Packing` drop-off | — | — |
| warning | Inline `Short-Pick` form expanded (`found < allocated`: triggers `Soft Freeze`, shortfall release, `<= 1` `blind_recount`, alternate-`Bin` reallocation), alternate stop added after `Soft Freeze` / `Batch Hold` / expiry, uncovered shortfall prompt requiring `Short-Shipped` `Reason Code` (`>= 1` total picked unit), or 0-unit total picked auto-cancel prompt (`AC-05`, `AC-06`) | `ErrorAlert` (`warning`), `TextField`, `SelectField`, `TextAreaField`, `StatusBadge`, `Button` | wireframe below |
| validation | Malformed barcode, wrong `Bin` (not allocated to order), wrong `SKU`, wrong `Batch`, over-pick (`qty > remaining allocated`), missing `Short-Shipped` / auto-cancel `Reason Code` (or explanation when `other`), or zero-unit `Short-Shipped` refusal (`AC-06`) | `ErrorAlert`, `BarcodeScanInput`, `TextField`, `SelectField`, `TextAreaField` (`aria-invalid`) | wireframe below |
| error | **Order Cancelled mid-pick** notice (immediately blocks further scans/drop-offs, exits to `SCR-03`, `AC-03`), `403` stale/non-Picker role, `404` non-member, `409` `LOCATION_FROZEN` / `Batch Hold` / expired lot with zero alternate stock (routed to supervisor hold) / invalid, inactive, or frozen `Packing` `Bin`, `429` `RATE_LIMITED` (`AC-06`, `AC-15`, `AC-16b/c`) | `ErrorAlert`, `Button` | wireframe below |
| success | Stop picked into `cart_user_<id>`, alternate stop added, `Short-Shipped` confirmed, or `Packing` `Bin` drop-off completed (`In Picking -> Picked`, sole active `Packing` `Bin` auto-preselected, returns to `SCR-03`) (`AC-04`, `AC-05`) | `Toast`, `StatusBadge` | wireframe below |

```text
+-------------------------------------------------------------------------+
| WorkspaceShell  Header: OUT-2026-0001 [In Picking] [VIP]   In Cart: 5/12|
+-------------------------------------------------------------------------+
| ErrorAlert (Order Cancelled / Supervisor Hold / Alt Bin Added / Invalid)|
+-------------------------------------------------------------------------+
| 3-Way Scanner (USB wedge / Camera / [Simulate Scan]):                   |
|   BarcodeScanInput [Scan Bin, SKU, Packaging, or QR...]                 |
|   [Batch Confirm (if batch-tracked)]  [Quantity (Base UoM, tabular)]    |
|   [Confirm Pick -> Virtual Cart]      [Report Short-Pick (inline)]      |
+-------------------------------------------------------------------------+
| Inline Short-Pick / Short-Ship / Auto-Cancel Panel (when triggered):    |
|   Actual Found Qty (0..<allocated): [___]                               |
|   [Short-Ship / Cancel Reason Code * v]  [Explanation if "other"]       |
|   [Confirm Short-Pick] / [Continue Short-Shipped (>=1)] / [Auto-Cancel] |
+-------------------------------------------------------------------------+
| Advisory Pick Sequence Stops (any remaining allocated Bin scannable):   |
| Seq | Bin (Zone)    | SKU / Batch        | Alloc | Picked | Status      |
|  10 | A-01-01-01    | SKU-0001 / B-101   |     5 |      5 | [Picked]    |
|  20 | A-02-03-01    | SKU-0002 / —       |     7 |      0 | [Pending]   |
+-------------------------------------------------------------------------+
| Drop-off Section (when all stops processed & >=1 picked unit):          |
|   [Packing Zone Bin * v (auto-preselected if only 1 active unfrozen)]   |
|   Sticky Footer (>=44px): [Drop Off & Complete Pick (In Picking->Picked)]|
+-------------------------------------------------------------------------+
```

---

### SCR-05 — Checker Verification Terminal

**Routes / entry:** `/[locale]/w/[warehouseId]/outbound/[orderId]/verify` (from `SCR-01` Verify action for `Picked` orders).
**Operations:** `getOutboundOrder`, `verifyPickedOrder`, `reportCheckerDiscrepancy`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Checker` verifies `Picked` order at its `Packing` Zone `Bin` via 3-way scanning (SKU/Packaging or QR + expected `Batch` confirm, incremental or integer `Base UoM`); **progress tracked client-locally** (zero intermediate DB writes; note shown that reloading tab clears scan buffer per `sad.md` §11) (`AC-07`) | `WorkspaceShell`, `BarcodeScanInput`, `TextField`, `DataTable`, `StatusBadge`, `ErrorAlert` (info: local buffer note), `Button` | wireframe below |
| loading | Loading order details or submitting atomic `verifyPickedOrder` / `reportCheckerDiscrepancy` | `PageSkeleton`, `Button` (pending/disabled) | wireframe below |
| empty | N/A — `Picked` order always has `>= 1` picked allocation at a `Packing` Zone `Bin` | — | — |
| warning | Inline discrepancy report panel expanded (`shortage` or `damaged`, mandatory `Reason Code` + note if `other`) placing order on `Checker` discrepancy hold (`AC-08`) | `ErrorAlert` (`warning`), `SelectField`, `TextField`, `TextAreaField`, `Button` | wireframe below |
| validation | Scanned counts do not match 100% picked quantities locally (blocks confirmation inline), malformed/wrong SKU/Batch scan, discrepancy qty `<= 0`, or missing `Reason Code` / `other` explanation (`AC-07`, `AC-08`) | `ErrorAlert`, `BarcodeScanInput`, `SelectField`, `TextField`, `TextAreaField` (`aria-invalid`) | wireframe below |
| error | `401`, `403` stale/non-Checker role, `404` non-member, `409` order not in `Picked` or under hold, **live `Batch Hold` / warehouse-local expiry detected** (places order on non-destructive supervisor hold blocking packing, routes to `SCR-01`), `429` `RATE_LIMITED` (`AC-07`, `AC-15`, `AC-16c`) | `ErrorAlert`, `Button` | wireframe below |
| success | Atomic `Picked -> Checked` confirmation recorded (bound `Packing` reservation preserved) or discrepancy hold saved for Supervisor (`SCR-09`); returns to `SCR-01` (`AC-07`, `AC-08`) | `Toast`, `StatusBadge` | wireframe below |

```text
+-------------------------------------------------------------------------+
| WorkspaceShell  Header: OUT-2026-0003 [Picked]  Packing Bin: P-01-01-01 |
| ErrorAlert (info): Scans are buffered locally until final confirmation; |
|   reloading this tab clears unsubmitted scan progress.                  |
+-------------------------------------------------------------------------+
| BarcodeScanInput (USB wedge / Camera / [Simulate Scan])                 |
| [Batch Confirm (if batch-tracked)]  [Add Quantity (Base UoM)]           |
+-------------------------------------------------------------------------+
| Verification Progress DataTable (client-local, tabular-nums):           |
| SKU / Batch       | Picked | Verified (Local) | Match                   |
| SKU-0001 / B-101  |     12 |               12 | [Matched]               |
| SKU-0002 / —      |      4 |                2 | [2 Remaining]           |
+-------------------------------------------------------------------------+
| Inline Discrepancy Panel (toggle [Flag Discrepancy]):                   |
|   [Line / SKU * v] [Kind: shortage | damaged v] [Qty *]                 |
|   [Reason Code * v] [Explanation (required if "other")]                 |
|   [Submit Discrepancy Hold -> Supervisor (SCR-09)]                      |
+-------------------------------------------------------------------------+
| Sticky Footer (>=44px): [Flag Discrepancy] [Confirm Checked (100% Match)]|
+-------------------------------------------------------------------------+
```

---

### SCR-06 — Packer Parceling & Expedition Staging Terminal

**Routes / entry:** `/[locale]/w/[warehouseId]/outbound/[orderId]/pack` (from `SCR-01` Pack action for `Checked` orders without active hold).
**Operations:** `getOutboundOrder`, `packAndStageOrder` (launches `SCR-07` non-blockingly).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Packer` assigns 100% verified units across `1..N` flat numbered `Shipping Parcel` packages (`1/N..N/N`, `maxItems: 50`) using existing form primitives, previews labels via `SCR-07`, and selects/scans an active unfrozen `Expedition` Zone `Bin` (auto-preselected if sole active) (`AC-09`) | `WorkspaceShell`, `BarcodeScanInput`, `DataTable`, `SelectField`, `TextField`, `StatusBadge`, `Button` | wireframe below |
| loading | Loading `Checked` order details or submitting `packAndStageOrder` | `PageSkeleton`, `Button` (pending/disabled) | wireframe below |
| empty | Zero `Shipping Parcel` cards created yet (`N = 0`): inline `EmptyState` prompting `[+ Add Parcel 1/1]` while keeping Confirm Staging disabled (`AC-10`) | `WorkspaceShell`, `EmptyState`, `Button` | wireframe below |
| validation | Zero parcels created, unassigned verified units remaining, over-assigned quantity, parcel count `> 50`, or missing `Expedition` Zone `Bin` (`AC-10`) | `ErrorAlert`, `TextField`, `SelectField` (`aria-invalid`), `Button` | wireframe below |
| error | `401`, `403` stale/non-Packer role, `404` non-member, `409` order not `Checked` / under discrepancy hold / invalid, inactive, or `Soft Freeze` `Expedition` `Bin` / live `Batch Hold` or expiry (places order on supervisor hold), `429` `RATE_LIMITED` (`AC-10`, `AC-15`, `AC-16c`) | `ErrorAlert`, `Button` | wireframe below |
| success | `N` locked, bound transit stock moved `Packing -> Expedition`, order transitioned `Checked -> Packed`, returns to `SCR-01` (with `Re-print Labels` available) (`AC-09`) | `Toast`, `StatusBadge` | wireframe below |

```text
+-------------------------------------------------------------------------+
| WorkspaceShell  Header: OUT-2026-0004 [Checked]  Packing: P-01-01-01    |
| Actions: [+ Add Parcel (max 50)]  [Preview / Print Labels (SCR-07)]     |
+-------------------------------------------------------------------------+
| Verified Units Remaining (tabular-nums):                                |
| SKU / Batch       | Verified | Assigned | Remaining                     |
| SKU-0001 / B-101  |       12 |       12 |         0  [All Assigned]     |
+-------------------------------------------------------------------------+
| Shipping Parcels (flat 1/N..N/N — zero nested LPN):                     |
| Parcel 1/2  [Remove]                                                    |
|   [SKU-0001 / B-101 v]  [Qty: 6]  [+ Item]                              |
| Parcel 2/2  [Remove]                                                    |
|   [SKU-0001 / B-101 v]  [Qty: 6]  [+ Item]                              |
+-------------------------------------------------------------------------+
| Expedition Staging:                                                     |
|   BarcodeScanInput or SelectField [Expedition Zone Bin * (auto if 1)]   |
| Sticky Footer (>=44px): [Print Labels] [Confirm Packed & Stage]         |
+-------------------------------------------------------------------------+
```

---

### SCR-07 — Shipping Parcel Label Preview & Print

**Modality:** Non-blocking `FormDialog` / `LabelPrintDialog` (modal `>= 768px`, bottom-sheet `< 768px`), launched from `SCR-06` (`Checked`/`Packed`) or `SCR-01`/`SCR-08` (`Packed` re-print by `Packer` or `Loader / Shipper`). Reuses `src/shared/labels/LabelPrintDialog` extended with `shipping_parcel` mode (`ADR-0008`).
**Operations:** `getOrderParcelLabelMetadata` (non-mutating; browser-local vector Code128/QR & `pdf-lib` PDF generation).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Packer` (or `Loader / Shipper` on `Packed` orders) previews `1/N..N/N` vector Code128/QR parcel labels with thermal presets (`58x40 mm`, `100x50 mm`), custom mm (`30..210` x `20..297`), or A4 sheets (up to 50 labels) without altering caller state (`AC-09`) | `LabelPrintDialog`, `FormDialog`, `SelectField`, `TextField`, `Button` | wireframe below |
| loading | Fetching `getOrderParcelLabelMetadata` or generating client-side `pdf-lib` vector PDF (`<= 400 ms` p95) | `LabelPrintDialog`, `PageSkeleton`, `Button` (pending/disabled) | wireframe below |
| empty | N/A — opened with `>= 1` parcel draft from `SCR-06` or locked parcels on `Packed` order | — | — |
| validation | Custom label dimensions outside width `30..210 mm` or height `20..297 mm`, non-numeric/non-positive dimensions, or `> 50` labels (`AC-10`) | `LabelPrintDialog`, `ErrorAlert`, `TextField` (`aria-invalid`) | wireframe below |
| error | `401`, `403` unauthorized role, `404` non-member warehouse or order missing (`AC-15`) | `LabelPrintDialog`, `ErrorAlert`, `Button` | wireframe below |
| success | Vector SVG preview rendered with safely escaped `Partner`/order/barcode text (Cyrillic fallback per `ADR-0008`) and PDF downloaded; caller packing/loading state preserved verbatim (`AC-09`) | `Toast`, `LabelPrintDialog` | wireframe below |

```text
+---------------------------------------------------------+
| LabelPrintDialog / FormDialog (mode: shipping_parcel)   |
| Title: Shipping Parcel Labels (1/N..N/N)            [X] |
+---------------------------------------------------------+
| Order: OUT-2026-0005  |  Partner: Test Customer LLC     |
| Expedition: EXP-01-01 |  Parcels selected: 2 / 2 (<=50) |
| Barcode: (o) Code128  ( ) QR                            |
| Format:  (o) 58x40 mm ( ) 100x50 mm ( ) Custom  ( ) A4  |
| Custom (mm): [Width: 30..210] x [Height: 20..297]       |
+---------------------------------------------------------+
| Live Vector SVG Preview (escaped text + quiet zones):   |
|   [|||||||||||||||||||||]  PCL-OUT20260005-01   1 / 2   |
|   OUT-2026-0005 | Test Customer LLC | EXP-01-01 | 6 u.  |
+---------------------------------------------------------+
| Sticky Footer (>=44px):                                 |
|   [Close (Keep State)]          [Download Vector PDF]   |
+---------------------------------------------------------+
```

---

### SCR-08 — Loader / Shipper Dispatch Terminal

**Routes / entry:** `/[locale]/w/[warehouseId]/outbound/[orderId]/ship` (from `SCR-01` Load & Ship action for `Packed` orders).
**Operations:** `getOutboundOrder`, `confirmOrderShipment` (optional non-mutating `SCR-07` re-print).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Loader / Shipper` scans every distinct `Shipping Parcel` label (`1/N..N/N`) staged at the `Expedition` Zone `Bin` via 3-way input; **scan progress tracked client-locally** until all `N` distinct parcels match (reload warning shown per `sad.md` §11); optional `[Re-print Labels (SCR-07)]` (`AC-11`) | `WorkspaceShell`, `BarcodeScanInput`, `DataTable`, `StatusBadge`, `ErrorAlert` (info: local buffer note), `Button` | wireframe below |
| loading | Loading `Packed` order parcels or submitting single-winner `confirmOrderShipment` | `PageSkeleton`, `Button` (pending/disabled) | wireframe below |
| empty | N/A — `Packed` order always holds `N >= 1` locked `Shipping Parcel` packages | — | — |
| validation | Parcel barcode belongs to a **different `Outbound Order`** (rejected immediately), duplicate parcel scan ignored cleanly, malformed barcode, or confirming before all `N` distinct parcels (`1/N..N/N`) are scanned (`AC-12`) | `ErrorAlert`, `BarcodeScanInput`, `StatusBadge` | wireframe below |
| error | `401`, `403` stale/non-Loader role, `404` non-member, `409` duplicate/concurrent ship race (zero double decrement) or **live `Batch Hold` / warehouse-local expiry detected** (blocks dispatch into supervisor hold, routes to `SCR-01`), `429` `RATE_LIMITED` (`AC-11`, `AC-12`, `AC-15`, `AC-16c`) | `ErrorAlert`, `Button` | wireframe below |
| success | Single-winner `Packed -> Shipped` terminal transition committed, `Expedition -> shipped` zero-sum ledger write-off posted; returns to `SCR-01` (`AC-11`) | `Toast`, `StatusBadge` | wireframe below |

```text
+-------------------------------------------------------------------------+
| WorkspaceShell  Header: OUT-2026-0005 [Packed]  Expedition: EXP-01-01   |
| Actions: [Re-print Parcel Labels (SCR-07)]         Scanned: 1 / 2       |
| ErrorAlert (info): Parcel scans are buffered locally until Confirm Load;|
|   reloading this tab clears unsubmitted scan progress.                  |
+-------------------------------------------------------------------------+
| BarcodeScanInput (USB wedge / Camera / [Simulate Scan])                 |
| ErrorAlert (wrong-order parcel rejected / incomplete set / 409 / hold)  |
+-------------------------------------------------------------------------+
| Distinct Shipping Parcels DataTable (1/N..N/N):                         |
| Seq  | Parcel Barcode      | Units | Scan Status                        |
| 1/2  | PCL-OUT20260005-01  |     6 | [Scanned]                          |
| 2/2  | PCL-OUT20260005-02  |     6 | [Awaiting Scan]                    |
+-------------------------------------------------------------------------+
| Sticky Footer (>=44px):                                                 |
|   [Confirm Loading & Ship (requires 2/2 distinct parcels)]              |
+-------------------------------------------------------------------------+
```

---

### SCR-09 — Supervisor Exception, Hold & Cancel Dialog

**Modality:** Single mode-switched `FormDialog` (modal `>= 768px`, bottom-sheet `< 768px`) launched by `Warehouse Manager / Supervisor` from `SCR-01` or `SCR-03`. Supports 5 explicit modes:
1. `checker_discrepancy` — Resolve `Checker` discrepancy hold (`Short-Shipped` or `Cancel`, `Quarantine` `Bin` auto-preselected via Tier 1 / sole active unfrozen `Quarantine` `Bin` and overridable per `spec.md` §8 OQ #1).
2. `supervisor_hold` — Resolve `Soft Freeze`, `Batch Hold`, or `expired_batch` hold (`Re-allocate / Resume`, `Short-Shipped` if `>= 1` eligible `good` unit, or `Cancel` routing expired/held units to `Quarantine` + `Putback Task` for `good`).
3. `post_pick_cancel` — Cancel `In Picking`..`Packed` order with mandatory `Reason Code` (spawns `Putback Task` work; cart-origin bound to holding worker).
4. `reclaim_pick` — Two-mode stalled `In Picking` reclaim (`ADR-0005`, immediate with no idle timer): empty cart releases claim to `open`; non-empty cart lets supervisor choose **Cart Recovery** vs **Post-Pick Cancel**.
5. `reassign_cart_putback` — Reassign cart-origin `Putback Task` to another free `Picker / Storekeeper` with mandatory physical-handoff `CheckboxField`.

**Operations:** `resolveOutboundSupervisorHold`, `cancelOutboundOrder` (post-pick), `reclaimOutboundTask`, `reassignCartPutbackTask`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Warehouse Manager / Supervisor` opens `SCR-09` in one of the 5 modes; displays order/hold/discrepancy/cart summary and pre-populated Tier-1 `Quarantine` `Bin` where applicable (`AC-03`, `AC-08`) | `FormDialog`, `DataTable`, `StatusBadge`, `SelectField`, `TextAreaField`, `CheckboxField`, `ErrorAlert` (info), `Button` | wireframe below |
| loading | Submitting resolution, post-pick cancel, reclaim, or cart handoff reassignment | `FormDialog`, `Button` (pending/disabled) | wireframe below |
| empty | N/A — dialog always binds to a selected order, hold, or task | — | — |
| validation | Missing mandatory `Reason Code`, empty explanation when `reasonCode = 'other'`, missing `nonEmptyCartMode` on non-empty cart reclaim, missing `targetUserId` or unchecked `physicalHandoffConfirmed` on cart reassignment (`AC-03`, `AC-08`) | `FormDialog`, `ErrorAlert`, `SelectField`, `TextAreaField`, `CheckboxField` (`aria-invalid`) | wireframe below |
| error | `401`, `403` non-Supervisor role, `404` non-member, `409` `Short-Shipped` with 0 eligible `good` units, zero active unfrozen `Quarantine` `Bin` locations when damaged/expired/held units require quarantine, target worker holds an active floor task, terminal `Shipped` order, or `429` `RATE_LIMITED` (`AC-03`, `AC-08`, `AC-12`, `AC-15`) | `FormDialog`, `ErrorAlert`, `Button` | wireframe below |
| success | Discrepancy/hold resolved, post-pick cancel committed with `Putback Task` summary, stalled pick reclaimed cleanly, or cart stock atomically transferred `cart_user_A -> cart_user_B`; returns to `SCR-01` or `SCR-03` (`AC-03`, `AC-08`) | `Toast`, `FormDialog` (closed) | wireframe below |

```text
+---------------------------------------------------------+
| FormDialog (modal >=768px / bottom-sheet <768px)        |
| Title: Supervisor — [Mode: Discrepancy | Hold | Cancel  |
|                      | Reclaim Pick | Reassign Cart][X] |
+---------------------------------------------------------+
| ErrorAlert (info: order stage, hold kind, cart qty,     |
|             or error: 0 good units / 0 Quarantine Bins) |
| DataTable (compact): Affected lines / discrepancies     |
+---------------------------------------------------------+
| Mode-Specific Controls:                                 |
|  [checker_discrepancy / supervisor_hold]:               |
|    Action: ( ) Re-alloc/Resume ( ) Short-Ship ( ) Cancel|
|    [Target Quarantine Bin * (Tier-1 preselect, override)|
|  [reclaim_pick (if cart qty > 0)]:                      |
|    Mode: ( ) Cart Recovery   ( ) Post-Pick Cancel       |
|  [reassign_cart_putback]:                               |
|    [Free Target Picker / Storekeeper * v]               |
|    [x] Confirm physical handoff of cart goods           |
|  [Common]:                                              |
|    [Reason Code * v]  [Explanation (required if other)] |
+---------------------------------------------------------+
| Sticky Footer (>=44px): [Close]   [Confirm Action]      |
+---------------------------------------------------------+
```

---

### SCR-10 — Putback Task Execution Terminal

**Routes / entry:** `/[locale]/w/[warehouseId]/tasks/[taskId]/putback` (from `SCR-03` Claim/Resume or `ActiveCartBanner`).
**Operations:** `pickupPutbackTask`, `completePutbackTask`, `abortPutbackTask`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Picker / Storekeeper` executes bound `cart_user_<id>`-origin (starts directly at Step 2 placement; **abort disabled/blocked**) or claimed staging-origin (`Packing`/`Expedition`: Step 1 confirm source pickup -> Step 2 place in `Putaway Rule`-suggested `Storage` `Bin`) `Putback Task` (`AC-13`) | `WorkspaceShell`, `ActiveCartBanner`, `BarcodeScanInput`, `SelectField`, `TextAreaField`, `StatusBadge`, `Button` | wireframe below |
| loading | Submitting `pickupPutbackTask`, `completePutbackTask`, or `abortPutbackTask` | `PageSkeleton`, `Button` (pending/disabled) | wireframe below |
| empty | N/A — execution terminal always binds to one active `Putback Task` | — | — |
| warning | Suggested `Storage` `Bin` received `Soft Freeze` (auto-redirected to next eligible `Storage` `Bin`) or task flagged `Needs Target Bin` prompting manual override + `Reason Code`; sibling `bound_pending` cart task count indicator (`AC-13`, `AC-16b`, `ADR-0004`) | `ErrorAlert` (`warning`), `StatusBadge`, `SelectField`, `TextAreaField` | wireframe below |
| validation | Placing into invalid/inactive/`Soft Freeze`/non-`Storage`/wrong-static-`SKU`/over-capacity `Bin`, or manual target-`Bin` override missing `overrideReasonCode` (or `other` explanation) (`AC-13b`) | `ErrorAlert`, `BarcodeScanInput`, `SelectField`, `TextAreaField` (`aria-invalid`) | wireframe below |
| error | `401`, `403` stale/non-Picker role, `404` non-member, `409` attempt to abort a **cart-origin** `Putback Task` (instructs completing or asking Supervisor to reassign in `SCR-09`) / wrong scanned source `Bin` / concurrent state change, `429` `RATE_LIMITED` (`AC-13b`, `AC-15`) | `ErrorAlert`, `Button` | wireframe below |
| success | Cancelled transit stock returned to `Available Stock`, expected commitment released, balanced `Stock Ledger` posted; auto-promotes next `bound_pending` cart-origin task (stays on `SCR-10`) or clears `ActiveCartBanner` and returns to `SCR-03` (`AC-13`) | `Toast`, `StatusBadge` | wireframe below |

```text
+-------------------------------------------------------------------------+
| WorkspaceShell  Header: Putback #4001 [In Progress]  Origin: Cart|Pack  |
|                 Order: OUT-2026-0007 (Cancelled)  Sibling bound: 1      |
+-------------------------------------------------------------------------+
| ActiveCartBanner (visible while task/cart active)                       |
| ErrorAlert (warning: Soft Freeze redirect / Needs Target Bin / errors)  |
+-------------------------------------------------------------------------+
| Item: SKU-0001 | Batch: B-101 | Qty: 5 Base UoM                         |
|                                                                         |
| Step 1 (staging-origin only, before pickup):                            |
|   Scan Source Bin [P-01-01-01]: BarcodeScanInput -> [Confirm Pickup]    |
|                                                                         |
| Step 2 (stock in cart_user_<id>):                                       |
|   Suggested Storage Bin: [S-03-02-01] (or Needs Target Bin)             |
|   BarcodeScanInput (USB wedge / Camera / [Simulate Scan])               |
|   OR Manual Override: [Storage Bin * v] [Override Reason * v] [Note]    |
|   [Complete Putback -> Available Stock]                                 |
+-------------------------------------------------------------------------+
| Sticky Footer (>=44px):                                                 |
|   Staging-origin: [Abort & Return to Source Staging Bin]                |
|   Cart-origin:    (Abort blocked — complete or ask Sup. to reassign)    |
+-------------------------------------------------------------------------+
```

## New components

None — all screens (`SCR-01` through `SCR-10`) compose existing primitives registered in [`docs/design-system.md`](../../design-system.md). One existing shared component is **extended in place** during `implement`:

- `LabelPrintDialog` (`src/shared/labels/label-print-dialog.tsx`) — add `shipping_parcel` mode (`1/N..N/N`, order/partner/expedition metadata, non-mutating `Packed` re-print) per `ADR-0008`.
