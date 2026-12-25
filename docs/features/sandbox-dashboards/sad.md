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

### US-01: Provision a balanced personal Sandbox Warehouse

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant UI as UI
    participant S as Service
    participant D as Data Store

    Note over User,UI: Precondition: Authenticated Account Holder on SCR-01 or SCR-02 chooses Launch Sandbox (never auto-created on signup)
    User->>UI: Choose Launch Sandbox Warehouse
    UI->>S: Request solo Sandbox Warehouse provisioning
    S->>D: Check existing owned Sandbox Warehouse (enforces max one per Account Holder)
    D-->>S: Lookup result
    alt Account Holder already owns a Sandbox Warehouse or concurrent double-trigger hits uniqueness
        S-->>UI: Return existing Sandbox Warehouse (no duplicate, Free Custom Warehouse quota unchanged)
        UI-->>User: Open existing Sandbox Warehouse on SCR-04
    else No Sandbox Warehouse owned yet
        S->>D: Begin atomic unit and create solo Sandbox Warehouse (excluded from Custom Warehouse cap)
        Note over S,D: persists Sandbox Warehouse with unique single-owner constraint, owner membership, and initial seed timestamp
        S->>D: Seed deterministic ~95-day relative-dated baseline using zero external image assets
        Note over S,D: persists ~35 Bins across 5 Zones, ~24 SKUs in at least 2 Base UoM families, SKU Packaging, Batches, 1 Batch Hold, 6 Partners, and ~15-20 Putaway Rules
        Note over S,D: persists full-stage ASNs, Outbound Orders, Cycle Count Campaign, 2 frozen Bins with Freeze Holds, and ~180-250 Stock Ledger entries spanning ~95 days
        S->>D: Verify reconciliation across balances, tasks, Freeze Holds, and Putaway Task commitments
        D-->>S: Reconciliation and constraint result
        alt Seeding or reconciliation fails
            S->>D: Roll back entire unit atomically
            S-->>UI: Provisioning failed with retry guidance
            UI-->>User: Remain on SCR-01 or SCR-02 with plain-language retry message
        else Zero ledger discrepancy and all constraints valid
            S->>D: Commit atomic unit
            D-->>S: Committed
            S-->>UI: Provisioned Sandbox Warehouse ready
            UI-->>User: Open SCR-04 as Warehouse Manager / Supervisor with all 9 roles enabled in SCR-02
        end
    end
    Note over User,D: Postcondition: Account Holder owns at most one Sandbox Warehouse with zero ledger discrepancy, at most one owner in-progress task, and Free Custom Warehouse quota untouched
```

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

### US-02a: Solo Sandbox settings, blocked invitations, and Danger Zone deletion

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant UI as UI
    participant S as Service
    participant D as Data Store

    Note over User,UI: Precondition: Actor opens SCR-05 Sandbox Settings and Solo Membership for a Sandbox Warehouse
    User->>UI: Open Sandbox Settings and Membership
    UI->>S: Request settings and membership state
    S->>D: Read warehouse type, ownership, and existing memberships
    D-->>S: Sandbox state and member list
    S-->>UI: Solo sandbox indicator payload (no shared Seat quota counter and no silent eviction of legacy members)
    UI-->>User: Render solo sandbox indicator (legacy extra members remain listed if present)

    alt User attempts to create a Pending Invitation or directly add another Account Holder
        User->>UI: Submit new invitation or direct member add
        UI->>S: Request membership addition
        S->>D: Verify target warehouse type is Sandbox Warehouse
        D-->>S: Target is solo Sandbox Warehouse
        S-->>UI: Reject addition (no invitation or membership created)
        Note over S,D: persists nothing (blocks new invitations and direct adds on Sandbox Warehouse)
        UI-->>User: Explain that a Sandbox Warehouse accepts no additional members
    else User chooses permanent deletion in Danger Zone
        User->>UI: Open Danger Zone delete action
        UI->>S: Request delete authorization check
        S->>D: Verify membership and Warehouse Owner authority
        D-->>S: Authorization result
        alt Actor is non-member or not Warehouse Owner
            S-->>UI: Hide existence for non-member or deny non-owner
            UI-->>User: Show access restriction notice
        else Actor is Warehouse Owner
            S-->>UI: Authorized to open SCR-06 Danger Zone confirmation
            UI-->>User: Show SCR-06 requiring verbatim warehouse-name input
            User->>UI: Submit confirmation input
            alt Entered name does not match warehouse name verbatim
                UI-->>User: Keep SCR-06 open with mismatch guidance (zero data deleted)
            else Verbatim warehouse name matches
                UI->>S: Confirm permanent Sandbox Warehouse deletion
                S->>D: Atomically delete Sandbox Warehouse, memberships, and invitations (reset cooldown budget untouched)
                Note over S,D: persists deletion of Sandbox Warehouse and scoped records (never consumes Sandbox Reset cooldown)
                D-->>S: Deletion committed
                S->>D: Check remaining warehouse memberships for Account Holder
                D-->>S: Remaining count
                alt Zero warehouses remain
                    S-->>UI: Deleted with zero remaining warehouses
                    UI-->>User: Redirect to SCR-01 Onboarding Warehouse Entry
                else At least one warehouse remains
                    S-->>UI: Deleted with remaining warehouse target
                    UI-->>User: Redirect to SCR-04 of another warehouse
                end
            end
        end
    end
    Note over User,D: Postcondition: No new member or Pending Invitation can enter a Sandbox Warehouse, legacy extra members are not silently evicted, and Danger Zone deletion remains strictly Warehouse Owner only
```

### US-02b: Sandbox Reset confirmation pre-flight and concurrent floor mutation guard

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant UI as UI
    participant S as Service
    participant D as Data Store

    Note over User,UI: Precondition: Actor invokes Sandbox Reset from SCR-04 age notice or SCR-05, or submits a concurrent floor mutation on a Sandbox Warehouse
    alt Actor initiates Sandbox Reset dialog pre-flight
        User->>UI: Click Reset Sandbox
        UI->>S: Request reset eligibility and owner active-work summary
        S->>D: Verify membership, Warehouse Owner role, and Sandbox Warehouse flag
        D-->>S: Access and warehouse-type result
        alt Non-member, non-owner (incl. non-owner System Administrator), or Custom Warehouse
            S-->>UI: Hide existence for non-member or explain owner-only Sandbox restriction
            UI-->>User: Block reset with restriction notice (zero changes)
        else Authorized Sandbox Owner
            S->>D: Check owner active in-progress task and non-empty virtual cart
            D-->>S: Active-work status
            S-->>UI: Open SCR-03 (warning flag only if active task or cart stock exists)
            UI-->>User: Render simple confirmation dialog (no verbatim warehouse name required)
            alt User cancels confirmation
                UI-->>User: Return to SCR-04 or SCR-05 without modifying data
            else User confirms Sandbox Reset
                UI->>S: Trigger Sandbox Reset (executes Critical flow 1)
                S->>D: Run atomic wipe and ~95-day re-seed under exclusive lock, preserving id, name, timezone, owner, and balance-view logs
                Note over S,D: persists fresh ~95-day baseline, updated seed timestamp, and reset cooldown event strictly on commit (informs data-model cooldown indexes)
                D-->>S: Committed with zero ledger drift, matching holds, Putaway Task commitments, and at most one owner in-progress task
                S-->>UI: Reset complete (active role Warehouse Manager / Supervisor)
                UI-->>User: Clear stale Active Task/Cart Banner and cached state, redirect to SCR-04 with success notice
            end
        end
    else Another tab submits a floor mutation on the Sandbox Warehouse during active reset
        User->>UI: Submit floor mutation
        UI->>S: Request floor mutation
        S->>D: Begin atomic unit and try shared transaction-scoped lock (skipped on Custom Warehouse)
        alt Active Sandbox Reset holds exclusive lock
            D-->>S: Shared lock unavailable
            S->>D: Roll back immediately without queuing onto re-seeded records
            Note over S,D: persists nothing (prevents partial or cross-seed mutation)
            S-->>UI: Immediate conflict rejection
            UI-->>User: Show conflict wait notice
        else Shared lock acquired
            S->>D: Apply floor mutation normally
            Note over S,D: persists floor mutation safely (auto-releases shared lock on commit)
            D-->>S: Committed
            S-->>UI: Mutation succeeded
            UI-->>User: Confirm floor update
        end
    end
    Note over User,D: Postcondition: Reset warns only when owner holds active work, verifies cross-context reconciliation, preserves balance-view logs, and rejects concurrent floor mutations immediately with zero partial state
```

### US-03a: Role-adapted Operational Overview and visibility/idle-gated polling

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant UI as UI
    participant S as Service
    participant D as Data Store

    Note over User,UI: Precondition: Authenticated warehouse member opens SCR-04 Operational Overview on mobile or desktop
    User->>UI: Open Operational Overview
    UI->>S: Request Overview summary for active role
    S->>D: Verify active membership and current active role
    D-->>S: Membership, active role, and Sandbox metadata
    alt Active role is Warehouse Manager / Supervisor or System Administrator
        S->>D: Read task counts, document progress, stocked SKU/Bin counts, frozen Bins (Short-Pick reasons), shortages, and pending adjustments
        D-->>S: Management summary data
        S->>D: Conditional upsert non-redacted balance view (at most once per 10 minutes per actor and warehouse)
        Note over S,D: persists non-redacted balance-view timestamp only for management roles (deduplicated 10 min)
        S-->>UI: Management DTO with role-limited quick actions (no supervisor approvals for Admin, no staff settings for Manager) and Sandbox age-nudge flag strictly if owner and past 14-day default
        UI-->>User: Render management pulse, quick actions, and optional owner Reset shortcut to SCR-03
    else Active role is WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, or Loader / Shipper
        S->>D: Read role-specific actionable queue counts and actor active task or virtual cart status
        D-->>S: Floor queue and active-work data (management stock metrics omitted server-side)
        S-->>UI: Floor DTO matching Active Task/Cart Banner with direct resume shortcuts (no balance-view log written)
        UI-->>User: Render role-scoped queues and resume shortcuts
    else Active role is Inventory Auditor
        S->>D: Read generic personal Blind Recount Task queue counts and active recount status only
        D-->>S: Redacted recount queue counts
        S-->>UI: Redacted Auditor DTO (no balances, SKU lists, pending adjustments, Short-Pick freezes, or shortage alerts, and no balance-view log)
        UI-->>User: Render Blind Recount queue only
    end

    loop While SCR-04 remains open
        alt Tab is visible and user interacted within last 90 seconds
            UI->>S: Refresh Overview summary every 9 seconds
            S-->>UI: Role-scoped Overview DTO (balance-view log still deduplicated 10 min for management)
        else Tab is hidden or idle past 90 seconds
            UI-->>UI: Pause automatic background requests (zero idle polling)
            User->>UI: Return to tab or interact
            UI->>S: Resume 9-second refresh cleanly
            S-->>UI: Fresh role-scoped Overview DTO
        end
    end
    Note over User,D: Postcondition: Each role sees only permitted server-filtered data, Auditor secrecy holds, and zero background requests fire while hidden or idle past 90 seconds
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

### US-04: Analytical Dashboard — Fill Rate, ABC Classification, and Dead Stock

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant UI as UI
    participant S as Service
    participant D as Data Store

    Note over User,UI: Precondition: Authorized Warehouse Manager / Supervisor or System Administrator opens SCR-07 (defaults 30d period, 30d Dead Stock, top active Base UoM alpha tie-break) with zero automatic polling
    User->>UI: Open SCR-07 or change period (7, 30, 90), Base UoM, or Dead Stock threshold (30, 60, 90)
    UI->>S: Request space, ABC, and Dead Stock snapshot (manual load only)
    S->>D: Verify management role and read warehouse timezone plus earliest Stock Ledger date
    D-->>S: Access result, timezone, and earliest history date (or creation date if empty)
    Note over S,D: read hints inform data-model composite indexes on Stock Ledger entries and Freeze Holds

    S->>D: Read active Storage Bins, summed positive on-hand balances (any Quality Status), and active Soft Freeze counts by Storage Zone
    D-->>S: Storage Zone fill counts (empty Zones marked with no-capacity dash)

    S->>D: Read net dispatched outbound volume in selected single Base UoM (excluding cancelled-before-dispatch and supplier returns) and active SKU count
    D-->>S: Dispatched volume per active SKU and zero-volume active SKU count (deactivated excluded)
    alt Selected period or Dead Stock threshold exceeds recorded history span
        S->>S: Attach short-history notice with recorded calendar days in warehouse timezone
    end
    alt Zero dispatched volume for selected period and Base UoM
        S->>S: Build explicit zero-volume empty state (no invalid percentages or broken chart)
    else Positive dispatched volume exists
        S->>S: Rank A up to 80%, B up to 95%, C remainder with SKU code tie-break (never mixes Base UoM units)
    end

    S->>D: Read good Storage balances per (SKU, Batch, Storage Bin), earliest receipt-to-warehouse date, Batch Hold and expiry flags, and outbound dispatch presence in window
    D-->>S: Candidate lot records
    S->>S: Split actionable Dead Stock from badged Batch Hold and expired lots (excluded from headline count)

    S->>D: Record non-redacted balance view (conditional 10-minute dedup upsert for management roles)
    Note over S,D: persists non-redacted balance-view timestamp for Warehouse Manager / Supervisor or System Administrator
    S-->>UI: Space, ABC, Dead Stock, and optional history/empty-state DTO
    UI-->>User: Render SCR-07 utilization, ABC, and Dead Stock sections (zero background 9-second polling)
    Note over User,D: Postcondition: Single-unit analytics prevent incompatible sums, newly received stock is never flagged as Dead Stock, and zero automatic polling runs on SCR-07
```

### US-05: Analytical Dashboard — Flow trends, exceptions, accuracy, and manual-refresh guard

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant UI as UI
    participant S as Service
    participant D as Data Store

    Note over User,UI: Precondition: Authorized management actor interacts with SCR-07 (zero automatic 9-second background polling)
    User->>UI: Load SCR-07, update filters, or press manual Refresh
    UI->>S: Request trends, exceptions, accuracy, and shrinkage snapshot
    S->>S: Validate period (7, 30, 90) and Dead Stock threshold (30, 60, 90) strictly
    alt Period or Dead Stock threshold is unsupported
        S-->>UI: Reject explicitly with allowed-values message (never substitute defaults)
        UI-->>User: Show validation error on SCR-07
    else Parameters valid
        alt Manual Refresh pressed while durable cooldown (default 5 seconds) is active
            S->>D: Check durable manual-refresh cooldown
            D-->>S: Cooldown active
            S-->>UI: Reject refresh with brief wait guidance
            UI-->>User: Keep Refresh button disabled and show wait notice
        else Initial load, filter change, or manual Refresh with clear cooldown
            opt Request came from manual Refresh button
                S->>D: Record manual-refresh cooldown event (default 5 seconds across instances)
                Note over S,D: persists analytics manual-refresh cooldown event (informs data-model rate-limit scopes)
            end
            S->>D: Read daily external supplier receipts, customer dispatches, and Quarantine Return to Supplier in selected Base UoM and warehouse timezone
            D-->>S: Flow entries (opening_balance seeds, internal moves, and same-Bin quality conversions excluded)
            S->>S: Fill continuous calendar-day axis including zero-activity days and partial current day (Return to Supplier separate)
            S->>D: Read Checker discrepancy lines, distinct Short-Pick Freeze Hold events (active and resolved), Blind Recount Task outcomes, Unmatched Findings, pending reviews, and Reason Code adjustments
            Note over S,D: read hints inform data-model composite indexes on Stock Ledger entries, Freeze Holds, Outbound Orders, and Warehouse Tasks
            D-->>S: Exception, recount, and adjustment records
            S->>S: Compute exact-match cycle-count accuracy (Unmatched inaccurate, cancelled/superseded excluded, pending separate), separate Quarantine Write-off / Scrap from opening_balance and un-netted surplus, and attach self-approval badges
            S->>D: Record non-redacted balance view (conditional 10-minute dedup upsert for management roles)
            S-->>UI: Trends, exceptions, accuracy, shrinkage, and self-approval badge DTO
            UI-->>User: Render SCR-07 sections with non-double-count caveat (temporarily disable Refresh button)
            opt Manager inspects a badged adjustment or recount
                User->>UI: Click self-approved record or discrepancy link
                UI-->>User: Navigate to existing audit or discrepancy review view
            end
        end
    end
    Note over User,D: Postcondition: Unsupported filters fail loudly, manual refresh enforces durable cooldowns, internal/opening_balance moves never distort metrics, and zero background polling executes
```

### US-06: Direct Analytical Dashboard authorization and 24-hour blind-count lookback

```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant UI as UI
    participant S as Service
    participant D as Data Store

    Note over User,UI: Precondition: Actor navigates directly to SCR-07 or requests its underlying metrics
    User->>UI: Open SCR-07 or request analytics data
    UI->>S: Request Analytical Dashboard access
    S->>D: Check warehouse membership and current active role
    D-->>S: Membership and role result
    alt Account Holder is not an active member of the warehouse
        S-->>UI: Hide warehouse existence (zero counts, SKUs, or metadata leaked)
        UI-->>User: Show not-found view without confirming existence
    else Active role is Inventory Auditor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, or Loader / Shipper
        S-->>UI: Deny access due to role restriction (zero metrics leaked)
        UI-->>User: Show explicit role-restriction notice
    else Active role is Warehouse Manager / Supervisor or System Administrator
        S->>D: Record non-redacted balance view (conditional 10-minute dedup upsert)
        Note over S,D: persists non-redacted balance-view timestamp exclusively for management roles (preserved across role switch and Sandbox Reset)
        S-->>UI: Authorized SCR-07 analytics payload
        UI-->>User: Render SCR-07

        opt Actor switches active role to Inventory Auditor via SCR-02 (extends Critical flow 2)
            User->>UI: Select Inventory Auditor in SCR-02 Role Switcher
            UI->>S: Persist active role change
            S->>D: Update membership active role
            UI->>UI: Clear all cached previous-role dashboard data immediately (zero manager-metric flash)
            alt Actor remained on SCR-07
                UI->>S: Re-verify SCR-07 access for Inventory Auditor
                S-->>UI: Deny access due to role restriction
                UI-->>User: Flip immediately to role-restriction notice
            else Actor opens SCR-04
                UI->>S: Request SCR-04 Overview as Inventory Auditor
                S-->>UI: Redacted Blind Recount queue only (zero new balance-view log written)
                UI-->>User: Render Blind Recount queue (prior balance-view timestamp intact)
            end
            opt Actor submits a Blind Recount Task within 24 hours
                User->>UI: Submit Blind Recount Task
                UI->>S: Submit recount findings
                S->>D: Read prior non-redacted balance-view timestamp inside 24-hour lookback window
                D-->>S: Prior view timestamp found
                S->>D: Persist recount submission flagged with expected-stock-viewed notice
                Note over S,D: persists blind recount submission carrying prior-view notice for supervisor review
                S-->>UI: Submission confirmed
                UI-->>User: Show recount submitted (supervisor sees prior-view notice)
            end
        end
    end
    Note over User,D: Postcondition: Non-members see no existence leak, non-management roles cannot read SCR-07, cache clears immediately on role switch, and 24-hour prior-view audit flag survives intact
```

**Runtime coverage check (use-case pass — `spec.md` §4):**

| User story | Realizing flow(s) |
|---|---|
| `US-01` | `US-01` |
| `US-02` | `Critical flow 1`, `US-02a`, `US-02b` |
| `US-03` | `US-03a`, `Critical flow 2` |
| `US-04` | `US-04` |
| `US-05` | `US-05` |
| `US-06` | `Critical flow 2`, `US-06` |

**Runtime coverage check (AC pass — `spec.md` §5):**

| AC | Shown by | Branch / step |
|---|---|---|
| `AC-01` | `US-01` | `No Sandbox Warehouse owned yet` -> baseline seed -> `Open SCR-04` |
| `AC-02` | `US-01` | `Account Holder already owns a Sandbox Warehouse or concurrent double-trigger hits uniqueness` |
| `AC-03` | `US-01`, `US-02b` | Reconciliation check in `US-01`; post-reset reconciliation confirmation in `US-02b` |
| `AC-04` | `Critical flow 1`, `US-02b` | `SCR-03` active-work warning check -> atomic wipe & re-seed preserving id/name/timezone/owner/balance logs -> clear banner & redirect to `SCR-04` |
| `AC-05` | `Critical flow 1`, `US-02b` | `Non-member, non-owner (incl. non-owner System Administrator), or Custom Warehouse` denial branch |
| `AC-06` | `US-02a` | Solo indicator (no `Seat` quota, no silent legacy eviction), blocked invite/direct-add, `SCR-06` verbatim `Danger Zone` deletion |
| `AC-07` | `Critical flow 1`, `US-02a`, `US-02b` | Active reset / cooldown rejection (`Critical flow 1`), create/delete exempt from cooldown (`US-02a`), concurrent floor mutation shared-lock rejection (`US-02b`) |
| `AC-08` | `US-03a`, `Critical flow 2` | Management branch with role-limited quick actions and owner-only Sandbox age-nudge shortcut to `SCR-03` |
| `AC-09` | `US-03a` | 6 operator/floor roles branch (server-side omission of management metrics, active task/cart status, resume shortcuts) |
| `AC-10` | `US-03a`, `Critical flow 2` | `Inventory Auditor` server-side redaction branch (generic `Blind Recount Task` queue only) |
| `AC-11` | `US-03a` | Polling `loop` (9 s visible/active, paused hidden or idle past 90 s, clean resume) |
| `AC-12` | `US-04` | `Fill Rate` per `Storage` `Zone` (any `Quality Status > 0`, empty dash) + `Soft Freeze` count |
| `AC-13` | `US-04` | Single `Base UoM` `ABC Classification` (`A` 80% / `B` 95% / `C`, `SKU` tie-break, separate zero-volume count) |
| `AC-14` | `US-04` | Short-history notice branch + zero-volume empty-state branch |
| `AC-15` | `US-04` | `Dead Stock` per `(SKU, Batch, Storage Bin)` from earliest receipt, separating `Batch Hold` and expired lots |
| `AC-16` | `US-05` | Continuous daily external flow trends in selected `Base UoM` / warehouse timezone (`Return to Supplier` separate, `opening_balance` / internal excluded, zero polling) |
| `AC-17` | `US-05` | `Checker` vs distinct `Short-Pick` `Freeze Hold`s, exact-match cycle-count accuracy (`Unmatched` inaccurate, pending separate), `Reason Code` shrinkage / un-netted surplus, self-approval badges |
| `AC-18` | `US-05` | Unsupported filter rejection branch + durable manual-refresh cooldown rejection branch |
| `AC-19` | `US-06` | Direct `SCR-07` non-member existence hiding + 7 non-management roles explicit denial |
| `AC-20` | `Critical flow 2`, `US-06` | Immediate cache clear on role switch, management-only 10-min deduped balance-view log, preserved 24-hour prior-view flag on submitted `Blind Recount Task` |

**Flagged items (notes only — no ADR auto-created):**
- **Participants & sync mode:** Zero new participants beyond §5; all flows are synchronous request-response (plus client-side 9 s visibility-/idle-gated polling on `SCR-04`). No webhooks, queues, cron jobs, or external storage calls exist, so no `<message-bus>` or `<external-system>` async retry/dead-letter flows apply.
- **Seeded block naming note:** Pre-existing `Critical flow 1` and `Critical flow 2` (from `design`) remain untouched verbatim and keep their concrete §5 container display names; all 7 newly added flows (`US-01`, `US-02a`, `US-02b`, `US-03a`, `US-04`, `US-05`, `US-06`) strictly use generic participants (`User`, `UI`, `Service`, `Data Store`).
- **Cooldown & `data-model` signals:** Record `sandbox_reset_short` / `sandbox_reset_daily` events strictly on reset commit (lock conflicts and `Danger Zone` deletion do not consume the reset cooldown budget); check/record `analytics_manual_refresh` strictly on manual Refresh button clicks (never on initial load or filter changes). Persist/read notes align with ADR-0003: partial unique single-`Sandbox Warehouse` index, `warehouses.sandbox_seeded_at`, extended `auth_rate_limits` scopes, conditional 10-min upsert on `audit_balance_view_logs`, and 4 composite analytics indexes (`stock_ledger_entries`, `warehouse_tasks`, `bin_freeze_holds`, `outbound_orders`).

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
