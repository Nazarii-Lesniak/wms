---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-09"
feature_size: "M"
target_surfaces: [backend-service, web-frontend]
---

# Software Architecture Document — warehouse-topology

<!-- 12 Arc42 sections. Empty section → <!-- N/A: <one-line reason> -->. -->
<!-- C4 Context (L1) lives inline in §3. C4 Container (L2) lives inline in §5. -->
<!-- Numbers in §10 come VERBATIM from spec.md §6 NFR — no inventing, no rounding. -->

## 1. Introduction and goals

**Intent.** Deliver the bilingual (`uk` default, `en`), tenant-isolated physical warehouse topology module (`warehouse-topology`, Wave 3) so a `System Administrator` can configure typed `Zone`s (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`) and 5-level addressed `Bin`s (`Zone -> Aisle -> Rack -> Tier -> Slot`) individually or via an atomic snake-route Bulk Bin Generator under strict active-Bin quotas, a `Warehouse Manager / Supervisor` can place or lift `Soft Freeze` holds backed by an append-only audit trail, and all 9 active warehouse roles can browse and search topology read-only on mobile and desktop—unlocking Step 5 (`inventory`) while staying parallel-safe with Step 4 (`catalog`).

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Concurrency, quota & address integrity** — `0` active-Bin quota breaches (`> 100` on Free `Custom Warehouse` or `> 200` on `Sandbox Warehouse`) and `0` duplicate canonical barcode addresses under concurrent creation/reactivation, backed by strict cross-tenant isolation and role-split server-side verification.
2. **Responsive topology reads & atomic writes within `$0` serverless bounds** — `p95 ≤ 200 ms` topology browse/filter/search (up to 500 Bins), `p95 ≤ 250 ms` single Zone/Bin write & Soft Freeze, and `p95 ≤ 800 ms` Bulk Bin Generator (up to 100 Bins) at `≥ 20 req/s` per instance and `99.5%` monthly availability.
3. **Mobile & desktop bilingual layout stability and parity** — `CLS ≤ 0.1` and touch targets `≥ 44px` on mobile (`< 768px`) with 100% functional parity across desktop and mobile in `uk` (default) and `en`.

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| `System Administrator` | Rapidly configures typed `Zone`s, 5-level `Bin`s, metric capacity limits, Bulk Bin Generator (`Pick Sequence`), and `Bin` lifecycle (deactivate / reactivate / hard-delete unused) within quota guards | No |
| `Warehouse Manager / Supervisor` | Places and lifts `Soft Freeze` holds with mandatory structured Reason Codes and audits newest-first append-only freeze history | No |
| Operational read-only roles (`Picker / Storekeeper`, `WMS Operator / Dispatcher`, `Receiver`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor`) | Browses, filters, and searches `Zone`s, `Bin` canonical barcode addresses, `Pick Sequence`, active/inactive status, and `Soft Freeze` history read-only on phone or desktop | No |
| Tech Lead | SAD approval, Wave 3 parallel-safety boundary, lock-order & ADR sign-off | Yes |
| Security Lead | Role-split mutation boundaries, cross-tenant hide-existence, bulk rate-limit & append-only audit review | Yes |

<!-- Decision overrides (¶4) — populated by the critic resolution loop, empty otherwise. -->

## 2. Constraints

**Technical.**
- **Runtime & language:** Node.js `26.x`, TypeScript `7.0.2` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`), PNPM `>=10.0.0` (CI pinned to PNPM `12`).
- **Web framework & UI:** Next.js `16.5.0` App Router (Turbopack with `experimental.turbopackPluginRuntimeStrategy: "forceWorkerThreads"`, `typedRoutes: true`, `src/proxy.ts`), React `19.3.1`, Tailwind CSS `4.3.5`, `next-intl` `4.16.3` (`uk` default, `en`, `localePrefix: "always"`), `next-themes` `0.4.6`, `react-hook-form` `7.93.0` + `@hookform/resolvers` `7.0.12`, Zod `4.6.7`, `@tanstack/react-query` `5.108.6`, `lucide-react` `1.88.0`, `@radix-ui/*` (`checkbox`, `dialog`, `dropdown-menu`, `popover`), `motion` `15.0.1`, Better Auth `1.7.30`.
- **Datastore & ORM:** PostgreSQL `18` (local Docker `postgres:18-alpine` via `pg` `8.23.1`; production Neon Free PostgreSQL `18` via `@neondatabase/serverless` `1.2.2` WebSocket `Pool` + `ws`), Drizzle ORM `0.45.4`, `drizzle-kit` `0.31.11`. `drizzle-orm/neon-http` is banned by Biome across the repository.
- **Quality & testing:** Biome `2.6.10` (no ESLint or `lib/typescript.js` tools; `noImportCycles: "error"` and layer-specific `noRestrictedImports`), Vitest `4.1.12` (unit + integration), Playwright `1.65.2` (desktop + mobile Pixel 7 E2E).

**Organisational.**
- **Zero-budget ceiling (`$0/mo`):** Must run exclusively on Vercel Free + Neon Free (1 GB storage, 100 CU-hrs/mo, 5-minute scale-to-zero) with zero paid external caches, queues, or background cron infrastructure.
- **Team & schedule:** Solo owner/architect (`Nazarii Lesniak`); effort budget `<TBD by PM>` (tracked in §11).
- **Wave 3 parallel safety:** Must ship without importing or adding placeholder tables for Step 4 (`catalog`) or Steps 5–7 (`inventory`, `inbound`, `outbound`, `tasks`).

**Conventions.**
- Canonical contracts: [`AGENTS.md`](../../../AGENTS.md), [`src/modules/AGENTS.md`](../../../src/modules/AGENTS.md), [`src/shared/AGENTS.md`](../../../src/shared/AGENTS.md), [`docs/design-system.md`](../../design-system.md), and foundational ADRs [`docs/adr/0001`](../../adr/0001-core-web-stack-biome-and-zero-budget-infra.md)–[`0003`](../../adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md).
- Biome-enforced 4-layer vertical domain module (`domain` / `application` / `infrastructure` / `presentation` + public `index.ts` facade); thin routing-only `src/app/`.
- Mandatory lock hierarchy: `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`; zero external HTTP calls inside `withTransaction()`.
- App-generated monotonic RFC 9562 UUIDv7 IDs (`generateUuidV7()`), typed `Result<TValue, AppError>` with `APP_ERROR_CODES`, paired raw SQL migrations starting at `0009_<verb>_<entity>.{up,down}.sql`, non-abbreviated identifiers, no `use cache` on authenticated or `warehouse_id`-scoped reads, no `response.statusText` assumptions, and owner-approved `uk`/`en` UI microcopy.

**Regulatory / external.**
- **Data classification:** `internal` (`spec.md` §6.1) — operational warehouse layout, capacity limits, and freeze audit records belonging to a specific tenant warehouse; zero new PII beyond existing actor references (`Account Holder` ID and display name).
- **Access & audit controls:** Every read verifies active warehouse membership (hide-existence denial for non-members); every configuration mutation re-verifies active role `System Administrator`; every `Soft Freeze` / unblock mutation re-verifies active role `Warehouse Manager / Supervisor`; freeze history is strictly append-only; formal security review required before release (`spec.md` §6.1).

## 3. Context and scope

`warehouse-topology` defines the physical map of each tenant warehouse inside the bilingual (`uk` default, `en`) WMS application: typed `Zone`s, 5-level canonically addressed `Bin`s (`Zone -> Aisle -> Rack -> Tier -> Slot`) with snake-route `Pick Sequence` and optional metric capacity limits, atomic active-Bin quotas (`100` on Free `Custom Warehouse`, `200` on `Sandbox Warehouse`), and `Warehouse Manager / Supervisor`-only `Soft Freeze` controls with an append-only audit trail. The trust boundary terminates at the authenticated, warehouse-scoped WMS application: every request from desktop or mobile browsers must pass live session, active membership, and active-role checks before reading or mutating any warehouse's topology data.

<!-- brownfield: explorer scan at HEAD 074428b (docs/architecture-map.md reflects_commit 645d1cb is stale post Step 2 auth-warehouses-shell; run /sdd:survey to refresh) -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| `System Administrator` | Person | Creates, edits, and deletes empty `Zone`s; creates/edits individual `Bin`s; runs the atomic Bulk Bin Generator; deactivates, reactivates, and hard-deletes unused `Bin`s within active-Bin quotas |
| `Warehouse Manager / Supervisor` | Person | Places and lifts `Soft Freeze` holds on active `Bin`s with mandatory Reason Codes and inspects newest-first append-only freeze history |
| Operational read-only roles (`Picker / Storekeeper`, `WMS Operator / Dispatcher`, `Receiver`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor`) | Person | Browses, filters, and searches `Zone`s and `Bin`s and inspects `Bin` metadata and `Soft Freeze` history read-only on phone or desktop |
| Primary PostgreSQL 18 Database | SystemDb (external managed DB in prod: Neon Free; local: Docker) | Persists `Zone`s, `Bin`s, append-only `Soft Freeze` history, durable bulk-generator rate-limit events, and existing tenant/membership/role records |
| Third-party external services (Redis, queues, label printers, ERP) | System (external) — **Deliberately excluded in v1** | None (`$0` hosting ceiling rules out external Redis/queues; label printing belongs to Steps 6–7; auth and warehouse membership are internal sibling modules within the same WMS deployable shown at L2 in §5) |

**C4 Context (L1):**

```mermaid
C4Context
    title warehouse-topology — System Context

    Person(sys_admin, "System Administrator", "Configures typed Zones, 5-level Bins, Bulk Bin Generator, and Bin lifecycle within active-Bin quotas")
    Person(supervisor, "Warehouse Manager / Supervisor", "Places and lifts Soft Freeze holds with mandatory Reason Codes and inspects freeze history")
    Person(floor_roles, "Operational Read-Only Roles", "Picker / Storekeeper, WMS Operator / Dispatcher, Receiver, Checker, Packer, Loader / Shipper, Inventory Auditor")

    System(wms_app, "WMS Web Application (warehouse-topology)", "Next.js 16 modular monolith managing tenant-isolated Zones, 5-level Bins, Pick Sequence, quotas, and Soft Freeze audit trails")
    SystemDb(postgres_db, "Primary PostgreSQL 18 Database", "Neon Free PG 18 (prod) / Docker PG 18 (local) storing topology, freeze history, bulk rate-limit logs, and tenant/role state")

    Rel(sys_admin, wms_app, "Configures Zones, Bins, bulk ranges, and Bin lifecycle", "HTTPS")
    Rel(supervisor, wms_app, "Places/lifts Soft Freeze and inspects freeze history", "HTTPS")
    Rel(floor_roles, wms_app, "Browses, searches, and inspects Zones and Bins read-only", "HTTPS")
    Rel(wms_app, postgres_db, "Reads and atomically writes topology, quotas, and freeze history", "Pooled WebSocket / TCP SQL")
```

## 4. Solution strategy

**Target surfaces:** `[backend-service, web-frontend]` (declared in frontmatter; read downstream by `sequences`, `data-model`, `api`, `screens`, `tasks`, `plan-tests`, and `review`). Both surfaces deploy inside the existing Next.js `16.5.0` App Router modular monolith (`docs/adr/0001`, `docs/adr/0002`), delivering mobile (`< 768px`) and desktop (`>= 1024px`) parity per `ux-flows.md` (`SCR-01`–`SCR-07`) and `docs/design-system.md`.

**Top strategic choices (the seeds for ADRs):**

1. **Hybrid SSR Topology Directory, Server Actions & Focused Client Islands (`ADR-0001`)** — `force-dynamic` Server Components verify live session, membership, and active role without `use cache`, preserving `SCR-01` search/filter state in URL query parameters (`p95 <= 200 ms`, `CLS <= 0.1`); Zod-validated `"use server"` Server Actions execute all mutations; thin Client Islands isolate `SCR-02`–`SCR-07` forms, dialogs, and live bulk-count preview on top of `src/shared/ui/`.
2. **Dedicated Physical Topology Schema & Append-Only Freeze Events (`ADR-0002`)** — Persist physical topology in three normalized single-owner tables (`zones`, `bins`, and append-only `bin_freeze_events`) with strict `NOT NULL` physical columns, `UNIQUE(warehouse_id, canonical_address)` across active + inactive rows, and `ON DELETE CASCADE` from `warehouses(id)`—keeping Wave 3 completely free of Step 5 virtual-location columns (`spec.md` §3 Non-goals).
3. **Warehouse-Row Pessimistic Serialization for Active-Bin Quotas & Pick Sequence (`ADR-0003`)** — Serialize concurrent Bin creations, Bulk Bin Generator batches, reactivations, and populated-Zone guards via `warehouses.lockWarehouseForUpdate(tx, warehouseId)` (`SELECT id, is_sandbox ... FOR UPDATE`) inside `withTransaction()`, following `AGENTS.md` lock ordering (`warehouses -> ... -> bins`) to guarantee `0` quota breaches (`100` Custom / `200` Sandbox) and deterministic `MAX(pick_sequence) + 10` assignment.
4. **Transactional IoC `BinOccupancyPort` for Wave 3 Parallel Safety (`ADR-0004`)** — Check `Soft Freeze` history live against `bin_freeze_events` while delegating stock and warehouse-task occupancy/history checks (`AC-09`) to an acyclic read-only `BinOccupancyPort` executed inside `tx`, defaulting to `noopBinOccupancyProvider` in Wave 3 (verified via controlled test doubles) and wired to live `inventory`/`tasks` queries in Steps 5–7 without circular imports or placeholder tables.
5. **PostgreSQL Sliding-Window Attempt Log for Bulk-Generator Rate Limiting (`ADR-0005`)** — Enforce `AC-06b` (`<= 10` Bulk Bin Generator attempts per `Account Holder` in a trailing 60-second window across Custom + Sandbox combined) via a topology-owned `topology_bulk_rate_limit_events` table committed in a short pre-flight transaction with per-user advisory locking and opportunistic expired-row cleanup—providing exact sliding-window semantics at `$0` cost without blocking Neon Free scale-to-zero.

Each tactical decision in §5–§8 traces directly to these pillars.

## 5. Building block view

`warehouse-topology` adheres to the repository's Biome-enforced **4-layer vertical domain monolith** (`docs/adr/0002`, `src/modules/AGENTS.md`): thin routing-only pages under `src/app/[locale]/w/[warehouseId]/topology/` delegating all logic to `src/modules/topology/` via its public `index.ts` facade (`ADR-0006`). Inside `src/modules/topology/`, `domain/` holds pure TypeScript invariants (zone/bin segment normalization, canonical barcode formatting, immutable `Tier Level` derivation, snake-route `Pick Sequence` ordering, freeze Reason Code unions, `TOPOLOGY_ERROR_REASONS`, and `BinOccupancySnapshot`); `application/` orchestrates transactional use cases returning `Result<TValue, AppError>` and defines `BinOccupancyPort` (`ADR-0004`); `infrastructure/` owns Drizzle repositories for `zones`, `bins`, `bin_freeze_events` (`ADR-0002`), and `topology_bulk_rate_limit_events` (`ADR-0005`); and `presentation/` holds Zod schemas, `"use server"` Server Actions, localized error mapping, and responsive Client Islands composing `src/shared/ui/` (`ADR-0001`). Two targeted extensions in `src/modules/warehouses` unlock all-9-roles Workspace Shell navigation (`roles.ts` / `module-access.ts`) and lock-ordered warehouse serialization (`lockWarehouseForUpdate(tx, warehouseId)`, `ADR-0003`, `ADR-0006`).

**Internal decomposition:**

```text
src/
├── app/[locale]/w/[warehouseId]/topology/
│   ├── page.tsx                     # SCR-01 Topology Directory (force-dynamic RSC, URL filter state)
│   ├── loading.tsx                  # Layout-matched PageSkeleton (CLS <= 0.1)
│   └── bins/[binId]/page.tsx        # SCR-03 Bin Detail & Freeze History (RSC, preserves SCR-01 filter return link)
└── modules/
    ├── warehouses/                  # Minimal Step 2 extensions (ADR-0003, ADR-0006)
    │   ├── domain/roles.ts          # Enable topology nav item for all 9 active roles (remove "Coming soon")
    │   └── index.ts                 # Export lockWarehouseForUpdate(tx, warehouseId)
    └── topology/
        ├── domain/                  # Pure TS: canonical address, Tier Level, snake-route generator, freeze rules, BinOccupancySnapshot
        ├── application/             # Use cases (Result<T, AppError>), BinOccupancyPort + noopBinOccupancyProvider, quota & readiness orchestration
        ├── infrastructure/          # Drizzle repositories (zones, bins, bin_freeze_events, topology_bulk_rate_limit_events)
        ├── presentation/            # Zod schemas, Server Actions, error mapping, Client Islands (SCR-01..SCR-07)
        ├── service.ts               # Default port wiring + setBinOccupancyProvider()
        └── index.ts                 # Public facade (UI reads/actions + applyAutomaticShortPickFreeze(tx, ...) for Steps 7-8)
```

**C4 Container (L2):**

```mermaid
C4Container
    title warehouse-topology — Containers

    Person(sys_admin, "System Administrator", "Configures Zones, 5-level Bins, Bulk Bin Generator, and Bin lifecycle")
    Person(supervisor, "Warehouse Manager / Supervisor", "Places and lifts Soft Freeze holds and inspects freeze history")
    Person(floor_roles, "Operational Read-Only Roles", "7 warehouse floor roles browsing and searching topology read-only")

    Container_Boundary(wms_monolith, "WMS Next.js 16 Monolith") {
        Container(web_ui, "Topology Web UI (web-frontend)", "Next.js 16 App Router RSC, React 19, Tailwind CSS 4, src/shared/ui/", "Responsive desktop/mobile SCR-01..SCR-07 directory, forms, bulk preview, and freeze timeline")
        Container(topology_service, "Topology Service (backend-service)", "TypeScript 7, Drizzle ORM 0.45, Zod 4.6", "src/modules/topology: Zones, Bins, snake-route generator, active-Bin quotas, Soft Freeze, BinOccupancyPort, sliding-window rate limiter")
        Container(auth_module, "Auth Module", "Better Auth 1.7, TypeScript", "Session and Account Holder verification via src/modules/auth facade")
        Container(warehouses_module, "Warehouses Module", "TypeScript, Drizzle ORM", "9-role Workspace Shell nav, membership and active-role re-verification, lockWarehouseForUpdate(tx)")
    }

    ContainerDb(postgres_db, "Primary PostgreSQL 18 Database", "Neon Free PG 18 (prod) / Docker PG 18 (local)", "zones, bins, bin_freeze_events, topology_bulk_rate_limit_events, warehouses, warehouse_memberships, users")

    Rel(sys_admin, web_ui, "Manages Zones, Bins, bulk generation, and Bin lifecycle", "HTTPS")
    Rel(supervisor, web_ui, "Places/lifts Soft Freeze and views freeze history", "HTTPS")
    Rel(floor_roles, web_ui, "Browses, filters, and inspects Zones and Bins", "HTTPS")
    Rel(web_ui, auth_module, "Verifies active session", "In-process facade call")
    Rel(web_ui, warehouses_module, "Verifies warehouse membership, active role, and 9-role shell nav", "In-process facade call")
    Rel(web_ui, topology_service, "Loads filtered topology and invokes Server Actions", "In-process RSC / Server Actions")
    Rel(topology_service, auth_module, "Re-verifies authenticated Account Holder on mutations", "In-process facade call")
    Rel(topology_service, warehouses_module, "Re-verifies active role and acquires warehouse row lock inside tx", "In-process facade call")
    Rel(topology_service, postgres_db, "Reads/writes zones, bins, freeze events, and rate-limit logs", "Pooled WebSocket / TCP SQL")
    Rel(warehouses_module, postgres_db, "Reads memberships and locks warehouses row FOR UPDATE", "Pooled WebSocket / TCP SQL")
    Rel(auth_module, postgres_db, "Verifies sessions and Account Holder records", "Pooled WebSocket / TCP SQL")
```

## 6. Runtime view

The two critical runtime flows below seed the main concurrency, rate-limiting, role-split, and append-only audit invariants (`ADR-0003`, `ADR-0005`, `ADR-0006`); the downstream `/sdd:sequences` stage expands §6 to cover all 16 acceptance criteria (`AC-01`–`AC-14`).

### US-01 — Create, Edit, and Delete Typed Zones

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: active System Administrator on SCR-01 opens SCR-02 (create/edit) or SCR-06 (delete)
    U->>UI: Submit Zone create, edit, or delete request
    UI->>S: Request Zone mutation in active warehouse
    S->>D: Verify active session, warehouse membership, and System Administrator role
    alt Unauthorized or stale active role
        D-->>S: Permission denied
        S-->>UI: Plain-language role permission denial
        UI-->>U: Show role denial on SCR-02 or SCR-06 (no Zone changed)
    else Active role is System Administrator
        D-->>S: Authorized warehouse context
        alt Create or Edit Zone
            S->>S: Trim and normalize zone code to uppercase and validate syntax (2-8 ASCII), display name, and operational type
            alt Invalid syntax, blank display name, or unrecognized operational type
                S-->>UI: Field validation error
                UI-->>U: Show inline field error on SCR-02 (no Zone changed)
            else Valid Zone input
                S->>D: Begin transaction, check warehouse zone-code uniqueness and populated-Zone Bin count
                alt Duplicate zone code in warehouse
                    D-->>S: Duplicate zone code conflict
                    S-->>UI: Plain-language duplicate zone code error
                    UI-->>U: Show inline code error on SCR-02 (no Zone changed)
                else Populated Zone code or operational type change attempted
                    D-->>S: Zone contains at least one active or inactive Bin
                    S-->>UI: Plain-language populated-Zone immutability block
                    UI-->>U: Show immutability block on SCR-02 (no Zone changed)
                else Allowed create or update (full edit if empty, display name only if populated)
                    S->>D: Write Zone record and commit transaction
                    Note over S,D: persists zones (unique warehouse_id + code, Bin count lookup by warehouse_id + zone_id)
                    D-->>S: Zone persisted
                    S-->>UI: Confirmed saved Zone
                    UI-->>U: Confirm save and return to SCR-01
                end
            end
        else Delete Zone
            S->>D: Begin transaction, lock warehouse context, and count active plus inactive Bins in target Zone
            alt Zone contains any active or inactive Bin
                D-->>S: Populated Zone count greater than zero
                S-->>UI: Plain-language block stating Zone must contain zero active and zero inactive Bins
                UI-->>U: Show deletion block on SCR-06 (Zone unchanged)
            else Zone contains zero active and zero inactive Bins
                S->>D: Permanently delete empty Zone record and commit transaction
                Note over S,D: persists zones deletion (lookup bins by warehouse_id + zone_id before delete)
                D-->>S: Empty Zone deleted
                S-->>UI: Confirmed Zone deletion
                UI-->>U: Confirm deletion and return to SCR-01
            end
        end
    end
    Note over U,UI: Postcondition: Zone state reflects only valid, role-authorized, and immutability-safe changes
```

### US-02 — Create Individual 5-Level Bin

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: active System Administrator opens SCR-04 from SCR-01 and selects an existing Zone
    U->>UI: Submit 5-level Bin segments, storage mode, optional Pick Sequence, and optional metric limits
    UI->>S: Request individual Bin creation in active warehouse
    S->>D: Verify active session, warehouse membership, and System Administrator role
    alt Unauthorized or stale active role
        D-->>S: Permission denied
        S-->>UI: Plain-language role permission denial
        UI-->>U: Show role denial on SCR-04 (zero Bins created)
    else Active role is System Administrator
        D-->>S: Authorized warehouse context
        S->>S: Normalize segments (zero-pad single-digit Aisle/Rack, uppercase Slot), validate syntax, Pick Sequence, and metric limits, and derive Tier Level (1..99)
        alt Invalid segment syntax, Pick Sequence, or metric capacity limits
            S-->>UI: Field validation error
            UI-->>U: Show inline field error on SCR-04 (zero Bins created)
        else Valid Bin input
            S->>D: Begin transaction and acquire warehouse row lock FOR UPDATE
            D-->>S: Locked warehouse record (Custom cap 100 or Sandbox ceiling 200)
            S->>D: Read target Zone, active Bin count, max Pick Sequence across active plus inactive Bins, and check canonical address uniqueness
            alt Free Custom Warehouse already at 100 active Bins
                D-->>S: Active Bin quota reached (100)
                S->>D: Rollback transaction
                S-->>UI: Plain-language Free-tier 100-active-Bin quota full block
                UI-->>U: Show quota block on SCR-04 (zero Bins created)
            else Sandbox Warehouse already at 200 active Bins
                D-->>S: Sandbox active Bin ceiling reached (200)
                S->>D: Rollback transaction
                S-->>UI: Plain-language 200-active-Bin Sandbox ceiling block with deactivate or reset guidance
                UI-->>U: Show Sandbox ceiling block on SCR-04 (zero Bins created)
            else Canonical barcode address duplicates an existing active or inactive Bin
                D-->>S: Canonical address uniqueness conflict
                S->>D: Rollback transaction
                S-->>UI: Inline duplicate canonical barcode address error
                UI-->>U: Show address conflict error on SCR-04 (zero Bins created)
            else Quota fits and canonical address is unique
                S->>S: Auto-assign max Pick Sequence plus 10 if omitted in a Storage Zone (leave unset in non-Storage Zones)
                S->>D: Insert active Bin record and commit transaction
                Note over S,D: persists bins (unique warehouse_id + canonical_address, active count by warehouse_id + is_active, max pick_sequence by warehouse_id)
                D-->>S: Bin persisted
                S-->>UI: Confirmed created Bin with canonical barcode address
                UI-->>U: Confirm creation and return to SCR-01
            end
        end
    end
    Note over U,UI: Postcondition: active Bin exists with immutable canonical barcode address and derived Tier Level within warehouse quota
```

### US-02 — Edit Individual Bin Mutable Attributes

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: active System Administrator opens SCR-04 for an existing Bin from SCR-01 or SCR-03 (canonical address and Tier Level locked)
    U->>UI: Submit updated storage mode, Pick Sequence, or metric capacity limits
    UI->>S: Request Bin attribute update in active warehouse
    S->>D: Verify active session, warehouse membership, and System Administrator role
    alt Unauthorized or stale active role
        D-->>S: Permission denied
        S-->>UI: Plain-language role permission denial
        UI-->>U: Show role denial on SCR-04 (no Bin changed)
    else Active role is System Administrator
        D-->>S: Authorized warehouse context
        S->>S: Validate storage mode, Pick Sequence (integer >= 1 or blank), and metric limits (> 0 up to 2 decimals or blank)
        alt Invalid Pick Sequence or metric capacity limits
            S-->>UI: Field validation error
            UI-->>U: Show inline field error on SCR-04 (no Bin changed)
        else Valid mutable attribute input
            S->>D: Begin transaction and lock target Bin row FOR UPDATE scoped by warehouse
            alt Target Bin is currently Soft Frozen
                D-->>S: Bin has active Soft Freeze
                S->>D: Rollback transaction
                S-->>UI: Plain-language block stating Supervisor must lift Soft Freeze before topology edits
                UI-->>U: Show Soft Freeze block on SCR-04 (no Bin changed)
            else Target Bin is inactive
                D-->>S: Bin is inactive
                S->>D: Rollback transaction
                S-->>UI: Plain-language block stating inactive Bin must be reactivated before editing
                UI-->>U: Show inactive block on SCR-04 (no Bin changed)
            else Target Bin is active and unfrozen
                S->>D: Update storage mode, Pick Sequence, and metric limits (keeping canonical address and Tier Level unchanged) and commit
                Note over S,D: persists bins update (row lock by warehouse_id + id)
                D-->>S: Bin updated
                S-->>UI: Confirmed updated Bin
                UI-->>U: Confirm save and return to SCR-01 or SCR-03
            end
        end
    end
    Note over U,UI: Postcondition: mutable Bin attributes updated while canonical barcode address and derived Tier Level remain immutable
```

**Critical flow 1: Atomic Bulk Bin Generation (Rate-Limit, Quota & Collision Guards)**

```mermaid
sequenceDiagram
    actor Admin as System Administrator
    participant UI as Topology Web UI
    participant Topology as Topology Service
    participant Auth as Auth Module
    participant Warehouses as Warehouses Module
    participant DB as Primary PostgreSQL 18 Database

    Admin->>UI: Submit Bulk Bin Generator ranges and shared limits (SCR-05)
    UI->>Topology: Request bulk bin generation
    Topology->>Auth: Verify active session and Account Holder
    Auth-->>Topology: Authenticated Account Holder
    Topology->>Warehouses: Verify active membership and System Administrator role
    alt Unauthorized or stale role
        Warehouses-->>Topology: Permission denied
        Topology-->>UI: Plain-language role denial
        UI-->>Admin: Display role permission denial (zero Bins created)
    else Active role is System Administrator
        Warehouses-->>Topology: Authorized membership context
        Topology->>DB: Pre-flight tx: advisory lock per user, delete rate-limit rows older than 60s, count trailing 60s attempts
        alt 10 or more attempts in trailing 60s
            DB-->>Topology: Rate limit reached with oldest attempt timestamp
            Topology-->>UI: Rate-limited error with exact retry wait seconds
            UI-->>Admin: Show cooldown message (zero Bins created)
        else Fewer than 10 attempts in trailing 60s
            Topology->>DB: Insert bulk attempt event and commit pre-flight tx
            DB-->>Topology: Attempt recorded
            Topology->>Topology: Validate range bounds (1..100), limits, and build snake-route canonical addresses
            alt Invalid range or batch exceeds 100 Bins
                Topology-->>UI: Inline range or limit validation error
                UI-->>Admin: Show inline error (zero Bins created, attempt remains counted)
            else Valid batch payload
                Topology->>DB: Begin main topology transaction
                Topology->>Warehouses: Acquire warehouse row lock FOR UPDATE in tx
                Warehouses->>DB: Lock target warehouse row and read isSandbox flag
                DB-->>Warehouses: Locked warehouse state
                Warehouses-->>Topology: Locked warehouse (Custom cap 100 or Sandbox cap 200)
                Topology->>DB: Read target Zone, active Bin count, max Pick Sequence, and check active+inactive address collisions
                alt Quota exceeded or canonical address collision
                    DB-->>Topology: Quota overflow or conflicting canonical address
                    Topology->>DB: Rollback main transaction
                    Topology-->>UI: Atomic rejection naming remaining quota or conflicting barcode
                    UI-->>Admin: Show atomic rejection (zero partial Bins created)
                else Quota fits and zero address collisions
                    Topology->>DB: Batch-insert Bins with snake-route Pick Sequence (max + 10, step +10) and commit
                    DB-->>Topology: Batch committed
                    Topology-->>UI: Confirmed total Bins created
                    UI-->>Admin: Refresh SCR-01 directory and confirm created count
                end
            end
        end
    end
```

### US-04 — Softly Deactivate or Hard-Delete Bin

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: active System Administrator opens SCR-06 confirmation dialog from SCR-01 or SCR-03 to deactivate or hard-delete a Bin
    U->>UI: Confirm Bin deactivation or hard-deletion on SCR-06
    UI->>S: Request Bin deactivation or hard-deletion in active warehouse
    S->>D: Verify active session, warehouse membership, and System Administrator role
    alt Unauthorized or stale active role
        D-->>S: Permission denied
        S-->>UI: Plain-language role permission denial
        UI-->>U: Show role denial on SCR-06 (Bin unchanged)
    else Active role is System Administrator
        D-->>S: Authorized warehouse context
        S->>D: Begin transaction and lock target Bin row FOR UPDATE scoped by warehouse
        alt Target Bin currently has an active Soft Freeze
            D-->>S: Bin is Soft Frozen
            S->>D: Rollback transaction
            S-->>UI: Plain-language block stating Supervisor must lift Soft Freeze before deactivation or deletion
            UI-->>U: Show Soft Freeze block on SCR-06 (Bin unchanged)
        else Target Bin is unfrozen
            S->>D: Evaluate cross-module occupancy boundary in tx (stock balance, movements, open and completed tasks) and live Soft Freeze history count
            alt Softly Deactivate active Bin
                alt Bin holds current stock balance or is referenced by an open warehouse task
                    D-->>S: Active stock or open-task occupancy detected
                    S->>D: Rollback transaction
                    S-->>UI: Plain-language occupancy block naming active stock or open-task invariant
                    UI-->>U: Show occupancy block on SCR-06 (Bin remains active)
                else Zero current stock and zero open tasks
                    S->>D: Mark Bin inactive (frees one active-Bin quota slot) and count remaining active unfrozen Bins warehouse-wide for Zone operational type
                    Note over S,D: persists bins status update (readiness count by warehouse_id + zone_type + is_active + is_frozen)
                    S->>D: Commit transaction
                    D-->>S: Deactivation committed with remaining readiness count
                    S-->>UI: Confirmed deactivation (plus non-blocking readiness warning flag if remaining count is 0)
                    UI-->>U: Return to SCR-01 or SCR-03 with confirmation and optional readiness warning
                end
            else Hard-Delete unused Bin (active or inactive)
                alt Bin has any current or historical movement, open or completed task, or Soft Freeze history record
                    D-->>S: Historical movement, task, or Soft Freeze history exists
                    S->>D: Rollback transaction
                    S-->>UI: Plain-language block instructing admin to softly deactivate instead to preserve audit history
                    UI-->>U: Show audit-preservation block on SCR-06 (Bin unchanged)
                else Completely unused empty Bin with zero Soft Freeze history
                    S->>D: Permanently delete Bin and (if previously active) count remaining active unfrozen Bins warehouse-wide for Zone operational type
                    Note over S,D: persists bins deletion (checks bin_freeze_events by warehouse_id + bin_id before delete)
                    S->>D: Commit transaction
                    D-->>S: Deletion committed with remaining readiness count
                    S-->>UI: Confirmed hard-deletion (plus non-blocking readiness warning flag if remaining count is 0)
                    UI-->>U: Return to SCR-01 with confirmation and optional readiness warning
                end
            end
        end
    end
    Note over U,UI: Postcondition: occupied or historically used Bins are protected and unused or cleared Bins transition safely with readiness feedback
```

### US-04 — Reactivate Inactive Bin

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: active System Administrator opens SCR-06 from SCR-01 or SCR-03 to reactivate an inactive Bin
    U->>UI: Confirm Bin reactivation on SCR-06
    UI->>S: Request Bin reactivation in active warehouse
    S->>D: Verify active session, warehouse membership, and System Administrator role
    alt Unauthorized or stale active role
        D-->>S: Permission denied
        S-->>UI: Plain-language role permission denial
        UI-->>U: Show role denial on SCR-06 (Bin remains inactive)
    else Active role is System Administrator
        D-->>S: Authorized warehouse context
        S->>D: Begin transaction and acquire warehouse row lock FOR UPDATE
        D-->>S: Locked warehouse record (Custom cap 100 or Sandbox ceiling 200)
        S->>D: Lock target Bin row FOR UPDATE and count active Bins in warehouse
        alt Free Custom Warehouse already at 100 active Bins
            D-->>S: Active Bin quota reached (100)
            S->>D: Rollback transaction
            S-->>UI: Plain-language Free-tier 100-active-Bin quota full block
            UI-->>U: Show quota block on SCR-06 (Bin remains inactive)
        else Sandbox Warehouse already at 200 active Bins
            D-->>S: Sandbox active Bin ceiling reached (200)
            S->>D: Rollback transaction
            S-->>UI: Plain-language 200-active-Bin Sandbox ceiling block with deactivate or reset guidance
            UI-->>U: Show Sandbox ceiling block on SCR-06 (Bin remains inactive)
        else Bin is already active or not found in warehouse
            D-->>S: Bin not inactive in target warehouse
            S->>D: Rollback transaction
            S-->>UI: Plain-language state block
            UI-->>U: Show state error on SCR-06 (no state changed)
        else Quota available and Bin is inactive
            S->>D: Restore Bin status to active and commit transaction
            Note over S,D: persists bins reactivation (active count by warehouse_id + is_active under warehouse row lock)
            D-->>S: Bin reactivated
            S-->>UI: Confirmed active Bin
            UI-->>U: Confirm reactivation and return to SCR-01 or SCR-03
        end
    end
    Note over U,UI: Postcondition: Bin is active within warehouse active-Bin quota without exceeding concurrent caps
```

**Critical flow 2: Supervisor Soft Freeze with Append-Only History & Readiness Check**

```mermaid
sequenceDiagram
    actor Supervisor as Warehouse Manager / Supervisor
    participant UI as Topology Web UI
    participant Topology as Topology Service
    participant Auth as Auth Module
    participant Warehouses as Warehouses Module
    participant DB as Primary PostgreSQL 18 Database

    Supervisor->>UI: Submit manual Soft Freeze Reason Code and note (SCR-07)
    UI->>Topology: Request manual Bin Soft Freeze
    Topology->>Auth: Verify active session and Account Holder
    Auth-->>Topology: Authenticated Account Holder
    Topology->>Warehouses: Verify active membership and Warehouse Manager / Supervisor role
    alt Unauthorized or stale role
        Warehouses-->>Topology: Permission denied
        Topology-->>UI: Plain-language role denial
        UI-->>Supervisor: Display permission denial (no state or history changed)
    else Active role is Warehouse Manager / Supervisor
        Warehouses-->>Topology: Authorized supervisor context
        Topology->>Topology: Validate manual Reason Code union and mandatory Other explanation
        alt Invalid Reason Code or blank Other explanation
            Topology-->>UI: Inline Reason Code validation error
            UI-->>Supervisor: Show inline validation error (no history appended)
        else Valid manual freeze input
            Topology->>DB: Begin transaction and lock target Bin row FOR UPDATE
            alt Bin is inactive or already frozen
                DB-->>Topology: Inactive or already-frozen Bin state
                Topology->>DB: Rollback transaction
                Topology-->>UI: Plain-language state block
                UI-->>Supervisor: Show state error (zero duplicate history row)
            else Bin is active and unfrozen
                Topology->>DB: Set is_frozen = true and insert immutable bin_freeze_events row
                Topology->>DB: Count remaining active unfrozen Bins warehouse-wide for Zone operational type
                Topology->>DB: Commit transaction
                DB-->>Topology: Committed freeze state and remaining readiness count
                Topology-->>UI: Confirmed freeze (plus readiness warning flag if remaining count is 0)
                UI-->>Supervisor: Update SCR-01 / SCR-03 and show non-blocking readiness warning if applicable
            end
        end
    end
```

### US-05 — Supervisor Lift Soft Freeze (Unblock Bin)

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: active Warehouse Manager / Supervisor opens SCR-07 from SCR-01 or SCR-03 for an active frozen Bin
    U->>UI: Submit unblock Reason Code and explanation or optional note on SCR-07
    UI->>S: Request Soft Freeze unblock in active warehouse
    S->>D: Verify active session, warehouse membership, and Warehouse Manager / Supervisor role
    alt Unauthorized or stale active role
        D-->>S: Permission denied
        S-->>UI: Plain-language role permission denial
        UI-->>U: Show role denial on SCR-07 (no state or history changed)
    else Active role is Warehouse Manager / Supervisor
        D-->>S: Authorized supervisor context
        S->>S: Validate unblock Reason Code union and mandatory non-blank explanation when Other is selected
        alt Missing or invalid unblock Reason Code or blank Other explanation
            S-->>UI: Inline Reason Code validation error
            UI-->>U: Show inline validation error on SCR-07 (no history appended)
        else Valid unblock input
            S->>D: Begin transaction and lock target Bin row FOR UPDATE scoped by warehouse
            alt Target Bin is inactive
                D-->>S: Bin is inactive
                S->>D: Rollback transaction
                S-->>UI: Plain-language block stating only active Bins can be frozen or unblocked
                UI-->>U: Show inactive block on SCR-07 (no history appended)
            else Target Bin is already unfrozen
                D-->>S: Bin is already unfrozen
                S->>D: Rollback transaction
                S-->>UI: Plain-language state block stating Bin is already unfrozen
                UI-->>U: Show state error on SCR-07 (zero duplicate history row)
            else Target Bin is active and frozen
                S->>D: Clear Soft Freeze flag and append immutable unblock history record (actor, timestamp, action, Reason Code, note)
                Note over S,D: persists bins is_frozen update and appends bin_freeze_events (indexed by warehouse_id + bin_id + created_at desc)
                S->>D: Commit transaction
                D-->>S: Unblock committed
                S-->>UI: Confirmed unblocked Bin with updated history
                UI-->>U: Refresh SCR-01 or SCR-03 and confirm Soft Freeze lifted
            end
        end
    end
    Note over U,UI: Postcondition: active Bin is unfrozen and append-only freeze history records the accountable unblock event
```

### US-06 — Browse, Filter, Search Topology and Inspect Bin Freeze History

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: authenticated Account Holder opens SCR-01 Topology Directory or direct SCR-03 Bin Detail link on mobile or desktop
    U->>UI: Navigate to warehouse topology or apply Zone, type, barcode search, mode, active, or Soft Freeze filters
    UI->>S: Request filtered topology directory or specific Bin details for target warehouse
    S->>D: Verify active session and active membership in target warehouse
    alt Caller has no active membership in target warehouse
        D-->>S: Non-member access denied
        S-->>UI: Hide-existence access denial (zero cross-tenant disclosure)
        UI-->>U: Redirect or deny without revealing whether warehouse, Zone, or Bin exists
    else Caller holds active membership (any of the 9 active roles)
        D-->>S: Active membership and current selected role
        alt Browse, filter, or search Topology Directory (SCR-01)
            S->>D: Query warehouse-scoped Zones, filtered Bins, current freeze Reason Code, and active-Bin quota count
            Note over S,D: reads zones, bins, and latest freeze reason (informs composite warehouse_id filter and canonical_address search indexes)
            alt Zero matching Zones or Bins
                D-->>S: Empty result set
                S-->>UI: Empty directory state with role-filtered capabilities
                UI-->>U: Render SCR-01 empty or no-match state with filter reset action (mutation controls hidden for unpermitted roles)
            else Matching Zones and Bins found
                D-->>S: Matching Zones and Bins ordered by Pick Sequence and canonical barcode address
                S-->>UI: Directory payload with role-filtered capabilities
                UI-->>U: Render SCR-01 list on mobile or desktop hiding Zone/Bin config and Soft Freeze actions from unpermitted roles
            end
        else Open Bin Detail and Soft Freeze History (SCR-03)
            S->>D: Query warehouse-scoped Bin metadata and append-only Soft Freeze history sorted newest-first with actor display names
            Note over S,D: reads bins and bin_freeze_events (informs warehouse_id + bin_id + created_at desc index)
            alt Bin does not exist in target warehouse
                D-->>S: Bin not found in warehouse
                S-->>UI: Hide-existence not-found response
                UI-->>U: Show not-found state without disclosing cross-tenant records
            else Bin found in target warehouse
                D-->>S: Bin metadata and newest-first append-only Soft Freeze history
                S-->>UI: Bin detail payload with role-filtered capabilities
                UI-->>U: Render SCR-03 full metadata and read-only newest-first freeze timeline preserving SCR-01 filter return link
            end
        end
    end
    Note over U,UI: Postcondition: active members inspect permitted topology read-only while non-members receive zero cross-tenant disclosure
```

### Runtime View Coverage (User Stories & Acceptance Criteria)

**User story coverage (§4):**

| User Story | Runtime flow(s) in §6 |
|---|---|
| `US-01` | `US-01 — Create, Edit, and Delete Typed Zones` |
| `US-02` | `US-02 — Create Individual 5-Level Bin`, `US-02 — Edit Individual Bin Mutable Attributes` |
| `US-03` | `Critical flow 1: Atomic Bulk Bin Generation (Rate-Limit, Quota & Collision Guards)` |
| `US-04` | `US-04 — Softly Deactivate or Hard-Delete Bin`, `US-04 — Reactivate Inactive Bin` |
| `US-05` | `Critical flow 2: Supervisor Soft Freeze with Append-Only History & Readiness Check`, `US-05 — Supervisor Lift Soft Freeze (Unblock Bin)` |
| `US-06` | `US-06 — Browse, Filter, Search Topology and Inspect Bin Freeze History` |

**Acceptance criteria coverage (§5):**

| AC | Shown by | Coverage type |
|---|---|---|
| `AC-01` | `US-01 — Create, Edit, and Delete Typed Zones` (happy paths: create, full/name-only edit, delete empty) | Dedicated flow |
| `AC-01b` | `US-01 — Create, Edit, and Delete Typed Zones` (`alt` invalid syntax / blank name / bad type / duplicate code) | `alt`/`else` branch |
| `AC-02` | `US-01 — Create, Edit, and Delete Typed Zones` (`alt` populated-Zone code/type immutability and delete block) | `alt`/`else` branch |
| `AC-03` | `US-02 — Create Individual 5-Level Bin` & `US-02 — Edit Individual Bin Mutable Attributes` | Dedicated flows |
| `AC-04` | `US-02 — Create Individual 5-Level Bin` & `US-02 — Edit Individual Bin Mutable Attributes` (`alt` validation & duplicate canonical address) | `alt`/`else` branch |
| `AC-05` | `Critical flow 1: Atomic Bulk Bin Generation` (snake-route batch insert & Pick Sequence `max + 10`) | Dedicated flow |
| `AC-06` | `Critical flow 1: Atomic Bulk Bin Generation` (`alt` invalid range / `> 100` / quota overflow / address collision) | `alt`/`else` branch |
| `AC-06b` | `Critical flow 1: Atomic Bulk Bin Generation` (`alt` 10 or more attempts in trailing 60s pre-flight tx) | `alt`/`else` branch |
| `AC-07` | `US-04 — Softly Deactivate or Hard-Delete Bin` & `US-04 — Reactivate Inactive Bin` (including readiness warning) | Dedicated flows |
| `AC-08` | `US-02` (Custom 100 cap, frozen/inactive edit block) & `US-04` (frozen deactivate/delete block, Custom 100 cap on reactivate) | `alt`/`else` branch |
| `AC-09` | `US-02`, `Critical flow 1`, `US-04` (`alt` occupancy/history guards & independent Sandbox 200-Bin ceiling) | `alt`/`else` branch |
| `AC-10` | `Critical flow 2: Supervisor Soft Freeze` & `US-05 — Supervisor Lift Soft Freeze (Unblock Bin)` | Dedicated flows |
| `AC-11` | `Critical flow 2: Supervisor Soft Freeze` & `US-05 — Supervisor Lift Soft Freeze` (`alt` inactive / already-in-state / missing Reason Code or `Other` explanation) | `alt`/`else` branch |
| `AC-12` | All mutating flows (`US-01`, `US-02`, `Critical flow 1`, `US-04`, `Critical flow 2`, `US-05`) (`alt` unauthorized or stale active role) | `alt`/`else` branch |
| `AC-13` | `US-06 — Browse, Filter, Search Topology and Inspect Bin Freeze History` (`SCR-01` & `SCR-03`, role-filtered controls) | Dedicated flow |
| `AC-14` | `US-06 — Browse, Filter, Search Topology and Inspect Bin Freeze History` (`alt` non-member hide-existence denial) | `alt`/`else` branch |

**Notes for downstream stages:**
- **No undeclared participants and no new unrecorded ADRs:** all runtime flows map cleanly onto §5 containers and Accepted `ADR-0001`–`ADR-0006` (the internal transactional `applyAutomaticShortPickFreeze(tx, ...)` facade entrypoint for Steps 7–8 is already locked in `ADR-0006` and has no Step 3 UI flow).
- **Index hints for `/sdd:data-model`:** unique `zones(warehouse_id, code)`, unique `bins(warehouse_id, canonical_address)`, lookup `bins(warehouse_id, zone_id)`, active-quota & readiness `bins(warehouse_id, is_active, is_frozen)`, `MAX(pick_sequence)` / ordering `bins(warehouse_id, pick_sequence, canonical_address)`, newest-first history `bin_freeze_events(warehouse_id, bin_id, created_at desc)`, and trailing-window rate limit `topology_bulk_rate_limit_events(user_id, attempted_at)`.

## 7. Deployment view

`warehouse-topology` introduces **zero new deployable units, queues, caches, or background workers**—it deploys inside the existing Next.js `16.5.0` App Router modular monolith on **Vercel Free** (stateless Node.js `26.x` serverless functions serving `/[locale]/w/[warehouseId]/topology` and `"use server"` Server Actions) connected via pooled `@neondatabase/serverless` WebSocket transactions (`withTransaction()`) to **Neon Free PostgreSQL 18** (`1 GB` storage, `100 CU-hrs/mo`, 5-minute scale-to-zero) in production and Docker `postgres:18-alpine` (`pg.Pool`) in local development and CI. Paired migrations (`0009_+`) apply transactionally via `pnpm db:migrate` prior to serving new routes, and opportunistic expired-row cleanup on `topology_bulk_rate_limit_events` (`ADR-0005`) preserves Neon Free 5-minute scale-to-zero without background cron jobs.

**Monitoring:**
- **Latency telemetry:** Structured server logs (`module="topology"`, `operation`, `warehouseId`, `durationMs`, `outcome`) tracking p95 duration against `spec.md` §6 NFR targets: browse/filter/search `<= 200 ms`, single Zone/Bin write & Soft Freeze `<= 250 ms`, and Bulk Bin Generator `<= 800 ms`.
- **Quota, rate-limit & lock alerts:** Structured warnings on `QUOTA_EXCEEDED`, `RATE_LIMITED` (`topology_bulk_rate_limit_events`), and unexpected PostgreSQL lock waits (`> 2 s`) or `5xx` spikes inspected via Vercel runtime logs and Neon dashboard metrics.
- **CI verification gates:** GitHub Actions runs `pnpm typecheck`, `pnpm lint` (Biome 2 layer rules), `pnpm test:unit`, `pnpm db:migrate -> db:rollback -> db:migrate`, `pnpm test:integration` (concurrency tests against `postgres:18-alpine`), `pnpm test:e2e` (desktop + mobile Pixel 7), and `pnpm build`.

**Scaling thresholds:**
- **Single-table PostgreSQL comfort zone:** `zones`, `bins`, and `bin_freeze_events` stay comfortably under `50 MB` on Neon Free (`1 GB`) up to ~1,000 Free-tier Custom Warehouses (`<= 100` active Bins each) and ~250,000 freeze events with composite `(warehouse_id, ...)` B-tree indexes—zero table partitioning needed in v1.
- **Scale-out triggers:** Partition or archive `bin_freeze_events` by year (or upgrade Neon tier) if total rows exceed `1,000,000` or total database size reaches `700 MB` (70% of Neon Free `1 GB`); introduce keyset pagination on `SCR-01` if warm browse queries approach `200 ms` p95 on warehouses exceeding `500` combined active + inactive Bins.

**Networking & secrets:**
- All client traffic terminates over HTTPS (Vercel TLS); PostgreSQL traffic uses TLS-encrypted Neon WebSocket connections via existing `DATABASE_URL` (zero new environment secrets required).

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Logging & observability | Structured server logs (`module="topology"`, `operation`, `warehouseId`, `actorUserId`, `durationMs`, `outcome`); never expose raw SQL or stack traces to UI clients | `src/modules/AGENTS.md` & §7 |
| Authentication & tenant authorization | RSC pages call `requireWorkspacePageContext()` (hide-existence redirect for non-members); Server Actions call `auth.requireAuth()` -> `warehouses.requireWarehouseContext()` -> `warehouses.assertRole(...)` (`system_administrator` vs `warehouse_manager`); every repository query explicitly filters by verified `warehouse_id` | `src/modules/auth`, `src/modules/warehouses`, `spec.md` §6.1 |
| Error handling | Use cases return typed `Result<TValue, AppError>` reusing `APP_ERROR_CODES` (`VALIDATION_ERROR`, `CONFLICT`, `QUOTA_EXCEEDED`, `LOCATION_FROZEN`, `RATE_LIMITED`, `FORBIDDEN`, `NOT_FOUND`, `UNAUTHORIZED`, `INTERNAL_ERROR`) paired with typed `details.reason` (`TOPOLOGY_ERROR_REASONS`) mapped to `next-intl` keys in `topology/presentation/error-mapping.ts` | `src/shared/errors/index.ts`, Step 2 precedent |
| ID strategy | App-generated monotonic RFC 9562 UUIDv7 via `generateUuidV7()` for `zones`, `bins`, `bin_freeze_events`, and `topology_bulk_rate_limit_events` | `src/shared/ids/index.ts`, `docs/adr/0003` |
| Internationalisation (`i18n`) | Bilingual `uk` (default) & `en` via `next-intl 4.16.3` (`messages/uk.json`, `messages/en.json`) covering Zone types, storage modes, Reason Codes, readiness warnings, and validation/error copy; meaningful copy requires owner approval | `src/shared/i18n/`, `AGENTS.md` |
| Caching & runtime safety | `force-dynamic` on topology routes; strictly no `use cache` on authenticated or `warehouse_id`-scoped queries; inspect numeric `response.status` (never `statusText`) | `AGENTS.md` |
| Rate limiting | Durable PostgreSQL sliding-window log (`topology_bulk_rate_limit_events`, `≤ 10` attempts / trailing `60`s per `Account Holder` across Custom and Sandbox combined) committed in a short pre-flight transaction with opportunistic cleanup | `ADR-0005` |
| Transactions & lock ordering | `withTransaction()` over `pg.Pool` / Neon WebSocket `Pool` (`drizzle-orm/neon-http` banned), strictly obeying `warehouses -> documents -> tasks -> bins/locations -> stock_quants -> stock_ledger`; zero external HTTP calls inside `tx` | `src/shared/db/transaction.ts`, `src/modules/AGENTS.md`, `ADR-0003` |
| UI foundation reuse | Compose existing `src/shared/ui/` primitives and Tailwind CSS v4 `@theme` tokens (`src/app/globals.css`, `responsive-both`, touch targets `≥ 44px`, `CLS ≤ 0.1`); declare any new shared primitives (`Select`, `FilterBar`, `Drawer`, etc.) as `NEW:` in `screens.md` and register in `docs/design-system.md` | `docs/design-system.md`, `ADR-0001` |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Render topology via hybrid SSR, Server Actions, and focused Client Islands | Accepted | §4 |
| 0002 | Model physical topology as dedicated `zones`, `bins`, and append-only `bin_freeze_events` tables | Accepted | §4 |
| 0003 | Serialize active-Bin quotas and Pick Sequences via warehouse-row locking | Accepted | §4 |
| 0004 | Isolate Wave 3 occupancy guards behind a transactional `BinOccupancyPort` | Accepted | §4 |
| 0005 | Enforce bulk generation rate limit via PostgreSQL sliding-window attempt log | Accepted | §4 |
| 0006 | Expose typed topology facade with isolated automatic freeze and minimal warehouses extensions | Accepted | §5 |

ADR files live under `docs/features/warehouse-topology/adr/NNNN-<title>.md`.

## 10. Quality requirements

Each top-3 quality goal from §1 expanded into a testable scenario using verbatim targets from `spec.md` §6 NFR:

**QG-1. Concurrency, quota & address integrity**
- **When:** Multiple parallel `System Administrator` requests concurrently create single `Bin`s, execute the Bulk Bin Generator (up to `100` Bins), or reactivate inactive `Bin`s near the active-Bin cap (`100` on a Free `Custom Warehouse`, `200` on a `Sandbox Warehouse`), submit colliding canonical addresses, exceed the Bulk Bin Generator rate limit, or non-members / stale-role sessions attempt topology reads or mutations.
- **Then:** `0` active-Bin quota breaches (`>100` on Free Custom Warehouse or `>200` on Sandbox Warehouse) and `0` duplicate canonical addresses under concurrent creation/reactivation, zero partial batches on bulk rejection, at most `10` Bulk Bin Generator attempts per `Account Holder` in a trailing `60`-second window across Custom and Sandbox Warehouses combined, and zero cross-tenant disclosures or unauthorized role mutations.
- **How verify:** Vitest integration concurrency test suite (`pnpm test:integration`) running parallel `Promise.all` requests against Docker `postgres:18-alpine` covering the `100` Custom cap, `200` Sandbox ceiling, duplicate canonical addresses across active + inactive rows, trailing 60-second 11th-attempt rejection, cross-tenant hide-existence, and stale-role server denials.

**QG-2. Responsive topology reads, atomic writes & availability within `$0` serverless bounds**
- **When:** Active warehouse members browse, filter, or search a warehouse with up to `500` Bins, a `System Administrator` performs single `Zone`/`Bin` writes or runs the Bulk Bin Generator (up to `100` Bins), or a `Warehouse Manager / Supervisor` places/lifts a `Soft Freeze` under steady load (`≥ 20 req/s` per instance).
- **Then:** Latency `p95 ≤ 200 ms` for topology browse/filter/search (up to `500` Bins), `p95 ≤ 250 ms` for single `Zone`/`Bin` write & `Soft Freeze`, `p95 ≤ 800 ms` for Bulk Bin Generator (up to `100` Bins), throughput `≥ 20 req/s` per instance, and `99.5%` monthly hosted availability (aligned with the `$0` free-tier ceiling).
- **How verify:** Structured `durationMs` telemetry (`module="topology"`) verifying p95 targets on server actions and renders, CI integration / smoke load check asserting `≥ 20 req/s` per instance against PostgreSQL 18, and monthly Vercel Free + Neon Free availability monitoring.

**QG-3. Mobile & desktop bilingual layout stability and parity**
- **When:** Any active warehouse role loads `SCR-01` Topology Directory, opens `SCR-03` Bin Detail & Freeze History, or executes permitted `SCR-02` / `SCR-04`–`SCR-07` flows in `uk` (default) or `en` on desktop (`>= 1024px`) and mobile (`< 768px`, Pixel 7).
- **Then:** `CLS ≤ 0.1` and touch targets `≥ 44px` on mobile (`< 768px`), with 100% functional parity across desktop and mobile viewports.
- **How verify:** Automated Playwright `desktop-chromium` and `mobile-chromium` (Pixel 7) E2E checks (`pnpm test:e2e`) asserting `CLS ≤ 0.1`, bounding-box hit targets `≥ 44px` on mobile interactive controls, and end-to-end Zone/Bin/Bulk/Soft Freeze/Browse flows in both `uk` and `en`.

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| Wave 3 `noopBinOccupancyProvider` left wired when Steps 5–7 (`inventory`/`tasks`) ship, permitting deactivation or deletion of occupied or historically used `Bin`s | High | Add explicit `setBinOccupancyProvider(...)` composition wiring and live `stock_quants` / `stock_ledger` / `tasks` rejection integration tests to Steps 5–7 DoD (`ADR-0004`) | Nazarii Lesniak |
| Brownfield drift: `docs/architecture-map.md` reflects `_scaffold` (`645d1cb`, pre-Step 2) and `src/modules/warehouses/domain/roles.ts` currently restricts `topology` nav to 2 roles with `availableInStep2: false` | Medium | Update `roles.ts` / `module-access.ts` to all 9 active roles with `warehouses` regression tests in Step 3 (`ADR-0006`) and run `/sdd:survey` to refresh `docs/architecture-map.md` | Nazarii Lesniak |
| Neon Free 5-minute scale-to-zero cold starts (~200–500 ms wake latency) can exceed warm `≤ 200 ms` / `≤ 250 ms` p95 targets on the first request after idle suspend | Medium | Stream layout-matched `PageSkeleton` (`CLS ≤ 0.1`), avoid background cron pings that burn 100 CU-hrs/mo (`ADR-0005`), and track p95 on warm traffic (`QG-2`) | Nazarii Lesniak |
| Effort budget and target release date are `<TBD by PM>` in §2 Organisational | Low | Derive concrete ≤1-day atomic task estimates during `/sdd:tasks warehouse-topology` before starting `implement` | Nazarii Lesniak |
| Open product/schema question (`spec.md` §8): Should Free-tier `Custom Warehouse`s also enforce a total (active + inactive) archived-Bin ceiling (e.g., 500 total Bins) to prevent unbounded inactive-Bin sprawl? (Default now: no separate inactive cap in Step 3) | Open question | Resolve before `sdd:data-model`; if adopted, add a total-Bin guard alongside the 100 active-Bin check under `lockWarehouseForUpdate` (`ADR-0003`) | Nazarii Lesniak |
| Open cross-step question (`spec.md` §8): When a `Bin` switches from `dynamic` to `static` in Step 5+ while holding multiple distinct SKUs, should the system block or warn for future putaways? (Default now: Step 3 allows toggling on unfrozen Bins) | Open question | Resolve before Step 5 `sdd:specify`; Step 5 `inventory` enforces the chosen multi-SKU rule | Nazarii Lesniak |

**Accepted debt (acceptable in v1, plan to fix later):**
- `bins` is a dedicated physical table (`ADR-0002`); Step 5 (`inventory`) introduces a thin `locations` / `inventory_locations` bridge unifying physical `bins(id)` with virtual transit locations (`cart_user_<id>`, `external_supplier`, `shipped`, `lost_and_found`).
- `SCR-01` directory queries up to 500 Bins without cursor pagination in v1; keyset pagination activates if combined active + inactive Bins exceed 500 or warm browse latency approaches `200 ms` p95 (§7).
- No public JSON REST Route Handlers in v1 (`ADR-0001` Server Actions); thin Route Handlers can wrap the same `@/modules/topology` application use cases later if an external client is added.
- Local Windows dev sandbox lacks Docker PostgreSQL 18 and `mmdc`; full concurrency integration tests, migration round-trips, and Playwright E2E execute in GitHub Actions CI.

## 12. Glossary

Canonical definitions extracted from [CONTEXT.md](../../../CONTEXT.md) (no new unrecorded domain terms introduced; technical port names like `BinOccupancyPort` are internal architecture identifiers):

| Term | Meaning |
|---|---|
| `Account Holder` | Registered person with active credentials who may own a `Custom Warehouse` and hold `Seat` memberships across zero or more warehouses (`NOT Warehouse Owner`). |
| `Bin` | Physical 5-level addressed warehouse location (`Zone -> Aisle -> Rack -> Tier -> Slot`) with an immutable unique canonical barcode address per warehouse, storage mode (`static` or `dynamic`), optional metric capacity limits, and lifecycle state (`active` / `inactive`, plus `Soft Freeze`) (`NOT a Virtual Location`). |
| `Custom Warehouse` | Isolated tenant workspace created and owned by an `Account Holder`, subject to Free-tier quotas (`1` owned warehouse, `5` `Seat`s, `100` active `Bin`s) (`NOT Sandbox Warehouse`). |
| `Danger Zone` | Isolated destructive-action section restricted strictly to the `Warehouse Owner` that atomically deletes the warehouse and cascades dependent records (`NOT a soft archive`). |
| `Pick Sequence` | Numeric ordering attribute on `Bin`s (auto-assigned in snake-route order by default, stepped by `10` with canonical barcode address as deterministic tie-breaker) defining picker walking path (`NOT a Bin's canonical address code`). |
| `Sandbox Warehouse` | Separate, 1-click resettable demonstration warehouse excluded from the Free `Custom Warehouse` 100-Bin cap and enforcing an independent `200`-active-Bin ceiling (`NOT Custom Warehouse`). |
| `Soft Freeze` | Reversible operational hold (`is_frozen`) placed on an active `Bin` (manually by a `Warehouse Manager / Supervisor` with a mandatory Reason Code, or automatically on a `short-pick` discrepancy) blocking new allocations/putaways while counting toward the active-Bin quota (`NOT Bin deactivation`). |
| `System Administrator` | Fixed operational role responsible for configuring warehouse topology (`Zone`s, `Bin`s, Bulk Bin Generator, `Bin` lifecycle), rules, and staff role grants (`NOT Warehouse Owner`). |
| `Tier Level` | Immutable positive integer rack height (`1..99`, where `1` is the lowest floor level) derived directly from a `Bin`'s 4th canonical address segment (`Tier`) as a putaway preference hint (`NOT a separate editable form field` and `NOT a forklift/MHE access lock`). |
| `Warehouse Manager / Supervisor` | Fixed operational role monitoring dashboards, placing or lifting `Soft Freeze` holds on active `Bin`s, and approving discrepancy or audit adjustments (`NOT System Administrator`). |
| `Zone` | Named, typed operational area within a warehouse (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`) identified by a unique zone code per warehouse (immutable once populated with any active or inactive `Bin`) (`NOT a Bin`). |
| Operational read-only roles | `Picker / Storekeeper`, `WMS Operator / Dispatcher`, `Receiver`, `Checker`, `Packer`, `Loader / Shipper`, and `Inventory Auditor` — active warehouse roles granted read-only browse/search access to `SCR-01` and `SCR-03` with mutation controls hidden (`AC-13`). |
