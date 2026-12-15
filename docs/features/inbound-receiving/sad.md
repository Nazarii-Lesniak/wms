---
status: Approved
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-15"
feature_size: "M"
target_surfaces: ["backend-service", "web-frontend"]
---

# Software Architecture Document — inbound-receiving

## 1. Introduction and goals

**Intent.** Step 6 (`inbound-receiving`) delivers the end-to-end inbound supply-to-storage workflow across two new vertical domain modules (`src/modules/inbound` and `src/modules/tasks`) within the multi-tenant bilingual (`uk` default, `en`) WMS monolith. It enables `WMS Operator / Dispatcher` users to manage `ASN` documents, `Receiver` users to execute dock receiving (via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`) and print on-demand vector barcode/QR labels locally in the browser, `Warehouse Manager / Supervisor` users to resolve `Discrepancy` ASNs, perform `Quarantine Disposition` (`Release to Good`, `Write-off / Scrap`, `Return to Supplier`), and reclaim stalled tasks, and `Picker / Storekeeper` users to claim and execute concurrent `Putaway Task` records through `cart_user_<id>` with live idle/visibility-gated queue polling.

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Concurrency & ledger integrity** — zero duplicate receipt postings under retries, zero double-claimed `Putaway Task` records under concurrent claims, zero orphaned expected commitments, and zero negative virtual-cart balances.
2. **Operational responsiveness & `$0` compute hygiene** — p95 ≤ 300 ms for receipt confirmation / task claim-completion / disposition, p95 ≤ 200 ms for ASN and queue browse/filter (up to 2,000 tasks), p95 ≤ 400 ms for client-side barcode decode & vector PDF generation (up to 50 labels/sheet), and zero background polling requests when the tab is hidden or idle > 90 seconds.
3. **Tenant isolation & cross-role safety** — strict `warehouse_id` scoping with hide-existence `Not Found` for non-members, server-side active-role re-verification on every mutation, and atomic cross-module guards preventing staged-putaway stock poaching and role revocation while holding an active task or virtual cart.

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| `WMS Operator / Dispatcher` | Creates, edits, releases (`Draft` → `Expected`), and cancels `ASN` documents; prints labels | No |
| `Receiver` | Executes dock receiving (`Expected` → `In Receiving` → `Received`/`Discrepancy`), logs defects/quarantine/shortages/surpluses, prints labels | No |
| `Warehouse Manager / Supervisor` | Reviews `Discrepancy` ASNs (reopen/close), executes `Quarantine Disposition`, reclaims stalled `Putaway Task` records | No |
| `Picker / Storekeeper` | Claims and executes `Putaway Task` records (`Receiving`/`Quarantine` → `cart_user_<id>` → `Storage`), handles overrides/aborts, prints labels | No |
| `System Administrator` | Manages member roles and warehouse membership (enforced against active-task/cart revocation guards) | No |
| `Warehouse Member` (all 9 operational roles) | Read-only browsing, searching, and filtering of inbound ASNs, discrepancy summaries, and `Putaway Task` queues | No |
| Tech Lead | SAD and ADR architectural approval | Yes |

<!-- Decision overrides (¶4) — populated by the critic resolution loop, empty otherwise. -->

## 2. Constraints

**Technical.**
- **Language & runtime:** Node.js `26.x`, TypeScript `7.0` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`).
- **Web framework & UI:** Next.js `16.4+` (`16.5.0` App Router, `src/proxy.ts`, no `use cache` on authenticated or `warehouse_id`-scoped reads, inspect numeric `response.status` rather than `response.statusText`), React `19.2+`, Tailwind CSS `4.2+`, `next-intl` `4.x` (`uk` default, `en`), `react-hook-form` `7.93+`, `zod` `4.6+`, `@tanstack/react-query` `5.108+`.
- **Datastore & ORM:** PostgreSQL `18` (Docker `postgres:18-alpine` locally via `pg.Pool`; Neon Free PG `18` in production via `@neondatabase/serverless` WebSocket `Pool` + `ws`; `drizzle-orm/neon-http` banned by `biome.json`), Drizzle ORM `0.45+`.
- **Quality & testing:** Biome `2.x` only (no ESLint), Vitest `4.x` (`unit` + `integration`), Playwright `1.58+` (`desktop-chromium` + `mobile-chromium`).

**Organisational.**
- **Infrastructure budget:** Strict `$0/mo` hosting ceiling — Vercel Free + Neon Free PostgreSQL `18` (1 GB storage, 100 CU-hrs/mo, 5-min scale-to-zero) + UploadThing Free (2 GB, unused by Step 6). No paid print/barcode/queue SaaS.
- **Team & roadmap:** Solo owner (`Nazarii Lesniak`); Step 6 of `docs/roadmap.md`, unblocking Step 7 (`outbound-picking`) which reuses the `tasks` module and `src/shared/polling/`.

**Conventions.**
- **Engineering contracts:** `AGENTS.md`, `src/modules/AGENTS.md`, `src/shared/AGENTS.md`, `docs/adr/0001`–`0003`, and `docs/design-system.md` (`tool: code`, `posture: responsive-both`).
- **Modular boundaries:** 4-layer vertical monolith (`domain`, `application`, `infrastructure`, `presentation`) enforced by Biome `noImportCycles` and `noRestrictedImports`. Single-owner inventory writes via `@/modules/inventory` public barrel only; `@/shared/db/schema/inventory` forbidden outside `src/modules/inventory/infrastructure/**`.
- **Concurrency, IDs & errors:** Strict lock order `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`; `FOR UPDATE SKIP LOCKED` for task claiming; app-generated RFC 9562 UUIDv7; paired raw SQL migrations (`0026+`); non-abbreviated `snake_case`/`camelCase` identifiers; typed `Result<TValue, AppError>` with stable `APP_ERROR_CODES`.

**Regulatory / external.**
- **Data classification & privacy:** `internal` operational records; no new personal data beyond existing `Account Holder` actor references managed by Better Auth `1.7+`.
- **Security controls:** Hide-existence `Not Found` for non-member warehouse access; server-side active-role re-verification on every mutation; persistent cross-instance write rate limit `≤ 60 write requests/min per (Account Holder, warehouse)`; safe escaping/encoding of untrusted strings before vector barcode/PDF generation; security review required (M-sized multi-role operational feature).

## 3. Context and scope

`inbound-receiving` bridges external supplier deliveries and internal sellable warehouse stock inside the multi-tenant WMS. `WMS Operator / Dispatcher` users schedule expected deliveries as `ASN` records, `Receiver` users verify and post physical receipts at the dock into `Receiving` or `Quarantine` bins (with client-side barcode/QR label printing), `Warehouse Manager / Supervisor` users resolve discrepancies, dispose of quarantine stock, and reclaim stalled tasks, and `Picker / Storekeeper` users execute `Putaway Task` movements from dock/quarantine bins through personal virtual carts (`cart_user_<id>`) into `Storage` bins.

<!-- brownfield: scanned HEAD — 5 modules live (auth, warehouses, topology, catalog, inventory), migrations 0001–0025, inbound & tasks stubbed, src/shared/polling and client-side barcode/PDF libs not yet installed -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| `WMS Operator / Dispatcher` | Person | Creates, edits, releases, and cancels `ASN` documents; prints barcode labels via browser |
| `Receiver` | Person | Executes dock receiving scans/confirmations and prints barcode labels via desktop or mobile browser |
| `Warehouse Manager / Supervisor` | Person | Reviews `Discrepancy` ASNs, executes `Quarantine Disposition`, and reclaims stalled `Putaway Task` records via browser |
| `Picker / Storekeeper` | Person | Claims and executes `Putaway Task` records (`Receiving`/`Quarantine` → `cart_user_<id>` → `Storage`) and prints labels via browser |
| Primary PostgreSQL 18 Database | System (internal datastore) | Persists tenant-scoped ASNs, receipt batches, quarantine dispositions, putaway tasks, stock quants, commitments, and immutable ledger over pooled TCP/WebSocket |
| Client Browser & Local Peripherals | System (external runtime) | Supplies USB keyboard-wedge barcode input, mobile camera `BarcodeDetector` scans, and local OS print/PDF dialogs (no third-party print or barcode SaaS — deliberate `$0` decision) |

**C4 Context (L1):**

```mermaid
C4Context
    title inbound-receiving — System Context

    Person(dispatcher, "WMS Operator / Dispatcher", "Manages ASN lifecycle and prints labels")
    Person(receiver, "Receiver", "Executes dock receiving and prints labels")
    Person(supervisor, "Warehouse Manager / Supervisor", "Resolves discrepancies, disposes quarantine stock, reclaims stalled tasks")
    Person(picker, "Picker / Storekeeper", "Claims and executes Putaway Tasks via virtual cart")

    System(wms, "WMS Application", "Multi-tenant bilingual Next.js monolith for inbound receiving, quarantine disposition, label printing, and putaway task execution")
    SystemDb(postgres, "Primary PostgreSQL 18 Database", "Neon Free (prod) / Docker (local) storing ASNs, tasks, stock quants, commitments, and immutable ledger")
    System_Ext(browser_hw, "Client Browser & Local Peripherals", "USB keyboard-wedge scanner, mobile camera BarcodeDetector, and local OS print/PDF output")

    Rel(dispatcher, wms, "Manages ASNs and generates labels", "HTTPS")
    Rel(receiver, wms, "Records dock receipts and generates labels", "HTTPS")
    Rel(supervisor, wms, "Resolves discrepancies, quarantine, and stalled tasks", "HTTPS")
    Rel(picker, wms, "Claims and completes Putaway Tasks", "HTTPS")
    Rel(wms, postgres, "Reads/writes ACID operational & ledger state", "Drizzle over pg.Pool / Neon WebSocket")
    Rel(wms, browser_hw, "Captures barcode scans and renders vector PDF labels locally", "Web APIs / Browser Print")
```

## 4. Solution strategy

**Target surfaces:** `["backend-service", "web-frontend"]` (declared in frontmatter and read downstream by `sequences`, `data-model`, `api`, `screens`, `tasks`, `plan-tests`, and `review` per `_shared/surfaces.md`).

**Top strategic choices (the seeds for ADRs):**

1. **Fullstack dual-surface delivery inside the Next.js monolith (`[backend-service, web-frontend]`)** — Both the server-side operational domain (`src/modules/inbound`, `src/modules/tasks`) and the responsive bilingual UI (`SCR-01`–`SCR-09` from `ux-flows.md`, `responsive-both` posture) deploy in the single Vercel Free Next.js monolith without an extra background worker container. This matches `inventory-ledger` and keeps hosting at `$0/mo` while enabling fullstack UI + API testing tiers. *(ADR-0001)*
2. **Hybrid RSC shell + interactive Client Components + idle/visibility-gated TanStack Query polling** — Localized App Router pages (`force-dynamic`, never `use cache`) render initial tenant-scoped state on the server and compose existing `src/shared/ui/` primitives (`BarcodeScanInput`, `ActiveCartBanner`, `DataTable`, `FilterBar`, `FormDialog`, `ConfirmDialog`). Live queues (`Putaway Task` queue, ASN lists) use `@tanstack/react-query` `5.108+` wrapped in a new `src/shared/polling/` `useIdleVisibilityGate(90_000)` hook (8–10s active interval, 0 requests when tab hidden or idle > 90s), preserving Neon Free 100 CU-hrs/mo and reusable by Step 7 (`outbound-picking`). *(ADR-0002)*
3. **Synchronous in-transaction cross-module orchestration through public facades** — Multi-module mutations (dock receipt + batch creation + putaway suggestion + task creation; `Quarantine Disposition` `Release to Good` / `Write-off / Scrap` / `Return to Supplier`; task pickup/completion/reclaim; `Soft Freeze` redirection) acquire `lockWarehouseForUpdate(tx, warehouseId)` first and pass the caller's `DatabaseTransaction` through public `@/modules/<domain>` barrels — extending `catalog` with `ensureOrCreateBatchInTx` and extending `inventory` with `convertQualityStatusInTx` (adding `quality_conversion` `movement_kind` to `stock_ledger_entries` so same-bin quality transitions remain immutable and zero-sum), `returnToSupplierInTx` (`bin -> external_supplier`), `writeOffToLostAndFoundInTx` (`bin -> lost_and_found`), `hasNonEmptyVirtualCartInTx`, and `static`-bin / zone-type checks inside `postVirtualLocationTransferInTx` — strictly obeying `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`. *(ADR-0003)*
4. **Pessimistic `FOR UPDATE SKIP LOCKED` task claiming with DB-enforced single-active-task invariant** — Claiming an open `Putaway Task` locks the row via `FOR UPDATE SKIP LOCKED` and is guarded by a PostgreSQL partial unique index `UNIQUE(warehouse_id, assigned_to_user_id) WHERE status = 'in_progress'`. This enforces zero double-claims and at most one active `In Progress` task per `Picker / Storekeeper` per warehouse atomically at the database level, even across concurrent browser tabs. *(ADR-0004)*
5. **Client-generated UUIDv7 receipt idempotency keys & partial integer `Base UoM` `Quarantine Disposition`** — Every dock receipt confirmation attempt carries a client-generated UUIDv7 `idempotency_key` enforced via `UNIQUE(warehouse_id, idempotency_key)` on `inbound_receipt_batches`, deduplicating rapid retries while permitting two distinct physical receipt batches of identical SKU and quantity. Simultaneously, `Quarantine Disposition` (`Release to Good`, `Write-off / Scrap`, `Return to Supplier`) supports partial integer `Base UoM` quantities on a `Quarantine` `Stock Quant` (resolving Spec §8 Open Question #2). *(ADR-0005)*
6. **100% browser-local vector barcode/QR and PDF label generation in `src/shared/labels/`** — On-demand label preview and PDF export (`58x40 mm`, `100x50 mm`, custom mm, A4 up to 50 labels/sheet) execute entirely in the browser via lazy-loaded vector libraries (`jsbarcode` for Code128, `qrcode` for structured batch QR payloads, and `pdf-lib` with an embedded Cyrillic/Unicode-capable font subset for `uk` and `en`). Hosting the reusable `SCR-04` label renderer/dialog in `src/shared/labels/` (pure client utility with zero module imports) allows both `inbound/presentation` (`SCR-01`/`SCR-03`) and `tasks/presentation` (`SCR-07`) to launch it without violating Biome's `noImportCycles` rule. *(ADR-0006)*
7. **Central IoC Composition Root in `src/instrumentation.ts` with transactional AC-14 guards** — Rather than letting single-slot setters overwrite each other across modules, `src/instrumentation.ts` composes `inventory`, `inbound`, and `tasks` adapters into unified implementations of `BinOccupancyPort`, `CatalogUsagePort`, `ActiveWorkProviderPort` (extended with a transactional `hasActiveWorkInTx` guard invoked inside `warehouses`'s `updateMemberRoles`, `removeWarehouseMember`, and `leaveWarehouse` combining `tasks` active tasks + `inventory.hasNonEmptyVirtualCartInTx`, AC-14d), `InventoryFreezeRedirectProvider` (extended to return commitment→targetBin mappings so `tasks.syncTasksAfterSoftFreezeInTx` updates active tasks in the same `Soft Freeze` transaction, AC-14b), and a new `StagedPutawayGuardPort` on `inventory` preventing manual bin-to-bin moves from poaching staged putaway stock (AC-14a). *(ADR-0007)*

Each tactical decision in later sections traces to one of these seven strategic pillars.

## 5. Building block view

`inbound-receiving` follows the repository's **4-layer vertical domain monolith** (`domain`, `application`, `infrastructure`, `presentation`) enforced by Biome 2 `noImportCycles` and `noRestrictedImports` (`docs/adr/0002`). Rather than merging receiving and putaway into a single oversized module, Step 6 populates two dedicated modules already scaffolded in `src/modules/` — `inbound` (owns `ASN` documents, receipt batches, discrepancy closure/reopen, and `Quarantine Disposition` records) and `tasks` (owns the `Putaway Task` queue, `FOR UPDATE SKIP LOCKED` claiming, virtual-cart transitions, and supervisor reclaim; reusable by Step 7 `outbound-picking`) — while adding `src/shared/polling/` (`QueryClientProvider` + `useIdleVisibilityGate(90_000)`), hosting the reusable browser-local barcode/PDF label renderer (`SCR-04`) in `src/shared/labels/` (avoiding any `inbound` ↔ `tasks` import cycle), wiring localized RSC pages under `src/app/[locale]/w/[warehouseId]/{inbound,tasks}/` and read/polling Route Handlers under `src/app/api/w/[warehouseId]/{inbound,tasks}/`, updating `warehouses` navigation (`roles.ts` to grant all 9 roles read access to `inbound` and flip `availableInStep2: true`; removing `inbound`/`tasks` from `UPCOMING_MODULE_SEGMENTS` in `module-access.ts`), and composing cross-module IoC adapters in `src/instrumentation.ts` (`ADR-0007`).

**Internal decomposition:**

```text
src/
├── instrumentation.ts                       # Central Composition Root wiring all IoC ports (ADR-0007)
├── app/
│   ├── [locale]/w/[warehouseId]/
│   │   ├── inbound/                         # Thin RSC pages + Server Action wiring (SCR-01..SCR-06)
│   │   └── tasks/                           # Thin RSC pages + Server Action wiring (SCR-07..SCR-09)
│   └── api/w/[warehouseId]/
│       ├── inbound/                         # Read/polling Route Handlers (never co-located with page.tsx)
│       └── tasks/                           # Idle-gated live Putaway Task queue polling Route Handler
├── shared/
│   ├── polling/                             # QueryClientProvider + useIdleVisibilityGate(90_000) (ADR-0002)
│   ├── labels/                              # Reusable browser-local Code128/QR SVG + pdf-lib generator & SCR-04 dialog (ADR-0006; zero module imports)
│   └── db/schema/
│       ├── inbound.ts                       # asns, asn_lines, inbound_receipt_batches, quarantine_dispositions
│       └── tasks.ts                         # warehouse_tasks (Putaway Task + Step 7 extensible)
└── modules/
    ├── inbound/
    │   ├── index.ts                         # Public facade barrel
    │   ├── domain/                          # ASN state machine, discrepancy rules, reason-code validation
    │   ├── application/                     # Use cases (create/edit/release/cancel ASN, confirmReceiptBatch, finishReceiving, reopen/close, disposeQuarantine)
    │   ├── infrastructure/                  # Drizzle repositories, CatalogUsage/Partner adapters
    │   └── presentation/                    # Dock terminal, ASN forms, discrepancy/quarantine views (composes src/shared/labels/)
    ├── tasks/
    │   ├── index.ts                         # Public facade barrel (createPutawayTaskInTx, syncTasksAfterSoftFreezeInTx, stagedPutawayQuantity, activeTaskAdapter)
    │   ├── domain/                          # Task state machine, override/abort/reclaim invariants
    │   ├── application/                     # Use cases (claimPutawayTask, pickupToCart, completePutaway, overrideTargetBin, abortTask, reclaimStalledTask)
    │   ├── infrastructure/                  # Drizzle repositories (FOR UPDATE SKIP LOCKED + partial unique index), BinOccupancy/StagedPutaway adapters
    │   └── presentation/                    # Idle-gated live Putaway Task queue, execution terminal, supervisor reclaim dialog (composes src/shared/labels/)
    └── (targeted Step 6 facade extensions on existing modules:
         catalog: ensureOrCreateBatchInTx;
         inventory: convertQualityStatusInTx, returnToSupplierInTx, writeOffToLostAndFoundInTx, hasNonEmptyVirtualCartInTx, static-bin/zone checks, StagedPutawayGuardPort;
         warehouses: transactional hasActiveWorkInTx guard in staff/leave mutations + roles.ts/module-access.ts nav enablement;
         topology: extended InventoryFreezeRedirectPort returning commitment->targetBin mappings)
```

**C4 Container (L2):**

```mermaid
C4Container
    title inbound-receiving — Containers

    Person(dispatcher, "WMS Operator / Dispatcher")
    Person(receiver, "Receiver")
    Person(supervisor, "Warehouse Manager / Supervisor")
    Person(picker, "Picker / Storekeeper")

    Container_Boundary(wms_app, "WMS Monolith (Next.js 16 App Router)") {
        Container(web_ui, "Web UI (web-frontend)", "Next.js RSC + React 19 Client Components + TanStack Query + src/shared/labels", "Bilingual responsive screens SCR-01..SCR-09, idle/visibility-gated polling, browser-local vector label PDF")
        Container(inbound_mod, "Inbound Module (backend-service)", "TypeScript 7 + Zod + Drizzle", "Owns ASN lifecycle, idempotent dock receiving, discrepancy review, and Quarantine Disposition")
        Container(tasks_mod, "Tasks Module (backend-service)", "TypeScript 7 + Zod + Drizzle", "Owns Putaway Task queue, SKIP LOCKED claiming, virtual-cart execution, and supervisor reclaim")
        Container(inventory_mod, "Inventory Module (backend-service)", "TypeScript 7 + Drizzle", "Sole owner of stock_quants, stock_ledger_entries, expected_commitments, quality conversion, and virtual cart")
        Container(support_mods, "Auth, Warehouses, Topology & Catalog", "TypeScript 7 + Better Auth + Drizzle", "Tenant membership & RBAC, shared write rate limit, bin freeze/zones, SKU/batch creation, Composition Root IoC ports")
    }

    ContainerDb(postgres, "Primary PostgreSQL 18 Database", "PostgreSQL 18 (Docker local / Neon Free prod)", "Stores ASNs, receipt batches, dispositions, warehouse_tasks, stock_quants, commitments, and stock_ledger_entries")

    Rel(dispatcher, web_ui, "Manages ASNs and prints labels", "HTTPS")
    Rel(receiver, web_ui, "Scans dock receipts and prints labels", "HTTPS")
    Rel(supervisor, web_ui, "Resolves discrepancies, quarantine, and stalled tasks", "HTTPS")
    Rel(picker, web_ui, "Claims and completes Putaway Tasks", "HTTPS")
    Rel(web_ui, inbound_mod, "Invokes ASN, receiving, and disposition use cases", "Server Actions / JSON HTTPS")
    Rel(web_ui, tasks_mod, "Polls queue via /api/w/... (idle-gated) and executes task transitions", "Server Actions / JSON HTTPS")
    Rel(inbound_mod, inventory_mod, "Posts receipts, commits putaway, converts quality, writes off / returns", "In-process DatabaseTransaction")
    Rel(inbound_mod, tasks_mod, "Spawns Putaway Tasks on good receipt or Release to Good", "In-process DatabaseTransaction")
    Rel(inbound_mod, support_mods, "Checks RBAC, rate limit, bins, and ensures/creates Batches", "In-process DatabaseTransaction")
    Rel(tasks_mod, inventory_mod, "Transfers stock via cart_user_<id> and releases commitments", "In-process DatabaseTransaction")
    Rel(tasks_mod, support_mods, "Verifies RBAC, rate limit, and bin status", "In-process DatabaseTransaction")
    Rel(support_mods, tasks_mod, "Syncs Soft Freeze redirects and checks ActiveWork/BinOccupancy via Composition Root", "In-process IoC ports")
    Rel(inbound_mod, postgres, "Reads/writes inbound tables", "Drizzle over pg.Pool / Neon WebSocket")
    Rel(tasks_mod, postgres, "Claims and updates warehouse_tasks (SKIP LOCKED)", "Drizzle over pg.Pool / Neon WebSocket")
    Rel(inventory_mod, postgres, "Reads/writes stock quants, commitments, and ledger", "Drizzle over pg.Pool / Neon WebSocket")
    Rel(support_mods, postgres, "Reads/writes auth, warehouses, topology, catalog, and rate limits", "Drizzle over pg.Pool / Neon WebSocket")
```

## 6. Runtime view

The two primary operational flows below are seeded here; the downstream `sequences` stage expands §6 to cover every `spec.md` §5 acceptance criterion and error branch. Every mutating cross-module transaction acquires `lockWarehouseForUpdate` first to preserve the repository lock hierarchy (`warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`) without AB-BA deadlocks.

**Critical flow 1: Idempotent dock receipt confirmation and `Putaway Task` spawn (happy path)**

```mermaid
sequenceDiagram
    actor Receiver
    participant WebUI as Web UI (web-frontend)
    participant Inbound as Inbound Module (backend-service)
    participant Support as Auth, Warehouses, Topology & Catalog
    participant Inventory as Inventory Module (backend-service)
    participant Tasks as Tasks Module (backend-service)
    participant DB as Primary PostgreSQL 18 Database

    Receiver->>WebUI: Scans SKU/Bin and confirms receipt batch (with client UUIDv7 idempotency key)
    WebUI->>Inbound: Submit receipt batch confirmation
    Inbound->>Support: Verify active Receiver role & warehouse membership + consume shared write rate limit
    Inbound->>DB: Begin interactive transaction & lock warehouse row (lockWarehouseForUpdate)
    Inbound->>DB: Lock ASN document & check inbound_receipt_batches by (warehouse_id, idempotency_key)
    Inbound->>Support: Ensure or create Batch inside transaction (if batch-tracked SKU)
    Inbound->>Inventory: Post external_supplier -> Receiving Bin receipt (validating static-bin & zone rules)
    Inventory->>DB: Lock target Bin & Stock Quant, append immutable Stock Ledger entry
    Inbound->>Inventory: Suggest Storage Bin & commit expected stock (catching NO_ELIGIBLE_PUTAWAY_BIN -> Needs Target Bin)
    Inbound->>Tasks: Spawn open Putaway Task linked to receipt batch & expected commitment
    Tasks->>DB: Insert warehouse_tasks row
    Inbound->>DB: Commit transaction
    Inbound-->>WebUI: Receipt confirmation + spawned Putaway Task summary
    WebUI-->>Receiver: Updated ASN progress & ready for next scan (rotates idempotency key)
```

**Critical flow 2: Concurrent `Putaway Task` claim, cart pickup, and placement (happy path)**

```mermaid
sequenceDiagram
    actor Picker as Picker / Storekeeper
    participant WebUI as Web UI (web-frontend)
    participant Tasks as Tasks Module (backend-service)
    participant Support as Auth, Warehouses, Topology & Catalog
    participant Inventory as Inventory Module (backend-service)
    participant DB as Primary PostgreSQL 18 Database

    Picker->>WebUI: Claims an open Putaway Task from live queue
    WebUI->>Tasks: Claim Putaway Task
    Tasks->>Support: Verify active Picker / Storekeeper role, membership & shared write rate limit
    Tasks->>DB: Lock open task FOR UPDATE SKIP LOCKED & set status = in_progress (guarded by partial unique index)
    Tasks-->>WebUI: Assigned task details + Active Task/Cart Banner active
    Picker->>WebUI: Scans source Receiving/Quarantine Bin to pick up stock
    WebUI->>Tasks: Confirm pickup to virtual cart
    Tasks->>DB: Begin transaction, lock warehouse row, lock Putaway Task row
    Tasks->>Inventory: Transfer stock from source Bin to cart_user_<id> inside transaction
    Inventory->>DB: Lock source Bin & Stock Quants, append balanced Stock Ledger entry
    Tasks->>DB: Commit transaction
    Tasks-->>WebUI: Stock in cart_user_<id>, prompt target Storage Bin scan
    Picker->>WebUI: Scans suggested target Storage Bin to confirm placement
    WebUI->>Tasks: Complete Putaway Task
    Tasks->>DB: Begin transaction, lock warehouse row, lock Putaway Task row
    Tasks->>Inventory: Transfer stock from cart_user_<id> to target Storage Bin & consume expected commitment
    Inventory->>DB: Lock target Bin & Stock Quants, release commitment, append Stock Ledger entry
    Tasks->>DB: Mark already-locked Putaway Task completed and commit transaction
    Tasks-->>WebUI: Completion confirmation & clear Active Task/Cart Banner
    WebUI-->>Picker: Return to Putaway Task queue
```

### Flow 1 (US-01): Manage inbound ASN lifecycle (create, edit, delete, release, cancel)

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated WMS Operator / Dispatcher in active warehouse (SCR-01 / SCR-02)
    U->>UI: Create or edit Draft ASN (Partner + SKU lines), delete Draft, release Draft to Expected, or cancel Expected
    UI->>S: Submit ASN lifecycle command
    S->>D: Verify active warehouse membership, WMS Operator / Dispatcher role, and write rate limit
    D-->>S: Authorization and rate-limit result
    alt Non-member warehouse
        S-->>UI: Hide-existence Not Found denial (AC-13)
    else Stale or unauthorized role, or rate limit exceeded
        S-->>UI: Plain-language authorization or retry-later denial without mutation (AC-13)
    else Authorized within rate limit
        S->>D: Begin transaction, lock warehouse row, and load/lock ASN (if existing)
        D-->>S: Current ASN state (if existing)
        alt Create or edit Draft ASN
            S->>D: Validate active supplier/both Partner, unique active SKUs, positive integer Base UoM / valid SKU Packaging
            D-->>S: Validation result
            alt Invalid Partner, zero/duplicate SKU lines, inactive SKU, bad quantity/packaging, or ASN not in Draft
                S-->>UI: Plain-language validation or lifecycle error (AC-02)
            else Valid Draft
                S->>D: Insert or update ASN header and expected SKU lines (zero Stock Quant mutation)
                Note over S,D: persists asns and asn_lines (informs data-model indexes on warehouse_id, status, partner_id)
                D-->>S: Saved Draft ASN
                S-->>UI: Draft ASN confirmation (AC-01)
            end
        else Delete Draft ASN
            alt ASN not in Draft
                S-->>UI: Lifecycle block: only Draft ASNs can be deleted (AC-02)
            else ASN is Draft
                S->>D: Delete Draft ASN and its lines
                Note over S,D: deletes Draft asns and asn_lines
                D-->>S: Deleted
                S-->>UI: Deletion confirmation (AC-01)
            end
        else Release Draft to Expected
            alt ASN not in Draft or missing valid lines
                S-->>UI: Lifecycle block: cannot release invalid or non-Draft ASN (AC-02)
            else Valid Draft
                S->>D: Transition ASN status from Draft to Expected
                Note over S,D: persists asns status = Expected
                D-->>S: Updated ASN
                S-->>UI: Expected ASN confirmation visible for receiving (AC-01)
            end
        else Cancel Expected ASN
            alt ASN not in Expected (receiving already started or terminal)
                S-->>UI: Lifecycle block: cannot cancel once receiving started (AC-02)
            else ASN is Expected
                S->>D: Transition ASN status from Expected to Cancelled (no Reason Code required)
                Note over S,D: persists asns status = Cancelled
                D-->>S: Updated ASN
                S-->>UI: Terminal Cancelled confirmation visible in history (AC-01)
            end
        end
    end
    UI-->>U: Display updated ASN directory (SCR-01) or inline error (SCR-02)
    Note over U,S: Postcondition: ASN lifecycle persisted in active warehouse with zero Stock Quant mutation
```

### Flow 2 (US-02): Execute dock receiving & finish ASN (good, defect/quarantine, shortage/surplus)

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authorized Receiver opens Expected or In Receiving ASN (SCR-01 -> SCR-03)
    U->>UI: Start receiving (Expected -> In Receiving) or scan SKU / SKU Packaging / Bin (USB wedge, camera, or Simulate Scan)
    alt USB keyboard-wedge scan while non-scan input is focused
        UI-->>U: Ignore stray scan without corrupting focused field (AC-05)
    else Scan in scan input or unfocused page
        UI->>S: Resolve scanned entity against active warehouse and ASN lines
        S->>D: Look up SKU / SKU Packaging / Bin in active warehouse
        D-->>S: Lookup result
        alt Malformed scan, wrong entity type, or SKU not on ASN
            S-->>UI: Reject scan with plain-language error (AC-05)
        else Valid entity
            S-->>UI: Pre-fill SKU, Base UoM packaging multiple, or target Bin (AC-03)
        end
    end

    U->>UI: Confirm single-tuple receipt batch (ASN line, optional Batch/expiry, Quality Status, target Bin, quantity, client UUIDv7 idempotency key)
    UI->>S: Submit receipt batch confirmation
    S->>D: Verify active Receiver role, warehouse membership, and shared write rate limit
    D-->>S: AuthZ and rate-limit result
    alt Unauthorized/stale role or rate limit exceeded
        S-->>UI: Plain-language denial without mutating stock or ASN (AC-13)
    else Authorized
        S->>D: Begin transaction, lock warehouse row, lock ASN, check inbound_receipt_batches by (warehouse_id, idempotency_key)
        D-->>S: ASN status & idempotency lookup
        alt ASN no longer In Receiving (late submission)
            S-->>UI: Block late receipt submission with lifecycle error (AC-05)
        else Duplicate idempotency_key hit
            S-->>UI: Return idempotent acknowledgment without duplicate posting (AC-05)
        else New receipt batch
            S->>D: Validate Batch/expiry rules (no untracked fields, required Batch/expiry, no expiry conflict) & check warehouse-TZ expiry / Batch Hold
            D-->>S: Batch validation & hold/expiry flags
            alt Invalid Batch/expiry, missing Reason Code (for defect/quarantine or other), or invalid/frozen/full/wrong-zone/wrong-SKU static Bin
                S-->>UI: Block receipt with plain-language validation or bin error (AC-05)
            else Batch expired (warehouse TZ) or under Batch Hold, or Receiver selected defect/quarantine
                S->>D: Require confirmed active unfrozen Quarantine Zone Bin, ensure/create Batch, post receipt to Quarantine Bin, record inbound_receipt_batches
                Note over S,D: persists batches, inbound_receipt_batches, stock_quants, stock_ledger_entries (informs indexes on warehouse_id, asn_id, idempotency_key)
                D-->>S: Persisted quarantine receipt
                S-->>UI: Quarantine receipt confirmation with auto-quarantine warning if expired/held (AC-04)
            else Good stock into active unfrozen Receiving Zone Bin
                S->>D: Ensure/create Batch, post external_supplier -> Receiving Bin receipt, suggest Storage Bin & reserve expected commitment (or flag Needs Target Bin), insert Putaway Task
                Note over S,D: persists batches, inbound_receipt_batches, stock_quants, stock_ledger_entries, expected_commitments, warehouse_tasks
                D-->>S: Persisted receipt & spawned Putaway Task
                S-->>UI: Receipt confirmation + Putaway Task summary; rotate client idempotency key (AC-03)
            end
        end
    end

    U->>UI: Click Finish Receiving (with mandatory Reason Code if shortage or surplus on total good+defect+quarantine vs expected)
    UI->>S: Submit Finish Receiving command
    S->>D: Lock warehouse row & ASN, compare received totals and quality statuses against expected lines
    D-->>S: Variance summary
    alt Shortage/surplus without valid Reason Code
        S-->>UI: Block Finish Receiving and request Reason Code (AC-05)
    else All lines 1:1 good with zero defect/quarantine
        S->>D: Transition ASN In Receiving -> Received -> Closed (no Reason Code)
        Note over S,D: persists asns status = Closed
        D-->>S: Closed ASN
        S-->>UI: ASN Received and Closed confirmation (AC-03)
    else Any defect/quarantine, shortage, or surplus
        S->>D: Transition ASN In Receiving -> Discrepancy and lock further dock scans
        Note over S,D: persists asns status = Discrepancy
        D-->>S: Discrepancy ASN
        S-->>UI: ASN locked in Discrepancy pending supervisor review (AC-04)
    end
    UI-->>U: Update SCR-03 progress or return to SCR-01
    Note over U,S: Postcondition: Every confirmed receipt batch is idempotently posted to Stock Ledger; ASN is Closed or locked in Discrepancy
```

### Flow 3 (US-03): Preview and generate on-demand vector barcode/QR PDF labels

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated Receiver, WMS Operator / Dispatcher, or Picker / Storekeeper opens SCR-04 from SCR-01, SCR-03, or SCR-07
    U->>UI: Launch label printing for active SKU (with optional Batch/expiry) or active physical Bin
    UI->>S: Request label metadata for selected SKU/Batch or Bin in active warehouse
    S->>D: Verify active warehouse membership, permitted role, and active entity existence
    D-->>S: Authorization and entity metadata
    alt Unauthorized role or non-member warehouse
        S-->>UI: Plain-language authorization denial or hide-existence Not Found (AC-13)
    else Authorized
        S-->>UI: Sanitized SKU/Batch/Bin label payload (Code128 fallback to SKU code if barcode unset; structured QR payload if batch-bearing)
        U->>UI: Choose thermal preset (58x40 mm / 100x50 mm), custom mm width/height, or A4 sheet (up to 50 labels) and trigger preview or PDF download
        alt Custom width or height non-numeric, zero, negative, or outside scannable millimeter bounds
            UI-->>U: Block label generation and explain allowed millimeter bounds without discarding caller form state (AC-07)
        else Valid layout and dimensions
            UI->>UI: Sanitize/truncate uk/en text, enforce barcode quiet zones, render vector Code128/QR SVG preview and PDF locally in browser
            UI-->>U: Display crisp vector preview / trigger local PDF download or OS print dialog; preserve unsaved caller form state (AC-06)
        end
    end
    Note over U,UI: Postcondition: Zero server-side print calls or state mutations; caller screen (SCR-01 / SCR-03 / SCR-07) state remains intact
```

### Flow 4 (US-04): Review Discrepancy ASN & execute Quarantine Disposition

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated Warehouse Manager / Supervisor in SCR-05 (Discrepancy ASN) or SCR-06 (Quarantine Stock)
    U->>UI: Reopen Discrepancy ASN, Close Discrepancy ASN (with Reason Code), or execute Quarantine Disposition (partial/full Base UoM + Reason Code)
    UI->>S: Submit supervisor review or Quarantine Disposition command
    S->>D: Verify active warehouse membership, Warehouse Manager / Supervisor role, and shared write rate limit
    D-->>S: AuthZ and rate-limit result
    alt Unauthorized/stale role, non-member warehouse, or rate limit exceeded
        S-->>UI: Hide-existence Not Found or plain-language authorization/rate-limit denial (AC-13)
    else Authorized
        S->>D: Begin transaction and lock warehouse row
        alt Reopen Discrepancy ASN
            S->>D: Lock ASN, verify status = Discrepancy, transition Discrepancy -> In Receiving (append-only; prior receipts/ledger untouched)
            Note over S,D: persists asns status = In Receiving
            D-->>S: Reopened ASN
            S-->>UI: ASN reopened for append-only dock scanning (AC-08)
        else Close Discrepancy ASN
            alt Missing valid Reason Code (or missing explanation for other)
                S-->>UI: Block closure and request Reason Code (AC-08)
            else Valid Reason Code
                S->>D: Lock ASN, transition Discrepancy -> Closed; leave all already-spawned Putaway Tasks and commitments untouched
                Note over S,D: persists asns status = Closed (informs audit/reason columns)
                D-->>S: Closed ASN
                S-->>UI: ASN closed without disturbing spawned Putaway Tasks (AC-08, AC-14e)
            end
        else Quarantine Disposition (Release to Good / Write-off / Return to Supplier)
            S->>D: Lock Quarantine Bin, Stock Quant, and Batch (if batch-tracked); validate integer quantity (1..quantityOnHand) and Reason Code
            D-->>S: Quant balance, Batch Hold flag, and expiry date (evaluated in warehouse IANA timezone)
            alt Missing Reason Code, invalid quantity, frozen/inactive Quarantine Bin, or Release to Good on Batch Hold / expired lot
                S-->>UI: Block disposition with plain-language invariant error (e.g. lift Batch Hold first or use Scrap/Return for expired lot) (AC-08, AC-14c)
            else Release to Good (eligible lot)
                S->>D: Atomically convert selected Base UoM Quality Status to good via single-owner inventory boundary, suggest Storage Bin + reserve expected commitment (or Needs Target Bin), insert Putaway Task from Quarantine Bin, record quarantine_dispositions
                Note over S,D: persists quarantine_dispositions, stock_quants, stock_ledger_entries (quality_conversion), expected_commitments, warehouse_tasks
                D-->>S: Converted stock & spawned Putaway Task
                S-->>UI: Release to Good confirmation + Putaway Task summary (AC-08, AC-14c)
            else Write-off / Scrap
                S->>D: Post compensating outflow to lost_and_found via inventory boundary and record quarantine_dispositions
                Note over S,D: persists quarantine_dispositions, stock_quants, stock_ledger_entries (bin -> lost_and_found)
                D-->>S: Written off
                S-->>UI: Write-off confirmation (AC-08)
            else Return to Supplier
                S->>D: Post compensating outflow to external_supplier via inventory boundary and record quarantine_dispositions
                Note over S,D: persists quarantine_dispositions, stock_quants, stock_ledger_entries (bin -> external_supplier)
                D-->>S: Returned to supplier
                S-->>UI: Return to Supplier confirmation (AC-08)
            end
        end
    end
    UI-->>U: Refresh SCR-05 / SCR-06 or show inline error
    Note over U,S: Postcondition: ASN/quarantine action is atomically audited; remaining partial quarantine balance stays in Quarantine Bin
```

### Flow 5 (US-05): Claim, pick up, override, complete, or abort Putaway Task

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated Picker / Storekeeper in SCR-07 (Putaway Task Queue) or SCR-08 (Execution View)
    U->>UI: Claim open task, pick up from source Bin, place into target Storage Bin, override target Bin (with Reason Code), or abort task
    UI->>S: Submit Putaway Task transition command
    S->>D: Verify active warehouse membership, Picker / Storekeeper role, and shared write rate limit
    D-->>S: AuthZ and rate-limit result
    alt Unauthorized/stale role, non-member warehouse, or rate limit exceeded
        S-->>UI: Hide-existence Not Found or plain-language authorization/rate-limit denial (AC-13)
    else Authorized
        alt Claim open Putaway Task
            S->>D: Lock open task FOR UPDATE SKIP LOCKED; enforce partial unique index (at most 1 In Progress task per worker per warehouse)
            D-->>S: Claim result
            alt Task already claimed by another worker or worker already holds an In Progress task
                S-->>UI: Block claim atomically with plain-language invariant error (AC-10)
            else Claimed
                S->>D: Set status = In Progress (if Needs Target Bin, lazily re-evaluate Putaway Rule to attach eligible Storage Bin & expected commitment)
                Note over S,D: persists warehouse_tasks (status = in_progress, assigned_to_user_id) and optional expected_commitments
                D-->>S: Assigned task
                S-->>UI: Open SCR-08 + activate Active Task/Cart Banner (AC-09)
            end
        else Pick up staged stock from source Bin into cart_user_<id>
            S->>D: Begin transaction, lock warehouse row, lock Putaway Task, verify source Bin & staged Stock Quant
            D-->>S: Source stock check
            alt Source stock unavailable or wrong source Bin scanned
                S-->>UI: Block pickup atomically without changing balances or task state (AC-10)
            else Valid pickup
                S->>D: Transfer stock from source Receiving/Quarantine Bin to cart_user_<id> and update task pickup state
                Note over S,D: persists stock_quants, stock_ledger_entries, warehouse_tasks
                D-->>S: Stock in cart_user_<id>
                S-->>UI: Prompt target Storage Bin scan (AC-09)
            end
        else Complete placement or Manual Override to another Storage Bin
            S->>D: Begin transaction, lock warehouse row, lock Putaway Task, validate target Bin (active, unfrozen, Storage zone, static-SKU & capacity) and Reason Code (if override)
            D-->>S: Target Bin validation
            alt Inactive, Soft Freeze, non-Storage, wrong-SKU static, over-capacity Bin, or override without valid Reason Code
                S-->>UI: Block placement/override atomically and name violated invariant (AC-10)
            else Valid placement / override
                S->>D: Release old expected commitment (if override), transfer stock from cart_user_<id> to target Storage Bin, consume commitment, mark task Completed
                Note over S,D: persists stock_quants, stock_ledger_entries, expected_commitments, warehouse_tasks (status = completed)
                D-->>S: Completed task
                S-->>UI: Completion confirmation, clear Active Task/Cart Banner, return to SCR-07 (AC-09)
            end
        else Abort Putaway Task
            S->>D: Begin transaction, lock warehouse row, lock Putaway Task
            alt Stock not yet picked up into cart_user_<id>
                S->>D: Release assignment and re-queue task as Open
                Note over S,D: persists warehouse_tasks (status = open, assigned_to_user_id = null)
                D-->>S: Re-queued task
                S-->>UI: Task aborted and re-queued; clear Active Task/Cart Banner (AC-09)
            else Stock held in cart_user_<id>
                S->>D: Resolve original source Bin (or fallback active unfrozen Bin in same source zone)
                D-->>S: Fallback Bin lookup
                alt Zero active unfrozen Bins exist in source zone
                    S-->>UI: Block abort atomically with plain-language error (AC-10)
                else Eligible source-zone Bin found
                    S->>D: Return cart_user_<id> stock to source-zone Bin, release target expected commitment, re-queue task as Open
                    Note over S,D: persists stock_quants, stock_ledger_entries, expected_commitments, warehouse_tasks (status = open)
                    D-->>S: Stock returned & task re-queued
                    S-->>UI: Abort confirmation, clear Active Task/Cart Banner, return to SCR-07 (AC-09)
                end
            end
        end
    end
    UI-->>U: Render updated SCR-08 / SCR-07 state
    Note over U,S: Postcondition: At most one active Putaway Task per worker; Stock Ledger remains zero-sum with zero orphaned commitments
```

### Flow 6 (US-06): Reclaim stalled In-Progress Putaway Task

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated Warehouse Manager / Supervisor opens SCR-09 from SCR-07 for a stalled In Progress Putaway Task
    U->>UI: Confirm reclaim with mandatory Reason Code
    UI->>S: Submit stalled Putaway Task reclaim command
    S->>D: Verify active warehouse membership, Warehouse Manager / Supervisor role, and shared write rate limit
    D-->>S: AuthZ and rate-limit result
    alt Unauthorized/stale role, non-member warehouse, or rate limit exceeded
        S-->>UI: Hide-existence Not Found or plain-language authorization/rate-limit denial (AC-13)
    else Authorized
        alt Missing valid Reason Code (or missing explanation for other)
            S-->>UI: Block reclaim and request mandatory Reason Code (AC-11)
        else Valid Reason Code
            S->>D: Begin transaction, lock warehouse row, lock Putaway Task row, inspect assigned worker's cart_user_<id>
            D-->>S: Task pickup state & cart balance
            alt Task claimed but stock not yet picked into cart_user_<id>
                S->>D: Release assignment and target expected commitment (if needed), re-queue task as Open with supervisor audit reason
                Note over S,D: persists warehouse_tasks (status = open, assigned_to_user_id = null) and expected_commitments
                D-->>S: Re-queued task
                S-->>UI: Reclaim confirmation (no cart movement required) (AC-11)
            else Stock held in assigned worker's cart_user_<id>
                S->>D: Resolve original source Bin (or fallback active unfrozen Bin in same source zone: Receiving or Quarantine)
                D-->>S: Source-zone Bin lookup
                alt Zero active unfrozen Bins exist in source zone
                    S-->>UI: Block reclaim with plain-language error instructing supervisor to unfreeze or activate a source-zone Bin first (AC-11)
                else Eligible source-zone Bin found
                    S->>D: Atomically return cart_user_<id> stock to source-zone Bin, record compensating Stock Ledger entry with Reason Code, release target expected commitment, re-queue task as Open
                    Note over S,D: persists stock_quants, stock_ledger_entries, expected_commitments, warehouse_tasks (status = open)
                    D-->>S: Stock returned & task re-queued
                    S-->>UI: Reclaim confirmation; task back in open queue (AC-11)
                end
            end
        end
    end
    UI-->>U: Close SCR-09 and refresh SCR-07 (or display inline error)
    Note over U,S: Postcondition: Stranded virtual cart is cleared atomically and Putaway Task is open for claiming
```

### Flow 7 (US-07): Browse, filter, and poll live ASN directory & Putaway Task queue

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated member (any of 9 operational roles) opens SCR-01 or SCR-07 on mobile or desktop in uk (default) or en
    U->>UI: Open ASN directory (SCR-01) or Putaway Task queue (SCR-07) and apply status, Partner, SKU, or assignee filters
    UI->>S: Request tenant-scoped ASN list, discrepancy summary, or Putaway Task queue
    S->>D: Verify active warehouse membership (any of 9 operational roles)
    D-->>S: Membership check result
    alt Non-member warehouse
        S-->>UI: Hide-existence Not Found denial with zero disclosure (AC-13)
    else Active warehouse member
        S->>D: Query active warehouse ASNs / discrepancies / Putaway Tasks with filters (informs indexes on warehouse_id, status, partner_id, sku_id, assigned_to_user_id)
        D-->>S: Filtered tenant-scoped records
        S-->>UI: Localized (uk/en) page payload (no shared use cache) (AC-12)
        UI-->>U: Render responsive mobile/desktop list with role-gated action visibility
        alt Browser tab visible and user active within 90 seconds
            UI->>S: Periodic idle/visibility-gated queue refresh (8-10s interval)
            S->>D: Read latest active warehouse queue slice
            D-->>S: Updated queue records
            S-->>UI: Fresh queue state (AC-12)
        else Browser tab hidden or user idle > 90 seconds
            UI-->>U: Pause periodic polling (0 background requests until tab visible / user active) (AC-12)
        end
    end
    Note over U,UI: Postcondition: Tenant-isolated live visibility across all 9 roles with zero idle compute drain
```

### Cross-cutting: Cross-context operational guards (AC-14a, AC-14b, AC-14d, AC-14f)

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Active warehouse with open/In Progress Putaway Tasks or non-empty cart_user_<id>
    alt (AC-14a) Manual bin-to-bin move out of Receiving or Quarantine Bin
        U->>UI: Submit manual bin-to-bin stock transfer
        UI->>S: Validate move against StagedPutawayGuardPort
        S->>D: Begin transaction, lock warehouse row, compare source Bin on-hand vs staged open Putaway Task quantity
        D-->>S: Remaining quantity check
        alt Move would reduce on-hand below staged Putaway Task quantity
            S-->>UI: Block manual move to prevent poaching staged putaway stock (AC-14a)
        else Sufficient unstaged stock
            S->>D: Post manual bin-to-bin transfer
            Note over S,D: persists stock_quants and stock_ledger_entries
            D-->>S: Transfer committed
            S-->>UI: Manual transfer confirmation
        end
    else (AC-14b) Supervisor places Soft Freeze on a Storage Bin targeted by active Putaway Tasks
        U->>UI: Apply Soft Freeze on Storage Bin
        UI->>S: Execute Soft Freeze and invoke InventoryFreezeRedirectPort + task sync in same transaction
        S->>D: Lock warehouse row, freeze Bin, redirect expected commitments to next eligible Storage Bin (or null), update affected Putaway Tasks to new target or Needs Target Bin
        Note over S,D: persists locations, expected_commitments, warehouse_tasks (informs index on warehouse_id, target_bin_id, status)
        D-->>S: Soft Freeze & task redirects committed
        S-->>UI: Soft Freeze confirmation with redirected / Needs Target Bin summary (AC-14b)
    else (AC-14d) Role revocation, member removal, or voluntary warehouse leave
        U->>UI: Revoke Picker / Storekeeper role, remove member, or leave warehouse
        UI->>S: Submit membership/role mutation
        S->>D: Begin transaction, lock warehouse row, check hasActiveWorkInTx (In Progress Putaway Task OR non-empty cart_user_<id>)
        D-->>S: Active work check
        alt Member holds In Progress Putaway Task or non-empty cart_user_<id>
            S-->>UI: Block role revocation, removal, or departure until task/cart is completed, aborted, or reclaimed (AC-14d)
        else No active task or virtual cart stock
            S->>D: Apply role/membership change
            Note over S,D: persists warehouse_memberships
            D-->>S: Updated
            S-->>UI: Role/membership update confirmation
        end
    else (AC-14f) Worker switches active role via Role Switcher while holding In Progress task or cart_user_<id>
        U->>UI: Switch Role Switcher to a role other than Picker / Storekeeper
        UI->>S: Persist active role preference and read active task/cart banner state
        S->>D: Query active In Progress Putaway Task and cart_user_<id> balance for user in active warehouse
        D-->>S: Active task/cart summary
        S-->>UI: Return active banner payload
        UI-->>U: Display persistent Active Task/Cart Banner with Resume action across workspace shell until cleared (AC-14f)
    end
    Note over U,S: Postcondition: Cross-module invariants hold atomically with zero poached stock, orphaned commitments, or stranded carts
```

**Runtime coverage matrix (§4 User Stories & §5 Acceptance Criteria):**

| Story / AC | Covered in §6 Flow | Branch / Mode |
|---|---|---|
| `US-01` / `AC-01`, `AC-02` | Flow 1 (`US-01`) | Dedicated flow + happy/error `alt`/`else` branches |
| `US-02` / `AC-03`, `AC-04`, `AC-05` | Flow 2 (`US-02`) + Seeded Critical flow 1 | Dedicated flow + scan/idempotency/batch/bin/variance `alt`/`else` branches |
| `US-03` / `AC-06`, `AC-07` | Flow 3 (`US-03`) | Dedicated browser-local flow + dimension-bounds `alt`/`else` branch |
| `US-04` / `AC-08` | Flow 4 (`US-04`) | Dedicated flow (reopen, close, `Release to Good`, `Write-off / Scrap`, `Return to Supplier`) |
| `US-05` / `AC-09`, `AC-10` | Flow 5 (`US-05`) + Seeded Critical flow 2 | Dedicated flow + claim/pickup/complete/override/abort invariant `alt`/`else` branches |
| `US-06` / `AC-11` | Flow 6 (`US-06`) | Dedicated flow + no-cart / cart-return / zero-source-bins `alt`/`else` branches |
| `US-07` / `AC-12` | Flow 7 (`US-07`) | Dedicated flow + visible-active vs hidden/idle > 90s polling `alt`/`else` branch |
| `AC-13` | Flows 1–7 | Authorization, stale-role, rate-limit, and hide-existence `Not Found` `alt`/`else` branches |
| `AC-14` (`a`–`f`) | Flow 4 (`c`, `e`) + Cross-cutting (`a`, `b`, `d`, `f`) | Dedicated cross-context branches; zero new undeclared §5 participants; all decisions covered by ADR-0001..0007 |

## 7. Deployment view

`inbound-receiving` deploys inside the existing **Vercel Free** Next.js serverless application connected to **Neon Free PostgreSQL 18** (1 GB storage, 100 CU-hrs/month, 5-minute scale-to-zero) — introducing zero new deployable units, zero background workers, and zero paid external services. Local development and GitHub Actions CI run against Docker `postgres:18-alpine` via `pg.Pool`, while production uses `@neondatabase/serverless` WebSocket `Pool` + `ws` (`docs/adr/0003`).

**Monitoring:**
- Server action / handler duration p95 telemetry targeting `≤ 300 ms` (writes: receipt confirmation, task claim/completion, `Quarantine Disposition`) and `≤ 200 ms` (reads: ASN directory, discrepancy view, `Putaway Task` queue).
- Client-side browser timing check for barcode decode & vector PDF generation (`≤ 400 ms` for up to 50 labels/sheet) and automated assertion of `0` background polling requests while hidden or idle `> 90` seconds.
- PostgreSQL `23505` unique-constraint conflict counts (double-claim / single-active-task / duplicate receipt idempotency hits) and Neon Free storage/CU-hr usage monitoring.

**Scaling thresholds:**
- Single unpartitioned `warehouse_tasks` and `inbound_receipt_batches` tables remain comfortable up to ~250,000 rows/year (`≤ 2,000` active tasks per warehouse per `spec.md` §6).
- Archive completed `ASN` and `Putaway Task` records older than 12 months once Neon Free 1 GB storage reaches 70% (`700 MB`).
- Upgrade beyond Neon Free only if sustained load exceeds `25 req/s` per instance or monthly compute approaches 100 CU-hrs.

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Logging | Structured server-side error/action logging with `warehouseId`, `actorUserId`, and module scope; no PII leakage | `AGENTS.md`, `src/shared/` |
| Authentication & AuthZ | Better Auth `1.7+` (`requireAuth()`) + `requireWarehouseContext()` + `assertRole()` re-verified on every mutation; hide-existence `Not Found` for non-members | `src/modules/auth`, `src/modules/warehouses`, `spec.md` §6.1 |
| Error handling | Typed `Result<TValue, AppError>` (`ok()` / `err()` / `createAppError()`) with stable `APP_ERROR_CODES` (`TASK_ALREADY_CLAIMED`, `LOCATION_FROZEN`, `INSUFFICIENT_STOCK`, `RATE_LIMITED`, `CONFLICT`, `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`) | `src/shared/errors/index.ts` |
| ID strategy | App-generated monotonic RFC 9562 UUIDv7 (`generateUuidV7()`), including client-generated receipt `idempotency_key` | `src/shared/ids/index.ts`, `ADR-0005` |
| Internationalisation & timezones | `next-intl` `4.x` (`uk` default, `en`) from `messages/{uk,en}.json`; batch expiry date comparisons derived strictly from the active warehouse's configured IANA timezone via `resolveWarehouseLocalDate` | `src/shared/i18n/`, `src/modules/inventory/domain/fefo-fifo-selector.ts` (or extracted to `src/shared/`), `spec.md` §5 AC-04/AC-08 |
| Rate limiting | Shared persistent cross-instance PostgreSQL rate limiter (`consumeRateLimit` in `src/modules/auth` keyed by `(Account Holder, warehouse)`) enforcing `≤ 60 write requests per minute per (Account Holder, warehouse)` across both `inbound` and `tasks` (1 user mutation action = 1 write request) | `src/modules/auth`, `spec.md` §6.1 |
| Live queue polling | `src/shared/polling/` (`QueryClientProvider` + `useIdleVisibilityGate(90_000)`): active interval 8–10 seconds, 0 background requests when tab hidden or idle `> 90` seconds | `src/shared/polling/`, `ADR-0002` |
| Label sanitization & encoding | Escape and deterministically truncate untrusted `SKU` names, `Batch` codes, and notes before Code128/QR vector encoding and `pdf-lib` rendering; enforce mandatory barcode quiet zones | `src/shared/labels/`, `ADR-0006` |
| Cross-module IoC wiring | Central Composition Root in `src/instrumentation.ts` composing `BinOccupancyPort`, `CatalogUsagePort`, `ActiveWorkProviderPort` (incl. transactional `hasActiveWorkInTx` across `tasks` + `inventory.hasNonEmptyVirtualCartInTx`), `InventoryFreezeRedirectProvider` (returning commitment→targetBin mappings to `tasks`), and `StagedPutawayGuardPort` | `src/instrumentation.ts`, `ADR-0007` |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Declare fullstack backend-service and web-frontend target surfaces | Accepted | §4 |
| 0002 | Use hybrid RSC and idle-gated TanStack Query polling for web UI | Accepted | §4 |
| 0003 | Orchestrate cross-module writes in a single database transaction | Accepted | §4 |
| 0004 | Claim Putaway Tasks with FOR UPDATE SKIP LOCKED and partial unique index | Accepted | §4 |
| 0005 | Enforce client UUIDv7 receipt idempotency and partial Quarantine Disposition | Accepted | §4 |
| 0006 | Render vector barcodes and PDF labels locally in the browser | Accepted | §4 |
| 0007 | Compose cross-module IoC ports in src/instrumentation.ts Composition Root | Accepted | §4 |

ADR files live under `docs/features/inbound-receiving/adr/NNNN-<decision-slug>.md` (decision-form kebab-case, 1:1 indexed above).

## 10. Quality requirements

Each top-3 quality goal from §1 expanded into a verifiable scenario using verbatim numbers from `spec.md` §6 and §6.1:

**QG-1. Concurrency & ledger integrity**
- **When:** Concurrent `Receiver` retries submit duplicate receipt confirmations, concurrent `Picker / Storekeeper` workers claim the same `Putaway Task` (or a single worker attempts to claim two tasks from separate tabs), or `Soft Freeze`, supervisor reclaim, and manual bin-to-bin moves race with active putaway tasks.
- **Then:** `0` duplicate receipt postings under retries, `0` double-claimed `Putaway Task` records under concurrent claims, `0` orphaned expected commitments, and `0` negative virtual-cart balances.
- **How verify:** Integration concurrency test suite in CI (`pnpm test:integration` against PostgreSQL 18) executing `Promise.all` parallel claim, duplicate-receipt idempotency, `Soft Freeze` redirection, reclaim, and staged-putaway poaching scenarios and asserting zero-sum ledger reconciliation.

**QG-2. Operational responsiveness, throughput & `$0` compute hygiene**
- **When:** Warehouse staff confirm receipts, claim/complete `Putaway Task` records, execute `Quarantine Disposition`, browse/filter up to `2,000` tasks, generate up to `50` vector PDF labels per sheet, or leave the queue tab hidden or idle for `> 90` seconds under `≥ 25 req/s` per instance and `99.5%` monthly hosted availability.
- **Then:** Latency p95 `≤ 300 ms` for receipt confirmation, `Putaway Task` claim/completion, and `Quarantine Disposition`; latency p95 `≤ 200 ms` for `ASN` list, discrepancy view, and `Putaway Task` queue browse/filter (up to `2,000` tasks); latency p95 `≤ 400 ms` for client-side barcode decode & vector PDF label generation (up to `50` labels per sheet); throughput `≥ 25 req/s` per instance; availability `99.5%`; `0` background queue polling requests while browser tab is hidden or user is idle `> 90` seconds (active polling interval `8–10` seconds); `CLS ≤ 0.1` and touch targets `≥ 44px` on mobile (`< 768px`).
- **How verify:** Server action / handler duration telemetry (p95), integration / smoke load check in CI, monthly hosted availability window (aligned with `$0` free-tier ceiling), automated client polling unit/E2E check, client-side browser timing metric / E2E check, and Playwright `desktop-chromium` + `mobile-chromium` E2E checks.

**QG-3. Tenant isolation, RBAC & cross-role safety**
- **When:** Non-members probe another warehouse's `ASN`, discrepancy, or `Putaway Task` records, stale `Role Switcher` tabs submit mutations after role change/revocation, write bursts exceed the per-user rate limit, or untrusted characters appear in `SKU` names / `Batch` codes during label printing.
- **Then:** Non-member warehouse probes return hide-existence `Not Found` with zero disclosure; unauthorized or stale-role mutations are denied immediately without mutating `ASN`, `Putaway Task`, or inventory balances; write mutations exceeding `≤ 60 write requests per minute per (Account Holder, warehouse)` are rejected with a localized retry-later message without mutating state; untrusted characters are safely escaped/encoded without injecting markup or breaking label boundaries.
- **How verify:** Cross-tenant & 9-role RBAC matrix integration tests, persistent rate-limit window integration tests (`pnpm test:integration`), and barcode/PDF sanitization unit tests (`pnpm test:unit`).

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| Integration tests bypassing Next.js `src/instrumentation.ts` could hit uninitialized no-op IoC ports (`BinOccupancyPort`, `CatalogUsagePort`, `ActiveWorkProviderPort`, `StagedPutawayGuardPort`) | Medium | Export a deterministic `registerWorkspaceCrossModuleProviders()` helper and invoke it in integration test setup | Tech Lead |
| Cyrillic (`uk`: `ї`, `є`, `ґ`) glyph coverage and client bundle weight of `pdf-lib` + embedded Unicode font for `SCR-04` | Medium | Lazy-load label rendering modules only when `SCR-04` opens, bundle a subsetted Cyrillic-capable Unicode font, and verify `uk`/`en` Code128 + QR output in E2E | Nazarii Lesniak |
| `docs/architecture-map.md` is stale (`reflects_commit: 645d1cb`, pre-Steps 2–5) and does not yet reflect live `auth`/`warehouses`/`topology`/`catalog`/`inventory` modules | Low | Run `/sdd:survey` after Step 6 ships to refresh `docs/architecture-map.md` | Nazarii Lesniak |
| Custom barcode label millimeter bounds from Spec §8 Open Question #1 (default `30..210 mm` width, `20..297 mm` height) are not yet locked | Low | Finalize exact millimeter bounds constants before `/sdd:screens` | Nazarii Lesniak |

**Accepted debt (acceptable in v1, plan to fix later):**
- No direct ESC/POS or ZPL USB/Bluetooth thermal printer driver in v1 — relies on browser-local vector PDF download and OS print dialog (`ADR-0006`).
- No bulk CSV/EDI `ASN` import in v1 — manual `ASN` creation/editing only.
- Synchronous in-transaction cross-module orchestration (`ADR-0003`) without an async event bus/outbox — appropriate for the `$0` monolith, revisit only if modules are ever split into separate services.

## 12. Glossary

Canonical terms are maintained in repo-root [`CONTEXT.md`](../../../CONTEXT.md) (`## Glossary`); terms used in this SAD:

| Term | Meaning |
|---|---|
| `ASN` | Advanced Shipping Notice (`Draft` → `Expected` → `In Receiving` → `Received`/`Discrepancy` → `Closed` or `Cancelled`) documenting expected supplier inbound stock |
| `Base UoM` | Canonical integer accounting unit (`piece`, `gram`, `kilogram`, `milliliter`, `liter`, `centimeter`, `meter`, `pair`, `set` — NOT `SKU Packaging` such as box/case) for all `Stock Quant` and `Stock Ledger` balances |
| `Batch` | Lot/expiry tracking entity for batch-tracked `SKU`s; may carry an optional expiry date and a `Batch Hold` flag |
| `Batch Hold` | Quality block on a `Batch` preventing sellable allocation or `Release to Good` until lifted by a supervisor |
| `Bin` | Physical storage location inside a `Zone` (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`), either `static` or `dynamic`, with capacity limits and optional `Soft Freeze` |
| `Putaway Rule` | Tenant-scoped routing rule suggesting an eligible `Storage` `Bin` for incoming `good` stock and reserving an expected-stock commitment |
| `Putaway Task` | Concurrently claimable warehouse task moving staged `good` stock from a `Receiving` or `Quarantine` `Bin` via `cart_user_<id>` to a `Storage` `Bin` |
| `Quality Status` | Stock condition tag (`good`, `defect`, `quarantine`); only `good` stock may enter `Storage` |
| `Quarantine Disposition` | Supervisor resolution of `defect`/`quarantine` stock (`Release to Good`, `Write-off / Scrap` → `lost_and_found`, `Return to Supplier` → `external_supplier`) in partial or full integer `Base UoM` quantities |
| `Simulate Scan` | 1-tap evaluator/UI fallback inside `BarcodeScanInput` that triggers the same scan handler as a USB keyboard-wedge or mobile camera scan |
| `Soft Freeze` | Non-destructive lock on a `Bin` that blocks new inbound/putaway placements and atomically redirects active `Putaway Task` targets |
| `Stock Quant` | Current on-hand, reserved, and expected stock balance for a `(warehouse, location, sku, batch, quality_status)` tuple owned exclusively by `src/modules/inventory` |
| `Stock Ledger` | Immutable zero-sum double-entry audit log of every inventory movement owned exclusively by `src/modules/inventory` |
| `cart_user_<id>` | Virtual per-worker transit location holding stock while a `Picker / Storekeeper` executes an `In Progress` `Putaway Task` |
