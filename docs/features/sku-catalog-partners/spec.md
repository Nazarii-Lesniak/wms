---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-13"
feature_size: "M"
---

# Spec — sku-catalog-partners

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Reference module / docs / channels used:** [docs/idea-brief.md](../../idea-brief.md), [docs/roadmap.md](../../roadmap.md), [docs/features/warehouse-topology/spec.md](../warehouse-topology/spec.md).

## 1. Context

Small manual-rack warehouse teams and solo technical evaluators need a bilingual (`uk` default, `en`) master-data foundation for products and trading counterparties—SKUs, SKU Categories, `SKU Packaging` conversion tiers, Batches with expiry tracking and Batch Holds, and a unified Partners directory—accessible with full parity on both mobile phones and desktop screens. Without normalized product codes, collision-free barcodes, exact integer `Base UoM` conversion rules, and supervisor-controlled Batch Holds, downstream inventory ledger movements, inbound ASN receiving, and FEFO snake-route picking suffer from 12× quantity errors, fragmented lot tracking, and unsafe shipping of quarantined goods.

Building this catalog and partners module now in Wave 3 alongside warehouse topology (Step 3), on top of Step 2's multi-tenant warehouse isolation and 9-role workspace shell, unlocks the ACID three-counter inventory ledger and movement engine (Step 5) and subsequent receiving and picking workflows (Steps 6–7). Because stock balances, ASNs, and outbound orders ship in Steps 5–7, Step 4 checks live references against its own catalog tables (categories, packaging tiers, and batches) while evaluating cross-module stock and document usage through a pluggable usage-check boundary that defaults to unused in Wave 3 (mirroring Step 3's pluggable occupancy boundary and avoiding premature placeholder tables).

Combining the owner-accepted product direction from `docs/idea-brief.md` with competitive research and failure-mode critique, this feature establishes: (1) a single warehouse-wide unique normalized barcode pool across SKUs and `SKU Packaging` tiers that rejects collisions with physical Bin canonical addresses; (2) integer `Base UoM` accounting paired with `SKU Packaging` multipliers (`≥ 2`), keeping `Base UoM`, conversion multipliers, and `track_batches`/`requires_expiry` flags immutable once referenced by batches, stock, or documents while allowing metadata updates and soft deactivation; (3) normalized `(warehouse, SKU, batch_number)` Batch tracking with `Warehouse Manager / Supervisor`-exclusive Batch Holds backed by mandatory Reason Codes, append-only hold history, and visibility into affected active allocations; (4) a unified Partners directory (`supplier`, `customer`, `both`) with type-narrowing and soft-deactivation safeguards; (5) atomic 200-active-SKU Free Custom Warehouse and independent 500-active-SKU Sandbox Warehouse quotas; and (6) optional `≤ 2 MB` raster-only SKU thumbnails validated by file header inspection and uploaded outside transactional boundaries with compensating orphan cleanup.

Traceability: preserves owner-accepted constraints from `docs/idea-brief.md` (`§2`, `§3`, `§5`, `§6`, `§7`), Step 4 scope and Wave 3 parallel-safety boundaries from `docs/roadmap.md`, and the quota, soft-hold audit, and cross-module boundary patterns established in [docs/features/warehouse-topology/spec.md](../warehouse-topology/spec.md).

## 2. Goals

- Enable a `WMS Operator / Dispatcher` to maintain a clean product catalog (SKUs, SKU Categories, integer `SKU Packaging` conversions, pre-registered Batches, optional raster thumbnails, and Partners) through a bilingual (`uk` default, `en`) interface and bilingual system-enum labels (`Base UoM`, `Reason Code`, Partner role types) while storing operator-entered names and descriptions as single-language strings across mobile and desktop without barcode ambiguity or conversion drift.
- Protect downstream inventory integrity and product safety by enforcing immutable post-use conversion math and tracking flags, atomic Free-tier and Sandbox active-SKU quotas, and `Warehouse Manager / Supervisor`-controlled Batch Holds with an append-only Reason Code audit trail.
- Expose consistent read-only catalog, batch hold, and partner lookup across all active warehouse roles while strictly isolating tenant data and external media keys per warehouse.

## 3. Non-goals

- Static-bin primary-SKU bindings and live stock balance or ledger tracking — belong to the Inventory ledger engine (Step 5) so SKU catalog management stays decoupled from physical bin rules in Wave 3.
- Printable SKU barcode labels and nested LPN container hierarchies (`Pallet -> Box -> SKU`) — label printing ships with receiving and packing flows (Steps 6–7), and nested LPN containers are excluded from MVP scope in favor of flat `Base UoM` and `SKU Packaging` multipliers.
- 3PL multi-depositor owner tariffs, partner returnable-tare debt tracking, and CSV bulk catalog import/export — explicitly excluded from solo MVP scope to keep master-data workflows focused on manual-rack operations.
- SVG image uploads, multi-photo product galleries, and public marketing product pages — thumbnails are limited to a single optional raster photo (`≤ 2 MB`) to stay within zero-budget storage limits and prevent script-injection risks.

## 4. User stories

### US-01: Manage SKU Categories
**As a** WMS Operator / Dispatcher
**I want** to create, rename, softly deactivate or reactivate, and delete empty SKU Categories within the active warehouse
**So that** products are organized cleanly for catalog filtering and reporting without breaking historical product references.

### US-02: Manage SKU lifecycle and quotas
**As a** WMS Operator / Dispatcher
**I want** to create SKUs with unique codes, optional normalized barcodes, integer Base UoM, optional metric weight/dimensions, and batch/expiry flags, edit mutable fields, softly deactivate or reactivate SKUs within active-SKU quotas, and hard-delete unused SKUs
**So that** the warehouse product master stays accurate within Free-tier and Sandbox limits without corrupting inventory history.

### US-03: Manage optional SKU thumbnails
**As a** WMS Operator / Dispatcher
**I want** to upload, replace, or remove a single optional raster thumbnail (≤ 2 MB) for a SKU outside inventory locks
**So that** warehouse floor staff can visually confirm products on mobile and desktop screens without risking storage exhaustion or workspace security.

### US-04: Configure SKU Packaging conversions
**As a** WMS Operator / Dispatcher
**I want** to add, update metadata for, softly deactivate, or hard-delete unused SKU Packaging tiers with integer Base UoM multipliers (≥ 2), optional metric dimensions/weight, and unique warehouse barcodes
**So that** receiving and picking scanners accurately convert cases or boxes into integer Base UoM units.

### US-05: Register and manage unused Batches
**As a** WMS Operator / Dispatcher
**I want** to pre-register and inspect normalized Batches for batch-tracked SKUs with optional manufacturing dates and SKU-enforced expiry dates, and correct dates or hard-delete a Batch only before it has any stock, document, or Batch Hold history
**So that** lot traceability and FEFO expiry data are ready before inbound receiving and outbound allocation without allowing post-use history tampering.

### US-06: Place and lift Batch Holds
**As a** Warehouse Manager / Supervisor
**I want** to place or lift a Batch Hold with a mandatory Reason Code, inspect the append-only hold history, and see any affected active allocations
**So that** quarantined or recalled lots are immediately blocked from new outbound allocations with an accountable audit trail.

### US-07: Maintain unified Partners directory
**As a** WMS Operator / Dispatcher
**I want** to create, edit, softly deactivate or reactivate, and hard-delete unused Partners tagged as supplier, customer, or both
**So that** inbound ASNs and outbound orders reference consistent counterparties without duplicating shared suppliers and customers.

### US-08: Browse and search catalog read-only
**As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** to browse, filter, and search SKU Categories, SKUs, SKU Packaging barcodes, Batches, Batch Hold statuses, and Partners on mobile and desktop
**So that** every floor and management role can verify product details and lot holds without accidental catalog edits.

## 5. Acceptance criteria

### AC-01 (US-01) — happy
**Given** an authorized WMS Operator / Dispatcher is working in an active warehouse
**When** the WMS Operator / Dispatcher creates a SKU Category with a non-empty single-string name (trimmed, preserving display case, unique case-insensitively across active and inactive SKU Categories in that warehouse), renames an existing SKU Category, softly deactivates or reactivates a SKU Category, or hard-deletes an empty SKU Category referenced by zero active and zero inactive SKUs
**Then** the system records the SKU Category in that warehouse, confirms the change, preserves historical SKU links on deactivation, and permanently removes an empty SKU Category upon deletion.

### AC-02 (US-01) — domain invariant
**Given** a SKU Category name is blank or matches an existing active or inactive SKU Category (trimmed, case-insensitively) in the active warehouse, a SKU Category is referenced by at least one active or inactive SKU, or a SKU Category is inactive
**When** the WMS Operator / Dispatcher attempts to create or rename a SKU Category to a blank or colliding name, attempts to delete a SKU Category referenced by any SKU, or attempts to assign a new, reactivated, or edited SKU to an inactive SKU Category (other than keeping an existing SKU's already-assigned inactive category unchanged while editing other fields)
**Then** the system blocks the action and explains in plain language that SKU Category names must be non-empty and unique (case-insensitively across active and inactive categories), referenced categories cannot be deleted until SKUs are reassigned, and inactive SKU Categories cannot accept new assignments or reactivations (while allowing edits to other fields or reassignment to an active category on already-assigned SKUs).

### AC-03 (US-02) — happy
**Given** an authorized WMS Operator / Dispatcher is working in an active warehouse with remaining active-SKU quota
**When** the WMS Operator / Dispatcher creates a SKU with a unique normalized code (trimmed uppercase ASCII alphanumeric/hyphen/underscore, 1–40 characters), a non-empty single-string display name, an integer Base UoM from the closed bilingual set (`piece`, `gram`, `kilogram`, `milliliter`, `liter`, `centimeter`, `meter`, `pair`, `set`), an optional unique warehouse barcode (trimmed uppercase printable ASCII with no internal whitespace, 1–64 characters preserving leading zeros; blank input treated as absent), an optional active SKU Category, optional positive metric weight (`kg`) and dimensions (`length`, `width`, `height` in `cm`, up to 2 decimal places), and `track_batches` / `requires_expiry` flags, or later edits mutable metadata (single-string display name, SKU Category, description, metric weight/dimensions, or optional barcode while unreferenced by stock or operational documents), softly deactivates/reactivates a SKU, or hard-deletes a strictly unused SKU (referenced by zero SKU Packaging tiers, zero Batches, zero stock/ledger entries, and zero operational documents)
**Then** the system normalizes the SKU code and optional barcode, stores the SKU as active in that warehouse, confirms creation, persists mutable metadata updates, frees one active-SKU quota slot upon soft deactivation, and permanently removes a strictly unused SKU upon hard-deletion.

### AC-04 (US-02) — error
**Given** an authorized WMS Operator / Dispatcher is creating or editing a SKU in the active warehouse
**When** the WMS Operator / Dispatcher submits a blank or malformed SKU code, an unsupported Base UoM value outside the closed catalog set, a SKU code colliding with any existing active or inactive SKU in that warehouse, a malformed barcode (non-ASCII, containing internal whitespace, or exceeding 64 characters), a barcode colliding with any active or inactive SKU or SKU Packaging barcode or matching any existing active or inactive Bin canonical address or 5-segment Bin address syntax in that warehouse, `requires_expiry` enabled while `track_batches` is disabled, or a non-positive or over-precision (> 2 decimal places) weight or dimension value
**Then** the system blocks the save without mutating catalog records and identifies clearly which validation rule failed.

### AC-05 (US-02) — domain invariant
**Given** a Custom Warehouse has reached 200 active SKUs, a Sandbox Warehouse has reached 500 active SKUs, a SKU already has at least one SKU Packaging tier, Batch, stock balance, or operational document reference (checked live for catalog records and via the pluggable cross-module usage boundary defaulting to unused in Wave 3)
**When** the WMS Operator / Dispatcher attempts to create or reactivate a SKU at the active-SKU cap (including under concurrent requests), attempts to deactivate a SKU that holds active stock or open document references, attempts to change `Base UoM` on a SKU referenced by any SKU Packaging tier, Batch, stock balance, or operational document, or attempts to change `track_batches` or `requires_expiry` on a SKU referenced by any Batch, stock balance, or operational document
**Then** the system serializes quota checks per warehouse to guarantee zero active-SKU cap breaches (keeping Sandbox SKUs independent of Custom Warehouse Free-tier caps), blocks deactivation of stock- or document-bound SKUs, and blocks changing `Base UoM` (once any SKU Packaging, Batch, stock, or document reference exists) or `track_batches` / `requires_expiry` (once any Batch, stock, or document reference exists), instructing the operator to create a replacement SKU and deactivate the old one.

### AC-06 (US-03) — happy
**Given** an authorized WMS Operator / Dispatcher submits a SKU create or edit form in the active warehouse
**When** the WMS Operator / Dispatcher attaches an optional single raster image (`JPEG`, `PNG`, or `WebP`, `≤ 2 MB`, verified via file header inspection) executed as part of the save submission prior to catalog persistence (outside transactional stock locks, with no pre-save upload before form submission), replaces an existing thumbnail, or removes a thumbnail
**Then** the system associates the validated warehouse-scoped thumbnail key with the SKU, displays the thumbnail on desktop and mobile views, and triggers compensating cleanup of any superseded or removed external media object (as well as the newly uploaded media if the SKU save subsequently fails), leaving zero orphaned media when a user cancels or abandons an unsubmitted form.

### AC-06b (US-03) — error
**Given** an authorized WMS Operator / Dispatcher attempts to upload a SKU thumbnail
**When** the file exceeds `2 MB`, uses a disallowed or spoofed format (including `SVG` or mismatched file header bytes), exceeds the upload rate limit (`15` uploads per trailing 60-second window per Account Holder), or an external media read transiently fails during catalog viewing
**Then** the system blocks invalid or throttled uploads on save with a clear plain-language explanation (including wait seconds when rate-limited) without uploading to external storage or mutating the SKU, and renders a non-blocking fallback placeholder when an external thumbnail is temporarily unreachable.

### AC-07 (US-04) — happy
**Given** an authorized WMS Operator / Dispatcher manages SKU Packaging for a SKU in the active warehouse (the parent SKU must be active to add a new tier, while existing tiers may also be maintained, softly deactivated, or hard-deleted on an inactive SKU)
**When** the WMS Operator / Dispatcher adds a SKU Packaging tier with a non-empty single-string tier name (trimmed, preserving display case, unique case-insensitively across active and inactive tiers for that SKU), an integer Base UoM conversion multiplier (`≥ 2`), an optional unique warehouse barcode (following the same trimmed uppercase printable ASCII 1–64 character rule preserving leading zeros; blank input treated as absent), and optional positive metric weight and dimensions (up to 2 decimal places), updates mutable packaging metadata (tier name, weight, dimensions, or barcode while unused), softly deactivates or reactivates a tier, or hard-deletes an unused SKU Packaging tier
**Then** the system normalizes the packaging barcode, saves the SKU Packaging tier bound to that SKU, confirms creation, and persists allowed metadata edits or clean removals.

### AC-08 (US-04) — domain invariant
**Given** an authorized WMS Operator / Dispatcher manages SKU Packaging for a SKU
**When** the WMS Operator / Dispatcher attempts to add a new SKU Packaging tier to an inactive SKU, submits a non-integer or `< 2` conversion multiplier, submits a blank or case-insensitively colliding packaging tier name (across active or inactive tiers on the same SKU), submits a malformed barcode (non-ASCII, internal whitespace, or exceeding 64 characters), submits a barcode colliding with any active or inactive SKU or SKU Packaging barcode or matching any active or inactive Bin canonical address or 5-segment Bin address syntax in the warehouse, or attempts to change the conversion multiplier or hard-delete a SKU Packaging tier already referenced by stock or operational documents (evaluated via the cross-module usage boundary)
**Then** the system blocks the action and explains plainly that new tiers require an active SKU, packaging multipliers must be integers `≥ 2`, warehouse barcodes must be unique, and conversion multipliers on referenced tiers are immutable (instructing the operator to deactivate the tier and add a new packaging tier instead).

### AC-09 (US-05) — happy
**Given** an authorized WMS Operator / Dispatcher manages a Batch in the active warehouse (the target SKU must be active and have `track_batches` enabled to register a new Batch; existing strictly unused Batches may still be hard-deleted even if the parent SKU is later deactivated)
**When** the WMS Operator / Dispatcher registers a Batch with a non-empty normalized batch number (trimmed uppercase ASCII alphanumeric or hyphen/underscore/dot/slash with no internal whitespace, 1–64 characters, unique per `(warehouse, SKU, batch_number)`), an optional manufacturing date, and an expiry date (mandatory when `requires_expiry` is enabled on the SKU, optional otherwise), or updates manufacturing/expiry dates or hard-deletes a strictly unused Batch that has zero stock, zero document references, and zero Batch Hold history records
**Then** the system records the Batch in that warehouse with unheld status, displays its lot and expiry metadata alongside the SKU, persists allowed pre-use date corrections (enforcing `requires_expiry` and date order), and permanently removes strictly unused Batches upon deletion.

### AC-09b (US-05) — error
**Given** an authorized WMS Operator / Dispatcher attempts to register, edit, or delete a Batch
**When** the target SKU is inactive during new Batch creation or has `track_batches` disabled, the SKU has `requires_expiry` enabled and `expiry_date` is omitted, `expiry_date` is earlier than the provided manufacturing date, the batch number is blank or violates the 1–64 character uppercase ASCII lot format (no internal whitespace or unsupported characters), the normalized batch number matches any existing Batch (including case or outer whitespace variants) for that SKU in the warehouse, or the operator attempts to modify the batch number, edit dates, or hard-delete a Batch that already has stock, document references, or any Batch Hold history
**Then** the system blocks the action without mutating or silently overwriting existing Batch data and explains the exact validation, duplicate-lot conflict, or post-use immutability invariant in plain language.

### AC-10 (US-06) — happy
**Given** an authorized Warehouse Manager / Supervisor inspects an existing Batch in the active warehouse (regardless of whether the parent SKU is currently active or inactive)
**When** the Warehouse Manager / Supervisor places a Batch Hold on an unheld Batch using a hold Reason Code (`Quality / Contamination Hold`, `Supplier Recall`, `Damaged / Compromised Lot`, `Expired / Near-Expiry Hold`, or `Other`) or lifts an existing Batch Hold using a release Reason Code (`Issue Resolved / Cleared`, `Re-inspection Passed`, `Hold Placed in Error`, or `Other`), with a mandatory explanation when `Other` is selected
**Then** the system updates the Batch Hold state, appends an immutable hold-history record containing actor, timestamp, action, Reason Code, and explanation/note, blocks new outbound allocations for that Batch while keeping stock visible, and surfaces any active allocations or open picking counts reported by the cross-module usage boundary.

### AC-10b (US-06) — error
**Given** an authorized Warehouse Manager / Supervisor attempts to change a Batch Hold state
**When** the Batch is already in the requested hold state, or the Reason Code or required `Other` explanation is missing or blank
**Then** the system blocks the action without appending a history record and explains in plain language that the Batch is already in that state or that a valid Reason Code and explanation are required.

### AC-11 (US-07) — happy
**Given** an authorized WMS Operator / Dispatcher is working in an active warehouse
**When** the WMS Operator / Dispatcher creates a Partner in the unified directory with a unique normalized partner code (trimmed uppercase ASCII alphanumeric/hyphen/underscore, 1–40 characters, unique across active and inactive Partners in that warehouse), non-empty single-string name, role type (`supplier`, `customer`, or `both`), and optional structured contact fields (contact name, work email, and business phone), updates Partner fields, softly deactivates or reactivates a Partner, or hard-deletes a strictly unused Partner
**Then** the system stores the Partner in that warehouse, confirms the update, allows soft deactivation even when open ASNs or outbound orders exist (keeping deactivated Partners visible on historical and existing open documents while excluding them from new document selection), and permanently removes strictly unused Partners upon deletion.

### AC-11b (US-07) — cross-context
**Given** a SKU has child `SKU Packaging` tiers or `Batch` records, or a SKU, SKU Packaging tier, or Partner is referenced by inventory balances, ledger entries, inbound ASNs, or outbound orders reported by the pluggable cross-module usage boundary (verified in Wave 3 via controlled test doubles until Steps 5–7 wire live inventory and document sources)
**When** a WMS Operator / Dispatcher attempts to hard-delete that Partner or SKU, softly deactivate a referenced Partner (including one with open documents), or attempts to narrow a Partner's role type (removing `supplier` when referenced by inbound ASNs or removing `customer` when referenced by outbound orders)
**Then** the system permits soft deactivation of the Partner while keeping existing open and historical documents traceable, blocks hard-deletion or incompatible role narrowing, names the blocking child or cross-module reference invariant (instructing the operator to remove unused `SKU Packaging` / `Batch` records first if no stock or documents exist, or to softly deactivate once referenced by stock or documents), and preserves historical traceability.

### AC-11c (US-07) — error
**Given** an authorized WMS Operator / Dispatcher is creating or editing a Partner in the active warehouse
**When** the WMS Operator / Dispatcher submits a blank or malformed partner code, a duplicate partner code colliding with any active or inactive Partner in that warehouse, a blank Partner name, or a malformed non-blank work email address
**Then** the system blocks the save without mutating Partner records and explains clearly in plain language which validation or uniqueness rule failed.

### AC-12 (US-08) — happy
**Given** any active warehouse member (`System Administrator`, `Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, or `Inventory Auditor`) opens the catalog or partners directory on desktop or mobile
**When** the member browses, filters by SKU Category, active status, batch-tracking, Batch Hold status, or Partner role type, or searches by SKU code, name, normalized SKU/packaging barcode (normalized with the same trim-and-uppercase rule), batch number, or Partner code/name
**Then** the system displays matching records with SKU details, thumbnail preview, `Base UoM`, `SKU Packaging` multipliers and barcodes, Batches, active Batch Hold Reason Code, and newest-first Batch Hold history while hiding create, edit, delete, and Batch Hold controls from roles without permission.

### AC-13 (US-01, US-02, US-03, US-04, US-05, US-06, US-07, US-08) — authorization
**Given** an Account Holder lacks active membership in a target Custom Warehouse, or holds an active membership whose current selected role lacks privilege for the requested mutation (such as a `Picker / Storekeeper` attempting catalog edits, or a `WMS Operator / Dispatcher` attempting to place or lift a Batch Hold)
**When** the caller attempts to read, search, or mutate any SKU Category, SKU, thumbnail, SKU Packaging, Batch, Batch Hold, or Partner
**Then** the system re-verifies warehouse membership and active role on every operation, completely hides existence across non-member tenants, denies unauthorized role actions in plain language, and leaves all catalog, Batch Hold, and external media state unchanged.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Latency p95 single SKU, category, packaging, batch, or partner write | ≤ 250 ms | Server action / handler duration telemetry (p95) |
| Latency p95 Batch Hold / release with audit append | ≤ 250 ms | Server action / handler duration telemetry (p95) |
| Latency p95 catalog, batch, and partner browse/filter/barcode search (up to 500 SKUs) | ≤ 200 ms | Server render / query duration telemetry (p95) |
| Latency p95 thumbnail upload validation and key persistence (≤ 2 MB file) | ≤ 1500 ms | End-to-end upload-to-confirm telemetry excluding client network bandwidth (p95) |
| Throughput | ≥ 20 req/s per instance | Integration / smoke load check in CI |
| Availability | 99.5% | Monthly hosted availability window (aligned with `$0` free-tier ceiling) |
| Concurrency, quota, and media cleanup accuracy | 0 active-SKU quota breaches (> 200 on Free Custom Warehouse or > 500 on Sandbox Warehouse), 0 duplicate codes/barcodes/batch keys under concurrent writes, and 0 orphaned media keys on failed saves | Integration concurrency and compensation test suite in CI |
| Mobile & desktop layout stability | CLS ≤ 0.1 and touch targets ≥ 44px on mobile (< 768px) | Automated desktop + mobile E2E checks |

## 6.1 Security / privacy

- **Data classification:** `internal` — operational product master data, packaging dimensions, batch expiry/hold audit logs, optional product thumbnails, and counterparty business directory entries belonging to a specific tenant warehouse.
- **Personal data touched:** Business counterparty contact details (contact name, work email, business phone) in `Partner` records (`internal` business contact metadata, no consumer PII or payment credentials), plus existing `Account Holder` actor identifiers/display names referenced in `Batch Hold` audit history.
- **AuthZ/AuthN impact:** Every catalog, batch, and partner read requires an active warehouse membership; every `SKU Category`, `SKU`, thumbnail, `SKU Packaging`, `Batch`, and `Partner` mutation re-verifies active role `WMS Operator / Dispatcher` in the target warehouse; every `Batch Hold` / release mutation re-verifies active role `Warehouse Manager / Supervisor` in the target warehouse; every query, barcode uniqueness check, and external media key binding is strictly scoped to the caller's active `warehouse_id`.
- **Abuse cases:**
  - Cross-tenant data or media-key hijacking: Non-members probing another warehouse's catalog or attempting to bind or delete a `SKU Category` or external media key belonging to another warehouse receive a hide-existence denial with zero cross-tenant disclosure or external asset mutation.
  - Role escalation / stale tab: A member whose active role changed or whose `WMS Operator / Dispatcher` or `Warehouse Manager / Supervisor` grant was revoked is denied on server-side re-check with a plain-language permission denial.
  - Stored XSS / spoofed or oversized media upload: Server-side file header inspection rejects `SVG`, HTML, executables, and files `> 2 MB`, permitting strictly `JPEG`, `PNG`, and `WebP` stored under opaque server-generated keys, with uploads rate-limited via a durable trailing 60-second window to `≤ 15` attempts per minute per `Account Holder` (and compensating cleanup on failed/aborted saves to protect the `2 GB` storage cap).
  - Quota bypass or Batch Hold evasion: Concurrent SKU creations/reactivations are serialized per warehouse; `track_batches` / `requires_expiry` flags lock after first batch/stock/document reference so a held batch cannot be bypassed by disabling batch tracking; and `Batch Hold` history is strictly append-only.
- **Security review:** Required — M-sized feature introducing external raster file uploads (`StoragePort`), counterparty business-contact fields, and role-split mutation boundaries (`WMS Operator / Dispatcher` vs `Warehouse Manager / Supervisor`).

## 7. Metrics / KPIs

- **Time to set up a complete SKU with multi-level packaging and pre-registered batch** — baseline: 0 (greenfield feature; manual multi-sheet setup benchmark > 5 minutes), target: ≤ 90 seconds on both desktop and mobile within 7 days of Step 4 ship (measured via evaluator walkthrough timing).
- **Barcode collision, quota breach, and conversion-drift defect rate** — baseline: 0 (new feature), target: 0 active-SKU quota breaches, 0 cross-entity barcode or Bin collisions, and 0 post-use multiplier or tracking-flag mutations across 100% of CI integration concurrency runs from day 1 of ship.
- **Mobile-vs-desktop catalog and Batch Hold parity** — baseline: 0 (new feature), target: 100% of core catalog flows (create SKU with thumbnail and packaging, register Batch, Supervisor Batch Hold/release, create Partner, barcode/category search) passing automated desktop and mobile E2E suites at ship.
- **Orphaned media storage leak rate** — baseline: 0 (new feature), target: 0 uncleaned media keys left after failed SKU saves, thumbnail replacements, or unused SKU deletions across CI compensation tests from day 1 of ship.

## 8. Open questions

- [ ] Should Custom Warehouses on the Free tier also enforce a total (active + inactive) archived-SKU ceiling (e.g., 500 total SKUs) to prevent unbounded inactive-SKU sprawl? Default now: no separate inactive cap in Step 4 (only 200 active SKUs enforced per Custom Warehouse and 500 active SKUs per Sandbox Warehouse). — owner: Nazarii Lesniak, due: before sdd:data-model
- [ ] When a `SKU` or `SKU Packaging` tier with historical stock/document references is softly deactivated, should its barcode remain permanently reserved against reuse (preventing old shelf labels from ever scanning as a different SKU) or be releasable via an explicit "clear barcode" action prior to deactivation? Default now: barcodes remain reserved across both active and inactive records (freed only upon hard-deletion of strictly unused records or clearing an optional barcode before operational reference). — owner: Nazarii Lesniak, due: before sdd:data-model
