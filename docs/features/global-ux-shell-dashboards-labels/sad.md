---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2027-01-01"
feature_size: "L"
target_surfaces: ["backend-service", "web-frontend"]
---

# Software Architecture Document — global-ux-shell-dashboards-labels

## 1. Introduction and goals

**Intent.** Standardize global workspace UI/form/table/modal/timestamp ergonomics (Block A), upgrade the workspace Header/Sidebar shell, Settings warehouse-switching/creation behavior, and multi-role localized `Active Task/Cart Banner` (Block B), transform the Operational Overview into an action-ready dashboard for all nine operational roles while enforcing `Inventory Auditor` blind-count secrecy (Block C), and rebuild Barcode Label Printing into a wide two-column layout with deterministic zero-selected handling and direct print support (Block F) across Ukrainian (`uk`) and English (`en`).

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Responsive operational speed** — Overview loads (≤ 300 ms p95), instant-scan lookups (≤ 250 ms p95), multi-role active-work resolution (≤ 150 ms p95), and client PDF generation (≤ 800 ms for 50 labels) stay snappy on `$0` serverless hosting.
2. **Role & secrecy integrity** — `Inventory Auditor` blind-count redaction, cross-tenant scan/active-work isolation, `System Administrator`-only warehouse metadata editing, and account-quota `+ Create warehouse` enforcement hold server-side without leaks.
3. **Visual stability & cross-viewport usability** — Zero hydration mismatches on Vercel UTC SSR, `CLS ≤ 0.1`, `>= 44 px` touch targets, WCAG 2.1 AA contrast, and 90 s idle/visibility polling preservation across desktop and mobile.

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| Account Holder (all 9 operational roles) | Consistent forms, filters, local timestamps, aligned shell, and multi-role unfinished-work recovery | No |
| System Administrator & Warehouse Manager / Supervisor | Clickable funnels, shift activity summary, 6 KPI drill-downs, and safe Settings metadata/quota controls | No |
| Floor roles (WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, Inventory Auditor) | Instant scan entry, top-5 order queues, blind-redacted recount summary, and reliable 2-column label printing | No |
| Tech Lead / Security Lead | SAD, ADR, Biome boundary, and secrecy/authz approval | Yes |

## 2. Constraints

**Technical.**
- Node.js `26.x`, TypeScript `7.0.2` (`strict: true`, `noUncheckedIndexedAccess: true`), Next.js `16.5.0` App Router + React `19.3.1`, Tailwind CSS `4.3.5`, Radix UI, `next-intl` `4.16.3` (`uk` default, `en`), TanStack Query `5.108.6`, `jsbarcode` `3.12.3`, `qrcode` `1.5.4`, `pdf-lib` `1.17.1`.
- PostgreSQL `18` via Drizzle ORM `0.45.4` (`pg` local / `@neondatabase/serverless` pooled WebSocket prod; `drizzle-orm/neon-http` banned). **Zero SQL schema migrations** in Step 14 (schema additions live in Step 15).
- Biome `2.6.10` enforces `noImportCycles` and 4-layer boundaries (`domain` / `application` / `infrastructure` / `presentation`, plus `src/app/` thin-shell rules) per `docs/adr/0002`.

**Organisational.**
- Solo maintainer (`Nazarii Lesniak`) operating on a strict `$0` hosting ceiling (Vercel Free + Neon Free 100 CU-hrs/mo with 5-min scale-to-zero).
- Step 14 (Wave 7) in `docs/roadmap.md`, immediately unlocking Step 15 (`operational-modules-ux-schema-rbac`) and Step 16 (`sandbox-ukrainian-clean-seed`).

**Conventions.**
- Engineering contract in `AGENTS.md`, locked foundation ADRs `docs/adr/0001`–`0003`, design canon in `docs/design-system.md`, and canonical glossary in `CONTEXT.md`.
- Non-abbreviated `camelCase` TypeScript identifiers, `why`-only comments, typed `Result<T, AppError>` with 11 `APP_ERROR_CODES`, and domain-split locale files `messages/{uk,en}/*.json`.

**Regulatory / external.**
- No payment card or government PII processed; bilingual `uk`/`en` copy parity and WCAG 2.1 AA contrast (`>= 4.5:1` text / `>= 3:1` UI) apply across all screens.

## 3. Context and scope

`global-ux-shell-dashboards-labels` operates inside the authenticated RackLoop WMS workspace for signed-in `Account Holder`s across desktop and mobile browsers. It refines the shared UI layer, workspace navigation chrome, Warehouse Settings controls, multi-role active-work detection, Operational Overview projections and instant-scan lookup, and browser-local barcode label printing—all within the existing monolith and PostgreSQL 18 database with no new external services.

<!-- brownfield: grounded in fresh docs/architecture-map.md (commit cddfa06) + direct inspection of src/shared/ui/*, src/shared/labels/label-print-dialog.tsx, src/modules/warehouses/*, src/modules/analytics/*, and src/instrumentation.ts -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| Account Holder (9 operational roles) | Person | Navigates workspace shell, filters/edits forms, monitors Overview, scans barcodes, switches warehouses, and prints labels |
| Browser Print / PDF Subsystem | System (external — client) | Renders direct `window.print()` output and saves client-generated `pdf-lib` label PDFs |
| PostgreSQL 18 (Docker local / Neon Free prod) | System (internal datastore) | Serves existing read queries for active tasks/carts, Overview KPIs/funnels/queues, instant-scan lookup, and warehouse settings |

**C4 Context (L1):**

```mermaid
C4Context
    title global-ux-shell-dashboards-labels — System Context

    Person(actor, "Account Holder (9 Roles)", "Operates workspace shell, role dashboards, settings, and label printing on mobile or desktop")
    System(wms, "RackLoop WMS", "Bilingual Next.js 16 App Router monolith delivering global UX primitives, multi-role banner, role dashboards, and label printing")
    System_Ext(browserPrint, "Browser Print & PDF", "Client-side PDF download and native print dialog")

    Rel(actor, wms, "Uses shell, dashboards, instant scan, and settings", "HTTPS")
    Rel(wms, browserPrint, "Generates label PDFs and triggers direct print", "Browser API")
```

## 4. Solution strategy

**Top strategic choices (the seeds for ADRs):**

1. **Target surfaces (`target_surfaces: ["backend-service", "web-frontend"]`) & Hybrid Next.js App Router UI** — Inherit the locked App Router Modular Domain Monolith (`docs/adr/0001`, `docs/adr/0002`): SSR layouts/pages load initial warehouse/shell/active-work state, Server Actions and `/api/w/[warehouseId]/analytics/overview` serve role-gated reads and scan lookups, and React 19 client islands render responsive UI primitives, 90 s idle/visibility-gated TanStack Query polling, and browser-local `pdf-lib` label PDFs. No separate ADR needed (inherits foundation ADRs).
2. **Structured multi-role `ActiveWorkProviderPort` (`ADR-0001`)** — Refactor `ActiveWorkProviderPort.getActiveWorkForMember()` to return a typed `readonly ActiveWorkItem[]` checking both active tasks and virtual carts in one transaction (with joined human-readable bin addresses and order numbers), delegating all localization to `ActiveCartBanner` via `next-intl`.
3. **Server-side role-gated Overview queues & instant-scan lookup (`ADR-0002`)** — Extend `getOperationalOverview` with management `shiftActivity` and floor-role `nextOrders` (limit 5) + `completedTodayCount` (omitted server-side for `Inventory Auditor`), and add a role-gated `resolveOverviewScanTarget` lookup matching cart/order/parcel codes strictly within the caller's warehouse and active role stage.
4. **Hydration-safe client `<LocalTimestamp />` primitive (`ADR-0003`)** — Keep all server/DB timestamps `UTC` and centralize two-line browser-local `dd.mm.yyyy` / `HH:mm` formatting + `UTC` hover tooltip inside one shared client component in `src/shared/ui/` so Vercel UTC SSR produces zero hydration mismatches.

## 5. Building block view

The feature follows the repository's 4-layer Modular Domain Monolith (`domain/` → `application/` → `infrastructure/` → `presentation/` + root `service.ts` + `index.ts` facade) with Biome-enforced layer boundaries and inverted cross-module ports wired once in `src/instrumentation.ts`.

**Internal decomposition (touched areas):**

```
src/
├── instrumentation.ts                          # Multi-role ActiveWorkProviderPort wiring (task + cart + bin/order joins)
├── shared/
│   ├── ui/                                     # FilterBar, SelectField, TextField, TextAreaField, FormDialog, ConfirmDialog,
│   │                                           # DataTable, WorkspaceShell, ActiveCartBanner, MetricCard, NEW LocalTimestamp
│   └── labels/                                 # LabelPrintDialog (820px 2-col, 0-selected, Print), barcode-svg.ts, pdf-generator.ts
└── modules/
    ├── warehouses/                             # active-work-port.ts, workspace-shell-client.tsx, warehouse-settings-client.tsx, settings-posture.ts
    └── analytics/                              # domain/types.ts, application/analytics-use-cases.ts, infrastructure/analytics-read-repository.ts,
                                                # presentation/operational-overview-client.tsx, actions.ts (instant-scan lookup)
messages/{uk,en}/                               # shell.json, common.json, warehouses.json, analytics.json, inbound.json (label print), audit.json
```

**C4 Container (L2):**

```mermaid
C4Container
    title global-ux-shell-dashboards-labels — Containers

    Person(actor, "Account Holder (9 Roles)")

    Container_Boundary(wms, "RackLoop WMS") {
        Container(web, "Web Frontend (React 19 + Next.js App Router)", "TypeScript 7, Tailwind v4, Radix UI, next-intl, TanStack Query, pdf-lib", "Shared UI primitives, aligned shell, multi-role banner, 9-role Overview dashboards, and 2-column label printing")
        Container(backend, "Backend Service (Next.js Server Actions & API Routes)", "TypeScript 7, Modular Domain Monolith, Drizzle ORM", "Multi-role ActiveWorkProviderPort, role-gated Overview projections, instant-scan lookup, and Settings RBAC/quota guards")
        ContainerDb(db, "PostgreSQL 18", "PostgreSQL 18 (pg / Neon WebSocket Pool)", "Existing tenant-isolated operational tables (zero schema changes in Step 14)")
    }

    System_Ext(browserPrint, "Browser Print & PDF", "Local PDF download and window.print()")

    Rel(actor, web, "Interacts via mobile or desktop browser", "HTTPS")
    Rel(web, backend, "Invokes Server Actions and gated Overview polling", "HTTPS / RSC")
    Rel(backend, db, "Executes tenant-scoped read queries", "TCP / WSS")
    Rel(web, browserPrint, "Downloads generated PDFs and opens print dialog", "Browser API")
```

## 6. Runtime view

**Critical flow 1: Multi-role Active Task/Cart Banner resolution on role switch (`US-04`, `AC-05`)**

```mermaid
sequenceDiagram
    actor Member as Account Holder
    participant Web as Web Frontend
    participant Backend as Backend Service
    participant DB as PostgreSQL 18

    Member->>Web: Switch active role in Role Switcher (SCR-01)
    Web->>Backend: Persist active role & load workspace shell context
    Backend->>DB: Query active in-progress task (joined bin/order) AND virtual cart balance
    DB-->>Backend: Active task (Inventory Auditor, bin AAA-01-01-1-A) + non-empty cart (Picker)
    Backend-->>Web: Structured ActiveWorkItem[] filtered for roles != activeRole
    Web-->>Member: Render localized multi-role banner with one-click switch-and-resume controls
```

**Critical flow 2: Checker / Packer / Loader Overview instant-scan navigation (`US-07`, `AC-08`, `AC-09`)**

```mermaid
sequenceDiagram
    actor Worker as Checker / Packer / Loader
    participant Web as Web Frontend
    participant Backend as Backend Service
    participant DB as PostgreSQL 18

    Worker->>Web: Scan cart, order, or parcel barcode on Overview (SCR-07)
    Web->>Backend: Resolve scan target for active warehouse and active role
    Backend->>DB: Look up matching order/parcel scoped to warehouse and eligible stage
    alt Valid match for active role stage
        DB-->>Backend: Matched order record
        Backend-->>Web: Matched navigation target (SCR-08)
        Web-->>Worker: Navigate directly to order Verify / Pack / Ship screen
    else Unknown code or ineligible stage
        DB-->>Backend: No eligible match
        Backend-->>Web: Typed not-found / ineligible-stage error
        Web-->>Worker: Keep on Overview and show localized inline error below scan input
    end
```

### Flow 3: List filtering, local-time display, and dirty-state edit submission (`US-01`, `AC-01`, `AC-02`)

```mermaid
sequenceDiagram
    actor User
    participant UI
    participant Service
    participant DataStore

    Note over User,UI: Precondition: Account Holder opens a workspace list screen (SCR-02)
    User->>UI: Enter search query or select filter option
    UI->>Service: Request filtered list for active warehouse
    Service->>DataStore: Read tenant-scoped records
    DataStore-->>Service: Matching rows with universal timestamps
    Service-->>UI: Return filtered rows
    UI-->>User: Render single-row filter bar, Reset button, compact icon actions, and browser-local timestamps (UTC tooltip)

    User->>UI: Click Edit icon to open edit modal (SCR-03)
    UI-->>User: Render code-in-title modal with Save disabled (clean state)
    User->>UI: Modify form fields and attempt Save
    alt Unchanged values or missing required field
        UI-->>User: Keep Save disabled or show localized inline validation error
    else Dirty and valid required fields
        UI->>Service: Submit updated entity fields
        Note over Service,DataStore: persists updated entity record
        Service->>DataStore: Update entity within active warehouse
        DataStore-->>Service: Updated record
        Service-->>UI: Confirm save
        UI-->>User: Close modal and refresh SCR-02 list
    end
```

### Flow 4: Operational confirmation modal with pre-check blockers and safe deactivation (`US-02`, `AC-03`)

```mermaid
sequenceDiagram
    actor User
    participant UI
    participant Service
    participant DataStore

    Note over User,UI: Precondition: Authorized actor clicks Deactivate or Permanent Delete on SCR-02
    User->>UI: Open operational confirmation modal (SCR-04)
    alt Pre-check blocker present (stock, active tasks, or history)
        UI-->>User: Show blocker warning banner, disable destructive button, and offer Deactivate instead
        opt Actor pivots to Deactivate instead
            User->>UI: Click Deactivate instead
            UI->>Service: Request soft deactivation
            Note over Service,DataStore: persists entity inactive state
            Service->>DataStore: Mark entity inactive
            DataStore-->>Service: Deactivated
            Service-->>UI: Confirm deactivation
            UI-->>User: Close SCR-04 and refresh SCR-02
        end
    else No blockers present
        UI-->>User: Show entity identifier, consequences, and autofocus Cancel on permanent delete
        User->>UI: Confirm action
        UI->>Service: Execute deactivation or permanent deletion
        Note over Service,DataStore: persists entity state change or removal
        Service->>DataStore: Apply mutation inside tenant boundary
        DataStore-->>Service: Confirmed
        Service-->>UI: Return success
        UI-->>User: Close SCR-04 and refresh SCR-02
    end
```

### Flow 5: Workspace shell navigation, Settings warehouse switch, metadata edit, and quota-gated warehouse creation (`US-03`, `US-05`, `AC-04`, `AC-06`)

```mermaid
sequenceDiagram
    actor User
    participant UI
    participant Service
    participant DataStore

    Note over User,UI: Precondition: Authenticated Account Holder uses aligned shell (SCR-01) and opens Warehouse Settings (SCR-05)
    User->>UI: Navigate via sidebar or Command Palette
    UI-->>User: Highlight active sidebar section (including nested routes) and render warehouse name left in header
    alt Switch to another accessible warehouse from SCR-05
        User->>UI: Select target warehouse in Warehouse Switcher
        UI->>Service: Verify membership for target warehouse
        Service->>DataStore: Read target warehouse settings context
        DataStore-->>Service: Target warehouse settings
        Service-->>UI: Return target Settings view
        UI-->>User: Stay on SCR-05 for newly selected warehouse
    else Edit warehouse name or address
        User->>UI: Submit updated warehouse metadata
        UI->>Service: Request warehouse metadata update
        alt Active role is System Administrator
            Note over Service,DataStore: persists warehouse metadata
            Service->>DataStore: Update warehouse name and address
            DataStore-->>Service: Updated warehouse
            Service-->>UI: Confirm save
            UI-->>User: Show updated metadata and toast
        else Non-administrator active role
            Service-->>UI: Deny with authorization error
            UI-->>User: Keep metadata read-only and show localized error
        end
    else Create new Custom Warehouse
        User->>UI: Submit new warehouse form from SCR-05
        UI->>Service: Request Custom Warehouse creation for Account Holder
        Service->>DataStore: Count owned Custom Warehouses
        alt Owned Custom Warehouses below Free-tier cap
            Note over Service,DataStore: persists new warehouse and owner membership
            Service->>DataStore: Create warehouse and owner membership
            DataStore-->>Service: Created warehouse
            Service-->>UI: Return new warehouse context
            UI-->>User: Open newly created workspace
        else Owned Custom Warehouse cap reached
            Service-->>UI: Reject with quota-exceeded error
            UI-->>User: Show localized quota limit message and block creation
        end
    end
```

### Flow 6: Role-adapted Operational Overview load and Inventory Auditor secrecy (`US-06`, `US-07`, `AC-07`, `AC-08`, `AC-10`)

```mermaid
sequenceDiagram
    actor User
    participant UI
    participant Service
    participant DataStore

    Note over User,UI: Precondition: Account Holder opens or manually refreshes Operational Overview (SCR-06 / SCR-07)
    User->>UI: Open Overview or click manual refresh icon
    UI->>Service: Request Operational Overview for active warehouse and active role
    Service->>DataStore: Verify active membership and active role
    alt Management role (System Administrator or Warehouse Manager / Supervisor)
        Service->>DataStore: Read Inbound/Outbound stage counts, exception counts, shift activity, and 6 KPI aggregates
        DataStore-->>Service: Management overview data
        Service-->>UI: Return management projection
        UI-->>User: Render SCR-06 with clickable funnels, threshold exceptions, shift activity, 6 KPI links, and Online relative status
    else Floor operational role (Operator, Receiver, Picker, Checker, Packer, Loader)
        Service->>DataStore: Read role metrics, next-5 eligible orders queue, and completed-today count
        DataStore-->>Service: Floor queue data
        Service-->>UI: Return floor-role projection
        UI-->>User: Render SCR-07 with single Primary CTA or instant scan + next-5 queue
    else Inventory Auditor
        Service->>DataStore: Read open/in-progress recount counts and assigned bins only
        DataStore-->>Service: Redacted recount summary
        Service-->>UI: Return blind-redacted projection (no expected stock, SKU lists, pending discrepancy counts, or short-pick hints)
        UI-->>User: Render SCR-07 with clickable recount counters, primary queue CTA, and active task context
    end
```

### Flow 7: Barcode Label Printing pre-selection, zero-selected guard, PDF download, and direct print (`US-08`, `AC-11`, `AC-12`)

```mermaid
sequenceDiagram
    actor User
    participant UI
    participant Service
    participant DataStore
    participant ExternalSystem

    Note over User,UI: Precondition: Authorized actor opens Barcode Label Printing (SCR-09) from SCR-02 or SCR-08
    User->>UI: Open Barcode Label Printing dialog
    UI->>Service: Request selectable SKU or Bin label metadata (when opened as general tool)
    Service->>DataStore: Read tenant-scoped label metadata
    DataStore-->>Service: Label metadata items
    Service-->>UI: Return metadata list
    alt Zero items selected (general open or all unchecked)
        UI-->>User: Show zero-selected preview prompt and disable Download PDF and Print buttons
    else 1 to 50 labels selected (or opened from specific SKU/bin/row)
        UI-->>User: Render wide 2-column dialog with live preview (bold code, 1-2 line name, barcode + human-readable text) and enabled buttons
        alt Click Download PDF
            User->>UI: Click Download PDF (selected: N)
            UI->>ExternalSystem: Generate and download client-side PDF matching preview
            ExternalSystem-->>User: Save PDF file
        else Click Direct Print
            User->>UI: Click Print
            UI->>ExternalSystem: Invoke native browser print dialog
            ExternalSystem-->>User: Print labels
        end
    else Requested total labels exceed 50-label cap
        UI-->>User: Block action and show localized 50-label sheet limit error
    end
```

**Runtime coverage matrix (§4 US & §5 AC → §6 flows):**

| Spec Item | Covered By | Branch / Note |
|---|---|---|
| US-01 | Flow 3 | `SCR-02` filtering/local-time & `SCR-03` dirty-state edit |
| US-02 | Flow 4 | `SCR-04` pre-check blockers, deactivation pivot & permanent-delete confirm |
| US-03 | Flow 5 | `SCR-01` aligned header/sidebar navigation & active highlight |
| US-04 | Critical flow 1 (seeded) | `SCR-01` multi-role localized Active Task/Cart Banner |
| US-05 | Flow 5 | `SCR-05` Settings-preserving switch, admin metadata edit & account-quota creation |
| US-06 | Flow 6 | `SCR-06` Management funnels, shift activity, threshold exceptions & 6 KPI links |
| US-07 | Flow 6 + Critical flow 2 (seeded) | `SCR-07` role-adapted dashboards, instant scan (`SCR-08`) & Auditor secrecy |
| US-08 | Flow 7 | `SCR-09` 2-column label printing, 0-selected guard, PDF download & direct print |
| AC-01 | Flow 3 | Happy path (`SCR-02` + `SCR-03`) |
| AC-02 | Flow 3 | `alt Unchanged values or missing required field` |
| AC-03 | Flow 4 | `alt Pre-check blocker present` & `else No blockers present` |
| AC-04 | Flow 5 | Opening shell navigation & active sidebar highlight |
| AC-05 | Critical flow 1 (seeded) | Multi-role active task + virtual cart banner |
| AC-06 | Flow 5 | `alt Switch` / `else Edit metadata` / `else Create new Custom Warehouse` |
| AC-07 | Flow 6 | `alt Management role` |
| AC-08 | Flow 6 + Critical flow 2 (seeded) | `else Floor operational role` + `alt Valid match for active role stage` |
| AC-09 | Critical flow 2 (seeded) | `else Unknown code or ineligible stage` |
| AC-10 | Flow 6 | `else Inventory Auditor` (server-side blind redaction) |
| AC-11 | Flow 7 | `else 1 to 50 labels selected` → Download PDF / Direct Print |
| AC-12 | Flow 7 | `alt Zero items selected` & `else Requested total labels exceed 50-label cap` |

> **Flagged notes for downstream:** Zero new database tables, columns, or indexes are required in Step 14 (no schema change — `data-model` is N/A on the `standard` route). All 5 new flows use only generic participants matching §5 containers + client `ExternalSystem` (`Browser Print & PDF`).

## 7. Deployment view

Reuses the existing single Next.js 16 deployment unit on Vercel Free and existing PostgreSQL 18 database on Neon Free (local Docker in dev) with zero new runtime services, zero background workers, and zero DB migrations.

**Monitoring:**
- Server timing logs / integration benchmark assertions for Overview load (`≤ 300 ms`), instant-scan lookup (`≤ 250 ms`), and active-work resolution (`≤ 150 ms`).
- Automated polling unit tests verifying `90 s` idle timeout and hidden-tab pause so Neon Free's 5-minute scale-to-zero and 100 CU-hrs/mo budget are never breached.

**Scaling thresholds:**
- Existing Neon Free 100 CU-hrs/mo ceiling; Overview queries remain bounded (`LIMIT 5` on floor queues, indexed warehouse/status predicates) and label PDF generation runs 100% client-side (`≤ 50` labels/sheet).

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Layer boundaries & IoC | Biome 2 `noRestrictedImports` + `noImportCycles`; cross-module ports wired in `src/instrumentation.ts` | `docs/adr/0002`, `biome.json` |
| Error handling | Typed `Result<T, AppError>` (`11` `APP_ERROR_CODES`) mapped to localized `uk`/`en` UI messages | `src/shared/errors/index.ts`, `docs/design-system.md` |
| Local-time display | Server/DB remain `UTC`; client renders two-line browser-local `dd.mm.yyyy` / `HH:mm` + `UTC` hover tooltip via `<LocalTimestamp />` | `ADR-0003`, `src/shared/ui/` |
| Internationalization | Domain-split JSON catalogs in `messages/{uk,en}/*.json` via `next-intl`; zero raw English strings from backend/IoC | `src/shared/i18n/`, `ADR-0001` |
| Authorization & secrecy | Server-side active membership & role verification; `Inventory Auditor` blind-count redaction enforced in `analytics` read layer | `ADR-0002`, `CONTEXT.md` |
| Polling & idle safety | TanStack Query with `useIdleVisibilityGate` (`90 s` idle pause, hidden-tab pause); UI shows `Online (updated just now)` + `↻` with zero `9s` copy | `src/shared/polling/` |
| Accessibility & responsive | `responsive-both` (`< 768 px` mobile, `>= 1024 px` desktop), `>= 44 px` touch targets, WCAG 2.1 AA contrast, thin dark scrollbars | `docs/design-system.md` |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Return structured multi-role active-work items from ActiveWorkProviderPort | Accepted | §4, §5, §6 |
| 0002 | Serve role-gated Overview queues and instant-scan lookup server-side | Accepted | §4, §5, §6 |
| 0003 | Format browser-local timestamps in a hydration-safe client primitive | Accepted | §4, §5, §8 |

ADR files live under `docs/features/global-ux-shell-dashboards-labels/adr/NNNN-<title>.md`.

## 10. Quality requirements

**QG-1. Responsive operational speed**
- **When:** An authenticated `Account Holder` loads Operational Overview (`SCR-06`/`SCR-07`), submits an Overview instant scan, switches roles triggering multi-role active-work resolution, or generates a 50-label PDF in `SCR-09`.
- **Then:** Operational Overview load p95 `≤ 300 ms`, Overview instant-scan lookup p95 `≤ 250 ms`, multi-role Active Task/Cart resolution p95 `≤ 150 ms`, and client-side PDF generation (up to 50 labels) `≤ 800 ms` (verbatim from `spec.md` §6).
- **How verify:** Vitest unit/integration timing assertions and server-timing checks against indexed queries; client PDF generation benchmark test in `src/shared/labels/`.

**QG-2. Role, tenant, and blind-count secrecy integrity**
- **When:** An `Inventory Auditor` loads or refreshes Operational Overview, a non-administrator opens Warehouse Settings, or a floor worker scans a barcode belonging to another warehouse or ineligible order stage.
- **Then:** Expected stock quantities, expected SKU lists, pending Discrepancy Adjustment counts, and Short-Pick variance hints are redacted server-side for `Inventory Auditor`; non-administrators cannot mutate warehouse name/address while `+ Create warehouse` honors the Free-tier owned-warehouse cap (`< 1`); cross-tenant or wrong-stage scans stay on Overview with a localized error without disclosing foreign records.
- **How verify:** Integration authorization/secrecy tests in `src/modules/analytics/` and `src/modules/warehouses/`.

**QG-3. Visual stability, accessibility, and idle polling safety**
- **When:** Workspace screens render across Vercel UTC SSR + client hydration, desktop (`>= 1024 px`) and mobile (`< 768 px`) viewports, and idle/hidden browser tabs.
- **Then:** `CLS ≤ 0.1`, touch targets `≥ 44 px`, WCAG 2.1 AA contrast (`≥ 4.5:1` text / `≥ 3:1` UI), zero React hydration warnings on `<LocalTimestamp />`, and `90 s` idle pause + hidden-tab pause produce `0` background requests while idle or hidden (verbatim from `spec.md` §6).
- **How verify:** Automated WCAG contrast & polling unit tests plus Playwright desktop + mobile E2E tests.

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| Shared UI primitive changes (`FilterBar`, `SelectField`, `FormDialog`, `ConfirmDialog`, `DataTable`) can trigger visual or test regressions across all 11 modules | High | Keep backward-compatible default props on shared primitives, run full `pnpm test:unit` + `pnpm test:e2e` across desktop and mobile before shipping | Nazarii Lesniak |
| `ConfirmDialog` serves both operational permanent-delete modals (autofocus `Cancel`) and Step 13 Settings/Danger Zone (`hideCancel`) | Medium | Gate `Cancel` visibility and autofocus explicitly via typed props (`hideCancel`, `initialFocus`) with dedicated unit tests | Nazarii Lesniak |
| `Delayed` exception indicator on Overview precedes Step 15's `outbound_orders.desired_ship_date` column | Low | Bind Overview exception indicator to existing overdue/discrepancy/on-hold signals in Step 14 and extend to `desired_ship_date` in Step 15 | Nazarii Lesniak |

**Accepted debt (acceptable in Step 14, resolved in Step 15):**
- Operational module screens (`topology`, `catalog`, `inventory`, `inbound`, `outbound`, `tasks`, `audit`) adopt the new shared UI primitives and pre-check blocker wiring incrementally in Step 15 (`operational-modules-ux-schema-rbac`) rather than rewriting all 7 operational modules inside Step 14.

## 12. Glossary

| Term | Meaning |
|---|---|
| Active Task/Cart Banner | Persistent workspace banner listing every other operational role where the caller holds an in-progress task or non-empty virtual cart, with direct one-click switch-and-resume (`CONTEXT.md`). |
| Blind Recount Task | Claimable `Inventory Auditor` count task on one `Storage` `Bin` executed without revealing expected stock quantities or SKU lists (`CONTEXT.md`). |
| Operational Overview | Role-adapted home dashboard (`SCR-06` for management, `SCR-07` for floor roles) with gated live refresh (`Online`) and manual refresh control. |
| Instant Scan Lookup | Role- and warehouse-scoped barcode resolution on `SCR-07` that routes `Checker`, `Packer`, or `Loader / Shipper` straight to the matched order's `SCR-08` execution screen. |
| LocalTimestamp | Shared hydration-safe client UI primitive rendering server `UTC` timestamps in the user's browser local timezone (`dd.mm.yyyy` / `HH:mm`) with exact ISO/UTC in a hover tooltip (`ADR-0003`). |
