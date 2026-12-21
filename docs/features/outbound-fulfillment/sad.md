---
status: Approved
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-21"
feature_size: "L"
target_surfaces: ["backend-service", "web-frontend"]
---

# Software Architecture Document — outbound-fulfillment

<!-- 12 Arc42 sections. Filled section-by-section during the Socratic walk. -->

## 1. Introduction and goals

**Intent.** Step 7 (`outbound-fulfillment`) delivers the end-to-end outbound customer fulfillment loop across the multi-tenant bilingual (`uk` default, `en`) WMS monolith—from `Outbound Order` creation and 100% all-or-nothing `FEFO / FIFO Allocation`, through VIP-prioritized `Pick Sequence` snake-route picking into `cart_user_<id>` with 3-way barcode scanning (`USB` keyboard-wedge, mobile camera, 1-tap `Simulate Scan`), atomic `Short-Pick` `Soft Freeze` and alternate-`Bin` recovery, independent `Checker` verification and discrepancy escalation, `Packer` multi-parcel boxing (`1/N..N/N`) with browser-local vector barcode/QR labels, `Loader / Shipper` scan-every-parcel terminal `Shipped` write-off, and mandatory post-pick `Putback Task` return-to-stock.

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Concurrency, isolation & zero-sum ledger integrity** — zero double-claimed picking or `Putback Task` records, zero double-shipped orders, zero stranded virtual-cart balances, zero cross-order transit reservation collisions in shared `Packing`/`Expedition` bins, and zero non-zero `Stock Ledger` drifts.
2. **Operational responsiveness & `$0` compute hygiene** — p95 ≤ 300 ms for standard outbound writes, p95 ≤ 400 ms for `FEFO / FIFO Allocation`, `Short-Pick` reallocation, post-pick cancellation, and client-side vector PDF generation (up to 50 labels), p95 ≤ 200 ms for order/queue browse (up to 2,000 records), and zero background polling requests when the tab is hidden or idle > 90 seconds.
3. **Multi-tenant & 6-role authorization safety** — strict `warehouse_id` scoping with hide-existence `Not Found` for non-members, server-side active-role re-verification across all 6 mutating outbound roles (`WMS Operator / Dispatcher`, `Warehouse Manager / Supervisor`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`), and persistent cross-instance write rate limiting (`≤ 60 write requests/min per (Account Holder, warehouse)`).

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| `WMS Operator / Dispatcher` | Creates, edits, deletes (`New`), allocates (`New -> Allocated`), and pre-pick cancels `Outbound Order` records | No |
| `Warehouse Manager / Supervisor` | Toggles VIP priority, resolves `Checker` discrepancies and `Soft Freeze`/`Batch Hold`/expiry holds, reclaims stalled picks, executes post-pick cancellations, and reassigns cart-origin `Putback Task` records | No |
| `Picker / Storekeeper` | Claims and executes VIP-first snake-route picking tasks (with `Short-Pick` recovery) and mandatory `Putback Task` returns via `cart_user_<id>` | No |
| `Checker` | Verifies `Picked` orders item-by-item at `Packing` `Bin` locations (`Picked -> Checked`) or logs discrepancies with `Reason Code` | No |
| `Packer` | Assigns verified units to `1..N` `Shipping Parcel` packages (`1/N..N/N`), prints client-side vector labels, and stages to `Expedition` (`Checked -> Packed`) | No |
| `Loader / Shipper` | Scans all `N` distinct `Shipping Parcel` labels (with optional `Packed` label re-print) and confirms terminal `Packed -> Shipped` write-off | No |
| `System Administrator`, `Receiver`, `Inventory Auditor` | Read-only warehouse-scoped browsing of outbound orders and task queues; `System Administrator` role/member mutations guarded against active tasks and non-empty carts | No |
| Tech Lead | SAD and ADR architectural approval | Yes |

<!-- Decision overrides (¶4) — populated by the critic resolution loop, empty otherwise. -->

## 2. Constraints

**Technical.**
- **Language & runtime:** Node.js `26.x`, TypeScript `7.0` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`).
- **Web framework & UI:** Next.js `16.4+` (App Router, `typedRoutes: true`, `src/proxy.ts`, no `use cache` on authenticated or `warehouse_id`-scoped reads, inspect numeric `response.status` rather than `response.statusText`), React `19.2+`, Tailwind CSS `4.2+`, `next-intl` `4.0+` (`uk` default, `en`), `react-hook-form` `7.93+`, `zod` `4.6+`, `@tanstack/react-query` `5.108+`, `jsbarcode` `3.12+`, `qrcode` `1.5+`, `pdf-lib` `1.17+`.
- **Datastore & ORM:** PostgreSQL `18` (Docker `postgres:18-alpine` locally via `pg.Pool`; Neon Free PG `18` in production via `@neondatabase/serverless` WebSocket `Pool` + `ws`; `drizzle-orm/neon-http` banned by `biome.json`), Drizzle ORM `0.45+`.
- **Quality & testing:** Biome `2.x` only (no ESLint), Vitest `4.x` (`unit` + `integration`), Playwright `1.58+` (`desktop-chromium` + `mobile-chromium`).

**Organisational.**
- **Infrastructure budget:** Strict `$0/mo` hosting ceiling — Vercel Free + Neon Free PostgreSQL `18` (1 GB storage, 100 CU-hrs/mo, 5-min scale-to-zero) + UploadThing Free (2 GB, unused by Step 7). No paid carrier, YMS, scale, or print SaaS.
- **Team & roadmap:** Solo owner (`Nazarii Lesniak`); Step 7 of `docs/roadmap.md`, unblocking Step 8 (`audit` blind cycle counts consuming Step 7's `blind_recount` trigger) and Step 9 (`sandbox` & `analytics`).

**Conventions.**
- **Engineering contracts:** `AGENTS.md`, `src/modules/AGENTS.md`, `src/shared/AGENTS.md`, `docs/adr/0001`–`0003`, and `docs/design-system.md` (`tool: code`, `posture: responsive-both`).
- **Modular boundaries:** 4-layer vertical monolith (`domain`, `application`, `infrastructure`, `presentation`) enforced by Biome `noImportCycles` and `noRestrictedImports`. Single-owner inventory writes via `@/modules/inventory` public barrel only; `@/shared/db/schema/inventory` forbidden outside `src/modules/inventory/infrastructure/**`. Cross-module IoC ports registered centrally in `src/instrumentation.ts`.
- **Concurrency, IDs & errors:** Strict lock order `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`; `FOR UPDATE SKIP LOCKED` for task claiming; app-generated RFC 9562 UUIDv7; paired raw SQL migrations starting at `0034`; non-abbreviated `snake_case`/`camelCase` identifiers; typed `Result<TValue, AppError>` with stable `APP_ERROR_CODES`.

**Regulatory / external.**
- **Data classification & privacy:** `internal` operational records; no new personal data beyond existing `Partner` references and `Account Holder` identities managed by Better Auth `1.7+`.
- **Security controls:** Hide-existence `Not Found` for non-member warehouse access; server-side active-role re-verification on every mutation; persistent cross-instance write rate limit (`≤ 60 write requests/min per (Account Holder, warehouse)`); safe escaping/encoding of untrusted strings before vector Code128/QR and PDF label rendering; security review required (L-sized 6-role operational feature).

## 3. Context and scope

`outbound-fulfillment` (Step 7) closes the physical warehouse loop inside the multi-tenant bilingual (`uk` default, `en`) WMS monolith—connecting sellable shelf inventory to verified customer shipments. `WMS Operator / Dispatcher` users create, edit, allocate (100% all-or-nothing `FEFO / FIFO Allocation`), and pre-pick cancel `Outbound Order` records; `Warehouse Manager / Supervisor` users manage VIP priority, resolve `Checker` discrepancy and `Soft Freeze`/`Batch Hold`/expiry holds, reclaim stalled `In Picking` tasks, and execute post-pick cancellations; `Picker / Storekeeper` users claim single-order snake-route picking tasks and mandatory `Putback Task` returns via `cart_user_<id>`; `Checker` users verify picked goods at `Packing` bins; `Packer` users box verified stock into numbered `Shipping Parcel` packages (`1/N..N/N`), print client-side vector barcode/QR labels, and stage to `Expedition`; and `Loader / Shipper` users scan every distinct parcel to execute the atomic terminal `Packed -> Shipped` write-off to Virtual Location `shipped`.

<!-- brownfield: scanned HEAD (migrations 0001-0033) — 7 modules live (auth, warehouses, topology, catalog, inventory, inbound, tasks), outbound stubbed, src/shared/polling and src/shared/labels live, single-owner inventory and central src/instrumentation.ts Composition Root active -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| `WMS Operator / Dispatcher` | Person | Creates, edits, deletes (`New`), allocates (`New -> Allocated`), and pre-pick cancels `Outbound Order` records via browser |
| `Warehouse Manager / Supervisor` | Person | Toggles VIP priority, resolves `Checker` discrepancies and holds, reclaims stalled picks, executes post-pick cancellations, and reassigns cart-origin `Putback Task` records via browser |
| `Picker / Storekeeper` | Person | Claims and executes VIP-first `Pick Sequence` snake-route picking tasks (including `Short-Pick`) and `Putback Task` returns via `cart_user_<id>` |
| `Checker` | Person | Verifies `Picked` orders item-by-item at `Packing` `Bin` locations (`Picked -> Checked`) or flags discrepancies with `Reason Code` |
| `Packer` | Person | Packs `Checked` orders into `1..N` `Shipping Parcel` packages, prints client-side vector labels, and stages to `Expedition` (`Checked -> Packed`) |
| `Loader / Shipper` | Person | Scans all `N` distinct `Shipping Parcel` labels at `Expedition` (with optional `Packed` label re-print) and confirms atomic `Packed -> Shipped` write-off |
| `System Administrator`, `Receiver`, `Inventory Auditor` | Person | Read-only warehouse-scoped browsing of outbound orders and task queues; `System Administrator` role/member mutations guarded against active picking/putback tasks and non-empty carts |
| Primary PostgreSQL 18 Database | System (internal datastore) | Persists tenant-scoped outbound orders, allocations, bound transit holdings, parcels, discrepancy/hold records, `warehouse_tasks`, `stock_quants`, and immutable `stock_ledger_entries` over pooled TCP/WebSocket |
| Client Browser & Local Peripherals | System (external runtime) | Supplies USB keyboard-wedge barcode input, mobile camera `BarcodeDetector` scans, 1-tap `Simulate Scan`, and local OS print / `pdf-lib` vector PDF output (deliberate `$0` choice — no carrier APIs, YMS, scales, or print SaaS) |

**C4 Context (L1):**

```mermaid
C4Context
    title outbound-fulfillment — System Context

    Person(dispatcher, "WMS Operator / Dispatcher", "Creates, allocates, and pre-pick cancels Outbound Orders")
    Person(supervisor, "Warehouse Manager / Supervisor", "Toggles VIP, resolves holds/discrepancies, reclaims picks, post-pick cancels")
    Person(picker, "Picker / Storekeeper", "Executes snake-route picking and Putback Tasks via virtual cart")
    Person(checker, "Checker", "Verifies picked orders at Packing Bins or flags discrepancies")
    Person(packer, "Packer", "Packs Shipping Parcels, prints labels, stages to Expedition")
    Person(loader, "Loader / Shipper", "Scans all parcels and executes terminal Shipped write-off")
    Person(readonly_admin, "System Admin / Receiver / Auditor", "Browses outbound orders/queues; System Admin role/member mutations guarded by active-work checks")

    System(wms, "WMS Application", "Multi-tenant bilingual Next.js monolith for outbound order fulfillment, FEFO snake-picking, packing, shipping, and putback recovery")
    SystemDb(postgres, "Primary PostgreSQL 18 Database", "Neon Free (prod) / Docker (local) storing outbound orders, allocations, parcels, tasks, stock quants, and immutable ledger")
    System_Ext(browser_hw, "Client Browser & Local Peripherals", "USB keyboard-wedge scanner, mobile camera BarcodeDetector, and local browser vector PDF / print")

    Rel(dispatcher, wms, "Manages and allocates Outbound Orders", "HTTPS")
    Rel(supervisor, wms, "Prioritizes VIP and resolves exceptions", "HTTPS")
    Rel(picker, wms, "Claims and executes picking and Putback Tasks", "HTTPS")
    Rel(checker, wms, "Verifies picked items or logs discrepancies", "HTTPS")
    Rel(packer, wms, "Packs Shipping Parcels and prints labels", "HTTPS")
    Rel(loader, wms, "Scans parcels and confirms Shipped write-off", "HTTPS")
    Rel(readonly_admin, wms, "Browses outbound views and manages staff roles", "HTTPS")
    Rel(wms, postgres, "Reads/writes ACID operational and ledger state", "Drizzle over pg.Pool / Neon WebSocket")
    Rel(wms, browser_hw, "Captures barcode scans and renders vector PDF labels locally", "Web APIs / Browser Print")
```

## 4. Solution strategy

**Target surfaces:** `["backend-service", "web-frontend"]` (declared in frontmatter and read downstream by `sequences`, `data-model`, `api`, `screens`, `tasks`, `plan-tests`, and `review` per `_shared/surfaces.md`).

**Top strategic choices (the seeds for ADRs):**

1. **Fullstack dual-surface delivery inside the Next.js monolith (`[backend-service, web-frontend]`)** — Both the server-side outbound operational domain (`src/modules/outbound` plus targeted extensions in `tasks` and `inventory`) and the responsive bilingual UI (`SCR-01`–`SCR-10` from `ux-flows.md`, `responsive-both` posture) deploy inside the single Vercel Free Next.js monolith without an extra background worker or native mobile app. This preserves the strict `$0/mo` hosting ceiling while enabling fullstack UI + API verification across desktop and mobile viewports. *(ADR-0001)*
2. **Hybrid RSC shell + interactive Client Components + idle/visibility-gated TanStack Query polling + client-local scan buffers** — Localized App Router pages (`force-dynamic`, never `use cache`) render initial warehouse-scoped state on the server and compose existing `src/shared/ui/` primitives (`BarcodeScanInput`, `ActiveCartBanner`, `DataTable`, `FilterBar`, `FormDialog`, `ConfirmDialog`). Live outbound directories (`SCR-01`) and picking/putback queues (`SCR-03`) use `@tanstack/react-query` `5.108+` wrapped in `src/shared/polling/useIdleVisibilityGate(90_000)` (8–10s active interval, 0 requests when hidden or idle > 90s), while `Checker` verification (`SCR-05`) and `Loader / Shipper` parcel loading (`SCR-08`) track scan progress client-locally until one atomic confirmation request, protecting Neon Free 100 CU-hrs/mo. *(ADR-0002)*
3. **Per-order bound transit holdings in `outbound` paired with aggregate `stock_quants.quantity_allocated` on staging bins and extended `inventory` `*InTx` primitives** — `stock_quants` remains aggregate per `(warehouse_id, location_type, location_id, sku_id, batch_id, quality_status)` (preserving `chk_stock_quants_cart_user_no_allocated_expected` and zero-sum `stock_ledger_entries`), while `outbound` owns explicit per-order allocation and bound transit holding rows across `Storage`, `cart_user_<id>`, `Packing`, and `Expedition`. Physical `Packing` and `Expedition` `Bin` locations keep `stock_quants.quantity_allocated` raised for staged orders (preventing manual moves or co-mingled orders from poaching bound stock), supported by new trusted `@/modules/inventory` `*InTx` facade primitives (`transferAllocatedToCartInTx`, `transferCartToStagingBinInTx`, `transferStagingBinToStagingBinInTx`, `dispatchFromExpeditionBinInTx`, `transferBetweenVirtualCartsInTx`, `writeOffAllocatedShortageInTx`, and `moveAllocatedToQuarantineInTx` accepting `qualityStatus: "defect" | "quarantine"` to serve both AC-08 damaged units and AC-03 expired/held lot quarantine routing). *(ADR-0003)*
4. **Unified `warehouse_tasks` extension for `pick`, `putback`, and `blind_recount` with DB-enforced single-active-task, `bound_pending` multi-SKU cart queuing & VIP-first ordering** — Rather than creating separate outbound task tables, Step 7 extends the existing `warehouse_tasks` table and `tasks` module with `task_type` values `'pick'`, `'putback'`, and `'blind_recount'`, `status` value `'bound_pending'` (relaxing `chk_warehouse_tasks_status` and `chk_warehouse_tasks_open_unassigned` so when a cancelled/reclaimed order holds multiple `(SKU, optional Batch)` tuples in `cart_user_<id>`, the first cart-origin `Putback Task` starts `in_progress` and sibling cart-origin tasks for that worker queue as `bound_pending`, auto-promoting on completion while blocking non-cart claims until the cart is empty), `is_vip` priority ordering (VIP-first, then oldest), `outbound_order_id`, and a partial unique index `UNIQUE(warehouse_id, source_bin_id) WHERE task_type = 'blind_recount' AND status IN ('open', 'in_progress')` to deduplicate concurrent `Short-Pick` triggers for Step 8. The existing `uq_warehouse_tasks_single_active_per_worker` partial unique index + `FOR UPDATE SKIP LOCKED` atomically enforces at most one active `In Progress` floor task per worker across `Putaway`, `Pick`, and `Putback` in one database constraint. *(ADR-0004)*
5. **Two-mode supervisor reclaim for stalled `In Picking` tasks (resolves `spec.md` §8 OQ #2)** — `Warehouse Manager / Supervisor` may reclaim an `In Picking` task immediately with a mandatory `Reason Code` (no idle timer): when `cart_user_<id>` holds zero units for the order, the claim is released back to `open` (`In Picking -> Allocated`); when `cart_user_<id>` holds already-picked units, the supervisor explicitly chooses between **Cart Recovery** (spawn bound cart-origin `Putback Task` for held units, release unpicked shelf allocations, and immediately re-attempt 100% `FEFO / FIFO Allocation` into `Allocated`—or return the order to `New` awaiting putback if shelf stock is insufficient) and **Post-Pick Cancel** (`Cancelled` + unpicked allocation release + bound cart-origin `Putback Task`). *(ADR-0005)*
6. **Synchronous ACID in-transaction orchestration, single-winner `Packed -> Shipped`, and non-destructive `supervisor_hold` state** — Multi-module mutations execute synchronously inside `withResultTransaction()` obeying `lockWarehouseForUpdate` -> `outbound_orders FOR UPDATE` -> `warehouse_tasks` -> `bins` -> `stock_quants` -> `stock_ledger_entries`. `Short-Pick` runs atomically in one transaction (transfer found quantity -> `applyAutomaticShortPickFreeze` -> release shortfall allocation -> upsert ≤1 `blind_recount` task -> partial-allowed `allocateStockFefoFifoInTx`); `Packed -> Shipped` uses a conditional single-winner guard (`WHERE status = 'packed'`) with live `Batch Hold` and warehouse-local expiry re-validation; and any `Checker` discrepancy, `Soft Freeze`, `Batch Hold`, or expiry block sets an explicit non-destructive `supervisor_hold` reason/payload on the order without overwriting its lifecycle stage (`In Picking`, `Picked`, `Checked`, or `Packed`), enabling clean resume, `Short-Shipped`, or cancel resolution in `SCR-09`. *(ADR-0006)*
7. **Central IoC Composition Root (`src/instrumentation.ts`) extensions for AC-16 cross-context invariants** — `outbound` registers its adapters in `src/instrumentation.ts` for an extended `ReservationRelocationPort` (upgraded from post-move `Promise<void>` to a pre-move guard / `Result<void, AppError>` running inside `withResultTransaction` in `inventory` before `updateQuantBalancesInTx`, retargeting `Allocated` order pointers oldest-first on manual `Storage` bin moves and cleanly rolling back moves of `In Picking` stock — AC-16a), extends `BinOccupancyPort` (block deactivating/freezing the last active `Packing`/`Expedition` bin with in-flight orders or the last active `Quarantine` bin with open `Checker` discrepancy holds — AC-16b), extends `CatalogUsagePort` (outbound references for `SKU`, `SKU Packaging`, `Batch`, `Partner`), and extends `ActiveWorkProviderPort` (branching `summary` and `resumePath` by `task_type` so `pick` routes to `/w/<warehouseId>/outbound/...` and `putaway`/`putback` route to `/w/<warehouseId>/tasks/...`, treating both `in_progress` and `bound_pending` tasks plus non-empty `cart_user_<id>` as active work across `Active Task/Cart Banner` and staff role-revocation/departure guards — AC-16d/e). *(ADR-0007)*
8. **Flat `Shipping Parcel` (`1/N..N/N`) model and browser-local `src/shared/labels/` reuse** — `Shipping Parcel` records are modeled as flat child rows of `outbound_orders` (1..N with unique warehouse-scoped parcel barcodes and item allocations, zero nested LPN container hierarchy) and reuse `src/shared/labels/` (`LabelPrintDialog`, `jsbarcode`, `qrcode`, `pdf-lib`) extended with a `shipping_parcel` label mode supporting `58x40 mm`, `100x50 mm`, custom `30..210 mm` × `20..297 mm`, and A4 sheets (up to 50 labels) plus non-mutating `Packed` re-printing for `Packer` and `Loader / Shipper`. *(ADR-0008)*

Each tactical decision in later sections traces to one of these eight strategic pillars.

## 5. Building block view

`outbound-fulfillment` follows the repository's **4-layer vertical domain monolith** (`domain`, `application`, `infrastructure`, `presentation`) enforced by Biome 2 `noImportCycles` and `noRestrictedImports` (`docs/adr/0002`). Step 7 populates the scaffolded `src/modules/outbound` module (owning `Outbound Order` lifecycle, per-order bound transit holdings, `Short-Pick` recovery orchestration, `Checker` verification & discrepancy holds, `Shipping Parcel` packing, `Loader / Shipper` dispatch, and supervisor hold/reclaim/cancel workflows) while making targeted, strictly acyclic extensions to `src/modules/tasks` (adding `pick`, `putback`, and `blind_recount` task types, `bound_pending` status for multi-SKU cart-origin putback queuing, VIP priority ordering, and auto-promotion), `src/modules/inventory` (adding 7 trusted `*InTx` outbound transfer/write-off/quarantine primitives and upgrading `ReservationRelocationPort` + `createManualStockMoveUseCase` to `Result<void, AppError>` inside `withResultTransaction` for AC-16a), `src/modules/topology` (extending `BinOccupancyPort` to protect the last active `Packing`, `Expedition`, or `Quarantine` bin), `src/modules/auth` (adding the `outbound_write` rate-limit scope), `src/modules/warehouses` (adding `"receiver"` and `"inventory_auditor"` to `outbound.allowedRoles` in `src/modules/warehouses/domain/roles.ts` so all 9 roles satisfy AC-14 read visibility, flipping the live nav flag, and removing `"outbound"` from `UPCOMING_MODULE_SEGMENTS` in `src/modules/warehouses/presentation/module-access.ts`), `src/shared/labels/` (adding `shipping_parcel` `1/N..N/N` label mode), and `src/instrumentation.ts` (wiring all AC-16 IoC ports and branching `ActiveWorkProviderPort` `summary`/`resumePath` by `task_type` including `bound_pending`). Localized RSC pages live under `src/app/[locale]/w/[warehouseId]/outbound/` (and reuse `tasks/` for the unified queue `SCR-03` and `Putback Task` terminal `SCR-10`), while idle/visibility-gated read/polling Route Handlers live under `src/app/api/w/[warehouseId]/outbound/` and `.../tasks/`.

**Internal decomposition:**

```text
src/
├── instrumentation.ts                       # Central Composition Root wiring outbound AC-16 IoC ports (ADR-0007)
├── app/
│   ├── [locale]/w/[warehouseId]/
│   │   ├── outbound/                        # Thin RSC pages + Server Action wiring (SCR-01, SCR-02, SCR-04..SCR-09)
│   │   └── tasks/                           # Extended unified queue & execution routes (SCR-03, SCR-10)
│   └── api/w/[warehouseId]/
│       ├── outbound/                        # Idle-gated order directory, parcel label metadata, and detail Route Handlers
│       └── tasks/                           # Extended VIP-first picking + Putback + Putaway polling Route Handler
├── shared/
│   ├── polling/                             # Existing QueryClientProvider + useIdleVisibilityGate(90_000) (ADR-0002)
│   ├── labels/                              # Extended with shipping_parcel (1/N..N/N) vector Code128/QR & pdf-lib mode (ADR-0008)
│   └── db/schema/
│       ├── outbound.ts                      # outbound_orders, outbound_order_lines, outbound_order_allocations, outbound_shipping_parcels, outbound_shipping_parcel_items, outbound_discrepancies
│       └── tasks.ts                         # Extended warehouse_tasks (pick, putback, blind_recount, bound_pending, is_vip, outbound_order_id)
└── modules/
    ├── outbound/
    │   ├── index.ts                         # Public facade barrel
    │   ├── domain/                          # Order state machine, hold/discrepancy rules, parcel completeness, snake-route sort
    │   ├── application/                     # Use cases (CRUD/allocate/cancel, pick scan, Short-Pick, check, pack, ship, reclaim, putback handoff)
    │   ├── infrastructure/                  # Drizzle repositories, ReservationRelocation / BinOccupancy / CatalogUsage adapters
    │   └── presentation/                    # SCR-01, SCR-02, SCR-04..SCR-09 Client Components (composes src/shared/ui & src/shared/labels)
    ├── tasks/                               # Targeted Step 7 extensions: pick/putback/blind_recount, VIP sort, cart-origin bound putback queue
    ├── inventory/                           # Targeted Step 7 extensions: 7 trusted *InTx outbound transfer/write-off/quarantine primitives (ADR-0003)
    └── (targeted Step 7 extensions on topology, auth, warehouses per ADR-0007)
```

**C4 Container (L2):**

```mermaid
C4Container
    title outbound-fulfillment — Containers

    Person(dispatcher, "WMS Operator / Dispatcher")
    Person(supervisor, "Warehouse Manager / Supervisor")
    Person(picker, "Picker / Storekeeper")
    Person(checker, "Checker")
    Person(packer, "Packer")
    Person(loader, "Loader / Shipper")
    Person(readonly_admin, "System Admin / Receiver / Auditor")

    Container_Boundary(wms_app, "WMS Monolith (Next.js 16 App Router)") {
        Container(web_ui, "Web UI (web-frontend)", "Next.js RSC + React 19 Client Components + TanStack Query + src/shared/labels", "Bilingual responsive screens SCR-01..SCR-10, idle/visibility-gated polling, client-local scan buffers, browser-local parcel PDF")
        Container(outbound_mod, "Outbound Module (backend-service)", "TypeScript 7 + Zod + Drizzle", "Owns Outbound Order lifecycle, per-order bound transit holdings, Short-Pick, Checker holds, Shipping Parcels, and Shipped dispatch")
        Container(tasks_mod, "Tasks Module (backend-service)", "TypeScript 7 + Zod + Drizzle", "Owns unified warehouse_tasks queue (VIP-first pick, putback, deduplicated blind_recount), SKIP LOCKED claiming, and single-active-task guard")
        Container(inventory_mod, "Inventory Module (backend-service)", "TypeScript 7 + Drizzle", "Sole owner of stock_quants, stock_ledger_entries, FEFO/FIFO allocation, bound staging transfers, and Expedition -> shipped write-off")
        Container(support_mods, "Auth, Warehouses, Topology & Catalog", "TypeScript 7 + Better Auth + Drizzle", "Tenant membership & 6-role RBAC, outbound_write rate limit, Soft Freeze & last-bin guards, Batch Hold/expiry, Composition Root IoC ports")
    }

    ContainerDb(postgres, "Primary PostgreSQL 18 Database", "PostgreSQL 18 (Docker local / Neon Free prod)", "Stores outbound orders, allocations, parcels, discrepancies, warehouse_tasks, stock_quants, and stock_ledger_entries")

    Rel(dispatcher, web_ui, "Creates, allocates, and pre-pick cancels orders", "HTTPS")
    Rel(supervisor, web_ui, "Toggles VIP, resolves holds/discrepancies, reclaims, cancels", "HTTPS")
    Rel(picker, web_ui, "Claims and executes picking and Putback Tasks", "HTTPS")
    Rel(checker, web_ui, "Verifies picked orders or flags discrepancies", "HTTPS")
    Rel(packer, web_ui, "Packs Shipping Parcels, prints labels, stages to Expedition", "HTTPS")
    Rel(loader, web_ui, "Scans parcels and confirms Shipped write-off", "HTTPS")
    Rel(readonly_admin, web_ui, "Browses outbound views and manages staff roles", "HTTPS")
    Rel(web_ui, outbound_mod, "Invokes order, picking, checking, packing, shipping, and hold use cases", "Server Actions / JSON HTTPS")
    Rel(web_ui, tasks_mod, "Polls unified queue via /api/w/... (idle-gated) and claims/executes Putback Tasks", "Server Actions / JSON HTTPS")
    Rel(outbound_mod, tasks_mod, "Spawns pick, putback, and deduplicated blind_recount tasks; syncs VIP & cancellations", "In-process DatabaseTransaction")
    Rel(outbound_mod, inventory_mod, "Runs FEFO/FIFO allocation, bound transit transfers, Quarantine/lost_and_found, and shipped write-off", "In-process DatabaseTransaction")
    Rel(outbound_mod, support_mods, "Checks RBAC, rate limit, Batch Hold/expiry, and triggers automatic Short-Pick Soft Freeze", "In-process DatabaseTransaction")
    Rel(tasks_mod, inventory_mod, "Transfers Putback stock via cart_user_<id> and releases expected commitments", "In-process DatabaseTransaction")
    Rel(inventory_mod, outbound_mod, "Invokes ReservationRelocation IoC port (AC-16a)", "In-process Composition Root")
    Rel(support_mods, outbound_mod, "Invokes BinOccupancy, CatalogUsage, and ActiveWork IoC ports", "In-process Composition Root")
    Rel(outbound_mod, postgres, "Reads/writes outbound tables", "Drizzle over pg.Pool / Neon WebSocket")
    Rel(tasks_mod, postgres, "Claims and updates warehouse_tasks (SKIP LOCKED)", "Drizzle over pg.Pool / Neon WebSocket")
    Rel(inventory_mod, postgres, "Reads/writes stock quants, commitments, and ledger", "Drizzle over pg.Pool / Neon WebSocket")
    Rel(support_mods, postgres, "Reads/writes auth, warehouses, topology, catalog, and rate limits", "Drizzle over pg.Pool / Neon WebSocket")
```

## 6. Runtime view

Three primary operational flows are seeded below; the downstream `sequences` stage expands §6 to cover every `spec.md` §5 acceptance criterion and error branch. Every mutating cross-module transaction acquires `lockWarehouseForUpdate` first to preserve the repository lock hierarchy (`warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`) without AB-BA deadlocks.

**Critical flow 1: Snake-route picking claim and atomic `Short-Pick` recovery** *(100% `FEFO / FIFO Allocation` and remaining AC branches expanded in `/sdd:sequences`)*

```mermaid
sequenceDiagram
    actor Picker as Picker / Storekeeper
    participant WebUI as Web UI (web-frontend)
    participant Outbound as Outbound Module (backend-service)
    participant Tasks as Tasks Module (backend-service)
    participant Support as Auth, Warehouses, Topology & Catalog
    participant Inventory as Inventory Module (backend-service)
    participant DB as Primary PostgreSQL 18 Database

    Picker->>WebUI: Claims VIP-first open picking task in SCR-03
    WebUI->>Tasks: Claim picking task
    Tasks->>Support: Verify active Picker / Storekeeper role, membership & outbound_write rate limit
    Tasks->>DB: Begin transaction, lock warehouse row (lockWarehouseForUpdate), lock open task FOR UPDATE SKIP LOCKED & set in_progress
    Tasks->>Outbound: Transition locked Outbound Order to In Picking inside same transaction
    Tasks-->>WebUI: Assigned task + snake-route stops in SCR-04 (order -> In Picking)
    Picker->>WebUI: Reports Short-Pick (found < allocated) at allocated Storage Bin
    WebUI->>Outbound: Submit Short-Pick recovery command
    Outbound->>Support: Verify active Picker / Storekeeper role & rate limit
    Outbound->>DB: Begin transaction, lock warehouse row (lockWarehouseForUpdate), lock Outbound Order & picking task
    Outbound->>Tasks: Upsert at most one open blind_recount task for source Bin (partial unique index; tasks before locations)
    Outbound->>Support: Apply automatic Soft Freeze on source Storage Bin (redirecting putaway/putback targets)
    Outbound->>Inventory: Transfer positive found quantity to cart_user_<id>, release shortfall reservation & run partial-allowed alternate-Bin FEFO/FIFO Allocation
    Inventory->>DB: Lock eligible Storage Bins & Stock Quants, update allocations & append Stock Ledger
    Outbound->>DB: Update per-order allocation/transit rows & commit transaction
    Outbound-->>WebUI: Updated stops (alternate Bin stop added, Short-Shipped prompt, or 0-qty auto-cancel)
    WebUI-->>Picker: Render next snake-route stop or drop-off prompt
```

**Critical flow 2: Single-winner `Loader / Shipper` `Packed -> Shipped` write-off** *(`Checker` verification and `Packer` parceling/staging expanded in `/sdd:sequences`)*

```mermaid
sequenceDiagram
    actor Loader as Loader / Shipper
    participant WebUI as Web UI (web-frontend)
    participant Outbound as Outbound Module (backend-service)
    participant Support as Auth, Warehouses, Topology & Catalog
    participant Inventory as Inventory Module (backend-service)
    participant DB as Primary PostgreSQL 18 Database

    Loader->>WebUI: Scans all N distinct Shipping Parcel labels (1/N..N/N) in SCR-08 (client-local buffer)
    Loader->>WebUI: Clicks Confirm Loading
    WebUI->>Outbound: Submit atomic loading confirmation with scanned parcel identifiers
    Outbound->>Support: Verify active Loader / Shipper role, membership & outbound_write rate limit
    Outbound->>DB: Begin transaction, lock warehouse row & lock Outbound Order FOR UPDATE
    Outbound->>Outbound: Verify order status = Packed, hold_kind IS NULL, and all N distinct parcels matched
    Outbound->>Support: Re-validate Batch Hold and warehouse-local expiry for all packed lots
    Outbound->>Inventory: Execute Expedition Bin -> shipped write-off (releasing aggregate quantity_allocated)
    Inventory->>DB: Lock Expedition Bin & Stock Quants, append zero-sum dispatch Stock Ledger entries
    Outbound->>DB: Conditional single-winner update status = Shipped (terminal) & commit transaction
    Outbound-->>WebUI: Terminal Shipped confirmation
    WebUI-->>Loader: Display Shipped status & return to SCR-01
```

**Critical flow 3: Post-pick `Cancelled` order and bound `Putback Task` spawn**

```mermaid
sequenceDiagram
    actor Supervisor as Warehouse Manager / Supervisor
    participant WebUI as Web UI (web-frontend)
    participant Outbound as Outbound Module (backend-service)
    participant Tasks as Tasks Module (backend-service)
    participant Support as Auth, Warehouses, Topology & Catalog
    participant Inventory as Inventory Module (backend-service)
    participant DB as Primary PostgreSQL 18 Database

    Supervisor->>WebUI: Confirms Post-Pick Cancel (In Picking..Packed) with Reason Code in SCR-09
    WebUI->>Outbound: Submit post-pick cancellation command
    Outbound->>Support: Verify active Warehouse Manager / Supervisor role & outbound_write rate limit
    Outbound->>DB: Begin transaction, lock warehouse row, lock Outbound Order & any active picking task
    Outbound->>Tasks: Cancel any active picking task immediately (blocking further scans/drop-offs)
    Outbound->>Inventory: Release any remaining unpicked Storage Bin allocations
    Outbound->>Inventory: Suggest Storage Bins & commit expected stock for each transit tuple (or flag Needs Target Bin)
    Outbound->>Tasks: Spawn Putback Tasks per (origin, SKU, optional Batch) (first cart-origin in_progress, sibling cart-origin bound_pending; staging-origin open)
    Outbound->>DB: Set Outbound Order status = Cancelled with Reason Code & commit transaction
    Outbound-->>WebUI: Cancelled confirmation + spawned Putback Task summary
    WebUI-->>Supervisor: Refresh SCR-01 (holding worker sees Active Task/Cart Banner)
```

### US-01: Outbound Order lifecycle, 100% FEFO/FIFO allocation & pre-pick cancel

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,S: Precondition: Authenticated WMS Operator / Dispatcher (or Supervisor for pre-pick cancel) in active warehouse on SCR-01 / SCR-02
    U->>UI: Create or edit New Outbound Order (Partner + SKU lines) in SCR-02
    UI->>S: Submit Outbound Order create or edit
    S->>D: Verify warehouse membership, active role, rate limit & order state
    D-->>S: Context valid, Partner active (customer/both), SKUs & packaging valid
    S->>D: Write Outbound Order header and lines in New state
    Note over S,D: persists outbound_orders, outbound_order_lines (informs data-model indexes)
    D-->>S: Saved order
    S-->>UI: Return saved New Outbound Order
    UI-->>U: Refresh SCR-01 directory

    U->>UI: Trigger 100% FEFO/FIFO Allocation on New order in SCR-01
    UI->>S: Request all-or-nothing allocation
    S->>D: Lock warehouse and order; query eligible good Available Stock in active unfrozen Storage Bins (excluding expired & Batch Hold)
    D-->>S: Eligible Storage quants ordered by FEFO/FIFO
    S->>D: Reserve 100% requested quantities bound to order, set status Allocated & create 1 open picking task
    Note over S,D: persists outbound_orders, outbound_order_allocations, stock_quants, warehouse_tasks (informs data-model indexes)
    D-->>S: Allocation committed
    S-->>UI: Order Allocated + open picking task queued
    UI-->>U: Update order status in SCR-01

    alt Unauthorized role or non-member warehouse (AC-15)
        S-->>UI: Authorization denial or hide-existence Not Found (zero mutation)
    else Invalid Partner, zero/duplicate SKU lines, invalid UoM/packaging, or order past New (AC-02)
        S-->>UI: Validation error naming failed rule (zero mutation)
    else Insufficient eligible good Available Stock for any line (AC-02)
        S-->>UI: Allocation shortfall listing exact per-SKU deficit (order stays New)
    else Delete New order (AC-01 / AC-02)
        U->>UI: Delete New order in SCR-01
        UI->>S: Request delete
        S->>D: Verify status New & delete order
        Note over S,D: persists outbound_orders deletion (informs data-model indexes)
        D-->>S: Deleted
        S-->>UI: Order deleted (or blocked if past New)
    else Pre-pick cancel New or Allocated order (AC-01)
        U->>UI: Cancel New or Allocated order in SCR-01
        UI->>S: Request pre-pick cancellation
        S->>D: Release all shelf allocations, cancel open picking task & set status Cancelled (zero Putback Task)
        Note over S,D: persists outbound_orders, outbound_order_allocations, stock_quants, warehouse_tasks (informs data-model indexes)
        D-->>S: Cancelled
        S-->>UI: Order Cancelled with allocations freed (or blocked if post-pick)
    end
    Note over U,S: Postcondition: Order is persisted in New, 100% Allocated with 1 open picking task, deleted, or Cancelled with zero stranded shelf reservations
```

### US-02: Supervisor VIP priority, hold/discrepancy resolution, stalled-pick reclaim & cart-putback reassignment

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,S: Precondition: Authenticated Warehouse Manager / Supervisor in active warehouse on SCR-01, SCR-03, or SCR-09 (post-pick cancel also shown in Critical flow 3)
    U->>UI: Toggle VIP priority on New or Allocated order in SCR-01
    UI->>S: Request VIP priority update
    S->>D: Verify active Supervisor role, rate limit & order in New or Allocated
    S->>D: Update order VIP flag and sync open picking task priority
    Note over S,D: persists outbound_orders, warehouse_tasks (informs data-model indexes)
    D-->>S: Updated
    S-->>UI: VIP priority updated (open picking task moves ahead of standard tasks)
    UI-->>U: Refresh SCR-01 / SCR-03

    alt Resolve Checker discrepancy hold in SCR-09 (AC-08)
        U->>UI: Choose Short-Shipped or Cancel + mandatory Reason Code (+ Quarantine Bin if damaged)
        UI->>S: Submit discrepancy resolution
        S->>D: Lock warehouse, order & staging quants; validate >=1 good unit (for Short-Shipped) & active unfrozen Quarantine Bin (if damaged)
        S->>D: Move damaged units to Quarantine (defect), write off shortage to lost_and_found, transition to Checked (or Cancelled + spawn Putback Task for good units)
        Note over S,D: persists outbound_orders, outbound_discrepancies, outbound_order_allocations, stock_quants, stock_ledger_entries, warehouse_tasks (informs data-model indexes)
        D-->>S: Resolution committed
        S-->>UI: Order advanced to Checked (Short-Shipped) or Cancelled (or blocked if 0 good units / 0 eligible Quarantine Bins)
    else Resolve Soft Freeze, Batch Hold, or expired-lot supervisor hold in SCR-09 (AC-03)
        U->>UI: Choose Re-allocate/Resume, Short-Shipped (>=1 eligible good unit), or Cancel + mandatory Reason Code
        UI->>S: Submit hold resolution
        S->>D: Lock warehouse, order & quants; re-allocate/resume, advance Short-Shipped, or cancel routing expired/held lots to Quarantine & good units to Putback Task
        Note over S,D: persists outbound_orders, outbound_order_allocations, stock_quants, stock_ledger_entries, warehouse_tasks (informs data-model indexes)
        D-->>S: Resolution committed
        S-->>UI: Supervisor hold cleared and order updated
    else Reclaim stalled In Picking task in SCR-09 (AC-03 / ADR-0005)
        U->>UI: Submit reclaim with mandatory Reason Code (and Cart Recovery vs Post-Pick Cancel if cart non-empty)
        UI->>S: Request stalled-pick reclaim
        S->>D: Lock warehouse, order, picking task & worker cart
        S->>D: If cart empty release task to open (Allocated); if non-empty spawn bound cart-origin Putback Task + either Cart Recovery (re-allocate or New) or Post-Pick Cancel
        Note over S,D: persists outbound_orders, warehouse_tasks, outbound_order_allocations, stock_quants (informs data-model indexes)
        D-->>S: Reclaim committed
        S-->>UI: Picking task reclaimed without stranding virtual-cart stock
    else Reassign cart-origin Putback Task in SCR-09 (AC-03)
        U->>UI: Confirm physical handoff & select free target Picker / Storekeeper
        UI->>S: Request cart-origin Putback Task reassignment
        S->>D: Verify target worker has zero active floor tasks; transfer bound stock cart_user_A -> cart_user_B & reassign task
        Note over S,D: persists warehouse_tasks, outbound_order_allocations, stock_quants, stock_ledger_entries (informs data-model indexes)
        D-->>S: Reassignment committed
        S-->>UI: Putback Task and cart stock transferred atomically
    else Unauthorized role, missing Reason Code, or invalid state (AC-15 / AC-03)
        S-->>UI: Authorization or validation denial (zero mutation)
    end
    Note over U,S: Postcondition: Priority, discrepancy/hold resolution, reclaim, or cart handoff is committed atomically with zero stranded cart or staging balances
```

### US-03: Snake-route picking execution, Short-Pick recovery & Packing drop-off

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,S: Precondition: Authenticated Picker / Storekeeper with zero active In Progress floor tasks opens SCR-03 (complements Critical flow 1)
    U->>UI: Claim VIP-first open picking task in SCR-03
    UI->>S: Request atomic picking claim
    S->>D: Verify active role, rate limit & max-1 active task; lock open task FOR UPDATE SKIP LOCKED & transition order to In Picking
    Note over S,D: persists warehouse_tasks, outbound_orders (informs data-model indexes)
    D-->>S: Claimed task + advisory Pick Sequence snake-route stops
    S-->>UI: Open SCR-04 with allocated Storage Bin stops

    U->>UI: Scan allocated Storage Bin + SKU / Packaging / QR (+ Batch confirm) and quantity in SCR-04
    UI->>S: Submit pick transfer to virtual cart
    S->>D: Lock warehouse, order, task & Storage Bin; verify order not Cancelled, Bin unfrozen, Batch not held/expired
    S->>D: Move picked Base UoM quantity Storage Bin -> cart_user_<id> preserving per-order bound transit reservation & ledger
    Note over S,D: persists outbound_order_allocations, stock_quants, stock_ledger_entries (informs data-model indexes)
    D-->>S: Pick transfer committed
    S-->>UI: Updated remaining stops

    U->>UI: Select or scan active unfrozen Packing Zone Bin & confirm drop-off in SCR-04
    UI->>S: Submit Packing Bin drop-off
    S->>D: Verify active unfrozen Packing Bin & order not Cancelled; move bound cart stock -> Packing Bin, complete picking task & set order Picked
    Note over S,D: persists outbound_orders, warehouse_tasks, outbound_order_allocations, stock_quants, stock_ledger_entries (informs data-model indexes)
    D-->>S: Drop-off committed
    S-->>UI: Order Picked; return to SCR-03

    alt Task already claimed, worker already holds an active floor task, or unauthorized role (AC-12 / AC-15)
        S-->>UI: Claim denial without mutation
    else Malformed barcode, wrong Bin/SKU/Batch, over-pick, or Order Cancelled mid-pick (AC-06 / AC-03)
        S-->>UI: Scan blocked with plain-language reason or Order Cancelled notice (zero mutation)
    else Source Bin Soft Freeze or Batch Hold / warehouse-local expiry detected at claim or scan (AC-06 / AC-16b/c)
        S->>D: Attempt alternate-Bin FEFO/FIFO Allocation; if none found set non-destructive supervisor hold
        Note over S,D: persists outbound_orders, outbound_order_allocations, stock_quants (informs data-model indexes)
        D-->>S: Alternate stop added or supervisor hold set
        S-->>UI: Render alternate stop or supervisor hold notice
    else Short-Pick reported (found < allocated) (AC-05)
        S->>D: Move positive found qty -> cart_user_<id>, Soft Freeze source Bin, release shortfall, upsert <=1 open blind_recount task & run partial alternate-Bin FEFO/FIFO Allocation
        Note over S,D: persists bins, warehouse_tasks, outbound_order_allocations, stock_quants, stock_ledger_entries (informs data-model indexes)
        D-->>S: Short-Pick recovery committed
        S-->>UI: Alternate stops added, Short-Shipped prompt (mandatory Reason Code, requires >=1 total picked unit), or 0-qty auto-cancel
    else Invalid/inactive/frozen Packing Bin or zero-unit Short-Shipped attempt (AC-06)
        S-->>UI: Drop-off blocked with plain-language explanation (zero mutation)
    end
    Note over U,S: Postcondition: Order is Picked at Packing Bin (full or Short-Shipped), placed on supervisor hold, or auto-cancelled on 0 total picked units
```

### US-04: Checker item-by-item verification & discrepancy hold

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,S: Precondition: Authenticated Checker opens a Picked Outbound Order staged at a Packing Zone Bin in SCR-05
    U->>UI: Scan picked items via 3-way input (SKU/Packaging/QR + Batch confirm) in SCR-05
    UI->>UI: Track scanned counts in client-local verification buffer (zero intermediate writes)
    U->>UI: Submit atomic verification confirmation when 100% picked quantities match
    UI->>S: Confirm Checker verification
    S->>D: Verify active Checker role, rate limit, order status = Picked & hold_kind IS NULL
    S->>D: Re-validate Batch Hold and warehouse-local expiry for all picked lots
    D-->>S: All picked lots eligible
    S->>D: Transition order Picked -> Checked, record Checker verification audit & preserve bound Packing Bin reservation
    Note over S,D: persists outbound_orders (informs data-model indexes)
    D-->>S: Checked committed
    S-->>UI: Verification confirmed (Checked)
    UI-->>U: Return to SCR-01

    alt Unauthorized role or order not in Picked state (AC-15)
        S-->>UI: Authorization or state denial (zero mutation)
    else Scanned counts do not match 100% locally (AC-07)
        UI-->>U: Block confirmation inline until counts match or discrepancy is flagged
    else Picked lot became under Batch Hold or expired in warehouse-local time (AC-07 / AC-16c)
        S->>D: Place order on non-destructive supervisor hold blocking packing
        Note over S,D: persists outbound_orders (informs data-model indexes)
        D-->>S: Supervisor hold saved
        S-->>UI: Verification blocked; order routed to Supervisor Hold in SCR-01
    else Checker logs physical shortage or damaged items with mandatory Reason Code (AC-08)
        U->>UI: Submit discrepancy report + mandatory Reason Code (and note if other) in SCR-05
        UI->>S: Record Checker discrepancy
        S->>D: Persist discrepancy lines and set Checker discrepancy hold blocking packing
        Note over S,D: persists outbound_orders, outbound_discrepancies (informs data-model indexes)
        D-->>S: Discrepancy hold saved
        S-->>UI: Order placed on Checker Discrepancy Hold for Supervisor resolution in SCR-09
    end
    Note over U,S: Postcondition: Order is Checked (ready for Packer) or held for Warehouse Manager / Supervisor resolution in SCR-09
```

### US-05: Packer multi-parcel boxing, client-side label printing & Expedition staging

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,S: Precondition: Authenticated Packer opens a Checked Outbound Order (not on hold) staged at a Packing Bin in SCR-06
    U->>UI: Assign 100% verified units across 1..N numbered Shipping Parcels (1/N..N/N) in SCR-06
    U->>UI: Optional — open SCR-07 to preview/print vector Code128/QR labels (58x40 mm, 100x50 mm, custom mm, or A4)
    UI->>UI: Validate label bounds (width 30..210 mm, height 20..297 mm) & render browser-local vector PDF (non-blocking)
    U->>UI: Select or scan active unfrozen Expedition Zone Bin & confirm staging in SCR-06
    UI->>S: Submit parcel assignments and Expedition staging
    S->>D: Verify active Packer role, rate limit, status = Checked, hold_kind IS NULL, N >= 1 & 100% units assigned
    S->>D: Validate active unfrozen Expedition Bin & re-validate Batch Hold / warehouse-local expiry for all lots
    S->>D: Lock parcel count N, move bound stock Packing Bin -> Expedition Bin & transition order Checked -> Packed
    Note over S,D: persists outbound_orders, outbound_shipping_parcels, outbound_shipping_parcel_items, outbound_order_allocations, stock_quants, stock_ledger_entries (informs data-model indexes)
    D-->>S: Packed & staged committed
    S-->>UI: Order Packed (N parcels staged at Expedition Bin)
    UI-->>U: Return to SCR-01

    alt Unauthorized role or order not Checked / under hold (AC-10 / AC-15)
        S-->>UI: Authorization or state denial (zero mutation)
    else Zero Shipping Parcels or unassigned verified units (AC-10)
        S-->>UI: Validation error naming incomplete parcel assignment (zero mutation)
    else Custom label millimeter dimensions outside 30..210 mm x 20..297 mm in SCR-07 (AC-10)
        UI-->>U: Inline dimension bounds error preserving caller packing state
    else Invalid, inactive, or Soft Freeze Expedition Bin (AC-10)
        S-->>UI: Staging blocked naming Expedition Bin violation (zero mutation)
    else Packed lot became under Batch Hold or expired in warehouse-local time (AC-16c)
        S->>D: Place order on non-destructive supervisor hold
        Note over S,D: persists outbound_orders (informs data-model indexes)
        D-->>S: Supervisor hold saved
        S-->>UI: Staging blocked; order routed to Supervisor Hold in SCR-01
    else Non-mutating Packed label re-print by Packer or Loader / Shipper in SCR-07 (AC-09)
        U->>UI: Open SCR-07 on Packed order to re-print existing parcel labels
        UI->>S: Fetch locked Shipping Parcel label metadata
        S->>D: Read locked parcels for warehouse-scoped order
        D-->>S: Locked parcel metadata
        S-->>UI: Return metadata for browser-local PDF re-print (zero state/parcel mutation)
    end
    Note over U,S: Postcondition: Order is Packed at Expedition Bin with locked N Shipping Parcels, or held for Supervisor resolution
```

### US-06: Loader / Shipper parcel scan verification & single-winner Shipped write-off

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,S: Precondition: Authenticated Loader / Shipper opens a Packed Outbound Order with N Shipping Parcels at an Expedition Bin in SCR-08 (complements Critical flow 2)
    U->>UI: Scan each distinct Shipping Parcel label (1/N..N/N) via 3-way input in SCR-08 (optional SCR-07 re-print)
    UI->>UI: Track distinct scanned parcel identifiers in client-local loading buffer
    U->>UI: Confirm atomic loading onto outbound transport
    UI->>S: Submit loading confirmation with all N distinct scanned parcel identifiers
    S->>D: Verify active Loader / Shipper role, rate limit & lock warehouse + order
    S->>D: Verify status = Packed, hold_kind IS NULL, all N distinct parcels belong to this order & re-validate Batch Hold / warehouse-local expiry
    S->>D: Release order bound transit reservation, write off Expedition Bin -> shipped & execute single-winner Packed -> Shipped update
    Note over S,D: persists outbound_orders, outbound_order_allocations, stock_quants, stock_ledger_entries (informs data-model indexes)
    D-->>S: Terminal Shipped committed
    S-->>UI: Order Shipped (zero-sum ledger balanced)
    UI-->>U: Display Shipped confirmation & return to SCR-01

    alt Unauthorized role or non-member warehouse (AC-15)
        S-->>UI: Authorization denial or hide-existence Not Found (zero mutation)
    else Scanned parcel belongs to another Outbound Order or fewer than N distinct parcels scanned (AC-12)
        UI-->>U: Reject wrong-order parcel or block confirmation until all N distinct parcels are scanned
    else Packed lot became under Batch Hold or expired in warehouse-local time (AC-11 / AC-16c)
        S->>D: Place order on non-destructive supervisor hold blocking shipment
        Note over S,D: persists outbound_orders (informs data-model indexes)
        D-->>S: Supervisor hold saved
        S-->>UI: Shipment blocked; order routed to Supervisor Hold in SCR-01
    else Duplicate or concurrent confirmation race, or attempt to edit/cancel terminal Shipped order (AC-11 / AC-12)
        S-->>UI: Conflict / terminal-state rejection (zero double decrement)
    end
    Note over U,S: Postcondition: Order is terminally Shipped with zero-sum Expedition -> shipped ledger entries, or held for Supervisor resolution without stock loss
```

### US-07: Putback Task execution for post-pick cancelled orders

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,S: Precondition: Post-pick Cancelled order spawned Putback Tasks (cart-origin already In Progress / bound_pending for holding worker; staging-origin open in SCR-03)
    U->>UI: Resume bound cart-origin Putback Task or claim open staging-origin Putback Task in SCR-03
    UI->>S: Open or claim Putback Task
    S->>D: Verify active Picker / Storekeeper role, rate limit & max-1 active floor task; if staging-origin lock FOR UPDATE SKIP LOCKED & lazily re-evaluate Putaway Rule if Needs Target Bin
    Note over S,D: persists warehouse_tasks, stock_quants (informs data-model indexes)
    D-->>S: Active Putback Task + suggested Storage Bin (or Needs Target Bin)
    S-->>UI: Open SCR-10 Putback Task Execution Terminal

    opt Staging-origin task (Packing or Expedition Bin)
        U->>UI: Confirm source staging pickup in SCR-10
        UI->>S: Move cancelled transit stock staging Bin -> cart_user_<id>
        S->>D: Transfer bound stock staging Bin -> cart_user_<id> preserving per-order reservation
        Note over S,D: persists outbound_order_allocations, stock_quants, stock_ledger_entries (informs data-model indexes)
        D-->>S: Stock in cart_user_<id>
        S-->>UI: Ready for Storage Bin placement
    end

    U->>UI: Scan suggested Storage Bin (or manual override Storage Bin + mandatory Reason Code) & confirm placement in SCR-10
    UI->>S: Complete Putback Task placement
    S->>D: Validate target Bin active, unfrozen, Storage, static-SKU & capacity valid; clear cancelled order bound reservation, return to Available Stock, release expected commitment & auto-promote next bound_pending cart Putback Task if any
    Note over S,D: persists warehouse_tasks, outbound_order_allocations, stock_quants, stock_ledger_entries (informs data-model indexes)
    D-->>S: Putback completed
    S-->>UI: Putback Task completed; return to SCR-03 (or next promoted cart Putback Task)

    alt Already claimed, worker holds another active floor task, or unauthorized role (AC-12 / AC-13b / AC-15)
        S-->>UI: Claim or execution denial without mutation
    else Suggested Storage Bin received Soft Freeze before placement (AC-13 / AC-16b)
        S->>D: Auto-redirect to next eligible Storage Bin via Putaway Rule (or flag Needs Target Bin)
        Note over S,D: persists warehouse_tasks, stock_quants (informs data-model indexes)
        D-->>S: Updated target Bin or Needs Target Bin
        S-->>UI: Display redirected Storage Bin or Needs Target Bin override prompt
    else Invalid/inactive/frozen/non-Storage/wrong-static-SKU/over-capacity Bin or missing override Reason Code (AC-13b)
        S-->>UI: Placement blocked with plain-language violation (zero mutation)
    else Abort staging-origin Putback Task (AC-13)
        U->>UI: Abort staging-origin task in SCR-10
        UI->>S: Request staging-origin abort
        S->>D: Return any cart stock to source staging Bin & re-queue task as open
        Note over S,D: persists warehouse_tasks, stock_quants, stock_ledger_entries (informs data-model indexes)
        D-->>S: Re-queued open
        S-->>UI: Task returned to SCR-03
    else Attempt to abort cart-origin Putback Task (AC-13b)
        S-->>UI: Abort blocked — cart-origin task must be completed or supervisor-reassigned in SCR-09
    end
    Note over U,S: Postcondition: Cancelled transit stock is returned to sellable Available Stock with zero-sum ledger entries and expected commitments released
```

### US-08: Live outbound directory, task queue polling & Active Task/Cart Banner

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,S: Precondition: Authenticated warehouse member holding any of the 9 operational roles opens SCR-01 or SCR-03 in uk (default) or en
    U->>UI: Open SCR-01 Outbound Orders Directory or SCR-03 Picking & Putback Task Queue with search/filter criteria
    UI->>S: Request warehouse-scoped orders or tasks list
    S->>D: Verify active warehouse membership & query tenant-scoped records matching filters (status, Partner, SKU, VIP, Short-Shipped, discrepancy, assignee)
    D-->>S: Warehouse-scoped page + active-work banner status
    S-->>UI: Render bilingual responsive list with role-permitted actions only
    UI-->>U: Display SCR-01 or SCR-03 (desktop & mobile parity)

    loop Periodic auto-refresh every 8-10s while tab visible and user idle <= 90s
        UI->>S: Poll warehouse-scoped directory or queue
        S->>D: Read updated warehouse-scoped records
        D-->>S: Fresh snapshot
        S-->>UI: Update list without layout shift
    end

    alt Browser tab hidden or user idle > 90 seconds (AC-14)
        UI->>UI: Pause background polling completely (0 requests until visible/active)
    else Authenticated caller lacks active membership in target warehouse (AC-15)
        S-->>UI: Hide-existence Not Found with zero disclosure
    else Member holds In Progress picking/Putback Task, bound_pending task, or non-empty cart_user_<id> after switching roles (AC-16e)
        UI-->>U: Display persistent Active Task/Cart Banner with direct Resume path to SCR-04 or SCR-10
    end
    Note over U,S: Postcondition: All 9 roles see accurate warehouse-scoped outbound state with zero idle compute burn and zero cross-tenant leakage
```

### Cross-cutting: AC-16 cross-context reservation, bin-occupancy & active-work guards

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,S: Precondition: Outbound operates alongside inventory, topology, catalog, tasks, and warehouses via central Composition Root IoC ports (ADR-0007)

    alt Manual Storage Bin move of allocated stock (AC-16a)
        U->>UI: Submit manual stock move between Storage Bins
        UI->>S: Request manual Storage Bin transfer
        S->>D: Lock warehouse, bins, quants & outbound allocations; check if stock belongs to an active In Picking order
        D-->>S: No In Picking lock; affected Allocated orders ordered oldest-first
        S->>D: Retarget affected Allocated order pointers to destination Storage Bin (oldest-first) & move stock with zero-sum ledger
        Note over S,D: persists outbound_order_allocations, stock_quants, stock_ledger_entries (informs data-model indexes)
        D-->>S: Move & retarget committed
        S-->>UI: Manual move completed with outbound allocations updated (or blocked & rolled back if In Picking)
    else Deactivate or Soft Freeze last active Packing, Expedition, or Quarantine Bin (AC-16b)
        U->>UI: Request Bin deactivation or Soft Freeze in topology
        UI->>S: Validate bin occupancy against outbound in-flight orders & open discrepancy holds
        S->>D: Count remaining active unfrozen Bins of same Zone type & check in-flight outbound orders / open Checker discrepancy holds
        D-->>S: Last active Bin required by in-flight outbound work
        S-->>UI: Block deactivation or Soft Freeze with plain-language explanation (zero mutation)
    else Revoke Picker / Storekeeper role, remove member, or voluntary warehouse departure (AC-16d)
        U->>UI: Request role revocation, member removal, or warehouse departure
        UI->>S: Query active-work guard across picking/putback tasks (in_progress or bound_pending) & cart_user_<id>
        S->>D: Check active floor tasks and virtual-cart balances for target member
        D-->>S: Active task or non-empty virtual cart found
        S-->>UI: Block role/member mutation until active task and cart are cleared or supervisor-reclaimed
    end
    Note over U,S: Postcondition: Outbound reservations, required staging/quarantine bins, and active worker carts remain protected across all neighboring modules
```

## 7. Deployment view

`outbound-fulfillment` deploys inside the existing single Next.js 16 App Router application on Vercel Free (serverless/edge-proxied Node.js 26 runtime, zero extra worker containers) backed by Neon Free PostgreSQL 18 (pooled WebSocket driver via `@neondatabase/serverless` + `ws`, 1 GB storage, 100 CU-hrs/mo, 5-min scale-to-zero) in production and Docker `postgres:18-alpine` (`pg.Pool`) in local dev and CI. Client-side barcode scanning (`BarcodeDetector` / USB wedge / `Simulate Scan`) and vector `Shipping Parcel` PDF generation (`jsbarcode` + `qrcode` + `pdf-lib`) execute 100% in the user's browser with zero external print or carrier infrastructure.

**Monitoring:**
- **Latency & throughput:** Server action and Route Handler duration telemetry tracking p95 ≤ 300 ms (standard outbound writes), p95 ≤ 400 ms (`FEFO / FIFO Allocation`, `Short-Pick`, post-pick cancel), p95 ≤ 200 ms (order/queue browse up to 2,000 rows), and client browser timing for ≤ 400 ms vector PDF generation (up to 50 labels).
- **Integrity & rate-limit alerts:** Automated CI concurrency suite asserting 0 double-claims, 0 double-ships, 0 stranded virtual carts, 0 cross-order transit collisions, and 0 non-zero `Stock Ledger` drifts; structured error logs on `RATE_LIMITED`, `CONFLICT`, and `INSUFFICIENT_STOCK` spikes.
- **Compute hygiene:** Automated E2E/unit check asserting 0 polling requests when tab is hidden or idle > 90s; Neon CU-hr usage monitored manually on Free tier dashboard.

**Scaling thresholds:**
- Single-table unpartitioned `outbound_orders`, `outbound_order_allocations`, and `warehouse_tasks` stay comfortably within p95 ≤ 200 ms up to 2,000 active orders/tasks per warehouse (and ~500k historical rows within Neon Free 1 GB).
- Above ~50 req/s sustained writes inside a single warehouse (beyond MVP manual-rack target ≥ 25 req/s), replace warehouse-wide `lockWarehouseForUpdate` with finer-grained sorted document/bin row locks and upgrade off Neon Free 100 CU-hrs/mo.

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Authentication & tenant isolation | Better Auth `1.7+` session + `requireWarehouseContext(userId, warehouseId)` on every RSC, Server Action, and Route Handler (hide-existence `Not Found` for non-members; `src/proxy.ts` checks cookie presence + locale only) | `src/modules/auth`, `src/modules/warehouses`, `AGENTS.md` |
| Role-based authorization | Server-side `assertRole(context, allowedRoles)` re-verified against current role grants on every mutation across all 6 outbound mutating roles (`WMS Operator / Dispatcher`, `Warehouse Manager / Supervisor`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`) | `src/modules/warehouses/domain/roles.ts`, `spec.md` §6.1 |
| Rate limiting | Shared persistent cross-instance limiter (`auth_rate_limits`) extended with scope `outbound_write` (`≤ 60 write requests per minute per (Account Holder, warehouse)`) via paired SQL migration | `src/modules/auth/domain/policies.ts`, `migrations/0034+` |
| Error handling & HTTP mapping | Typed `Result<TValue, AppError>` with stable `APP_ERROR_CODES` (`INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, `TASK_ALREADY_CLAIMED`, `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `INTERNAL_ERROR`); localized `uk`/`en` messages, never raw SQL | `src/shared/errors/index.ts`, `docs/design-system.md` |
| ID strategy & naming | App-generated monotonic RFC 9562 UUIDv7 (`generateUuidV7()`); non-abbreviated `snake_case` in SQL and `camelCase` in TypeScript | `src/shared/ids/index.ts`, `AGENTS.md` |
| Transactions & lock ordering | `withResultTransaction()` over `pg.Pool` / Neon WebSocket `Pool` (never `neon-http`, zero external HTTP inside tx); strict lock order `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger` | `src/shared/db/transaction.ts`, `docs/adr/0003` |
| Internationalisation | `next-intl` `4.0+` (`uk` default, `en`, `localePrefix: "always"`) with messages in `messages/uk.json` & `messages/en.json`; warehouse-local IANA timezone (`warehouse.timezone`) for `Batch` expiry comparisons | `src/shared/i18n/`, `src/modules/inventory/domain/fefo-fifo-selector.ts` |
| Polling & `$0` hygiene | `PollingQueryProvider` + `useIdleVisibilityGate(90_000)` (8–10s active interval, 0 requests when hidden or idle > 90s); zero `use cache` on tenant/auth reads | `src/shared/polling/`, `ADR-0002` |
| Client-side label security | Safe escaping/truncation of untrusted `Partner`, order number, `SKU`, and `Reason Code` strings before Code128/QR SVG and `pdf-lib` PDF rendering (Cyrillic canvas/transliteration fallback) | `src/shared/labels/`, `ADR-0008` |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Deploy outbound-fulfillment as fullstack dual-surface Next.js monolith | Accepted | §4 |
| 0002 | Use hybrid RSC shell, client-local scan buffers, and idle-gated TanStack Query polling | Accepted | §4 |
| 0003 | Track per-order bound transit in outbound with aggregate bin allocations and inventory InTx primitives | Accepted | §4 |
| 0004 | Extend unified warehouse_tasks table for pick, putback, and deduplicated blind_recount | Accepted | §4 |
| 0005 | Support two-mode supervisor reclaim for stalled In Picking tasks with non-empty virtual carts | Accepted | §4 |
| 0006 | Orchestrate outbound writes synchronously in ACID transactions with single-winner Shipped and non-destructive supervisor holds | Accepted | §4 |
| 0007 | Wire outbound AC-16 cross-context guards through the central src/instrumentation.ts Composition Root | Accepted | §4 |
| 0008 | Model Shipping Parcels as flat order children and reuse browser-local src/shared/labels | Accepted | §4 |

ADR files live under `docs/features/outbound-fulfillment/adr/NNNN-<title>.md`.

## 10. Quality requirements

Each top-3 goal from §1 expanded into a full scenario with numbers cited verbatim from `spec.md` §6 NFR:

**QG-1. Concurrency, isolation & zero-sum ledger integrity**
- **When:** Concurrent `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, and `Warehouse Manager / Supervisor` actors execute task claims, `Short-Pick` recoveries, co-mingled `Packing`/`Expedition` bin transitions, post-pick cancellations, stalled-pick reclaims, and duplicate `Packed -> Shipped` confirmations in the same warehouse.
- **Then:** 0 double-claimed picking or `Putback Task` records, 0 double-shipped orders, 0 stranded virtual-cart balances after cancellation or reclaim, 0 cross-order transit reservation collisions, and 0 non-zero `Stock Ledger` drifts.
- **How verify:** Vitest PostgreSQL 18 integration concurrency suite (`pnpm test:integration`) running parallel `Promise.all` claim, `Short-Pick`, co-mingled bin, post-pick cancel, reclaim, and duplicate-ship races plus post-test `SUM(stock_ledger_entries)` zero-sum and `stock_quants.quantity_allocated == SUM(outbound_active_allocations)` reconciliation assertions in CI.

**QG-2. Operational responsiveness, availability & `$0` compute hygiene**
- **When:** Warehouse teams execute outbound writes, `FEFO / FIFO Allocation`, `Short-Pick` reallocation, post-pick cancellation, directory/queue browsing (up to 2,000 orders/tasks), client-side `Shipping Parcel` PDF generation (up to 50 labels), and live queue polling on desktop and mobile (`< 768px`) viewports.
- **Then:** Latency p95 ≤ 300 ms for standard outbound writes (order create/edit, pick scan, `Checker` verify, `Packer` stage, `Loader / Shipper` ship, `Putback Task` complete); p95 ≤ 400 ms for `FEFO / FIFO Allocation`, `Short-Pick` auto-reallocation, and post-pick cancellation with `Putback Task` spawn; p95 ≤ 200 ms for `Outbound Order` list & picking/`Putback Task` queue browse/filter (up to 2,000 orders/tasks); p95 ≤ 400 ms for client-side `Shipping Parcel` barcode label preview & vector PDF generation (up to 50 labels); throughput ≥ 25 req/s per instance; availability 99.5% monthly hosted window; 0 background queue polling requests while browser tab is hidden or user is idle > 90 seconds (active polling interval 8–10 seconds); CLS ≤ 0.1 and touch targets ≥ 44px on mobile (`< 768px`).
- **How verify:** Server action / handler duration telemetry (p95), CI smoke load test (`≥ 25 req/s`), automated unit/E2E polling gate test (`useIdleVisibilityGate(90_000)`), and Playwright desktop + mobile (`Pixel 7`) E2E tests asserting client PDF timing, CLS ≤ 0.1, and `>= 44px` touch targets.

**QG-3. Multi-tenant & 6-role authorization safety**
- **When:** Non-members probe another warehouse's outbound endpoints, stale-tab or unauthorized roles invoke mutations across the 6 mutating outbound roles (`WMS Operator / Dispatcher`, `Warehouse Manager / Supervisor`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`), or a burst of write requests hits outbound endpoints.
- **Then:** Non-member probes receive hide-existence `Not Found` with zero disclosure; unauthorized or stale-tab role mutations are denied atomically with zero stock or order mutations; write requests above `≤ 60 write requests per minute per (Account Holder, warehouse)` are rejected via `RATE_LIMITED`; and untrusted strings in `Partner`, order, `SKU`, or `Reason Code` fields are safely escaped/encoded before vector Code128/QR and PDF generation.
- **How verify:** Vitest integration authz matrix tests covering all 9 roles × all outbound mutations + cross-tenant probes + `outbound_write` rate-limit burst tests, plus unit tests verifying label sanitization against markup/control-character payloads.

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| Drift between `outbound` per-order bound transit rows and aggregate `stock_quants.quantity_allocated` on `Packing`/`Expedition` bins | High | Keep every allocation, transfer, write-off, and putback inside one `withResultTransaction()` calling `@/modules/inventory` `*InTx` primitives; enforce reconciliation assertions in CI integration tests | Nazarii Lesniak |
| Warehouse-wide `lockWarehouseForUpdate` serializes concurrent writes within a single warehouse | Medium | Acceptable for MVP manual-rack throughput (≥ 25 req/s); §7 documents migration path to sorted document/bin row-level locks above ~50 req/s single-warehouse sustained writes | Nazarii Lesniak |
| Neon Free 5-minute scale-to-zero cold-start latency on first scan after idle | Medium | Client-local scan buffers in `SCR-05` and `SCR-08` avoid per-scan DB round-trips; idle/visibility-gated polling (`useIdleVisibilityGate(90_000)`) preserves 100 CU-hrs/mo | Nazarii Lesniak |
| Missing `registerWorkspaceCrossModuleProviders()` call in new integration test suites silently bypasses AC-16 IoC guards (brownfield gotcha from `src/instrumentation.ts`) | Medium | Require shared integration test harness helper invoking `registerWorkspaceCrossModuleProviders()` before every `outbound`, `tasks`, `inventory`, `topology`, and `warehouses` integration suite | Nazarii Lesniak |
| Sibling cart-origin `Putback Task` queuing when a cancelled or reclaimed `In Picking` order had multiple SKUs in `cart_user_<id>` (under `uq_warehouse_tasks_single_active_per_worker`) | Medium | First cart-origin `Putback Task` starts `in_progress` and sibling cart-origin tasks for the same worker queue as worker-reserved (`bound_pending`), auto-promoting upon completion while blocking all non-cart claims until `cart_user_<id>` is empty | Nazarii Lesniak |
| Open architectural decision: Canonical per-flow `Reason Code` value catalogs across the 6 outbound exception flows (`Short-Pick`/`Short-Shipped`, `Checker` discrepancy, post-pick cancellation, supervisor hold resolution, stalled `In Picking` reclaim, and `Putback Task` target-`Bin` override) (`spec.md` §8 OQ #3) | Open question | Resolve before `sdd:data-model`; default is separate typed per-flow `Reason Code` sets each including `other` paired with mandatory free-text explanation, matching Step 6's per-flow pattern | Nazarii Lesniak |

**Accepted debt (acceptable in v1, plan to fix later):**
- Client-local verification and parcel-loading scan buffers (`SCR-05`, `SCR-08`) clear if the browser tab is reloaded mid-scan; acceptable in v1 to stay within Neon Free 100 CU-hrs/mo and avoid per-scan DB writes (ADR-0002).
- `pdf-lib` `StandardFonts.Helvetica` WinAnsi limitation continues using Step 6's browser canvas PNG / client-side WinAnsi transliteration fallback for Cyrillic (`uk`) parcel labels (ADR-0008).
- `Outbound Order` directory and task queue use unpartitioned tables; partitioning is deferred until historical volume approaches Neon Free's 1 GB ceiling (§7).

## 12. Glossary

All domain terms below align canonically with [`CONTEXT.md`](../../../CONTEXT.md):

| Term | Meaning |
|---|---|
| `Outbound Order` | Customer fulfillment document created by a `WMS Operator / Dispatcher` for a `Partner` (`customer` or `both`) tracking requested `SKU` quantities through `New -> Allocated -> In Picking -> Picked -> Checked -> Packed -> Shipped` (or `Cancelled`). |
| `FEFO / FIFO Allocation` | Deterministic reservation of `Available Stock` prioritizing earliest `expiry_date` (`FEFO`) for expiry-tracked SKUs (excluding expired lots in warehouse-local time, `Batch Hold` lots, and `Soft Freeze` bins) and oldest receipt (`FIFO`) otherwise. |
| `Pick Sequence` | Numeric ordering attribute on `Bin` records (snake-route order, stepped by 10, canonical address tie-breaker) defining the advisory walking path for `Picker / Storekeeper` stops. |
| `Short-Pick` | Floor picking exception when physical shelf quantity is below allocated quantity, triggering immediate `Soft Freeze`, shortfall reservation release, ≤1 open blind recount task, and automatic alternate-`Bin` reallocation (or `Short-Shipped` / 0-qty cancel). |
| `Shipping Parcel` | Flat numbered outbound package (`1/N..N/N`) created by a `Packer` during `Checked -> Packed` with a scannable vector label, staged to `Expedition`, and scanned individually by `Loader / Shipper` before `Shipped` (no nested LPN hierarchy). |
| `Putback Task` | Mandatory floor task spawned by a post-pick `Cancelled` order (or Cart Recovery reclaim) instructing a `Picker / Storekeeper` to return cancelled transit stock from `cart_user_<id>`, `Packing`, or `Expedition` to `Putaway Rule`-suggested `Storage` `Bin` locations. |
| `Needs Target Bin` | Non-blocking exception state on an open or claimed `Putaway Task` or `Putback Task` when no active unfrozen `Storage` `Bin` has sufficient capacity under `Putaway Rule`, recoverable via lazy re-evaluation or manual override with a mandatory `Reason Code`. |
| `Soft Freeze` | Reversible operational hold (`is_frozen`) on an active `Bin` blocking new allocations and putaway/putback suggestions while redirecting in-flight putaways/putbacks. |
| `Batch Hold` | Reversible recall/quality hold on a `Batch` blocking outbound allocation and `In Picking`/`Picked`/`Checked`/`Packed` advancement until resolved by `Warehouse Manager / Supervisor`. |
| `Active Task/Cart Banner` | Persistent non-overlapping workspace banner warning a member who switches active roles while holding an `In Progress` task or non-empty `cart_user_<id>`, providing a direct `Resume` path. |
| `Stock Quant` & `Stock Ledger` | Live three-counter balance record (`quantity_on_hand`, `quantity_allocated`, `quantity_expected`) and immutable append-only zero-sum double-entry movement log owned exclusively by `src/modules/inventory`. |
| `Virtual Location` | Non-physical accounting location (`cart_user_<id>`, `shipped`, `lost_and_found`, `external_supplier`) keeping every `Stock Ledger` transfer balanced to zero. |
| `Reason Code` | Structured justification code (paired with mandatory free-text explanation when `other` is selected) required on outbound holds, `Short-Shipped`, discrepancies, post-pick cancellations, reclaims, and `Putback Task` overrides. |
