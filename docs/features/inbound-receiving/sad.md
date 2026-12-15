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
