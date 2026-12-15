---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-14"
feature_size: "L"
target_surfaces: ["backend-service", "web-frontend"]
---

# Software Architecture Document — inventory-ledger

## 1. Introduction and goals

**Intent.** Deliver the bilingual (`uk` default, `en`), multi-tenant, concurrency-safe `inventory-ledger` engine inside `src/modules/inventory` as the sole transactional owner of live three-counter `Stock Quant` balances (`quantity_on_hand`, `quantity_allocated`, `quantity_expected` in integer `Base UoM`), an immutable zero-sum double-entry `Stock Ledger`, scoped `Virtual Location` accounting endpoints (`cart_user_<id>` transit balances plus `external_supplier`, `shipped`, and `lost_and_found` boundary endpoints), a four-tier `Putaway Rule` cascade, warehouse-local-timezone `FEFO / FIFO Allocation`, atomic manual bin-to-bin moves, and Reason-Coded `lost_and_found` adjustments. Accessible with 100% mobile and desktop parity, Step 5 closes the core stock accounting foundation required to unlock Inbound receiving (Step 6), Outbound picking/shipping (Step 7), Blind cycle counts (Step 8), and Evaluator Sandbox/Analytics (Step 9).

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Transactional accuracy & concurrency safety** — `0` negative physical/transit balances, `0` `quantity_allocated > quantity_on_hand` violations, `0` double-allocations, and `0` non-zero ledger reconciliation drifts under concurrent worker contention (`spec.md` §6).
2. **Low-latency reads, writes, and allocation within `$0` serverless bounds** — `p95 ≤ 200 ms` stock balance & `Stock Ledger` browse/filter (up to 5,000 ledger rows), `p95 ≤ 250 ms` inventory writes, and `p95 ≤ 350 ms` `FEFO / FIFO Allocation` & putaway suggestion at `≥ 25 req/s` per instance and `99.5%` monthly availability (`spec.md` §6).
3. **Strict multi-tenant/role authorization & mobile/desktop layout stability** — Zero cross-tenant disclosure (`Not Found` hide-existence), server-side role re-verification across all 9 operational roles with `≤ 60 req/min` write rate limiting, and `CLS ≤ 0.1` with `≥ 44px` touch targets on mobile (`< 768px`) (`spec.md` §6, §6.1).

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| `System Administrator` | Configures, prioritizes, softly deactivates/reactivates, and deletes unused `Putaway Rule` entries (`US-01`) and browses stock/ledger (`US-06`) | No |
| `Warehouse Manager / Supervisor` | Posts Reason-Coded compensating `lost_and_found` adjustments (`US-02`) and audits stock/ledger (`US-06`) | No |
| `Picker / Storekeeper` | Executes manual bin-to-bin moves including unheld `allocated` stock (`US-03`), invokes `Bin <-> cart_user_<id>` and putaway commitment primitives (`US-05`), and browses stock/ledger (`US-06`) | No |
| `WMS Operator / Dispatcher` | Invokes `FEFO / FIFO Allocation` / release service primitives (`US-04`), previews allocation slices (`SCR-08`), invokes putaway suggestions/commitments (`US-05`), and browses stock/ledger (`US-06`) | No |
| `Receiver` & `Loader / Shipper` | Invokes `external_supplier -> Bin` & putaway suggestion (`Receiver`) and `cart_user_<id> -> shipped` (`Loader / Shipper`) primitives (`US-05`), and browses stock/ledger (`US-06`) | No |
| `Checker`, `Packer`, `Inventory Auditor` | Browses, filters, and searches live `Stock Quant` balances and `Stock Ledger` history (`US-06`) | No |
| `Tech Lead` (`Nazarii Lesniak`) | SAD approval, lock-order & cross-context boundary sign-off | Yes |
| `Security Lead` | Security review sign-off for multi-role write boundaries, immutable ledger, and write rate limiting (`spec.md` §6.1) | Yes |

## 2. Constraints

**Technical.**
- **Runtime & language:** Node.js `26.x`, TypeScript `7.0.2` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`), PNPM `>=10.0.0` (CI pinned to PNPM `12`).
- **Web framework & UI:** Next.js `16.5.0` App Router (Turbopack with `experimental.turbopackPluginRuntimeStrategy: "forceWorkerThreads"`, `typedRoutes: true`, `src/proxy.ts` entrypoint, no `use cache` on authenticated or `warehouse_id`-scoped reads), React `19.3.1`, Tailwind CSS `4.3.5`, `next-intl` `4.16.3` (`uk` default, `en`, `localePrefix: "always"`), `next-themes` `0.4.6`, `react-hook-form` + `@hookform/resolvers`, Zod `4.6.7`, `@tanstack/react-query`, `@radix-ui/*` primitives in `src/shared/ui/`.
- **Datastore & ORM:** PostgreSQL `18` (`postgres:18-alpine` local/CI via `pg` `8.23.1`; Neon Free PG 18 prod via `@neondatabase/serverless` `1.2.2` pooled WebSocket `Pool` + `ws` — `drizzle-orm/neon-http` banned by Biome), Drizzle ORM `0.45.4`, `drizzle-kit` `0.31.11`. Paired raw SQL migrations continue sequentially from `migrations/0021_<verb>_<entity>.{up,down}.sql`.
- **Quality & testing:** Biome `2.6.10` (`noImportCycles: "error"`, layer-specific `noRestrictedImports`, global block on `@/shared/db/schema/inventory` outside `src/modules/inventory/infrastructure/**` and `src/shared/db/**`), Vitest `4.1.12` (`unit` + `integration`), Playwright `1.65.2` (desktop + mobile Pixel 7 E2E).

**Organisational.**
- **Zero-budget ceiling (`$0/mo`):** Strictly within Vercel Free + Neon Free (1 GB storage, 100 CU-hrs/mo, 5-min scale-to-zero) + UploadThing Free; no external Redis, queues, or paid workers.
- **Delivery & sequence:** Solo owner/architect (`Nazarii Lesniak`); effort budget `<TBD by PM>` (tracked in §11). Step 5 (`inventory-ledger`, size `L`, route `full`) builds on shipped Steps 2–4 (`auth`, `warehouses`, `topology`, `catalog`) and exposes clean service boundaries for Steps 6–9 (`inbound`, `outbound`, `tasks`, `audit`, `sandbox`, `analytics`) without creating premature Step 6–8 tables (`spec.md` §3 Non-goals).

**Conventions.**
- Canonical contracts: `AGENTS.md`, `src/modules/AGENTS.md`, `src/shared/AGENTS.md`, `docs/design-system.md`, and foundational ADRs `docs/adr/0001`–`0003`.
- 4-layer Vertical Domain Monolith (`domain`, `application`, `infrastructure`, `presentation` + single public `index.ts` facade); thin routing-only `src/app/`.
- Mandatory lock hierarchy: `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`; deterministic `stock_quants` row-lock order (`ORDER BY location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC FOR UPDATE`); zero external HTTP calls inside `withTransaction()`.
- App-generated monotonic RFC 9562 UUIDv7 IDs (`generateUuidV7()`), non-abbreviated `snake_case` SQL / `camelCase` TS, typed `Result<TValue, AppError>` with `APP_ERROR_CODES`, why-only comments, Conventional Commits with scope, no `response.statusText` assumptions, and owner-approved `uk`/`en` UI microcopy.

**Regulatory / external.**
- **Data classification:** `internal` (`spec.md` §6.1) — warehouse stock balances, immutable ledger movements, putaway rules, and adjustment reason codes scoped per `warehouse_id`; references existing `Account Holder` identity without introducing new PII.
- **Access, tamper-resistance & abuse controls:** Active membership gate (hide-existence `Not Found` for non-members), server-side role re-verification across all 9 roles, append-only `Stock Ledger` (zero update/delete mutations), bounded cursor pagination (`≤ 100` rows/page), write rate limit (`≤ 60 req/min per (Account Holder, warehouse)` on external Step 5 writes), and formal security review required before ship (`spec.md` §6.1).

## 3. Context and scope

`inventory-ledger` operates as the sole stock accounting boundary inside the bilingual (`uk` default, `en`) multi-tenant WMS Web Application, maintaining live `Stock Quant` balances (`on-hand`, `allocated`, `expected`) on physical `Bin` and transit `cart_user_<id>` locations while appending immutable zero-sum `Stock Ledger` entries against system boundary endpoints (`external_supplier`, `shipped`, `lost_and_found`). Every mobile or desktop request terminates at the Next.js App Router server edge, where live session identity, active `warehouse_id` membership, and active role grants are re-verified before touching PostgreSQL or sibling domain facades.

<!-- brownfield: explorer scan at HEAD 3c49f28 (docs/architecture-map.md reflects_commit 645d1cb is stale post Steps 2-4; run /sdd:survey to refresh); auth, warehouses, topology, and catalog are shipped with migrations up to 0020 while src/modules/inventory is a stub barrel; warehouses/domain/roles.ts gates nav item "inventory" to 4 roles instead of all 9; topology updateBin and softFreeze lack occupancy/redirect hooks; catalog lacks SKU weight/dimension stock-capacity and Category putaway-rule checks. -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| `System Administrator` | Person | Creates, edits, prioritizes, softly deactivates/reactivates, and deletes unused `Putaway Rule` entries (`US-01`); browses stock and ledger (`US-06`) |
| `Warehouse Manager / Supervisor` | Person | Posts positive or negative Reason-Coded `lost_and_found` adjustments (`US-02`); browses stock and ledger (`US-06`) |
| `Picker / Storekeeper` | Person | Executes manual bin-to-bin moves including unheld `allocated` stock (`US-03`), triggers `Bin <-> cart_user_<id>` and putaway commitment primitives (`US-05`), and browses stock and ledger (`US-06`) |
| `WMS Operator / Dispatcher` | Person | Invokes `FEFO / FIFO Allocation` & release primitives (`US-04`), inspects read-only lot-order previews (`SCR-08`), invokes putaway suggestions/commitments (`US-05`), and browses stock and ledger (`US-06`) |
| `Receiver` & `Loader / Shipper` | Person | Invokes `external_supplier -> Bin` & putaway suggestion (`Receiver`) and `cart_user_<id> -> shipped` (`Loader / Shipper`) service primitives (`US-05`); browses stock and ledger (`US-06`) |
| `Checker`, `Packer`, `Inventory Auditor` | Person | Browses, filters, and searches live `Stock Quant` balances and `Stock Ledger` history (`US-06`) |
| `Primary PostgreSQL 18 Database` | SystemDb (managed Neon Free in prod; Docker PG 18 locally) | Persists `Stock Quant`, append-only `Stock Ledger`, `Putaway Rule`, write rate-limit logs, and sibling warehouse/topology/catalog tables |
| `Downstream WMS Workflows (Steps 6–9)` | System (internal planned modules) | `inbound`, `outbound`, `tasks`, `audit`, `sandbox`, and `analytics` consuming Step 5 allocation, putaway, and virtual-location posting primitives inside shared `withTransaction()` calls |
| `Third-party ERP / Redis / External Queue` | System (external) — **Deliberately excluded in v1** | None (`$0` hosting ceiling rules out external Redis/queues; internal `auth`, `warehouses`, `topology`, and `catalog` are sibling modules inside the WMS deployable shown at L2 in §5) |

**C4 Context (L1):**

```mermaid
C4Context
    title inventory-ledger — System Context

    Person(sys_admin, "System Administrator", "Configures Putaway Rules and browses stock and ledger")
    Person(supervisor, "Warehouse Manager / Supervisor", "Posts Reason-Coded lost_and_found adjustments and audits stock")
    Person(floor_operators, "Floor & Dispatch Operators", "Picker / Storekeeper, WMS Operator / Dispatcher, Receiver, Loader / Shipper")
    Person(auditors_packers, "Verification & Audit Roles", "Checker, Packer, and Inventory Auditor inspecting Stock Quant and Stock Ledger")

    System(wms_inventory, "WMS Web Application (inventory-ledger)", "Next.js 16 modular monolith owning Stock Quant, zero-sum Stock Ledger, Putaway Rules, and FEFO/FIFO Allocation")
    System(downstream_modules, "Planned Downstream Modules (Steps 6-9)", "Inbound, Outbound, Tasks, Audit, Sandbox, and Analytics invoking Step 5 service boundaries")
    SystemDb(postgres_db, "Primary PostgreSQL 18 Database", "Neon Free PG 18 (prod) / Docker PG 18 (local) storing stock balances, ledger, rules, and tenant state")

    Rel(sys_admin, wms_inventory, "Manages Putaway Rules and inspects stock/ledger", "HTTPS")
    Rel(supervisor, wms_inventory, "Posts Reason-Coded lost_and_found adjustments", "HTTPS")
    Rel(floor_operators, wms_inventory, "Executes manual moves, previews allocations, and invokes Step 5 primitives", "HTTPS")
    Rel(auditors_packers, wms_inventory, "Browses and filters Stock Quant balances and Stock Ledger", "HTTPS")
    Rel(downstream_modules, wms_inventory, "Invokes allocation, putaway, expected-stock, and virtual posting APIs", "In-process tx")
    Rel(wms_inventory, postgres_db, "Reads and atomically updates stock balances, ledger, and rules", "Pooled WebSocket / TCP SQL")
```

## 4. Solution strategy

**Target surfaces:** `["backend-service", "web-frontend"]` (declared in frontmatter; read downstream by `sequences`, `data-model`, `api`, `screens`, `tasks`, `plan-tests`, and `review`). Both surfaces deploy inside the existing Next.js `16.5.0` App Router modular monolith (`docs/adr/0001`, `docs/adr/0002`), delivering responsive mobile (`< 768px`) and desktop (`>= 1024px`) parity (`SCR-01`–`SCR-08` in `ux-flows.md`) alongside reusable backend transactional primitives (`US-04`, `US-05`).

**Top strategic choices (the seeds for ADRs):**

1. **Multi-surface delivery via Hybrid SSR, Server Actions, and focused Client Islands (`ADR-0001`)** — Render `SCR-01`, `SCR-02`, and `SCR-05` as `force-dynamic` React Server Components (zero `use cache` on `warehouse_id`-scoped reads) with URL-synced filter state, execute mutations via Zod-validated `"use server"` Server Actions, and isolate `SCR-03`/`SCR-04`/`SCR-06`/`SCR-07`/`SCR-08` forms/drawers/3-way barcode scanners in focused Client Islands composing `src/shared/ui/`—while unlocking the `inventory` navigation item for all 9 operational roles in `src/modules/warehouses/domain/roles.ts` (`AC-10`).
2. **Physical/Cart `stock_quants` + directed zero-sum `stock_ledger_entries` (`ADR-0002`)** — Store three non-negative counters (`quantity_on_hand`, `quantity_allocated`, `quantity_expected`) exclusively for physical `Bin` and transit `cart_user_<id>` locations in `stock_quants` (`CHECK >= 0` and `allocated <= on_hand` on `bin`), while appending single-row directed transfers (`from_location -> to_location`, `quantity > 0`, `from != to`) to `stock_ledger_entries`, keeping `external_supplier`, `shipped`, and `lost_and_found` strictly as signed ledger-aggregated boundary endpoints with zero `stock_quants` rows.
3. **Idempotent upsert, canonical row-lock order, and single earliest-receipt FIFO lineage (`ADR-0003`)** — Seed missing destination/cart `stock_quants` rows via `INSERT ... ON CONFLICT DO NOTHING` (backed by dual partial unique indexes for `batch_id IS NULL` vs `NOT NULL`), lock all participating rows in ascending canonical order (`ORDER BY location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC FOR UPDATE`) after `warehouses -> locations`, and track one `earliest_receipt_at` timestamp per `Stock Quant` (`LEAST` on merge, reset to `NULL` when `on_hand = 0`).
4. **Canonical SKU locking before pure-domain warehouse-local FEFO/FIFO selection (`ADR-0004`)** — Compute `warehouseLocalToday` from `warehouses.timezone`, lock eligible `Storage` `stock_quants` rows for the `SKU` in canonical `location_id` order to prevent AB-BA deadlocks with manual moves, and run pure-domain FEFO/FIFO sorting (`expiry_date` / `earliest_receipt_at`, tie-broken by `pick_sequence`, `canonical_address`, `quant.id`) across `all-or-nothing` and `partial` modes—sharing the exact same pure selector with `SCR-08`.
5. **Unified `putaway_rules` table with partial static-bin index and `Base UoM` capacity math (`ADR-0005`)** — Store static-bin primary-SKU bindings (`UNIQUE(warehouse_id, static_bin_id) WHERE rule_mode = 'static_primary_sku' AND is_active = true`) and dynamic `Storage` rules in one `putaway_rules` table, evaluate Tier 1–4 placement strictly in `Base UoM` metric weight (`on-hand + expected + incoming`) and per-unit dimensions, and block hard deletion once referenced by `expected_commitments` or `stock_ledger_entries.putaway_rule_id`.
6. **Explicit `expected_commitments` + synchronous `Soft Freeze` IoC redirection (`ADR-0006`)** — Track active/unplaced/consumed/released expected commitments in `expected_commitments` synced with `stock_quants.quantity_expected`, and wire `InventoryFreezeRedirectPort` into `topology` (`softFreezeBin` and `applyAutomaticShortPickFreeze`) so `Soft Freeze` atomically re-runs Tier 1–4 putaway inside `tx` or flags `is_unplaced = true` when no fallback `Bin` fits.
7. **Transactional IoC ports across `topology`, `catalog`, and `outbound` (`ADR-0007`)** — Wire and extend `BinOccupancyPort` (`topology` `updateBin` mode-flip and capacity-tightening guards, `AC-12a`) and `CatalogUsagePort` (`catalog` `SKU Category` rule-reference and `SKU` weight/dimension capacity guards, `AC-12b`), and expose `ReservationRelocationPort` (no-op in Step 5, live in Step 7 `outbound`, `AC-12c` & `spec.md` §8 OQ-2).
8. **PostgreSQL sliding-window external write rate limiting & keyset cursor pagination (`ADR-0008`)** — Gate external Step 5 writes at `≤ 60 req/min per (Account Holder, warehouse)` via `inventory_write_rate_limit_events` + `pg_advisory_xact_lock` (never throttling internal Step 6–9 primitives), and serve `SCR-01`/`SCR-02` via keyset cursor pagination (`≤ 100` rows/page).

Each tactical decision in §5–§8 traces directly to these pillars.

## 5. Building block view

`inventory-ledger` adheres to the repository's Biome-enforced **4-layer Vertical Domain Monolith** (`docs/adr/0002`, `src/modules/AGENTS.md`): thin routing-only Next.js pages under `src/app/[locale]/w/[warehouseId]/inventory/` (`SCR-01`, `SCR-02`, `SCR-05` + modal/drawer islands `SCR-03`, `SCR-04`, `SCR-06`, `SCR-07`, `SCR-08`) delegate strictly through the dual-tier public facade `src/modules/inventory/index.ts` (`ADR-0009`), while `src/instrumentation.ts` registers live `inventory` IoC adapters on server cold start (`registerInventoryCrossModuleProviders()`). Inside `src/modules/inventory/`, `domain/` holds pure TypeScript entities, `Base UoM` capacity calculators, four-tier putaway cascade, FEFO/FIFO slice selector, canonical lock-key comparator, and `INVENTORY_ERROR_REASONS`; `application/` orchestrates transactional use cases returning `Result<TValue, AppError>`, defines `InventoryAppPorts` and `ReservationRelocationPort`, and separates external rate-limited UI APIs from trusted Step 6–9 `*InTx` primitives; `infrastructure/` owns Drizzle repositories (`stock_quants`, `stock_ledger_entries`, `putaway_rules`, `expected_commitments`, `inventory_write_rate_limit_events`), live `BinOccupancyPort` / `InventoryFreezeRedirectPort` / `CatalogUsagePort` adapters, and is the sole module permitted by `biome.json` to import `@/shared/db/schema/inventory`; and `presentation/` holds Zod schemas, `"use server"` Server Actions, `next-intl` error mapping, and responsive Client Islands composing `src/shared/ui/`. Three targeted sibling updates unlock full `AC-10` / `AC-12` integration: `warehouses/domain/roles.ts` (`inventory` nav for all 9 roles), `topology` (`updateBin` occupancy guard + `Soft Freeze` redirect hook), and `catalog` (`SKU Category` putaway-rule check + `SKU` weight/dimension stock-capacity guard).

**Internal decomposition:**

```text
src/
├── instrumentation.ts                        # Cold-start registration of live inventory IoC providers (ADR-0009)
├── app/[locale]/w/[warehouseId]/inventory/
│   ├── page.tsx                              # SCR-01 Stock Quant & Zero-Sum Reconciliation (force-dynamic RSC)
│   ├── loading.tsx                           # Layout-matched PageSkeleton (CLS <= 0.1)
│   ├── ledger/
│   │   ├── page.tsx                          # SCR-02 Stock Ledger History (force-dynamic RSC, keyset cursor)
│   │   └── loading.tsx
│   └── putaway-rules/
│       ├── page.tsx                          # SCR-05 Putaway Rules Directory (force-dynamic RSC)
│       └── loading.tsx
├── modules/
│   ├── warehouses/domain/roles.ts            # Unlock inventory nav for all 9 operational roles (AC-10)
│   ├── topology/                             # Extended updateBin occupancy guard + Soft Freeze redirect IoC hook
│   ├── catalog/                              # Extended Category rule-ref + SKU metric-capacity IoC checks
│   └── inventory/
│       ├── index.ts                          # Single public facade (UI/action API + Step 6-9 in-tx primitives)
│       ├── service.ts                        # Wires default Drizzle/IoC ports + registers topology/catalog adapters
│       ├── domain/                           # Pure TS: lock keys, FIFO lineage, FEFO/FIFO selector, 4-tier putaway, capacity math, reasons
│       ├── application/                      # Use cases (rules, lost_and_found, manual moves, FEFO/FIFO, putaway/expected, virtual postings, queries) + ports
│       ├── infrastructure/                   # Drizzle repos (sole owner of @/shared/db/schema/inventory) + rate limit + topology/catalog adapters
│       └── presentation/                     # Zod schemas, Server Actions, error mapping, SCR-01..SCR-08 Client Islands
└── shared/db/schema/inventory.ts             # Drizzle schema synced with migrations/0021..0025
```

**C4 Container (L2):**

```mermaid
C4Container
    title inventory-ledger — Containers

    Person(warehouse_member, "Warehouse Member (9 Roles)", "Accesses Inventory, Stock Ledger, Putaway Rules, and role-gated actions over HTTPS")

    Container_Boundary(wms_app, "WMS Next.js 16 Monolith") {
        Container(web_ui, "Inventory Web Frontend", "Next.js 16.5 App Router RSC + React 19 Client Islands", "Renders SCR-01..SCR-08 in uk/en across mobile and desktop and consumes Server Actions")
        Container(inventory_service, "Inventory Backend Module", "TypeScript 7.0 4-Layer Domain Module (src/modules/inventory)", "Sole owner of Stock Quant, zero-sum Stock Ledger, Putaway Rules, FEFO/FIFO, expected commitments, and Step 6-9 tx primitives")
        Container(auth_warehouses, "Auth & Warehouses Modules", "src/modules/auth & warehouses", "Verifies Better Auth session, warehouse membership, active role, timezone, and lockWarehouseForUpdate")
        Container(topology_catalog, "Topology & Catalog Modules", "src/modules/topology & catalog", "Manages Zones/Bins/Soft Freeze (BinOccupancyPort, FreezeRedirect) and SKUs/Packaging/Batches (CatalogUsagePort)")
        Container(downstream_modules, "Planned Step 6-9 Modules", "inbound, outbound, tasks, audit, sandbox, analytics", "Consumes FEFO/FIFO, putaway, expected, and virtual-location tx primitives and wires ReservationRelocationPort")
    }

    ContainerDb(postgres_db, "Primary PostgreSQL 18 Database", "PostgreSQL 18 (pg / Neon WebSocket Pool)", "Persists stock_quants, stock_ledger_entries, putaway_rules, expected_commitments, rate limits, and sibling tables")

    Rel(warehouse_member, web_ui, "Browses balances/ledger and submits moves, adjustments, and rules", "HTTPS")
    Rel(web_ui, inventory_service, "Calls SSR queries and Server Actions via public index.ts facade", "In-process RSC / Server Actions")
    Rel(downstream_modules, inventory_service, "Invokes allocation, putaway, expected, and virtual-location primitives", "In-process tx")
    Rel(inventory_service, auth_warehouses, "Verifies session, membership, active role, timezone, and warehouse lock", "Facade index.ts / tx")
    Rel(inventory_service, topology_catalog, "Reads/locks Bins, Zones, SKUs, Packaging, Batches and registers IoC hooks", "Facade index.ts / IoC tx")
    Rel(inventory_service, postgres_db, "Reads and atomically updates inventory tables with canonical FOR UPDATE locks", "Drizzle ORM / WebSocket Pool")
```

## 6. Runtime view

**Critical flow 1: Manual bin-to-bin stock move with FIFO lineage & allocated relocation (`US-03`, `AC-05`, `AC-06`, `AC-12c`)**

```mermaid
sequenceDiagram
    actor Picker as Picker / Storekeeper
    participant Web as Inventory Web Frontend
    participant Inv as Inventory Backend Module
    participant AuthWh as Auth & Warehouses Modules
    participant TopoCat as Topology & Catalog Modules
    participant Downstream as Planned Step 6-9 Modules
    participant DB as Primary PostgreSQL 18 Database

    Picker->>Web: Submit source Bin, SKU, Batch, Quality Status, qty, destination Bin
    Web->>Inv: Execute manual bin-to-bin move action
    Inv->>AuthWh: Verify session, active warehouse membership, and Picker role
    alt Membership missing or stale role
        AuthWh-->>Inv: Not Found or Forbidden
        Inv-->>Web: Mapped error result
        Web-->>Picker: Plain-language access denial
    else Authorized Picker
        Inv->>DB: Consume write rate-limit token (<= 60/min)
        alt Rate limit exceeded
            DB-->>Inv: Retry-after seconds
            Inv-->>Web: Rate-limited error
            Web-->>Picker: Retry-after warning
        else Allowed
            Inv->>DB: Begin interactive transaction
            Inv->>TopoCat: Read and lock source/destination Bins, Zones, SKU, Packaging, Batch
            Inv->>DB: Upsert destination Stock Quant and lock source+destination in canonical order FOR UPDATE
            Inv->>Inv: Validate active/unfrozen Bins, Zone rules, static-bin rule, Batch Hold, and Base-UoM capacity
            alt Invariant or capacity check fails
                Inv->>DB: Rollback transaction
                Inv-->>Web: Typed conflict or validation error
                Web-->>Picker: Plain-language invariant explanation
            else Valid move
                Inv->>DB: Move Available first then unheld allocated, merge earliest_receipt_at, append zero-sum Stock Ledger row
                opt Moved allocated portion > 0
                    Inv->>Downstream: Invoke ReservationRelocationPort inside tx
                end
                Inv->>DB: Commit transaction
                Inv-->>Web: Updated source and destination balances
                Web-->>Picker: Refresh stock view and show confirmation
            end
        end
    end
```

**Critical flow 2: Warehouse-local FEFO / FIFO Allocation (`US-04`, `AC-07`, `AC-08`)**

```mermaid
sequenceDiagram
    actor Caller as WMS Operator / Outbound Workflow
    participant Inv as Inventory Backend Module
    participant AuthWh as Auth & Warehouses Modules
    participant DB as Primary PostgreSQL 18 Database

    Caller->>Inv: Request FEFO / FIFO allocation (SKU, qty, mode)
    Inv->>AuthWh: Verify warehouse membership, WMS Operator or workflow authority, and warehouse timezone
    Inv->>DB: Begin interactive transaction and resolve warehouseLocalToday
    Inv->>DB: Lock eligible active unfrozen Storage Stock Quants for SKU in canonical location order FOR UPDATE
    Inv->>Inv: Filter unheld non-expired lots and sort FEFO/FIFO by pick_sequence and canonical address
    alt All-or-nothing mode and eligible stock < requested qty
        Inv->>DB: Rollback transaction
        Inv-->>Caller: Insufficient stock error with exact shortfall
    else Full match or partial mode
        Inv->>DB: Increment quantity_allocated on selected Stock Quant slices and commit
        Inv-->>Caller: Return allocated slices and remaining shortfall (0 if full)
    end
```

**Critical flow 3: Atomic Soft Freeze expected-stock redirection (`US-05`, `AC-09`, `AC-12`)**

```mermaid
sequenceDiagram
    actor Supervisor as Warehouse Manager / Supervisor
    participant TopoCat as Topology & Catalog Modules
    participant Inv as Inventory Backend Module
    participant DB as Primary PostgreSQL 18 Database

    Supervisor->>TopoCat: Place Soft Freeze on active Bin with Reason Code
    TopoCat->>DB: Begin interactive transaction, lock Bin FOR UPDATE, set is_frozen = true, append bin_freeze_events
    TopoCat->>Inv: Invoke InventoryFreezeRedirectPort inside tx for frozen Bin
    Inv->>DB: Lock active expected_commitments and frozen Bin Stock Quants in canonical order
    alt No active expected stock on frozen Bin
        Inv-->>TopoCat: No-op redirect result
    else Active expected commitments exist
        Inv->>Inv: Re-run four-tier capacity-aware Putaway cascade for each commitment
        alt Eligible fallback Bin found
            Inv->>DB: Move expected balance and update expected_commitments to fallback Bin
        else No eligible fallback Bin fits
            Inv->>DB: Retain expected on frozen Bin with is_unplaced = true exception flag
        end
        Inv-->>TopoCat: Redirect summary (moved or unplaced)
    end
    TopoCat->>DB: Commit transaction
    TopoCat-->>Supervisor: Confirm Soft Freeze and expected redirect status
```

### US-01: Configure Putaway Rules and static-bin bindings (`SCR-05`, `SCR-06`, `SCR-07`)

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated System Administrator in active warehouse (SCR-05, SCR-06, SCR-07)
    U->>UI: Submit Putaway Rule create/edit (SCR-06) or lifecycle action (SCR-07)
    UI->>S: Execute Putaway Rule mutation
    S->>D: Verify active membership, System Administrator role, and write rate limit
    alt Membership missing, stale non-admin role, or rate limit exceeded
        D-->>S: Denial or retry-after
        S-->>UI: Typed authorization or rate-limit error
        UI-->>U: Plain-language access denial or retry-after warning
    else Authorized System Administrator
        S->>D: Validate Bin/Zone/SKU/Category state, static-bin uniqueness, or rule reference count
        alt Validation fails or hard delete is referenced by expected/ledger records
            D-->>S: Constraint conflict or reference found
            S-->>UI: Typed validation or reference-lock error
            UI-->>U: Explain failed rule or suggest soft deactivation
        else Valid rule or unreferenced delete
            S->>D: Write Putaway Rule create, update, active toggle, or hard delete
            Note over S,D: persists putaway_rules (informs data-model indexes)
            D-->>S: Ack
            S-->>UI: Updated Putaway Rule summary
            UI-->>U: Refresh SCR-05 directory and show confirmation
        end
    end
    Note over U,S: Postcondition: Active Putaway Rules apply to future putaway suggestions without altering Bin topology
```

### US-02: Post Reason-Coded inventory adjustments via `lost_and_found` (`SCR-01`, `SCR-04`)

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated Warehouse Manager / Supervisor in active warehouse (SCR-01, SCR-04)
    U->>UI: Submit Bin, SKU, optional Batch, Quality Status, integer delta, and Reason Code (SCR-04)
    UI->>S: Execute lost_and_found adjustment
    S->>D: Verify active membership, Supervisor role, and write rate limit
    alt Membership missing, stale role, or rate limit exceeded
        D-->>S: Denial or retry-after
        S-->>UI: Typed authorization or rate-limit error
        UI-->>U: Plain-language access denial or retry-after warning
    else Authorized Supervisor
        S->>D: Begin interactive tx, lock Bin, and upsert/lock Stock Quant FOR UPDATE
        S->>S: Validate active unfrozen physical Bin, SKU/Batch, Reason Code, Quarantine rule, and on-hand >= allocated
        alt Domain invariant or validation fails
            S->>D: Rollback transaction
            D-->>S: Rollback ack
            S-->>UI: Typed invariant or validation error
            UI-->>U: Plain-language invariant explanation in SCR-04
        else Valid adjustment
            S->>D: Update physical Bin Stock Quant, init earliest_receipt_at if zero, append zero-sum lost_and_found Stock Ledger pair, commit
            Note over S,D: persists stock_quants and stock_ledger_entries (informs data-model indexes)
            D-->>S: Commit ack and updated balance
            S-->>UI: Updated Stock Quant balance
            UI-->>U: Return to SCR-01 and confirm adjustment
        end
    end
    Note over U,S: Postcondition: Physical Stock Quant and zero-sum lost_and_found ledger pair remain reconciled
```

### US-04 (UI preview): Preview FEFO / FIFO Lot-Order (`SCR-08`)

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated warehouse member opens SCR-08 from SCR-01 (read-only Step 5 preview)
    U->>UI: Select SKU, positive integer Base UoM qty, and mode (all-or-nothing or partial) in SCR-08
    UI->>S: Request read-only FEFO / FIFO lot-order simulation
    S->>D: Verify active warehouse membership
    alt Membership missing
        D-->>S: Not Found
        S-->>UI: Hide-existence Not Found
        UI-->>U: Render Not Found with zero disclosure
    else Active member
        S->>D: Read warehouse timezone, SKU flags, Storage Stock Quants, Bins, and Batch statuses
        D-->>S: Warehouse-scoped lot and Bin snapshot
        alt Invalid quantity or inactive SKU
            S-->>UI: Typed validation error
            UI-->>U: Inline validation error in SCR-08
        else Valid SKU and quantity
            S->>S: Compute warehouseLocalToday, filter expired/held/frozen/non-good lots, sort FEFO/FIFO + pick_sequence + Bin
            alt All-or-nothing mode and eligible stock < requested qty
                S-->>UI: Would-block shortfall and excluded-lot reasons
                UI-->>U: Display shortfall and excluded reasons in SCR-08
            else Full match or partial mode
                S-->>UI: Ordered (Bin, SKU, Batch, Quality Status, qty) slices, shortfall, and excluded reasons
                UI-->>U: Display simulation slices in SCR-08 (zero mutations)
            end
        end
    end
    Note over U,S: Postcondition: Zero Stock Quant or Stock Ledger mutations occur when closing SCR-08 back to SCR-01
```

### US-05 (backend): Four-tier Putaway Suggestion and Expected Commitment lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant C as <client>
    participant S as <service>
    participant D as <data-store>

    Note over C,S: Precondition: Authorized Receiver, Picker, Operator, or Step 6 workflow invokes putaway or expected boundary
    C->>S: Request putaway suggestion, expected commit, or expected release
    S->>D: Verify active warehouse membership and role or workflow authority
    alt Membership missing or unauthorized role
        D-->>S: Denial
        S-->>C: Typed Not Found or Forbidden error
    else Authorized caller
        S->>D: Begin interactive tx and read SKU, Batch, Putaway Rules, Bins, and Stock Quants
        alt Suggest and commit expected stock
            S->>S: Run 4-tier cascade (Quarantine, static Bin, dynamic Putaway Rule, dynamic Storage) with Base-UoM capacity checks
            alt No eligible active unfrozen Bin fits
                S->>D: Rollback transaction
                D-->>S: Rollback ack
                S-->>C: Typed no-eligible-bin or capacity conflict
            else Target Bin selected
                S->>D: Lock Bin and Stock Quant FOR UPDATE, increment quantity_expected, write expected_commitments, commit
                Note over S,D: persists stock_quants and expected_commitments (informs data-model indexes)
                D-->>S: Commit ack
                S-->>C: Target Bin and expected commitment reference
            end
        else Release expected commitment
            S->>D: Lock commitment and Stock Quant FOR UPDATE, decrement quantity_expected, mark released, commit
            Note over S,D: persists stock_quants and expected_commitments (informs data-model indexes)
            D-->>S: Commit ack
            S-->>C: Released expected commitment confirmation
        end
    end
    Note over C,S: Postcondition: Expected commitments reflect atomic capacity reservations or clean release
```

### US-05 (backend): Virtual-location posting primitives (`external_supplier`, `cart_user_<id>`, `shipped`)

```mermaid
sequenceDiagram
    autonumber
    participant C as <client>
    participant S as <service>
    participant D as <data-store>

    Note over C,S: Precondition: Step 6/7 workflow or actor invokes receipt, cart pick/putback, or dispatch primitive
    C->>S: Invoke virtual-location posting (supplier-to-Bin, Bin-to/from-cart, or cart-to-shipped)
    S->>D: Verify active warehouse membership and role (Receiver, Picker, or Loader)
    alt Membership missing or wrong operational role
        D-->>S: Denial
        S-->>C: Typed Not Found or Forbidden error
    else Authorized role
        S->>D: Begin interactive tx and lock Bin and/or cart Stock Quants in canonical order FOR UPDATE
        S->>S: Validate unfrozen Bin, Quarantine, Batch Hold, Base-UoM capacity, and non-negative balances
        alt Invariant, capacity, or balance check fails
            S->>D: Rollback transaction
            D-->>S: Rollback ack
            S-->>C: Typed conflict, freeze, or insufficient stock error
        else Valid posting
            S->>D: Update Bin and/or cart Stock Quants (FIFO lineage), consume optional expected, append zero-sum Stock Ledger, commit
            Note over S,D: persists stock_quants, stock_ledger_entries, and expected_commitments (informs data-model indexes)
            D-->>S: Commit ack
            S-->>C: Updated physical/cart Stock Quant and Stock Ledger entry id
        end
    end
    Note over C,S: Postcondition: Boundary endpoints external_supplier and shipped remain ledger-only with zero-sum balance
```

### US-06: Inspect live Stock Quant balances, zero-sum reconciliation, and Stock Ledger history (`SCR-01`, `SCR-02`)

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated Account Holder navigates to Inventory Stock (SCR-01) or Stock Ledger (SCR-02)
    U->>UI: Open SCR-01 or SCR-02 and apply search, filters, or cursor pagination
    UI->>S: Request Stock Quant balances with reconciliation OR Stock Ledger history
    S->>D: Verify active warehouse membership (any of 9 operational roles)
    alt Membership missing
        D-->>S: Not Found
        S-->>UI: Hide-existence Not Found
        UI-->>U: Render Not Found with zero warehouse disclosure
    else Active warehouse member
        S->>D: Query warehouse-scoped Stock Quants + reconciliation totals OR Stock Ledger entries (cursor <= 100 rows)
        D-->>S: Paginated rows, boundary offsets, and unplaced flags
        alt Matching records found
            S-->>UI: Localized Stock Quant / Stock Ledger page and zero-sum totals
            UI-->>U: Render SCR-01 or SCR-02 table with reconciliation and next cursor
        else No matching records
            S-->>UI: Empty page and zero-sum totals
            UI-->>U: Render empty state with filter-reset action
        end
    end
    Note over U,S: Postcondition: Warehouse-scoped read completes with zero-sum parity and <= 100 rows per page
```

### Cross-cutting: Topology and Catalog occupancy and usage guards (`AC-12a`, `AC-12b`)

```mermaid
sequenceDiagram
    autonumber
    participant C as <client>
    participant S as <service>
    participant D as <data-store>

    Note over C,S: Precondition: Topology or Catalog mutation starts an interactive tx (Bin edit/delete or SKU/Category/Batch edit/delete)
    C->>S: Invoke in-tx BinOccupancyPort or CatalogUsagePort guard check
    S->>D: Inspect Stock Quants (on-hand, allocated, expected), Stock Ledger, Putaway Rules, and physical Bin limits
    D-->>S: Usage references and current physical Bin load snapshot
    alt Reference exists, Bin load exceeds proposed capacity, or SKU weight/dimension change overflows physical/frozen Bin
        S-->>C: Typed occupancy or usage conflict block
        C->>D: Rollback Topology or Catalog transaction
    else Safe to proceed with zero conflicting load or references
        S-->>C: Allow guard ack
        C->>D: Commit Topology or Catalog mutation
    end
    Note over C,S: Postcondition: Topology and Catalog changes never orphan Stock Quants, Putaway Rules, or capacity limits
```

**Runtime view coverage (`US-01`..`US-06` and `AC-01`..`AC-13`):**

| Spec item | Covered by §6 flow(s) | Notes / error branches |
|---|---|---|
| `US-01` (`AC-01`, `AC-02`) | `US-01: Configure Putaway Rules and static-bin bindings` | Static vs dynamic validation, reference-lock delete block, `SCR-05`–`SCR-07` |
| `US-02` (`AC-03`, `AC-04`) | `US-02: Post Reason-Coded inventory adjustments via lost_and_found` | Active unfrozen physical Bin, Quarantine check, `on-hand >= allocated`, `SCR-01`→`SCR-04` |
| `US-03` (`AC-05`, `AC-06`) | `Critical flow 1: Manual bin-to-bin stock move` | Available first, unheld `allocated`, FIFO lineage, Zone/static/capacity checks |
| `US-04` (`AC-07`, `AC-08`) | `Critical flow 2: Warehouse-local FEFO / FIFO Allocation` + `US-04 (UI preview)` | Backend execute/release + read-only `SCR-08` preview, all-or-nothing vs partial |
| `US-05` (`AC-09`) | `US-05 (backend): Four-tier Putaway Suggestion` + `Critical flow 3: Atomic Soft Freeze` | 4-tier capacity cascade, atomic `expected` commit/release, `Soft Freeze` redirect + `is_unplaced` |
| `US-05` (`AC-13`) | `US-05 (backend): Virtual-location posting primitives` | `external_supplier -> Bin`, `Bin <-> cart_user_<id>`, `cart_user_<id> -> shipped` |
| `US-06` (`AC-10`) | `US-06: Inspect live Stock Quant balances, zero-sum reconciliation, and Stock Ledger` | `SCR-01` & `SCR-02`, cursor `<= 100` rows/page, boundary offsets, empty state |
| `AC-11` (AuthZ/AuthN) | Membership & role `alt` branches in all `US-01`..`US-06` flows | Hide-existence `Not Found` + server-side active role re-verification |
| `AC-12` (Cross-context) | `Cross-cutting: Topology and Catalog guards` + `Critical flow 3` + `Critical flow 1` | `AC-12(a)` `BinOccupancyPort`, `AC-12(b)` `CatalogUsagePort`, `Soft Freeze` hook, `AC-12(c)` relocation |

> **Runtime notes for `data-model`:** All Step 5 flows run synchronously inside interactive PostgreSQL transactions (no `<message-bus>` or async retry/DLQ needed). Persist notes above flag four primary indexed write tables: `putaway_rules`, `stock_quants`, `stock_ledger_entries`, and `expected_commitments`.

## 7. Deployment view

`inventory-ledger` deploys inside the existing Vercel Free Next.js `16.5.0` App Router serverless runtime (`src/instrumentation.ts` running cold-start IoC provider registration per Node instance) backed by Neon Free PostgreSQL `18` (`@neondatabase/serverless` WebSocket `Pool`, 1 GB storage cap, 100 CU-hrs/month, 5-minute scale-to-zero) with zero extra services, queues, or external caches under the `$0/mo` ceiling (`docs/adr/0001`). Local development and CI run identically against Docker `postgres:18-alpine` via `pg.Pool`.

**Monitoring:**
- Structured JSON audit logs (`module: "inventory"`, `operation`, `warehouseId`, `actorUserId`, `durationMs`, `outcome`) emitted at every public `src/modules/inventory/service.ts` entrypoint.
- Latency & integrity alerts aligned with `spec.md` §6: `p95 > 200 ms` on stock/ledger reads, `p95 > 250 ms` on inventory writes, `p95 > 350 ms` on `FEFO / FIFO Allocation` & putaway suggestions, any non-zero zero-sum ledger reconciliation delta (`!= 0`), or Neon WebSocket pool saturation.
- Boundary timing spans via `durationMs` and typed `Result<TValue, AppError>` outcome codes.

**Scaling thresholds:**
- Operates comfortably in unpartitioned tables within Free-tier warehouse quotas (`100` active `Bin`s Custom / `200` Sandbox, `200` active `SKU`s Custom / `500` Sandbox) and up to `~100,000` `stock_ledger_entries` rows per warehouse (within Neon Free 1 GB).
- Above `1,000,000` ledger rows or multi-tenant growth beyond Free-tier ceilings, range-partition `stock_ledger_entries` by `(warehouse_id, created_at)` quarter/year and upgrade to dedicated pooled PostgreSQL compute without altering domain contracts.

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Logging | Structured JSON audit logs (`module="inventory"`, `operation`, `warehouseId`, `actorUserId`, `durationMs`, `outcome`) on every public facade call | `src/modules/inventory/service.ts` (matches `topology` / `catalog`) |
| Authentication & Authorization | Live Better Auth session + `warehouses.requireWarehouseContext` (hide-existence `Not Found` for non-members) + server-side `activeRole` re-verification across all 9 operational roles (`AC-11`) + authorized workflow check on `*InTx` primitives | `src/modules/auth`, `src/modules/warehouses`, `src/modules/inventory/application/` (`ADR-0009`) |
| Error handling | Pure-domain `INVENTORY_ERROR_REASONS` + typed `Result<TValue, AppError>` (`INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`) mapped to localized `uk`/`en` messages in `presentation/` without leaking raw SQL or stack traces | `src/shared/errors/index.ts`, `src/modules/inventory/presentation/error-mapping.ts` |
| ID strategy | App-generated monotonic RFC 9562 UUIDv7 (`generateUuidV7()` / `isValidUuid()`) before `INSERT` | `src/shared/ids/index.ts`, `docs/adr/0003` |
| Internationalisation & Timezone | Bilingual `uk` (default) and `en` via `next-intl` (`messages/uk.json`, `messages/en.json`), `tabular-nums` counters, owner-approved UI microcopy, and `warehouses.timezone` local calendar date for FEFO expiry (`AC-07`) | `src/shared/i18n/`, `docs/design-system.md`, `ADR-0004` |
| Observability & Reconciliation | Operation-level `durationMs` telemetry (`p95 <= 200 / 250 / 350 ms`) + SQL zero-sum reconciliation summary (`physical + cart on-hand == net ledger boundary inflows - outflows`) | `src/modules/inventory/service.ts`, `SCR-01` (`AC-10`) |
| Rate limiting | PostgreSQL sliding-window event log (`<= 60 req/min per (Account Holder, warehouse)`) on external Step 5 writes only (internal batch `*InTx` primitives unthrottled) | `ADR-0008` (`inventory_write_rate_limit_events`) |
| Transaction & Cache discipline | Zero `use cache` on `warehouse_id` reads; zero external HTTP calls inside `withTransaction()`; lock hierarchy `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`; canonical ascending `FOR UPDATE` order | `AGENTS.md`, `src/modules/AGENTS.md`, `docs/adr/0003`, `ADR-0003` |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Deliver Inventory Ledger via Multi-Surface Hybrid SSR, Server Actions, and Focused Client Islands | Accepted | §4 |
| 0002 | Model Stock Quants for Physical/Cart Locations and Directed Zero-Sum Ledger Entries | Accepted | §4 |
| 0003 | Serialize Stock Quant Mutations via Idempotent Upsert, Canonical Row-Lock Order, and Single Earliest-Receipt FIFO Lineage | Accepted | §4 |
| 0004 | Lock Eligible SKU Stock Quants in Canonical Order Before Pure-Domain Warehouse-Local FEFO/FIFO Selection | Accepted | §4 |
| 0005 | Store Static-Bin Bindings and Dynamic Rules in One Putaway Rules Table with Base-UoM Capacity Math | Accepted | §4 |
| 0006 | Track Expected Putaway Commitments Explicitly and Redirect Atomically on Soft Freeze via IoC Hook | Accepted | §4 |
| 0007 | Enforce Cross-Context Locks and Reservation Relocation via Transactional IoC Ports | Accepted | §4 |
| 0008 | Enforce Sliding-Window Write Rate Limiting in PostgreSQL and Keyset Cursor Pagination | Accepted | §4 |
| 0009 | Expose Dual-Tier Inventory Facade (External UI Actions + In-Transaction Step 6-9 Primitives) with Cold-Start IoC Registration | Accepted | §5 |

ADR files live under `docs/features/inventory-ledger/adr/NNNN-<title>.md`.

## 10. Quality requirements

Each top-3 goal from §1 expanded into a verifiable scenario using exact `spec.md` §6 and §6.1 targets:

**QG-1. Transactional accuracy & concurrency safety**
- **When:** Multiple workers concurrently execute manual bin-to-bin moves (`US-03`), `lost_and_found` adjustments (`US-02`), `FEFO / FIFO Allocation` (`US-04`), putaway commitments/`Soft Freeze` redirects (`US-05`), and virtual-location transfers (`AC-13`) on overlapping `Bin` and `SKU` rows inside the same warehouse.
- **Then:** The engine maintains `0` negative physical/transit balances, `0` `allocated > on-hand` violations, `0` double-allocations, `0` deadlocks, and `0` non-zero ledger reconciliation drifts under concurrent contention (`spec.md` §6).
- **How verify:** Parallel `Promise.all` Vitest integration concurrency suite against real Docker `postgres:18-alpine` (`pnpm test:integration`) asserting SQL `CHECK` integrity, deterministic `FEFO / FIFO` slice totals, and exact zero-sum reconciliation (`physical + cart on-hand == net boundary inflows - outflows`).

**QG-2. Low-latency reads, writes, and allocation within `$0` serverless bounds**
- **When:** An active member queries `Stock Quant` balances or `Stock Ledger` history (up to `5,000` ledger rows with `≤ 100` rows/page cursor pagination), executes manual moves / `lost_and_found` adjustments / putaway reservations, or invokes `FEFO / FIFO Allocation` and four-tier putaway suggestions under sustained load on Vercel Free + Neon Free PostgreSQL 18.
- **Then:** Browse/filter queries complete at `p95 ≤ 200 ms`, inventory writes complete at `p95 ≤ 250 ms`, `FEFO / FIFO Allocation` and putaway suggestions complete at `p95 ≤ 350 ms`, instance throughput reaches `≥ 25 req/s per instance`, and monthly hosted availability stays at `99.5%` (`spec.md` §6).
- **How verify:** Structured `durationMs` handler telemetry p95 check + Vitest integration/smoke load test (`≥ 25 req/s` against local PostgreSQL 18 / Next.js instance) + monthly synthetic `/api/health` uptime monitoring over the Vercel + Neon deployment.

**QG-3. Strict multi-tenant/role authorization & mobile/desktop layout stability**
- **When:** Non-members probe another warehouse's stock or ledger, members switch roles in `Role Switcher` and submit stale-tab mutations or exceed `60 write requests per minute per (Account Holder, warehouse)`, or floor workers operate `SCR-01`–`SCR-08` on mobile (`< 768px`) and desktop (`>= 1024px`) viewports in `uk` or `en`.
- **Then:** Non-members receive hide-existence `Not Found` (`0` data disclosure), stale-role mutations fail with `FORBIDDEN`, external Step 5 writes enforce `≤ 60 write requests per minute per (Account Holder, warehouse)` without throttling internal batch primitives, and UI views hold `CLS ≤ 0.1` with interactive touch targets `≥ 44px` on mobile (`< 768px`) (`spec.md` §6, §6.1).
- **How verify:** Server Action & integration authorization/rate-limit tests (`61st` external write blocked, internal `*InTx` batch unthrottled) + Playwright `1.65+` desktop & mobile (`Pixel 7`) E2E checks asserting `CLS ≤ 0.1` and bounding-box target sizes `≥ 44px`.

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| `docs/architecture-map.md` is stale (`reflects_commit: 645d1cb` predates Steps 2–4) and brownfield sibling gaps exist in `warehouses/domain/roles.ts` (4-role nav limit), `topology` (`updateBin` & `Soft Freeze` redirect hooks), and `catalog` (`SKU` weight/dim stock-capacity & `SKU Category` rule checks) | Medium | Include the three targeted sibling updates inside `inventory-ledger` `sdd:tasks` (`ADR-0001`, `ADR-0006`, `ADR-0007`) and run `/sdd:survey` to refresh `docs/architecture-map.md` | Tech Lead (`Nazarii Lesniak`) |
| Cold-started Vercel serverless Server Actions hitting `topology` or `catalog` without prior `/inventory` rendering could miss IoC provider registration | High | Register `BinOccupancyPort`, `InventoryFreezeRedirectPort`, and `CatalogUsagePort` at cold start in `src/instrumentation.ts` (`ADR-0009`) plus integration test setup helper | Backend Lead (`Nazarii Lesniak`) |
| Neon Free 5-minute `scale-to-zero` cold starts (~200–500 ms) plus pre-flight rate-limit check could push the very first write after idle above `250 ms` | Medium | Keep `consumeWriteAttempt` concise (`pg_advisory_xact_lock` + single indexed window query) and measure sustained warm `p95` separately from cold-start wakeups | Tech Lead (`Nazarii Lesniak`) |
| Deadlock or missed lock order if future Step 6–8 modules lock `stock_quants` out of canonical `(location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC)` order | High | Centralize all locking inside `inventory/infrastructure` canonical lock helper (`ADR-0003`), enforce Biome schema boundary, and cover concurrent contention in `Promise.all` Postgres integration tests | Tech Lead (`Nazarii Lesniak`) |
| `ReservationRelocationPort` (`AC-12c`) and Step 6–7 `*InTx` virtual/allocation primitives execute without live `inbound`/`outbound` tables in Step 5 | Low | Test all `*InTx` primitives directly in PostgreSQL integration tests and verify `ReservationRelocationPort` invocation via controlled test doubles until Step 7 `outbound` wires the live handler (`ADR-0007`, `ADR-0009`) | Tech Lead (`Nazarii Lesniak`) |
| Effort budget (`<TBD by PM>` in §2) is not formally bounded for Step 5 | Low | Confirm sprint/PR capacity breakdown at `sdd:tasks` after `sdd:api` and `sdd:data-model` size the exact task DAG | PM / Owner (`Nazarii Lesniak`) |

**Accepted debt (acceptable in v1, plan to fix later):**
- Single unpartitioned `stock_ledger_entries` table with no automated archive/roll-up job in v1 — acceptable within Neon Free 1 GB and `100,000` rows/warehouse; add `(warehouse_id, created_at)` range partitioning once ledger volume approaches `1,000,000` rows (§7).
- `inventory_write_rate_limit_events` uses opportunistic per-call pruning rather than a background cron job — acceptable under `$0/mo` serverless limits (`ADR-0008`).

## 12. Glossary

All domain terms and operational roles align with the canonical repository glossary ([CONTEXT.md](../../../CONTEXT.md)); no uncaptured domain terms were introduced during design.

| Term | Meaning |
|---|---|
| `Stock Quant` | Live balance record for a `(warehouse, location, SKU, optional Batch, Quality Status)` tuple on physical `Bin` and transit `cart_user_<id>` locations tracking `quantity_on_hand`, `quantity_allocated`, and `quantity_expected` in integer `Base UoM`. |
| `Stock Ledger` | Append-only, immutable double-entry audit log (`from_location -> to_location`) whose net sum across physical `Bin`s and `Virtual Location`s reconciles to zero. |
| `Virtual Location` | Non-physical accounting location (`cart_user_<id>` with transit `Stock Quant` rows; `external_supplier`, `shipped`, `lost_and_found` as ledger-only boundary endpoints with no `Stock Quant` row). |
| `Available Stock` | Unallocated physical quantity (`quantity_on_hand - quantity_allocated`) eligible for new `FEFO / FIFO Allocation` and unheld consumption. |
| `Putaway Rule` | Warehouse-scoped rule (`static_primary_sku` binding or `dynamic_rule` on `Storage` `Zone` / `Tier Level` / mixing flags) owned by `inventory` to rank target `Bin`s in the four-tier cascade. |
| `FEFO / FIFO Allocation` | Deterministic reservation of `good` `Available Stock` prioritized by warehouse-local `expiry_date` (`FEFO`) or `earliest_receipt_at` (`FIFO`), tie-broken by `Pick Sequence` then canonical `Bin` address. |
| `Quality Status` | Suitability classification of a `Stock Quant` (`good`, `defect`, or `quarantine`). |
| `Soft Freeze` | Reversible hold (`is_frozen`) on an active `Bin` blocking new allocations/putaways and atomically redirecting `expected` stock inside the freeze transaction. |
| `Batch` & `Batch Hold` | Traceable lot of a `SKU` (with optional manufactured date and expiry date) and a supervisor hold blocking outbound allocations on that lot. |
| `Base UoM` & `SKU Packaging` | Indivisible integer accounting unit for a `SKU` (`Base UoM`) and named integer multiples (`≥ 2`, `SKU Packaging`); capacity math always uses `SKU` `Base UoM` weight/dimensions. |
| `Bin` & `Zone` | Physical 5-level addressed location (`Zone -> Aisle -> Rack -> Tier -> Slot`, `static` or `dynamic`) inside a typed operational `Zone` (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`). |
| `Reason Code` | Standardized justification code (with required explanation on `other`) for `lost_and_found` adjustments, `Soft Freeze`, and `Batch Hold`. |
| `Role Switcher` | Workspace control letting a member switch active view among granted operational roles (`System Administrator`, `Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor`). |
