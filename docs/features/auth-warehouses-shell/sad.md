---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-08"
feature_size: "M"
target_surfaces: [backend-service, web-frontend]
---

# Software Architecture Document — auth-warehouses-shell

<!-- 12 Arc42 sections. Empty section → <!-- N/A: <one-line reason> -->. -->
<!-- C4 Context (L1) lives inline in §3. C4 Container (L2) lives inline in §5. -->
<!-- Numbers in §10 come VERBATIM from spec.md §6 NFR — no inventing, no rounding. -->

## 1. Introduction and goals

**Intent.** Establish the multi-tenant, bilingual (`uk` default, `en`) authentication, warehouse-membership, 9-role operational RBAC, owned-only Free-tier quota, and adaptive mobile-and-desktop workspace shell foundation (`auth-warehouses-shell`) for small manual-rack warehouse teams and solo technical evaluators. This foundation enforces strict tenant isolation and 100% mobile/desktop UI parity, unlocking parallel development of Wave 3 modules (`topology` and `catalog`).

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Tenant, quota & identity integrity** — 0 cross-tenant leaks, 0 Free-tier quota overcommits (`≤ 1` owned `Custom Warehouse`, `≤ 5` `Seat`s including unexpired `Pending Invitation`s), 0 duplicate invitation redemptions, and 0 unverified-email external sign-in silent merges.
2. **Warm responsiveness within `$0` serverless bounds** — p95 `≤ 250 ms` (warm) for workspace shell & membership reads and p95 `≤ 400 ms` (warm) for authentication & warehouse/staff writes at `≥ 20 req/s` per instance, sustaining `99.5%` passive availability without preventing Neon 5-minute scale-to-zero.
3. **Mobile & desktop bilingual layout parity** — `0 px` horizontal overflow at `360 px` viewport in both `uk` and `en` and `CLS ≤ 0.1` on shell load, with identical click/tap functionality across phones and desktops.

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| `Account Holder` | Frictionless bilingual registration/sign-in, account settings, warehouse & role switching, adaptive mobile/desktop shell | No |
| `Warehouse Owner` | Creating/deleting owned `Custom Warehouse` in `Danger Zone`, unrestricted 9-role `Role Switcher`, irrevocable `System Administrator` recovery | No |
| `System Administrator` | Managing 5-`Seat` Free quota, copyable `Pending Invitation` links, direct-add, 1..9 operational role grants, warehouse metadata | No |
| Operational roles (`Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor`) | Scoped role-filtered workspace navigation, per-warehouse active role switching, `Active Task/Cart Banner` visibility, voluntary `Leave Warehouse` | No |
| Tech Lead | SAD approval, module boundary integrity, ADR sign-off | Yes |
| Security Lead | AuthN/AuthZ boundary, unverified-email OAuth isolation, rate-limiting & PII review | Yes |

<!-- Decision overrides (¶4) — populated by the critic resolution loop, empty otherwise. -->

## 2. Constraints

**Technical.**
- **Runtime & language:** Node.js `26.x`, TypeScript `7.0.2` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`), PNPM `>=10.0.0` (CI pinned to PNPM `12`).
- **Web framework & UI:** Next.js `16.5.0` App Router (Turbopack with `experimental.turbopackPluginRuntimeStrategy: "forceWorkerThreads"`, `typedRoutes: true`, `src/proxy.ts`), React `19.3.1`, Tailwind CSS `4.3.5`, `next-intl` `4.16.3` (`uk` default, `en`, `localePrefix: "always"`), `next-themes` `0.4.6`; queued Step 2 packages locked by `docs/adr/0001`: Better Auth `1.7+`, shadcn/ui Radix primitives, Motion `12.x`, `react-hook-form` `7.x` + `@hookform/resolvers` `^5.0.0`, Zod `4.6.7`, TanStack Query `5.90+`.
- **Datastore & ORM:** PostgreSQL `18` (local Docker `postgres:18-alpine` via `pg` `8.23.1`; production Neon Free PostgreSQL `18` via `@neondatabase/serverless` `1.2.2` WebSocket `Pool` + `ws` `8.23.1`), Drizzle ORM `0.45.4`, `drizzle-kit` `0.31.11`. `drizzle-orm/neon-http` is banned by Biome.
- **Quality & testing:** Biome `2.6.10` (no ESLint or `lib/typescript.js` tools), Vitest `4.1.12` (unit + integration), Playwright `1.65.2` (desktop + mobile Pixel 7 E2E).

**Organisational.**
- **Zero-budget ceiling (`$0/mo`):** Must run exclusively on Vercel Free + Neon Free (1 GB storage, 100 CU-hrs/mo, 5-minute scale-to-zero) with zero paid outbound email domain or SMTP service.
- **Team & schedule:** Solo owner/architect (`Nazarii Lesniak`); effort budget `<TBD by PM>` (tracked in §11).

**Conventions.**
- Canonical contracts: [`AGENTS.md`](../../../AGENTS.md), [`src/modules/AGENTS.md`](../../../src/modules/AGENTS.md), [`src/shared/AGENTS.md`](../../../src/shared/AGENTS.md), [`docs/design-system.md`](../../design-system.md), and foundational ADRs [`docs/adr/0001`](../../adr/0001-core-web-stack-biome-and-zero-budget-infra.md)–[`0003`](../../adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md).
- 4-layer vertical domain modules (`domain` / `application` / `infrastructure` / `presentation` + public `index.ts` facade) with Biome-enforced import boundaries; thin routing-only `src/app/`.
- Monotonic RFC 9562 UUIDv7 IDs (`generateUuidV7()`), typed `Result<TValue, AppError>` with `APP_ERROR_CODES`, paired raw SQL migrations (`NNNN_<verb>_<entity>.{up,down}.sql`), non-abbreviated identifiers, no `use cache` on tenant/auth reads, no `response.statusText` assumptions, and owner-approved `uk`/`en` UI microcopy.

**Regulatory / external.**
- **Data classification:** Confidential PII (`spec.md` §6.1: email, username, display name, scrypt password hash, Google OAuth subject ID, session records); formal security review required before release.
- **Deletion & identity controls:** Owner `Danger Zone` deletion immediately and atomically cascades warehouse memberships and `Pending Invitation`s; bidirectional unverified-email vs. Google OAuth silent merge is forbidden; failed sign-in, registration, and direct-add lookup rate limits enforced (`spec.md` §6.1).

## 3. Context and scope

`auth-warehouses-shell` establishes the trust boundary for the bilingual (`uk`/`en`) WMS application: it authenticates `Account Holder`s via credentials or Google OAuth 2.0 without outbound email, isolates every `Custom Warehouse` tenant and its 5-`Seat` / 9-role operational staff model, and delivers the persistent mobile-and-desktop workspace shell. All downstream WMS modules (Steps 3–10) operate strictly inside this authenticated, tenant-scoped boundary.

<!-- brownfield: fresh docs/architecture-map.md (reflects_commit 645d1cb) — Next.js 16.5.0 modular monolith skeleton, PG 18 dual-driver, 11 scaffolded module barrels -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| `Account Holder` | Person | Registers, signs in, manages profile/security settings, redeems `Pending Invitation`s, switches warehouses and active operational roles, leaves invited warehouses, and navigates the workspace shell on phone or desktop |
| `Warehouse Owner` | Person | Creates and permanently deletes owned `Custom Warehouse` (`Danger Zone`), uses unrestricted 9-role `Role Switcher`, and retains irrevocable `System Administrator` recovery |
| `System Administrator` | Person | Manages warehouse metadata, 5-`Seat` Free quota, single-use `Pending Invitation` links, direct-add staff onboarding, and 1..9 operational role grants |
| Google OAuth 2.0 | System (external) | Provides verified OAuth 2.0 identity tokens for Google sign-in and explicit authenticated account linking in `SCR-09` |
| Primary PostgreSQL 18 Database | SystemDb (external in prod: Neon Free; local: Docker) | Persists Better Auth users/sessions/accounts, `Custom Warehouse`s, memberships, 9-role grants, `Pending Invitation`s, per-warehouse active roles, and rate-limit buckets |
| Outbound Email / SMTP Provider | System (external) — **Deliberately excluded in v1** | None (`$0` hosting ceiling rules out paid custom-domain SMTP; staff onboarding uses copyable `Pending Invitation` links and direct-add) |

**C4 Context (L1):**

```mermaid
C4Context
    title auth-warehouses-shell — System Context

    Person(account_holder, "Account Holder", "Registers, signs in, switches warehouses and roles, navigates bilingual mobile/desktop shell")
    Person(owner_admin, "Warehouse Owner / System Administrator", "Creates or deletes Custom Warehouse, manages 5-Seat quota, invites staff, assigns 9 operational roles")

    System(wms_app, "WMS Web Application (auth-warehouses-shell)", "Next.js 16 modular monolith enforcing auth, tenant isolation, 9-role RBAC, Free quotas, and adaptive shell")

    System_Ext(google_oauth, "Google OAuth 2.0", "External identity provider for Google sign-in and explicit account linking")
    SystemDb(postgres_db, "Primary PostgreSQL 18 Database", "Neon Free PG 18 (prod) / Docker PG 18 (local) storing identity, tenants, seats, roles, and invites")

    Rel(account_holder, wms_app, "Uses workspace, auth, and account settings", "HTTPS")
    Rel(owner_admin, wms_app, "Administers Custom Warehouse, staff Seats, and Danger Zone", "HTTPS")
    Rel(wms_app, google_oauth, "Authenticates and explicitly links Google accounts", "OAuth 2.0 / HTTPS")
    Rel(wms_app, postgres_db, "Persists and verifies auth, tenants, quotas, and roles", "Pooled WebSocket / TCP SQL")
```

## 4. Solution strategy

**Target surfaces:** `[backend-service, web-frontend]` (declared in frontmatter; read downstream by `sequences`, `data-model`, `api`, `screens`, `tasks`, `plan-tests`, and `review`). Both surfaces deploy inside the single Next.js 16.5.0 App Router modular monolith (`docs/adr/0001`, `docs/adr/0002`), serving mobile phones and desktop browsers with 100% functional parity (`ux-flows.md`, `docs/design-system.md`).

**Top strategic choices (the seeds for ADRs):**

1. **Hybrid SSR Shell with Client Interactive Islands (`ADR-0001`)** — React Server Components verify session, membership, and live active role on every navigation without `use cache` and stream layout-matched skeletons (`CLS ≤ 0.1`, warm reads `≤ 250 ms`); mutations execute via Zod-validated Server Actions; thin Client Components isolate interactive shell state (click-accordion/resizable desktop sidebar, mobile drawer, `Role Switcher`, theme toggle, RHF forms).
2. **Bidirectional Unverified-Email & Google OAuth Isolation (`ADR-0002`)** — Because `$0` hosting excludes mandatory outbound email verification, automatic unauthenticated OAuth linking is disabled and bidirectional email collisions (Google sign-in against unverified password email, or password signup against Google email) are explicitly blocked; authenticated `Account Holder`s link Google or set a password only inside `SCR-09`.
3. **Warehouse-Scoped URL Paths & DB-Persisted Per-Warehouse Active Role (`ADR-0003`)** — Every workspace route carries an explicit tenant path (`/[locale]/w/[warehouseId]/...`) and reads/verifies `(user_id, warehouse_id) -> active_role` live in PostgreSQL, completely isolating different warehouses across browser tabs while synchronizing same-warehouse tabs and enforcing mid-session revocations or deletions on the next action.
4. **PostgreSQL Row-Level Locking for Quotas & Single-Use Invitations (`ADR-0004`)** — Concurrent Free-tier quota enforcement (`≤ 1` owned `Custom Warehouse` locked on `users` row; `≤ 5` `Seat`s locked on `warehouses` row) and atomic conditional `UPDATE` for single-use `Pending Invitation` redemption guarantee 0 overcommits and 0 duplicate redemptions inside `withTransaction()`.
5. **PostgreSQL Rate-Limit Buckets with Opportunistic Cleanup (`ADR-0005`)** — Auth brute-force and direct-add lookup rate limits (`spec.md` §6.1) use an atomic PostgreSQL upsert bucket table with opportunistic expired-row cleanup on write, enforcing limits across all Vercel serverless instances at `$0` cost without background crons that would block Neon 5-minute scale-to-zero.

Each tactical decision in §5–§8 traces to these pillars.

## 5. Building block view

`auth-warehouses-shell` follows the repository's Biome-enforced **4-layer vertical domain monolith** (`docs/adr/0002`): thin routing-only `src/app/` and `src/proxy.ts`, two cohesive vertical modules (`src/modules/auth` and `src/modules/warehouses`) each split into `domain/` (pure invariants, 9-role priority order, quota/collision rules), `application/` (transactional use cases returning `Result<TValue, AppError>`), `infrastructure/` (Better Auth wiring + Drizzle repositories), and `presentation/` (Server Actions + Client Islands), plus shared UI primitives in `src/shared/ui/`. Cross-module interaction goes strictly through public `index.ts` facades; the workspace shell consumes active-work state for `Active Task/Cart Banner` through a read-only `ActiveWorkProviderPort` (`ADR-0006`, defaulting to an empty-state provider in Step 2 until Steps 5–6 wire `tasks`/`inventory`).

**Internal decomposition:**

```
src/
├── proxy.ts                              # next-intl locale routing (uk/en) + auth cookie redirect fast-path
├── app/
│   ├── api/auth/[...all]/route.ts        # Better Auth HTTP protocol handler (OAuth callback, sign-in/out)
│   └── [locale]/
│       ├── (auth)/{sign-in,sign-up}/     # SCR-01, SCR-02 thin routes (redirect if authenticated)
│       ├── invite/[token]/               # SCR-03 invitation inspection & explicit Join/Switch route
│       ├── onboarding/                   # SCR-04 empty warehouse creation route
│       └── w/[warehouseId]/              # Tenant-guarded layout (SCR-05 shell) + SCR-06/07/08/09/10 routes
├── modules/
│   ├── auth/                             # Identity, Better Auth config, collision guard, rate-limit, SCR-01/02/09
│   │   ├── domain/                       # Username/password rules, collision invariants, rate-limit policy
│   │   ├── application/                  # Sign-up, sign-in, Google link, profile/password update, logout
│   │   ├── infrastructure/               # Better Auth Drizzle adapter, auth_rate_limits repo
│   │   ├── presentation/                 # Auth Server Actions, SCR-01/02/09 forms & Client Islands
│   │   └── index.ts                      # Public facade: getSession(), requireAuth(), rateLimitGuard()
│   └── warehouses/                       # Tenants, 5-Seat quotas, 9 roles, invites, Danger Zone, SCR-03..08, SCR-10
│       ├── domain/                       # 9-role canonical hierarchy, quota/owner/last-admin invariants, ActiveWorkProviderPort
│       ├── application/                  # Create/update/delete warehouse, invites, direct-add, roles, switch/clamp, leave
│       ├── infrastructure/               # Drizzle repos with SELECT FOR UPDATE lock order
│       ├── presentation/                 # Warehouse Server Actions, adaptive WorkspaceShell, RoleSwitcher, ActiveWorkBanner
│       └── index.ts                      # Public facade: requireWarehouseContext(), assertRole(), getActiveWorkPort()
└── shared/ui/                            # Reusable shadcn/ui Radix primitives + WorkspaceShell tokens (registered in docs/design-system.md)
```

**C4 Container (L2):**

```mermaid
C4Container
    title auth-warehouses-shell — Containers

    Person(account_holder, "Account Holder")
    Person(owner_admin, "Warehouse Owner / System Administrator")

    Container_Boundary(wms_monolith, "WMS Next.js 16 Modular Monolith (Vercel Free)") {
        Container(web_ui, "Web Frontend Surface (RSC + Client Islands)", "Next.js 16.5 RSC, React 19, Tailwind v4, shadcn/ui, next-intl", "Adaptive mobile/desktop shell (SCR-01..SCR-10), Role Switcher, Active Task/Cart Banner slot, RHF+Zod forms")
        Container(backend_api, "Backend Service Surface (Proxy, Actions & Auth Route)", "Next.js 16.5 src/proxy.ts, Server Actions, Better Auth Route Handler", "Locale & auth routing, input validation, HTTP OAuth callbacks, session & tenant boundary enforcement")
        Container(auth_mod, "Auth Domain Module (src/modules/auth)", "TypeScript 7, Better Auth 1.7+, Drizzle ORM", "Credentials & Google OAuth, collision guard, PG rate-limit buckets, Account Settings")
        Container(warehouses_mod, "Warehouses Domain Module (src/modules/warehouses)", "TypeScript 7, Drizzle ORM, withTransaction()", "Custom Warehouses, 1-warehouse/5-Seat row-locked quotas, 9-role RBAC, Pending Invitations, Danger Zone, ActiveWorkProviderPort")
    }

    ContainerDb(postgres_db, "Primary PostgreSQL 18 Database", "Neon Free PG 18 / Docker PG 18", "users, sessions, accounts, auth_rate_limits, warehouses, warehouse_memberships, warehouse_invitations")
    System_Ext(google_oauth, "Google OAuth 2.0", "External OAuth 2.0 identity provider")

    Rel(account_holder, web_ui, "Uses auth, onboarding, workspace shell, and account settings", "HTTPS")
    Rel(owner_admin, web_ui, "Manages warehouse, staff Seats, roles, and Danger Zone", "HTTPS")
    Rel(web_ui, backend_api, "Submits Server Actions and OAuth callbacks", "HTTPS")
    Rel(backend_api, auth_mod, "Invokes auth, collision guard, and rate-limit use cases", "In-process facade")
    Rel(backend_api, warehouses_mod, "Invokes tenant, quota, role, invite, and shell context use cases", "In-process facade")
    Rel(warehouses_mod, auth_mod, "Resolves Account Holder session and direct-add identity", "In-process facade")
    Rel(auth_mod, google_oauth, "Exchanges OAuth tokens for sign-in and explicit linking", "OAuth 2.0 / HTTPS")
    Rel(auth_mod, postgres_db, "Reads/writes users, sessions, accounts, and rate-limit buckets", "Pooled WebSocket / TCP SQL")
    Rel(warehouses_mod, postgres_db, "Reads/writes warehouses, memberships, roles, and invites via FOR UPDATE", "Pooled WebSocket / TCP SQL")
```

## 6. Runtime view

The two primary runtime flows below seed §6 using participants from §5 (`Web Frontend Surface`, `Backend Service Surface`, `Auth Domain Module`, `Warehouses Domain Module`, `Primary PostgreSQL 18 Database`). Full coverage of all 7 user stories and 14 acceptance criteria (`AC-01`–`AC-14`) will be expanded in `/sdd:sequences auth-warehouses-shell`.

### Seed Flow 1: Authenticated Workspace Entry & Per-Warehouse Role Switch

```mermaid
sequenceDiagram
    actor Member as Account Holder
    participant Web as Web Frontend Surface
    participant Backend as Backend Service Surface
    participant Auth as Auth Domain Module
    participant Warehouses as Warehouses Domain Module
    participant DB as Primary PostgreSQL 18 Database

    Note over Member,DB: Precondition: Account Holder holds an active session and requests a warehouse route or role switch
    Member->>Web: Open warehouse route or select role in Role Switcher
    Web->>Backend: Submit workspace load or role-switch action with explicit warehouseId
    Backend->>Auth: Verify active session
    Auth->>DB: Read session and account record
    DB-->>Auth: Active Account Holder
    Auth-->>Backend: Authenticated identity

    Backend->>Warehouses: Resolve or update active role for (Account Holder, warehouseId)
    Warehouses->>DB: Read membership, granted roles, and persisted active role
    DB-->>Warehouses: Membership state

    alt Membership missing or warehouse deleted
        Warehouses-->>Backend: Not-member or warehouse-deleted result
        Backend-->>Web: Redirect to next available warehouse or SCR-04 with localized notice
        Web-->>Member: Render fallback destination and notice
    else Requested role revoked or ungranted
        Warehouses->>DB: Clamp active role to highest-priority remaining granted role
        Note over Warehouses,DB: persists clamped active_role on warehouse_memberships
        DB-->>Warehouses: Clamped role saved
        Warehouses-->>Backend: Clamped context + revocation notice
        Backend-->>Web: Render SCR-05 with clamped role navigation and notice
        Web-->>Member: Display updated shell and notice
    else Authorized role active
        Warehouses->>DB: Persist selected active role for (Account Holder, warehouseId)
        Note over Warehouses,DB: persists active_role on warehouse_memberships
        DB-->>Warehouses: Active role saved
        Warehouses->>Warehouses: Query ActiveWorkProviderPort for active task or virtual cart
        Warehouses-->>Backend: Authorized shell context + optional Active Task/Cart Banner payload
        Backend-->>Web: Render SCR-05 role-filtered navigation and banner slot
        Web-->>Member: Display adaptive workspace shell
    end
    Note over Member,DB: Postcondition: Active role is verified live and persisted strictly per (Account Holder, warehouse)
```

### Seed Flow 2: Concurrent Single-Use Pending Invitation Redemption

```mermaid
sequenceDiagram
    actor Invitee as Account Holder
    participant Web as Web Frontend Surface
    participant Backend as Backend Service Surface
    participant Auth as Auth Domain Module
    participant Warehouses as Warehouses Domain Module
    participant DB as Primary PostgreSQL 18 Database

    Note over Invitee,DB: Precondition: Authenticated Account Holder reviews SCR-03 and explicitly confirms Join
    Invitee->>Web: Confirm Join on SCR-03
    Web->>Backend: Submit invitation redemption action with invitation token
    Backend->>Auth: Verify active session
    Auth-->>Backend: Authenticated Account Holder

    Backend->>Warehouses: Redeem Pending Invitation atomically
    Warehouses->>DB: Begin transaction and lock target warehouse row FOR UPDATE
    DB-->>Warehouses: Warehouse lock acquired
    Warehouses->>DB: Check existing membership for (Account Holder, warehouse)
    DB-->>Warehouses: Membership check result

    alt Already holds a Seat in target warehouse
        Warehouses-->>Backend: Already-a-member error (token preserved unconsumed)
        Backend-->>Web: Display already-a-member notice on SCR-03
        Web-->>Invitee: Show notice and link to open warehouse
    else Not yet a member
        Warehouses->>DB: Atomically mark Pending Invitation redeemed if pending and unexpired
        Note over Warehouses,DB: persists redeemed status on warehouse_invitations
        DB-->>Warehouses: Updated invitation row or empty

        alt Invitation expired, revoked, or already redeemed concurrently
            Warehouses-->>Backend: Invalid invitation error (rollback transaction)
            Backend-->>Web: Display invalid or expired link notice on SCR-03
            Web-->>Invitee: Show localized invalid-link notice
        else Invitation atomically claimed
            Warehouses->>DB: Insert active Seat with pre-assigned roles and initial default active role
            Note over Warehouses,DB: persists new row in warehouse_memberships and commits transaction
            DB-->>Warehouses: Seat committed
            Warehouses-->>Backend: Redeemed warehouse context
            Backend-->>Web: Redirect to SCR-05 for joined warehouse
            Web-->>Invitee: Open joined Custom Warehouse workspace
        end
    end
    Note over Invitee,DB: Postcondition: Single-use token is redeemed at most once; 5-Seat Free quota never overcommitted
```

### Flow 1 (US-01): Registration, Credentials and Google Sign-In with Collision Guard

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant X as <external-system>
    participant D as <data-store>

    Note over U,UI: Precondition: Visitor opens SCR-01, SCR-02, or arrives via SCR-03 invite link in uk or en
    U->>UI: Open auth screen or submit credentials / Google sign-in
    UI->>S: Check existing session or submit auth request with locale and optional invite token

    alt Already authenticated visiting SCR-01 or SCR-02
        S->>D: Resolve deterministic landing order (last visited, owned, first invited)
        D-->>S: Landing destination
        S-->>UI: Redirect away from auth screen to SCR-05 or SCR-04
        UI-->>U: Display resolved workspace or onboarding
    else Malformed input fields
        S-->>UI: Return localized field validation errors
        UI-->>U: Display plain-language errors beneath offending inputs
    else Rate limit exceeded (IP+identifier or IP ceiling)
        S->>D: Increment and evaluate rate-limit bucket
        Note over S,D: persists rate_limit_bucket (informs data-model indexes on scope+key_hash+window_start)
        D-->>S: Cooldown active
        S-->>UI: Return localized cooldown notice
        UI-->>U: Display cooldown feedback on SCR-01 or SCR-02
    else Password registration or credentials sign-in
        S->>D: Check rate-limit bucket and lookup account by case-insensitive email or username
        D-->>S: Account lookup result
        alt Password signup against existing Google-owned email
            S-->>UI: Block duplicate registration and prompt Google sign-in
            UI-->>U: Display collision notice on SCR-02
        else Invalid credentials on sign-in
            S->>D: Record failed sign-in attempt in rate-limit bucket
            Note over S,D: persists rate_limit_bucket
            D-->>S: Attempt recorded
            S-->>UI: Return localized invalid-credentials error
            UI-->>U: Display error on SCR-01
        else Valid credentials or new registration
            S->>D: Persist account (if signup) and active session
            Note over S,D: persists user_account and auth_session (informs unique case-insensitive email/username indexes)
            D-->>S: Session persisted
            S->>D: Resolve invite return target or deterministic landing order
            D-->>S: Target destination
            S-->>UI: Redirect preserving locale to SCR-03 (if invite intent), SCR-05, or SCR-04
            UI-->>U: Render target screen
        end
    else Google sign-in
        S->>X: Exchange external identity credentials
        X-->>S: Verified external identity profile
        S->>D: Lookup existing account by external subject or email
        D-->>S: Lookup result
        alt Unverified password account already owns email
            S-->>UI: Refuse silent merge and explain Account Settings linking path
            UI-->>U: Display collision block notice on SCR-01 or SCR-02
        else New or linked Google account
            S->>D: Persist account with auto-generated unique username (if new) and active session
            Note over S,D: persists user_account, external_account_link, and auth_session
            D-->>S: Session persisted
            S-->>UI: Redirect preserving locale to SCR-03 (if invite intent), SCR-05, or SCR-04
            UI-->>U: Render target screen
        end
    end
    Note over U,UI: Postcondition: Authenticated session active with locale and invite intent preserved; zero silent unverified-email merges
```

### Flow 2 (US-02): Create Custom Warehouse from Onboarding or Shell Switcher

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated Account Holder opens SCR-04 (zero warehouses) or SCR-10 (shell switcher)
    U->>UI: Submit trimmed warehouse name (2-80 chars) and optional address or timezone
    UI->>S: Request Custom Warehouse creation

    alt Invalid warehouse name
        S-->>UI: Return localized inline validation error
        UI-->>U: Display validation feedback on SCR-04 or SCR-10
    else Valid input
        S->>D: Begin transaction, lock owner account row, and count owned Custom Warehouses
        D-->>S: Owned warehouse count
        alt Already owns 1 Custom Warehouse on Free tier
            S-->>UI: Return owned-warehouse Free quota block
            UI-->>U: Display plain 1-owned-warehouse limit notice on SCR-10
        else Owns 0 Custom Warehouses (even if holding invited Seats)
            S->>D: Insert Custom Warehouse and owner Seat with System Administrator role
            Note over S,D: persists custom_warehouse and warehouse_membership (informs owner_id index)
            D-->>S: Warehouse and owner membership committed
            S-->>UI: Redirect to SCR-05 for newly created Custom Warehouse
            UI-->>U: Open isolated workspace shell
        end
    end
    Note over U,UI: Postcondition: At most 1 owned Custom Warehouse per Free Account Holder; owner holds Warehouse Owner + System Administrator
```

### Flow 3 (US-03): Manage Staff Seats, Pending Invitations, Direct-Add and 9-Role Grants

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated member opens SCR-07 for explicit warehouse context
    U->>UI: Open staff management or submit invite, direct-add, role update, revoke, or remove action
    UI->>S: Submit staff management request with warehouse context
    S->>D: Verify active Seat and live System Administrator active role
    D-->>S: Authorization result

    alt Active role is not System Administrator
        S-->>UI: Deny staff management access
        UI-->>U: Display access-denied state
    else Authorized System Administrator
        alt Create Pending Invitation
            S->>D: Lock warehouse row and count active Seats plus unexpired Pending Invitations
            D-->>S: Occupied Seat count
            alt Occupied Seats >= 5 or zero roles selected
                S-->>UI: Block creation with localized quota or role-required error
                UI-->>U: Display inline error on SCR-07
            else Seats < 5 and >= 1 role selected
                S->>D: Insert single-use expiring Pending Invitation reserving 1 Seat
                Note over S,D: persists pending_invitation (informs warehouse_id+status+expires_at and token_hash indexes)
                D-->>S: Invitation created
                S-->>UI: Return copyable single-use link and updated N/5 Seat counter
                UI-->>U: Display copyable link on SCR-07
            end
        else Direct-add existing Account Holder by email or username
            S->>D: Check direct-add lookup rate limit (<= 10/min per Account Holder)
            Note over S,D: persists rate_limit_bucket
            D-->>S: Rate-limit check result
            alt Lookup rate limit exceeded
                S-->>UI: Return localized cooldown notice
                UI-->>U: Display cooldown error on SCR-07
            else Within lookup rate limit
                S->>D: Lock warehouse row, check Seat count < 5, and lookup target Account Holder
                D-->>S: Quota and target lookup result
                alt Occupied Seats >= 5
                    S-->>UI: Return 5-Seat Free quota error
                    UI-->>U: Display quota limit error on SCR-07
                else Target already holds a Seat in this warehouse
                    S-->>UI: Return plain duplicate-member notice
                    UI-->>U: Display already-a-member notice on SCR-07
                else Target missing, ineligible, or self
                    S-->>UI: Return uniform non-enumerating error suggesting Pending Invitation link
                    UI-->>U: Display uniform error on SCR-07
                else Valid Account Holder
                    S->>D: Insert active Seat with selected 1..9 roles and deterministic default active role
                    Note over S,D: persists warehouse_membership (informs unique warehouse_id+user_id index)
                    D-->>S: Seat committed
                    S-->>UI: Return updated staff list and N/5 Seat counter
                    UI-->>U: Show added member immediately on SCR-07
                end
            end
        else Edit member roles
            S->>D: Lock warehouse row and load target membership and admin count
            D-->>S: Membership and admin count
            alt Target is Warehouse Owner, zero roles selected, or revokes last System Administrator
                S-->>UI: Block update with plain invariant explanation
                UI-->>U: Display invariant block notice on SCR-07
            else Valid 1..9 role grant update
                S->>D: Update granted roles (clamping active role on next action if revoked)
                Note over S,D: persists updated role_grants on warehouse_membership
                D-->>S: Role grants saved
                S-->>UI: Return updated staff list
                UI-->>U: Display saved roles on SCR-07
            end
        else Revoke Pending Invitation or explicitly remove invited member
            S->>D: Lock warehouse row and verify target is not Warehouse Owner
            D-->>S: Target check result
            alt Target is Warehouse Owner
                S-->>UI: Block removal of Warehouse Owner
                UI-->>U: Display owner-protection notice on SCR-07
            else Valid revoke or invited-member removal
                S->>D: Mark invitation revoked or delete invited membership row
                Note over S,D: persists revoked pending_invitation or removes warehouse_membership row
                D-->>S: Seat released
                S-->>UI: Return updated staff list and released N/5 Seat counter
                UI-->>U: Refresh SCR-07
            end
        end
    end
    Note over U,UI: Postcondition: Free 5-Seat cap, >= 1 role per member, Warehouse Owner, and last System Administrator invariants hold
```

### Flow 4 (US-04): Switch Active Role and Display Active Task or Cart Banner

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated member is inside SCR-05 for a specific warehouse
    U->>UI: Open Role Switcher and pick an operational role (or enter warehouse for first time)
    UI->>S: Request active-role resolution or switch with explicit warehouse context
    S->>D: Load live membership, Warehouse Owner flag, granted roles, and persisted active role
    D-->>S: Live membership record

    alt No active Seat in target warehouse
        S-->>UI: Deny access and redirect to next available warehouse or SCR-04
        UI-->>U: Display access-removed notice
    else Requested role not granted (for invited member) or previously revoked
        S->>D: Clamp active role to highest-priority remaining granted role (canonical 1..9 order)
        Note over S,D: persists clamped active_role on warehouse_membership
        D-->>S: Clamped role saved
        S-->>UI: Return clamped role context and localized revocation notice
        UI-->>U: Refresh SCR-05 navigation and display notice
    else Authorized role (any of 9 for Warehouse Owner; Admin-granted for invited member)
        S->>D: Persist active role strictly for (Account Holder, warehouse) pair
        Note over S,D: persists active_role on warehouse_membership
        D-->>S: Active role saved
        S->>S: Query read-only active-work contract for member in current warehouse
        alt Active work reported with owningRole != activeRole
            S-->>UI: Return updated navigation and persistent Active Task/Cart Banner payload
            UI-->>U: Render SCR-05 with non-overlapping banner and Switch back / Resume action
            opt Member activates Switch back / Resume
                U->>UI: Click Switch back / Resume on banner
                UI->>S: Switch active role back to owningRole
                S->>D: Persist owningRole as active role
                Note over S,D: persists active_role on warehouse_membership
                D-->>S: Active role updated
                S-->>UI: Navigate to contract resume target with banner hidden
                UI-->>U: Open resumed work view
            end
        else No active work or owningRole == activeRole
            S-->>UI: Return updated role-filtered navigation with banner hidden
            UI-->>U: Render clean SCR-05
        end
    end
    Note over U,UI: Postcondition: Active role isolated per (Account Holder, warehouse); banner reflects live active-work mismatch only
```

### Flow 5 (US-05): Navigate Adaptive Shell and Manage Account Settings

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant X as <external-system>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated Account Holder uses SCR-05 on desktop sidebar or mobile navigation drawer
    U->>UI: Interact with shell navigation, warehouse switcher, theme/locale toggle, or open SCR-09 Account Settings

    alt Switch warehouse or navigate role-filtered destination (SCR-05, SCR-06, SCR-07, SCR-08)
        UI->>S: Request destination with explicit warehouse context (showing layout-matched skeleton)
        S->>D: Verify active Seat, live active role, and update last-visited warehouse hint
        Note over S,D: persists last_visited_warehouse_id on user_account
        D-->>S: Authorized destination data
        S-->>UI: Render live Step 2 screen or SCR-06 localized upcoming-module placeholder
        UI-->>U: Display adaptive view without horizontal overflow
    else Switch Light/Dark theme or uk/en language
        UI->>S: Apply theme preference or reload current route in target locale
        S-->>UI: Return localized view preserving current route and warehouse context
        UI-->>U: Render updated theme or locale
    else Edit display name, username, or password on SCR-09
        UI->>S: Submit profile or password update
        S->>D: Validate uniqueness (case-insensitive username) and current password (if changing)
        D-->>S: Validation result
        alt Username taken or invalid fields / wrong current password
            S-->>UI: Return localized inline validation error
            UI-->>U: Display error on SCR-09
        else Valid update
            S->>D: Persist updated profile fields or password hash
            Note over S,D: persists user_account and credential_account
            D-->>S: Profile saved
            S-->>UI: Return confirmation and updated profile
            UI-->>U: Display saved state on SCR-09
        end
    else Explicitly link Google sign-in on SCR-09
        UI->>S: Initiate authenticated external provider link
        S->>X: Complete external identity authorization
        X-->>S: Verified external identity
        S->>D: Verify external identity is not linked to another Account Holder
        D-->>S: Uniqueness check result
        alt External identity already linked to another account
            S-->>UI: Reject link with localized conflict notice
            UI-->>U: Display conflict notice on SCR-09
        else Available to link
            S->>D: Persist explicit external account link for authenticated Account Holder
            Note over S,D: persists external_account_link (informs unique provider+provider_account_id index)
            D-->>S: Link saved
            S-->>UI: Return updated linked-providers state
            UI-->>U: Display linked Google status on SCR-09
        end
    else View Free-tier quota summary or logout current session on SCR-09
        alt Logout current session
            UI->>S: Request current-session logout
            S->>D: Invalidate current active session record
            Note over S,D: removes active auth_session row
            D-->>S: Session invalidated
            S-->>UI: Redirect to SCR-01 preserving locale
            UI-->>U: Display SCR-01 sign-in screen
        else Load Free-tier quota summary
            UI->>S: Request account quota summary
            S->>D: Read owned warehouse count (0..1) and occupied Seats (0..5)
            D-->>S: Quota summary
            S-->>UI: Render quota card and link to Step 10 Pricing
            UI-->>U: Display quota summary on SCR-09
        end
    end
    Note over U,UI: Postcondition: 100% desktop/mobile parity preserved; explicit Google linking and logout enforced server-side
```

### Flow 6 (US-06): Update Warehouse Metadata and Delete Warehouse in Danger Zone

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated member opens SCR-08 Warehouse Settings for explicit warehouse
    U->>UI: Edit warehouse metadata or initiate Danger Zone permanent deletion
    UI->>S: Submit metadata update or Danger Zone deletion request with warehouse context
    S->>D: Verify live membership, active role, and Warehouse Owner flag
    D-->>S: Authorization state

    alt Metadata edit (name 2-80 trimmed chars, address, timezone)
        alt Active role is not System Administrator
            S-->>UI: Deny metadata edit
            UI-->>U: Display access-denied notice on SCR-08
        else Invalid trimmed name
            S-->>UI: Return localized inline validation error
            UI-->>U: Display field error on SCR-08
        else Authorized System Administrator with valid metadata
            S->>D: Update warehouse metadata
            Note over S,D: persists updated custom_warehouse metadata
            D-->>S: Metadata saved
            S-->>UI: Return updated warehouse details
            UI-->>U: Refresh SCR-08 and shell warehouse label
        end
    else Danger Zone permanent deletion
        alt Caller is not Warehouse Owner (including invited System Administrator)
            S-->>UI: Deny Danger Zone deletion
            UI-->>U: Keep Danger Zone blocked and display owner-only denial
        else Confirmation name does not match current warehouse name case-sensitively verbatim
            S-->>UI: Block deletion with verbatim-mismatch feedback
            UI-->>U: Display mismatch feedback on SCR-08
        else Warehouse Owner provides exact verbatim confirmation
            S->>D: Begin transaction, lock warehouse row, and atomically cascade-delete warehouse, memberships, and Pending Invitations
            Note over S,D: removes custom_warehouse, warehouse_memberships, and pending_invitations atomically
            D-->>S: Warehouse deletion committed and owner Free quota released
            S->>D: Resolve next available warehouse for owner
            D-->>S: Next warehouse or none
            S-->>UI: Route owner to next SCR-05 or SCR-04 with confirmation notice
            UI-->>U: Display next workspace or empty onboarding
        end
    end
    Note over U,UI: Postcondition: Owner Free quota freed immediately; displaced members routed on next action to next warehouse or SCR-04
```

### Flow 7 (US-07): Voluntarily Leave Invited Custom Warehouse

```mermaid
sequenceDiagram
    autonumber
    actor U as <user>
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over U,UI: Precondition: Authenticated member selects Leave Warehouse and confirms on SCR-08
    U->>UI: Confirm Leave Warehouse on SCR-08
    UI->>S: Submit voluntary leave request for explicit warehouse context
    S->>D: Begin transaction, lock warehouse row, and load caller membership
    D-->>S: Membership record

    alt Caller is Warehouse Owner
        S-->>UI: Block leaving owned warehouse and direct to Danger Zone deletion
        UI-->>U: Display owner-leave block notice on SCR-08
    else Caller is invited non-owner member
        S->>D: Delete caller membership row to release 1 Seat
        Note over S,D: removes caller row from warehouse_memberships
        D-->>S: Seat released and transaction committed
        S->>D: Resolve next available warehouse for caller
        D-->>S: Next warehouse or none
        S-->>UI: Route caller to next SCR-05 or SCR-04 with left-warehouse notice
        UI-->>U: Display next workspace or empty onboarding
    end
    Note over U,UI: Postcondition: Invited Seat immediately released back to 5-Seat Free quota; Warehouse Owner cannot abandon owned warehouse
```

### Runtime Coverage Map (§4 User Stories & §5 ACs)

| User Story | Acceptance Criteria | Covered by §6 Flow(s) |
|---|---|---|
| `US-01` | `AC-01`, `AC-02`, `AC-03`, `AC-04` | Flow 1 (`SCR-01`/`SCR-02`/`SCR-03` auth, rate limits, collision guard, invite intent), Flow 5 (`SCR-09` explicit Google link), Seed Flow 2 (`SCR-03` atomic Join redemption) |
| `US-02` | `AC-05`, `AC-06` | Flow 2 (`SCR-04`/`SCR-10` creation + owned-only 1-warehouse Free cap) |
| `US-03` | `AC-07`, `AC-08`, `AC-09` | Flow 3 (`SCR-07` 5-`Seat` cap, invites, direct-add, 1..9 role grants, owner/last-admin guards), Seed Flow 2 (invalid/expired/replayed invite rejection) |
| `US-04` | `AC-10`, `AC-11` | Flow 4 & Seed Flow 1 (`SCR-05` `Role Switcher`, clamping, per-warehouse persistence, `Active Task/Cart Banner` + Switch back / Resume) |
| `US-05` | `AC-12` | Flow 5 (`SCR-05`/`SCR-06`/`SCR-09` adaptive shell, theme/`uk`/`en`, profile/password/Google link/quota summary/logout) |
| `US-06` | `AC-13` | Flow 6 (`SCR-08` `System Administrator` metadata edit, Owner-only verbatim `Danger Zone` deletion, displaced-member routing) |
| `US-07` | `AC-14` | Flow 7 (`SCR-08` non-owner `Leave Warehouse`, Owner block) |

*Flags for `design` / `data-model`:* All 7 flows use existing §5 participants and zero new external systems or message buses; persist notes highlight required indexes for `/sdd:data-model` (`users` case-insensitive email/username, `external_account_link` provider+subject, `auth_rate_limits` scope+key_hash+window_start, `custom_warehouse` owner_id, `warehouse_memberships` unique warehouse_id+user_id, `pending_invitations` token_hash and warehouse_id+status+expires_at).

## 7. Deployment view

`auth-warehouses-shell` runs inside the single existing **Vercel Free** Next.js 16 deployment unit (serverless Node.js 26 functions + `src/proxy.ts`) connected to **Neon Free PostgreSQL 18** (`1 GB` storage, `100 CU-hrs/mo`, `5-minute` scale-to-zero) over the pooled WebSocket driver (`@neondatabase/serverless` + `ws`). Local development and GitHub Actions CI run against Docker `postgres:18-alpine` via `pg.Pool`. Zero separate worker processes, Redis instances, or SMTP servers are deployed.

**Monitoring:**
- **Availability SLI (passive):** Monthly ratio of non-5xx responses across real user traffic and CI verification runs measured from Vercel hosting request logs (target `99.5%`, `spec.md` §6). No synthetic background DB health polling is permitted so Neon scales to zero cleanly after 5 minutes of inactivity.
- **Latency & error telemetry:** Structured server logs tagged with `module=auth|warehouses`, `appErrorCode`, and warm handler duration (`spec.md` §6: reads `≤ 250 ms`, writes `≤ 400 ms`), plus Vercel Function logs for 5xx spikes.
- **CI quality gates:** Every PR runs `typecheck`, `lint` (Biome boundary checks), `test:unit`, `db:migrate -> db:rollback -> db:migrate`, concurrent quota/invite `test:integration` against `postgres:18-alpine`, and desktop + mobile (360 px) Playwright E2E checks.

**Scaling thresholds:**
- **Neon compute / storage:** Comfortable on Neon Free up to `80 CU-hrs/mo` (`80%` of `100 CU-hrs/mo`) and `800 MB` storage (`80%` of `1 GB`); above either threshold, upgrade to Neon Launch paid compute or archive historical expired invitations.
- **Rate-limit bucket table:** Opportunistic cleanup on write keeps `auth_rate_limits` under a few thousand rows; if auth traffic exceeds `≥ 20 req/s` sustained per instance (`spec.md` §6), offload rate-limit counters to a dedicated edge/KV store in a future paid tier.

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Logging | Structured JSON logs with `module=auth\|warehouses` and `appErrorCode`; never log raw passwords, OAuth tokens, or raw invitation tokens | [`AGENTS.md`](../../../AGENTS.md), [`docs/architecture-map.md`](../../architecture-map.md) |
| Authentication | Better Auth `1.7+` HttpOnly `SameSite=Lax` session cookie backed by PostgreSQL; `src/proxy.ts` performs fast-path redirect, while Server Components and Server Actions enforce live `requireAuth()` | `ADR-0001`, `ADR-0002`, here |
| Authorization & tenant isolation | Live server-side `requireWarehouseContext(warehouseId)` + `assertRole()` per `(Account Holder, warehouse)` on every read and mutation; zero `use cache` on tenant/auth reads; `Warehouse Owner` & last-`System Administrator` guards | `ADR-0003`, `spec.md` §6.1, here |
| Error handling | Domain use cases return `Result<TValue, AppError>` mapped to `APP_ERROR_CODES` and localized `uk`/`en` UI messages; zero raw SQL or internal stack traces exposed | [`src/shared/errors/index.ts`](../../../src/shared/errors/index.ts), [`docs/design-system.md`](../../design-system.md) |
| ID strategy | App-generated monotonic RFC 9562 UUIDv7 via `generateUuidV7()`; high-entropy random opaque tokens hashed (SHA-256) at rest for `Pending Invitation` links | [`src/shared/ids/index.ts`](../../../src/shared/ids/index.ts), `docs/adr/0003` |
| Internationalisation | `next-intl` `4.16.3` (`uk` default, `en`, `localePrefix: "always"`); locale preserved across auth, Google OAuth, and `Pending Invitation` flows; meaningful `uk`/`en` copy requires owner approval | [`src/shared/i18n/routing.ts`](../../../src/shared/i18n/routing.ts), `AGENTS.md` |
| Rate limiting | PostgreSQL atomic upsert buckets (`auth_rate_limits`) with hashed keys and opportunistic expired-row cleanup on write (`≤ 10 / 15m` failed sign-in per IP+identifier, `≤ 50 / 15m` per IP, `≤ 10 / 15m` signup per IP, `≤ 10 / 1m` direct-add per `Account Holder`) | `ADR-0005`, `spec.md` §6.1 |
| Persistence & transactions | Dual-driver Drizzle ORM (`pg.Pool` local / Neon WebSocket `Pool` prod, `neon-http` banned); `withTransaction()` with `SELECT ... FOR UPDATE` lock order; zero external HTTP calls (incl. Google OAuth) inside DB transactions | `docs/adr/0003`, `ADR-0004` |
| Observability & UI loading | Passive monthly SLI from Vercel request logs (no DB health cron); layout-matched Suspense skeletons (`CLS ≤ 0.1`); Light/Dark `next-themes` with `suppressHydrationWarning` | `docs/design-system.md`, here |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Use hybrid SSR shell with client interactive islands for fullstack web surface | Accepted | §4 |
| 0002 | Disable automatic unverified-email OAuth merging and enforce bidirectional collision guard | Accepted | §4 |
| 0003 | Scope tenant context by warehouse URL path and DB-persisted per-warehouse active role | Accepted | §4 |
| 0004 | Enforce Free-tier quotas and single-use invitations with PostgreSQL row-level locking | Accepted | §4 |
| 0005 | Use PostgreSQL rate-limit buckets with opportunistic cleanup on write | Accepted | §4 |
| 0006 | Isolate auth and warehouses modules with an IoC ActiveWorkProviderPort for banner state | Accepted | §5 |

ADR files live under `docs/features/auth-warehouses-shell/adr/NNNN-<title>.md`.

## 10. Quality requirements

Each top-3 quality goal from §1 expanded into a verifiable scenario citing `spec.md` §6 and §6.1 targets verbatim:

**QG-1. Tenant, quota & identity integrity**
- **When:** Concurrent requests attempt to create a second owned `Custom Warehouse`, add `Seat`s or `Pending Invitation`s at the 5-`Seat` Free cap, redeem the same single-use `Pending Invitation` simultaneously, access another tenant's warehouse, trigger a bidirectional unverified-password vs. Google email collision, or burst sign-in/registration/direct-add attempts.
- **Then:** The system guarantees `0 quota overcommits` (`≤ 1` owned `Custom Warehouse`, `≤ 5` `Seat`s including unexpired `Pending Invitation`s), `0 duplicate invitation redemptions`, `0` cross-tenant leaks, and `0` unverified-email external sign-in merge incidents; rate limits enforce `≤ 10` failed sign-in attempts per 15 minutes per `(source IP, account identifier)`, `≤ 50` failed sign-in attempts per 15 minutes per source IP, `≤ 10` total registration attempts per 15 minutes per source IP, and `≤ 10` direct-add lookup attempts per minute per `Account Holder`.
- **How verify:** Concurrent PostgreSQL 18 integration tests in CI (`pnpm test:integration` against `postgres:18-alpine`) asserting exact row counts under parallel execution, plus authorization, collision-isolation, and rate-limit test suites.

**QG-2. Warm responsiveness & `$0` serverless availability**
- **When:** Authenticated and unauthenticated traffic exercises workspace shell reads, membership verification, authentication, and warehouse/staff mutations at `≥ 20 req/s per instance` on warm serverless instances within Free-tier connection pool bounds.
- **Then:** Warm p95 latency stays `≤ 250 ms` for workspace shell & membership reads and `≤ 400 ms` for authentication & warehouse/staff writes; passive monthly availability stays `≥ 99.5%` without background database health polling, preserving 5-minute serverless scale-to-zero on Neon Free.
- **How verify:** Server action / render timing checks in CI & staging, smoke load check within Free-tier pool bounds, and passive monthly SLI computed from Vercel hosting request logs.

**QG-3. Mobile & desktop bilingual layout parity**
- **When:** An `Account Holder` navigates any screen in `SCR-01`–`SCR-10` on desktop or a narrow mobile phone (`360 px` viewport) in Ukrainian (`uk`, default) or English (`en`), switches Light/Dark theme or language, switches roles, or opens the mobile navigation drawer.
- **Then:** Every screen achieves `0 px horizontal overflow at 360 px viewport in both uk and en`, `CLS ≤ 0.1 on shell load`, 100% click/tap functional parity, and `0` untranslated copy keys.
- **How verify:** Automated Playwright desktop (`desktop-chromium`) and mobile (`mobile-chromium`, `360 px` check) E2E suites in CI (`pnpm test:e2e`) across both `uk` and `en` locales.

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| Neon Free cold-start wake-up latency after 5-minute scale-to-zero suspend (`docs/adr/0003`) | Medium | Render layout-matched Suspense skeletons (`CLS ≤ 0.1`), measure warm latency separately from cold starts (`spec.md` §6), and forbid background DB health polling | Nazarii Lesniak |
| Better Auth `1.7+` minor-version lock and custom bidirectional collision / auto-username hooks (`docs/adr/0001`) | Medium | Pin all `@better-auth/*` packages to the same minor version and cover `AC-01` & `AC-03` with real PostgreSQL 18 integration tests | Nazarii Lesniak |
| Next.js 16 Turbopack Windows `forceWorkerThreads` workaround & deferred `_scaffold` local Docker/Playwright verification (`docs/architecture-map.md`) | Low | Keep `forceWorkerThreads` in `next.config.ts` and enforce `db:migrate/rollback`, `test:integration`, and `test:e2e` in GitHub Actions CI on every PR | Nazarii Lesniak |
| Organisational effort budget `<TBD by PM>` (§2) | Low | Confirm effort budget and task sizing during `/sdd:tasks auth-warehouses-shell` | Nazarii Lesniak |
| Open architectural decision: Default `Pending Invitation` expiration window & history visibility | Open question | Resolve before `/sdd:data-model auth-warehouses-shell`; default 7 days expiry with expired rows retained in history consuming 0 `Seat`s (`spec.md` §8) | Nazarii Lesniak |
| Open architectural decision: Batch approval timing for meaningful `uk`/`en` UI microcopy | Open question | Resolve before `/sdd:implement auth-warehouses-shell`; default batch-approved during `/sdd:screens` per `docs/design-system.md` (`spec.md` §8) | Nazarii Lesniak |

**Accepted debt (acceptable in v1, plan to fix later):**
- Opportunistic cleanup of expired `auth_rate_limits` rows on write leaves expired buckets on disk during quiet periods until the next write (negligible storage under Neon Free's 1 GB limit; preserves 5-minute scale-to-zero).
- No outbound email verification or email-based password reset in v1 due to the `$0` hosting ceiling; revisit when a custom domain and transactional SMTP provider are funded.

## 12. Glossary

Canonical domain terms extracted from [`CONTEXT.md`](../../../CONTEXT.md) (no unglossed domain terms introduced):

| Term | Meaning |
|---|---|
| `Account Holder` | A registered person with active credentials who may own a `Custom Warehouse` and hold `Seat` memberships across zero or more warehouses. |
| `Active Task/Cart Banner` | A persistent, non-overlapping workspace banner warning the user when they switch active roles while still holding an in-progress task or non-empty virtual cart in the current warehouse. |
| `Custom Warehouse` | An isolated tenant workspace created and owned by an `Account Holder`, subject to Free-tier quotas (1 owned, up to 5 `Seat`s). |
| `Danger Zone` | An isolated destructive-action section restricted strictly to the `Warehouse Owner` requiring an irreversibility warning and verbatim warehouse-name confirmation before permanent atomic deletion. |
| `Pending Invitation` | A single-use, expiring, copyable open bearer invite link created by a `System Administrator` with pre-assigned roles that reserves 1 `Seat` until accepted, revoked, or expired. |
| `Role Switcher` | A workspace control letting a member switch their active operational view and permissions within the current warehouse (all 9 fixed operational roles for `Warehouse Owner`; Admin-granted roles only for invited members). |
| `Sandbox Warehouse` | A separate, 1-click resettable demonstration warehouse (Step 9) excluded from the Free owned `Custom Warehouse` cap. |
| `Seat` | One occupied or reserved membership slot within a `Custom Warehouse` (active member or unexpired `Pending Invitation`), capped at 5 on the Free tier. |
| `System Administrator` | Fixed operational role responsible for configuring warehouse topology, rules, metadata, and staff role assignments or `Pending Invitation`s; cannot delete the warehouse or remove the `Warehouse Owner`. |
| `Warehouse Owner` | The `Account Holder` who created a `Custom Warehouse`, holding exclusive authority for `Danger Zone` deletion, unrestricted 9-role `Role Switcher`, and irrevocable `System Administrator` recovery. |
| Operational roles (remaining 8) | `Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor` — fixed operational roles defined in [`CONTEXT.md`](../../../CONTEXT.md). |
