---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-15"
feature_size: "M"
---

# Spec — inbound-receiving

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Reference module / docs / channels used:** [docs/idea-brief.md](../../idea-brief.md), [docs/roadmap.md](../../roadmap.md), [docs/architecture-map.md](../../architecture-map.md), [docs/features/inventory-ledger/spec.md](../inventory-ledger/spec.md).

## 1. Context

Manual-rack warehouse teams and solo technical evaluators need a bilingual (`uk` default, `en`), mobile-and-desktop inbound receiving and putaway workflow—from creating an `ASN` through 3-way barcode scanning (USB keyboard-wedge, mobile camera, and 1-tap `Simulate Scan`), `Batch` and expiry validation, `defect` / `quarantine` / shortage / surplus exception capture with `Reason Code` justification, on-demand `SKU` and `Bin` barcode label printing, and atomic `Putaway Task` execution guided by `Putaway Rule` suggestions. Without structured receiving, discrepancy gates, and serialized floor task claiming, dock deliveries suffer from duplicate receipts, unrecorded damage, stranded expected stock, expired goods entering sellable shelves, and two workers claiming the same pallet at once.

With multi-tenant workspace and role isolation shipped in Step 2, 5-level `Zone` and `Bin` topology shipped in Step 3, `SKU`, `SKU Packaging`, `Batch` / `Batch Hold`, and `Partner` master data shipped in Step 4, and the sole-owner three-counter `Stock Quant` / zero-sum `Stock Ledger` engine shipped in Step 5, Step 6 (`inbound-receiving`) delivers the first live floor-operations loop and establishes the shared atomic task queue and 3-way barcode input reused by Outbound picking, packing, and shipping (Step 7) and the Evaluator Sandbox Warehouse seeder and dashboards (Step 9).

Grounded in the owner-accepted product direction from `docs/idea-brief.md`, targeted research on Open Decision D2 (browser print-CSS vs. client-side vector PDF label generation), and clean-context failure-mode critique, this feature commits to: (1) a two-step `ASN` lifecycle (`Draft -> Expected -> Cancelled` or `Expected -> In Receiving -> Received -> Closed` / `Discrepancy -> Closed`) where cancelling an `Expected` `ASN` persists a terminal `Cancelled` state without a `Reason Code`, exact 1:1 receipts transition to `Received` and auto-close cleanly to `Closed` without a `Reason Code`, while any shortage, surplus, `defect`, or `quarantine` receipt transitions to `Discrepancy` for `Warehouse Manager / Supervisor` closure with a mandatory `Reason Code`; (2) strict Step 5 inventory alignment where `good` stock is received into a `Receiving` Zone `Bin` and incrementally spawns one `Putaway Task` per confirmed receipt batch, whereas `defect` / `quarantine` stock (including automatically detected expired (evaluated strictly against the active warehouse's configured IANA timezone from `warehouses`) or `Batch Hold` arrivals) is received directly into an eligible `Quarantine` Zone `Bin` for `Warehouse Manager / Supervisor` `Quarantine Disposition` (`Release to Good`, `Write-off / Scrap`, or `Return to Supplier`); (3) single ownership of `Stock Quant` expected capacity exclusively by active `Putaway Task` records, with automatic `Soft Freeze` redirection, manual target-`Bin` override with `Reason Code`, non-blocking `Needs Target Bin` fallback when `Storage` is full, and `Warehouse Manager / Supervisor` reclaim for stalled virtual carts (`cart_user_<id>`); and (4) **Open Decision D2 resolved** via non-blocking, on-demand client-side vector barcode (Code128/QR) preview and exact-dimension PDF label generation for thermal presets (`58x40 mm`, `100x50 mm`), custom user-defined millimeter dimensions within scannable bounds, and A4 sheet layouts—ensuring consistent mobile and desktop printing with zero server rendering overhead and direct reuse in Step 7 packing labels.

Traceability: preserves owner-accepted constraints from `docs/idea-brief.md` (`§2`, `§3`, `§5`, `§6`, `§7`), Step 6 scope and Open Decision D2 from `docs/roadmap.md`, and the single-owner stock boundary, `Putaway Rule` cascade, `Quarantine` zone enforcement, and virtual-location posting primitives defined in [inventory-ledger/spec.md](../inventory-ledger/spec.md).

## 2. Goals

- Enable `WMS Operator / Dispatcher` and `Receiver` roles to manage inbound `ASN` deliveries end-to-end on mobile and desktop with zero phantom receipts, deterministic `Batch` / expiry protection, and auditable `Warehouse Manager / Supervisor` discrepancy and `Quarantine Disposition` control.
- Establish the shared, concurrency-safe floor task queue and 3-way barcode input (`USB` keyboard-wedge, mobile camera, and 1-tap `Simulate Scan`) so `Picker / Storekeeper` workers execute `Putaway Task` placement with automatic `Soft Freeze` redirection and zero double-claiming or stranded virtual carts.
- Provide reliable, non-blocking, on-demand `SKU` (with `Batch` / expiry) and `Bin` barcode label printing across mobile and desktop without hardware-bridge dependencies or server-side rendering cost.

## 3. Non-goals

- Yard Management (YMS), dock-door / ramp time-slot scheduling, carrier check-in portals, and EDI / ERP ASN auto-import — excluded per `docs/idea-brief.md` `§5` to keep MVP focused on manual-rack floor operations.
- Standalone Customer Returns (RMA) documents, multi-photo damage evidence galleries, and nested LPN container hierarchies (`Pallet -> Box -> SKU`) — stock is received directly into `Receiving` or `Quarantine` `Bin` locations and moved via `cart_user_<id>`.
- Direct raw-protocol thermal printer hardware bridges (ZPL / ESC-POS over Web Bluetooth, USB serial, or local print-agent daemons) — excluded in favor of cross-platform client-side vector preview and exact-dimension PDF printing that works across iOS, Android, and desktop browsers.
- Outbound order picking, checking, packing, shipping write-offs, and blind cycle-count tasks — belong to Steps 7 and 8, though both will reuse the shared task queue, 3-way barcode input, and label-printing capability established here.

## 4. User stories

### US-01: Create, edit, and release inbound ASN documents
**As a** WMS Operator / Dispatcher
**I want** to create a `Draft` `ASN` for an active `Partner` (`supplier` or `both`) with expected `SKU` lines (in `Base UoM` or `SKU Packaging` multiples), edit or delete it while in `Draft`, release it from `Draft` to `Expected`, or cancel an `Expected` `ASN` before receiving starts
**So that** incoming supplier deliveries are scheduled cleanly with verifiable expected quantities before trucks arrive at the dock.

### US-02: Receive ASN items using 3-way barcode scanning with Batch and quality capture
**As a** Receiver
**I want** to start receiving an `Expected` `ASN`, scan `SKU`, `SKU Packaging`, and `Bin` barcodes via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`, enter and validate `Batch` and expiry dates, idempotently confirm `good` receipts into a `Receiving` Zone `Bin` (spawning one `Putaway Task` per confirmed batch) and `defect` / `quarantine` (including automatically detected expired or `Batch Hold` lots) directly into a `Quarantine` Zone `Bin` with a mandatory `Reason Code`, and finish receiving into `Received` or `Discrepancy`
**So that** every physically unloaded unit is recorded accurately without duplicate postings, expired shelf contamination, or unlogged supplier variances.

### US-03: Print SKU and Bin barcode labels on demand
**As a** Receiver, WMS Operator / Dispatcher, or Picker / Storekeeper
**I want** to preview and generate on-demand vector Code128 / QR barcode labels for any active `SKU` (pre-receipt or received, with optional `Batch` and expiry date) and active `Bin` addresses using thermal presets (`58x40 mm`, `100x50 mm`), custom user-defined millimeter dimensions within scannable bounds, or A4 sheet layouts (single-item multi-copy or multi-item batches) on mobile or desktop without blocking receiving or losing unsaved receiving inputs
**So that** unlabeled goods and damaged shelf stickers can be labeled reliably on any printer size while keeping dock operations uninterrupted.

### US-04: Review and close ASN discrepancies and execute Quarantine Disposition
**As a** Warehouse Manager / Supervisor
**I want** to review `Discrepancy` `ASN` documents, either reopen them to `In Receiving` or approve and close them (`Discrepancy -> Closed`) with a mandatory `Reason Code`, and resolve `defect` / `quarantine` stock in `Quarantine` Zone `Bin` locations via `Quarantine Disposition` (`Release to Good` spawning a `Putaway Task`, `Write-off / Scrap`, or `Return to Supplier`)
**So that** receiving variances and damaged goods are resolved under auditable supervisor oversight without stranding stock in quarantine.

### US-05: Claim and execute Putaway Tasks with Soft-Freeze redirection and manual override
**As a** Picker / Storekeeper
**I want** to claim open `Putaway Task` items atomically from the shared queue, pick staged stock from the task's designated source `Bin` (`Receiving` Zone `Bin` from receipt or `Quarantine` Zone `Bin` from `Release to Good`) into `cart_user_<id>`, and place it into the `Putaway Rule`-suggested `Storage` `Bin`—receiving automatic redirection if the target `Bin` gets `Soft Freeze`, recovering `Needs Target Bin` tasks, or manually overriding to another active unfrozen capacity-valid `Storage` `Bin` with a mandatory `Reason Code` (or aborting and returning cart stock to the source `Bin` or an eligible active unfrozen `Bin` in the same source zone)
**So that** received and released goods move smoothly to optimal shelves without double-claiming, frozen-bin deadlocks, or shelf overflows.

### US-06: Reclaim stalled In-Progress Putaway Tasks and stranded virtual carts
**As a** Warehouse Manager / Supervisor
**I want** to reclaim a stalled `In Progress` `Putaway Task` with a mandatory `Reason Code` so that any stock held in the assigned worker's `cart_user_<id>` returns atomically to the task's source `Bin` (or an eligible active unfrozen `Bin` in the same source zone), target expected capacity is released, and the task returns to the open queue
**So that** an abandoned device, role change, or off-shift worker never strands physical stock inside a virtual cart.

### US-07: Track live ASN progress and Putaway Task queue visibility across roles
**As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** to browse, search, and filter tenant-scoped `ASN` documents, discrepancy summaries, and `Putaway Task` queue items in `uk` (default) or `en` across mobile and desktop with idle/visibility-gated auto-refresh
**So that** every warehouse role has real-time inbound and putaway visibility without exhausting free-tier compute limits.

## 5. Acceptance criteria

### AC-01 (US-01) — happy
**Given** an authorized WMS Operator / Dispatcher is working in an active warehouse with an active supplier Partner (tagged `supplier` or `both`) and active catalog SKU items
**When** the WMS Operator / Dispatcher creates a `Draft` `ASN` with one or more expected SKU lines (specified in integer `Base UoM` or valid active `SKU Packaging` multiples), edits or removes it while in `Draft`, releases it from `Draft` to `Expected`, or cancels an `Expected` `ASN` before any receiving begins
**Then** the system persists the `ASN` and its expected line quantities within that warehouse, transitions its lifecycle state cleanly (where cancelling an `Expected` `ASN` persists a terminal `Cancelled` state visible in `ASN` history without requiring a `Reason Code`), and makes `Expected` `ASN` documents visible for receiving without mutating any physical `Stock Quant` balances until dock receipt occurs.

### AC-02 (US-01) — error
**Given** an authorized WMS Operator / Dispatcher is creating, editing, releasing, or cancelling an `ASN` in the active warehouse
**When** the WMS Operator / Dispatcher selects an inactive or customer-only Partner, submits zero lines or duplicate SKU lines, enters a non-positive or non-integer `Base UoM` quantity, references an inactive SKU or mismatched `SKU Packaging`, or attempts to edit or remove an `ASN` that has already left `Draft` (or cancel an `ASN` once receiving has started)
**Then** the system blocks the action and explains in plain language which validation or lifecycle rule failed without altering existing `ASN` records.

### AC-03 (US-02) — happy
**Given** an authorized Receiver opens an `Expected` `ASN` in an active warehouse with at least one active, unfrozen `Receiving` Zone `Bin`
**When** one or more Receivers start receiving (`Expected` to `In Receiving`), scan a `SKU`, `SKU Packaging` (which pre-fills `Base UoM` quantity while permitting splits across quality statuses), or `Bin` barcode via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`, enter or confirm any required `Batch` and expiry date, submit each single-tuple receipt batch `(ASN line / SKU, optional Batch, Quality Status, target Bin, positive integer Base UoM quantity)` for `good` stock into an active unfrozen `Receiving` Zone `Bin` (concurrently across Receivers if multiple workers unload the same delivery), and finish receiving once all lines match expected quantities one-to-one
**Then** the system idempotently posts the inbound stock receipt through the single-owner inventory boundary, spawns exactly one `Putaway Task` per confirmed receipt batch (attaching the `Putaway Rule`-suggested `Storage` `Bin` with an expected-stock commitment, or marking the task `Needs Target Bin` without blocking receiving if all `Storage` `Bin` locations are full or frozen), and transitions the `ASN` to `Received` and automatically to `Closed` without requiring a `Reason Code`.

### AC-04 (US-02) — happy
**Given** an authorized Receiver is actively receiving an `In Receiving` `ASN` in an active warehouse with at least one active, unfrozen `Quarantine` Zone `Bin`
**When** the Receiver flags received units as `defect` or `quarantine` with a mandatory `Reason Code` (or scans or manually enters a `Batch` whose expiry date is earlier than the active warehouse's local calendar date (derived strictly from the warehouse's configured IANA timezone) or that is under `Batch Hold`, which the system automatically detects and routes as `quarantine` with a warning), records a shortage or surplus (comparing total physically received units `good + defect + quarantine` per `ASN` line against expected quantity so `defect`/`quarantine` units do not double-require a separate shortage reason, while posting full physically received `good` surplus quantities into `Receiving` with `Putaway Task` generation) with a mandatory `Reason Code`, and clicks Finish Receiving
**Then** the system requires the Receiver to confirm or scan an eligible active unfrozen `Quarantine` Zone `Bin` (never silently posting into a previously selected `Receiving` `Bin` and enforcing the same `Bin` active, unfrozen, `static`, and capacity checks), posts `defect` and `quarantine` receipts directly into that `Quarantine` Zone `Bin` (never placing expired or held lots into sellable `Storage`), transitions the `ASN` to `Discrepancy`, and locks further receipt scans on that `ASN` until a Warehouse Manager / Supervisor either reopens or closes it.

### AC-05 (US-02) — error
**Given** an authorized Receiver is operating the receiving terminal for an `In Receiving` `ASN`
**When** a USB keyboard-wedge barcode scan arrives while a non-scan numeric or text input is focused (whereas scans arriving in the dedicated scan input or while no form input is focused are routed to the scan handler), matches the wrong entity type, or references a `SKU` not listed on the `ASN`, the Receiver enters an existing warehouse `Batch` code with a conflicting expiry date (including supplying an expiry date for an existing batch recorded without one), supplies `Batch` or expiry fields for an untracked `SKU`, omits a mandatory `Batch` or expiry date for a batch-tracked or expiry-tracked `SKU`, submits `defect`, `quarantine`, shortage, or surplus without a valid `Reason Code` (or omits the explanation for `other`), submits a receipt into an inactive, `Soft Freeze`, capacity-violating, wrong-SKU `static`, or wrong-zone `Bin` (or when zero eligible active unfrozen `Receiving` or `Quarantine` Zone `Bin` locations exist for the selected `Quality Status`), or triggers a rapid duplicate confirmation submission of the same receipt batch
**Then** the system rejects malformed or wrong-entity scans without corrupting form inputs or submitting partial data, blocks invalid batch dates, missing reasons, unavailable target bins, or late receipt submissions after the `ASN` has left `In Receiving` with a clear plain-language error, and deduplicates repeated submissions of the same receipt confirmation attempt without collapsing two distinct physical receipt batches of identical `SKU` and quantity.

### AC-06 (US-03) — happy
**Given** an authorized Receiver, WMS Operator / Dispatcher, or Picker / Storekeeper opens on-demand label printing for any active `SKU` (pre-receipt from catalog/`ASN` or received, with optional `Batch` and expiry date) or active physical `Bin` in the active warehouse
**When** the actor selects a thermal preset (`58x40 mm` or `100x50 mm`), enters custom millimeter width and height dimensions within scannable bounds, or selects an A4 sheet layout (either N copies of one label or a multi-item batch of selected `SKU`/`Bin` labels up to 50 per sheet) and triggers preview or PDF generation on mobile or desktop
**Then** the system renders crisp vector labels locally in the browser—using Code128 for `Bin` addresses and non-batch `SKU` labels (falling back to the `SKU` code whenever its optional barcode is unset) and structured QR payloads encoding `SKU`, `Batch`, and expiry date for batch-bearing labels (so scanning them auto-populates `SKU`, `Batch`, and expiry)—with deterministic text truncation and mandatory barcode quiet-zone margins in both `uk` and `en`, preserves all unsaved receiving form state across preview and download, and never blocks receiving when no physical printer is connected.

### AC-07 (US-03) — error
**Given** an authorized actor is configuring custom millimeter dimensions for an on-demand `SKU` or `Bin` barcode label
**When** the actor enters non-numeric, zero, negative, or out-of-bounds width or height values that cannot preserve a scannable barcode and quiet zone or exceed maximum printable sheet dimensions
**Then** the system blocks label generation and explains the allowed millimeter bounds in plain language without discarding any active receiving inputs.

### AC-08 (US-04) — happy
**Given** an authorized Warehouse Manager / Supervisor reviews a `Discrepancy` `ASN` or `defect` / `quarantine` stock residing in an active unfrozen `Quarantine` Zone `Bin`
**When** the Warehouse Manager / Supervisor either reopens the `Discrepancy` `ASN` back to `In Receiving` for missed scans or approves and closes it (`Discrepancy` to `Closed`) with a mandatory `Reason Code`, or executes a `Quarantine Disposition` with a mandatory `Reason Code` (`Release to Good`, `Write-off / Scrap`, or `Return to Supplier`)
**Then** reopening unlocks dock scanning in append-only mode (prior confirmed receipt batches and `Stock Ledger` entries remain immutable; if additional scans bring all lines to exact 1:1 `good` fulfillment with zero `defect`/`quarantine` receipts, Finish Receiving transitions the `ASN` to `Received -> Closed`, otherwise it returns to `Discrepancy`), while closing freezes the `ASN` document without disturbing already-spawned `Putaway Task` records; `Release to Good` is permitted only when the `Batch` is neither under `Batch Hold` (requiring the supervisor to lift the `Batch Hold` first) nor expired against the active warehouse's local calendar date (derived strictly from the warehouse's configured IANA timezone; expired lots allow only `Write-off / Scrap` or `Return to Supplier`), atomically converts the selected units' `Quality Status` to `good` through the inventory boundary, and spawns a `Putaway Task` from that `Quarantine` `Bin` to `Storage`; `Write-off / Scrap` posts a compensating outflow to `lost_and_found`; and `Return to Supplier` posts a compensating outflow to `external_supplier`.

### AC-09 (US-05) — happy
**Given** an authorized Picker / Storekeeper opens the shared `Putaway Task` queue in an active warehouse where an open `Putaway Task` is staged in its designated source `Bin` (`Receiving` Zone `Bin` from receipt or `Quarantine` Zone `Bin` from `Release to Good`)
**When** the Picker / Storekeeper claims the task, scans the designated source `Bin` to move the staged quantity into `cart_user_<id>`, and scans the suggested target `Storage` `Bin` to confirm placement—or, when the target `Bin` receives `Soft Freeze` or the task is in `Needs Target Bin`, follows the newly auto-suggested `Storage` `Bin`, overrides manually to another active unfrozen capacity-valid `Storage` `Bin` with a mandatory `Reason Code`, or aborts and returns the cart stock to the source `Bin` (or an eligible active unfrozen `Bin` in the same source zone if the original became inactive or frozen)
**Then** claiming atomically assigns the task to at most one Picker / Storekeeper (enforcing at most one active `In Progress` `Putaway Task` per worker in the warehouse at a time) and immediately transitions it to `In Progress` (even before source-`Bin` pickup, activating `Active Task/Cart Banner` and role-revocation guards; claiming a `Needs Target Bin` task lazily re-evaluates `Putaway Rule` on claim to attach any newly available `Storage` `Bin`, or lets the worker pick via manual override with a `Reason Code` or abort), completing placement transfers the stock out of `cart_user_<id>` into the target `Storage` `Bin` while releasing the expected-stock commitment and recording balanced `Stock Ledger` entries, manual override atomically releases the old expected commitment and validates new capacity, and aborting returns any cart stock cleanly to the source zone (or simply releases the assignment if pickup has not yet occurred) and re-queues the task.

### AC-10 (US-05) — domain invariant
**Given** a Picker / Storekeeper interacts with the `Putaway Task` queue in an active warehouse
**When** the worker attempts to claim a `Putaway Task` already claimed by another worker or while already holding another `In Progress` `Putaway Task`, confirm placement into an inactive, `Soft Freeze`, non-`Storage`, wrong-SKU `static`, or over-capacity `Bin`, submit a manual target-`Bin` override without a valid `Reason Code`, abort while zero active unfrozen `Bin` locations exist in the source zone, or confirm pickup when source stock is unavailable
**Then** the system blocks the operation atomically and names the violated task-claim, freeze, static-bin, capacity, or reason invariant in plain language, leaving `Stock Quant` balances, expected commitments, and task state unchanged.

### AC-11 (US-06) — happy
**Given** an `In Progress` `Putaway Task` is stalled while its assigned Picker / Storekeeper holds stock in `cart_user_<id>` (for example after an abandoned shift or lost device)
**When** an authorized Warehouse Manager / Supervisor reclaims the stalled `Putaway Task` with a mandatory `Reason Code`
**Then** the system atomically returns any task stock held in the worker's `cart_user_<id>` back to the task's source `Bin` (or an eligible active unfrozen `Bin` in the same source zone—`Receiving` or `Quarantine`—if the original became inactive or frozen; if zero active unfrozen `Bin` locations exist in that source zone while stock is held in `cart_user_<id>`, reclaim is blocked with a clear plain-language error instructing the supervisor to unfreeze or activate a source-zone `Bin` first; if the worker claimed the task but had not yet picked stock into `cart_user_<id>`, reclaim simply releases the assignment without a cart stock movement), releases any target `Storage` `Bin` expected-stock commitment, records any compensating `Stock Ledger` movement with the supervisor's `Reason Code`, and re-queues the `Putaway Task` as open for claiming.

### AC-12 (US-07) — happy
**Given** an authenticated warehouse member holding any of the 9 operational roles accesses the inbound `ASN` list, discrepancy summaries, or `Putaway Task` queue on mobile or desktop
**When** the member browses, searches, or filters by status, Partner, SKU, or assignee
**Then** the system displays only records belonging to the active warehouse in `uk` (default) or `en`, maintains full desktop and mobile parity, and pauses periodic queue refresh whenever the browser tab is hidden or the user has been idle for more than 90 seconds.

### AC-13 (US-01, US-02, US-03, US-04, US-05, US-06, US-07) — authorization
**Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via `Role Switcher` to an operational role without mutation authority for the requested action
**When** the caller reads inbound or task records for a non-member warehouse, attempts `ASN` creation/edit/release/cancel as a role other than `WMS Operator / Dispatcher`, attempts dock receiving actions as a role other than `Receiver`, attempts `Discrepancy` closure/reopen, `Quarantine Disposition`, or stalled `Putaway Task` reclaim as a role other than `Warehouse Manager / Supervisor`, attempts `Putaway Task` claiming/execution/override/abort as a role other than `Picker / Storekeeper`, or attempts on-demand label printing as a role outside `Receiver`, `WMS Operator / Dispatcher`, or `Picker / Storekeeper`
**Then** the system hides non-member warehouse existence completely and denies unauthorized role mutations with a clear authorization explanation without mutating any `ASN`, `Putaway Task`, or inventory balance.

### AC-14 (US-02, US-04, US-05, US-06, US-07) — cross-context
**Given** `inbound-receiving` operates alongside `inventory`, `topology`, `catalog`, and `warehouses` in the same warehouse
**When** (a) a Picker / Storekeeper attempts a manual bin-to-bin move out of a `Receiving` or `Quarantine` `Bin` that would reduce on-hand stock below the total quantity staged for open `Putaway Task` records on that `Bin`; (b) a Warehouse Manager / Supervisor places a `Soft Freeze` on a `Storage` `Bin` targeted by an active `Putaway Task`; (c) a Warehouse Manager / Supervisor executes `Quarantine Disposition` `Release to Good` (including on a `Batch` under `Batch Hold` or past expiry); (d) a System Administrator attempts to revoke a member's `Picker / Storekeeper` role or remove the member from the warehouse, or an invited Account Holder attempts to leave the warehouse voluntarily, while that member holds an `In Progress` `Putaway Task` or non-empty `cart_user_<id>`; (e) a Warehouse Manager / Supervisor closes a `Discrepancy` `ASN` while already-spawned `Putaway Task` records are still open or in progress; or (f) a member holding an `In Progress` `Putaway Task` or non-empty `cart_user_<id>` switches via `Role Switcher` to any role other than `Picker / Storekeeper`
**Then** (a) the manual move is blocked to prevent poaching staged putaway stock across both `Receiving` and `Quarantine` source bins; (b) `Soft Freeze` atomically redirects the `Putaway Task` to the next eligible `Storage` `Bin` (or flags it `Needs Target Bin` if none exists); (c) `Release to Good` blocks held or expired `Batch` lots and otherwise invokes the single-owner inventory boundary to convert `Quality Status` to `good` atomically before spawning the `Storage` `Putaway Task`; (d) role revocation, member removal, and voluntary warehouse departure are all blocked until the cart/task is completed, aborted, or supervisor-reclaimed; (e) closing the `ASN` leaves already-spawned `Putaway Task` records and their expected commitments intact; and (f) the workspace shell displays the persistent `Active Task/Cart Banner` with a resume action until the task and virtual cart are cleared.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Latency p95 receipt confirmation, `Putaway Task` claim/completion, and `Quarantine Disposition` | ≤ 300 ms | Server action / handler duration telemetry (p95) |
| Latency p95 `ASN` list, discrepancy view, and `Putaway Task` queue browse/filter (up to 2,000 tasks) | ≤ 200 ms | Server render / query duration telemetry (p95) |
| Latency p95 client-side barcode decode & vector PDF label generation (up to 50 labels per sheet) | ≤ 400 ms | Client-side browser timing metric / E2E check |
| Throughput | ≥ 25 req/s per instance | Integration / smoke load check in CI |
| Availability | 99.5% | Monthly hosted availability window (aligned with `$0` free-tier ceiling) |
| Concurrency & idempotency safety | 0 duplicate receipt postings under retries, 0 double-claimed `Putaway Task` records under concurrent claims, 0 orphaned expected commitments, and 0 negative virtual-cart balances | Integration concurrency test suite in CI |
| Polling & `$0` compute hygiene | 0 background queue polling requests while browser tab is hidden or user is idle > 90 seconds; active polling interval 8–10 seconds | Automated client polling unit/E2E check |
| Mobile & desktop layout stability | CLS ≤ 0.1 and touch targets ≥ 44px on mobile (< 768px) | Automated desktop + mobile E2E checks |

## 6.1 Security / privacy

- **Data classification:** `internal` — operational inbound supplier delivery documents (`ASN`), receiving discrepancies, `Quarantine Disposition` audit records, and `Putaway Task` assignments belonging to a specific tenant warehouse.
- **Personal data touched:** None directly new; `ASN`, `Putaway Task`, and `Quarantine Disposition` records reference existing `Account Holder` actor identities already managed by authentication.
- **AuthZ/AuthN impact:** Every inbound and task read requires active warehouse membership; every mutation re-verifies the caller's active role inside the warehouse (`WMS Operator / Dispatcher` for `ASN` lifecycle up to `Expected`, `Receiver` for dock receiving actions, `Warehouse Manager / Supervisor` for `Discrepancy` closure/reopen, `Quarantine Disposition`, and stalled `Putaway Task` reclaim, `Picker / Storekeeper` for `Putaway Task` claiming/execution/override/abort, and `Receiver` / `WMS Operator / Dispatcher` / `Picker / Storekeeper` for on-demand label printing); all queries and locks are strictly scoped to the caller's active warehouse.
- **Abuse cases:**
  - Cross-tenant access: Non-members probing another warehouse's `ASN`, discrepancy records, or `Putaway Task` queue receive a hide-existence denial (`Not Found`) with zero disclosure.
  - Stale `Role Switcher` / revoked role mutation: Switching active roles or having a role revoked causes any in-flight or stale-tab receiving, disposition, or putaway mutation to be denied immediately without changing stock or task state.
  - Duplicate scan / receipt replay spam: Repeated rapid receipt confirmation submissions are deduplicated idempotently, and write mutations (`ASN` creation/edit, receipt confirmations, `Putaway Task` claim/override/complete/reclaim, `Quarantine Disposition`) are rate-limited (`≤ 60 write requests per minute per (Account Holder, warehouse)`) via the repository's shared persistent cross-instance rate-limiting pattern (counting 1 user mutation action—including a multi-line `ASN` save—as 1 write request, and rejecting throttled attempts with a clear localized retry-later message without mutating state).
  - Malicious barcode / text injection in label rendering: Untrusted characters in `SKU` names, `Batch` codes, or `Reason Code` notes are safely escaped/encoded before vector barcode and PDF generation so scanned or printed labels cannot inject markup or break layout boundaries.
- **Security review:** Required — M-sized multi-role operational feature adding two new domain modules (`inbound`, `tasks`), concurrent task claiming, cross-module inventory transitions, and client-side barcode/PDF rendering.

## 7. Metrics / KPIs

- **End-to-end inbound-to-storage flow speed (mobile & desktop)** — baseline: 0 (new feature), target: ≤ 90 seconds to receive a 3-line `ASN` (via `Simulate Scan`, camera, or USB), print a `SKU` barcode label, and complete a `Putaway Task` across both mobile and desktop viewports within 7 days of ship.
- **Receiving & putaway concurrency integrity pass rate** — baseline: 0 (greenfield modules), target: 100% of concurrent `Putaway Task` claim, duplicate-receipt idempotency, `Soft Freeze` redirection, and `Quarantine Disposition` integration scenarios passing with 0 double-claims or ledger reconciliation drift from day 1 of ship.
- **Barcode label scannability & print reliability** — baseline: 0 (new feature), target: 100% of generated thermal (`58x40 mm`, `100x50 mm`), custom-size, and A4 PDF `SKU` and `Bin` labels decoding accurately via standard Code128/QR verification in both `uk` and `en` locales at ship.

## 8. Open questions

- [ ] What exact minimum and maximum millimeter bounds should constrain custom user-defined barcode label dimensions (e.g. width `30..210 mm`, height `20..297 mm`) to guarantee scannable Code128/QR quiet zones across `uk` and `en` text? Default now: width `30..210 mm` and height `20..297 mm` with automatic quiet-zone enforcement and text truncation. — owner: Nazarii Lesniak, due: before sdd:screens
- [ ] Should `Quarantine Disposition` (`Release to Good`, `Write-off / Scrap`, `Return to Supplier`) support partial-quantity disposition on a `Quarantine` `Stock Quant` (leaving remaining units in `Quarantine` for separate action) or resolve the entire `Stock Quant` balance in one action? Default now: support partial integer `Base UoM` quantities so a Supervisor can release undamaged units while scrapping damaged ones from the same lot. — owner: Nazarii Lesniak, due: before sdd:design
