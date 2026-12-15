---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-14"
feature_size: "L"
---

# Spec — inventory-ledger

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Reference module / docs / channels used:** [docs/idea-brief.md](../../idea-brief.md), [docs/roadmap.md](../../roadmap.md), [docs/features/warehouse-topology/spec.md](../warehouse-topology/spec.md), [docs/features/sku-catalog-partners/spec.md](../sku-catalog-partners/spec.md), [ADR-0002](../../adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md), [ADR-0003](../../adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md).

## 1. Context

Manual-rack warehouse teams and solo technical evaluators need a bilingual (`uk` default, `en`), concurrency-safe inventory accounting and movement engine—tracking live three-counter balances (`Stock Quant`: on-hand, allocated, and expected quantities in integer `Base UoM`), an immutable zero-sum double-entry `Stock Ledger`, scoped `Virtual Location` accounting endpoints, rule-guided putaway suggestions, and `FEFO / FIFO Allocation`—accessible across mobile phones and desktop screens. Without single-owner double-entry accounting and deterministic concurrency protection, simultaneous receiving, putaway, manual moves, and order reservations risk phantom stock, double-allocated units, overfilled racks, and unexplainable discrepancies.

With multi-tenant warehouse isolation and the 9-role workspace shell shipped in Step 2, physical `Zone` and `Bin` topology shipped in Step 3, and `SKU`, `SKU Packaging`, `Batch` / `Batch Hold`, and `Partner` master data shipped in Step 4, Step 5 establishes the core inventory foundation (`inventory-ledger`) required to unlock Inbound ASN receiving and putaway tasks (Step 6), Outbound picking, packing, and shipping (Step 7), Blind cycle counts and audit adjustments (Step 8), and the Evaluator Sandbox Warehouse seeder and analytical dashboards (Step 9).

Grounded in the owner-accepted product direction from `docs/idea-brief.md`, competitive analysis (lightweight trackers omit double-entry zero-sum balances and automated capacity/FEFO rules, whereas full ERPs bundle unneeded 3PL financial valuation and nested LPN complexity), and failure-mode critique, this feature establishes `inventory-ledger` as the sole owner of all `Stock Quant` and `Stock Ledger` mutations. It maintains non-negative `Stock Quant` rows exclusively on physical `Bin` and transit `cart_user_<id>` locations while treating system boundary accounts (`external_supplier`, `shipped`, `lost_and_found`) strictly as `Stock Ledger` endpoints whose signed net offsets reconcile physical/transit totals to zero. It enforces a four-tier `Putaway Rule` cascade (including static-bin primary-SKU bindings and expected-capacity reservations), executes warehouse-local-timezone `FEFO / FIFO Allocation` (excluding expired batches, `Batch Hold` lots, and `Soft Freeze` bins, with both all-or-nothing and explicit partial modes), enables atomic manual bin-to-bin moves (including unheld `allocated` stock transfers), and provides Reason-Coded `Warehouse Manager / Supervisor` compensating adjustments via `lost_and_found`.

Traceability: preserves owner-accepted constraints from `docs/idea-brief.md` (`§2`, `§3`, `§5`, `§6`, `§7`), Step 5 scope and static-bin ownership separation from `docs/roadmap.md`, and the single-owner stock boundary, concurrency guarantees, and pluggable occupancy/usage-provider patterns established in [warehouse-topology](../warehouse-topology/spec.md), [sku-catalog-partners](../sku-catalog-partners/spec.md), [ADR-0002](../../adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md), and [ADR-0003](../../adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md).

## 2. Goals

- Guarantee strict zero-discrepancy inventory integrity across every stock inflow, internal transfer, reservation, putaway commitment, and supervisor adjustment inside a single warehouse tenant boundary, even under concurrent worker operations.
- Guide warehouse floor placement and order fulfillment deterministically through configurable `Putaway Rule` cascades (including static-bin primary-SKU bindings and metric capacity checks) and warehouse-local `FEFO / FIFO Allocation` that protects customers from expired or quarantined goods.
- Give every operational role clear, bilingual (`uk` default, `en`) visibility into real-time `Stock Quant` balances and immutable `Stock Ledger` audit trails, while empowering `Picker / Storekeeper` manual moves and `Warehouse Manager / Supervisor` Reason-Coded adjustments across mobile and desktop.

## 3. Non-goals

- Inbound ASN documents, receiving terminals, barcode label printing, and task-queue claiming — belong to Step 6 (`inbound` and `tasks`), which will consume Step 5's ledger posting and putaway suggestion primitives.
- Outbound orders, snake-route picking carts, checking/packing stations, shipping write-offs, and post-pick `Putback` tasks — belong to Step 7 (`outbound` and `tasks`), which will invoke Step 5's `FEFO / FIFO Allocation` and virtual transit movement primitives.
- Blind cycle count task workflows and multi-step supervisor recount approval queues — belong to Step 8 (`audit`), though Step 5 provides the underlying Reason-Coded `lost_and_found` adjustment primitive and supervisor adjustment capability.
- Automated multi-unit 3D bin-packing calculations, nested LPN container hierarchies (`Pallet -> Box -> SKU`), equipment/MHE tier locks, and financial inventory valuation (COGS/costing) — excluded from MVP scope to keep manual-rack workflows focused and performant (`Tier Level` remains a putaway preference hint and dimensions are validated per unit).

## 4. User stories

### US-01: Configure Putaway Rules and static-bin primary-SKU bindings
**As a** System Administrator
**I want** to create, edit, prioritize, softly deactivate or reactivate, and delete unused `Putaway Rule` entries—including binding a primary `SKU` to a `static` `Bin` and setting `SKU Category`, target `Zone`, `Tier Level` preference, and mixing rules—within the active warehouse
**So that** incoming stock and putaway suggestions automatically direct each product to the right rack location without modifying physical `Bin` topology.

### US-02: Post Reason-Coded inventory adjustments via `lost_and_found`
**As a** Warehouse Manager / Supervisor
**I want** to post positive or negative compensating stock adjustments for a `SKU` (and `Batch` when batch-tracked) in an active, unfrozen physical `Bin` against the `lost_and_found` `Virtual Location` with a mandatory `Reason Code`
**So that** initial stock balances, damage write-offs, or found stock discrepancies are recorded with an immutable double-entry `Stock Ledger` audit trail without violating active order reservations.

### US-03: Execute manual bin-to-bin stock moves
**As a** Picker / Storekeeper
**I want** to move physical stock in integer `Base UoM` (or valid `SKU Packaging` multiples) between active, unfrozen physical `Bin` locations—transferring `Available Stock` first and, when needed, unheld `allocated` stock together with its reservation—subject to `Quarantine`, `static`-bin, and metric capacity rules on mobile or desktop
**So that** rack consolidation, replenishment, and quarantine isolation work smoothly on the warehouse floor without stranding active outbound picks or overloading shelves.

### US-04: Allocate Available Stock via FEFO / FIFO and release reservations
**As a** WMS Operator / Dispatcher
**I want** the inventory engine (and optional read-only lot-order preview) to execute and release deterministic `FEFO / FIFO Allocation` across eligible physical `Bin` locations (using warehouse-local dates to exclude expired `Batch` lots, held batches, and `Soft Freeze` bins, and supporting both all-or-nothing and partial allocation modes)
**So that** outbound demand reserves the earliest valid stock without race conditions, double-booking, or accidentally shipping expired or quarantined goods.

### US-05: Compute capacity-aware putaway suggestions, manage expected stock, and expose virtual-location posting primitives
**As a** Receiver, Picker / Storekeeper, WMS Operator / Dispatcher, or Loader / Shipper
**I want** the system to suggest optimal target `Bin` locations via the four-tier `Putaway Rule` cascade (respecting `Quarantine`, static-bin bindings, metric weight including expected commitments, and per-unit dimensions), reserve, redirect upon `Soft Freeze`, or release expected stock commitments atomically, and expose service-level `Stock Ledger` posting primitives for `external_supplier`, `cart_user_<id>`, and `shipped`
**So that** inbound putaways never exceed rack capacity, double-commit the same bin concurrently, or leave stranded expected stock when a bin is frozen, and Step 6–7 workflows can execute zero-sum receipts, cart picks/putbacks, and dispatches through one audited inventory boundary.

### US-06: Inspect live Stock Quant balances and immutable Stock Ledger history
**As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** to browse, filter, and search live `Stock Quant` balances (on-hand, allocated, available, expected, and quality status) by `Bin`, `SKU`, `Batch`, `Zone`, or quality status and inspect the immutable `Stock Ledger` history across physical `Bin` and `Virtual Location` movements on mobile and desktop
**So that** every warehouse role has real-time, verifiable stock visibility and full traceability from receipt to shipment or adjustment.

## 5. Acceptance criteria

### AC-01 (US-01) — happy
**Given** an authorized System Administrator is working in an active warehouse with configured Zone and Bin locations and catalog SKU and SKU Category records
**When** the System Administrator creates a Putaway Rule (either binding one primary SKU to an active static Bin—allowing a SKU to bind one or more static Bins while limiting each static Bin to at most one active primary SKU—or configuring a dynamic rule specifying at least one matching scope (`SKU` or `SKU Category`) and at least one Storage placement criterion across target Storage Zone, preferred Tier Level range, or mixed-SKU / mixed-Batch flags, with ascending priority rank where equal ranks are allowed), updates its priority or preferences, softly deactivates or reactivates it, or deletes a rule that has never been referenced by any `expected` commitment or recorded putaway / Stock Ledger entry
**Then** the system persists the Putaway Rule within that warehouse, confirms the change, and immediately applies active rules to subsequent putaway suggestions without altering underlying Bin topology records.

### AC-02 (US-01) — error
**Given** an authorized System Administrator is creating or editing a Putaway Rule in the active warehouse
**When** the System Administrator attempts to bind a primary SKU rule to a dynamic or inactive Bin, create a second active primary-SKU binding for the same static Bin, assign an inactive SKU or inactive SKU Category, assign a non-Storage target Zone to a dynamic Putaway Rule, enter a non-positive priority or invalid Tier Level preference range (`minimum > maximum` or outside `1..99`), or leave a dynamic rule without both a matching scope (`SKU` or `SKU Category`) and at least one placement constraint, or attempt to hard-delete a rule already referenced by an `expected` commitment or recorded putaway / Stock Ledger entry (allowing soft deactivation instead)
**Then** the system blocks the save and explains clearly which validation rule failed without modifying existing rules.

### AC-03 (US-02) — happy
**Given** an authorized Warehouse Manager / Supervisor is working in an active warehouse with an active, unfrozen physical Bin and an active SKU (and Batch when the SKU tracks batches)
**When** the Warehouse Manager / Supervisor submits a positive or negative compensating adjustment of an integer Base UoM quantity for a specific Quality Status (`good`, `defect`, or `quarantine`, with any `defect` or `quarantine` positive adjustment placed strictly in a `Quarantine` Zone Bin, referencing an existing active `Batch` owned by the catalog when the SKU tracks batches) against the `lost_and_found` Virtual Location with a valid Reason Code (`opening_balance`, `found_stock`, `damage_write_off`, `missing_write_off`, `cycle_count_variance`, or `other` paired with a non-empty explanation)
**Then** the system atomically updates the physical Bin's Stock Quant on-hand balance (keeping all Stock Quant counters strictly non-negative, and initializing the Stock Quant's single earliest-receipt timestamp to the current time if on-hand was zero), appends an immutable zero-sum Stock Ledger entry pair referencing the Reason Code, actor, and `lost_and_found` boundary endpoint (tracking `lost_and_found` strictly as a signed ledger-aggregated boundary endpoint with no Stock Quant row), and confirms the updated balance while keeping `lost_and_found` excluded from allocatable shelf stock.

### AC-04 (US-02) — domain invariant
**Given** an active warehouse contains a Bin that is inactive or under Soft Freeze, a Bin holding active allocated stock, or a Virtual Location
**When** a Warehouse Manager / Supervisor attempts a negative `lost_and_found` adjustment that would reduce physical on-hand stock below current allocated stock, attempts a positive `defect` or `quarantine` adjustment into a non-Quarantine Zone, attempts any adjustment on a Soft Freeze or inactive Bin or directly on a Virtual Location, provides an unsupported Reason Code (or omits the explanation for `other`), or omits or references a non-existent `Batch` for a batch-tracked SKU
**Then** the system blocks the adjustment atomically and explains in plain language which inventory invariant prevents it, leaving balances and the Stock Ledger unchanged.

### AC-05 (US-03) — happy
**Given** an authorized Picker / Storekeeper is working with two active, unfrozen physical Bin locations in the active warehouse where the source Bin holds positive on-hand stock for a SKU (optionally tied to a Batch not on Batch Hold)
**When** the Picker / Storekeeper submits a manual bin-to-bin move for a positive integer Base UoM quantity (or an integer multiple of an active SKU Packaging tier) within the source Bin's on-hand balance
**Then** the system atomically consumes Available Stock first and transfers any remaining moved portion from the source Bin's allocated counter to the destination Bin's allocated counter alongside the physical on-hand transfer, preserves FIFO receipt-age lineage at the Stock Quant level (carrying one earliest-receipt timestamp per `(warehouse, location, SKU, Batch, Quality Status)` Stock Quant record, adopting the earlier timestamp when merging into existing destination stock and resetting when source on-hand reaches zero), appends an immutable zero-sum Stock Ledger entry, and confirms the new balances while keeping warehouse-wide on-hand and allocated totals unchanged.

### AC-06 (US-03) — domain invariant
**Given** a Picker / Storekeeper initiates a manual bin-to-bin move in the active warehouse
**When** either location is a Virtual Location (including a picker cart), inactive Bin, or Soft Freeze Bin; the source and destination Bin are identical; the destination Zone is Receiving, Packing, or Expedition; any part of the moved quantity is allocated and the destination Zone is not Storage; any part of the moved quantity is allocated on a Batch under Batch Hold; unallocated Batch Hold stock or `defect` / `quarantine` Quality Status stock is targeted at a non-Quarantine Zone; the requested quantity is non-positive, non-integer in Base UoM, references an inactive or mismatched-SKU `SKU Packaging`, omits or mismatches a `Batch` for a batch-tracked SKU, or exceeds source on-hand stock; the destination is a static Bin without an active matching primary-SKU Putaway Rule; or the destination Bin has a weight limit and the SKU lacks metric weight, or adding the stock—always calculated from the SKU's `Base UoM` metric weight and per-unit dimensions even when input via a `SKU Packaging` multiplier—exceeds the destination Bin's weight limit (including existing on-hand and expected stock) or per-unit dimension limits
**Then** the system blocks the move atomically and explains the violated safety, quarantine, static-bin, or capacity invariant without mutating any Stock Quant or Stock Ledger record, while permitting manual consolidation of multiple SKUs or Batches onto eligible `dynamic` Bins regardless of Putaway Rule mixing preferences.

### AC-07 (US-04) — happy
**Given** an authorized WMS Operator / Dispatcher (or downstream reservation workflow) invokes the FEFO / FIFO Allocation engine for an active SKU and a positive integer Base UoM quantity across eligible active, unfrozen Storage Bin locations in the active warehouse
**When** the reservation runs in either default all-or-nothing mode or explicit partial-allocation mode
**Then** the system evaluates expiry against the warehouse's configured local calendar date (`expiry date >= warehouse local today`), allocates Available Stock strictly with `good` Quality Status first by earliest expiry date (FEFO) for expiry-tracked SKU items and oldest earliest-receipt timestamp (FIFO) otherwise—breaking equal-date ties by ascending Pick Sequence then canonical Bin address, and excluding Soft Freeze Bin locations, `defect` / `quarantine` stock, Batch Hold lots, and expired Batch lots—atomically increments allocated balances under deterministic lock ordering without double-booking under concurrency, returns the exact allocated `(Bin, SKU, Batch, Quality Status, quantity)` slices (returning zero allocated units and full shortfall rather than failing when zero eligible stock exists in explicit partial mode), and supports full or partial release of caller-specified `(Bin, SKU, Batch, Quality Status, quantity)` slices back to Available Stock.

### AC-08 (US-04) — error
**Given** total eligible `good` Quality Status Available Stock for a requested SKU across active, unfrozen Storage Bin locations (excluding expired Batch lots in warehouse-local time and Batch Hold lots) is less than the requested quantity (or a release slice exceeds current allocated stock on the target Stock Quant, or the requested quantity is non-positive / inactive SKU)
**When** the WMS Operator / Dispatcher runs FEFO / FIFO Allocation in default all-or-nothing mode, submits an invalid quantity or inactive SKU in either mode, or submits an invalid or over-sized release slice
**Then** the system blocks the allocation or release atomically with zero allocated mutations and reports the exact available shortfall or validation failure.

### AC-09 (US-05) — happy
**Given** incoming or in-transit stock for an active SKU (with optional Batch, Quality Status of `good`, `defect`, or `quarantine`, and integer Base UoM quantity) needs a target Bin or has an active expected commitment
**When** putaway suggestion runs—or when expected stock is committed, redirected after a Soft Freeze on the target Bin, or released upon putaway completion or cancellation
**Then** the engine selects the highest-ranked active, unfrozen Bin with sufficient capacity across four tiers: (1) Quarantine Zone bins for `defect` / `quarantine` Quality Status items or Batch Hold lots, (2) the SKU's bound active static Bin(s) ordered by ascending priority rank then Pick Sequence (falling through to Tier 3 when all bound static Bins are under Soft Freeze or lack remaining capacity), (3) matching active Putaway Rule criteria scoped strictly to `dynamic` `Storage` Bins (evaluating `SKU`-scoped rules ahead of `SKU Category`-scoped rules, then ascending priority rank and creation order, checking preferred Tier Level ranges before falling back across remaining `dynamic` `Storage` Bins, and never targeting unbound or another SKU's `static` Bins), and (4) active `dynamic` `Storage` Bins ordered by Tier Level and Pick Sequence (allowing mixed SKU and Batch unless restricted by a matching rule evaluated against both `on-hand` and `expected` stock)—skipping weight-capped bins for unweighed SKU items and checking cumulative weight (on-hand + expected + incoming) plus per-unit dimensions while atomically committing, redirecting upon Soft Freeze (via an atomic cross-context redirect hook triggered by topology `Soft Freeze` or explicit worker invocation; if no eligible fallback Bin exists, retaining the `expected` balance on the frozen Bin flagged as an unplaced exception for manual reassignment or cancellation), or releasing expected stock.

### AC-10 (US-06) — happy
**Given** an authenticated warehouse member holding any of the 9 operational roles accesses the inventory stock and ledger views on mobile or desktop
**When** the member browses, searches, or filters Stock Quant balances (on-hand, allocated, available, expected, and Quality Status: `good`, `defect`, `quarantine`) by SKU, Batch, Zone, Bin, or Quality Status or inspects the Stock Ledger audit log (including Virtual Location endpoints such as `cart_user_<id>`, `external_supplier`, `shipped`, and `lost_and_found`)
**Then** the system displays only records belonging to the active warehouse, renders localized labels (`uk` default, `en`), and exposes zero-sum reconciliation totals confirming that physical `Bin` and `cart_user_<id>` `Stock Quant` on-hand balances equal net `Stock Ledger` inflows minus outflows across all endpoints (with `external_supplier`, `shipped`, and `lost_and_found` summarized as signed ledger-aggregated boundary offsets rather than `Stock Quant` rows).

### AC-11 (US-01, US-02, US-03, US-04, US-05, US-06) — authorization
**Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via Role Switcher to an operational role without mutation authority for the requested action
**When** the caller requests inventory balances or Stock Ledger history for a non-member warehouse, attempts to manage Putaway Rule entries as any role other than System Administrator, attempts a `lost_and_found` adjustment as any role other than Warehouse Manager / Supervisor, attempts a manual bin-to-bin move as a role other than Picker / Storekeeper, attempts to invoke FEFO / FIFO Allocation service operations as a role other than WMS Operator / Dispatcher (or an authorized downstream workflow), attempts putaway suggestions or direct expected-stock commitment updates as a role other than Receiver, Picker / Storekeeper, or WMS Operator / Dispatcher (outside topology-triggered atomic `Soft Freeze` redirection), or invokes a virtual-location posting primitive (`external_supplier -> Bin`, `Bin <-> cart_user_<id>`, or `cart_user_<id> -> shipped`) as any role other than Receiver, Picker / Storekeeper, or Loader / Shipper respectively
**Then** the system hides non-member warehouse existence completely and denies unauthorized role mutations with a clear authorization explanation without altering any stock or rule state.

### AC-12 (US-01, US-03, US-05) — cross-context
**Given** the inventory-ledger context is active alongside topology, catalog, and downstream reservation workflows in the same warehouse
**When** (a) an actor attempts to deactivate, hard-delete, flip between dynamic and static storage modes, or tighten capacity limits below current load on a Bin that holds Stock Quant balances (on-hand, allocated, or expected), Stock Ledger history, or active or softly deactivated historical Putaway Rule references; (b) an actor attempts to edit locked SKU units or tracking flags, SKU Packaging multipliers, or Batch dates after inventory usage, deactivate or hard-delete a SKU or SKU Category referenced by a Putaway Rule, or clear or increase SKU metric weight or dimensions beyond the remaining limits of any physical Bin (including `Soft Freeze` Bins, excluding Virtual Locations) currently holding positive `on-hand` or `expected` stock for that SKU; or (c) a Picker / Storekeeper manually moves allocated stock from one physical Bin to another while unpicked reservations exist
**Then** topology and catalog enforce live cross-context locks via their occupancy and usage boundaries, topology `Soft Freeze` atomically invokes inventory's expected-stock redirect boundary within the same transaction when `expected` balances exist on the newly frozen Bin, and the manual move atomically notifies the reservation relocation boundary (reassigning split multi-order allocations deterministically oldest-first) so downstream picking targets the new Bin without stranding reservations.

### AC-13 (US-05) — happy
**Given** an authorized downstream workflow or actor invokes Step 5's service-level virtual-location posting primitives in an active warehouse without Step 6/7 UI documents
**When** (a) a Receiver posts an `external_supplier -> Bin` receipt onto an active, unfrozen physical Bin (optionally consuming a matching `expected` commitment and blocking `defect` / `quarantine` receipts to non-Quarantine Zones or metric-capacity overflows); (b) a Picker / Storekeeper posts a `Bin -> cart_user_<id>` pick transfer (requiring sufficient `allocated` or `Available Stock`, decrementing `allocated` first when picking reserved stock and blocking `Soft Freeze`, inactive, or `Batch Hold` picks) or a `cart_user_<id> -> Bin` putback transfer onto an eligible unfrozen physical Bin within metric limits; or (c) a Loader / Shipper posts a `cart_user_<id> -> shipped` dispatch outflow (never exceeding the actor's non-negative cart `Stock Quant` balance)
**Then** the inventory service atomically updates `Stock Quant` balances on physical `Bin` and `cart_user_<id>` locations (preserving or initializing the Stock Quant's single earliest-receipt timestamp on inflows and putbacks), treats `external_supplier` and `shipped` strictly as signed ledger-aggregated boundary endpoints with no `Stock Quant` row, and appends immutable zero-sum `Stock Ledger` entries referencing the actor and caller-supplied operation reference.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Latency p95 inventory write (manual move, `lost_and_found` adjustment, putaway reservation) | ≤ 250 ms | Server action / handler duration telemetry (p95) |
| Latency p95 `FEFO / FIFO Allocation` & putaway suggestion | ≤ 350 ms | Server action / handler duration telemetry (p95) |
| Latency p95 stock balance & `Stock Ledger` browse/filter (up to 5,000 ledger rows) | ≤ 200 ms | Server render / query duration telemetry (p95) |
| Throughput | ≥ 25 req/s per instance | Integration / smoke load check in CI |
| Availability | 99.5% | Monthly hosted availability window (aligned with `$0` free-tier ceiling) |
| Transactional accuracy & concurrency safety | 0 negative physical/transit balances, 0 `allocated > on-hand` violations, 0 double-allocations, and 0 non-zero ledger reconciliation drifts under concurrent contention | Integration concurrency test suite in CI |
| Mobile & desktop layout stability | CLS ≤ 0.1 and touch targets ≥ 44px on mobile (< 768px) | Automated desktop + mobile E2E checks |

## 6.1 Security / privacy

- **Data classification:** `internal` — operational warehouse stock balances, immutable movement logs, putaway rules, and adjustment reasons belonging to a specific tenant warehouse.
- **Personal data touched:** None directly new; `Stock Ledger` entries reference existing actor identity (`Account Holder` identifier / display name) already managed by authentication.
- **AuthZ/AuthN impact:** Every inventory read requires an active warehouse membership; `Putaway Rule` configuration re-verifies active role `System Administrator`; `lost_and_found` adjustments re-verify active role `Warehouse Manager / Supervisor`; manual bin-to-bin moves re-verify active role `Picker / Storekeeper`; `FEFO / FIFO Allocation` engine operations re-verify active role `WMS Operator / Dispatcher` (or an authorized downstream workflow); putaway suggestion and `expected` commitment operations re-verify active role `Receiver`, `Picker / Storekeeper`, or `WMS Operator / Dispatcher`; virtual-location service posting primitives re-verify `Receiver` (`external_supplier -> Bin`), `Picker / Storekeeper` (`Bin <-> cart_user_<id>`), and `Loader / Shipper` (`cart_user_<id> -> shipped`); every query and lock is strictly scoped to the caller's active `warehouse_id`.
- **Abuse cases:**
  - Cross-tenant access: Non-members probing stock balances, ledger entries, or putaway rules of another warehouse receive a hide-existence denial (`Not Found`) with zero disclosure.
  - Role escalation / stale `Role Switcher` tab: Switching roles or revoking a grant denies any stale-tab move, adjustment, or rule mutation on server-side role re-verification without modifying stock.
  - Ledger tampering / virtual balance spoofing: `Stock Ledger` is strictly append-only (no update or delete operations exposed), manual bin-to-bin moves reject `Virtual Location` targets/sources, and `lost_and_found` write-offs cannot reduce `on-hand` below `allocated` or mutate `Soft Freeze` bins.
  - Mutation spam / heavy ledger query abuse: External Step 5 write mutations (manual bin-to-bin moves, `lost_and_found` adjustments, and `Putaway Rule` creation/edit/deactivation/deletion) are rate-limited (`≤ 60 write requests per minute per (Account Holder, warehouse)`) without throttling internal batch calls to `FEFO / FIFO Allocation` or `expected` commitment primitives, and stock/ledger views enforce bounded cursor pagination (`≤ 100 rows per page`).
- **Security review:** Required — L-sized sole-owner stock engine introducing multi-role write boundaries, concurrency locking, and immutable audit trails.

## 7. Metrics / KPIs

- **Zero-sum ledger & concurrency integrity pass rate** — baseline: 0 (greenfield module), target: 100% of concurrent move, allocation, putaway, and adjustment integration scenarios reconciling to zero discrepancy with 0 deadlocks or negative-balance leaks from day 1 of ship.
- **Manual bin-to-bin move completion speed (mobile & desktop)** — baseline: 0 (new feature), target: ≤ 20 seconds end-to-end (select or scan source `Bin`, `SKU`, quantity, destination `Bin`, and confirm) across both mobile and desktop viewports within 7 days of ship.
- **Rule-based putaway & FEFO accuracy on evaluation scenarios** — baseline: 0 (new feature), target: 100% deterministic selection of `Quarantine`, bound `static` `Bin`, category rule, or capacity-safe `dynamic` `Storage` `Bin`, and 0 expired or `Batch Hold` lots allocated across automated test suites at ship.

## 8. Open questions

- [ ] Should Step 5 expose a lightweight read-only `FEFO / FIFO Allocation` lot-order preview in the Inventory Stock UI for evaluators before Step 7 Outbound ships, or keep FEFO/FIFO allocation strictly as an engine service invoked by Step 7 (verified via integration tests in Step 5—with no manual execute/release UI controls in Step 5)? Default now: expose a lightweight read-only FEFO/FIFO lot-order preview on the Inventory Stock view alongside the engine service, finalizing UI placement during `ux-flows`. — owner: Nazarii Lesniak, due: before sdd:ux-flows
- [ ] When a manual bin-to-bin move transfers `allocated` stock between two physical `Bin` locations before Step 7 Outbound tables exist, should Step 5 expose a pluggable reservation-relocation boundary (defaulting to no-op in Step 5, wired live in Step 7—mirroring Step 3's `BinOccupancyPort`) or persist lightweight reservation pointers inside `inventory` directly? Default now: expose the pluggable reservation-relocation boundary in Step 5 and wire live Step 7 Outbound order-line relocation without creating premature Outbound tables. — owner: Nazarii Lesniak, due: before sdd:design
