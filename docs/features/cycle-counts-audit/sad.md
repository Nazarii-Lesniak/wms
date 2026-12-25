---
status: Approved
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-23"
feature_size: "M"
target_surfaces: ["backend-service", "web-frontend"]
---

# Software Architecture Document — cycle-counts-audit

## 1. Introduction and goals

**Intent.** Step 8 (`cycle-counts-audit`) closes the physical-to-system inventory accuracy control loop across the multi-tenant bilingual (`uk` default, `en`) WMS monolith—connecting `Short-Pick`-triggered recounts queued by Step 7 and manually launched `Cycle Count Campaign` batches (`Storage` `Bin`s, `Zone`/aisle ranges, or `SKU` unions with `on_hand > 0`), through strictly blind full-`Bin` physical counting (`Inventory Auditor`, 3-way barcode scan, client-side claim-token drafts, `Unmatched Finding` capture, unconditional empty-`Bin` confirmation, and server-side balance redaction), into whole-`Bin` `Warehouse Manager / Supervisor` `Discrepancy Adjustment` settlement (live `on_hand` baseline re-verification, `allocated` protection, `lost_and_found` & `Quarantine` routing, `Account Holder`-level segregation of duties, and independent origin-tagged `Freeze Hold` coexistence).

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Concurrency, Freeze Hold coexistence & zero-sum ledger integrity** — zero duplicate active `Blind Recount Task` records per `Bin`, zero double-claimed recounts, zero double-settled `Discrepancy Adjustment` decisions, zero manually locked `Freeze Hold` records cleared on audit close, and zero non-zero `Stock Ledger` drifts.
2. **Blind-count secrecy, segregation of duties & multi-tenant safety** — 100% server-side redaction of expected `SKU` lists, `SKU`-scoped campaign titles, `Stock Quant`/`Stock Ledger` balances, adjustment outcome tags, and all variance numbers for active `Inventory Auditor` sessions; strict `Account Holder`-level segregation of duties; and hide-existence `Not Found` for non-members.
3. **Operational responsiveness & `$0` compute hygiene** — p95 ≤ 350 ms for audit writes, p95 ≤ 200 ms for campaign/queue/adjustment browse & filter (up to 2,000 records), zero server writes per blind scan, zero background polling requests when tab hidden or idle > 90 seconds, and zero background cron jobs.

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| `Warehouse Manager / Supervisor` | Launches/cancels `Cycle Count Campaign`s, reviews/re-links/approves/rejects `Discrepancy Adjustment`s, reclaims stalled recounts, layers/releases manual `Freeze Hold`s | No |
| `WMS Operator / Dispatcher` | Launches/cancels `Cycle Count Campaign`s; registers/activates missing `SKU` or `Batch` records in catalog for `Unmatched Finding` resolution | No |
| `Inventory Auditor` | Claims and executes strictly blind `Blind Recount Task` counts on mobile/desktop without seeing expected balances or variance numbers | No |
| `System Administrator`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper` | Read-only warehouse-scoped browsing of audit queues/history; `System Administrator` role revocation/member removal guarded against active `Blind Recount Task`s; `Picker / Storekeeper` shares max-1 active task limit | No |
| `Warehouse Owner` | Counted alongside active supervisors/auditors for SoD and `attempt + 1` exclusion; retains unrestricted `Role Switcher` | No |
| Tech Lead | SAD and ADR architectural approval | Yes |

## 2. Constraints

**Technical.**
- **Language & runtime:** Node.js `26.x`, TypeScript `7.0.2` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`).
- **Web framework & UI:** Next.js `16.5+` (App Router, `typedRoutes: true`, `src/proxy.ts`, no `use cache` on authenticated or `warehouse_id`-scoped reads, inspect numeric `response.status`), React `19.3+`, Tailwind CSS `4.3+`, `next-intl` `4.16+` (`uk` default, `en`), `react-hook-form` `7.x`, `zod` `4.6+`, `@tanstack/react-query` `5.x`.
- **Datastore & ORM:** PostgreSQL `18` (Docker `postgres:18-alpine` locally via `pg.Pool`; Neon Free PG `18` in production via `@neondatabase/serverless` WebSocket `Pool` + `ws`; `drizzle-orm/neon-http` banned by `biome.json`), Drizzle ORM `0.45.4`.
- **Quality & testing:** Biome `2.6+` only (no ESLint), Vitest `4.1+` (`unit` + `integration`), Playwright `1.65+` (`desktop-chromium` + `mobile-chromium`).

**Organisational.**
- **Infrastructure budget:** Strict `$0/mo` hosting ceiling — Vercel Free + Neon Free PostgreSQL `18` (1 GB storage, 100 CU-hrs/mo, 5-min scale-to-zero). Zero background cron jobs or paid external services.
- **Team & roadmap:** Solo owner (`Nazarii Lesniak`); Step 8 of `docs/roadmap.md`, consuming Step 7's `Short-Pick` `blind_recount` trigger and feeding real audit records into Step 9 (`sandbox` & `analytics`).

**Conventions.**
- **Engineering contracts:** `AGENTS.md`, `src/modules/AGENTS.md`, `src/shared/AGENTS.md`, `docs/adr/0001`–`0003`, and `docs/design-system.md` (`tool: code`, `posture: responsive-both`).
- **Modular boundaries:** 4-layer vertical monolith (`domain`, `application`, `infrastructure`, `presentation`) enforced by Biome `noImportCycles` and `noRestrictedImports`. Single-owner inventory writes strictly via `@/modules/inventory` public barrel; cross-module IoC ports registered centrally in `src/instrumentation.ts`.
- **Concurrency, IDs & errors:** Strict lock order `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`; `FOR UPDATE SKIP LOCKED` for task claiming; app-generated RFC 9562 UUIDv7; paired raw SQL migrations starting at `0043`; non-abbreviated `snake_case`/`camelCase` identifiers; typed `Result<TValue, AppError>` with `APP_ERROR_CODES`.

**Regulatory / external.**
- **Data classification & privacy:** `internal` operational audit records; no new personal data beyond existing `Account Holder` identities managed by Better Auth `1.7+`.
- **Security controls:** Hide-existence `Not Found` for non-members; server-side active-role re-verification; `Inventory Auditor` server-side balance/variance redaction; `Account Holder`-level SoD; persistent cross-instance write rate limit (`≤ 60 write requests/min per (Account Holder, warehouse)`); bounded text (`≤ 500` chars notes, `≤ 120` chars codes) escaped on render; security review required.

## 3. Context and scope

`cycle-counts-audit` sits inside the bilingual WMS web application, serving warehouse floor auditors, dispatchers, and supervisors across mobile and desktop browsers. It relies on existing authentication (`Better Auth`) and primary PostgreSQL persistence, with zero external third-party audit/ERP services.

<!-- brownfield: Post-Step-7 Next.js 16.5 modular monolith (latest migration 0042, routes under src/app/[locale]/w/[warehouseId]/, IoC ports in src/instrumentation.ts, blind_recount already seeded in warehouse_tasks). -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| `Inventory Auditor` | Person | Claims and executes strictly blind `Blind Recount Task` counts via mobile/desktop browser |
| `Warehouse Manager / Supervisor` | Person | Launches/cancels campaigns, reviews/re-links/approves/rejects `Discrepancy Adjustment`s, reclaims stalled tasks, manages `Freeze Hold`s |
| `WMS Operator / Dispatcher` | Person | Launches/cancels campaigns; registers/activates catalog `SKU` / `Batch` items |
| Other operational roles (`System Administrator`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`) | Person | Read-only warehouse-scoped audit browsing; cross-module role/task guards |
| Primary PostgreSQL Database (`PostgreSQL 18` / Neon Free) | System (external datastore) | ACID transactions, row locks, paired SQL migrations (`0043+`) |
| External third-party audit / ERP systems | System (external) | None (deliberate — `$0` MVP scope, no external ERP sync) |

**C4 Context (L1):**

```mermaid
C4Context
    title cycle-counts-audit — System Context

    Person(auditor, "Inventory Auditor", "Executes blind full-Bin counts on mobile or desktop")
    Person(supervisor, "Warehouse Manager / Supervisor", "Launches campaigns, resolves discrepancies, reclaims tasks, manages Freeze Holds")
    Person(dispatcher, "WMS Operator / Dispatcher", "Launches campaigns and maintains catalog SKUs/Batches")
    Person(staff, "Other Warehouse Roles", "Read-only audit visibility and cross-module guards")

    System(wms, "WMS Web Application", "Bilingual Next.js modular monolith hosting audit campaigns, blind recounts, and discrepancy settlement")
    SystemDb(postgres, "Primary PostgreSQL 18 Database", "Stores campaigns, tasks, freeze holds, adjustments, Stock Quants, and Stock Ledger")

    Rel(auditor, wms, "Claims and submits blind counts", "HTTPS")
    Rel(supervisor, wms, "Launches campaigns, settles adjustments, manages holds", "HTTPS")
    Rel(dispatcher, wms, "Launches campaigns, registers SKUs/Batches", "HTTPS")
    Rel(staff, wms, "Views warehouse-scoped audit queues", "HTTPS")
    Rel(wms, postgres, "Executes ACID transactions and locks", "PostgreSQL TCP / WebSocket")
```

## 4. Solution strategy

**Top strategic choices (the seeds for ADRs):**

1. **Dual-surface Next.js App Router delivery with client-side claim-token drafts (ADR-0001)** — Declare `target_surfaces: ["backend-service", "web-frontend"]` aligned with `ux-flows.md` (`SCR-01`..`SCR-07`, `responsive-both`). Render thin localized routes under `src/app/[locale]/w/[warehouseId]/audit/` backed by Server Components, Server Actions, and Route Handlers, with TanStack Query 8–10 s idle/visibility-gated polling and browser-local `localStorage` drafts keyed by `(warehouseId, taskId, claimToken)` so rapid barcode scans incur zero server writes.
2. **Independent origin-tagged `Freeze Hold` table with atomically cached `bins.is_frozen` (ADR-0002)** — Add `bin_freeze_holds` (`hold_origin`: `manual` | `short_pick` | `cycle_count`) with a partial unique index allowing at most one active `manual` hold per `Bin`, while maintaining `bins.is_frozen = EXISTS(active holds)` inside every hold transaction. This lets manual safety/quality holds coexist with audit holds and prevents audit auto-unfreeze from clearing manual holds, with zero breaking changes to Steps 3–7.
3. **Extend `warehouse_tasks` (`blind_recount`) and link campaigns via a dedicated join table (ADR-0003)** — Widen `warehouse_tasks` (`source_origin` adding `cycle_count_campaign` and `recount_rejection`, plus `claim_token`, `attempt_number`, and `prior_auditor_user_id`) and link `cycle_count_campaigns` via `cycle_count_campaign_bins` (capable of referencing either an existing active `blind_recount` task or a `Pending Review` `discrepancy_adjustment`), preserving `uq_warehouse_tasks_open_blind_recount_per_bin` and `uq_warehouse_tasks_single_active_per_worker`.
4. **Dedicated single-owner `inventory` settlement primitive with `on_hand`-only drift verification (ADR-0004)** — Expose `settleAuditDiscrepancyInTx` on `@/modules/inventory` (honoring `docs/adr/0002` single-owner writes and `docs/adr/0003` lock order `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`) to settle whole-`Bin` adjustments against audit-frozen bins without loosening manual `lost_and_found` freeze guards, checking live `on_hand` baseline drift, `on_hand >= allocated` (including direct `Storage -> Quarantine` reclassifications), and approval-time warehouse-local expiry.
5. **Server-side `Inventory Auditor` redaction and coarse `(warehouse_id, user_id)` prior-view ledger (ADR-0005)** — Enforce redaction in `audit` and `inventory` read queries on the server (never sending expected `SKU` lists, `SKU`-scoped campaign titles, outcome tags, or variance/balance numbers to the browser; excluding redacted columns from SQL search predicates) and log non-redacted balance views in `audit_balance_view_logs` (`(warehouse_id, user_id)` upsert with 24-hour default lookback).
6. **Dynamic `Account Holder`-level SoD and Claim-time `attempt + 1` exclusion (ADR-0006)** — Enforce `counted_by_user_id !== approved_by_user_id` and rejected `attempt + 1` self-claim exclusion dynamically inside `withTransaction()` against active accepted `warehouse_memberships` (excluding `Pending Invitation` and deactivated seats, counting `Warehouse Owner`), with the `Sandbox Warehouse` badge and sole-active-supervisor `Reason Code` + note escape hatch.

## 5. Building block view

`src/modules/audit` follows the repository's Biome-enforced 4-layer vertical monolith (`domain`, `application`, `infrastructure`, `presentation`) with a single public facade `src/modules/audit/index.ts`. Cross-module writes flow strictly through public module barrels (`@/modules/inventory`, `@/modules/topology`, `@/modules/tasks`, `@/modules/warehouses`, `@/modules/catalog`) sharing one `DatabaseTransaction` (`withResultTransaction()`), while cross-module occupancy and active-work hooks register centrally in `src/instrumentation.ts`.

**Internal decomposition:**

```
src/modules/audit/
├── domain/          cycle-count state machines, variance & reclassification math, reason codes, SoD & redaction rules
├── application/     use cases (launch/cancel campaign, claim/submit/reclaim recount, re-link/approve/reject adjustment, queries) + ports
├── infrastructure/  Drizzle repositories (campaigns, campaign_bins, adjustments, adjustment_lines, unmatched_findings, balance_view_logs) + rate-limit adapter
├── presentation/    Server Actions, HTTP helpers, SCR-01..SCR-07 client terminals & dialogs
├── service.ts       composition root wiring ports & withResultTransaction()
└── index.ts         public module barrel
```

**C4 Container (L2):**

```mermaid
C4Container
    title cycle-counts-audit — Containers

    Person(auditor, "Inventory Auditor")
    Person(supervisor, "Warehouse Manager / Supervisor")
    Person(dispatcher, "WMS Operator / Dispatcher")

    Container_Boundary(wms_app, "WMS Web Application (Next.js 16.5 Modular Monolith)") {
        Container(web_ui, "Audit Web Frontend (web-frontend)", "Next.js App Router, React 19, Tailwind 4, TanStack Query", "SCR-01..SCR-07 bilingual mobile/desktop UI + client-side claim-token draft storage")
        Container(audit_api, "Audit Server Actions & Route Handlers (backend-service)", "Next.js 16 Server Actions & API Routes, Zod 4", "AuthZ/role re-verification, rate limiting, redaction boundary, DTO mapping")
        Container(audit_mod, "Audit Domain Module", "TypeScript 7 (src/modules/audit)", "Campaigns, blind recounts, whole-Bin variance math, SoD, prior-view tracking")
        Container(tasks_mod, "Tasks Module", "TypeScript 7 (src/modules/tasks)", "Shared SKIP LOCKED queue, blind_recount claim/reclaim, single-active-task guard")
        Container(topology_mod, "Topology Module", "TypeScript 7 (src/modules/topology)", "Origin-tagged bin_freeze_holds, cached bins.is_frozen, Soft Freeze hooks")
        Container(inventory_mod, "Inventory Module (Sole Stock Owner)", "TypeScript 7 (src/modules/inventory)", "settleAuditDiscrepancyInTx, Stock Quant/Ledger writes, auditor read redaction")
        Container(warehouses_mod, "Warehouses Module", "TypeScript 7 (src/modules/warehouses)", "Tenant context, active role, Warehouse Owner, active-work revocation guards")
    }

    ContainerDb(postgres, "Primary PostgreSQL 18 Database", "PostgreSQL 18 / Neon Free WebSocket Pool", "audit tables, bin_freeze_holds, warehouse_tasks, stock_quants, stock_ledger")

    Rel(auditor, web_ui, "Executes blind counts (SCR-03, SCR-04)", "HTTPS")
    Rel(supervisor, web_ui, "Launches campaigns, settles discrepancies, manages holds", "HTTPS")
    Rel(dispatcher, web_ui, "Launches campaigns, maintains SKUs/Batches", "HTTPS")
    Rel(web_ui, audit_api, "Submits actions and polls queues (8-10s idle-gated)", "HTTPS")
    Rel(audit_api, audit_mod, "Invokes audit use cases", "In-process")
    Rel(audit_mod, tasks_mod, "Claims, submits, reclaims blind_recount tasks", "In-tx facade")
    Rel(audit_mod, topology_mod, "Acquires/releases origin-tagged Freeze Holds", "In-tx facade")
    Rel(audit_mod, inventory_mod, "Reads baseline & settles whole-Bin adjustments", "In-tx facade")
    Rel(audit_mod, warehouses_mod, "Verifies membership, SoD supervisors/auditors, active-work", "In-tx facade")
    Rel(audit_mod, postgres, "Persists audit records under strict lock order", "TCP / WebSocket")
    Rel(inventory_mod, postgres, "Updates Stock Quants & appends Stock Ledger", "TCP / WebSocket")
```

## 6. Runtime view

**Critical flow 1: Blind count submission (zero variance vs. whole-Bin Discrepancy Adjustment)**

```mermaid
sequenceDiagram
    actor Auditor as Inventory Auditor
    participant Web as Audit Web Frontend
    participant API as Audit Server Actions
    participant Audit as Audit Domain Module
    participant Tasks as Tasks Module
    participant Topology as Topology Module
    participant Inventory as Inventory Module
    participant DB as PostgreSQL 18

    Auditor->>Web: Submit blind count (or confirm empty Bin) in SCR-04
    Web->>API: Submit count payload with claim token
    API->>Audit: submitBlindCount(warehouseId, taskId, claimToken, lines)
    Audit->>DB: Begin transaction and lock warehouse, task, bin
    Audit->>Tasks: Verify in_progress assignee and matching claim token
    Audit->>Inventory: Read live Stock Quant on_hand balances for Bin
    Audit->>Audit: Compute whole-Bin variance (omitted expected = 0) and check Unmatched Findings
    alt Zero variance and zero Unmatched Findings
        Audit->>Tasks: Mark Blind Recount Task completed
        Audit->>Topology: Release cycle_count and short_pick Freeze Holds (keep manual holds)
        Audit->>DB: Advance linked campaigns and commit
        Audit-->>API: Auto-closed cleanly
    else Any non-zero variance or Unmatched Finding
        Audit->>Tasks: Mark Blind Recount Task completed
        Audit->>DB: Create Pending Review Discrepancy Adjustment with baseline snapshot and commit
        Audit-->>API: Pending supervisor review (Bin remains frozen)
    end
    API-->>Web: Confirmation result
    Web-->>Auditor: Clear client draft and return to SCR-03
```

**Critical flow 2: Whole-Bin Discrepancy Adjustment approval (Approve vs. Reject)**

```mermaid
sequenceDiagram
    actor Supervisor as Warehouse Manager / Supervisor
    participant Web as Audit Web Frontend
    participant API as Audit Server Actions
    participant Audit as Audit Domain Module
    participant Warehouses as Warehouses Module
    participant Inventory as Inventory Module
    participant Topology as Topology Module
    participant Tasks as Tasks Module
    participant DB as PostgreSQL 18

    Supervisor->>Web: Choose Approve or Reject in SCR-06
    Web->>API: Submit whole-Bin decision
    API->>Audit: resolveDiscrepancyAdjustment(warehouseId, adjustmentId, decision)
    Audit->>DB: Begin transaction and lock warehouse, adjustment, bin
    alt Approve
        Audit->>Warehouses: Verify Account Holder SoD and active supervisor count
        Audit->>Inventory: settleAuditDiscrepancyInTx (re-check on_hand baseline, allocated, expiry, post ledger)
        Audit->>Topology: Release cycle_count and short_pick Freeze Holds (keep manual holds)
        Audit->>DB: Mark adjustment Approved, advance linked campaigns, commit
    else Reject with mandatory Reason Code
        Audit->>DB: Mark adjustment Rejected (keep Bin frozen)
        Audit->>Tasks: Spawn open attempt+1 Blind Recount Task recording prior auditor
        Audit->>DB: Commit
    end
    Audit-->>API: Decision outcome
    API-->>Web: Updated state
    Web-->>Supervisor: Return to SCR-05 or SCR-03
```

### Flow US-01 — Launch and cancel Cycle Count Campaigns

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as ui
    participant S as service
    participant D as data-store

    Note over U,UI: Precondition: Active Supervisor or Dispatcher in SCR-01 and SCR-02
    U->>UI: Select Storage Bins, Zone range, or SKU union (full-Bin label) and confirm launch
    UI->>S: Launch Cycle Count Campaign
    S->>D: Verify active membership, active role, and rate limit
    alt Non-member or unauthorized role
        S-->>UI: Hide-existence denial or role authorization error
        UI-->>U: Show denial without mutation
    else Zero targets, explicit inactive or non-Storage Bin, empty SKU union, or cap exceeded
        S-->>UI: Validation error naming target, union, or cap rule
        UI-->>U: Keep SCR-02 open with inline feedback
    else Valid launch targets
        S->>D: Lock warehouse, bins, tasks, and check allocated/expected plus active overlaps
        S->>D: Acquire cycle_count Freeze Hold and redirect expected commitments
        Note over S,D: persists cycle_count_campaigns, cycle_count_campaign_bins, bin_freeze_holds, bins.is_frozen
        S->>D: Link overlapping active task or Pending Review adjustment, else create open Blind Recount Tasks
        Note over S,D: persists warehouse_tasks (source_origin = cycle_count_campaign)
        D-->>S: Commit
        S-->>UI: Campaign created with overlap and allocated/expected warnings
        UI-->>U: Show SCR-01 campaign progress
    end

    Note over U,UI: Cancel branch for open campaign-origin count from SCR-01
    U->>UI: Cancel open campaign count
    UI->>S: Cancel campaign bin count
    S->>D: Lock warehouse, campaign, campaign_bin, task, and bin
    alt Not authorized or count is in_progress, Pending Review, or rejected attempt+1
        S-->>UI: Block cancellation with lifecycle or role explanation
    else Linked to shared Short-Pick or other campaign
        S->>D: Detach only this campaign link and update campaign status
        Note over S,D: persists cycle_count_campaign_bins detach and campaign status (shared task and hold stay active)
        S-->>UI: Detached without cancelling shared task
    else Standalone open campaign-origin task
        S->>D: Cancel task, release cycle_count Freeze Hold only, keep manual or short_pick holds
        Note over S,D: persists warehouse_tasks cancelled, bin_freeze_holds released, bins.is_frozen, campaign status
        S-->>UI: Cancelled (campaign Cancelled if all cancelled, else Completed with indicator)
    end
    Note over U,UI: Postcondition: Zero duplicate active Blind Recount Tasks per Bin
```

### Flow US-02 — Claim and execute strictly blind full-Bin counts

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as ui
    participant S as service
    participant D as data-store

    Note over U,UI: Precondition: Active Inventory Auditor in SCR-03 with open Blind Recount Task
    U->>UI: Claim open Blind Recount Task
    UI->>S: Claim Blind Recount Task
    S->>D: Lock warehouse, check role, single active task, and Claim-time attempt+1 exclusion
    alt Unauthorized, already claimed, holds another active task, or prior auditor blocked in Custom Warehouse
        S-->>UI: Block claim with plain-language reason
        UI-->>U: Remain on SCR-03
    else Claim succeeds
        S->>D: Assign task in_progress and generate fresh claim token
        Note over S,D: persists warehouse_tasks assignee and claim_token
        D-->>S: Task assigned with Bin canonical address only (no expected SKUs or quantities)
        S-->>UI: Open SCR-04 with claim token and general catalog Simulate Scan pool
    end

    Note over U,UI: Scanning happens locally in browser draft keyed by claim token (zero server writes per scan)
    U->>UI: Scan Bin, SKU or Packaging or QR, Batch, or log Unmatched Finding
    UI->>UI: Validate barcode, Bin match, integer qty >= 1, non-blank Batch if tracked, live UoM preview

    U->>UI: Submit count (or check unconditional empty-Bin confirmation if 0 lines)
    UI->>S: Submit blind count with claim token and raw lines
    S->>D: Verify active role, rate limit, matching claim token, and in_progress state
    alt Zero lines without empty-Bin confirmation or stale/reclaimed token or already closed
        S-->>UI: Reject submission without leaking expected stock
    else Valid submission
        S->>D: Lock warehouse, task, bin, and read live Stock Quant on_hand baseline
        S->>S: Compute whole-Bin variance (omitted expected tuples = 0) and inspect Unmatched Findings
        S->>D: Check prior-view log within lookback window
        alt Zero variance and zero Unmatched Findings
            S->>D: Mark task completed, advance campaigns, release cycle_count and short_pick holds only
            Note over S,D: persists warehouse_tasks completed, bin_freeze_holds released, bins.is_frozen, campaign status
            D-->>S: Commit
            S-->>UI: Auto-closed cleanly
        else Any non-zero variance or Unmatched Finding
            S->>D: Mark task completed and create whole-Bin Pending Review adjustment with baseline snapshot
            Note over S,D: persists discrepancy_adjustments, discrepancy_adjustment_lines, unmatched_findings
            D-->>S: Commit
            S-->>UI: Pending supervisor review (audit Freeze Hold remains active)
        end
        UI-->>U: Clear client draft and return to SCR-03
    end
    Note over U,UI: Postcondition: Omitted expected tuples are always accounted as 0 and manual holds stay active
```

### Flow US-03 — Review, re-link, and settle Discrepancy Adjustments

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as ui
    participant S as service
    participant D as data-store

    Note over U,UI: Precondition: Active Warehouse Manager / Supervisor in SCR-05 and SCR-06
    U->>UI: Open Pending Review Discrepancy Adjustment
    UI->>S: Fetch whole-Bin adjustment detail
    S->>D: Verify membership, active role, and load lines, badges, advisories, and prior-view notice
    S-->>UI: Whole-Bin detail (matched, shorted, omitted 0, surplus, swapped Batch, Unmatched Findings)

    opt Missing SKU or Batch was registered or activated by Dispatcher
        U->>UI: Re-link Unmatched Finding to active catalog SKU or Batch
        UI->>S: Re-link finding
        S->>D: Verify Supervisor role and active catalog record
        Note over S,D: persists unmatched_findings linked catalog reference
        S-->>UI: Updated finding row
    end

    U->>UI: Submit whole-Bin decision (Approve or Reject)
    UI->>S: Resolve Discrepancy Adjustment
    S->>D: Begin transaction and lock warehouse, adjustment, bin, and quants
    alt Adjustment already settled (concurrent Approve or Reject race)
        S-->>UI: Reject duplicate settlement cleanly
    else Approve (automatically stamps cycle_count_variance)
        S->>D: Check Account Holder SoD against active accepted supervisors and Warehouse Owner
        alt Blocked self-approval in Custom Warehouse or sole supervisor missing Reason Code and note
            S-->>UI: Block approval with SoD or Reason Code message
        else Unlinked SKU or Batch finding, missing Quarantine Bin, drifted on_hand baseline, or on_hand below allocated
            S-->>UI: Block atomically naming invariant (direct to cancel/re-allocate order or Reject)
        else All invariants pass
            S->>D: Post zero-sum Stock Ledger entries, Quarantine routing (expired or held surplus = quarantine), direct reclass min(expected, found)
            Note over S,D: persists stock_quants, stock_ledger (cycle_count_variance), discrepancy_adjustments Approved, audit badges
            S->>D: Release cycle_count and short_pick holds only (manual holds stay) and advance campaigns
            D-->>S: Commit
            S-->>UI: Approved whole-Bin settlement
        end
    else Reject with mandatory Reason Code (including typoed findings)
        alt Missing Reason Code or note for other
            S-->>UI: Block rejection requiring Reason Code
        else Valid Reason Code
            S->>D: Mark attempt N Rejected, keep Bin frozen, spawn open attempt+1 Blind Recount Task
            Note over S,D: persists discrepancy_adjustments Rejected, warehouse_tasks attempt+1 with prior_auditor_user_id
            D-->>S: Commit
            S-->>UI: Rejected and mandatory recount queued in SCR-03
        end
    end
    Note over U,UI: Postcondition: Single-winner whole-Bin outcome with zero Stock Ledger drift
```

### Flow US-04 — Reclaim stalled recounts and manage Freeze Holds

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as ui
    participant S as service
    participant D as data-store

    Note over U,UI: Precondition: Active Warehouse Manager / Supervisor opening SCR-07 from SCR-01, SCR-03, or Bin detail
    U->>UI: Choose Reclaim, Layer manual hold, Full unblock, or Release manual hold only
    UI->>S: Submit Freeze Hold or reclaim command
    S->>D: Verify active role, rate limit, and lock warehouse, task, and bin
    alt Unauthorized or missing Reason Code (and note for other)
        S-->>UI: Block command with plain-language error
    else Reclaim stalled in_progress Blind Recount Task
        alt Task is not in_progress
            S-->>UI: Block reclaim (task already open or closed)
        else Valid reclaim
            S->>D: Return task to open, clear assignee, rotate claim_token, keep Freeze Hold active
            Note over S,D: persists warehouse_tasks open with rotated claim_token (invalidates client drafts)
            D-->>S: Commit
            S-->>UI: Reclaimed to SCR-03
        end
    else Layer manual Freeze Hold
        alt Active manual Freeze Hold already exists on Bin
            S-->>UI: Reject duplicate manual hold
        else Safe to layer onto audit-frozen or unfrozen Bin
            S->>D: Insert manual bin_freeze_holds row and ensure bins.is_frozen = true
            Note over S,D: persists bin_freeze_holds manual, bin_freeze_events, bins.is_frozen
            D-->>S: Commit
            S-->>UI: Manual Freeze Hold layered without unfreeze window
        end
    else Full manual Bin unblock
        alt Active Blind Recount Task or Pending Review Discrepancy Adjustment exists
            S-->>UI: Block premature unblock until count or adjustment settles
        else No active audit blocker
            S->>D: Release active manual hold and set bins.is_frozen = EXISTS(active holds)
            Note over S,D: persists bin_freeze_holds released, bin_freeze_events, bins.is_frozen
            D-->>S: Commit
            S-->>UI: Bin unblocked if zero holds remain
        end
    else Release coexisting manual hold record only
        S->>D: Release manual hold record while keeping active audit or short_pick hold and bins.is_frozen = true
        Note over S,D: persists bin_freeze_holds manual released (audit hold keeps Soft Freeze active)
        D-->>S: Commit
        S-->>UI: Manual hold cleared (Bin remains frozen under audit)
    end
    Note over U,UI: Postcondition: Manual holds never clear on audit close and premature unblock is prevented
```

### Flow US-05 — Blind-count secrecy, prior-view tracking, and cross-module guards

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as ui
    participant S as service
    participant D as data-store

    Note over U,UI: Precondition: Authenticated warehouse member navigating Workspace Shell or switching roles
    alt Member active role is Inventory Auditor browsing audit or inventory views
        U->>UI: Open SCR-01, SCR-03, SCR-05, or inventory stock/ledger view
        UI->>S: Query warehouse records with activeRole = inventory_auditor
        S->>D: Query excluding redacted fields from filter and search predicates
        Note over S,D: does NOT upsert audit_balance_view_logs on redacted routes
        S-->>UI: Redacted DTO (no SKU titles, target filters, expected SKUs, outcome tags, balances, or variances)
    else Member visits non-redacted balance-bearing view (inventory, inbound, outbound, campaign targets, adjustment history)
        U->>UI: Open non-redacted balance view
        UI->>S: Fetch records
        S->>D: Upsert last_viewed_at per (warehouse_id, user_id)
        Note over S,D: persists audit_balance_view_logs (coarse per-member warehouse timestamp)
        S-->>UI: Full role-scoped records
    else Member switches role while holding in_progress Blind Recount Task
        U->>UI: Switch role via Role Switcher
        S-->>UI: Return active task summary
        UI-->>U: Show persistent Active Task/Cart Banner linking back to SCR-04
    else Admin revokes Inventory Auditor role, removes member, or member departs voluntarily
        UI->>S: Request membership or role mutation
        S->>D: Check active-work guard for in_progress Blind Recount Task
        alt Holds in_progress Blind Recount Task
            S-->>UI: Block mutation until task submitted or supervisor-reclaimed in SCR-07
        else No active task or cart
            S-->>UI: Apply membership or role change
        end
    else Dual-role worker claims any floor task (putaway, pick, putback, blind_recount)
        UI->>S: Claim task
        S->>D: Enforce single active in_progress task per worker across all task types
        alt Already holds an active task
            S-->>UI: Block claim with active-task explanation
        else Free worker
            S-->>UI: Claim succeeds
        end
    end
    Note over U,UI: Postcondition: Zero network-level blind leaks and zero stranded recounts on role changes
```

### Flow US-06 — Monitor audit directories and queues with idle-gated polling

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as ui
    participant S as service
    participant D as data-store

    Note over U,UI: Precondition: Authenticated user in bilingual uk (default) or en workspace on mobile or desktop
    U->>UI: Open SCR-01, SCR-03, or SCR-05 and apply search or filter
    UI->>S: Fetch tenant-scoped audit directory or queue
    S->>D: Verify active warehouse membership
    alt Non-member probing another warehouse
        S-->>UI: Hide warehouse existence completely (Not Found)
    else Active warehouse member (any of 9 roles)
        S->>D: Cursor-paginated query (redacted fields excluded from search when Inventory Auditor)
        D-->>S: Bounded page (<= 100 rows)
        S-->>UI: Role-scoped or redacted DTO
        UI-->>U: Render responsive desktop table or mobile stacked cards
    end
    loop Every 8-10 seconds while screen stays open
        alt Tab visible AND user idle <= 90 seconds
            UI->>S: Refresh active directory or queue (zero cron jobs)
        else Tab hidden OR user idle > 90 seconds
            UI-->>UI: Pause polling (0 background requests)
        end
    end
    Note over U,UI: Postcondition: Live multi-role visibility within free-tier compute ceiling
```

### §6 Use-case and AC coverage map

| §4 User Story / §5 AC | Covered by §6 Flow | Branch / Note |
|---|---|---|
| `US-01` | Flow US-01 | Full launch + cancel lifecycle (`SCR-01`, `SCR-02`) |
| `US-02` | Flow US-02 + Critical flow 1 | Atomic claim, client draft, empty-`Bin`, variance split (`SCR-03`, `SCR-04`) |
| `US-03` | Flow US-03 + Critical flow 2 | Review, re-link, SoD, Approve/Reject (`SCR-05`, `SCR-06`) |
| `US-04` | Flow US-04 | Reclaim, layer manual hold, unblock guards (`SCR-07`) |
| `US-05` | Flow US-05 | Redaction, prior-view log, banner, revoke/max-1 guards |
| `US-06` | Flow US-06 | 9-role browse/filter, hide-existence, idle-gated polling |
| `AC-01` | Flow US-01 | Valid launch targets, `cycle_count` hold, overlap link, detach-only cancel |
| `AC-02` | Flow US-01 | Invalid targets, empty `SKU` union, cap overflow, cancel block |
| `AC-03` | Flow US-02, Critical flow 1 | Blind claim, `Simulate Scan` catalog pool, empty-`Bin`, zero-variance auto-close |
| `AC-04` | Flow US-02, Critical flow 1 | Omitted = `0`, `Unmatched Finding`, whole-`Bin` `Pending Review` adjustment |
| `AC-05` | Flow US-02 | Bad scan, qty `<= 0`, blank `Batch`, missing empty confirm, stale claim token, max-1 |
| `AC-06` | Flow US-03, Critical flow 2 | Re-link, `cycle_count_variance`, approval-time expiry, `Quarantine` routing, Reject `attempt + 1` |
| `AC-07` | Flow US-03 | Race guard, no partial approve, `on_hand` drift, `allocated`, unlinked finding, missing `Quarantine` `Bin` |
| `AC-08` | Flow US-03 | `Account Holder` SoD, `Custom Warehouse` sole-supervisor override, `Sandbox` badge |
| `AC-09` | Flow US-04 | Reclaim (`claim_token` rotation), layer manual hold, reject duplicate manual hold |
| `AC-10` | Flow US-04 | Block full unblock during active count; release coexisting manual hold only |
| `AC-11` | Flow US-05, Flow US-06 | 9-role `uk`/`en` parity, 8–10 s idle-gated polling, full `Inventory Auditor` redaction |
| `AC-12` | Flows US-01..US-04, US-06 | Hide-existence non-member denial + server-side role guards on every mutation |
| `AC-13` | Flows US-01..US-05 | (a) overlap link, (b) `settleAuditDiscrepancyInTx`, (c) `expected` redirect & Bin guard, (d) revoke/leave block, (e) banner + prior-view log, (f) max-1 across task types |

**Flagged items for `data-model` / `design` (not auto-authored ADRs):**
- Persist notes highlight indexes needed in `0043+`: `bin_freeze_holds (warehouse_id, bin_id, is_active)` + partial unique active `manual`; `cycle_count_campaign_bins (warehouse_id, campaign_id)` and `(warehouse_id, warehouse_task_id)` / `(warehouse_id, discrepancy_adjustment_id)`; `discrepancy_adjustments (warehouse_id, status, bin_id)`; `audit_balance_view_logs (warehouse_id, user_id)` PK/unique.
- Extending `setBinOccupancyProvider` and `setActiveWorkProvider` in `src/instrumentation.ts` (already noted in `sad.md` §8) keeps `warehouses` and `topology` decoupled from `audit` internals.

## 7. Deployment view

`cycle-counts-audit` deploys inside the existing Vercel Free Next.js `16.5` serverless application and Neon Free PostgreSQL `18` database with zero new infrastructure units, zero background workers, and zero cron jobs. Paired SQL migrations (`0043+`) run via `pnpm db:migrate` before rollout.

**Monitoring:**
- Structured JSON logs (`module: "audit"`, `operation`, `warehouseId`, `actorUserId`, `durationMs`, `outcome`) matching `inventory` and `topology` audit-log helpers.
- Client-side polling telemetry verified in E2E/unit tests (0 requests when tab hidden or idle > 90 s).

**Scaling thresholds:**
- Single-table unpartitioned audit storage is comfortable up to 100,000 adjustment/campaign rows per warehouse within Neon Free 1 GB storage (cursor-paginated queries bounded to ≤ 100 rows/page, targeting ≤ 200 ms p95 up to 2,000 records).
- Archive or partition `discrepancy_adjustments` and `bin_freeze_holds` by year if total database size approaches 700 MB on Neon Free.

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Logging | Structured JSON (`module: "audit"`, `operation`, `warehouseId`, `actorUserId`, `durationMs`, `outcome`) | `AGENTS.md` / `src/modules/audit/service.ts` |
| Authentication & Tenant Isolation | Better Auth `1.7+` session + `requireWarehouseContext(userId, warehouseId)` returning hide-existence `NOT_FOUND` for non-members | `src/modules/warehouses` |
| Authorization & SoD | Server-side active-role re-verification on every mutation; `Account Holder`-level SoD & Claim-time `attempt + 1` exclusion via `countOtherActiveRoleHoldersInTx` | ADR-0006 |
| Blind-Count Redaction & Prior-View | Server-side DTO & SQL `WHERE` redaction for `activeRole === "inventory_auditor"` in `audit` & `inventory`; coarse `(warehouse_id, user_id)` `audit_balance_view_logs` upsert | ADR-0005 |
| Error Handling | Typed `Result<TValue, AppError>` using `APP_ERROR_CODES` (`INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, `TASK_ALREADY_CLAIMED`, `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`) | `src/shared/errors/index.ts` |
| ID Strategy | App-generated monotonic RFC 9562 UUIDv7 (`generateUuidV7()`) including `claim_token` | `src/shared/ids/index.ts` |
| Rate Limiting | Shared persistent cross-instance limiter (`≤ 60 write requests/min per (Account Holder, warehouse)`) via `pg_advisory_xact_lock`; client-side blind scan drafts incur 0 writes | `src/modules/inventory/infrastructure/write-rate-limit-repository.ts` / ADR-0001 |
| Internationalisation | Bilingual `uk` (default) and `en` via `next-intl` (`messages/uk.json`, `messages/en.json`), stage-gated owner copy approval | `AGENTS.md` / `src/shared/i18n` |
| Cross-Module IoC Wiring | `src/instrumentation.ts` registers `audit` hooks into `setBinOccupancyProvider` (block Bin edit/deactivate/remove on active recount or pending adjustment) and `setActiveWorkProvider` (block `inventory_auditor` role revoke/removal/leave on `in_progress` recount) | `src/instrumentation.ts` |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Deliver audit via dual-surface Next.js App Router with client-side claim-token drafts | Accepted | §4, §5 |
| 0002 | Model independent origin-tagged bin freeze holds with cached bins.is_frozen | Accepted | §4, §5 |
| 0003 | Extend warehouse_tasks for blind recounts and link campaigns via join table | Accepted | §4, §5 |
| 0004 | Expose single-owner settleAuditDiscrepancyInTx in inventory with on-hand baseline verification | Accepted | §4, §5, §6 |
| 0005 | Enforce server-side Inventory Auditor redaction and coarse prior-view ledger | Accepted | §4, §8 |
| 0006 | Enforce Account Holder SoD and Claim-time recount exclusion dynamically against active memberships | Accepted | §4, §8 |

ADR files live under `docs/features/cycle-counts-audit/adr/NNNN-<title>.md`.

## 10. Quality requirements

Each top-3 goal from §1 expanded into a testable scenario citing `spec.md` §6 NFR numbers verbatim:

**QG-1. Concurrency, Freeze Hold coexistence & zero-sum ledger integrity**
- **When:** Concurrent workers launch overlapping `Cycle Count Campaign`s on the same `Bin`, race to claim an open `Blind Recount Task`, submit concurrent Approve and Reject decisions on a `Discrepancy Adjustment`, or close an audit on a `Bin` that also carries a `manual` `Freeze Hold`.
- **Then:** 0 duplicate active `Blind Recount Task` records per `Bin`, 0 double-claimed recounts, 0 double-settled `Discrepancy Adjustment` decisions, 0 manually locked `Freeze Hold` records cleared on audit close, and 0 non-zero `Stock Ledger` drifts.
- **How verify:** Integration concurrency test suite in CI (`pnpm test:integration` against PostgreSQL 18).

**QG-2. Blind-count secrecy, segregation of duties & multi-tenant safety**
- **When:** An active `Inventory Auditor` browses or searches `SCR-01`, `SCR-03`, `SCR-05`, or inventory stock/ledger views, triggers `Simulate Scan` on `SCR-04`, or an `Account Holder` switches roles via `Role Switcher` to self-approve in a multi-supervisor `Custom Warehouse`, or a non-member probes another warehouse.
- **Then:** 100% of automated active `Inventory Auditor` view and empty-`Bin` confirmation checks leak 0 expected `SKU` names, `Stock Quant` balances, `Stock Ledger` quantities, or variance numbers; self-approval is blocked by `Account Holder` identity; non-members receive hide-existence `Not Found`; write mutations are capped at `≤ 60 write requests per minute per (Account Holder, warehouse)`.
- **How verify:** Automated unit, integration, and Playwright E2E secrecy/authorization suites in CI.

**QG-3. Operational responsiveness & `$0` compute hygiene**
- **When:** Authenticated users execute audit writes (`Cycle Count Campaign` launch/cancel, `Blind Recount Task` claim/submit/reclaim, `Discrepancy Adjustment` approve/reject) or browse/filter up to 2,000 records across mobile (`< 768px`) and desktop (`>= 1024px`) viewports.
- **Then:** Audit writes complete at p95 `≤ 350 ms`; browse/filter completes at p95 `≤ 200 ms`; throughput reaches `≥ 25 req/s` per instance; availability holds at `99.5%`; 0 background queue polling requests fire while browser tab is hidden or user is idle `> 90 seconds` (active polling interval `8–10 seconds`, 0 background cron jobs); mobile & desktop layout holds `CLS ≤ 0.1` with touch targets `≥ 44px` on mobile (`< 768px`).
- **How verify:** Server action/handler duration telemetry (p95), integration/smoke load check in CI, automated client polling unit/E2E check, and Playwright desktop + mobile E2E checks.

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| Backfilling `bin_freeze_holds` for already-frozen bins during migration `0043` | Medium | Transactional `.up.sql` seeds active `manual` or `short_pick` hold rows from latest `bin_freeze_events` and verifies `bins.is_frozen` parity; tested via `db:migrate -> db:rollback -> db:migrate` in CI | Nazarii Lesniak |
| Coarse `(warehouse_id, user_id)` prior-view ledger may stamp advisory *"expected stock may have been viewed"* on unrelated `Bin` counts within 24 h | Low | Advisory badge only (never blocks submission/approval); clearly documented in UI microcopy and ADR-0005 | Nazarii Lesniak |
| Extending `warehouses` active-work revocation guard to `inventory_auditor` touches shared staff-management code | Medium | Reuse existing `ActiveWorkProviderPort` (`src/instrumentation.ts`) and add targeted integration tests for both `picker` and `inventory_auditor` revocation | Nazarii Lesniak |
| Open architectural decision: Canonical per-flow `Reason Code` catalogs (`spec.md` §8 Q1) | Open question | Resolve before `sdd:data-model`; default: separate typed per-flow sets each including `other` + mandatory free-text explanation (standard **Approve** stamps `cycle_count_variance`) | Nazarii Lesniak |

**Accepted debt (acceptable in v1, plan to fix later):**
- Client-side `localStorage` blind-count drafts do not sync across two different physical devices mid-count (ADR-0001) — acceptable for single-device manual-rack counting; supervisor reclaim cleanly resets stalled counts.
- `audit_balance_view_logs` uses a fixed 24-hour domain constant rather than a per-warehouse UI setting (ADR-0005) — acceptable for MVP; configurable setting can be added later without schema rework.

## 12. Glossary

| Term | Meaning |
|---|---|
| `Blind Recount Task` | Claimable `warehouse_tasks` item (`task_type = 'blind_recount'`) locking one `Storage` `Bin` under an audit `Freeze Hold` for strictly blind full-`Bin` counting |
| `Cycle Count Campaign` | Manually launched audit batch (`cycle_count_campaigns`) targeting `Storage` `Bin`s, a `Zone`/aisle range, or `SKU` unions (`on_hand > 0`), linked via `cycle_count_campaign_bins` |
| `Discrepancy Adjustment` | Whole-`Bin` pending review item (`discrepancy_adjustments`) created on any non-zero variance or `Unmatched Finding`, settled atomically via `settleAuditDiscrepancyInTx` |
| `Freeze Hold` | Independent origin-tagged lock (`bin_freeze_holds`: `manual` | `short_pick` | `cycle_count`) whose active set drives cached `bins.is_frozen` |
| `Unmatched Finding` | Physical `defect`/`quarantine` stock in `Storage`, unknown `Batch`, or inactive/unlisted `SKU` recorded during a blind count requiring supervisor resolution before approval |
| `claim_token` | RFC 9562 UUIDv7 rotated on every `Blind Recount Task` claim or supervisor reclaim to bind and invalidate client-side scan drafts |
