---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-09"
feature_size: "M"
---

# Spec — warehouse-topology

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Reference module / docs / channels used:** [docs/idea-brief.md](../../idea-brief.md), [docs/roadmap.md](../../roadmap.md), [docs/design-system.md](../../design-system.md).

## 1. Context

Small manual-rack warehouse teams and solo technical evaluators need a structured, bilingual (`uk` default, `en`) physical map of each warehouse—typed Zones and 5-level addressed Bins (`Zone -> Aisle -> Rack -> Tier -> Slot`)—so every physical storage and operational spot can be addressed unambiguously across mobile phones and desktop screens. Without a disciplined topology model, downstream inventory tracking, putaway suggestions, and snake-route picking cannot reliably distinguish storage racks from receiving, quarantine, packing, or expedition areas.

With multi-tenant warehouse isolation, Free-tier quotas, and the 9-role workspace shell shipped in Step 2, establishing physical warehouse topology now in Wave 3 unlocks the three-counter inventory ledger and movement engine (Step 5) while remaining parallel-safe alongside the SKU catalog (Step 4). Because inventory ledger balances and warehouse tasks ship in Steps 5–7, Step 3 enforces Soft Freeze history guards live against topology records while routing stock and task occupancy checks through a pluggable cross-module occupancy boundary that defaults to unoccupied in Wave 3 (verified in Step 3 via controlled test doubles and wired to live inventory/task data in Steps 5–7 without premature placeholder tables).

Reusing the owner-accepted product direction from `docs/idea-brief.md` (`§2`, `§3`, `§5`, `§7`) and incorporating the failure-mode critique for physical warehouse operations, this feature delivers typed Zones (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`) with immutable codes and types once populated; 5-level Bins with immutable normalized canonical barcode addresses, `static`/`dynamic` storage modes, and optional metric weight/dimension limits (`kg`, `cm`); both single-bin management and an atomic Bulk Bin Generator assigning step-10 snake-route Pick Sequences; soft deactivation paired with hard deletion of unused empty Bins under an atomic 100-active-Bin Free quota per Custom Warehouse; and Supervisor-only Soft Freeze (`is_frozen`) controls backed by mandatory structured Reason Codes and an append-only freeze history.

Traceability: preserves owner-accepted constraints from `docs/idea-brief.md` (`§2`, `§3`, `§5`, `§6`, `§7`), the Wave 3 parallel-safety boundary from `docs/roadmap.md` (static-bin primary-SKU bindings belong to Step 5 Inventory putaway rules), and the responsive mobile/desktop parity conventions in `docs/design-system.md`.

## 2. Goals

- Enable a System Administrator to configure a complete manual-rack warehouse layout—typed Zones, 5-level Bins, storage modes, optional metric capacity limits, and snake-route Pick Sequence—rapidly on both mobile and desktop.
- Guarantee physical-to-digital address integrity and operational safety by keeping populated Zone codes/types and Bin barcode addresses immutable, blocking unsafe Bin deactivation or modification while frozen or occupied, and maintaining an accountable Soft Freeze audit trail.
- Enforce strict per-warehouse tenant isolation and atomic Free-tier active-Bin quotas across Custom Warehouses while providing read-only topology visibility to all active warehouse roles.

## 3. Non-goals

- Primary-SKU binding for static Bins — belongs to Inventory putaway rules (Step 5) so warehouse topology and SKU catalog remain independent and parallel-safe in Wave 3.
- Virtual transit and system locations (`cart_user_<id>`, `external_supplier`, `shipped`, `lost_and_found`) — belong to the Inventory ledger engine (Step 5) rather than physical rack topology.
- Forklift or MHE upper-tier task locks — target warehouses operate ladder-accessible racks, so Tier Level (derived directly from the numeric `Tier` address segment `1..99`, where `1` is the lowest floor level) is stored strictly as an immutable putaway preference hint without equipment locks.
- Printable barcode label generation, nested LPN container hierarchies, and CSV topology import/export — label printing belongs to Inbound/Outbound flows (Step 6–7), nested LPNs are excluded from MVP scope, and the Bulk Bin Generator covers rapid rack setup.

## 4. User stories

### US-01: Create and manage typed Zones
**As a** System Administrator
**I want** to create, edit (code, type, and display name while empty; display name only once populated), and delete empty typed Zones (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`) with unique zone codes in my active warehouse
**So that** every physical area of the warehouse is categorized unambiguously for receiving, storage, quarantine, packing, and expedition workflows.

### US-02: Create and edit individual Bins
**As a** System Administrator
**I want** to create a 5-level Bin (`Zone -> Aisle -> Rack -> Tier -> Slot`) with an automatically normalized canonical barcode address, storage mode (`static` or `dynamic`), Pick Sequence, and optional metric capacity limits (`kg`, `cm`), and edit its mutable operational attributes
**So that** individual storage and operational spots accurately reflect physical rack constraints.

### US-03: Bulk-generate Bins in snake-route order
**As a** System Administrator
**I want** to generate multiple Bins at once from aisle, rack, tier, and slot ranges with automatic step-10 snake-route Pick Sequence assignment and pre-commit quota validation
**So that** I can set up an entire manual-rack aisle in seconds without manually entering repetitive bin forms or misordering pick paths.

### US-04: Deactivate, reactivate, or delete unused Bins
**As a** System Administrator
**I want** to hard-delete an unused empty Bin or softly deactivate and later reactivate a Bin subject to occupancy and active-Bin quota guards
**So that** obsolete rack locations leave active operations without breaking historical inventory records or permanently wasting Free-tier Bin slots.

### US-05: Soft-freeze and unblock Bins with audit trail
**As a** Warehouse Manager / Supervisor
**I want** to place or lift a Soft Freeze on an active Bin with a mandatory Reason Code (and explanation when required) and inspect its append-only freeze history
**So that** problematic bins are immediately excluded from new allocations and putaway suggestions while preserving an accountable operational audit trail.

### US-06: Browse and search warehouse topology read-only
**As a** Picker / Storekeeper, WMS Operator / Dispatcher, Receiver, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** to browse, filter, and search Zones and Bins (including canonical barcode address, storage mode, Pick Sequence, active/inactive status, and Soft Freeze status) on mobile or desktop
**So that** I can quickly verify physical locations and availability on the warehouse floor without risk of accidental topology edits.

## 5. Acceptance criteria

### AC-01 (US-01) — happy
**Given** an authorized System Administrator is working in an active warehouse
**When** the System Administrator creates a Zone with a unique zone code (2–8 ASCII alphanumeric characters `A–Z`, `0–9`, no spaces or hyphens), a non-empty display name, and one of the five operational types (`Receiving`, `Storage`, `Quarantine`, `Packing`, or `Expedition`), updates the Zone's code, type, or display name while it contains zero Bins (active or inactive), updates its display name after it contains Bins, or deletes an empty Zone containing zero active and zero inactive Bins
**Then** the system trims and normalizes the zone code to uppercase, records the Zone in that warehouse, confirms creation, persists the allowed updates (preserving code and type once populated), and permanently removes an empty Zone upon deletion.

### AC-01b (US-01) — error
**Given** an authorized System Administrator is creating or editing a Zone in the active warehouse
**When** the System Administrator submits a duplicate zone code within the same warehouse, a blank or out-of-syntax zone code (non-alphanumeric characters, spaces/hyphens, or length outside 2–8 characters), a blank display name, or an unrecognized operational type
**Then** the system blocks the save and shows clearly which field failed validation without changing existing Zone records.

### AC-02 (US-01) — domain invariant
**Given** a Zone in the active warehouse already contains at least one Bin (active or inactive)
**When** the System Administrator attempts to change the Zone's code or operational type, or attempts to delete the Zone
**Then** the system blocks the action atomically and explains in plain language that a populated Zone's code and operational type are immutable and that a Zone must contain zero active and zero inactive Bins before it can be deleted.

### AC-03 (US-02) — happy
**Given** an authorized System Administrator has an existing Zone in the active warehouse
**When** the System Administrator creates a 5-level Bin (`Zone -> Aisle -> Rack -> Tier -> Slot`, where Aisle and Rack are 1–4 ASCII alphanumeric characters with single-digit numbers zero-padded to 2 digits, Tier is an unpadded positive integer `1..99`, and Slot is 1–4 ASCII alphanumeric characters preserved after trim/uppercase) with storage mode (`static` or `dynamic`), an optional Pick Sequence (positive integer `≥ 1`, duplicates allowed with canonical barcode address as deterministic tie-breaker), and up to four independently optional positive metric capacity limits with up to 2 decimal places (maximum weight in `kg`, maximum length, width, and height in `cm`), and later updates its storage mode, Pick Sequence, or capacity limits while the Bin is active and not frozen
**Then** the system generates the unique hyphen-delimited uppercase canonical barcode address (`<ZONE>-<AISLE>-<RACK>-<TIER>-<SLOT>`, e.g., `STG-01-02-1-A`), derives and stores Tier Level directly from the numeric `Tier` segment (`1..99`, where `1` is the lowest floor level) as an immutable putaway preference hint, auto-assigns `(warehouse highest existing Pick Sequence across all active and inactive Bins, or 0 if none) + 10` when Pick Sequence is omitted in a `Storage` Zone (leaving it unset in non-Storage Zones), records the Bin as active, confirms creation, and persists the updated mutable attributes while keeping the canonical barcode address unchanged.

### AC-04 (US-02) — error
**Given** an authorized System Administrator is creating or editing a Bin
**When** the System Administrator submits a canonical barcode address that duplicates any existing active or inactive Bin in the same warehouse, blank or out-of-syntax address segments (non-alphanumeric characters, internal hyphens/spaces, out-of-range lengths, or non-integer/out-of-range Tier), a Pick Sequence that is zero, negative, or non-integer, or any of the four capacity limits (weight, length, width, height) that is zero, negative, or exceeds 2 decimal places
**Then** the system blocks the save and shows clearly which field failed validation, stating that canonical addresses must be unique across all active and inactive Bins per warehouse, address segments must match the canonical syntax rules, Pick Sequence must be a positive integer (`≥ 1`) or blank, and each capacity limit must be greater than zero (up to 2 decimal places) or left blank for unlimited.

### AC-05 (US-03) — happy
**Given** an authorized System Administrator selects an existing Zone in the active warehouse with sufficient remaining active-Bin quota
**When** the System Administrator runs the Bulk Bin Generator with inclusive integer ranges (`from ≤ to`) for Aisle, Rack, and Tier, and either an inclusive integer range or single-letter alphabetic range (`A–Z`) for Slot producing between 1 and 100 Bins, along with a shared storage mode (default `dynamic`) and optional shared metric capacity limits
**Then** the system atomically creates all Bins in the range with normalized canonical barcode addresses and the shared attributes, assigns snake-route Pick Sequences traversing Aisles ascending, Racks ascending on odd Aisle numbers and descending on even Aisle numbers, Tiers ascending (bottom-to-top), and Slots ascending, starting at `(warehouse highest existing Pick Sequence across all active and inactive Bins, or 0 if none) + 10` in increments of 10 (using canonical barcode address as the deterministic tie-breaker), and confirms the total count created.

### AC-06 (US-03) — domain invariant
**Given** an authorized System Administrator is configuring a Custom Warehouse subject to the Free-tier 100-active-Bin cap
**When** the System Administrator submits a Bulk Bin Generator range whose bounds are inverted (`from > to`), whose size exceeds 100 Bins, would push the warehouse's active Bins above 100 (including under concurrent creation requests), or contains any address colliding with an existing active or inactive Bin in that warehouse
**Then** the system rejects the entire batch atomically with zero partial Bins created and explains the invalid range, the remaining active-Bin quota, or the conflicting canonical address.

### AC-06b (US-03) — error
**Given** an Account Holder has already submitted 10 Bulk Bin Generator attempts (successful or rejected, across Custom and Sandbox Warehouses combined) within the trailing 60-second window
**When** the Account Holder submits another Bulk Bin Generator request before the window resets
**Then** the system blocks the request with zero Bins created and explains in plain language that the bulk-generation rate limit has been reached and how many seconds to wait before retrying.

### AC-07 (US-04) — happy
**Given** an authorized System Administrator manages an unfrozen Bin
**When** the System Administrator hard-deletes an unused empty Bin (active or already inactive, with zero current or historical inventory movements, zero open or completed warehouse tasks, and zero Soft Freeze history records), or softly deactivates an active Bin with zero current stock balance and zero open warehouse tasks and later reactivates it while active-Bin quota remains
**Then** the system permanently removes the unused Bin or marks the deactivated Bin inactive (excluding it from active operations and freeing one slot in the active-Bin quota), displays a non-blocking readiness warning if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type, and restores the Bin to active status upon reactivation.

### AC-08 (US-04) — domain invariant
**Given** a Custom Warehouse has reached 100 active Bins, a Bin currently has an active Soft Freeze, or a Bin is inactive
**When** the System Administrator attempts to create a new Bin or reactivate an inactive Bin at the quota cap (including under concurrent requests), attempts to edit, deactivate, or delete a currently frozen Bin, or attempts to edit mutable attributes of an inactive Bin
**Then** the system blocks the action and explains plainly that the Free-tier 100-active-Bin quota is full, that a Warehouse Manager / Supervisor must lift the Soft Freeze before topology changes are allowed, or that an inactive Bin must be reactivated before its attributes can be edited.

### AC-09 (US-04) — cross-context
**Given** a Bin holds any inventory balance (on-hand, allocated, or expected stock) or is referenced by an open warehouse task in downstream operational modules, or has any historical inventory movement, completed task, or Soft Freeze history record (evaluated live for Soft Freeze history and via a pluggable cross-module occupancy boundary defaulting to unoccupied in Wave 3 until Steps 5–7 wire live inventory and task sources), or a System Administrator is working in the Sandbox Warehouse
**When** the System Administrator attempts to deactivate a currently occupied or open-task-referenced Bin, attempts to hard-delete a Bin with any current or historical movement, task, or Soft Freeze history record, or creates or reactivates Bins in the Sandbox Warehouse
**Then** the system blocks deactivation of the occupied or open-task-referenced Bin naming the active stock or task occupancy invariant (verified in Step 3 via controlled test doubles for stock/task occupancy), blocks hard-deletion of any historically used or previously frozen Bin instructing the administrator to softly deactivate it instead to preserve audit history, and enforces an independent 200-active-Bin ceiling inside the Sandbox Warehouse without counting Sandbox Bins against the Custom Warehouse Free-tier 100-Bin cap (blocking further Sandbox additions at 200 with guidance to deactivate Bins or reset the Sandbox).

### AC-10 (US-05) — happy
**Given** an authorized Warehouse Manager / Supervisor views an active Bin in the active warehouse
**When** the Warehouse Manager / Supervisor places a Soft Freeze on an unfrozen Bin using a freeze Reason Code (`Damaged Rack / Safety Hazard`, `Quality / Contamination Hold`, `Inventory Discrepancy / Cycle Count`, `Blocked Access / Maintenance`, or `Other`; with `Short-Pick Discrepancy` reserved for downstream automatic freezes) or lifts an existing Soft Freeze using an unblock Reason Code (`Issue Resolved / Repaired`, `Count / Audit Verified`, `Freeze Placed in Error`, or `Other`), providing a mandatory explanation when `Other` is chosen (and an optional note for other codes)
**Then** the system updates the Bin's Soft Freeze state, appends an immutable freeze history record containing actor, timestamp, action, Reason Code, and explanation/note, confirms the change, and displays a non-blocking readiness warning if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type.

### AC-11 (US-05) — error
**Given** an authorized Warehouse Manager / Supervisor attempts to change a Bin's Soft Freeze state
**When** the target Bin is inactive, the target Bin is already in the requested freeze state (freezing an already-frozen Bin or unblocking an already-unfrozen Bin), or the submitted Reason Code or required `Other` explanation is missing or blank
**Then** the system blocks the action without appending a history record and explains in plain language that only active Bins can be frozen, the Bin is already in that state, or a valid Reason Code and non-empty explanation are required.

### AC-12 (US-05) — authorization
**Given** an active warehouse member whose current selected role in the warehouse is not Warehouse Manager / Supervisor (such as System Administrator or Picker / Storekeeper) attempts to freeze or unblock a Bin, or a member whose current selected role is not System Administrator attempts to create, edit, deactivate, or delete a Zone or Bin
**When** the member submits the unauthorized action
**Then** the system re-verifies the caller's active role and warehouse membership, denies the action in plain language, and leaves the Zone or Bin state unchanged.

### AC-13 (US-06) — happy
**Given** any active warehouse member (Picker / Storekeeper, WMS Operator / Dispatcher, Receiver, Checker, Packer, Loader / Shipper, Inventory Auditor, System Administrator, or Warehouse Manager / Supervisor) opens the warehouse topology directory on desktop or mobile
**When** the member browses, filters, or searches by Zone, Zone type, canonical barcode address, storage mode, active/inactive status, or Soft Freeze status, or opens a Bin's details to inspect its Soft Freeze history
**Then** the system displays matching Zones and Bins with their canonical barcode address, Pick Sequence, metric capacity limits, active state, Soft Freeze status, current freeze Reason Code (when frozen), and read-only append-only Soft Freeze history sorted newest-first (timestamp, action, Reason Code, explanation/note, and actor display name), while hiding Zone/Bin configuration and Soft Freeze action controls from roles that lack permission for them.

### AC-14 (US-06) — authorization
**Given** an Account Holder does not hold an active membership in a target Custom Warehouse
**When** the Account Holder attempts to view, search, or mutate any Zone or Bin belonging to that warehouse
**Then** the system denies access and hides the existence of the target warehouse's Zones and Bins completely so no cross-tenant topology data is disclosed.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Latency p95 single Zone/Bin write & Soft Freeze | ≤ 250 ms | Server action / handler duration telemetry (p95) |
| Latency p95 Bulk Bin Generator (up to 100 Bins) | ≤ 800 ms | Server action / handler duration telemetry (p95) |
| Latency p95 topology browse/filter/search (up to 500 Bins) | ≤ 200 ms | Server render / query duration telemetry (p95) |
| Throughput | ≥ 20 req/s per instance | Integration / smoke load check in CI |
| Availability | 99.5% | Monthly hosted availability window (aligned with `$0` free-tier ceiling) |
| Concurrency & quota accuracy | 0 active-Bin quota breaches (>100 on Free Custom Warehouse or >200 on Sandbox Warehouse) and 0 duplicate canonical addresses under concurrent creation/reactivation | Integration concurrency test suite in CI |
| Mobile & desktop layout stability | CLS ≤ 0.1 and touch targets ≥ 44px on mobile (< 768px) | Automated desktop + mobile E2E checks |

## 6.1 Security / privacy

- **Data classification:** `internal` — operational warehouse layout, capacity limits, and freeze audit records belonging to a specific tenant warehouse.
- **Personal data touched:** None directly new; freeze audit history references existing actor identity (`Account Holder` identifier / display name) already managed by authentication.
- **AuthZ/AuthN impact:** Every topology read requires an active warehouse membership; every Zone/Bin configuration mutation re-verifies active role `System Administrator` in the target warehouse; every Soft Freeze / unblock mutation re-verifies active role `Warehouse Manager / Supervisor` in the target warehouse; every query is strictly scoped to the caller's active `warehouse_id`.
- **Abuse cases:**
  - Cross-tenant access: Non-members probing another warehouse's Zones or Bins receive a hide-existence denial with zero disclosure of whether the Zone or Bin exists.
  - Role escalation / stale tab: A member whose active role changed or whose `System Administrator` or `Warehouse Manager / Supervisor` grant was revoked is denied on the server-side re-check with a plain-language permission denial.
  - Quota bypass via concurrent bulk generation or create/deactivate sprawl: Concurrent bulk creation and reactivation are serialized per warehouse so active Bins never exceed 100 on a Free Custom Warehouse or 200 on a Sandbox Warehouse; single Bulk Bin Generator requests are capped at 100 Bins per call and rate-limited via a durable cross-instance trailing 60-second window to ≤ 10 submitted bulk-generation attempts per minute per Account Holder (counting both successful and rejected attempts across Custom and Sandbox Warehouses).
  - Audit-trail tampering / blank freeze reasons: Freeze history is append-only (no edit or delete capability exposed) and blank/whitespace reasons are rejected.
- **Security review:** Required — M-sized feature introducing new role-split mutation boundaries (`System Administrator` vs `Warehouse Manager / Supervisor`) and tenant-scoped quota enforcement.

## 7. Metrics / KPIs

- **Time to configure a 50-Bin manual-rack warehouse** — baseline: 0 (greenfield feature; manual single-entry benchmark >10 minutes), target: ≤ 2 minutes via Bulk Bin Generator within 7 days of Step 3 ship (measured via evaluator walkthrough timing).
- **Active-Bin quota & address-uniqueness defect rate** — baseline: 0 (new feature), target: 0 quota breaches and 0 duplicate canonical barcode addresses across 100% of CI integration concurrency runs from day 1 of ship.
- **Mobile-vs-desktop topology task completion parity** — baseline: 0 (new feature), target: 100% of core topology flows (create Zone, bulk-generate Bins, Soft Freeze/unblock, browse/search) passing automated desktop and mobile E2E suites at ship.

## 8. Open questions

- [ ] Should Custom Warehouses on the Free tier also enforce a total (active + inactive) archived-Bin ceiling (e.g., 500 total Bins) to prevent unbounded inactive-Bin sprawl? Default now: no separate inactive cap in Step 3 (only 100 active Bins enforced + 100 Bins/batch generator cap). — owner: Nazarii Lesniak, due: before sdd:data-model
- [ ] When a Bin's storage mode is switched from dynamic to static in Step 5+ while it already holds multiple distinct SKUs, should the system block the switch or allow it with a warning governing only future putaways? Default now: Step 3 allows toggling storage mode on unfrozen Bins since no stock exists yet; Step 5 locks the multi-SKU rule. — owner: Nazarii Lesniak, due: before Step 5 sdd:specify
