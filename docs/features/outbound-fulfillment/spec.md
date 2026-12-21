---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-21"
feature_size: "L"
---

# Spec — outbound-fulfillment

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Reference module / docs / channels used:** [docs/idea-brief.md](../../idea-brief.md), [docs/roadmap.md](../../roadmap.md), [docs/architecture-map.md](../../architecture-map.md), [docs/features/inventory-ledger/spec.md](../inventory-ledger/spec.md), [docs/features/inbound-receiving/spec.md](../inbound-receiving/spec.md).

## 1. Context

Manual-rack warehouse teams and solo technical evaluators need a bilingual (`uk` default, `en`), mobile-and-desktop outbound fulfillment workflow—from creating a customer `Outbound Order` and reserving shelf stock via `FEFO / FIFO Allocation`, through VIP prioritization, `Pick Sequence` snake-route picking into a virtual cart (`cart_user_<id>`) with 3-way barcode scanning (`USB` keyboard-wedge, mobile camera, and 1-tap `Simulate Scan`), `Short-Pick` exception handling, independent `Checker` verification and `Packer` parceling with vector package labels, `Loader / Shipper` loading write-off to `shipped`, and mandatory `Putback Task` return-to-stock on post-pick cancellations. Without per-order bound transit reservations, strict role handoffs, and atomic exception recovery, outbound shipping suffers from phantom stock stranded in carts, recalled or expired lots leaving the dock, double-shipped orders, and mixed-order stock collisions in shared `Packing` and `Expedition` bins.

With multi-tenant workspace and 9-role isolation shipped in Step 2, 5-level `Zone` and `Bin` topology shipped in Step 3, `SKU`, `SKU Packaging`, `Batch` / `Batch Hold`, and `Partner` master data shipped in Step 4, the sole-owner three-counter `Stock Quant` / zero-sum `Stock Ledger` engine shipped in Step 5, and the shared atomic task queue, 3-way barcode input, and client-side vector label generator shipped in Step 6, Step 7 (`outbound-fulfillment`) completes the core physical warehouse loop and unlocks Blind cycle counts and `Short-Pick` recount resolution (Step 8) as well as the Evaluator Sandbox Warehouse seeder and operational dashboards (Step 9).

Grounded in the owner-accepted product direction from `docs/idea-brief.md`, Step 7 scope in `docs/roadmap.md`, and clean-context failure-mode critique (8 floor and concurrency failure modes addressed up front), this feature commits to: (1) a strict `Outbound Order` lifecycle (`New -> Allocated -> In Picking -> Picked -> Checked -> Packed -> Shipped`, or `Cancelled`) with all-or-nothing 100% `FEFO / FIFO Allocation` at `New -> Allocated` and live re-validation of `Batch` expiry, `Batch Hold`, and `Soft Freeze` at picking claim and scan; (2) explicit per-order bound transit reservations across `cart_user_<id>`, active `Packing` Zone `Bin` locations, and active `Expedition` Zone `Bin` locations so co-mingled multi-order stock never collides; (3) atomic `Short-Pick` recovery that immediately places `Soft Freeze` on the source `Bin`, releases unpicked reservations, queues at most one open blind recount task per `Bin` (consumed by Step 8), and attempts alternate-Bin `FEFO / FIFO Allocation`—allowing the `Picker / Storekeeper` to continue as `Short-Shipped` with a mandatory `Reason Code` when at least 1 `Base UoM` is picked across the order (or auto-cancelling when total picked quantity is 0); (4) distinct `Checker` verification (with `Reason Code` discrepancy holds escalated to `Warehouse Manager / Supervisor` for `Short-Shipped` + `Quarantine`/`lost_and_found` disposition or `Cancelled` + `Putback Task`) and `Packer` multi-parcel packing (`1/N..N/N` `Shipping Parcel` labels reusing Step 6's client-side vector printing) followed by mandatory scan-every-parcel `Loader / Shipper` confirmation; and (5) strict cancellation authority where `WMS Operator / Dispatcher` or `Warehouse Manager / Supervisor` may cancel pre-pick (`New` / `Allocated`), whereas post-pick cancellation (`In Picking`..`Packed`) is `Warehouse Manager / Supervisor`-only with a mandatory `Reason Code`, immediately invalidating any active pick and spawning mandatory `Putback Task` work (cart-origin tasks bound to the holding worker).

Traceability: preserves owner-accepted constraints from `docs/idea-brief.md` (`§2`, `§3`, `§5`, `§6`, `§7`), Step 7 scope and Open Decision D2 label-printing reuse from `docs/roadmap.md`, and the single-owner inventory boundary, `FEFO / FIFO Allocation`, reservation-relocation hook, shared task queue, and `Active Task/Cart Banner` rules established in [inventory-ledger/spec.md](../inventory-ledger/spec.md) and [inbound-receiving/spec.md](../inbound-receiving/spec.md).

## 2. Goals

- Deliver an end-to-end, concurrency-safe outbound fulfillment loop (`New` through `Shipped` and `Cancelled`) across mobile and desktop that preserves zero-sum `Stock Ledger` reconciliation and explicit per-order bound transit reservations from `Storage` through `cart_user_<id>`, `Packing`, and `Expedition`.
- Protect order accuracy and shelf integrity under real-world floor exceptions—including `Short-Pick` `Soft Freeze` and auto-reallocation, `Batch Hold` / expiry re-checks, `Checker` discrepancy escalation, multi-parcel `Shipping Parcel` scan verification, and mandatory post-pick `Putback Task` recovery—without stranding virtual carts or stalling manual-rack teams.
- Provide clear, bilingual (`uk` default, `en`) role-scoped operational workspaces and live queue visibility for `WMS Operator / Dispatcher`, `Warehouse Manager / Supervisor`, `Picker / Storekeeper`, `Checker`, `Packer`, and `Loader / Shipper` while respecting free-tier idle/visibility-gated refresh limits.

## 3. Non-goals

- Multi-order wave, batch, cluster, and zone picking strategies — explicitly excluded per `docs/idea-brief.md` `§5` so manual-rack MVP execution stays focused on single-order `Pick Sequence` snake-route picking.
- Automatic child-backorder document splitting, standalone Customer Returns (RMA) after `Shipped`, and cross-docking — excluded to keep the `Outbound Order` state machine clean; unfulfilled shortages are resolved via `Short-Shipped` completion or manual re-ordering.
- Nested LPN container hierarchies (`Pallet -> Box -> SKU`), carrier API rate-shopping / tracking webhooks, Yard Management (YMS) dock scheduling, and hardware scale/conveyor integrations — `Shipping Parcel` labels (`1/N..N/N`) verify outbound loading without introducing container-nesting inventory hierarchies or external carrier dependencies.
- Blind cycle-count execution UI and supervisor recount adjustment queues — belong to Step 8 (`audit`); Step 7 queues at most one open blind recount trigger per `Short-Pick` frozen `Bin` for Step 8 to execute.

## 4. User stories

### US-01: Create, edit, allocate, and pre-pick cancel Outbound Orders
**As a** WMS Operator / Dispatcher
**I want** to create a `New` `Outbound Order` for an active `Partner` (`customer` or `both`) with one or more `SKU` lines (in integer `Base UoM` or valid active `SKU Packaging` multiples), edit or delete it while in `New`, run all-or-nothing 100% `FEFO / FIFO Allocation` (`New -> Allocated`), or cancel a pre-pick order (`New` or `Allocated` to `Cancelled`) releasing allocations immediately
**So that** customer orders enter floor execution only when full sellable stock is reserved and pre-pick cancellations free shelf inventory cleanly without creating unnecessary floor work.

### US-02: Prioritize VIP orders, resolve holds and discrepancies, reclaim stalled picks, and cancel post-pick orders
**As a** Warehouse Manager / Supervisor
**I want** to mark or clear VIP priority on `New` or `Allocated` `Outbound Order` records, resolve `Checker` discrepancy holds (approving `Short-Shipped` with damaged units moved to `Quarantine` and verified physical shortages written off to `lost_and_found`, or cancelling with a `Putback Task`), resolve `Batch Hold` or expired-lot picking holds (re-allocating after hold lift or replenishment, approving `Short-Shipped` if at least 1 `good` unit is already picked, or cancelling with `Putback Task`), reclaim stalled `In Picking` tasks and virtual carts, and cancel post-pick orders (`In Picking`, `Picked`, `Checked`, or `Packed` to `Cancelled`) with a mandatory `Reason Code` spawning mandatory `Putback Task` work
**So that** urgent orders jump the queue and every floor exception, lot hold, or late cancellation is resolved under auditable supervisor oversight with zero stranded transit stock.

### US-03: Claim and execute snake-route picking with Short-Pick handling
**As a** Picker / Storekeeper
**I want** to claim a single-order picking task atomically from the shared queue (VIP-first), follow `Pick Sequence` snake-route order, scan `Bin` and `SKU` / `SKU Packaging` barcodes via 3-way input (`USB` keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`) to move bound stock into `cart_user_<id>`, report any `Short-Pick` (triggering immediate `Soft Freeze`, unpicked reservation release, at most one open blind recount task, automatic alternate-`Bin` re-allocation, or `Short-Shipped` continuation with a mandatory `Reason Code` when at least 1 `Base UoM` is picked), and drop off picked goods into an active `Packing` Zone `Bin` (`In Picking -> Picked`)
**So that** orders are picked efficiently in physical walking order without double-claiming, stale-lot picks, or stalled floor workflows when shelf stock is short.

### US-04: Verify picked Outbound Orders and flag Checker discrepancies
**As a** Checker
**I want** to verify picked `Outbound Order` contents item-by-item at the `Packing` Zone `Bin` using 3-way barcode scanning (`Picked -> Checked`), or flag physical shortages or damaged items with a mandatory `Reason Code` placing the order on discrepancy hold for `Warehouse Manager / Supervisor` resolution
**So that** picking mistakes and damaged goods are caught before boxing and never leave the warehouse unverified.

### US-05: Pack verified orders into Shipping Parcels, print labels, and stage to Expedition
**As a** Packer
**I want** to pack a `Checked` `Outbound Order` into one or more numbered `Shipping Parcel` packages (`1/N..N/N`), preview and generate on-demand client-side vector Code128 / QR package labels (`58x40 mm`, `100x50 mm`, custom millimeter bounds, or A4 sheets), and move all parcels into an active `Expedition` Zone `Bin` (`Checked -> Packed`) while preserving per-order bound transit reservations
**So that** single-box and multi-box shipments are clearly labeled and staged for loading without external printer hardware bridges or nested LPN overhead.

### US-06: Verify Shipping Parcel loading and execute final shipment write-off
**As a** Loader / Shipper
**I want** to scan every distinct `Shipping Parcel` label (`1/N` through `N/N`) staged at the `Expedition` Zone `Bin` and atomically confirm truck loading (`Packed -> Shipped`), writing off the order's bound transit stock to Virtual Location `shipped`
**So that** incomplete multi-box shipments and duplicate write-offs are prevented and every dispatched unit balances to zero in the `Stock Ledger`.

### US-07: Claim and execute Putback Tasks for cancelled post-pick orders
**As a** Picker / Storekeeper
**I want** to execute mandatory `Putback Task` records spawned by post-pick `Cancelled` orders (bound to the holding worker for `cart_user_<id>` origin, or claimable from the shared queue for `Packing` or `Expedition` origin) to return cancelled transit stock to `Putaway Rule`-suggested `Storage` `Bin` locations (with `Soft Freeze` redirection, `Needs Target Bin` fallback, or manual override with a mandatory `Reason Code`)
**So that** cancelled outbound inventory returns promptly to sellable shelves and virtual carts and staging bins never accumulate orphaned stock.

### US-08: Monitor live Outbound Order fulfillment and picking/putback task queues across roles
**As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** to browse, search, and filter tenant-scoped `Outbound Order` records (status, `Partner`, `SKU`, VIP priority, `Short-Shipped` and discrepancy indicators, `Shipping Parcel` counts) and outbound picking / `Putback Task` queues in `uk` (default) or `en` across mobile and desktop with idle/visibility-gated auto-refresh
**So that** every operational role has real-time outbound visibility without exceeding free-tier compute limits.

## 5. Acceptance criteria

### AC-01 (US-01) — happy
**Given** an authorized WMS Operator / Dispatcher is working in an active warehouse with an active customer Partner (tagged `customer` or `both`) and active catalog SKU items with sufficient `Available Stock` in active unfrozen `Storage` Bin locations
**When** the WMS Operator / Dispatcher creates a `New` `Outbound Order` with one or more SKU lines (specified in integer `Base UoM` or valid active `SKU Packaging` multiples), edits or removes it while in `New`, executes all-or-nothing 100% `FEFO / FIFO Allocation` (`New` to `Allocated`), or cancels a pre-pick order (`New` or `Allocated` to `Cancelled`)
**Then** the system persists the `Outbound Order` within that warehouse, reserves 100% of every line's requested quantity through the single-owner inventory boundary bound explicitly to that order, spawns one open single-order picking task in the shared queue upon `Allocated`, and on pre-pick cancellation atomically releases all shelf allocations back to `Available Stock` without spawning any `Putback Task`.

### AC-02 (US-01) — error
**Given** an authorized WMS Operator / Dispatcher is creating, editing, allocating, or cancelling an `Outbound Order` in the active warehouse
**When** the WMS Operator / Dispatcher selects an inactive or supplier-only Partner, submits zero lines or duplicate SKU lines, enters a non-positive or non-integer `Base UoM` quantity, references an inactive SKU or mismatched `SKU Packaging`, attempts to edit or remove an order after it has left `New`, or attempts to allocate an order when any line lacks sufficient eligible `good` `Available Stock` in active unfrozen `Storage` Bin locations (excluding expired lots in warehouse-local time and `Batch Hold` lots)
**Then** the system blocks the action atomically with zero allocation mutations, keeps the order in `New` on allocation shortfall, and explains in plain language which validation rule failed or the exact per-SKU available shortfall.

### AC-03 (US-02) — happy
**Given** an authorized Warehouse Manager / Supervisor is reviewing active `Outbound Order` records and floor picking tasks in the active warehouse
**When** the Warehouse Manager / Supervisor toggles VIP priority on a `New` or `Allocated` order, resolves a `Batch Hold` or expired-lot picking hold (by triggering re-allocation once eligible stock is available or the `Batch Hold` is lifted, approving `Short-Shipped` with a mandatory `Reason Code` when at least 1 `good` unit has already been picked, or cancelling the order with a mandatory `Reason Code`), cancels a post-pick order (`In Picking`, `Picked`, `Checked`, or `Packed` to `Cancelled`) with a mandatory `Reason Code` (or explanation when `other`), or reclaims a stalled `In Picking` picking task with a mandatory `Reason Code`
**Then** toggling VIP priority moves the order's open picking task ahead of standard-priority tasks in the shared queue; resolving a `Batch Hold` or expired-lot picking hold cleanly resumes picking, advances `Short-Shipped` without leaving held or expired lots allocated, or cancels with allocation release and `Putback Task` for any already-picked units; post-pick cancellation atomically invalidates any active picking task (immediately blocking further pick scans or drop-offs with a clear "Order Cancelled" notice), releases any remaining unpicked shelf allocations, snapshots all order stock currently held in `cart_user_<id>`, `Packing`, or `Expedition`, and spawns mandatory `Putback Task` work (binding cart-origin `Putback Task` records to the holding worker with supervisor reassignment only after physical handoff); and reclaiming a stalled `In Picking` task releases an empty claim back to the open queue or recovers held cart stock cleanly without stranding virtual-cart balances.

### AC-04 (US-03) — happy
**Given** an authorized Picker / Storekeeper opens the shared task queue in an active warehouse containing an open picking task for an `Allocated` `Outbound Order` and at least one active unfrozen `Packing` Zone Bin
**When** the Picker / Storekeeper claims the picking task (ordered VIP-first, then oldest), follows the `Pick Sequence` snake-route order across allocated `Storage` Bin locations, scans each `Bin` and `SKU` or `SKU Packaging` barcode via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` to transfer each picked quantity into `cart_user_<id>`, and drops off the completed order into an active unfrozen `Packing` Zone Bin (auto-preselected when only one active `Packing` Bin exists, otherwise scanned or selected)
**Then** claiming atomically assigns the task to at most one Picker / Storekeeper (enforcing at most one active `In Progress` floor task per worker in the warehouse) and transitions the order to `In Picking`, each pick scan atomically moves stock from the allocated `Storage` Bin into `cart_user_<id>` preserving an explicit per-order bound transit reservation and balanced `Stock Ledger` entries, and drop-off transfers the order's bound cart stock into the chosen `Packing` Bin and transitions the order to `Picked`.

### AC-05 (US-03) — happy
**Given** an authorized Picker / Storekeeper is executing an `In Picking` task and discovers a `Short-Pick` where the physical quantity in the allocated `Storage` Bin is lower than the allocated quantity
**When** the Picker / Storekeeper records the actual physical quantity found and triggers `Short-Pick`
**Then** the system atomically places `Soft Freeze` on that source `Bin`, releases the unpicked reservation on the frozen `Bin` so future audit write-offs are never blocked, queues at most one open blind recount task for that `Bin` (deduplicating concurrent `Short-Pick` triggers on the same `Bin` for Step 8), and attempts automatic alternate-Bin `FEFO / FIFO Allocation` in the same warehouse—updating the picking route seamlessly if alternate stock covers the shortfall, or, when no alternate stock exists, letting the Picker / Storekeeper select a mandatory `Reason Code` and confirm continuing as `Short-Shipped` (requiring at least 1 `Base UoM` picked across the entire order) or automatically cancelling the order with that `Reason Code` when total picked quantity across the entire order including `cart_user_<id>` is zero.

### AC-06 (US-03) — error
**Given** an authorized Picker / Storekeeper is claiming or executing a picking task in the active warehouse
**When** the worker scans a malformed barcode, wrong `Bin`, wrong `SKU`, or wrong `Batch`, attempts to pick more than the allocated line quantity, encounters a previously allocated `Batch` that became expired (against the warehouse's local calendar date) or placed under `Batch Hold` or a source `Bin` that received `Soft Freeze` before pickup, attempts to drop off into a non-`Packing`, inactive, or `Soft Freeze` `Bin`, or attempts to complete picking as `Short-Shipped` with zero total picked units
**Then** the system blocks the invalid scan or drop-off atomically with a clear plain-language explanation without mutating stock, blocks picking held or expired lots while automatically attempting alternate-Bin `FEFO / FIFO Allocation` (or placing the order on supervisor hold if no eligible stock exists), and refuses zero-unit `Short-Shipped` completion.

### AC-07 (US-04) — happy
**Given** an authorized Checker opens a `Picked` `Outbound Order` staged at an active `Packing` Zone Bin
**When** the Checker scans every picked `SKU` or `SKU Packaging` item-by-item via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` matching the exact picked quantities and confirms verification
**Then** the system transitions the `Outbound Order` from `Picked` to `Checked`, records the Checker's verification audit trail, and preserves the order's explicit bound transit reservations in the `Packing` Zone Bin ready for packing.

### AC-08 (US-04, US-02) — happy
**Given** an authorized Checker discovers a physical shortage or damaged item while verifying a `Picked` `Outbound Order` at a `Packing` Zone Bin
**When** the Checker logs the discrepancy with a mandatory `Reason Code` (placing the order on discrepancy hold and blocking packing), and an authorized Warehouse Manager / Supervisor resolves the hold by either approving `Short-Shipped` or cancelling the order (`Cancelled`) with a mandatory `Reason Code`
**Then** on `Short-Shipped` approval the system atomically releases the order's bound reservation for discrepancy units, transfers physically damaged units to an active unfrozen `Quarantine` Zone Bin with `defect` `Quality Status`, records a compensating `lost_and_found` write-off for verified physical shortages, and advances the order to `Checked` only when at least 1 `good` unit remains (disallowing `Short-Shipped` when zero `good` units remain); on cancellation the system handles any damaged or missing units and spawns a mandatory `Putback Task` for all remaining `good` units in the `Packing` Bin.

### AC-09 (US-05) — happy
**Given** an authorized Packer opens a `Checked` `Outbound Order` staged at a `Packing` Zone Bin in a warehouse with at least one active unfrozen `Expedition` Zone Bin
**When** the Packer assigns all verified units across one or more numbered `Shipping Parcel` packages (`1/N` through `N/N`), previews and generates on-demand client-side vector Code128 or QR package labels (supporting thermal presets `58x40 mm` and `100x50 mm`, custom user-defined millimeter dimensions within scannable bounds, and A4 sheets without blocking packing), scans or selects an active unfrozen `Expedition` Zone Bin (auto-preselected when only one active `Expedition` Bin exists), and confirms staging
**Then** the system locks the `Shipping Parcel` count `N`, moves the order's bound transit stock and per-order reservation atomically from the `Packing` Bin to the `Expedition` Bin with balanced `Stock Ledger` entries, and transitions the `Outbound Order` from `Checked` to `Packed`.

### AC-10 (US-05) — error
**Given** an authorized Packer interacts with outbound packing in the active warehouse
**When** the Packer attempts to pack an order not in `Checked` state (including one under `Checker` discrepancy hold), create zero `Shipping Parcel` packages or leave verified units unassigned across parcels, enter invalid custom label millimeter dimensions outside scannable bounds, or stage parcels into a non-`Expedition`, inactive, or `Soft Freeze` `Bin`
**Then** the system blocks the operation and explains in plain language which packing, parcel-assignment, label-dimension, or destination-bin rule failed without altering order status or stock balances.

### AC-11 (US-06) — happy
**Given** an authorized Loader / Shipper opens a `Packed` `Outbound Order` with `N` `Shipping Parcel` packages staged at an `Expedition` Zone Bin
**When** the Loader / Shipper scans every distinct `Shipping Parcel` label (`1/N` through `N/N`) via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` and confirms loading onto outbound transport
**Then** the system atomically executes a single-winner transition from `Packed` to terminal `Shipped`, releases the order's bound transit reservation on the `Expedition` Bin, writes off the exact shipped quantities to Virtual Location `shipped` with balanced zero-sum `Stock Ledger` entries, and rejects any duplicate or concurrent confirmation attempts.

### AC-12 (US-06) — domain invariant
**Given** outbound operations are running in an active warehouse with shared `Packing` or `Expedition` Bin locations and concurrent floor workers
**When** a Loader / Shipper attempts to confirm loading before every distinct `Shipping Parcel` (`1/N` through `N/N`) is scanned or scans a parcel belonging to a different `Outbound Order`, any actor attempts to cancel or edit a `Shipped` order, a Picker / Storekeeper attempts to claim a picking or `Putback Task` while already holding an `In Progress` floor task, or a cancellation, discrepancy, or shipment attempts to consume bound transit stock belonging to another order co-mingled in the same `Packing` or `Expedition` `Bin`
**Then** the system blocks the action atomically and names the violated parcel-completeness, terminal-shipment, single-active-task, or per-order-reservation invariant in plain language, preserving exact per-order stock isolation and zero-sum ledger reconciliation.

### AC-13 (US-07) — happy
**Given** a post-pick `Cancelled` `Outbound Order` has spawned one or more mandatory `Putback Task` records holding cancelled transit stock in `cart_user_<id>`, a `Packing` Bin, or an `Expedition` Bin
**When** an authorized Picker / Storekeeper opens a cart-origin `Putback Task` bound to their own `cart_user_<id>` (or claims a staging-origin `Putback Task` from the shared queue), confirms source pickup if staged in `Packing` or `Expedition`, and places the stock into the `Putaway Rule`-suggested `Storage` `Bin`—or follows automatic `Soft Freeze` redirection, recovers a `Needs Target Bin` task, or manually overrides to another active unfrozen capacity-valid `Storage` `Bin` with a mandatory `Reason Code`
**Then** the system atomically clears the order's bound transit reservation, returns the stock to sellable `Available Stock` in the target `Storage` `Bin`, releases any expected-stock commitment, and records balanced zero-sum `Stock Ledger` entries.

### AC-14 (US-08) — happy
**Given** an authenticated warehouse member holding any of the 9 operational roles accesses the `Outbound Order` directory or picking and `Putback Task` queues on mobile or desktop
**When** the member browses, searches, or filters by status, Partner, SKU, VIP priority, `Short-Shipped` flag, discrepancy hold, or assignee
**Then** the system displays only records belonging to the active warehouse in `uk` (default) or `en`, maintains full desktop and mobile parity, and pauses periodic queue auto-refresh whenever the browser tab is hidden or the user is idle for more than 90 seconds.

### AC-15 (US-01, US-02, US-03, US-04, US-05, US-06, US-07, US-08) — authorization
**Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via `Role Switcher` to an operational role without mutation authority for the requested outbound action
**When** the caller reads outbound orders, parcels, or tasks for a non-member warehouse, attempts order creation, editing, deletion, allocation, or pre-pick cancellation as a role other than `WMS Operator / Dispatcher` (with pre-pick cancellation also permitted for `Warehouse Manager / Supervisor`), attempts VIP priority toggle, post-pick cancellation, `Checker` discrepancy resolution, or stalled task reclaim as a role other than `Warehouse Manager / Supervisor`, attempts picking or `Putback Task` execution as a role other than `Picker / Storekeeper`, attempts order checking or discrepancy flagging as a role other than `Checker`, attempts parceling, package label printing, or `Expedition` staging as a role other than `Packer`, or attempts parcel load verification or `Shipped` write-off as a role other than `Loader / Shipper`
**Then** the system hides non-member warehouse existence completely and denies unauthorized or stale-tab role mutations with a clear authorization explanation without mutating any order, task, or stock balance.

### AC-16 (US-01, US-02, US-03, US-04, US-05, US-06, US-07) — cross-context
**Given** `outbound-fulfillment` operates alongside `inventory`, `topology`, `catalog`, `tasks`, and `warehouses` in the same warehouse
**When** (a) a Picker / Storekeeper manually moves `allocated` `Storage` stock between physical `Storage` Bin locations; (b) a Warehouse Manager / Supervisor places `Soft Freeze` on or attempts to deactivate a `Bin` that is the last active `Packing` or `Expedition` `Bin` while in-flight outbound orders exist, or places `Soft Freeze` on a `Storage` `Bin` holding unpicked `Allocated` stock or targeted by an open `Putback Task`; (c) a Warehouse Manager / Supervisor places a `Batch Hold` on a `Batch` reserved by an unpicked `Outbound Order`; (d) a System Administrator attempts to revoke a member's `Picker / Storekeeper` role or remove the member, or an invited Account Holder attempts voluntary warehouse departure, while holding an `In Progress` picking or `Putback Task` or non-empty `cart_user_<id>`; (e) a member holding an `In Progress` picking or `Putback Task` or non-empty `cart_user_<id>` switches active role via `Role Switcher`; or (f) outbound fulfillment stages bound transit stock across `cart_user_<id>`, `Packing` Zone `Bin`, and `Expedition` Zone `Bin` locations and executes final dispatch from an `Expedition` Zone `Bin` to Virtual Location `shipped`
**Then** (a) the manual move atomically updates the affected `Outbound Order` allocation pointers to the destination `Bin` (oldest order first on split allocations); (b) deactivating or freezing the last active `Packing` or `Expedition` `Bin` with in-flight orders is blocked, while `Soft Freeze` on a `Storage` `Bin` redirects `Putback Task` targets and triggers alternate-Bin re-allocation for unpicked lines; (c) `Batch Hold` blocks subsequent picking of that `Batch` at claim or scan and triggers re-allocation or supervisor hold; (d) role revocation, member removal, and voluntary departure are blocked until the active task and cart are cleared or supervisor-reclaimed; (e) the workspace shell displays the persistent `Active Task/Cart Banner` with a resume action until cleared; and (f) all bound transit transfers (`cart_user_<id>` to `Packing` `Bin` to `Expedition` `Bin`) and `Loader / Shipper` final write-offs (`Expedition` `Bin` to `shipped`) execute exclusively through the extended single-owner `inventory` boundary preserving zero-sum `Stock Ledger` reconciliation.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Latency p95 outbound writes (order create/edit, pick scan, `Checker` verify, `Packer` stage, `Loader / Shipper` ship, `Putback Task` complete) | ≤ 300 ms | Server action / handler duration telemetry (p95) |
| Latency p95 `FEFO / FIFO Allocation`, `Short-Pick` auto-reallocation, and post-pick cancellation with `Putback Task` spawn | ≤ 400 ms | Server action / handler duration telemetry (p95) |
| Latency p95 `Outbound Order` list & picking / `Putback Task` queue browse/filter (up to 2,000 orders/tasks) | ≤ 200 ms | Server render / query duration telemetry (p95) |
| Latency p95 client-side `Shipping Parcel` barcode label preview & vector PDF generation (up to 50 labels) | ≤ 400 ms | Client-side browser timing metric / E2E check |
| Throughput | ≥ 25 req/s per instance | Integration / smoke load check in CI |
| Availability | 99.5% | Monthly hosted availability window (aligned with `$0` free-tier ceiling) |
| Concurrency & idempotency safety | 0 double-claimed picking or `Putback Task` records, 0 double-shipped orders, 0 stranded virtual-cart balances after cancellation or reclaim, 0 cross-order transit reservation collisions, and 0 non-zero `Stock Ledger` drifts | Integration concurrency test suite in CI |
| Polling & `$0` compute hygiene | 0 background queue polling requests while browser tab is hidden or user is idle > 90 seconds; active polling interval 8–10 seconds | Automated client polling unit/E2E check |
| Mobile & desktop layout stability | CLS ≤ 0.1 and touch targets ≥ 44px on mobile (< 768px) | Automated desktop + mobile E2E checks |

## 6.1 Security / privacy

- **Data classification:** `internal` — operational customer `Outbound Order` records, `Shipping Parcel` labels, discrepancy holds, and picking / `Putback Task` assignments belonging to a specific tenant warehouse.
- **Personal data touched:** None directly new; `Partner` customer references and `Account Holder` actor identities are already managed by catalog and authentication.
- **AuthZ/AuthN impact:** Every outbound and task read requires active warehouse membership; every mutation re-verifies the caller's active role inside the warehouse (`WMS Operator / Dispatcher` for order create/edit/delete/allocate/pre-pick cancel, `Warehouse Manager / Supervisor` for VIP priority, pre-pick and post-pick cancel, `Checker` discrepancy resolution, and stalled task reclaim, `Picker / Storekeeper` for picking and `Putback Task` execution, `Checker` for order verification and discrepancy flagging, `Packer` for parceling, package label printing, and `Expedition` staging, and `Loader / Shipper` for parcel load verification and `Shipped` write-off); all queries and locks are strictly scoped to the caller's active warehouse.
- **Abuse cases:**
  - Cross-tenant access: Non-members probing another warehouse's `Outbound Order` records, `Shipping Parcel` labels, or picking / `Putback Task` queues receive a hide-existence denial (`Not Found`) with zero disclosure.
  - Stale `Role Switcher` / cross-role escalation: Switching active roles or having a role revoked causes any in-flight or stale-tab pick, check, pack, ship, discrepancy approval, or post-pick cancel mutation to be denied immediately without altering stock or order state.
  - Duplicate shipment / scan replay spam: Single-winner atomic `Packed -> Shipped` transition blocks duplicate write-offs, and external outbound write mutations (order create/edit/allocate/cancel, pick scans, check/pack/ship confirmations, `Putback Task` actions) are rate-limited (`≤ 60 write requests per minute per (Account Holder, warehouse)`) via the shared persistent cross-instance rate limiter.
  - Malicious text injection in `Shipping Parcel` label rendering: Untrusted characters in `Partner` names, order numbers, `SKU` names, or `Reason Code` notes are safely escaped/encoded before vector Code128/QR and PDF generation so scanned or printed labels cannot inject markup or break layout boundaries.
- **Security review:** Required — L-sized cross-module feature introducing 6-role operational write boundaries, per-order bound transit reservations, and final stock write-offs.

## 7. Metrics / KPIs

- **End-to-end outbound fulfillment flow speed (mobile & desktop)** — baseline: 0 (new feature), target: ≤ 120 seconds to allocate a 3-line `Outbound Order`, pick via snake-route (`Simulate Scan`, camera, or USB), verify as `Checker`, pack 2 `Shipping Parcel` packages with vector labels, and ship as `Loader / Shipper` across both mobile and desktop viewports within 7 days of ship.
- **Outbound concurrency, Short-Pick & cancellation integrity pass rate** — baseline: 0 (greenfield module), target: 100% of concurrent task-claim, `Short-Pick` `Soft Freeze`/reallocation, `Checker` discrepancy disposition, post-pick `Putback Task`, and double-ship integration scenarios passing with 0 `Stock Ledger` reconciliation drift from day 1 of ship.
- **Shipping Parcel label scannability & multi-box verification accuracy** — baseline: 0 (new feature), target: 100% of generated `Shipping Parcel` (`1/N..N/N`) thermal (`58x40 mm`, `100x50 mm`), custom-size, and A4 PDF labels decoding accurately in `uk` and `en` and enforcing complete parcel scans before `Shipped` at ship.

## 8. Open questions

- [ ] When a `Checker` logs a discrepancy on a `Picked` `Outbound Order` and a `Warehouse Manager / Supervisor` resolves it by approving `Short-Shipped` with physically damaged units transferred to `Quarantine`, should the supervisor pick the target `Quarantine` Zone `Bin` inline in the resolution modal (auto-preselected when only one active `Quarantine` `Bin` exists) or auto-route via `Putaway Rule` Tier 1? Default now: auto-preselect via `Putaway Rule` Tier 1 with explicit supervisor confirmation or override when multiple active `Quarantine` `Bin` locations exist. — owner: Nazarii Lesniak, due: before sdd:ux-flows
- [ ] When a `Warehouse Manager / Supervisor` reclaims a stalled `In Picking` task where the `Picker / Storekeeper` has already scanned items into `cart_user_<id>`, should reclaim offer a choice between returning held cart stock via a `Putback Task` (and re-allocating/re-queuing the order) versus post-pick cancelling the order with a `Putback Task`, or always cancel the order? Default now: if `cart_user_<id>` is empty, release the claim back to the open picking queue; if the cart holds picked units, allow the supervisor to choose between cart recovery (`Putback Task` + order re-queue) or post-pick cancellation with `Putback Task`. — owner: Nazarii Lesniak, due: before sdd:design
