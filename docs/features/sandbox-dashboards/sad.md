---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
target_surfaces: [backend-service, web-frontend]
---

# Software Architecture Document — sandbox-dashboards

## 1. Introduction and goals

**Intent.** Deliver two capabilities that complete the WMS operational product loop before public launch polish: (1) an on-demand, strictly solo, 1-click resettable `Sandbox Warehouse` seeded deterministically with ~95 days of relative-dated operational data balancing to zero ledger discrepancy so an evaluator can walk through all 9 roles in five minutes without physical scanners or multiple accounts; and (2) bilingual (`uk` default, `en`), mobile-and-desktop dashboards separating live shift execution (**Operational Overview**, 9-second visibility- and idle-gated polling for all 9 roles with strict `Inventory Auditor` redaction) from period-based management analytics (**Analytical Dashboard**, manual refresh only, restricted to `Warehouse Manager / Supervisor` and `System Administrator`).

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Reset & ledger consistency:** Zero `Stock Quant` vs. `Stock Ledger` discrepancy and zero partial-wipe commits across every `Sandbox Warehouse` create or `Sandbox Reset` (including concurrent mutation rejection).
2. **Blind-count secrecy & tenant/role isolation:** Server-side redaction for `Inventory Auditor`, management-only Analytical Dashboard authorization, immediate role-switch cache clearing, 10-minute deduplicated balance-view logging, and strictly solo owner-only `Sandbox Reset`.
3. **Bounded read latency & `$0` compute safety:** p95 ≤ 250 ms Operational Overview and p95 ≤ 600 ms 90-day Analytical Dashboard reads, 0 idle/hidden background polling on Overview, and 0 automatic polling on Analytical Dashboard.

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| `Account Holder` | Launches an on-demand solo `Sandbox Warehouse` without consuming Free-tier `Custom Warehouse` quota | No |
| `Warehouse Owner` | Runs 1-click `Sandbox Reset`, manages solo sandbox settings, and optionally executes `Danger Zone` deletion | No |
| `Warehouse Manager / Supervisor` | Monitors Operational Overview pulse, age notices, and Analytical Dashboard (`Fill Rate`, `ABC Classification`, `Dead Stock`, trends, exceptions, cycle-count accuracy) | No |
| `System Administrator` | Monitors Operational Overview and Analytical Dashboard with admin-scoped quick actions; cannot reset a `Sandbox Warehouse` unless also `Warehouse Owner` | No |
| `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper` | Uses role-adapted Operational Overview queues and resume shortcuts without management stock metrics | No |
| `Inventory Auditor` | Uses strictly redacted Operational Overview (`Blind Recount Task` queues only) without balance or variance leaks | No |
| Tech Lead | SAD, ADR, and migration scope approval | Yes |
| Security Lead | Review of destructive `Sandbox Reset` boundaries, solo-sandbox invite guard, Analytical Dashboard RBAC, and blind-count redaction | Yes |

<!-- Decision overrides (¶4) — carried from spec.md §1 ¶4 and critic resolutions. -->
- Decision override: Retain feature size `M` and route `standard` despite combined `sandbox` and `dashboards` scope — rationale: Step 9 introduces no Step 7 outbound write-path change or new `Short-Pick` event table and keeps analytical projections read-only over existing entities; re-verify task count before `sdd:tasks` and split into `sandbox` and `dashboards` phases if needed.

## 2. Constraints

**Technical.**
- **Runtime & language:** Node.js `26.x`, TypeScript `7.0+` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`), PNPM `>=10.0.0`.
- **Web & UI stack:** Next.js `16.4+` App Router (`src/proxy.ts`, no `use cache` on authenticated or `warehouse_id`-scoped reads), React `19.2+`, Tailwind CSS `4.2+`, `next-intl` `4.0+` (`uk` default, `en`), `@tanstack/react-query` `5.108+`, `lucide-react` `1.88+`, Radix UI primitives; **no charting library is currently installed** (`recharts` / `chart.js` absent).
- **Persistence & authentication:** PostgreSQL `18` (`postgres:18-alpine` local/CI; Neon Free PG 18 prod with 1 GB storage, 100 CU-hrs/mo, 5-min scale-to-zero), Drizzle ORM `0.45+` over `pg.Pool` / `@neondatabase/serverless` WebSocket `Pool` (`drizzle-orm/neon-http` banned by `biome.json`), Better Auth `1.7.30`, paired raw SQL migrations (`migrations/0051+`).
- **Modular boundaries:** Modular Domain Monolith enforced by Biome `2.6.10` (`noImportCycles: "error"`, strict 4-layer `domain`/`application`/`infrastructure`/`presentation` import rules, no cross-module deep imports `@/modules/*/*`). **Single-owner inventory rule:** `@/shared/db/schema/inventory` is accessible exclusively inside `src/modules/inventory/infrastructure/**` and `src/shared/db/**`; `sandbox` and `analytics` must access inventory state strictly through `@/modules/inventory` public facade exports.

**Organisational.**
- **Hosting budget:** Strict `$0/month` ceiling (Vercel Free + Neon Free + UploadThing Free); `Sandbox Warehouse` baseline must consume 0 external UploadThing assets.
- **Scope & team:** Feature size `M`, route `standard`, solo engineer (`Nazarii Lesniak`) with Tech Lead and Security Lead review gates; no hard external calendar deadline (Step 9 milestone prior to Step 10 launch polish).

**Conventions.**
- Canonical contracts in [`AGENTS.md`](../../../AGENTS.md), [`src/modules/AGENTS.md`](../../../src/modules/AGENTS.md), [`src/shared/AGENTS.md`](../../../src/shared/AGENTS.md), [`docs/design-system.md`](../../design-system.md) (`tool: code`, `posture: responsive-both`), and foundational ADRs [`0001`](../../adr/0001-core-web-stack-biome-and-zero-budget-infra.md)–[`0003`](../../adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md).
- App-generated RFC 9562 UUIDv7 (`src/shared/ids`), non-abbreviated `snake_case` SQL / `camelCase` TS, typed `Result<TValue, AppError>` using `APP_ERROR_CODES`, numeric `response.status` checks (never `statusText`), and bilingual `messages/uk.json` & `messages/en.json` copy requiring owner sign-off.

**Regulatory / external.**
- **Data classification:** Internal operational warehouse data only; zero payment credentials, regulated health/financial data, or new personal data fields (reuses authenticated `Account Holder` identity for ownership and `audit_balance_view_logs`).
- **Security review (required per `spec.md` §6.1):** Must verify destructive `Sandbox Reset` ownership/type guards, solo-sandbox invitation blocking, Analytical Dashboard management-only RBAC, server-side `Inventory Auditor` redaction, 10-minute deduplicated balance-view logging (honoring `PRIOR_VIEW_LOOKBACK_HOURS = 24`), immediate role-switch cache clearing, and durable serverless-safe cooldowns.

## 3. Context and scope

The `sandbox-dashboards` capability operates inside the multi-tenant WMS web application, giving any authenticated `Account Holder` an on-demand solo `Sandbox Warehouse` with 1-click atomic `Sandbox Reset` and giving all 9 warehouse roles a live Operational Overview plus a management-only Analytical Dashboard. Every request crosses the HTTPS browser-to-application trust boundary authenticated via Better Auth sessions and authorized per `(Account Holder, warehouse, active_role)` before reading or mutating tenant state in PostgreSQL 18.

<!-- brownfield: scanned HEAD 4b29a0d (docs/architecture-map.md reflects_commit 645d1cb is stale); Steps 2–8 materialized across 9 active modules, migrations 0001–0050, Biome single-owner inventory boundary, PollingQueryProvider inside WorkspaceShellClient, and no charting library installed. -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| `Account Holder` / `Warehouse Owner` | Person | Launches solo `Sandbox Warehouse`, triggers 1-click `Sandbox Reset`, manages solo settings / `Danger Zone` deletion, switches roles |
| `Warehouse Manager / Supervisor` & `System Administrator` | Person | Views balance-bearing Operational Overview (9 s gated refresh) and manual-refresh Analytical Dashboard |
| `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper` | Person | Views role-scoped Operational Overview queues and active task/cart resume shortcuts |
| `Inventory Auditor` | Person | Views strictly redacted Operational Overview (`Blind Recount Task` queues only); blocked from Analytical Dashboard |
| Better Auth / Google OAuth Identity | System (internal/external) | Authenticates `Account Holder` sessions prior to warehouse membership and role checks |
| PostgreSQL 18 (Neon Free / Docker) | Datastore (external process) | Persists tenant warehouses, operational documents, zero-sum `Stock Ledger`, `audit_balance_view_logs`, and durable rate-limit / cooldown state |
| UploadThing Free | System (external — excluded) | Deliberately unused by `sandbox-dashboards` (0 external image assets consumed by seeded `Sandbox Warehouse` baseline) |

**C4 Context (L1):**

```mermaid
C4Context
    title sandbox-dashboards — System Context

    Person(owner, "Account Holder / Warehouse Owner", "Launches, resets, and optionally deletes a solo Sandbox Warehouse; switches all 9 roles")
    Person(mgmt, "Warehouse Manager / Supervisor & System Administrator", "Monitors live Operational Overview and manual-refresh Analytical Dashboard")
    Person(floor, "Floor & Dispatcher Roles", "WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper — monitors role-scoped queues")
    Person(auditor, "Inventory Auditor", "Views strictly redacted Blind Recount Task queues with zero stock-balance hints")

    System(wms, "WMS Platform (Sandbox & Dashboards)", "Multi-tenant bilingual web application providing solo Sandbox lifecycle, live Operational Overview, and Analytical Dashboard")
    System_Ext(idp, "Better Auth / Google OAuth", "Authenticates Account Holder sessions before tenant and role authorization")
    SystemDb(pg, "PostgreSQL 18 (Neon Free / Docker)", "Stores tenant warehouses, operational documents, Stock Ledger, audit_balance_view_logs, and cooldown state")

    Rel(owner, wms, "Launches, resets, manages solo Sandbox", "HTTPS")
    Rel(mgmt, wms, "Monitors Overview (9s gated) and Analytical Dashboard (manual)", "HTTPS")
    Rel(floor, wms, "Monitors role-scoped queues and resumes tasks", "HTTPS")
    Rel(auditor, wms, "Monitors redacted Blind Recount queues", "HTTPS")
    Rel(wms, idp, "Verifies session identity", "In-process / OAuth HTTPS")
    Rel(wms, pg, "Runs transactional wipe/re-seed and indexed read queries", "TCP / Neon WebSocket Pool")
```

## 4. Solution strategy

**Top strategic choices (the seeds for ADRs):**

1. **Dual-surface delivery inside one App Router deployable (`target_surfaces: [backend-service, web-frontend]`, ADR-0001)** — Deliver server-side domain modules/Route Handlers/Server Actions alongside responsive browser UI (`SCR-01`–`SCR-07`, `responsive-both` posture) in the existing Next.js 16 monolith with zero background workers or native mobile pipelines, keeping hosting strictly at `$0`.
2. **Hybrid RSC + lifted TanStack Query cache + zero-dependency SVG/CSS charts (ADR-0002)** — Lift `<PollingQueryProvider>` above `<WorkspaceShellClient>` so role and warehouse switches immediately execute `queryClient.clear()` (preventing `Inventory Auditor` metric flash per `AC-20`), retain 9 s / 90 s `useIdleVisibilityGate` polling strictly on Operational Overview (0 background polling on Analytical Dashboard), and build lightweight accessible SVG/CSS visualizations over existing Tailwind v4 tokens.
3. **Transaction-scoped advisory locks + minimal additive paired migrations for Sandbox Reset & analytics (ADR-0003)** — Execute `Sandbox Reset` inside one `withResultTransaction` guarded by `pg_try_advisory_xact_lock` (exclusive) while Sandbox floor mutations take `pg_try_advisory_xact_lock_shared` (immediate `CONFLICT` on collision, zero stale lock on crash, zero overhead on `Custom Warehouse`), supported by additive migrations `0051+` (partial unique single-Sandbox index, `warehouses.sandbox_seeded_at`, extended `auth_rate_limits` scopes for durable reset/refresh cooldowns, and 4 composite analytics indexes). Resolves `spec.md` §8 #4 (no silent eviction of legacy pre-Step-9 extra members in Settings; Reset strictly owner-only) and #5 (paired migration scope).
4. **Strict Biome single-owner Inventory facade boundary (ADR-0004)** — Keep `@/shared/db/schema/inventory` restricted to `src/modules/inventory/infrastructure/**` and expose narrow, typed facade functions on `@/modules/inventory` for indexed read-only analytics projections (`analytics`) and transactional wipe/seed/reconcile helpers (`sandbox`) with an acyclic dependency graph.
5. **Server-side role-discriminated redaction & 10-minute deduplicated balance-view hook (ADR-0005)** — Build role-discriminated server DTOs (`management` / `floor` / `auditor`) in `analytics` so restricted fields never leave the server, and wire `audit_balance_view_logs` via `src/instrumentation.ts` using an atomic conditional upsert (10-minute dedup) strictly for `Warehouse Manager / Supervisor` and `System Administrator`.

Each tactical decision in §5–§10 traces directly to these five pillars.

## 5. Building block view

The feature follows the repository's **4-layer vertical Modular Domain Monolith** (`domain` → `application` → `infrastructure` → `presentation`, public facade `index.ts`) enforced by Biome `2.6.10`. Two scaffolded modules (`src/modules/sandbox` and `src/modules/analytics`) are populated without introducing import cycles, while targeted additive extensions land in `warehouses` (solo-sandbox invite/direct-add guards, `sandbox_seeded_at`, `UPCOMING_MODULE_SEGMENTS` cleanup, lifted `PollingQueryProvider` + `queryClient.clear()` on role switch), `inventory` (typed analytics read helpers + in-tx wipe/seed/reconcile facade), `audit` (10-minute conditional upsert option on balance-view logger), and `src/instrumentation.ts` (wiring `analytics` balance-view logger).

**Internal decomposition:**

```text
src/modules/sandbox/
├── index.ts                # Public facade (create/open Sandbox, reset Sandbox, status)
├── domain/                 # Deterministic ~95-day baseline fixture builder, cooldown constants, errors
├── application/            # ProvisionSandboxUseCase, ResetSandboxUseCase (advisory lock + cooldown + reconcile)
├── infrastructure/         # Child-to-parent wipe orchestrator, advisory-lock & rate-limit adapters
└── presentation/           # SCR-01 Sandbox CTA, SCR-03 Reset dialog, SCR-05 solo badge & Reset trigger

src/modules/analytics/
├── index.ts                # Public facade + setAnalyticsBalanceViewLogger hook
├── domain/                 # Strict filter validator (7/30/90 & 30/60/90), ABC Pareto, Fill Rate, Dead Stock rules
├── application/            # GetOperationalOverviewUseCase (role-discriminated), GetAnalyticalDashboardUseCase
├── infrastructure/         # Indexed read repositories (topology/tasks/outbound/audit + @/modules/inventory facade)
└── presentation/           # SCR-04 Overview client (9s/90s gated), SCR-07 Analytical Dashboard (manual, SVG/CSS charts)

src/app/[locale]/w/[warehouseId]/
├── layout.tsx              # Lifted <PollingQueryProvider> wrapping <WorkspaceShellClient>
├── page.tsx                # Thin RSC entrypoint for SCR-04 Operational Overview
└── analytics/page.tsx      # Thin RSC entrypoint for SCR-07 Analytical Dashboard (management-only guard)
```

**C4 Container (L2):**

```mermaid
C4Container
    title sandbox-dashboards — Containers

    Person(owner, "Account Holder / Warehouse Owner", "Launches, resets, and deletes solo Sandbox Warehouse")
    Person(mgmt, "Warehouse Manager / Supervisor & System Administrator", "Views Operational Overview and Analytical Dashboard")
    Person(floor_aud, "Floor Roles & Inventory Auditor", "Views role-scoped or redacted Overview queues")

    Container_Boundary(wms_app, "WMS Next.js 16 App Router Deployable") {
        Container(web_ui, "Responsive Web Frontend", "Next.js 16 App Router, React 19, TanStack Query 5, Tailwind 4, SVG/CSS", "Renders SCR-01..SCR-07, lifted PollingQueryProvider with role-switch cache clear, 9s/90s Overview, manual Analytics")
        Container(sandbox_svc, "Sandbox Backend Service", "TypeScript 7, src/modules/sandbox", "Owns solo Sandbox provisioning, xact advisory-locked atomic Reset, deterministic ~95-day seeder, cooldown checks")
        Container(analytics_svc, "Analytics Backend Service", "TypeScript 7, src/modules/analytics", "Owns role-discriminated Operational Overview, 90-day Analytical Dashboard projections, server-side Auditor redaction")
        Container(core_facades, "Core Domain Facades", "warehouses, inventory, audit, topology, catalog, inbound, outbound, tasks", "Enforces solo-sandbox guards, single-owner Inventory read/wipe/seed facade, and 10-min deduped balance-view hook")
    }

    ContainerDb(pg, "PostgreSQL 18", "Neon Free / Docker, Drizzle WebSocket Pool", "Stores warehouses, operational tables, Stock Ledger, audit_balance_view_logs, auth_rate_limits, analytics indexes")

    Rel(owner, web_ui, "Launches, resets, manages Sandbox", "HTTPS")
    Rel(mgmt, web_ui, "Monitors Overview and Analytical Dashboard", "HTTPS")
    Rel(floor_aud, web_ui, "Monitors role-scoped or redacted queues", "HTTPS")
    Rel(web_ui, sandbox_svc, "Invokes create/reset actions", "HTTPS / Server Actions & JSON")
    Rel(web_ui, analytics_svc, "Fetches Overview (9s gated) and Analytics (manual)", "JSON/HTTPS")
    Rel(sandbox_svc, core_facades, "Calls wipe/seed/reconcile & warehouse guards", "In-process TS")
    Rel(analytics_svc, core_facades, "Reads indexed inventory/domain data & logs balance views", "In-process TS")
    Rel(sandbox_svc, pg, "Runs advisory-locked transactional wipe & re-seed", "TCP / Neon WS Pool")
    Rel(analytics_svc, pg, "Runs bounded indexed read queries & cooldown checks", "TCP / Neon WS Pool")
    Rel(core_facades, pg, "Reads/writes domain tables & audit_balance_view_logs", "TCP / Neon WS Pool")
```

## 6. Runtime view

Primary critical flows seeded here; the `/sdd:sequences sandbox-dashboards` stage expands full coverage across all 20 acceptance criteria.

**Critical flow 1: Atomic Sandbox Reset with advisory-lock contention and cooldown guard**

```mermaid
sequenceDiagram
    actor Owner as Warehouse Owner
    participant Web as Responsive Web Frontend
    participant Sandbox as Sandbox Backend Service
    participant Core as Core Domain Facades
    participant DB as PostgreSQL 18

    Owner->>Web: Confirm Sandbox Reset in SCR-03
    Web->>Sandbox: Request Sandbox Reset for warehouse
    Sandbox->>Core: Verify membership, Warehouse Owner, and is_sandbox
    alt Non-member, non-owner, or Custom Warehouse
        Core-->>Sandbox: Denied (hide existence or forbidden)
        Sandbox-->>Web: Access denied
        Web-->>Owner: Show restriction notice
    else Authorized Sandbox Owner
        Sandbox->>DB: Check durable reset cooldown in auth_rate_limits
        alt Cooldown active
            DB-->>Sandbox: Limit exceeded
            Sandbox-->>Web: Reject with wait guidance
            Web-->>Owner: Show cooldown wait notice
        else Cooldown clear
            Sandbox->>DB: Begin tx and try pg_try_advisory_xact_lock (exclusive)
            alt Active reset or floor mutation holds lock
                DB-->>Sandbox: Lock unavailable
                Sandbox-->>Web: Immediate conflict rejection
                Web-->>Owner: Show active-reset wait notice
            else Exclusive lock acquired
                Sandbox->>DB: Wipe operational rows child-to-parent (preserve warehouse, owner, balance-view logs)
                Sandbox->>Core: Wipe and re-seed Inventory via single-owner facade
                Core->>DB: Insert ~95-day balanced baseline and verify zero ledger drift
                Sandbox->>DB: Update sandbox_seeded_at, record cooldown event, commit tx
                DB-->>Sandbox: Committed (xact lock auto-released)
                Sandbox-->>Web: Reset succeeded (active role: Warehouse Manager / Supervisor)
                Web-->>Owner: Clear cache, redirect to SCR-04 home with success notice
            end
        end
    end
```

**Critical flow 2: Management Overview polling and role switch to Inventory Auditor**

```mermaid
sequenceDiagram
    actor Actor as Warehouse Manager / Supervisor switching to Inventory Auditor
    participant Web as Responsive Web Frontend
    participant Analytics as Analytics Backend Service
    participant Core as Core Domain Facades
    participant DB as PostgreSQL 18

    Actor->>Web: Open SCR-04 Operational Overview (active tab)
    Web->>Analytics: Request Overview summary (9s visibility/idle-gated)
    Analytics->>Core: Verify active role (Warehouse Manager / Supervisor)
    Analytics->>Core: Read management pulse and stocked counts via Inventory facade
    Core->>DB: Execute indexed read queries
    DB-->>Core: Operational counts and stock alerts
    Analytics->>Core: Record non-redacted balance view (10-min conditional upsert)
    Core->>DB: Upsert audit_balance_view_logs if older than 10 min
    Analytics-->>Web: Management Overview DTO
    Web-->>Actor: Render management pulse and owner age notice

    Actor->>Web: Switch active role to Inventory Auditor in SCR-02
    Web->>Core: Persist active role change
    Core->>DB: Update warehouse_memberships active_role
    Web->>Web: Call queryClient.clear() immediately (zero manager-metric flash)
    Web->>Analytics: Request Overview summary as Inventory Auditor
    Analytics->>DB: Read personal Blind Recount Task queue counts only
    Analytics-->>Web: Strictly redacted Auditor DTO (no balance-view log written)
    Web-->>Actor: Render Blind Recount queue only (prior 24h view timestamp intact)
```

## 7. Deployment view

The feature deploys inside the existing single **Vercel Free** Next.js `16.4+` App Router serverless deployment connected to **Neon Free PostgreSQL 18** via `@neondatabase/serverless` WebSocket `Pool` (and `postgres:18-alpine` via `pg.Pool` in local dev / CI). No background workers, cron jobs, Redis caches, or additional containers are introduced, preserving the strict `$0/month` hosting ceiling.

**Monitoring:**
- Structured server duration logs (`module: "sandbox"`, `module: "analytics"`) tracking p95 latency for Sandbox create/reset, Operational Overview, and 90-day Analytical Dashboard reads.
- CI and runtime reconciliation checks asserting `0` `Stock Quant` vs. `Stock Ledger` drift and `≤ 500 KB` logical baseline footprint after every `Sandbox Reset`.
- Neon Free compute-hour (100 CU-hrs/mo) and storage (1 GB) headroom checks paired with Playwright network-idle verification (`0` background requests after 90 s idle/hidden on Overview; `0` automatic polling on Analytical Dashboard).

**Scaling thresholds:**
- Indexed 90-day analytical queries and Overview summaries target the benchmark envelope of `100` active `Bin`s, `200` active `SKU`s, and `10,000` 90-day `Stock Ledger` entries at `10` concurrent clients (`≤ 250 ms` Overview, `≤ 600 ms` Analytical Dashboard 90d).
- `Sandbox Warehouse` baseline remains bounded to `≤ 500 KB` logical rows (`~35` `Bin`s, `~24` `SKU`s, `~180–250` ledger entries, `0` UploadThing assets).
- Above `100,000` `Stock Ledger` rows per warehouse (post-Free-tier growth), introduce quarterly table partitioning or pre-aggregated daily rollups.

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Logging | Structured JSON server logs with `module` (`"sandbox"` / `"analytics"`) and duration ms | `AGENTS.md`, `src/modules/AGENTS.md` |
| Authentication & Authorization | Better Auth session + `requireWarehouseContext` + role-discriminated server DTOs (`Inventory Auditor` redaction, management-only Analytical Dashboard, owner-only `is_sandbox` Reset) | `src/modules/warehouses`, ADR-0005 |
| Error handling | Typed `Result<TValue, AppError>` using `APP_ERROR_CODES` (`CONFLICT`, `RATE_LIMITED`, `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `INTERNAL_ERROR`); inspect numeric `response.status` | `src/shared/errors/index.ts`, `AGENTS.md` |
| ID strategy | App-generated monotonic RFC 9562 UUIDv7 (`generateUuidV7`) | `src/shared/ids/index.ts` |
| Internationalisation | `next-intl` (`uk` default, `en`) via `messages/uk.json` & `messages/en.json`; meaningful UI copy requires owner approval | `src/shared/i18n/`, `AGENTS.md` |
| Rate limiting & cooldowns | Durable PostgreSQL `auth_rate_limits` scopes (`sandbox_reset_short`, `sandbox_reset_daily`, `analytics_manual_refresh`) safe across Vercel serverless instances | ADR-0003, `migrations/0051+` |
| Caching & polling | No `use cache` on tenant/auth reads; lifted `<PollingQueryProvider>` calls `queryClient.clear()` on role/warehouse switch; `useIdleVisibilityGate` (`9_000 ms` / `90_000 ms`) on Overview only; `refetchInterval: false` on Analytical Dashboard | ADR-0002, `src/shared/polling/` |
| Balance-view audit hook | `src/instrumentation.ts` registers `audit` conditional upsert (`10`-minute dedup) exclusively for `Warehouse Manager / Supervisor` and `System Administrator` | ADR-0005, `src/instrumentation.ts` |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Target backend-service and responsive web-frontend surfaces | Accepted | §4 |
| 0002 | Use hybrid RSC, lifted TanStack Query cache, and zero-dep SVG charts | Accepted | §4 |
| 0003 | Use xact advisory locks and additive migrations for Sandbox Reset and analytics | Accepted | §4 |
| 0004 | Access inventory via typed facade for sandbox and analytics | Accepted | §4 |
| 0005 | Enforce server-side auditor redaction and deduped balance-view hook | Accepted | §4 |

ADR files live under `docs/features/sandbox-dashboards/adr/NNNN-<title>.md`.

## 10. Quality requirements

Each top-3 goal from §1 expanded into a testable scenario using verbatim numeric targets from `spec.md` §6:

**QG-1. Reset & ledger consistency**
- **When:** A `Warehouse Owner` provisions a `Sandbox Warehouse` or triggers `Sandbox Reset` (including under simultaneous double-launch or concurrent floor mutations).
- **Then:** `0` discrepancy across `Stock Quant` vs. `Stock Ledger` immediately after every create/reset, `0` partial-wipe commits, storage footprint `≤ 500 KB` logical baseline rows (~35 `Bin`s, ~24 `SKU`s, ~180–250 ledger entries), and latency p95 `≤ 1,500 ms` (warm DB) / `≤ 3,500 ms` (cold start).
- **How verify:** Transactional integration test asserting zero-sum balance, row-count and table-size assertion, concurrent advisory-lock conflict test, and server duration logs (`module: "sandbox"`).

**QG-2. Blind-count secrecy, tenant/role isolation & responsive parity**
- **When:** Non-members, non-management roles, or an `Inventory Auditor` (including immediately after switching from `Warehouse Manager / Supervisor` via `Role Switcher`) access Operational Overview, Analytical Dashboard, or `Sandbox Reset` on mobile or desktop.
- **Then:** Zero expected stock balances, `SKU` lists, pending `Discrepancy Adjustment` counts, `Short-Pick` freeze counts/reasons, or shortage alerts leak to `Inventory Auditor`; non-members receive zero warehouse existence leak; client dashboard cache clears immediately on role switch; balance-view logging records at most 1 entry per actor and warehouse per 10 minutes on Overview polling exclusively for `Warehouse Manager / Supervisor` and `System Administrator` (preserving the 24-hour audit lookback window); `100%` flow parity on `375px` mobile and `>= 1024px` desktop, touch targets `≥ 44 px`, `CLS <= 0.1`, and `100%` bilingual `uk`/`en` localization coverage.
- **How verify:** Unit and integration RBAC/redaction tests, Playwright `desktop-chromium` + `mobile-chromium` E2E suite (covering role-switch cache clearing, touch targets, and `CLS`), and localization key-parity check + owner copy approval.

**QG-3. Bounded read latency & `$0` compute safety**
- **When:** `10` concurrent clients request Operational Overview or 90-day Analytical Dashboard against `100` active `Bin`s, `200` active `SKU`s, and `10,000` 90-day `Stock Ledger` entries, or active tabs become hidden or idle past `90 s`.
- **Then:** Operational Overview summary read p95 `≤ 250 ms` at `≥ 20 req/s` per instance; Analytical Dashboard 90-day read p95 `≤ 600 ms`; `0` background requests after `90 s` idle or hidden tab on Overview; `0` automatic polling requests on Analytical Dashboard; availability `99.0%` (best-effort free-tier ceiling).
- **How verify:** Server duration logs (`module: "analytics"`), PostgreSQL `EXPLAIN (ANALYZE)` query-plan and lightweight concurrency benchmark against the `100` / `200` / `10,000` fixture, client polling unit tests, and Playwright network-idle check.

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| Future migrations adding warehouse-scoped child tables with `ON DELETE RESTRICT` could break `Sandbox Reset` wipe order | High | Add CI integration test running full `create -> exercise workflows -> reset -> reconcile` against `postgres:18-alpine` | Tech Lead |
| A floor write endpoint omitting the shared advisory-lock guard could race with an active `Sandbox Reset` | High | Centralize `acquireSandboxMutationSharedLockInTx` inside the shared warehouse transaction/context guard so individual floor endpoints cannot bypass it | Tech Lead |
| Lifting `<PollingQueryProvider>` above `<WorkspaceShellClient>` changes component tree wiring in `layout.tsx` | Medium | Run existing workspace shell tests and add Playwright E2E verifying immediate `queryClient.clear()` on `Manager -> Inventory Auditor` switch | Nazarii Lesniak |
| Custom zero-dependency SVG/CSS charts on `375px` mobile viewports could overflow or exceed `CLS <= 0.1` | Medium | Use fixed-aspect responsive containers with explicit skeleton dimensions and assert `CLS <= 0.1` in Playwright `mobile-chromium` E2E | Nazarii Lesniak |
| `docs/architecture-map.md` is stale (`reflects_commit: 645d1cb` vs `4b29a0d`) | Low | Run `/sdd:survey` after Step 9 (or before Step 10) to persist the updated architecture map | Tech Lead |

**Accepted debt (acceptable in v1, plan to fix later):**
- **No materialized analytics tables or background rollup workers:** Bounded 90-day indexed queries over PostgreSQL 18 suffice up to 10k–100k ledger rows per warehouse within the `$0` free-tier ceiling; migrate to partitioned or materialized rollups only on paid multi-tenant growth.
- **No separate repeat `Short-Pick` event table:** Per `spec.md` §3 Non-goals, Step 7 outbound write paths remain untouched; Analytical Dashboard reports distinct `Short-Pick` `Freeze Hold` events with an explicit non-double-count caveat.
- **Downstream product/copy defaults still tracked in `spec.md` §8:** Exact seeded `SKU`/`Partner` copy (`before sdd:implement` UI tasks), exact cooldown ceilings (`before sdd:api`), and age-nudge threshold (`before sdd:screens`) remain owned by `Nazarii Lesniak` on their existing stage gates (`§8` #4 and #5 are resolved by ADR-0003).

## 12. Glossary

Canonical definitions live in [`CONTEXT.md`](../../../CONTEXT.md); terms used across this SAD:

| Term | Meaning |
|---|---|
| `ABC Classification` | Unit-based Pareto velocity grouping (`A` ≤ 80% crossing, `B` ≤ 95%, `C` remainder; `SKU` code tie-break) computed strictly within a single `Base UoM` family from net dispatched outbound movements. |
| `Active Task/Cart Banner` | Persistent workspace banner warning when an actor switches active roles while holding an `in_progress` task or non-empty virtual cart. |
| `Base UoM` | Smallest indivisible integer accounting unit (`piece`, `gram`, `milliliter`) in which all stock balances and ledger entries are stored. |
| `Batch Hold` | Reversible recall/quarantine hold on a `Batch` blocking new outbound allocations while keeping stock balances visible (excluded from headline actionable `Dead Stock`). |
| `Blind Recount Task` | Claimable `Inventory Auditor` task verifying one physical `Storage` `Bin` without revealing expected `SKU`s or quantities. |
| `Dead Stock` | Physical `good` `Storage` stock whose age since earliest warehouse receipt meets or exceeds `30`/`60`/`90` days with zero dispatched outbound movement in that window. |
| `Fill Rate` | Percentage of active `Storage` `Bin`s holding positive on-hand stock (`quantity_on_hand > 0`) across any `Quality Status`, broken down by `Storage` `Zone` alongside `Soft Freeze` counts. |
| `Freeze Hold` | Origin-tagged lock on a `Bin` (`manual`, `short_pick`, `cycle_count`); `Soft Freeze` clears only when zero active holds remain. |
| `Role Switcher` | Workspace control switching a member's active role within the current warehouse (all 9 roles for `Warehouse Owner` / `Sandbox Warehouse`) and immediately clearing cached dashboard state. |
| `Sandbox Reset` | Atomic, `Warehouse Owner`-only 1-click wipe and deterministic ~95-day baseline re-seed inside a `Sandbox Warehouse` preserving warehouse identity, owner membership, and `audit_balance_view_logs`. |
| `Sandbox Warehouse` | On-demand solo demonstration warehouse (at most 1 per `Account Holder`, excluded from Free `Custom Warehouse` quota, blocking new invitations). |
| `Stock Ledger` / `Stock Quant` | Append-only zero-sum double-entry movement log and live three-counter balance tuple (`quantity_on_hand`, `quantity_allocated`, `quantity_expected`) owned exclusively by `src/modules/inventory`. |
