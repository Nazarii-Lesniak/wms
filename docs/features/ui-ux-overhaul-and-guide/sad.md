---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-29"
feature_size: "L"
target_surfaces: [backend-service, web-frontend]
---

# Software Architecture Document — ui-ux-overhaul-and-guide

## 1. Introduction and goals

**Intent.** `ui-ux-overhaul-and-guide` (Step 13 on the living roadmap) elevates `RackLoop` from a functionally complete operational MVP into a cohesive, self-explanatory bilingual (`uk` default, `en`) warehouse management platform across five coordinated upgrades: (1) streamlined 3-field credential registration with collision-safe automatic username/display-name generation, compact flicker-free auth screens, deduplicated public calls-to-action, and a single-step simulated pricing dialog; (2) complete retirement of per-warehouse timezone configuration across UI, seven operational modules, and PostgreSQL (standardizing calendar-day and batch-expiry boundaries to UTC), unified sectioned-card Account Settings embedded inside the workspace shell (with a zero-warehouse standalone fallback), and matching Warehouse Settings with an unconditionally visible Warehouse Switcher for all nine roles; (3) independent desktop viewport scrolling for sidebar navigation and page content, bottom-pinned user footer with owner/role context badge, modern collapse/expand rail ergonomics, persisted default-collapsed navigation groups, right-aligned header `Role Switcher`, `Online`/`Offline` polling status, and viewport-centered `CommandPalette` with arrow-key scroll-into-view; (4) aligned modal footers and multi-column wrapped-label inputs, non-truncating dropdowns, alphabetical two-column clickable Topology `Zone` cards with left-aligned `Bin` tables and icon-only row actions, and cleaned Inventory toolbars; and (5) clearer bilingual recount-queue wording alongside an in-app searchable two-column `WMS Glossary` under Administration (all nine roles) linked to an end-to-end role-scoped `System Guide`.

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Layout stability & responsive ergonomics** — Hold `CLS <= 0.1`, `0 px` unintended horizontal overflow, touch-safe (`>= 44 × 44 px`) mobile/close controls, compact (`>= 32 × 32 px`) desktop row/chrome controls, and WCAG 2.1 AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text/boundaries) across Light and Dark themes on desktop and mobile.
2. **Data integrity, UTC determinism & bilingual parity** — Achieve `100%` transactional `up -> down -> up` migration pass rate with `0` orphaned timezone references across all seven operational modules, preserve credential/OAuth identity isolation and strict tenant authorization, and maintain `100%` `uk`/`en` key and interpolation placeholder parity.
3. **Interactive responsiveness & low-overhead reads** — Deliver `<= 50 ms` client-side filter latency (`WMS Glossary` and `CommandPalette`) with `0` extra network or database queries, `<= 300 ms` write p95 for profile and warehouse updates, and `<= 250 ms` read p95 for settings, Topology, Inventory, `WMS Glossary`, and `System Guide`.

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| Public Visitor | Fast 3-field registration, clear public pages, honest single-step pricing preview, flicker-free `uk`/`en` auth switching | No |
| Account Holder | Unified Account Settings inside workspace shell (or zero-warehouse standalone fallback), theme/language preferences, safe Google linking | No |
| Warehouse Owner | Exclusive `Sandbox Reset` and `Danger Zone` authority, persistent owner badge, unrestricted `Role Switcher`, full `System Guide` | Yes (Nazarii Lesniak) |
| System Administrator | Warehouse Name/Address management without timezone clutter, clean Topology/Settings forms, full `System Guide` | No |
| Warehouse Manager / Supervisor | Uncluttered workspace shell, UTC daily analytics and expiry consistency, clearer recount terminology, full `System Guide` | No |
| WMS Operator / Dispatcher | Aligned SKU/ASN/Order modals, non-truncating dropdowns, clean Inventory toolbars, full `System Guide` | No |
| Floor roles (`Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor`) | Independent-scroll workspace, preserved floor modal `Cancel` safety, searchable `WMS Glossary`, role-filtered `System Guide` (preserving `Inventory Auditor` blind-count secrecy) | No |
| Tech Lead | Architecture compliance, Biome layer boundaries, ADR sign-off, migration & security review | Yes (Nazarii Lesniak) |

<!-- Decision overrides (¶4) — populated by the critic resolution loop, empty otherwise. -->

## 2. Constraints

**Technical.**
- Runtime & language: Node.js `26.x`, TypeScript `7.0.2` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`), PNPM `>= 10.0.0` (CI pinned to PNPM 12).
- Web framework & UI: Next.js `16.5.0` (App Router, Turbopack with `experimental.turbopackPluginRuntimeStrategy: "forceWorkerThreads"`, `src/proxy.ts` replacing deprecated `middleware.ts`, `typedRoutes: true`), React `19.3.1`, Tailwind CSS `4.3.5`, Radix UI (`react-dialog`, `react-checkbox`, `react-popover`, `react-dropdown-menu`), `lucide-react` `1.88.0`, Motion `15.0.1`, `next-intl` `4.16.3` (12 domain-scoped JSON catalogs per locale in `messages/{uk,en}/*.json`), `next-themes` `0.4.6`, TanStack Query `5.108.6`.
- Auth, validation & persistence: Better Auth `1.7.30` (with built-in HTTP mutating endpoints disabled), Zod `4.6.7`, Drizzle ORM `0.45.4`, PostgreSQL `18` (`pg` `8.23.1` local/CI; `@neondatabase/serverless` `1.2.2` WebSocket `Pool` + `ws` on Neon Free; `drizzle-orm/neon-http` banned).
- Quality & hosting: Biome `2.6.10` (no ESLint), Vitest `4.1.12`, Playwright `1.65.2`; strict `$0/month` hosting ceiling (Vercel Free + Neon Free + UploadThing Free) per `docs/adr/0001`–`0003`.

**Organisational.**
- Solo product owner & tech lead (`Nazarii Lesniak`) owning architecture, implementation review, bilingual copy approval, and manual PR merge.
- Executed as one unified `L`-sized feature (Step 13 on `docs/roadmap.md`, `standard` route) with no hard external calendar deadline.

**Conventions.**
- Engineering contracts: `AGENTS.md`, `src/modules/AGENTS.md`, `src/shared/AGENTS.md`, and design canon `docs/design-system.md` (tool: `code`, posture: `responsive-both`, reuse `src/shared/ui/*` primitives and Tailwind v4 `@theme` tokens).
- Strict Biome 2 `noRestrictedImports` + `noImportCycles` boundaries: `src/app/**` imports only module public facades (`@/modules/<domain>`), never `@/modules/*/*` or `@/shared/db/*`; `src/modules/*/presentation/**` never imports `drizzle-orm`, `@/shared/db/*`, or `../infrastructure/*`.
- Typed `Result<TValue, AppError>` + 11 canonical `APP_ERROR_CODES`, RFC 9562 UUIDv7, non-abbreviated `snake_case` SQL / `camelCase` TypeScript, paired transactional raw SQL migrations (`migrations/NNNN_*.{up,down}.sql`, currently at `0053`), zero `use cache` on tenant/auth reads, never auto-merge PRs.

**Regulatory / external.**
- Security review required (`spec.md` §6.1, size `L`): touches credential registration, Google OAuth account-linking callbacks, persisted warehouse column drop, and role-filtered documentation access.
- Data classification: `confidential` PII for credentials/email; `internal` for tenant workspace settings and documentation. Preserve bidirectional unverified-email isolation, strict multi-tenant hiding of non-member warehouse existence, `Inventory Auditor` blind-count secrecy, same-origin OAuth callback validation, and existing auth/mutation rate limits.

## 3. Context and scope

`RackLoop` serves unauthenticated `Public Visitor` evaluators discovering the product and authenticated warehouse personnel operating across multi-tenant `Custom Warehouse` and solo `Sandbox Warehouse` workspaces in Ukrainian (`uk`) and English (`en`). This overhaul refines the public, authentication, settings, workspace shell, Topology, Inventory, Audit label, and in-app documentation (`WMS Glossary` + `System Guide`) experiences while retiring per-warehouse timezone configuration in favor of uniform UTC operational boundaries. The trust boundary lies at the `RackLoop WMS` web application perimeter: every browser request crosses locale routing and session/membership verification before reading or mutating tenant state or invoking external Google OAuth callbacks.

<!-- brownfield: scanned HEAD 684a8e4 (66 commits past architecture-map.md@26bdca5); 11 domain modules, 31 shared UI primitives, 12 domain-scoped locale catalogs per language, 53 paired SQL migrations, 7 modules consuming warehouses.timezone -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| Public Visitor | Person | Browses public landing, features, and pricing pages; uses compact 3-field registration or sign-in with flicker-free locale switch |
| Account Holder | Person | Manages profile, password, Google linking, and theme/language inside embedded workspace Account Settings (or zero-warehouse standalone fallback) |
| Warehouse Management & Operators (`Warehouse Owner`, `System Administrator`, `Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`) | Person | Operates settings, Warehouse Switcher, Topology, Inventory, Audit, Sandbox Reset, Danger Zone, `WMS Glossary`, and full A-to-Z `System Guide` |
| Warehouse Floor Workers (`Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor`) | Person | Operates workspace shell, floor confirmation dialogs, renamed `Recount Queue`, `WMS Glossary`, and role-scoped `System Guide` |
| Google OAuth | System (external) | Provides external social sign-in and verified account linking via Better Auth callbacks outside DB transactions |
| UploadThing Free | System (external) | Existing optional SKU raster thumbnail object store (`StoragePort`, unchanged by this feature) |

**C4 Context (L1):**

```mermaid
C4Context
    title ui-ux-overhaul-and-guide — System Context

    Person(visitor, "Public Visitor", "Explores public pages, pricing preview, and registers or signs in")
    Person(account_holder, "Account Holder", "Manages account profile, security, preferences, and onboarding")
    Person(management, "Warehouse Management & Operators", "Owner, Admin, Manager, Dispatcher running workspace, settings, and full guide")
    Person(floor, "Warehouse Floor Workers", "Receiver, Picker, Checker, Packer, Loader, Auditor running floor tasks and role guide")

    System(rackloop, "RackLoop WMS", "Bilingual multi-tenant WMS with unified settings, viewport-locked shell, UTC operations, and in-app Glossary & Guide")
    System_Ext(google_oauth, "Google OAuth", "External identity provider for social sign-in and verified account linking")
    System_Ext(uploadthing, "UploadThing Free", "External object store for optional SKU thumbnails (unchanged)")

    Rel(visitor, rackloop, "Browses public pages, signs up or signs in", "HTTPS")
    Rel(account_holder, rackloop, "Updates profile, password, theme, language, and onboarding", "HTTPS")
    Rel(management, rackloop, "Administers warehouses, topology, stock, and views full guide", "HTTPS")
    Rel(floor, rackloop, "Executes floor workflows, searches glossary, views role-scoped guide", "HTTPS")
    Rel(rackloop, google_oauth, "Authenticates and links Google accounts via validated callbacks", "OAuth 2.0 / HTTPS")
    Rel(rackloop, uploadthing, "Reads/writes optional SKU thumbnails outside DB transactions", "HTTPS")
```

## 4. Solution strategy

**Top strategic choices (the seeds for ADRs):**

1. **Co-locate `[backend-service, web-frontend]` inside the Next.js 16 App Router monolith (`ADR-0001`)** — Declare both `backend-service` (schema migration, 7-module UTC unification, 3-field auth signup, deterministic `/account` resolution, server-side settings authz) and `web-frontend` (15 responsive-both screens `SCR-01`–`SCR-15`) within the single Vercel Free deployable. Server Components enforce tenant membership and active-role scoping before streaming HTML, while thin Client Components deliver interactive shell, modal, and filter ergonomics without extra API waterfalls (`<= 250 ms` read p95, `CLS <= 0.1`).
2. **Hybrid App Router UI architecture: embedded workspace Account Settings, browser-local sidebar persistence, and skeleton-free auth locale switching (`ADR-0002`)** — Move authenticated Account Settings into `/[locale]/w/[warehouseId]/account` (reusing the workspace layout and revalidating sidebar footer profile state on save), route `/[locale]/account` via deterministic warehouse resolution (`last active -> owned Custom -> first active Seat -> Sandbox -> standalone fallback`) with validated same-origin Google OAuth `callbackURL`/`errorCallbackURL`, persist desktop sidebar width/collapsed/group state (default all groups collapsed + active-route auto-expand) in `localStorage` with zero DB write churn, and remove `(auth)` `loading.tsx` skeletons so `uk`/`en` switching on sign-in/sign-up renders cleanly without layout flash.
3. **Retire per-warehouse `timezone` completely and standardize operational boundaries to UTC (`ADR-0003`)** — Drop `warehouses.timezone` via paired transactional SQL migration (`0054_drop_warehouses_timezone.{up,down}.sql`), remove timezone fields from Drizzle schema, DTOs, onboarding, and Warehouse Settings, and standardize all seven consuming modules (`warehouses`, `inbound`, `inventory`, `outbound`, `audit`, `analytics`, `sandbox`) to deterministic UTC calendar-day analytics and `YYYY-MM-DD` batch-expiry stock-safety cutoffs (displaying a clear UTC indicator while keeping general event timestamps browser-local).
4. **Generate deterministic collision-retried auto-usernames prior to Better Auth credential sign-up (`ADR-0004`)** — Simplify registration to `Email`, `Password`, and `Confirm Password` and run a DB-backed collision-retried username generator (`normalized_prefix`, then `_2`, `_3`, … within 3–30 chars, fallback `user`) inside `signUpWithPassword` *before* calling Better Auth, deriving initial `displayName` from the sanitized prefix (`<= 32` chars). Keeping `username` non-empty preserves Better Auth's `rawUsername ? "credential" : "google"` identity-isolation hook without modifying Better Auth internals.
5. **Serve `WMS Glossary` and role-scoped `System Guide` from a dedicated `guide` `next-intl` domain catalog (`ADR-0005`)** — Register a 13th locale domain (`messages/{uk,en}/guide.json`) in `LOCALE_DOMAINS` + `load-messages.ts` so existing `messages-parity.test.ts` automatically enforces `100%` `uk`/`en` key and placeholder parity. Server Components filter `System Guide` chapters strictly by the live `activeRole` (preventing floor roles from receiving unrelated admin chapters or auditor leaks), while `WMS Glossary` search runs client-side in memory (`<= 50 ms`, `0` extra network/DB queries).

Each tactical decision in §5–§8 traces to one of these five strategic pillars.

## 5. Building block view

The feature preserves the repository's **App Router Modular Domain Monolith** (`docs/adr/0002`) with four vertical layers (`domain/`, `application/`, `infrastructure/`, `presentation/`) plus root `service.ts` and public `index.ts` facade per module, governed by Biome 2 `noRestrictedImports` and `noImportCycles`. Rather than introducing a 12th database-less domain module, `WMS Glossary` and role-scoped `System Guide` live inside `src/modules/warehouses/` (which already owns `WORKSPACE_NAVIGATION_GROUPS`, canonical roles, `activeRole`, and shell/settings navigation) and consume the new 13th `next-intl` domain catalog `messages/{uk,en}/guide.json`. Shared UI primitives in `src/shared/ui/` are extended in place (`ADR-0006`) and composed across public, auth, settings, Topology, Inventory, and Audit presentation layers.

**Internal decomposition (affected paths):**

```text
src/app/[locale]/
├── (auth)/sign-in/ & sign-up/        compact forms, back-arrow, loading.tsx removed
├── page.tsx, features/, pricing/     deduplicated CTAs, 1-step upgrade modal
├── account/page.tsx                  deterministic redirect -> /w/[warehouseId]/account (or 0-warehouse fallback)
└── w/[warehouseId]/
    ├── layout.tsx                    viewport-locked shell wiring + active warehouse/role context
    ├── account/page.tsx              NEW embedded Account Settings route
    ├── settings/page.tsx             Warehouse Settings + unconditional Warehouse Switcher (no timezone)
    └── glossary/
        ├── page.tsx                  NEW searchable 2-column WMS Glossary (all 9 roles)
        └── guide/page.tsx            NEW role-scoped System Guide (entered via Glossary or CommandPalette)

src/shared/
├── i18n/load-messages.ts             registers 13th domain catalog `guide` in LOCALE_DOMAINS
├── db/schema/warehouses.ts           removes `timezone` column (paired with migration 0054)
└── ui/                               extends WorkspaceShell, CommandPalette, AuthCard, PublicHeader,
                                      SimulatedUpgradeDialog, ErrorAlert, ConfirmDialog (hideCancel + >=44px X),
                                      FormDialog, SelectField; adds SettingsSectionCard

src/modules/
├── auth/                             3-field signUpSchema, collision-retried auto-username before Better Auth,
│                                     route-aware Google link-social callbacks, sectioned AccountSettingsClient
├── warehouses/                       removes timezone, adds domain/guide.ts + presentation/{glossary,guide}-client.tsx,
│                                     adds glossary sidebar nav entry + glossary/guide CommandPalette entries,
│                                     decouples Warehouse Switcher in settings
├── topology/                         alphabetical 2-col clickable Zone cards, left-aligned Bin table, icon-only actions
├── inventory/                        UTC batch-expiry/allocation cutoffs, actions below subtitle, non-wrapping filter
└── inbound/, outbound/, audit/,      UTC calendar-day & expiry cutoffs, renamed Recount Queue / Stock Recount copy,
    analytics/, sandbox/              Online/Offline polling badge, cleaned Sandbox Reset copy

migrations/
└── 0054_drop_warehouses_timezone.{up,down}.sql
```

**C4 Container (L2):**

```mermaid
C4Container
    title ui-ux-overhaul-and-guide — Containers

    Person(visitor, "Public Visitor", "Explores public pages and registers or signs in")
    Person(member, "Authenticated Warehouse User", "Account Holder, Management, Operators, and Floor Workers")

    Container_Boundary(rackloop_app, "RackLoop Next.js 16 Monolith (Vercel Free)") {
        Container(web_frontend, "Web Frontend Surface", "React 19.3, Tailwind CSS 4.3, Radix UI, next-intl, TanStack Query", "Responsive-both UI (SCR-01..SCR-15), viewport-locked WorkspaceShell, localStorage sidebar state, client-side Glossary search, and shared src/shared/ui primitives")
        Container(backend_service, "Backend Service Surface", "Next.js 16.5 App Router RSC, Server Actions, Route Handlers, Better Auth, Drizzle ORM", "Auth 3-field signup and OAuth callback validation, deterministic /account resolver, 11 vertical domain modules (7 standardized to UTC), and server-side role-scoped Guide filtering")
    }

    ContainerDb(postgres, "Primary PostgreSQL Database", "PostgreSQL 18 (pg / Neon WebSocket Pool)", "45 Drizzle tables, 54 paired SQL migrations (0054 drops warehouses.timezone), ACID ledger, sessions, memberships, and rate-limit buckets")
    System_Ext(google_oauth, "Google OAuth", "External social sign-in and verified account linking")
    System_Ext(uploadthing, "UploadThing Free", "Existing SKU thumbnail storage (unchanged)")

    Rel(visitor, web_frontend, "Views public pages and submits auth forms", "HTTPS")
    Rel(member, web_frontend, "Navigates workspace, settings, topology, inventory, glossary, and guide", "HTTPS")
    Rel(web_frontend, backend_service, "Invokes RSC renders, Server Actions, and polled Route Handlers", "HTTPS / RSC")
    Rel(backend_service, postgres, "Reads and writes tenant data and runs transactional migrations", "TCP / WebSocket Pool")
    Rel(backend_service, google_oauth, "Exchanges OAuth tokens and validates link-social callbacks", "OAuth 2.0 / HTTPS")
    Rel(backend_service, uploadthing, "Manages optional SKU thumbnails outside DB transactions", "HTTPS")
```

## 6. Runtime view

> Primary critical flows seeded here; the `/sdd:sequences` stage expands §6 to cover all 16 acceptance criteria (`AC-01`–`AC-16`).

**Critical flow 1: Three-field credential sign-up with collision-retried auto-username and identity isolation**

```mermaid
sequenceDiagram
    actor Visitor as Public Visitor
    participant WebFrontend as Web Frontend Surface
    participant BackendService as Backend Service Surface
    participant Postgres as Primary PostgreSQL Database

    Visitor->>WebFrontend: Submit email, password, and confirm password
    WebFrontend->>BackendService: Invoke credential sign-up action
    BackendService->>BackendService: Validate schema, password length, and match
    alt Validation fails
        BackendService-->>WebFrontend: Return localized field validation errors
        WebFrontend-->>Visitor: Highlight offending inputs inline
    else Valid input
        BackendService->>Postgres: Check email identity ownership and candidate username
        alt Email belongs to Google sign-in or existing account
            BackendService-->>WebFrontend: Block registration with plain-language guidance
            WebFrontend-->>Visitor: Display identity-isolation or duplicate-email notice
        else New email eligible
            BackendService->>BackendService: Normalize prefix and append numeric suffix on collision
            BackendService->>Postgres: Create credential user and session via Better Auth
            Postgres-->>BackendService: Persisted credential user
            BackendService-->>WebFrontend: Redirect to Warehouse Onboarding
            WebFrontend-->>Visitor: Render Warehouse Onboarding screen
        end
    end
```

**Critical flow 2: Embedded Account Settings resolution and role-scoped System Guide rendering**

```mermaid
sequenceDiagram
    actor Member as Authenticated Warehouse User
    participant WebFrontend as Web Frontend Surface
    participant BackendService as Backend Service Surface
    participant Postgres as Primary PostgreSQL Database

    Member->>WebFrontend: Request Account Settings or System Guide
    WebFrontend->>BackendService: Request server-rendered workspace page
    BackendService->>Postgres: Verify session, active warehouse seats, and active role
    alt Account Settings with zero warehouses
        BackendService-->>WebFrontend: Render Standalone Account Settings Fallback with onboarding return
        WebFrontend-->>Member: Display standalone profile and onboarding return link
    else Active warehouse membership confirmed
        BackendService->>BackendService: Filter System Guide chapters by live active role or load embedded Account Settings
        BackendService-->>WebFrontend: Stream workspace shell with role-scoped content
        WebFrontend-->>Member: Render embedded Account Settings or role-filtered System Guide
    else Non-member warehouse requested
        BackendService-->>WebFrontend: Return not-found hiding warehouse existence
        WebFrontend-->>Member: Display not-found screen
    end
```

### US-01: Register, Sign In, and Switch Locale on Auth Screens

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>
    participant X as <external-system>

    Note over U,UI: Precondition: Public Visitor opens SCR-04 Sign-In or SCR-05 Registration in uk or en
    opt Back to home or locale switch
        U->>UI: Click back-to-home arrow or switch locale uk/en
        UI-->>U: Return to SCR-01 Landing or re-render compact auth screen without skeleton flash
    end
    alt Three-field credential registration on SCR-05
        U->>UI: Submit email, password, and confirm password
        UI->>S: Submit credential registration request
        S->>S: Validate email format, password length, and confirmation match
        alt Validation error
            S-->>UI: Return localized field validation errors
            UI-->>U: Show plain-language inline errors without raw internal codes
        else Valid registration payload
            S->>D: Check existing email identity and candidate normalized username prefix
            D-->>S: Identity lookup and availability result
            alt Email owned by Google sign-in or existing account
                S-->>UI: Reject registration with identity-isolation or duplicate-email notice
                UI-->>U: Guide user to sign in via Google or existing credentials
            else New eligible email
                S->>S: Retry normalized prefix with numeric suffix on username collision and derive display name
                S->>D: Create credential account and authenticated session
                Note over S,D: persists users, accounts, sessions (informs data-model unique email and username indexes)
                D-->>S: Persisted user and session
                S-->>UI: Return authenticated session for zero-warehouse onboarding
                UI-->>U: Navigate to SCR-06 Warehouse Onboarding
            end
        end
    else Sign-in with email or username and password or Google on SCR-04
        U->>UI: Submit email or username with password, or trigger Google sign-in
        alt Google external sign-in
            UI->>S: Start external sign-in
            S->>X: Exchange external identity grant
            X-->>S: Verified external email profile
            S->>D: Look up account by email and linked provider
            D-->>S: Account lookup result
            alt Unlinked unverified password account exists
                S-->>UI: Block silent merge with guidance to sign in with password and link in SCR-08
                UI-->>U: Show identity-isolation guidance
            else Allowed new or linked external account
                S->>D: Upsert external user and create session
                Note over S,D: persists users, accounts, sessions (informs data-model unique email and provider indexes)
                D-->>S: Persisted session and active warehouse memberships
                S-->>UI: Route to SCR-07 if memberships exist else SCR-06
                UI-->>U: Render target workspace or onboarding screen
            end
        else Password sign-in
            UI->>S: Verify case-insensitive email or username and password
            S->>D: Look up user credentials and active memberships
            D-->>S: Verification and membership result
            alt Invalid credentials
                S-->>UI: Return localized authentication failure without raw codes
                UI-->>U: Display inline sign-in error
            else Valid credentials
                S->>D: Create authenticated session
                Note over S,D: persists sessions (informs data-model user_id and token indexes)
                D-->>S: Session created
                S-->>UI: Route to SCR-07 if memberships exist else SCR-06
                UI-->>U: Render target workspace or onboarding screen
            end
        end
    end
    Note over U,UI: Postcondition: Authenticated session active with bidirectional email isolation preserved
```

### US-02: Browse Public Pages and Single-Step Upgrade Preview

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Public Visitor or Account Holder visits SCR-01 Landing, SCR-02 Features, or SCR-03 Pricing
    U->>UI: Open public page
    UI->>S: Resolve optional authenticated session and active warehouse count
    S->>D: Read session and active warehouse memberships when signed in
    D-->>S: Guest state or Account Holder warehouse count
    S-->>UI: Render deduplicated CTAs (guest Sign in and Start for free, or single signed-in workspace entry)
    UI-->>U: Display public page with hover transitions
    opt Open simulated paid-plan upgrade preview on SCR-03
        U->>UI: Click paid-tier upgrade preview action
        UI-->>U: Open single-step modal (centered info icon, no Cancel button, close X, full-width primary CTA)
        alt Dismiss modal via close X or backdrop
            U->>UI: Close dialog
            UI-->>U: Return to SCR-03 Pricing with zero quota mutation
        else Click full-width primary CTA
            U->>UI: Click full-width primary CTA
            alt Guest visitor
                UI-->>U: Navigate to SCR-05 Registration without mutating quotas
            else Signed-in Account Holder with active warehouse
                UI-->>U: Navigate to SCR-07 Workspace Shell without mutating quotas
            else Signed-in Account Holder with zero warehouses
                UI-->>U: Navigate to SCR-06 Warehouse Onboarding without mutating quotas
            end
        end
    end
    Note over U,UI: Postcondition: Actor navigated cleanly with honest no-charge disclosure and unchanged Free-tier quotas
```

### US-03a: Resolve Account Settings and Link Google OAuth

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>
    participant X as <external-system>

    Note over U,UI: Precondition: Authenticated Account Holder opens Account Settings from SCR-07 footer or direct /account route
    U->>UI: Navigate to Account Settings
    UI->>S: Request Account Settings with optional error notice
    S->>S: Validate error parameter against canonical error allowlist
    S->>D: Resolve target warehouse (last active, owned Custom, first active Seat, Sandbox)
    D-->>S: Resolved warehouse membership or zero warehouses
    alt Zero warehouse memberships
        S-->>UI: Render SCR-09 Standalone Account Settings Fallback with preserved error notice and SCR-06 onboarding link
        UI-->>U: Display standalone profile and onboarding return action without redirect loop
    else Active warehouse found
        S-->>UI: Render SCR-08 Embedded Account Settings inside workspace shell (no Go to workspace button)
        UI-->>U: Display sectioned cards for profile, username, password, Google link, theme, and language
        alt Update display name, username, or password
            U->>UI: Save sectioned card edits
            UI->>S: Submit account update action
            S->>D: Validate uniqueness and update user or credentials
            Note over S,D: persists users, accounts (informs data-model unique username index)
            D-->>S: Updated account record
            S-->>UI: Revalidate workspace layout and confirm save
            UI-->>U: Refresh sidebar footer display name immediately
        else Link Google sign-in via external OAuth callback
            U->>UI: Click Link Google account
            UI->>S: Initiate social linking with same-origin allowlisted callback targets
            S->>X: Redirect actor to external identity provider
            X-->>S: Deliver verified OAuth callback
            S->>S: Check state nonce and link idempotency (skip if provider already linked to this user)
            Note over S,X: retry 0 times on user-interactive OAuth callback and reject untrusted callback URLs
            alt Callback valid and email unclaimed by another user
                S->>D: Persist linked external provider account
                Note over S,D: persists accounts (informs data-model provider and account_id unique index)
                D-->>S: Linked account saved
                S-->>UI: Redirect cleanly to SCR-08 (or SCR-09 if zero warehouses)
                UI-->>U: Display linked Google status
            else Callback failed, untrusted target, or email conflict
                S-->>UI: Redirect to validated SCR-08 or SCR-09 with canonical error identifier
                UI-->>U: Display plain-language failure banner without leaking tokens
            end
        end
    end
    Note over U,UI: Postcondition: Account changes reflected in workspace shell and zero-warehouse users avoid redirect loops
```

### US-03b: Manage Warehouse Settings, Warehouse Switcher, and UTC Operations

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated member opens SCR-06 Onboarding, SCR-10 Warehouse Settings, or UTC operational view
    U->>UI: Open SCR-10 Warehouse Settings from Administration
    UI->>S: Load warehouse settings context and accessible warehouses
    S->>D: Verify active Seat, live activeRole, owner status, and list member warehouses plus Sandbox
    D-->>S: Membership, role posture, and warehouse list
    alt Non-member warehouse requested
        S-->>UI: Hide warehouse existence completely
        UI-->>U: Display not-found screen
    else Active member (any of 9 operational roles)
        S-->>UI: Render SCR-10 with unconditional Warehouse Switcher card and zero timezone fields
        UI-->>U: Show Switcher to all 9 roles, Name and optional Address cards, owner-only sections when owner
        alt Switch warehouse, open or launch Sandbox, or create Custom Warehouse
            U->>UI: Select warehouse or create Custom Warehouse (Name and optional Address, no timezone)
            UI->>S: Switch active warehouse or create warehouse without timezone column
            S->>D: Update active warehouse context or insert warehouse and owner membership
            Note over S,D: persists warehouses, warehouse_memberships (informs data-model removal of warehouses.timezone)
            D-->>S: Updated context or new warehouse
            S-->>UI: Navigate to target SCR-07 workspace
            UI-->>U: Render selected workspace
        else Edit warehouse Name or optional Address
            U->>UI: Submit Name or Address sectioned card
            UI->>S: Request metadata update
            alt Active role is System Administrator
                S->>D: Update warehouse name and optional address
                Note over S,D: persists warehouses (without timezone column)
                D-->>S: Updated warehouse metadata
                S-->>UI: Confirm save
                UI-->>U: Render updated warehouse details
            else Non-admin role attempts mutation
                S-->>UI: Deny update server-side
                UI-->>U: Show read-only state or authorization error
            end
        else Trigger Sandbox Reset or Danger Zone Delete
            U->>UI: Open Settings confirm modal (centered warning icon, no Cancel, touch-safe pending-disabled X)
            UI->>S: Submit Sandbox Reset or permanent Danger Zone deletion
            alt Caller is Warehouse Owner of target warehouse
                S->>D: Atomically re-seed UTC Sandbox baseline or cascade-delete Custom Warehouse
                Note over S,D: persists warehouses, memberships, operational tables (UTC baseline dates, zero timezone)
                D-->>S: Reset or deletion committed
                S-->>UI: Route to SCR-07 (after reset) or SCR-06 (after delete)
                UI-->>U: Display updated workspace or onboarding
            else Non-owner attempts reset or delete
                S-->>UI: Deny destructive action server-side
                UI-->>U: Block mutation (non-owners retain Leave Warehouse action only)
            end
        else Evaluate UTC calendar-day analytics or batch-expiry stock safety
            U->>UI: Open daily analytics or expiry-tracked operational screen (SCR-12 and sibling modules)
            UI->>S: Request daily flow or batch-expiry evaluation
            S->>D: Query stock quants, batches, and ledger entries using deterministic UTC date boundaries
            D-->>S: UTC-evaluated stock and analytics projection
            S-->>UI: Return data with explicit UTC indicator (operational floor confirm modals retain Cancel)
            UI-->>U: Display UTC indicator and browser-local event timestamps
        end
    end
    Note over U,UI: Postcondition: All 9 roles can switch warehouses, destructive authority stays owner-locked, and UTC cutoffs hold across 7 modules
```

### US-04: Navigate Viewport-Locked Workspace Shell and Command Palette

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated member loads SCR-07 Workspace Shell on desktop or mobile
    U->>UI: Open workspace route
    UI->>S: Load workspace shell context (user name, owner flag, activeRole, permitted navigation)
    S->>D: Verify active membership and role grants
    D-->>S: Verified workspace context
    S-->>UI: Stream SSR shell with right-aligned Role Switcher and Online or Offline polling badge
    UI->>UI: Hydrate browser-local sidebar width, collapse state, and default-collapsed nav groups
    UI->>UI: Auto-expand parent group containing active route without scrolling main pane
    UI-->>U: Render independent-scroll sidebar (hidden scrollbar with overflow fades) and bottom-pinned user footer with Owner or role badge
    opt Collapse, expand, or pick route from collapsed icon rail
        U->>UI: Click collapse icon, single-click resize border, hover logo to expand, click empty rail, or select collapsed popover item
        UI->>UI: Persist updated sidebar state in browser storage and close collapsed popover immediately on route selection
        UI-->>U: Update sidebar layout cleanly without layout shift
    end
    opt Open Command Palette via keyboard shortcut or trigger
        U->>UI: Open viewport-centered Command Palette and type query or press Up and Down arrows
        UI->>UI: Filter role-permitted entries (including SCR-13, SCR-14, SCR-15) in memory with zero extra requests and scroll active item into view
        UI-->>U: Highlight visible entry and navigate on Enter while preserving scanner-input safety and auditor secrecy
    end
    Note over U,UI: Postcondition: Sidebar state persisted locally, zero extra DB queries on shell interaction, and active palette item always visible
```

### US-05: Filter Topology Zones, Inspect Inventory, and Submit Aligned Modals

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authorized warehouse member opens SCR-11 Topology or SCR-12 Inventory in uk or en
    alt Browse and filter Topology on SCR-11
        U->>UI: Open SCR-11 Warehouse Topology
        UI->>S: Request zones sorted alphabetically by code and filtered bins
        S->>D: Query zones ordered by code ASC and matching bins
        D-->>S: Alphabetical zones and bin list
        S-->>UI: Render 2-col equal-width Zone cards (>=768px) and left-aligned Bin table with icon-only actions
        UI-->>U: Display Zone cards, non-truncating filter dropdowns, and accessible icon actions
        opt Click a Zone card to filter Bins
            U->>UI: Click unselected Zone card (or click active card again to clear)
            UI->>S: Sync selected zone filter parameter and reload filtered Bins
            S->>D: Query Bins scoped to selected zone (or all zones when cleared)
            D-->>S: Filtered Bin rows
            S-->>UI: Update Bin table and synced Zone dropdown
            UI-->>U: Show filtered Bins with zero horizontal overflow
        end
        opt Open aligned entity create or edit modal (Zone, Bin, or SKU)
            U->>UI: Open modal and submit form with wrapped multi-column labels
            UI->>S: Submit validated entity payload
            alt Validation error
                S-->>UI: Return localized field errors
                UI-->>U: Render errors inline while keeping modal action footer pinned to bottom
            else Valid submission
                S->>D: Persist entity changes
                Note over S,D: persists zones, bins, or skus (existing warehouse_id and code indexes unchanged)
                D-->>S: Saved entity
                S-->>UI: Close modal and refresh table
                UI-->>U: Display updated directory
            end
        end
    else Inspect Inventory and toggle Unplaced only filter on SCR-12
        U->>UI: Open SCR-12 Inventory and Stock Balances
        UI->>S: Request stock balances with UTC expiry context and active filters
        S->>D: Query stock quants and batches with UTC expiry evaluation
        D-->>S: Stock balance rows
        S-->>UI: Render action buttons below page description, non-wrapping Unplaced only filter, and non-truncating dropdowns
        UI-->>U: Display aligned Inventory toolbar and stock table
    end
    Note over U,UI: Postcondition: Dense forms, dropdowns, Topology cards, and Inventory controls render cleanly with 0 px horizontal overflow
```

### US-06 & US-07: Search WMS Glossary and Read Role-Scoped System Guide

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated member opens SCR-13 Recount Queue, SCR-14 WMS Glossary, or SCR-15 System Guide
    U->>UI: Open SCR-14 WMS Glossary under Administration (or navigate to SCR-15 System Guide via Glossary CTA or Command Palette)
    UI->>S: Request documentation screen for target warehouse
    S->>D: Verify active Seat membership and live activeRole in target warehouse
    D-->>S: Active membership and live activeRole (or none)
    alt Non-member warehouse requested
        S-->>UI: Hide warehouse existence completely
        UI-->>U: Render not-found screen
    else Active member opens SCR-14 WMS Glossary (all 9 roles)
        S-->>UI: Stream static bilingual Glossary entries from dedicated guide catalog (with renamed Recount Queue explanation and zero live stock data)
        UI-->>U: Render 2-column directory (>=768px) with top search input and Open System Guide button
        opt Search glossary terms, definitions, or acronyms (ASN, FEFO, FIFO, SKU)
            U->>UI: Type search query
            UI->>UI: Filter glossary entries case-insensitively in memory (<=50 ms, 0 network or DB queries)
            alt Matching terms found
                UI-->>U: Display matching term-definition rows instantaneously
            else Zero matches
                UI-->>U: Display localized empty state with one-click Reset search action
            end
        end
    else Active member opens SCR-15 System Guide
        S->>S: Filter Guide chapters strictly by live activeRole (full A-to-Z for Admin, Manager, Dispatcher and role-only chapters for floor roles)
        S-->>UI: Stream role-scoped bilingual System Guide (preserving Inventory Auditor blind-count secrecy and zero live stock data)
        UI-->>U: Render role-scoped operational manual with Back to Glossary and workspace navigation links
        opt Switch activeRole in header Role Switcher
            U->>UI: Select another permitted role in Role Switcher
            UI->>S: Update activeRole and re-render SCR-15
            S->>D: Persist updated activeRole for member and warehouse
            Note over S,D: persists warehouse_memberships (existing warehouse_id and user_id unique index)
            D-->>S: Updated activeRole
            S-->>UI: Stream chapters matching new activeRole immediately
            UI-->>U: Display updated role-scoped Guide
        end
    end
    Note over U,UI: Postcondition: All 9 roles can search WMS Glossary offline-fast and read strictly role-scoped System Guide chapters
```

### Runtime Flow Coverage (Use Cases & Acceptance Criteria)

| Spec Ref | Covered By | Branch / Notes |
|---|---|---|
| `US-01` / `AC-01` | `US-01: Register, Sign In, and Switch Locale on Auth Screens` | Back-arrow, flicker-free locale switch, 3-field signup, collision-retried auto-username & display name, email/username/Google sign-in |
| `US-01` / `AC-02` | `US-01` (`alt Validation error`, `alt Invalid credentials`) | Localized inline field and sign-in errors without raw internal codes |
| `US-01` / `AC-03` | `US-01` (`alt Email owned by Google sign-in`, `alt Unlinked unverified password account exists`) | Collision-free credential auto-username + bidirectional unverified-email / Google identity isolation |
| `US-02` / `AC-04` | `US-02: Browse Public Pages and Single-Step Upgrade Preview` | Deduplicated guest/signed-in CTAs, hover transitions, 1-step pricing dialog routing guests/members/0-warehouse users with zero quota mutation |
| `US-03` / `AC-05` | `US-03a: Resolve Account Settings and Link Google OAuth` | Deterministic warehouse resolution, embedded `SCR-08` sectioned cards, sidebar footer refresh, validated Google OAuth callback |
| `US-03` / `AC-06` | `US-03a` (`alt Zero warehouse memberships`) | `SCR-09` standalone fallback with preserved canonical error notice and `SCR-06` onboarding link, zero redirect loop |
| `US-03` / `AC-07` | `US-03b: Manage Warehouse Settings, Warehouse Switcher, and UTC Operations` | Zero timezone inputs/column, sectioned Name/Address cards, relocated Switcher, cleaned `Sandbox Reset` copy, Settings/Danger `hideCancel` confirm modals with `>= 44 px` pending-safe `X` |
| `US-03` / `AC-08` | `US-03b` (`else Evaluate UTC calendar-day analytics or batch-expiry stock safety`) | Uniform UTC calendar-day and batch-expiry cutoffs across 7 modules with UTC indicator; operational floor confirm modals retain `Cancel` |
| `US-03` / `AC-09` | `US-03b` (`alt Switch warehouse`, `alt Edit`, `alt Trigger Sandbox Reset or Danger Zone Delete`) | All 9 roles see Switcher; `System Administrator`-only edits; `Warehouse Owner`-only `Sandbox Reset` & `Danger Zone`; non-owners retain Leave Warehouse |
| `US-04` / `AC-10` | `US-04: Navigate Viewport-Locked Workspace Shell and Command Palette` | Independent desktop scrolling, pinned footer with Owner/role badge, hidden scrollbar + fades, collapse/expand gestures, persisted default-collapsed groups + active auto-expand, auto-closing rail popovers, right `Role Switcher`, `Online`/`Offline` badge |
| `US-04` / `AC-11` | `US-04` (`opt Open Command Palette`) | Viewport-centered palette, Up/Down `scrollIntoView`, role-filtered indexing of `SCR-13`/`SCR-14`/`SCR-15`, scanner safety & auditor secrecy |
| `US-05` / `AC-12` | `US-05: Filter Topology Zones, Inspect Inventory, and Submit Aligned Modals` | Alphabetical 2-col clickable `Zone` cards, left-aligned `Bin` table + icon-only actions, bottom-pinned aligned modals, non-truncating dropdowns, Inventory actions below description & non-wrapping `Unplaced only` filter |
| `US-06` / `AC-13` | `US-06 & US-07: Search WMS Glossary and Read Role-Scoped System Guide` | Renamed `Recount Queue` / `Stock Recount` labels preserving blind-count secrecy; searchable 2-col `WMS Glossary` under Administration for all 9 roles (`<= 50 ms`, `0` queries) with Guide button |
| `US-06` / `AC-14` | `US-06 & US-07` (`else Zero matches`) + **non-runtime CI check** | Runtime zero-match empty state with 1-click reset shown in `US-06 & US-07`; automated `uk`/`en` 13-catalog key/placeholder parity verification (`messages-parity.test.ts`) is explicitly a **build/CI-time static check (non-runtime N/A)** |
| `US-07` / `AC-15` | `US-06 & US-07` (`else Active member opens SCR-15 System Guide`) | Full A-to-Z bilingual operational manual for active `System Administrator`, `Warehouse Manager / Supervisor`, and `WMS Operator / Dispatcher` via Glossary button or Command Palette (no separate sidebar link) |
| `US-07` / `AC-16` | `US-06 & US-07` (`alt Non-member warehouse requested`, `opt Switch activeRole`) | Role-only chapters for all 6 floor roles updating live on `Role Switcher` change (preserving `Inventory Auditor` secrecy); non-member warehouse existence hidden |

> **Flagged for downstream (`data-model`):** No new participants beyond §5 were required. Key persistence/index hints surfaced by these flows: `users` (unique email & unique normalized username), `accounts` (unique provider + account_id), `warehouses` (paired migration `0054` dropping `timezone` column), and `warehouse_memberships` (existing `(warehouse_id, user_id)` lookup for deterministic `/account` resolution and live `activeRole` updates).

## 7. Deployment view

`ui-ux-overhaul-and-guide` introduces **zero new deployable units, background workers, or paid cloud services**: both `web-frontend` and `backend-service` continue running inside the existing Vercel Free Next.js 16 deployment backed by Neon Free PostgreSQL 18 (`@neondatabase/serverless` WebSocket `Pool`) and UploadThing Free (`$0/month` ceiling). Schema migration `0054_drop_warehouses_timezone.{up,down}.sql` runs transactionally via `pnpm db:migrate` prior to production traffic cutover and is verified via `db:migrate -> db:rollback -> db:migrate` in GitHub Actions CI.

**Monitoring:**
- CI quality gates: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit` (including `messages-parity.test.ts` across 13 catalogs and `contrast.test.ts`), `db:migrate -> db:rollback -> db:migrate`, `pnpm test:integration`, `pnpm build`, and Playwright desktop (`1280 × 800`) + mobile (`390 × 844`) E2E suites.
- Runtime latency & layout checks: verify `CLS <= 0.1`, `0 px` horizontal overflow, `<= 50 ms` client-side filter latency with `0` extra network requests, `<= 250 ms` read p95, and `<= 300 ms` write p95.
- Production health: existing `/api/health` endpoint and Vercel deployment logs.

**Scaling thresholds:**
- Neon Free PostgreSQL 18: 1 GB storage, 100 CU-hours/month, 5-minute scale-to-zero; keeping sidebar state in `localStorage` and Glossary/Guide in static `guide.json` adds `0` DB rows and `0` read/write queries per navigation or search.
- Static bilingual `guide.json` remains comfortable in memory up to several hundred glossary terms and guide steps without requiring a database or external search index.

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Logging & observability | Structured server logs without raw stack traces or credentials exposed to clients | `AGENTS.md` / `docs/architecture-map.md` |
| Authentication & identity isolation | Better Auth `1.7.30` with disabled built-in mutating endpoints, bidirectional unverified-email isolation, pre-Better-Auth auto-username generation (`ADR-0004`), and same-origin allowlist validation for Google `link-social` callbacks + canonical error-identifier allowlisting on redirected `?error=` notices (`ADR-0002`) | `src/modules/auth/` & here |
| Authorization & tenant isolation | Active `(Account Holder, warehouse)` membership and live `activeRole` verified server-side on every route/action; non-member warehouse existence hidden; Warehouse Switcher visible to all 9 roles while metadata edits (`System Administrator`) and `Sandbox Reset` / `Danger Zone` (`Warehouse Owner`) stay server-gated (`ADR-0006`); `Inventory Auditor` blind-count redaction preserved | `src/modules/warehouses/` & here |
| Error handling | Typed `Result<TValue, AppError>` + 11 `APP_ERROR_CODES` mapped to localized `uk`/`en` UI copy; never expose raw SQL or internal error codes (`AC-02`) | `src/shared/errors/` |
| ID strategy | App-generated monotonic RFC 9562 UUIDv7 via `generateUuidV7()` | `src/shared/ids/` |
| Date & time semantics | Uniform **UTC** for all operational calendar-day analytics and `YYYY-MM-DD` batch-expiry stock-safety cutoffs across all 7 modules with explicit UTC UI indicator (`ADR-0003`); general event timestamps rendered in browser-local time; PostgreSQL `TIMESTAMPTZ` preserved | Here (`ADR-0003`) |
| Internationalisation | `next-intl` `4.16.3` (`uk` default, `en`, `localePrefix: "always"`) across **13 domain-scoped JSON catalogs** (`LOCALE_DOMAINS` + new `guide.json`, `ADR-0005`), enforced at `100%` key and interpolation placeholder parity by `messages-parity.test.ts` | `src/shared/i18n/` & here |
| UI design system & accessibility | Reuse `src/shared/ui/*` primitives and Tailwind v4 `@theme` tokens (`docs/design-system.md`), `responsive-both` desktop/mobile parity, `prefers-reduced-motion` compliance, `>= 44 × 44 px` mobile/close touch targets, `>= 32 × 32 px` compact desktop row/chrome controls, WCAG 2.1 AA contrast | `docs/design-system.md` & `ADR-0006` |
| Rate limiting | Existing DB-backed fixed-window rate limits (`auth_rate_limits`, etc.) remain enforced on credential signup, sign-in, and account/warehouse mutations | `src/modules/auth/` & `docs/architecture-map.md` |
| Layer boundaries | Biome 2 `noRestrictedImports` + `noImportCycles`; `src/app/**` imports only `@/modules/<domain>` facades; zero `use cache` on tenant/auth reads | `biome.json` & `AGENTS.md` |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Co-locate backend-service and web-frontend surfaces inside the Next.js App Router monolith | Accepted | §4 |
| 0002 | Use hybrid App Router with embedded workspace Account Settings, localStorage sidebar state, and skeleton-free auth locale switching | Accepted | §4 |
| 0003 | Drop warehouses.timezone column and standardize all seven operational modules to UTC | Accepted | §4 |
| 0004 | Generate deterministic collision-retried usernames before Better Auth credential sign-up | Accepted | §4 |
| 0005 | Deliver WMS Glossary and role-scoped System Guide from a dedicated guide next-intl domain catalog | Accepted | §4 |
| 0006 | Extend shared UI primitives with opt-in cancel hiding and decouple Warehouse Switcher from admin metadata gating | Accepted | §5 |

ADR files live under `docs/features/ui-ux-overhaul-and-guide/adr/NNNN-<title>.md`.

## 10. Quality requirements

Each top-3 quality goal from §1 expanded into a verifiable scenario citing `spec.md` §6 NFR targets verbatim:

**QG-1. Layout stability, touch ergonomics, and WCAG 2.1 AA contrast**
- **When:** A `Public Visitor` or authenticated warehouse member switches language on sign-in/sign-up, scrolls or collapses the workspace shell, opens Account Settings, Warehouse Settings, Topology, Inventory, `WMS Glossary`, or `System Guide`, or opens confirmation/entity modals across Light and Dark themes on desktop (`1280 × 800`) and mobile (`390 × 844`) viewports.
- **Then:** Cumulative Layout Shift stays `<= 0.1` on desktop (`1280 × 800`) and mobile (`390 × 844`) viewports; unintended horizontal viewport overflow stays `0 px`; mobile/touch interactive buttons and modal close controls (all viewports) measure `>= 44 × 44 px`; compact desktop table row icon actions and chrome icon controls measure `>= 32 × 32 px`; and WCAG 2.1 AA contrast achieves `>= 4.5:1` for normal text and `>= 3:1` for large text and interactive boundaries.
- **How verify:** Playwright layout-shift check / Lighthouse verification, Playwright bounding-box, keyboard accessibility, and viewport overflow assertions on desktop (`1280 × 800`) and mobile (`390 × 844`), and automated contrast test suite (`src/shared/ui/contrast.test.ts`).

**QG-2. Data integrity, UTC migration reliability, security isolation, and bilingual localization parity**
- **When:** Migration `0054_drop_warehouses_timezone.{up,down}.sql` executes against PostgreSQL 18, any of the seven operational modules evaluates calendar-day analytics or `YYYY-MM-DD` batch-expiry cutoffs, an actor attempts cross-provider email registration/Google sign-in or non-member warehouse access, or CI validates localization catalogs (`messages/{uk,en}/*.json`).
- **Then:** Transactional `up -> down -> up` migration round-trip achieves `100%` pass rate with `0` orphaned timezone references across UI, domain, and schema; all seven operational modules evaluate calendar-day and batch-expiry boundaries deterministically in UTC; bidirectional unverified-email isolation and strict non-member warehouse existence hiding hold; and Ukrainian and English catalogs maintain `100%` key and interpolation placeholder parity across all 13 domain files (including `guide.json`).
- **How verify:** CI `pnpm db:migrate -> pnpm db:rollback -> pnpm db:migrate` round-trip, PostgreSQL integration test suite across auth identity isolation, tenant-isolation guards, and the seven UTC-standardized modules, plus `src/shared/i18n/messages-parity.test.ts`.

**QG-3. Interactive client-side responsiveness and workspace read/write latency**
- **When:** An authenticated warehouse member searches inside `WMS Glossary`, filters or arrow-navigates `CommandPalette`, saves profile or warehouse metadata updates, or loads Account Settings, Warehouse Settings, Topology, Inventory, `WMS Glossary`, or `System Guide`.
- **Then:** Client-side filter latency (`WMS Glossary` search and `CommandPalette` filtering / arrow-key scroll-into-view) stays `<= 50 ms` per keystroke with `0` extra network or database queries on open or filter; write latency stays `<= 300 ms` p95 for profile and warehouse updates; and read latency stays `<= 250 ms` p95 for settings, Topology, Inventory, `WMS Glossary`, and `System Guide`.
- **How verify:** Unit timing assertion + Playwright network listener confirming `0` extra requests on glossary/palette filter, plus integration and E2E response timing checks in CI.

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| Regression blast radius across all 11 modules from modifying shared `src/shared/ui/*` primitives (`FormDialog`, `ConfirmDialog`, `ErrorAlert`, `SelectField`, `WorkspaceShell`) | High | Keep `ConfirmDialog`'s `hideCancel` strictly opt-in (`default false`) so operational floor modals retain `Cancel`; run full Vitest unit + integration + desktop/mobile Playwright E2E regression suites before opening PR | Nazarii Lesniak |
| Irreversible drop of per-warehouse `timezone` values and 2–3h calendar-day/expiry midnight shift vs `Europe/Kyiv` across 7 modules (~50 existing test fixtures affected) | Medium | Verify deployed `warehouses` rows before running migration `0054` in production; display explicit UTC indicator on daily analytics and expiry views; update all affected test fixtures and pass CI `up -> down -> up` round-trip | Nazarii Lesniak |
| Stale `docs/architecture-map.md` (66 commits behind HEAD `684a8e4` after Steps 11–12) and existing Biome barrel-import gap (`@/shared/db/schema`) | Medium | Run `/sdd:survey` to refresh `docs/architecture-map.md` against HEAD; do not introduce new `@/shared/db/schema` barrel imports outside `inventory/infrastructure/` | Nazarii Lesniak |
| React SSR hydration mismatch when restoring `localStorage`-persisted sidebar width, collapse state, and expanded nav groups | Low | Render deterministic SSR-safe default layout on first paint and hydrate persisted `localStorage` preferences inside a client effect while holding `CLS <= 0.1` | Nazarii Lesniak |
| Concurrent credential sign-up username prefix collisions and Google `link-social` callback URL / error-parameter tampering | Medium | Enforce bounded retry loop on DB unique-constraint conflict inside `signUpWithPassword` (`ADR-0004`) and validate both same-origin in-app allowlisted callback paths and canonical error identifiers server-side (`ADR-0002`, `spec.md` §6.1) | Nazarii Lesniak |

**Accepted debt (acceptable in v1, plan to fix later):**
- Desktop sidebar preferences (width, collapsed state, expanded nav groups) live in browser `localStorage` and do not synchronize across physical devices — accepted to avoid Neon Free DB write churn (`ADR-0002`).
- `WMS Glossary` and `System Guide` prose lives in static `messages/{uk,en}/guide.json` catalogs requiring a normal code deploy to edit — accepted because an external CMS or editable wiki is explicitly out of scope (`spec.md` §3).

## 12. Glossary

> Canonical definitions live in [`CONTEXT.md`](../../../CONTEXT.md); terms referenced by this SAD are summarized below.

| Term | Meaning |
|---|---|
| Account Holder | A registered person with active credentials who may own a `Custom Warehouse` and hold `Seat` memberships across zero or more warehouses. |
| Blind Recount Task (`Recount Queue` / `Stock Recount`) | A claimable floor audit task executed by an `Inventory Auditor` that freezes one `Storage` `Bin` and counts physical stock without revealing expected balances; UI labels updated to «Черга перерахунків» / «Контрольний перерахунок» (`Recount Queue` / `Stock Recount`). |
| Custom Warehouse | An isolated tenant workspace created and owned by an `Account Holder`, subject to Free-tier quotas (`1` owned, `5` `Seat`s, `100` active `Bin`s, `200` `SKU`s). |
| Danger Zone | An isolated destructive-action section restricted strictly to the `Warehouse Owner` requiring an irreversibility warning and verbatim warehouse-name confirmation before permanent deletion. |
| Public Visitor | An unauthenticated person browsing public landing, features, and pricing pages before signing in or creating an account. |
| Role Switcher | A workspace header control letting a member switch their active operational view and permissions within the current warehouse (all 9 roles for `Warehouse Owner` or `Sandbox Warehouse`; Admin-granted roles for invited members). |
| Sandbox Reset | An atomic, owner-only 1-click operation wiping and deterministically re-seeding a `Sandbox Warehouse` while preserving warehouse identity, owner membership, and balance-view logs. |
| Sandbox Warehouse | A separate, 1-click resettable solo demonstration warehouse (`Demo Warehouse` / `Демо-склад`) excluded from the Free `Custom Warehouse` cap. |
| Seat | One occupied or reserved membership slot within a `Custom Warehouse` (active member or unexpired `Pending Invitation`). |
| System Guide | An in-app bilingual step-by-step A-to-Z operational manual (`Посібник` / `Guide`) linked from `WMS Glossary` and `CommandPalette`, dynamically filtered to the actor's active operational role. |
| Warehouse Owner | The `Account Holder` who created a warehouse, holding exclusive authority over `Danger Zone` deletion (`Custom Warehouse`), `Sandbox Reset` (`Sandbox Warehouse`), and unrestricted `Role Switcher`. |
| WMS Glossary | A searchable bilingual two-column in-app reference directory (`Довідник` / `Glossary`) under Administration accessible to all nine operational roles, linking directly to `System Guide`. |
