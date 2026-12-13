---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-13"
feature_size: "M"
target_surfaces: ["backend-service", "web-frontend"]
---

# Software Architecture Document — sku-catalog-partners

<!-- 12 Arc42 sections. Empty section -> N/A with one-line reason. -->
<!-- C4 Context (L1) lives inline in §3. C4 Container (L2) lives inline in §5. -->
<!-- Numbers in §10 come VERBATIM from spec.md §6 NFR — no inventing, no rounding. -->

## 1. Introduction and goals

**Intent.** Provide a bilingual (`uk` default, `en`) multi-tenant product master-data and trading-partner foundation—`SKU Category`, `SKU`, `SKU Packaging` integer conversion tiers, `Batch` lot/expiry tracking with `Warehouse Manager / Supervisor`-exclusive `Batch Hold` audit history, optional raster thumbnails (`≤ 2 MB`), and a unified `Partner` directory—with 100% mobile and desktop parity inside `src/modules/catalog`. It unlocks downstream inventory ledger movements (Step 5), inbound ASN receiving (Step 6), and FEFO outbound picking (Step 7) while enforcing atomic active-SKU quotas (`200` Custom Warehouse / `500` Sandbox Warehouse) and strict per-warehouse tenant isolation.

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Data integrity & concurrency safety** — Zero active-SKU quota breaches, zero duplicate SKU codes / warehouse-wide barcodes / batch keys under concurrent writes, and immutable post-use conversion math and tracking flags.
2. **Tenant isolation & upload security** — Strict per-warehouse membership and dual-role (`WMS Operator / Dispatcher` vs `Warehouse Manager / Supervisor`) enforcement on every read/write, plus header-verified raster-only (`JPEG`/`PNG`/`WebP`, `≤ 2 MB`) thumbnail uploads with durable `15/min` rate limiting and zero orphaned media keys.
3. **Interactive latency & responsive parity** — Fast catalog/partner browse and normalized barcode search (`p95 ≤ 200 ms`) and mutations (`p95 ≤ 250 ms`) with `CLS ≤ 0.1` and `≥ 44px` touch targets across mobile and desktop.

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| `WMS Operator / Dispatcher` | Maintains `SKU Category`, `SKU`, optional thumbnails, `SKU Packaging`, pre-registered `Batch` records, and `Partner` directory | No |
| `Warehouse Manager / Supervisor` | Places and lifts `Batch Hold` with mandatory `Reason Code`, inspects hold history and affected active allocations | No |
| `System Administrator`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor` | Read-only browse, filter, and normalized barcode search of catalog, batches, hold status, and partners | No |
| Tech Lead (`Nazarii Lesniak`) | SAD and ADR approval | Yes |
| Security Lead | Security review sign-off for external `StoragePort` raster uploads, counterparty contact fields, and dual-role boundaries | Yes |

<!-- Decision overrides (¶4) — populated by the critic resolution loop, empty otherwise. -->

## 2. Constraints

**Technical.**
- **Runtime & language:** Node.js `26.x`, TypeScript `7.0.2` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`).
- **Web framework & UI:** Next.js `16.5.0` App Router (Turbopack, `typedRoutes: true`, `src/proxy.ts` entrypoint, no `use cache` on authenticated or `warehouse_id`-scoped reads), React `19.3.1`, Tailwind CSS `4.3.5`, `next-intl` `4.16.3` (`uk` default, `en`), Zod `4.6.7`, Biome `2.6.10` (no ESLint).
- **Persistence & storage:** PostgreSQL `18` (Docker `postgres:18-alpine` local/CI; Neon Free PG 18 prod via `@neondatabase/serverless` `1.2.2` pooled WebSocket `Pool` + `ws` — `drizzle-orm/neon-http` banned), Drizzle ORM `0.45.4`, paired transactional raw SQL migrations (`migrations/0013_*.{up,down}.sql` onward). Optional SKU thumbnails via UploadThing `7.x` Free (`2 GB` cap) behind `src/shared/storage/` (`StoragePort`), never called inside `withTransaction()`.
- **Architecture:** App Router Modular Domain Monolith (`docs/adr/0001`–`0003`) with Biome-enforced 4-layer boundaries (`domain`, `application`, `infrastructure`, `presentation`) + single public `index.ts` facade per module.

**Organisational.**
- **Budget:** Strict `$0/mo` hosting ceiling (Vercel Free + Neon Free + UploadThing Free).
- **Delivery:** Solo-developer Wave 3 feature (`sku-catalog-partners`, size `M`, route `standard`) shipping alongside `warehouse-topology` (Step 3) before `inventory` (Step 5), `inbound` (Step 6), and `outbound` (Step 7).

**Conventions.**
- Canonical contracts: `AGENTS.md`, `src/modules/AGENTS.md`, `src/shared/AGENTS.md`, `docs/design-system.md`.
- App-generated monotonic RFC 9562 UUIDv7 IDs (`generateUuidV7()`), non-abbreviated `snake_case` SQL / `camelCase` TS, typed `Result<TValue, AppError>` with `APP_ERROR_CODES`, Conventional Commits with scope, and why-only comments.

**Regulatory / external.**
- **Data classification:** `internal` operational master data and business counterparty contact metadata (`Partner` contact name, work email, business phone); no consumer PII or payment credentials.
- **Security review:** Required before ship due to external raster file uploads (`StoragePort`), business contact fields, and dual-role mutation boundaries.

## 3. Context and scope

The `sku-catalog-partners` feature operates inside the bilingual (`uk` default, `en`) multi-tenant WMS Web Application, providing warehouse-scoped product master data (`SKU Category`, `SKU`, `SKU Packaging`, `Batch`, `Batch Hold`) and a unified `Partner` directory (`supplier`, `customer`, `both`). The trust boundary sits at the Next.js App Router server edge: every request is authenticated via `auth`, tenant-authorized via `warehouses` (`warehouse_id` membership + active role re-check), validated with Zod + file-header inspection before touching PostgreSQL or external object storage, and strictly isolated per warehouse.

<!-- brownfield: scanned HEAD 5a1f711 (architecture-map.md reflects 645d1cb); auth, warehouses, and topology are implemented with 4-layer Biome boundaries, pluggable occupancy/active-work ports, pg_advisory_xact_lock rate limiting, and migrations up to 0012; src/shared/storage/ and uploadthing are not yet materialized; topology/index.ts lacks an in-tx canonical Bin address lookup; warehouses/domain/roles.ts currently restricts catalog nav to 3 roles instead of all 9. Recommend running /sdd:survey to refresh docs/architecture-map.md. -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| `WMS Operator / Dispatcher` | Person | Creates, edits, deactivates/reactivates, and hard-deletes unused `SKU Category`, `SKU`, optional thumbnails, `SKU Packaging`, `Batch`, and `Partner` records over HTTPS (desktop & mobile) |
| `Warehouse Manager / Supervisor` | Person | Places and lifts `Batch Hold` with mandatory `Reason Code`, inspects hold history and affected active allocations over HTTPS |
| `System Administrator`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor` | Person | Read-only browse, filter, and normalized barcode/batch/partner search over HTTPS |
| `UploadThing Free` | System (external) | Stores and serves optional raster-only (`JPEG`/`PNG`/`WebP`, `≤ 2 MB`) SKU thumbnails under opaque server-generated keys; receives compensating delete calls on replacement, removal, or failed save |
| `Primary PostgreSQL 18 Database` | System (internal infra) | Persists warehouse-scoped catalog, packaging, batch, append-only hold history, partner, and upload rate-limit tables via pooled TCP / Neon WebSocket |

**C4 Context (L1):**

```mermaid
C4Context
    title sku-catalog-partners — System Context

    Person(operator, "WMS Operator / Dispatcher", "Maintains SKU categories, SKUs, thumbnails, packaging tiers, batches, and partners")
    Person(supervisor, "Warehouse Manager / Supervisor", "Places and lifts Batch Holds with mandatory Reason Codes and reviews hold history")
    Person(reader, "System Administrator / Receiver / Picker / Storekeeper / Checker / Packer / Loader / Shipper / Inventory Auditor", "Active warehouse roles browsing and searching catalog, holds, and partners read-only")

    System(wms, "WMS Web Application (Catalog & Partners)", "Multi-tenant bilingual Next.js 16 monolith and PostgreSQL 18 datastore managing product master data, batch holds, and unified partners")

    System_Ext(uploadthing, "UploadThing Free", "External raster object storage (2 GB cap) for optional SKU thumbnails")

    Rel(operator, wms, "Manages catalog, thumbnails, batches, and partners", "HTTPS")
    Rel(supervisor, wms, "Places and lifts Batch Holds", "HTTPS")
    Rel(reader, wms, "Browses and searches catalog and partners", "HTTPS")
    Rel(wms, uploadthing, "Uploads validated thumbnails and deletes superseded/orphaned keys", "HTTPS")
```

## 4. Solution strategy

**Top strategic choices (the seeds for ADRs):**

1. **Fullstack web surfaces with hybrid SSR + Server Actions (`target_surfaces: [backend-service, web-frontend]`)** — Deliver `SCR-01`–`SCR-09` inside the Next.js 16 App Router monolith using dynamic Server Component pages (`src/app/[locale]/w/[warehouseId]/catalog/...` and `partners/...`) paired with `"use server"` mutation actions and responsive `src/shared/ui/` dialogs (desktop) / bottom-sheet drawers (mobile `< 768px`). This matches `warehouses` and `topology`, preserves zero extra network hops, and meets `p95 ≤ 200 ms` browse/search and `CLS ≤ 0.1` across mobile and desktop (→ `ADR-0001`).
2. **Warehouse-wide barcode registry + read-only `topology` collision facade** — Enforce single-pool barcode uniqueness across active and inactive `SKU` and `SKU Packaging` rows via a dedicated `catalog_barcodes` table (`UNIQUE(warehouse_id, normalized_barcode)`), combined with a pure-domain 5-segment Bin address syntax guard and a narrow read-only `hasBinCanonicalAddressInTx(tx, warehouseId, code)` method on `src/modules/topology/index.ts`. This guarantees zero barcode or Bin collisions under concurrent writes without violating Biome cross-module boundaries (→ `ADR-0002`).
3. **Pluggable `CatalogUsagePort` for Wave 3 cross-module decoupling** — Evaluate stock balances, ledger entries, inbound ASNs, outbound orders, and active picking allocations through a `CatalogUsagePort` interface in `src/modules/catalog/application/ports.ts` (defaulting to `noopCatalogUsageProvider` in Wave 3, mirroring `topology`'s `BinOccupancyPort`). Steps 5–7 wire live providers into `catalog` without introducing premature placeholder tables or circular imports (→ `ADR-0003`).
4. **Submit-time server-side thumbnail upload via `StoragePort` outside DB transactions** — Materialize `src/shared/storage/` (`StoragePort` + UploadThing `7.x` adapter) and process optional `≤ 2 MB` raster thumbnails (`JPEG`/`PNG`/`WebP` verified via file header bytes) on form submit after a durable `pg_advisory_xact_lock` `15/min` per-Account-Holder rate limit. Uploads execute *outside* `withTransaction()` before catalog persistence, with compensating `deleteObject()` cleanup on DB failure, replacement, removal, or unused SKU deletion—preventing orphaned media on cancelled forms and protecting Neon connection pools (→ `ADR-0004`).
5. **Per-warehouse serialized active-SKU quota locking** — Acquire `warehouses.lockWarehouseForUpdate(tx, warehouseId)` inside `withTransaction()` before counting active SKUs against the `200` (Custom Warehouse) or `500` (Sandbox Warehouse) ceiling on SKU creation and reactivation. This reuses the repository's canonical lock hierarchy (`docs/adr/0003`) and guarantees zero concurrent quota breaches without denormalized counter drift (→ `ADR-0005`).
6. **Materialized `Batch Hold` state with append-only audit events** — Persist current `is_held` and `current_hold_reason_code` on `batches` alongside an append-only `batch_hold_events` table updated atomically in `withTransaction()`, restricted to `Warehouse Manager / Supervisor` via pure-domain capability checks. This keeps catalog/batch filtering and downstream FEFO allocation checks `O(1)` (`p95 ≤ 200 ms`) while preserving an immutable accountability trail (→ `ADR-0006`).

Each tactical decision in later sections traces to one of these seeds. Tactical decisions that contradict a strategic choice are surfaced in §11.

## 5. Building block view

`sku-catalog-partners` follows the repository's **4-layer Vertical Domain Module** architecture (`domain`, `application`, `infrastructure`, `presentation`) enforced by Biome `2.6.10` (`biome.json`), exposed through a single public facade (`src/modules/catalog/index.ts`), and wired into thin Next.js App Router routes (`src/app/[locale]/w/[warehouseId]/catalog/...` and `partners/...`). Cross-module calls go strictly through sibling facades (`@/modules/auth`, `@/modules/warehouses`, `@/modules/topology`), external thumbnail storage goes through the new `src/shared/storage/` (`StoragePort`), and downstream stock/document checks go through the pluggable `CatalogUsagePort`.

**Internal decomposition:**

```
src/
├── app/[locale]/w/[warehouseId]/
│   ├── catalog/
│   │   ├── page.tsx                  # SCR-01 Catalog & SKU List (dynamic SSR)
│   │   ├── loading.tsx               # PageSkeleton
│   │   └── [skuId]/
│   │       ├── page.tsx              # SCR-02 SKU Detail & Sub-resources (dynamic SSR)
│   │       └── loading.tsx
│   └── partners/
│       ├── page.tsx                  # SCR-08 Partners Directory (dynamic SSR)
│       └── loading.tsx
├── shared/storage/
│   ├── port.ts                       # StoragePort interface + raster magic-byte validator
│   ├── uploadthing-adapter.ts        # UploadThing 7.x adapter (never called inside DB tx)
│   └── index.ts                      # Public storage facade
└── modules/catalog/
    ├── domain/
    │   ├── normalization.ts          # SKU code, barcode, batch_number, partner code, 5-segment Bin syntax guard
    │   ├── capabilities.ts           # Pure-TS role capabilities (Operator write, Supervisor hold, 9-role read)
    │   ├── invariants.ts             # Closed Base UoM set, Reason Codes, multiplier >= 2, post-use locks, quotas
    │   └── errors.ts                 # Catalog-specific domain error helpers & quota constants (200 / 500)
    ├── application/
    │   ├── ports.ts                  # Repository ports, CatalogUsagePort (+ noop), StoragePort, RateLimitPort
    │   ├── categories-use-cases.ts   # US-01 CRUD + deactivate/reactivate + empty-delete
    │   ├── skus-use-cases.ts         # US-02/US-03 SKU lifecycle, quota lock, thumbnail upload & compensation
    │   ├── packaging-use-cases.ts    # US-04 SKU Packaging CRUD, barcode registry sync, multiplier lock
    │   ├── batches-use-cases.ts      # US-05 Batch register, pre-use edit/delete
    │   ├── batch-holds-use-cases.ts  # US-06 Supervisor Batch Hold / release + append-only audit + allocations
    │   ├── partners-use-cases.ts     # US-07 Partner CRUD, role-narrowing guard, soft-deactivate/delete
    │   └── queries.ts                # US-08 Read-only browse, filter, normalized barcode/batch/partner search
    ├── infrastructure/
    │   ├── category-repository.ts    # Drizzle queries for sku_categories
    │   ├── sku-repository.ts         # Drizzle queries for skus + catalog_barcodes sync
    │   ├── packaging-repository.ts   # Drizzle queries for sku_packaging + catalog_barcodes sync
    │   ├── batch-repository.ts       # Drizzle queries for batches + batch_hold_events
    │   ├── partner-repository.ts     # Drizzle queries for partners
    │   └── upload-rate-limit-repository.ts # pg_advisory_xact_lock trailing-60s 15/min upload rate limiter
    ├── presentation/
    │   ├── actions.ts                # "use server" actions (Zod + FormData + auth/role + revalidatePath)
    │   ├── error-mapping.ts          # AppError -> localized i18n message keys
    │   ├── catalog-list-client.tsx   # SCR-01 + SCR-03 (SKU form) + SCR-04 (Categories modal/drawer)
    │   ├── sku-detail-client.tsx     # SCR-02 + SCR-05 (Packaging) + SCR-06 (Batch) + SCR-07 (Hold dialog)
    │   └── partners-client.tsx       # SCR-08 + SCR-09 (Partner form modal/drawer)
    ├── service.ts                    # Composition root: buildDefaultCatalogPorts(), setCatalogUsageProvider()
    └── index.ts                      # Single public facade
```

**C4 Container (L2):**

```mermaid
C4Container
    title sku-catalog-partners — Containers

    Person(operator, "WMS Operator / Dispatcher", "Manages catalog, thumbnails, batches, and partners")
    Person(supervisor, "Warehouse Manager / Supervisor", "Places and lifts Batch Holds")
    Person(reader, "System Administrator / Receiver / Picker / Storekeeper / Checker / Packer / Loader / Shipper / Inventory Auditor", "Browses and searches catalog and partners read-only")

    Container_Boundary(wms, "WMS System") {
        Container(web_frontend, "Catalog & Partners Web Frontend", "Next.js 16 App Router SSR, React 19, Tailwind CSS 4, next-intl, shared/ui", "Renders SCR-01 through SCR-09 with desktop dialogs, mobile bottom-sheet drawers, and role-gated controls")
        Container(backend_service, "Catalog & Partners Backend Service", "TypeScript 7, Node 26 Server Actions, src/modules/catalog, src/shared/storage", "Enforces tenant auth/roles, barcode uniqueness, quota locks, Batch Hold audit, rate limits, and thumbnail upload orchestration")
        ContainerDb(postgres, "Primary PostgreSQL 18 Database", "PostgreSQL 18 (Neon Free WebSocket Pool / local pg.Pool)", "Stores sku_categories, skus, catalog_barcodes, sku_packaging, batches, batch_hold_events, partners, and upload rate-limit events")
    }

    System_Ext(uploadthing, "UploadThing Free", "Stores optional raster-only (<= 2 MB) SKU thumbnails under opaque keys")

    Rel(operator, web_frontend, "Uses catalog and partner screens", "HTTPS")
    Rel(supervisor, web_frontend, "Uses Batch Hold dialog and history view", "HTTPS")
    Rel(reader, web_frontend, "Browses and searches read-only", "HTTPS")
    Rel(web_frontend, backend_service, "Invokes Server Actions and SSR queries", "In-process RSC / FormData")
    Rel(backend_service, postgres, "Executes Drizzle queries, withTransaction(), and row/advisory locks", "Pooled TCP / WebSocket")
    Rel(backend_service, uploadthing, "Uploads validated thumbnails and deletes superseded/orphaned keys", "HTTPS (outside DB tx)")
```

## 6. Runtime view

**Critical flow 1: Create SKU with optional thumbnail, barcode check, and serialized quota**

```mermaid
sequenceDiagram
    actor Operator as WMS Operator / Dispatcher
    participant Web as Catalog & Partners Web Frontend
    participant Service as Catalog & Partners Backend Service
    participant Storage as UploadThing Free
    participant DB as Primary PostgreSQL 18 Database

    Operator->>Web: Submits SKU form with optional raster thumbnail
    Web->>Service: Invokes create SKU action with form payload
    Service->>Service: Re-verifies warehouse membership, Operator role, field validation, and 5-segment Bin syntax guard
    alt Thumbnail attached
        Service->>Service: Inspects file header bytes (JPEG/PNG/WebP <= 2 MB)
        Service->>DB: Consumes trailing-60s upload rate limit (15/min advisory lock)
        DB-->>Service: Allowed
        Service->>Storage: Uploads validated thumbnail under opaque key (outside DB tx)
        Storage-->>Service: Returns media key
    end
    Service->>DB: Begins transaction and locks warehouse row (FOR UPDATE)
    DB-->>Service: Returns warehouse type (Custom 200 / Sandbox 500)
    Service->>DB: Counts active SKUs and checks topology Bin canonical address collision
    alt Quota available and code/barcode unique
        Service->>DB: Inserts SKU and catalog_barcodes row, commits transaction
        DB-->>Service: Committed
        Service-->>Web: Returns created SKU
        Web-->>Operator: Confirms SKU creation and renders thumbnail
    else Quota exceeded or collision/DB error
        DB-->>Service: Rolls back transaction
        opt Thumbnail was uploaded
            Service->>Storage: Compensating delete of newly uploaded media key
            Storage-->>Service: Deleted
        end
        Service-->>Web: Returns typed AppError
        Web-->>Operator: Displays plain-language validation or quota error
    end
```

**Critical flow 2: Supervisor places Batch Hold with append-only audit and active allocations**

```mermaid
sequenceDiagram
    actor Supervisor as Warehouse Manager / Supervisor
    participant Web as Catalog & Partners Web Frontend
    participant Service as Catalog & Partners Backend Service
    participant DB as Primary PostgreSQL 18 Database

    Supervisor->>Web: Submits Batch Hold with Reason Code (and note if Other)
    Web->>Service: Invokes place Batch Hold action
    Service->>Service: Re-verifies warehouse membership, Supervisor role, and Reason Code
    Service->>DB: Begins transaction and locks target Batch row (FOR UPDATE)
    alt Batch is currently unheld
        Service->>DB: Updates is_held + current_hold_reason_code and appends batch_hold_events row
        DB-->>Service: Committed
        Service->>Service: Queries CatalogUsagePort for affected active allocations
        Service-->>Web: Returns updated Batch, hold history, and affected allocation count
        Web-->>Supervisor: Confirms Batch Hold and displays active allocations
    else Batch already held
        DB-->>Service: Rolls back transaction (no audit row appended)
        Service-->>Web: Returns typed conflict error
        Web-->>Supervisor: Explains Batch is already held
    end
```

### US-01: Manage SKU Categories (SCR-04)

```mermaid
sequenceDiagram
    autonumber
    actor User as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over User,S: Precondition: Active WMS Operator / Dispatcher in active warehouse opens SCR-04 Categories Manager
    User->>UI: Submits category create, rename, deactivate/reactivate, or delete
    UI->>S: Dispatches category mutation with warehouse context and trimmed name
    S->>D: Re-verifies warehouse membership, active Operator role, and existing categories
    D-->>S: Returns membership, role, and matching category or SKU reference count
    alt Valid create or rename (non-empty, case-insensitively unique across active and inactive)
        S->>D: Inserts or updates SKU Category row
        Note over S,D: persists sku_categories (informs warehouse_id + lower(name) unique index)
        D-->>S: Acknowledged
        S-->>UI: Returns saved SKU Category
        UI-->>User: Confirms category saved
    else Deactivate or reactivate category
        S->>D: Updates category active status while preserving existing SKU links
        Note over S,D: persists sku_categories status
        D-->>S: Acknowledged
        S-->>UI: Returns updated status
        UI-->>User: Confirms status change
    else Hard-delete empty category (zero active and zero inactive SKUs)
        S->>D: Deletes SKU Category row
        Note over S,D: deletes sku_categories row (informs skus.category_id index)
        D-->>S: Acknowledged
        S-->>UI: Returns deletion confirmation
        UI-->>User: Confirms category permanently deleted
    else Blank or case-insensitively colliding name
        S-->>UI: Returns validation or conflict error
        UI-->>User: Explains category names must be non-empty and unique
    else Delete blocked by referencing SKUs
        S-->>UI: Returns reference conflict error
        UI-->>User: Explains SKUs must be reassigned before deleting category
    end
    Note over User,S: Postcondition: Category state updated or left unchanged with plain-language explanation
```

### US-02 / US-03: Edit, Deactivate/Reactivate, Hard-Delete SKU & Replace/Remove Thumbnail (SCR-02, SCR-03)

```mermaid
sequenceDiagram
    autonumber
    actor User as <user>
    participant UI as <ui>
    participant S as <service>
    participant X as <external-system>
    participant D as <data-store>

    Note over User,S: Precondition: Active WMS Operator / Dispatcher edits, deactivates/reactivates, or hard-deletes a SKU from SCR-02/SCR-03
    User->>UI: Submits SKU edit, thumbnail replace/remove, status toggle, or hard-delete
    UI->>S: Dispatches SKU lifecycle action (with optional new image file on submit)
    S->>S: Validates normalized code/barcode, metric bounds, tracking flags, and 5-segment Bin syntax guard
    opt New thumbnail attached on submit
        S->>S: Inspects header bytes (JPEG/PNG/WebP <= 2 MB)
        S->>D: Consumes trailing-60s upload rate limit (15/min advisory lock)
        Note over S,D: persists upload_rate_limit_events (informs account_holder_id + created_at index)
        D-->>S: Allowed (or rate-limited with wait seconds)
        S->>X: Uploads validated thumbnail outside DB transaction
        X-->>S: Returns new opaque media key
    end
    S->>D: Locks warehouse row (on reactivation) and target SKU row, reads child counts, Bin address collision, and CatalogUsagePort
    D-->>S: Returns SKU state, active SKU count, child/usage flags, and Bin collision result
    alt Valid edit, reactivation within quota, deactivation with zero stock/docs, or hard-delete with zero children/usage
        S->>D: Updates skus + catalog_barcodes (or deletes unused SKU)
        Note over S,D: persists skus and catalog_barcodes (informs warehouse_id + is_active, sku_code, normalized_barcode indexes)
        D-->>S: Committed
        opt Superseded or removed thumbnail key exists
            S->>X: Compensating delete of previous media key
            X-->>S: Deleted (or logged on transient failure)
        end
        S-->>UI: Returns updated or deleted SKU confirmation
        UI-->>User: Updates SCR-02 or returns to SCR-01
    else Validation, barcode/Bin collision, inactive category, quota cap, or post-use immutability violation
        opt New thumbnail was uploaded before failure
            S->>X: Compensating delete of newly uploaded media key
            X-->>S: Deleted
        end
        S-->>UI: Returns specific validation, quota, or invariant error
        UI-->>User: Blocks mutation and explains exact rule or wait time
    end
    Note over User,S: Postcondition: SKU state and media keys remain consistent with zero orphaned thumbnails
```

### US-04: Configure SKU Packaging Conversions (SCR-02, SCR-05)

```mermaid
sequenceDiagram
    autonumber
    actor User as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over User,S: Precondition: Active WMS Operator / Dispatcher manages SKU Packaging from SCR-02 / SCR-05
    User->>UI: Submits packaging add, metadata/multiplier edit, deactivate/reactivate, or hard-delete
    UI->>S: Dispatches packaging action with tier name, integer multiplier, optional barcode, and metric bounds
    S->>S: Validates tier name, integer multiplier >= 2, metric precision, and 5-segment Bin syntax guard
    S->>D: Reads parent SKU status, existing tiers for SKU, Bin canonical address check, and CatalogUsagePort
    D-->>S: Returns parent SKU active flag, tier uniqueness, Bin collision, and stock/document usage
    alt Valid add (active parent SKU) or metadata edit / status toggle / unused hard-delete
        S->>D: Inserts, updates, or deletes sku_packaging and syncs catalog_barcodes
        Note over S,D: persists sku_packaging and catalog_barcodes (informs sku_id + lower(tier_name) and normalized_barcode indexes)
        D-->>S: Committed
        S-->>UI: Returns saved or removed packaging tier
        UI-->>User: Updates packaging list on SCR-02
    else Inactive parent SKU on new tier, multiplier < 2, or duplicate tier name
        S-->>UI: Returns validation or state error
        UI-->>User: Explains active SKU, integer >= 2, or unique tier name requirement
    else Barcode collides with SKU, Packaging, or Bin canonical address
        S-->>UI: Returns barcode conflict error
        UI-->>User: Explains warehouse-wide barcode uniqueness rule
    else Multiplier change or hard-delete blocked by stock or document references
        S-->>UI: Returns post-use immutability error
        UI-->>User: Instructs operator to deactivate tier and add a new tier instead
    end
    Note over User,S: Postcondition: Packaging conversion math and barcode registry remain consistent
```

### US-05: Register & Manage Unused Batches (SCR-02, SCR-06)

```mermaid
sequenceDiagram
    autonumber
    actor User as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over User,S: Precondition: Active WMS Operator / Dispatcher manages a Batch from SCR-02 / SCR-06
    User->>UI: Submits batch registration, pre-use date edit, or hard-delete
    UI->>S: Dispatches batch action with normalized batch_number and optional/required dates
    S->>S: Validates normalized batch_number (1-64 uppercase ASCII) and date ordering (expiry >= manufacturing)
    S->>D: Reads parent SKU flags, existing Batch row, batch_hold_events count, and CatalogUsagePort
    D-->>S: Returns SKU active/tracking flags, lot uniqueness, hold history count, and stock/document usage
    alt Valid register (active SKU with track_batches=true) or pre-use date edit / hard-delete (zero stock, docs, and hold history)
        S->>D: Inserts, updates dates on, or deletes Batch row (unheld by default)
        Note over S,D: persists batches (informs warehouse_id + sku_id + batch_number unique index and expiry_date index)
        D-->>S: Committed
        S-->>UI: Returns saved or removed Batch
        UI-->>User: Updates Batches list on SCR-02
    else Ineligible SKU, missing required expiry, invalid date order, or malformed/duplicate lot
        S-->>UI: Returns validation or duplicate-lot error
        UI-->>User: Blocks save and explains exact lot or expiry rule
    else Batch number edit or post-use date edit / hard-delete (has stock, docs, or Batch Hold history)
        S-->>UI: Returns post-use immutability error
        UI-->>User: Blocks mutation without altering existing Batch history
    end
    Note over User,S: Postcondition: Batch lot uniqueness and post-use immutability preserved
```

### US-06: Lift Batch Hold (Release) (SCR-02, SCR-07)

```mermaid
sequenceDiagram
    autonumber
    actor User as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over User,S: Precondition: Active Warehouse Manager / Supervisor opens SCR-07 Batch Hold Dialog on a held Batch
    User->>UI: Selects release Reason Code (plus mandatory note if Other) and submits Lift Hold
    UI->>S: Dispatches lift Batch Hold action
    S->>S: Re-verifies warehouse membership, Supervisor role, and release Reason Code + note
    S->>D: Begins transaction and locks target Batch row (FOR UPDATE)
    D-->>S: Returns current Batch hold state
    alt Batch is currently held and Reason Code valid
        S->>D: Clears hold state on batches and appends release row to batch_hold_events
        Note over S,D: persists batches and batch_hold_events (informs batch_id + created_at DESC index)
        D-->>S: Committed
        S-->>UI: Returns unheld Batch and updated newest-first hold history
        UI-->>User: Confirms Batch Hold lifted on SCR-02
    else Batch is already unheld or Reason Code / Other explanation missing
        D-->>S: Rolls back transaction (zero audit row appended)
        S-->>UI: Returns validation or conflict error
        UI-->>User: Explains same-state block or required Reason Code explanation
    end
    Note over User,S: Postcondition: Batch Hold state and append-only audit trail remain consistent
```

### US-07: Maintain Unified Partners Directory (SCR-08, SCR-09)

```mermaid
sequenceDiagram
    autonumber
    actor User as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over User,S: Precondition: Active WMS Operator / Dispatcher opens SCR-08 / SCR-09 Partners Directory
    User->>UI: Submits partner create, edit, deactivate/reactivate, or hard-delete
    UI->>S: Dispatches partner action with normalized partner_code, name, role_type, and optional contact fields
    S->>S: Validates partner_code (1-40 uppercase ASCII), non-empty name, role_type, and optional work email format
    S->>D: Reads existing partner codes in warehouse and queries CatalogUsagePort (inbound ASNs / outbound orders)
    D-->>S: Returns code uniqueness and inbound/outbound document reference flags
    alt Valid create/edit, role change without blocking docs, soft deactivate/reactivate (even with open docs), or unused hard-delete
        S->>D: Inserts, updates, or deletes Partner row
        Note over S,D: persists partners (informs warehouse_id + partner_code unique index and role_type / is_active indexes)
        D-->>S: Committed
        S-->>UI: Returns saved or removed Partner
        UI-->>User: Updates SCR-08 Partners Directory
    else Blank, malformed, or duplicate partner_code, blank name, or malformed work email
        S-->>UI: Returns validation or conflict error
        UI-->>User: Blocks save and explains which validation or uniqueness rule failed
    else Incompatible role narrowing or hard-delete blocked by inbound ASNs or outbound orders
        S-->>UI: Returns cross-context reference invariant error
        UI-->>User: Instructs operator to softly deactivate Partner instead of deleting or narrowing used role
    end
    Note over User,S: Postcondition: Partner traceability on historical and open documents preserved
```

### US-08: Browse, Filter & Search Catalog & Partners Read-Only (SCR-01, SCR-02, SCR-08)

```mermaid
sequenceDiagram
    autonumber
    actor User as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>
    participant X as <external-system>

    Note over User,S: Precondition: Any of the 9 active warehouse roles opens SCR-01, SCR-02, or SCR-08 on desktop or mobile
    User->>UI: Applies filters (category, status, batch-tracking, hold status, partner role) or enters search query
    UI->>S: Dispatches read query with normalized search string (trimmed uppercase for barcode lookup)
    S->>D: Re-verifies active warehouse membership and queries skus, sku_categories, catalog_barcodes, sku_packaging, batches, batch_hold_events, or partners
    D-->>S: Returns matching warehouse-scoped records and newest-first Batch Hold history
    S-->>UI: Returns read model + role capability flags
    UI->>X: Requests thumbnail image if SKU has thumbnail_key
    alt External media reachable
        X-->>UI: Streams raster thumbnail
    else External media transiently unreachable
        UI-->>UI: Renders non-blocking fallback placeholder
    end
    UI-->>User: Displays filtered results and hides create/edit/delete/hold controls for non-permitted roles
    Note over User,S: Postcondition: Zero catalog or media state mutated; read-only roles see zero mutation controls
```

### Cross-cutting: Tenant Membership & Role Re-verification Guard

```mermaid
sequenceDiagram
    autonumber
    actor User as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over User,S: Precondition: Account Holder submits any read, search, or mutation request targeting a warehouse
    User->>UI: Triggers catalog, batch, hold, thumbnail, or partner action
    UI->>S: Invokes action with session context and target warehouse_id
    S->>D: Re-verifies active warehouse membership and current selected role grant
    D-->>S: Returns membership status and active role (or none)
    alt Account Holder lacks active membership in target warehouse
        S-->>UI: Returns hide-existence denial (zero tenant data leaked)
        UI-->>User: Redirects or displays non-disclosing access denial
    else Active role lacks privilege (e.g., Picker editing SKU, or Operator placing Batch Hold)
        S-->>UI: Returns plain-language forbidden error
        UI-->>User: Denies action without mutating catalog, Batch Hold, or external media
    end
    Note over User,S: Postcondition: Zero cross-tenant disclosure and zero unauthorized state or media mutation
```

**Runtime coverage summary (§4 User Stories & §5 ACs):**
- **Use-case pass:** `US-01` → Flow `US-01`; `US-02` & `US-03` → `Critical flow 1` + Flow `US-02 / US-03`; `US-04` → Flow `US-04`; `US-05` → Flow `US-05`; `US-06` → `Critical flow 2` + Flow `US-06`; `US-07` → Flow `US-07`; `US-08` → Flow `US-08`.
- **AC pass:** `AC-01`, `AC-02` → Flow `US-01`; `AC-03`, `AC-04`, `AC-05`, `AC-06`, `AC-06b` → `Critical flow 1` + Flow `US-02 / US-03` (+ fallback placeholder in Flow `US-08`); `AC-07`, `AC-08` → Flow `US-04`; `AC-09`, `AC-09b` → Flow `US-05`; `AC-10`, `AC-10b` → `Critical flow 2` + Flow `US-06`; `AC-11`, `AC-11c` → Flow `US-07`; `AC-11b` → Flow `US-02 / US-03`, Flow `US-04`, Flow `US-07`; `AC-12` → Flow `US-08`; `AC-13` → `Cross-cutting: Tenant Membership & Role Re-verification Guard`.
- **Flagged for `data-model`:** Persist notes identify required indexes on `sku_categories(warehouse_id, lower(name))`, `skus(warehouse_id, is_active)` & `(warehouse_id, sku_code)`, `catalog_barcodes(warehouse_id, normalized_barcode)`, `sku_packaging(sku_id, lower(tier_name))`, `batches(warehouse_id, sku_id, batch_number)` & `(expiry_date)`, `batch_hold_events(batch_id, created_at DESC)`, `partners(warehouse_id, partner_code)` & `(role_type, is_active)`, and `upload_rate_limit_events(account_holder_id, created_at)`.

## 7. Deployment view

`sku-catalog-partners` deploys inside the existing single Next.js 16 serverless/edge deployment unit on **Vercel Free** (`$0/mo`), connected to **Neon Free PostgreSQL 18** (`1 GB` storage, `100 CU-hrs/mo`, 5-minute scale-to-zero) via pooled WebSocket (`@neondatabase/serverless` + `ws`) and **UploadThing Free** (`2 GB` storage cap) for optional SKU thumbnails. No dedicated background worker or extra container is introduced; `next.config.ts` must configure `experimental.serverActions.bodySizeLimit: "3mb"` to accept `≤ 2 MB` thumbnail uploads with multipart overhead.

**Monitoring:**
- **Metrics:** Structured server action / query duration logs (`module=catalog`, `action`, `durationMs`, `warehouseId`) tracking `p95 ≤ 200 ms` reads, `p95 ≤ 250 ms` writes, and `p95 ≤ 1500 ms` thumbnail uploads.
- **Alerts:** Log-based warning on compensating `StoragePort.deleteObject()` failure (includes opaque `mediaKey` and `warehouseId`) and on `RATE_LIMITED` upload spikes.
- **Tracing:** Request-boundary correlation via existing Next.js server request context and `withCatalogAuditLog` wrapper (mirroring `withTopologyAuditLog`).

**Scaling thresholds:**
- Single-table unpartitioned `skus`, `sku_packaging`, `batches`, `batch_hold_events`, and `partners` tables are comfortable well beyond the Free-tier caps (`200` Custom / `500` Sandbox active SKUs) up to `100k+` rows/year per tenant.
- If total thumbnail storage approaches `1.5 GB` (`75%` of the `2 GB` UploadThing Free cap), add a manual/scheduled orphan audit script comparing `skus.thumbnail_key` against UploadThing objects or upgrade storage tier.

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Logging | Structured JSON audit logs (`module=catalog`, `action`, `warehouseId`, `actorId`, `durationMs`, `outcome`) via `withCatalogAuditLog` | `src/modules/topology/service.ts` precedent + here |
| Authentication & Authorization | `auth.requireAuth()` + `warehouses.requireWarehouseContext(userId, warehouseId)` re-verified on every read/write; `WMS Operator / Dispatcher` for catalog/partner mutations, `Warehouse Manager / Supervisor` for `Batch Hold`, all 9 active roles for read-only browse/search (`WORKSPACE_NAVIGATION_GROUPS` updated accordingly) | `src/modules/auth/index.ts`, `src/modules/warehouses/index.ts`, `spec.md` §6.1 |
| Error handling | Pure domain returns typed `Result<TValue, AppError>` using `APP_ERROR_CODES` (`VALIDATION_ERROR`, `QUOTA_EXCEEDED`, `CONFLICT`, `FORBIDDEN`, `NOT_FOUND`, `RATE_LIMITED`, `INTERNAL_ERROR`), mapped to localized i18n keys in `presentation/error-mapping.ts` | `src/shared/errors/index.ts` |
| ID strategy | App-generated monotonic RFC 9562 UUIDv7 via `generateUuidV7()` / validated via `isValidUuid()` | `src/shared/ids/index.ts` |
| Internationalisation | `next-intl` `4.16.3` (`uk` default, `en`); system enums (`Base UoM`, `Reason Code`, Partner role types) and UI copy live in `messages/uk.json` & `messages/en.json`; operator-entered names/descriptions stored as single-language strings | `src/shared/i18n/`, `spec.md` §2 |
| Rate limiting | Durable PostgreSQL trailing 60-second window (`15` thumbnail uploads/min per `Account Holder`) serialized via `pg_advisory_xact_lock` with opportunistic pruning | `src/modules/topology/infrastructure/bulk-rate-limit-repository.ts` precedent + `ADR-0004` |
| External media storage | `StoragePort` in `src/shared/storage/` backed by UploadThing `7.x`; magic-byte inspection (`JPEG`/`PNG`/`WebP`, `≤ 2 MB`); never called inside `withTransaction()`; compensating delete on failure/replacement | `src/shared/storage/`, `ADR-0004` |
| Cross-module usage checks | Pluggable `CatalogUsagePort` (defaulting to `noopCatalogUsageProvider` in Wave 3) + narrow read-only `topology.hasBinCanonicalAddressInTx` | `ADR-0002`, `ADR-0003` |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Use hybrid SSR and Server Actions for catalog and partners UI | Accepted | §4, §5 |
| 0002 | Enforce warehouse barcode uniqueness via registry table and topology facade | Accepted | §4, §5 |
| 0003 | Decouple cross-module usage checks via pluggable CatalogUsagePort | Accepted | §4, §5, §11 |
| 0004 | Upload SKU thumbnails on submit via StoragePort with compensating cleanup | Accepted | §4, §5, §6, §11 |
| 0005 | Serialize active-SKU quotas with warehouse row lock | Accepted | §4, §6 |
| 0006 | Persist Batch Hold state with append-only hold events | Accepted | §4, §5, §6 |

ADR files live under `docs/features/sku-catalog-partners/adr/NNNN-<title>.md`.

## 10. Quality requirements

Each top-3 goal from §1 expanded into a verifiable scenario (all numeric targets cited verbatim from `spec.md` §6 NFR):

**QG-1. Data integrity & concurrency safety**
- **When:** Concurrent requests create or reactivate SKUs at the `200` (Free Custom Warehouse) or `500` (Sandbox Warehouse) active-SKU cap, submit colliding SKU codes / barcodes / batch keys, or attempt post-use `Base UoM` / `SKU Packaging` multiplier / `track_batches` / `requires_expiry` mutations.
- **Then:** `0` active-SKU quota breaches (`> 200` on Free Custom Warehouse or `> 500` on Sandbox Warehouse), `0` duplicate codes/barcodes/batch keys under concurrent writes, and `0` post-use conversion or tracking-flag mutations.
- **How verify:** Integration concurrency test suite in CI (`*.integration.test.ts` against PostgreSQL 18) exercising `Promise.all` create/reactivate bursts and `CatalogUsagePort` test doubles.

**QG-2. Tenant isolation & upload security**
- **When:** A non-member probes another warehouse's catalog or media key, an unauthorized role attempts a mutation or `Batch Hold`, or an operator submits a thumbnail `> 2 MB`, spoofed/SVG file, or exceeds `15` uploads per trailing 60-second window, or a DB save fails after upload.
- **Then:** Non-member probes receive a hide-existence denial; unauthorized roles are denied with zero state mutation; invalid/throttled uploads are blocked before touching UploadThing; thumbnail upload validation and key persistence completes in `p95 ≤ 1500 ms` (excluding client network bandwidth) with `0` orphaned media keys on failed saves.
- **How verify:** Unit + integration authorization, magic-byte validation, rate-limit, and `StoragePort` compensation tests in CI + Security Lead review sign-off.

**QG-3. Interactive latency & responsive parity**
- **When:** Any active warehouse member browses, filters, or searches catalog/batches/partners (up to `500` SKUs), or an authorized operator/supervisor executes a single catalog write or `Batch Hold` / release with audit append on desktop or mobile (`< 768px`) at `≥ 20 req/s` per instance (`99.5%` monthly availability).
- **Then:** Browse/filter/barcode search completes in `p95 ≤ 200 ms`, single SKU/category/packaging/batch/partner writes and `Batch Hold` / release with audit append complete in `p95 ≤ 250 ms`, with `CLS ≤ 0.1` and touch targets `≥ 44px` on mobile (`< 768px`).
- **How verify:** Server action / query duration telemetry (`p95`), CI smoke load check (`≥ 20 req/s`), and automated Playwright desktop + mobile (`Pixel 7`) E2E checks.

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| Compensating `StoragePort.deleteObject()` fails transiently after a DB rollback or thumbnail replacement, leaving an orphaned object in UploadThing Free (`2 GB` cap) | Medium | Log structured error with `mediaKey` and `warehouseId`; add an on-demand orphan reconciliation check if usage approaches `75%` of `2 GB` | Nazarii Lesniak |
| Downstream Steps 5–7 (`inventory`, `inbound`, `outbound`) forget to wire live providers into `setCatalogUsageProvider()`, leaving cross-module guards at `noop` | High | Add explicit wiring tasks in Steps 5–7 and an integration boot check asserting non-noop provider registration once `inventory` ships | Nazarii Lesniak |
| `src/modules/warehouses/domain/roles.ts` currently restricts `catalog` navigation to 3 roles instead of all 9 active roles (`AC-12`), and `UPCOMING_MODULE_SEGMENTS` intercepts `/catalog` | Medium | Update `WORKSPACE_NAVIGATION_GROUPS` to allow all 9 roles on `catalog`/`partners` and remove `"catalog"` from `UPCOMING_MODULE_SEGMENTS` in Step 4 tasks | Nazarii Lesniak |
| `docs/architecture-map.md` is stale (`645d1cb` vs `5a1f711`, missing `auth`, `warehouses`, and `topology`) | Low | Run `/sdd:survey` after Step 4 design to refresh the architecture map | Nazarii Lesniak |
| Open architectural decision: Archived (inactive) SKU ceiling on Free Custom Warehouses (`spec.md` §8) | Open question | Resolve before `sdd:data-model`; default now: no separate inactive cap in Step 4 (only `200` active SKUs on Custom Warehouse and `500` active SKUs on Sandbox Warehouse) | Nazarii Lesniak |
| Open architectural decision: Barcode reservation permanence on softly deactivated `SKU` / `SKU Packaging` (`spec.md` §8) | Open question | Resolve before `sdd:data-model`; default now: barcodes remain reserved across active and inactive records (freed only on hard-delete of unused records or explicit clear before operational use) | Nazarii Lesniak |

**Accepted debt (acceptable in v1, plan to fix later):**
- No external REST API endpoints for `catalog` in v1 (Server Actions only per `ADR-0001`); thin Route Handler wrappers over `src/modules/catalog/service.ts` can be added later if external integrations are introduced.
- No scheduled orphan-media garbage collector on Vercel Free in v1; relies on synchronous compensating `deleteObject()` (`ADR-0004`).

## 12. Glossary

| Term | Meaning |
|---|---|
| `Account Holder` | A registered person with active credentials who may own a `Custom Warehouse` and hold `Seat` memberships across zero or more warehouses. NOT `Warehouse Owner`. |
| `Base UoM` | Smallest indivisible integer accounting unit for a `SKU` (`piece`, `gram`, `kilogram`, `milliliter`, `liter`, `centimeter`, `meter`, `pair`, `set`) in which all stock balances and ledger movements are stored. NOT `SKU Packaging`. |
| `Batch` | Traceable production or receiving lot of a specific `SKU` within a warehouse (`UNIQUE(warehouse_id, sku_id, batch_number)`), carrying an optional manufacturing date and a mandatory expiry date when required by the SKU, used for FEFO allocation and recall isolation. NOT `SKU`. |
| `Batch Hold` | Reversible quarantine or recall hold placed on a `Batch` by a `Warehouse Manager / Supervisor` with a mandatory `Reason Code` that blocks new outbound allocations for that Batch while keeping existing stock balances visible. NOT `Soft Freeze`. |
| `Bin` | Physical 5-level addressed warehouse location (`Zone -> Aisle -> Rack -> Tier -> Slot`) with an immutable unique canonical barcode address per warehouse. NOT a Virtual Location. |
| `Custom Warehouse` | Isolated tenant workspace created and owned by an `Account Holder`, subject to Free-tier plan quotas (`200` active SKUs). NOT `Sandbox Warehouse`. |
| `Partner` | Business counterparty in a warehouse's unified directory tagged as `supplier`, `customer`, or `both`, referenced by inbound ASNs and outbound orders and softly deactivated instead of deleted once referenced. NOT `Account Holder`. |
| `Reason Code` | Standardized, structured justification code (paired with a mandatory free-text explanation when `Other` is selected) required on operational holds and exceptions such as `Soft Freeze` and `Batch Hold`. NOT an ad-hoc free-text comment. |
| `Sandbox Warehouse` | Separate, 1-click resettable demonstration warehouse with unrestricted Role Switcher and an independent `500`-active-SKU ceiling. NOT `Custom Warehouse`. |
| `SKU` | Uniquely coded catalog item within a warehouse tracked in integer `Base UoM` units with an optional unique barcode, `SKU Category`, metric weight/dimensions, batch/expiry flags, and optional thumbnail (`≤ 2 MB`). NOT `Batch` and NOT `SKU Packaging`. |
| `SKU Category` | Organizational classification grouping `SKU` items within a warehouse for catalog filtering and reporting without restricting physical storage or stock movements. NOT `Zone`. |
| `SKU Packaging` | Named packaging tier for a `SKU` (such as Box or Case) defining an integer conversion multiplier (`≥ 2`) to the SKU's `Base UoM`, optional metric weight/dimensions, and an optional unique warehouse barcode, whose multiplier becomes immutable once referenced by stock or documents. NOT a nested LPN container hierarchy. |
| `Soft Freeze` | Reversible operational hold (`is_frozen`) placed on an active `Bin` rather than a product `Batch`. NOT `Batch Hold`. |
| `Zone` | Named, typed operational area within a warehouse (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`). NOT `SKU Category` and NOT `Bin`. |
