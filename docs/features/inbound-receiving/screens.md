---
status: approved
feature_size: "M"
tool: "code"
updated_at: "2026-12-15"
---

# Screens — inbound-receiving

> The canonical **screen manifest** — every screen in every state — produced by `screens` (between
> `api` and `tasks`) and read by `tasks` (each `ui` task cites SCR ids + states), `implement`
> (builds the screen to the declared states) and `review` (the built screen must match this).
> Downstream stages reference **only this manifest** — never the raw Figma / `.pen` file.

## Source

- **Tool:** code (from `docs/design-system.md`)
- **File:** «inline wireframes below»

## Screens

### SCR-01 — Inbound ASNs Directory

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authenticated member (any of 9 roles) loads active warehouse ASNs (`AC-12`) | `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `DataTable`, `StatusBadge`, `Button` | wireframe below |
| loading | Initial SSR/hydration or filter refetch | `WorkspaceShell`, `PageSkeleton` | wireframe below |
| empty | Zero ASNs exist or current filter matches 0 rows (`AC-12`) | `WorkspaceShell`, `FilterBar`, `EmptyState`, `Button` | wireframe below |
| error | Non-member `404` hide-existence, `403`/`409`/`429` lifecycle/auth denial (`AC-02`, `AC-13`), or failed load | `WorkspaceShell`, `ErrorAlert`, `Button` | wireframe below |
| polling-paused | Tab hidden or user idle `> 90s` (`AC-12`, `0` background requests) | `WorkspaceShell`, `StatusBadge` (passive indicator) | wireframe below |

```text
+-----------------------------------------------------------------------+
| WorkspaceShell [Inbound | Putaway Queue | Quarantine]   [uk/en] [Role]|
| ActiveCartBanner (if In Progress task or non-empty cart under other)  |
+-----------------------------------------------------------------------+
| FilterBar: [Search ASN# / SKU...] [Status v] [Partner v] [Reset]      |
| Actions (role-gated): [+ New ASN (Dispatcher)] [Print Labels]         |
+-----------------------------------------------------------------------+
| DataTable (desktop sticky table / <768px stacked cards):              |
| ASN-2026-0001 | Partner A | [Expected] | 2026-12-16 | [Receive][Cancel]|
| ASN-2026-0002 | Partner B | [Draft]    | 2026-12-17 | [Edit][Release]  |
| ASN-2026-0003 | Partner C | [Discrepancy] | ...     | [Review]         |
+-----------------------------------------------------------------------+
| Pagination: [Prev] [Next] (cursor)                                    |
+-----------------------------------------------------------------------+
```

### SCR-02 — ASN Create / Edit Form

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `WMS Operator / Dispatcher` opens Create (`Draft`) or Edit (`Draft` pre-filled) modal/bottom-sheet (`AC-01`) | `FormDialog`, `TextField`, `SelectField`, `TextAreaField`, `Button` | wireframe below |
| loading | Submitting `createAsn` / `updateDraftAsn` | `FormDialog`, `Button` (pending/disabled) | wireframe below |
| empty | N/A — form always initializes with at least 1 empty SKU line row (`minItems: 1`) | — | — |
| validation | Inactive/customer Partner, 0/duplicate SKU lines, non-positive/non-integer Base UoM, bad packaging (`AC-02`) | `FormDialog`, `ErrorAlert` (summary), `TextField` / `SelectField` (`aria-invalid`) | wireframe below |
| error | `403` stale/non-Dispatcher role, `409` ASN left `Draft`, `429` rate limit (`AC-02`, `AC-13`) | `FormDialog`, `ErrorAlert`, `Button` | wireframe below |
| success | `Draft` saved; returns to `SCR-01` with updated list | `Toast`, `SCR-01` | wireframe below |

```text
+-------------------------------------------------------+
| FormDialog (modal >=768px / bottom-sheet <768px)      |
| Title: Create / Edit Draft ASN                    [X] |
+-------------------------------------------------------+
| ErrorAlert (if validation / 403 / 409 / 429)          |
| [ASN Number *]  [Supplier Partner * (supplier/both)]  |
| [Expected Arrival Date]  [Notes (0/1000)]             |
| Lines (min 1):                                        |
|  1. [SKU * v] [Packaging (optional) v] [Qty *] [Del]  |
|  [+ Add SKU Line]                                     |
+-------------------------------------------------------+
| Sticky Footer (>=44px): [Cancel]       [Save Draft]   |
+-------------------------------------------------------+
```

### SCR-03 — Dock Receiving Terminal

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Receiver` opens `Expected`/`In Receiving` ASN (`Expected -> In Receiving`); 3-way scan + batch form (`AC-03`) | `WorkspaceShell`, `BarcodeScanInput`, `SelectField`, `TextField`, `StatusBadge`, `DataTable`, `Button` | wireframe below |
| loading | Resolving scan, confirming `confirmReceiptBatch`, or `finishReceivingAsn` | `PageSkeleton` / `Button` (pending/disabled) | wireframe below |
| empty | N/A — ASN always has `>= 1` expected line (`AC-01`); zero receipts yet shows `0 / expected` progress | — | — |
| warning | Auto-detected expired `Batch` (warehouse IANA TZ) or `Batch Hold` routed to `quarantine` (`AC-04`) | `ErrorAlert` (`warning`), `SelectField` (`Quarantine` Bin) | wireframe below |
| validation | Stray non-scan input ignored, wrong-entity/unlisted SKU, missing/conflicting Batch/expiry, missing `Reason Code` (`AC-05`) | `ErrorAlert`, `BarcodeScanInput`, `TextField` / `SelectField` (`aria-invalid`) | wireframe below |
| error | `403` stale/non-Receiver, `409` ASN left `In Receiving` / frozen or full Bin, `429` rate limit (`AC-05`, `AC-13`) | `ErrorAlert`, `Button` | wireframe below |
| success | Receipt posted idempotently (key rotated, task summary shown) or `Finish Receiving` (`Closed` / `Discrepancy`) (`AC-03`, `AC-04`) | `Toast`, `StatusBadge`, `SCR-01` | wireframe below |

```text
+-----------------------------------------------------------------------+
| Header: ASN-2026-0001 [In Receiving]     [Print Label (SCR-04)]       |
+-----------------------------------------------------------------------+
| BarcodeScanInput (USB wedge / Camera / [Simulate Scan])               |
| ErrorAlert (warning if auto-quarantined expired/held Batch, or error) |
+-----------------------------------------------------------------------+
| Receipt Batch Form (tabular-nums):                                    |
|  [ASN Line / SKU * v] [Packaging v] [Batch Code] [Expiry Date]        |
|  [Quality: good | defect | quarantine] [Target Bin * (Zone-filtered)] |
|  [Quantity (Base UoM) *] [Reason Code (if defect/quarantine) + Note]  |
|  [Confirm Receipt Batch]                                              |
+-----------------------------------------------------------------------+
| Line Progress DataTable: SKU | Expected | Good | Defect/Quar | Remain |
| Sticky Footer: [Discrepancy Reason (if variance)] [Finish Receiving]  |
+-----------------------------------------------------------------------+
```

### SCR-04 — On-Demand Barcode Label Preview & Print

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Receiver`, `Dispatcher`, or `Picker` opens non-blocking modal/bottom-sheet from `SCR-01`/`SCR-03`/`SCR-07` (`AC-06`) | `FormDialog`, `NEW: LabelPrintDialog`, `SelectField`, `TextField`, `Button` | wireframe below |
| loading | Fetching `getLabelMetadata` or generating client-side `pdf-lib` PDF | `PageSkeleton` / `Button` (pending) | wireframe below |
| empty | N/A — opened with a pre-selected `SKU` or `Bin` (or `>= 1` item selector) | — | — |
| validation | Custom mm non-numeric, `<= 0`, or outside `30..210 mm` width x `20..297 mm` height, or `> 50` labels (`AC-07`) | `FormDialog`, `ErrorAlert`, `TextField` (`aria-invalid`) | wireframe below |
| error | `403` unauthorized role or `404` non-member/inactive entity (`AC-13`) | `FormDialog`, `ErrorAlert` | wireframe below |
| success | Vector Code128/QR SVG preview + local PDF downloaded; caller form state preserved (`AC-06`) | `Toast`, `NEW: LabelPrintDialog` | wireframe below |

```text
+-------------------------------------------------------+
| FormDialog / NEW: LabelPrintDialog                    |
| Title: Print Barcode / QR Labels                  [X] |
+-------------------------------------------------------+
| Target: [SKU + Batch/Expiry | Physical Bin] (<=50)    |
| Layout: (o) 58x40 mm  ( ) 100x50 mm  ( ) Custom ( ) A4|
| Custom (mm): [W: 30..210] x [H: 20..297]              |
| Copies: [1..50]                                       |
+-------------------------------------------------------+
| Live Vector SVG Preview (Code128 / QR + quiet zones)  |
+-------------------------------------------------------+
| [Close (Preserve Form)]          [Download Vector PDF]|
+-------------------------------------------------------+
```

### SCR-05 — Discrepancy Review & Closure View

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Warehouse Manager / Supervisor` opens `Discrepancy` ASN from `SCR-01` (`AC-08`) | `WorkspaceShell`, `DataTable`, `StatusBadge`, `SelectField`, `TextAreaField`, `Button` | wireframe below |
| loading | Loading `getAsn` or submitting `reopenDiscrepancyAsn` / `closeDiscrepancyAsn` | `PageSkeleton`, `Button` (pending) | wireframe below |
| empty | N/A — `Discrepancy` ASN always has lines and variance summary | — | — |
| validation | Closing without valid `closureReasonCode` (or missing note for `other`) (`AC-08`) | `ErrorAlert`, `SelectField` / `TextAreaField` (`aria-invalid`) | wireframe below |
| error | `403` non-Supervisor role, `404` non-member, `409` ASN not in `Discrepancy`, `429` rate limit (`AC-13`) | `ErrorAlert`, `Button` | wireframe below |
| success | Reopened (`-> SCR-03` append-only) or Closed (`-> SCR-01`, spawned tasks intact, `AC-14e`) | `Toast`, `SCR-03` / `SCR-01` | wireframe below |

```text
+-----------------------------------------------------------------------+
| Header: ASN-2026-0003 [Discrepancy]  Discrepancy Reason: Shortage     |
+-----------------------------------------------------------------------+
| Variance DataTable: SKU | Expected | Good | Defect | Quar | Delta     |
| Receipt Batches Audit Table + Spawned Putaway Tasks Summary           |
+-----------------------------------------------------------------------+
| Supervisor Actions:                                                   |
|  [Reopen for Append-Only Receiving]                                   |
|  --- OR ---                                                           |
|  [Closure Reason Code * v] [Explanation (if other)] [Approve & Close] |
+-----------------------------------------------------------------------+
```

### SCR-06 — Quarantine Stock & Disposition View

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Warehouse Manager / Supervisor` browses `defect`/`quarantine` `Stock Quant` balances in `Quarantine` Bins (`AC-08`) | `WorkspaceShell`, `FilterBar`, `DataTable`, `StatusBadge`, `SelectField`, `TextField`, `TextAreaField`, `Button` | wireframe below |
| loading | Initial load or submitting `createQuarantineDisposition` | `PageSkeleton`, `Button` (pending/disabled) | wireframe below |
| empty | Zero `defect`/`quarantine` balances in `Quarantine` Bins | `WorkspaceShell`, `EmptyState` | wireframe below |
| validation | Quantity `<= 0` or `> quantityOnHand`, or missing `reasonCode` / `other` explanation (`AC-08`) | `ErrorAlert`, `TextField` / `SelectField` (`aria-invalid`) | wireframe below |
| error | `403` non-Supervisor, `409` `Release to Good` on `Batch Hold` or expired lot (warehouse TZ) or frozen/inactive Bin (`AC-08`, `AC-14c`), `429` rate limit | `ErrorAlert`, `Button` | wireframe below |
| success | Disposition recorded (`Release to Good` spawns Putaway Task; `Write-off`/`Return` posts outflow) (`AC-08`) | `Toast`, `DataTable` | wireframe below |

```text
+-----------------------------------------------------------------------+
| Header: Quarantine Stock & Disposition (Warehouse Manager/Supervisor) |
+-----------------------------------------------------------------------+
| Quarantine Quants DataTable:                                          |
| Bin (Q-01) | SKU | Batch (Hold/Exp badge) | Quality | On-Hand | Act   |
+-----------------------------------------------------------------------+
| Disposition Panel (selected row):                                     |
|  Action: [Release to Good | Write-off / Scrap | Return to Supplier]   |
|  Quantity (1..OnHand): [___]  Reason Code *: [___ v]  Note: [___]     |
|  [Execute Disposition]                                                |
+-----------------------------------------------------------------------+
| Recent Quarantine Dispositions Audit DataTable                        |
+-----------------------------------------------------------------------+
```

### SCR-07 — Putaway Task Queue

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authenticated member (any of 9 roles) browses open/`In Progress` `Putaway Task` queue (`AC-09`, `AC-12`) | `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `DataTable`, `StatusBadge`, `Button` | wireframe below |
| loading | Initial SSR/hydration or queue refresh | `WorkspaceShell`, `PageSkeleton` | wireframe below |
| empty | Zero `Putaway Task` rows match current filters | `WorkspaceShell`, `FilterBar`, `EmptyState`, `Button` | wireframe below |
| error | `403` non-Picker claim, `404` non-member, `409` `TASK_ALREADY_CLAIMED` or worker already holds 1 `In Progress` task (`AC-10`), `429` rate limit | `WorkspaceShell`, `ErrorAlert`, `Button` | wireframe below |
| polling-paused | Tab hidden or user idle `> 90s` (`AC-12`, `0` background requests) | `WorkspaceShell`, `StatusBadge` (passive indicator) | wireframe below |

```text
+-----------------------------------------------------------------------+
| WorkspaceShell [Inbound | Putaway Queue | Quarantine]   [uk/en] [Role]|
| ActiveCartBanner (if worker holds In Progress task / cart under other)|
+-----------------------------------------------------------------------+
| FilterBar: [Search Task/SKU...] [Status v] [Assignee v] [Reset]       |
| Actions: [Print Labels (SCR-04)]                                      |
+-----------------------------------------------------------------------+
| DataTable (desktop table / <768px stacked cards):                     |
| Task# | SKU | Qty | Source Bin -> Target Bin (or Needs Target Bin) |  |
| [Open]      | [Claim (Picker)]                                        |
| [In Progress] (Picker X) | [Resume (if owner)] [Reclaim (Supervisor)] |
+-----------------------------------------------------------------------+
```

### SCR-08 — Putaway Task Execution View

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Picker / Storekeeper` executes claimed `In Progress` task: Step 1 scan source Bin -> `cart_user_<id>`; Step 2 scan suggested `Storage` Bin (`AC-09`) | `WorkspaceShell`, `ActiveCartBanner`, `BarcodeScanInput`, `StatusBadge`, `SelectField`, `TextAreaField`, `Button` | wireframe below |
| loading | Submitting `pickupPutawayTask`, `completePutawayTask`, or `abortPutawayTask` | `PageSkeleton` / `Button` (pending/disabled) | wireframe below |
| empty | N/A — execution view always binds to a single claimed `Putaway Task` | — | — |
| warning | Target `Storage` Bin hit `Soft Freeze` (auto-redirected) or task is `Needs Target Bin` (`AC-09`, `AC-14b`) | `ErrorAlert` (`warning`), `StatusBadge` | wireframe below |
| validation | Manual target-`Bin` override submitted without valid `overrideReasonCode` or `other` explanation (`AC-10`) | `ErrorAlert`, `SelectField` / `TextAreaField` (`aria-invalid`) | wireframe below |
| error | `403` stale/wrong role, `409` source stock unavailable / frozen / non-Storage / wrong static SKU / over-capacity / zero source-zone bins on abort (`AC-10`), `429` | `ErrorAlert`, `Button` | wireframe below |
| success | Stock placed into `Storage` Bin (or aborted cleanly to source zone); clears `ActiveCartBanner` and returns to `SCR-07` (`AC-09`) | `Toast`, `SCR-07` | wireframe below |

```text
+-----------------------------------------------------------------------+
| Header: Putaway Task #3001 [In Progress]   SKU | Qty | Batch          |
+-----------------------------------------------------------------------+
| ErrorAlert (warning if Soft Freeze redirected or Needs Target Bin)    |
| Step 1 (if not picked up): Scan Source Bin [R-01-01-1-1]              |
|   BarcodeScanInput (USB wedge / Camera / [Simulate Scan]) -> [Pickup] |
| Step 2 (in cart_user_<id>): Scan Target Storage Bin [S-02-01-1-1]     |
|   BarcodeScanInput -> [Complete Putaway]                              |
|   OR Override Bin: [Storage Bin v] [Override Reason * v] [Note]       |
+-----------------------------------------------------------------------+
| Footer (>=44px): [Abort & Return to Source Zone]                      |
+-----------------------------------------------------------------------+
```

### SCR-09 — Stalled Putaway Task Reclaim Dialog

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Warehouse Manager / Supervisor` opens Reclaim dialog from `SCR-07` for an `In Progress` task (`AC-11`) | `FormDialog`, `SelectField`, `TextAreaField`, `ErrorAlert` (info: cart balance), `Button` | wireframe below |
| loading | Submitting `reclaimPutawayTask` | `FormDialog`, `Button` (pending/disabled) | wireframe below |
| empty | N/A — dialog always binds to a selected `In Progress` task | — | — |
| validation | Missing `reasonCode` or missing explanation when `reasonCode = 'other'` (`AC-11`) | `FormDialog`, `ErrorAlert`, `SelectField` / `TextAreaField` (`aria-invalid`) | wireframe below |
| error | `403` non-Supervisor, `409` task no longer `In Progress` or zero active unfrozen source-zone bins while stock is in `cart_user_<id>` (`AC-11`), `429` | `FormDialog`, `ErrorAlert`, `Button` | wireframe below |
| success | Task reclaimed, virtual cart cleared (if picked up), task re-queued `open` in `SCR-07` (`AC-11`) | `Toast`, `SCR-07` | wireframe below |

```text
+-------------------------------------------------------+
| FormDialog (modal >=768px / bottom-sheet <768px)      |
| Title: Reclaim Stalled Putaway Task               [X] |
+-------------------------------------------------------+
| Info: Assigned to Picker X | Cart stock: 50 units     |
| ErrorAlert (if validation / 403 / 409 / 429)          |
| [Reclaim Reason Code * v]                             |
| [Explanation (required if "other")]                   |
+-------------------------------------------------------+
| Sticky Footer (>=44px): [Cancel]   [Confirm Reclaim]  |
+-------------------------------------------------------+
```

## New components

| Component | Why no existing primitive fits | Registered in design-system |
|---|---|---|
| `LabelPrintDialog` | Browser-local vector Code128/QR SVG preview + `pdf-lib` exact-mm/A4 PDF generator in `src/shared/labels/` (shared across `inbound` and `tasks` without import cycles per `ADR-0006`) | registered (`docs/design-system.md`) |
