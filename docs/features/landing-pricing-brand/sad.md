---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
target_surfaces: [web-frontend]
---

# Software Architecture Document — landing-pricing-brand

## 1. Introduction and goals

**Intent.** Present `RackLoop` to both `Public Visitor` evaluators and returning warehouse teams through a unified bilingual (`uk` default, `en`) front door and branded operational shell: public landing and product overview pages (preserving root redirects for signed-in users), a transparent `$0/month` Free vs. `$19.99/month` Paid preview-only pricing comparison, full rollout of the Industrial Slate + Cobalt brand canon (`Manrope` + `Inter` full-Cyrillic typography and the 3D isometric box-loop mark), a role-aware zero-query workspace navigation command palette, localized not-found/error recovery screens, and bilingual SEO metadata that keeps private and invitation routes unindexed.

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Brand clarity, visual contrast & zero layout shift** — WCAG 2.1 AA contrast (`>= 4.5:1` / `>= 3:1`) across Light/Dark tokens, full Ukrainian Cyrillic rendering, `CLS <= 0.1`, and `LCP <= 2.5 s`.
2. **Role isolation & scanner-safe responsiveness** — strict `activeRole`-filtered command palette with `0` extra DB/network queries, blind-count secrecy preservation, and physical `KeyK` shortcut ignoring barcode terminals.
3. **Privacy, honest simulation & recoverability** — zero billing PII, zero private/invite indexing via `X-Robots-Tag` + `meta noindex`, and localized recovery screens leaking zero internals.

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| Public Visitor | Evaluates `RackLoop`, compares plans, tests simulated upgrade, starts free / Sandbox | No |
| Account Holder (incl. Warehouse Owner & 9 operational roles) | Fast workspace entry, unified brand, `KeyK` role-aware navigation, safe recovery | No |
| Product / Portfolio Owner (Nazarii Lesniak) | D4 bilingual copy approval, `$0` hosting safety, honest portfolio presentation | Yes |
| Tech Lead / Security Lead | SAD, WCAG contrast, non-indexing privacy, RBAC & blind-count preservation | Yes |

## 2. Constraints

**Technical.**
- Node.js `26.x`, TypeScript `7.0.2` (`strict: true`, `noUncheckedIndexedAccess: true`), PNPM `>= 10.0.0` (`package.json:7-8`).
- Next.js `16.4+` (installed `16.5.0`, App Router, `typedRoutes: true`, `src/proxy.ts` replacing `middleware.ts`, `experimental.turbopackPluginRuntimeStrategy: "forceWorkerThreads"`, `next.config.ts:4-15`), React `19.2+`.
- Tailwind CSS `4.2+` (`@theme` tokens in `src/app/globals.css`), `next-intl` `4.x` (`uk` default, `en`, `localePrefix: "always"`, `localeDetection: false`, `src/shared/i18n/routing.ts:3-14`), `next-themes` `0.4.6`, `@radix-ui/react-dialog` `^1.3.3`, `lucide-react` `^1.88.0`, `motion` `^15.0.1` (already installed, `0` current imports).
- PostgreSQL `18` / Neon Free (`1 GB`, `100 CU-hrs/mo`, 5-min scale-to-zero) — **zero schema changes / zero new migrations** in Step 10; `drizzle-orm/neon-http` remains banned (`biome.json:44`).
- Canonical site URL environment variable: reuse existing `NEXT_PUBLIC_APP_URL` (`.env.example:8`, `src/modules/auth/infrastructure/better-auth.ts:33`) with `https://${VERCEL_PROJECT_PRODUCTION_URL}` and `http://localhost:3000` fallbacks — no duplicate `NEXT_PUBLIC_SITE_URL` introduced.
- Biome `2.x` layer boundaries (`biome.json:45-214`): `src/app/**` and `src/proxy.ts` may not import `drizzle-orm`, `@/shared/db/*`, or `@/modules/*/*` (`biome.json:192-214`); `src/modules/*/presentation/**` may import cross-module code only via `@/modules/<domain>` facades.

**Organisational.**
- Strict `$0` hosting ceiling (Vercel Free + Neon Free + UploadThing Free) — no paid analytics, email servers, or billing providers.
- Solo portfolio build; owner (Nazarii Lesniak) approves final bilingual `uk`/`en` copy batch (D4) before implementation (`docs/raw-draft.md` `§8.5`).

**Conventions.**
- `AGENTS.md` / `src/modules/AGENTS.md` / `src/shared/AGENTS.md`: non-abbreviated identifiers, why-only comments, Conventional Commits with scope, no `use cache` on tenant/auth reads, no `response.statusText` assumptions.
- Existing tests: `tests/e2e/smoke.spec.ts:15,18` (coordinates `<h1>` update to `RackLoop`) and `tests/e2e/auth-warehouses-shell.spec.ts:102` (preserves `a[href="/en/pricing"]` from `/en/account`).

**Regulatory / external.**
- Zero payment data, credit cards, invoicing, or tracking pixels collected on public or simulated-upgrade surfaces (`docs/idea-brief.md` `§5`).
- `robots` / `X-Robots-Tag` exclusion prevents search indexing of private tenant routes and public-URL bearer invite tokens (`/invite/[token]`).

## 3. Context and scope

`RackLoop` serves unauthenticated `Public Visitor`s evaluating the warehouse service (landing, product overview, pricing simulation) alongside authenticated `Account Holder`s operating across nine fixed roles inside multi-tenant warehouses. Step 10 replaces the skeleton front door and introduces unified branding, role-aware client-side navigation search, localized recovery boundaries, and crawler-safe metadata without introducing any external third-party service or new datastore.

<!-- brownfield: targeted explorer pass verified src/app, src/proxy.ts, biome.json, package.json, src/shared/ui, src/modules/warehouses, messages/*.json, .env.example (docs/architecture-map.md reflects_commit 645d1cb predates Steps 2–9) -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| Public Visitor | Person | Browses `/uk`, `/en`, `/features`, `/pricing`, tests simulated upgrade dialog, follows sign-up CTA |
| Account Holder (Warehouse Owner + 9 roles) | Person | Enters workspace via root redirect, browses `/features`/`/pricing`, uses `KeyK` command palette, encounters recovery pages |
| Search-Engine Crawlers & Link-Preview Bots | System (external) | Reads `robots.txt`, `sitemap.xml`, `hreflang`, OpenGraph images, and `X-Robots-Tag` / `meta noindex` directives |
| Existing Auth & Warehouse Core (Steps 2–9) | System (internal) | Supplies read-only session check (`getSession`), post-login redirect (`resolvePostLoginLanding`), `FREE_TIER_QUOTAS`, role switching (`switchActiveRoleAction`) |
| Payment / Email / Analytics Providers | System (external — **Out**) | Deliberately excluded in v1 (`$0` ceiling; simulated Paid flow only) |

**C4 Context (L1):**

```mermaid
C4Context
    title landing-pricing-brand — System Context

    Person(visitor, "Public Visitor", "Evaluates RackLoop, compares Free vs. Paid (demo), starts free account")
    Person(member, "Account Holder", "Operates warehouse across 9 roles; uses command palette and views plans")
    System(app, "RackLoop Web Application", "Bilingual (uk/en) WMS front door, branded workspace shell, role-aware command palette, recovery screens, and SEO surface")
    System_Ext(crawler, "Search Crawlers & Link Bots", "Reads sitemap, robots directives, OpenGraph previews, and noindex headers")

    Rel(visitor, app, "Browses public pages and demo upgrade dialog", "HTTPS")
    Rel(member, app, "Navigates workspace, switches roles, checks pricing/overview", "HTTPS")
    Rel(crawler, app, "Fetches sitemap, robots, metadata, and OG images", "HTTPS")
```

## 4. Solution strategy

**Top strategic choices (seeds for ADR-0001 through ADR-0005):**

1. **Single `web-frontend` target surface with hybrid SSR public pages (`ADR-0001`)** — Zero new backend API endpoints or database migrations; public `/[locale]`, `/[locale]/features`, and `/[locale]/pricing` are Server Components reusing read-only `getSession()` / `resolvePostLoginLanding()` facades so signed-in CTAs render without flicker (`CLS = 0`) and expired cookies degrade cleanly to guest mode. Interactive controls live in minimal Client Components.
2. **One declarative RBAC navigation registry + in-memory Command Palette (`ADR-0002`)** — Extend `src/modules/warehouses/domain/roles.ts` with nested sub-pages, `activeRole` rules, and bilingual keyword alias keys so sidebar, mobile drawer, and `CommandPalette` (`SCR-08`) share one source of truth. Runs `100%` in memory (`<= 50 ms`, `0` DB/network queries), listens on physical `event.code === "KeyK"` (ignoring inputs/scanners/comboboxes/dialogs), closes the mobile drawer before opening, and reuses `switchActiveRoleAction` + `queryClient.clear()`.
3. **`X-Robots-Tag` + `meta noindex` exclusion & direct invalid-locale 404 (`ADR-0003`)** — Attach `X-Robots-Tag: noindex, nofollow` in `src/proxy.ts` and `robots: { index: false, follow: false }` metadata on private/invite/auth routes while `robots.ts` blocks `/api/` only (so crawlers actually read `noindex`); pass invalid locale prefixes directly to standalone Ukrainian `src/app/not-found.tsx` (no 307/308 redirect chain); reuse `NEXT_PUBLIC_APP_URL` via a single `resolveSiteBaseUrl()` helper.
4. **Dedicated WCAG-compliant brand tokens & shared SVG + Motion 15 `RackLoopLogo` (`ADR-0004`)** — Add `--color-accent-text`, `--color-nav-active-surface`, and `--color-nav-active-ink` in `src/app/globals.css` so Light/Dark active nav and elevated cards meet WCAG 2.1 AA `>= 4.5:1`; load verified full-Cyrillic `Manrope` (`--font-display`) + `Inter` (`--font-sans`); ship one `RackLoopLogo` primitive (animated desktop hero `>= 1024 px` using already-installed `motion` `^15.0.1`, static elsewhere inside reserved breakpoint squares).
5. **Static bilingual OpenGraph PNG images (`ADR-0005`)** — Commit `public/og/rackloop-uk.png` and `public/og/rackloop-en.png` (`1200 × 630 px`) instead of runtime `ImageResponse` generation for zero serverless cost and guaranteed Cyrillic typography.

## 5. Building block view

App Router thin-shell + Modular Domain presentation architecture (extending existing `src/app/`, `src/shared/`, and `src/modules/warehouses` without altering backend domain/infrastructure layers or database schema). Every new cross-cutting visual primitive lives in `src/shared/ui/` or `src/shared/seo/` and is registered back into `docs/design-system.md` upon implementation.

**Internal decomposition (planned additions & updates):**

```
src/
├── proxy.ts                                   # X-Robots-Tag: noindex, nofollow + invalid-locale direct 404 pass-through
├── app/
│   ├── not-found.tsx                          # Standalone uk root 404 shell (<html><body> + imports ./globals.css)
│   ├── global-error.tsx                       # Standalone uk root error fallback (<html><body> + imports ./globals.css, optional digest)
│   ├── robots.ts                              # Disallow: /api/ + sitemap URL
│   ├── sitemap.ts                             # /uk, /en, /uk/features, /en/features, /uk/pricing, /en/pricing + hreflang (x-default -> /uk*)
│   └── [locale]/
│       ├── layout.tsx                         # Manrope + Inter next/font/google + base metadataBase/default title only (no public OG/hreflang leak)
│       ├── [...rest]/page.tsx                 # Catch-all calling notFound() so /en/unknown renders [locale]/not-found.tsx (English), not root uk 404
│       ├── not-found.tsx                      # Localized uk/en 404 inside LocaleLayout
│       ├── error.tsx                          # Localized uk/en error recovery (retry + /, optional opaque digest)
│       ├── page.tsx                           # Authenticated redirect OR public RackLoop landing (SCR-01) + buildPublicPageMetadata()
│       ├── features/page.tsx                  # Public 5-pillar product overview (SCR-02) + buildPublicPageMetadata()
│       ├── pricing/page.tsx                   # Public 10-row Free vs. Paid (concept) comparison (SCR-03) + buildPublicPageMetadata()
│       ├── (auth)/{sign-in,sign-up}/page.tsx  # Export robots: PRIVATE_ROBOTS
│       ├── {account,onboarding}/page.tsx      # Export robots: PRIVATE_ROBOTS
│       ├── invite/[token]/page.tsx            # Export robots: PRIVATE_ROBOTS
│       └── w/[warehouseId]/layout.tsx         # Export robots: PRIVATE_ROBOTS (covers all workspace sub-routes)
├── shared/
│   ├── seo/site-url.ts                        # resolveSiteBaseUrl() (NEXT_PUBLIC_APP_URL -> VERCEL_PROJECT_PRODUCTION_URL -> localhost)
│   ├── seo/metadata.ts                        # buildPublicPageMetadata() + PRIVATE_ROBOTS constant
│   ├── i18n/proxy-guard.ts                    # Extended with shouldNoIndexPath() & isInvalidLocalePath() (explicitly allows / + unprefixed app routes)
│   └── ui/
│       ├── rackloop-logo.tsx                  # Shared RackLoopLogo (static mark + animated >= 1024 px Motion 15 hero variant)
│       ├── public-header.tsx                  # Sticky public header + touch-safe mobile menu (< 768 px)
│       ├── public-footer.tsx                  # Uncluttered bilingual footer
│       ├── simulated-upgrade-dialog.tsx       # 2-step SCR-04 modal (zero charges/cards -> confirmed notice)
│       ├── command-palette.tsx                # SCR-08 modal (bilingual alias search, KeyK, focus trap/restore)
│       ├── auth-card.tsx                      # Replace hardcoded "WMS" with RackLoopLogo (static)
│       └── workspace-shell.tsx                # Add static RackLoopLogo slot in desktop sidebar & mobile header
├── modules/
│   ├── auth/presentation/account-settings-client.tsx # Add static RackLoopLogo header mark + honest "View plans" copy
│   └── warehouses/
│       ├── domain/roles.ts                    # Extended single declarative RBAC navigation + sub-page + alias registry
│       └── presentation/workspace-shell-client.tsx   # Static RackLoopLogo, WCAG nav-active tokens, CommandPalette trigger, drawer close coordination
└── public/og/
    ├── rackloop-uk.png                        # Static 1200x630 uk OpenGraph card
    └── rackloop-en.png                        # Static 1200x630 en OpenGraph card
```

**C4 Container (L2):**

```mermaid
C4Container
    title landing-pricing-brand — Containers

    Person(visitor, "Public Visitor")
    Person(member, "Account Holder")
    System_Ext(crawler, "Search Crawlers & Link Bots")

    Container_Boundary(app, "RackLoop Web Application (Next.js 16 App Router)") {
        Container(web, "Web Frontend Shell & Public Pages", "Next.js 16 Server & Client Components, Tailwind v4, Motion 15", "Renders SCR-01..SCR-10, RackLoopLogo, CommandPalette, SEO metadata, OG PNGs, recovery shells")
        Container(proxy, "Edge Proxy Guard", "src/proxy.ts (Next.js 16)", "Locale routing (uk/en), invalid-locale 404 pass-through, protected redirects, X-Robots-Tag headers")
        Container(core, "Existing Auth & Warehouse Facades", "src/modules/auth, src/modules/warehouses", "Read-only getSession, resolvePostLoginLanding, FREE_TIER_QUOTAS, switchActiveRoleAction (unchanged)")
    }

    ContainerDb(db, "Primary PostgreSQL 18 (unchanged)", "Neon Free / Docker PG 18", "Existing session & warehouse membership tables — zero new tables/migrations")

    Rel(visitor, proxy, "Requests public pages", "HTTPS")
    Rel(member, proxy, "Requests workspace, pricing, overview", "HTTPS")
    Rel(crawler, proxy, "Requests sitemap, robots, public/private URLs", "HTTPS")
    Rel(proxy, web, "Routes with locale & X-Robots-Tag", "in-process")
    Rel(web, core, "Calls public facades (session, role switch)", "in-process")
    Rel(core, db, "Reads session/membership & updates active role", "WebSocket/TCP Pool")
```

## 6. Runtime view

*(Two seeded architecture flows below are preserved unchanged; additive generic-participant flows cover every §4 user story and §5 acceptance criterion — see the coverage matrix at the end of §6.)*

### US-01: Public landing, motion variant, product overview & Sandbox CTA (`AC-01`, `AC-02`, `AC-03b`)

```mermaid
sequenceDiagram
    autonumber
    actor Visitor as Public Visitor
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over Visitor,UI: Precondition: Unauthenticated visitor opens root landing (SCR-01) in uk default locale
    Visitor->>UI: Open public landing page (SCR-01)
    UI->>S: Request landing shell and session check
    S->>D: Check session validity if cookie present
    D-->>S: No active session
    S-->>UI: Return public landing content and guest navigation context
    Note over S,D: persists nothing (read-only lookup)
    alt Desktop viewport 1024 px or wider and reduced motion disabled
        UI-->>Visitor: Render SCR-01 header, animated 3D box-loop mark in reserved square, workflow sections, and footer
    else Mobile or tablet below 1024 px or reduced motion enabled
        UI-->>Visitor: Render SCR-01 static isometric mark in reserved breakpoint square (zero layout shift)
    end
    opt Mobile viewport below 768 px
        Visitor->>UI: Toggle mobile menu control
        UI-->>Visitor: Open touch-safe drawer with nav links, theme switch, sign-in, and start-free actions
    end
    alt Switch locale (uk or en) or theme (Light or Dark)
        Visitor->>UI: Select locale or theme control
        UI-->>Visitor: Re-render current screen with matched language copy, font, and color tokens
    else Open product overview (SCR-02)
        Visitor->>UI: Select product overview link
        UI->>S: Request product overview page (SCR-02)
        S-->>UI: Return 5 core pillars, honest MVP exclusions, and dual CTAs
        UI-->>Visitor: Render SCR-02 with shared header, footer, and links to pricing (SCR-03) and sign-up (SCR-05)
    else Follow Sandbox or Start Free CTA
        Visitor->>UI: Select Try Sandbox or Start Free action
        UI-->>Visitor: Navigate to registration and onboarding entry (SCR-05) for existing one-click Sandbox launch to workspace (SCR-07)
    end
    Note over Visitor,UI: Postcondition: Visitor inspects RackLoop value clearly with zero layout shift and zero writes
```

### US-02: Pricing comparison & simulated Paid upgrade dialog (`AC-03`, `AC-04`)

```mermaid
sequenceDiagram
    autonumber
    actor Actor as Public Visitor or Account Holder
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over Actor,UI: Precondition: Actor enters pricing (SCR-03) from SCR-01, SCR-02, or Account Settings View plans link (SCR-06)
    Actor->>UI: Open public pricing page (SCR-03)
    UI->>S: Request pricing matrix and optional session context
    S->>D: Check session validity if cookie present
    D-->>S: Guest or active session status
    S-->>UI: Return verified Free-tier quotas, Paid concept targets, and session context
    Note over S,D: persists nothing (read-only quota definitions and session check)
    UI-->>Actor: Render 10-row Free vs Paid concept comparison matrix (no coming soon link on SCR-06)
    opt Actor switches locale (uk or en)
        Actor->>UI: Toggle locale control
        UI-->>Actor: Re-render 10-row matrix with matched language labels and unchanged quota numbers
    end
    opt Actor selects Paid simulation CTA
        Actor->>UI: Trigger simulated upgrade action
        UI-->>Actor: Open SCR-04 dialog step 1 disclosing concept simulation, zero charges, and zero card fields
        alt Cancel or dismiss dialog
            Actor->>UI: Close or press Escape
            UI-->>Actor: Return cleanly to SCR-03 with zero state change
        else Confirm simulation
            Actor->>UI: Confirm demo upgrade
            UI-->>Actor: Transition SCR-04 in place to step 2 confirming Free-tier quotas remain enforced
            Note over UI,S: persists nothing (ephemeral client dialog, zero billing call, zero plan mutation)
            alt Close for repeat walkthrough
                Actor->>UI: Close confirmation step
                UI-->>Actor: Return to SCR-03 ready for another demo run
            else Guest chooses free account
                Actor->>UI: Select Create free account
                UI-->>Actor: Navigate to registration and onboarding entry (SCR-05)
            else Signed-in actor chooses workspace
                Actor->>UI: Select Return to workspace
                UI-->>Actor: Navigate to active workspace (SCR-07)
            end
        end
    end
    Note over Actor,UI: Postcondition: Free-tier badge on SCR-06 and enforced quotas stay unchanged even after refresh
```

**Critical flow 1: Authenticated vs. guest public-page resolution (`US-01`, `US-03`, `AC-05`, `AC-06`)**

```mermaid
sequenceDiagram
    actor Visitor
    participant Proxy as Edge Proxy Guard
    participant Page as Web Public Page (SCR-01/02/03)
    participant Auth as Auth & Warehouse Facades
    participant DB as PostgreSQL 18

    Visitor->>Proxy: Open landing, overview, or pricing
    Proxy->>Page: Forward locale + route (no auth redirect on public routes)
    Page->>Auth: Check current session validity
    Auth->>DB: Read session row (if cookie present)
    alt Valid session on landing root, sign-in, or sign-up
        DB-->>Auth: Active session + last warehouse
        Auth-->>Page: Redirect target
        Page-->>Visitor: Redirect to active warehouse (SCR-07) or onboarding (SCR-05)
    else Valid session on pricing or overview
        DB-->>Auth: Active session
        Auth-->>Page: Session context
        Page-->>Visitor: Render public page with Return to workspace CTA (logo -> SCR-07 / SCR-05)
    else No cookie or expired/invalid cookie
        DB-->>Auth: No valid session
        Auth-->>Page: Unauthenticated
        Page-->>Visitor: Render guest public page cleanly (zero loop, zero error)
    end
```

### US-04: Cross-surface brand, locale, theme & font rendering (`AC-07`)

```mermaid
sequenceDiagram
    autonumber
    actor Actor as Public Visitor or Account Holder
    participant UI as <ui>
    participant S as <service>

    Note over Actor,UI: Precondition: Actor opens SCR-01..SCR-03, SCR-05, SCR-06, or SCR-07 (any of 9 roles)
    Actor->>UI: Navigate to product surface
    UI->>S: Request localized copy catalog, brand assets, and theme tokens
    S-->>UI: Return matched uk or en messages, Cyrillic font set, and Light/Dark semantic tokens
    Note over UI,S: persists nothing (static brand and localization assets only)
    alt Public surface (SCR-01, SCR-02, or SCR-03)
        UI-->>Actor: Render RackLoop wordmark, header/footer mark, Cyrillic fonts, and tabular figures
    else Operational or account chrome (SCR-05, SCR-06, or SCR-07)
        UI-->>Actor: Render RackLoop wordmark, static lightweight mark in header/sidebar, WCAG active-nav tokens, and tabular counters
    end
    opt Actor toggles locale (uk or en) or theme (Light or Dark)
        Actor->>UI: Select language or theme switch
        alt Preference update applies cleanly
            UI-->>Actor: Apply updated language copy and contrast-compliant tokens across active surface
        else Stored preference absent or font asset still loading
            UI-->>Actor: Fall back to uk default or reserved font metrics with readable contrast and zero layout shift
        end
    end
    Note over Actor,UI: Postcondition: Consistent RackLoop identity, readable contrast, and aligned tabular numbers across all surfaces
```

**Critical flow 2: Role-aware Command Palette navigation & role switch (`US-05`, `AC-08`–`AC-11`)**

```mermaid
sequenceDiagram
    actor Member as Account Holder
    participant Shell as WorkspaceShell (SCR-07)
    participant Palette as CommandPalette (SCR-08)
    participant Auth as Warehouse Facade
    participant DB as PostgreSQL 18

    Member->>Shell: Press physical KeyK shortcut or tap trigger
    alt Focus inside input / barcode scanner / combobox / other dialog
        Shell-->>Member: Ignore shortcut (scanner safe)
    else Mobile drawer open or normal trigger
        Shell->>Shell: Close mobile drawer if open
        Shell->>Palette: Open with activeRole + switchableRoles (in-memory registry)
        Member->>Palette: Type uk/en query or alias
        Palette-->>Member: Filter permitted entries <= 50 ms (0 network/DB calls)
        alt Select role switch
            Palette->>Shell: Invoke existing handleRoleSwitch
            Shell->>Shell: Clear client query cache
            Shell->>Auth: Persist active role switch
            Auth->>DB: Verify grant & update active role
            DB-->>Auth: Updated role + active work state
            Auth-->>Shell: Refreshed context
            Shell-->>Member: Refresh route, keep Active Task/Cart Banner & Auditor redaction
        else Select permitted route or quick action
            Palette-->>Shell: Navigate to route (no focus restore) OR apply theme/locale + close
        else Dismiss (Escape / repeat KeyK / backdrop)
            Palette-->>Shell: Close and restore focus to persistent header/menu trigger
        end
    end
```

### US-05: Direct restricted-route probe & role-switch guard (`AC-09`, `AC-10`)

```mermaid
sequenceDiagram
    autonumber
    actor Member as Account Holder
    participant UI as <ui>
    participant S as <service>
    participant D as <data-store>

    Note over Member,UI: Precondition: Single-role member or multi-role holder operates under a restricted active role inside SCR-07
    alt Member types restricted destination URL directly (bypassing SCR-08)
        Member->>UI: Request restricted warehouse route directly
        UI->>S: Request route with current session and active role
        S->>D: Verify warehouse membership and active role grant
        D-->>S: Return active role and allowed scope
        Note over S,D: persists nothing (authoritative read-only access check)
        alt Hard page-level restricted route (quarantine, analytics, or staff)
            S-->>UI: Deny access regardless of client navigation state
            UI-->>Member: Render access-denied view while preserving Active Task/Cart Banner
        else Shipped redacted read route while Inventory Auditor active
            S-->>UI: Return redacted view without expected stock, SKU lists, or mutation rights
            UI-->>Member: Preserve blind-count secrecy and block unauthorized mutations
        end
    else Member requests switch to an ungranted role
        Member->>UI: Trigger role switch from SCR-08 or header control
        UI->>S: Request role switch for active warehouse
        S->>D: Check granted roles for actor and warehouse
        D-->>S: Requested role not granted
        Note over S,D: persists nothing (switch rejected before write)
        S-->>UI: Return role-not-permitted error
        UI-->>Member: Retain prior active role, banner, and secrecy with plain error notice
    else Store failure during valid role switch
        Member->>UI: Trigger switch to an allowed role
        UI->>S: Request role switch for active warehouse
        S->>D: Attempt existing active-role update (no new table or column)
        D-->>S: Return store failure
        S-->>UI: Return temporary failure outcome
        UI-->>Member: Retain prior active role, Active Task/Cart Banner, and Auditor redaction with retry notice
    end
    Note over Member,UI: Postcondition: Server-side role isolation and blind-count secrecy remain intact across every failure path
```

### US-06: Localized missing-page & unexpected-error recovery (`AC-12`)

```mermaid
sequenceDiagram
    autonumber
    actor Actor as Public Visitor or Account Holder
    participant UI as <ui>
    participant S as <service>

    Note over Actor,UI: Precondition: Actor requests an unknown address, invalid locale, or encounters a runtime failure
    alt Unknown route inside valid locale (uk or en)
        Actor->>UI: Open missing path under valid locale
        UI->>S: Request route resolution
        S-->>UI: Resolve directly to localized not-found recovery (no redirect)
        UI-->>Actor: Render SCR-09 in matching uk or en copy with zero internal details
    else Invalid locale prefix
        Actor->>UI: Open path with unsupported locale prefix
        UI->>S: Request route resolution
        S-->>UI: Bypass locale redirect and resolve directly to standalone Ukrainian not-found
        UI-->>Actor: Render standalone Ukrainian SCR-09 with zero redirect chain and zero internals
    else Unexpected runtime failure inside locale layout
        Actor->>UI: Trigger screen load or action
        UI->>S: Request screen data or rendering
        S-->>UI: Fail unexpectedly (record opaque reference code internally if available)
        UI-->>Actor: Render localized SCR-10 (uk or en) with optional opaque code, Retry, and Return home
    else Root-shell failure outside locale layout
        Actor->>UI: Load application shell
        S-->>UI: Fail before locale context loads
        UI-->>Actor: Render standalone Ukrainian SCR-10 with optional opaque code, Retry, and Return home
    end
    Note over UI,S: persists nothing (zero extra session lookups or writes on recovery screens)
    alt Actor selects Retry (on SCR-10)
        Actor->>UI: Trigger Retry action
        UI->>S: Re-request active route
        S-->>UI: Return recovered screen or re-enter recovery
    else Actor selects Return home (on SCR-09 or SCR-10)
        Actor->>UI: Trigger Return home link to site root
        UI->>S: Request site root
        S-->>UI: Route guest to SCR-01 or valid signed-in member to SCR-07 via existing root redirect
    end
    Note over Actor,UI: Postcondition: Safe localized recovery with zero raw errors, stack traces, or internal IDs leaked
```

### US-07: Search crawler directives, sitemap & non-indexing (`AC-13`, non-UI)

```mermaid
sequenceDiagram
    autonumber
    participant C as <client>
    participant S as <service>

    Note over C,S: Precondition: External search crawler or link-preview bot inspects public or private routes (no UI surface)
    alt Request crawler rules
        C->>S: Request crawler rules and sitemap location
        S-->>C: Return rules blocking machine interfaces only so private routes stay readable for exclusion directives
    else Request public sitemap
        C->>S: Request public sitemap
        S-->>C: Return canonical uk and en public pages (landing, overview, pricing) with uk as default alternate and zero private paths
    else Request public page or social preview asset
        C->>S: Request public page metadata
        S-->>C: Return localized title, description, reciprocal language alternates, and static localized preview card
    else Request private, invitation, account, onboarding, or auth route
        C->>S: Request protected or token-bearing path
        S-->>C: Attach explicit non-indexing and no-follow directive headers and matching page metadata
        Note over C,S: Crawler observes exclusion directive and skips indexing workspace IDs or invitation tokens
    end
    Note over C,S: persists nothing (zero database queries or writes for crawler directives, sitemap, or static preview assets)
    Note over C,S: Postcondition: Public pages stay discoverable in uk and en while private and invite routes remain unindexed
```

**Runtime coverage check (§4 user stories & §5 acceptance criteria):**

| US | Mapped flow(s) | Status |
|---|---|---|
| US-01 | `US-01` (new), `Critical flow 1` (seeded) | Covered |
| US-02 | `US-02` (new) | Covered |
| US-03 | `Critical flow 1` (seeded) | Covered |
| US-04 | `US-04` (new) | Covered |
| US-05 | `Critical flow 2` (seeded), `US-05` guard (new) | Covered |
| US-06 | `US-06` (new) | Covered |
| US-07 | `US-07` (new, non-UI) | Covered |

| AC | Shown by | Branch / type |
|---|---|---|
| AC-01 | `US-01` (new) | Happy path (`SCR-01` header, mobile menu `opt`, workflow sections, footer, Sandbox handoff) |
| AC-02 | `US-01` (new) | `alt` (desktop `1024 px+` motion allowed vs. mobile/tablet/reduced motion static box) |
| AC-03 | `US-02` (new) | Happy path (10-row matrix, `SCR-06` `"View plans"` link without `"coming soon"`) |
| AC-03b | `US-01` (new) | `else` (`SCR-02` 5 core pillars, honest MVP exclusions, dual CTAs) |
| AC-04 | `US-02` (new) | `opt` + nested `alt`/`else` (`SCR-04` disclose → cancel vs. confirm, repeatable, zero plan mutation) |
| AC-05 | `Critical flow 1` (seeded) | `alt`/`else` (valid session redirect vs. open `SCR-02`/`SCR-03` with logo → `SCR-02`) |
| AC-06 | `Critical flow 1` (seeded) | `else` (expired/invalid cookie degrades cleanly to guest mode) |
| AC-07 | `US-04` (new) | `alt`/`else` + `opt` (wordmark, static chrome mark, Cyrillic fonts, WCAG tokens, tabular counters) |
| AC-08 | `Critical flow 2` (seeded) | Happy path (grouped in-memory filter `<= 50 ms`, quick actions, empty state, focus trap) |
| AC-09 | `Critical flow 2` (seeded) + `US-05` guard (new) | Active-role filtering + direct-URL server denial / ungranted-role rejection |
| AC-10 | `Critical flow 2` (seeded) + `US-05` guard (new) | Role switch cache clear, `Active Task/Cart Banner`, `Inventory Auditor` redaction, store-failure guard |
| AC-11 | `Critical flow 2` (seeded) | `alt`/`else` (`KeyK` ignore in scanner/input/dialog, drawer close, focus restore) |
| AC-12 | `US-06` (new) | 4-branch `alt`/`else` + recovery `alt` (`SCR-09` direct 404 incl. invalid locale, `SCR-10` locale/root errors) |
| AC-13 | `US-07` (new, non-UI) | 4-branch `alt`/`else` (crawler rules, public sitemap, static OG preview, `noindex, nofollow` private/invite) |
| AC-14 | N/A — non-runtime | Build/release-time `uk`/`en` translation parity, exact quota check, and D4 owner copy approval gate |

**Flags (no ADR auto-written):**
- **Async flows:** None — all 8 runtime flows are synchronous request/response or in-memory UI interactions (no webhooks, queues, retries, or dead-letter paths).
- **Schema / `data-model` impact:** Zero new entities, tables, columns, or indexes across all 8 flows (`persists nothing` on every new flow; `US-05` reuses the existing active-role update).
- **Participants note:** All 6 new blocks use strictly generic participants (`<client>`, `<ui>`, `<service>`, `<data-store>`). The 2 pre-existing seeded blocks (`Critical flow 1` and `Critical flow 2`) remain untouched per additive-only rules even though they retain concrete display labels (`PostgreSQL 18`, etc.) from `design`.
- **New ADR candidates:** None (`adr/0001`–`0005` already cover every runtime trade-off).

## 7. Deployment view

Reuses the existing single Vercel Free Next.js 16 deployment + Neon Free PostgreSQL 18 setup (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`). Zero new infrastructure, zero background workers, zero new database migrations. New environment configuration reuses existing `NEXT_PUBLIC_APP_URL` (with `VERCEL_PROJECT_PRODUCTION_URL` auto-fallback on Vercel and `http://localhost:3000` locally/CI). Static OpenGraph cards live under `public/og/` and are served directly by Vercel's static CDN.

**Monitoring:**
- Vercel runtime error logs capture server digest IDs emitted by `src/app/[locale]/error.tsx` and `src/app/global-error.tsx`.
- GitHub Actions CI runs `typecheck`, `lint`, `test:unit`, `test:integration`, `build`, and Playwright E2E (`desktop-chromium` + `mobile-chromium`).

**Scaling thresholds:**
- Static `public/og/*.png`, `robots.ts`, `sitemap.ts`, and in-memory `CommandPalette` add `0` DB load regardless of traffic.
- Dynamic `getSession()` on `/pricing` and `/features` stays negligible within portfolio/small-team traffic; if public marketing traffic ever exceeds Neon Free `100 CU-hrs/mo`, switch `/pricing` and `/features` to static rendering with a reserved-width client session check (noted in `ADR-0001`).

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Tokens & WCAG contrast | Tailwind v4 `@theme` + `.dark` in `src/app/globals.css`; new `--color-accent-text`, `--color-nav-active-surface`, `--color-nav-active-ink` guarantee `>= 4.5:1` on elevated & active-nav surfaces | `docs/design-system.md`, `ADR-0004` |
| Typography | `Manrope` (`--font-display`) + `Inter` (`--font-sans`) via `next/font/google` (`cyrillic` + `latin`), `tabular-nums` on all numeric tables/metrics | `src/app/[locale]/layout.tsx`, `ADR-0004` |
| Motion & reduced motion | Installed `motion` `^15.0.1` wrapped in `reducedMotion="user"`; continuous 3D box-loop animation only on landing hero `>= 1024 px`; static mark everywhere else | `src/shared/ui/rackloop-logo.tsx`, `ADR-0004` |
| Internationalisation | `next-intl` `4.x` (`uk` default, `en`, `localePrefix: "always"`, `localeDetection: false`); 100% key parity across `messages/uk.json` & `messages/en.json` incl. bilingual palette keywords; standalone `uk` copy helper for root `not-found.tsx` / `global-error.tsx` | `src/shared/i18n/`, `spec.md` `AC-14` |
| Authorization & blind-count secrecy | Single declarative RBAC registry filters `CommandPalette` strictly by `activeRole` (`inventory/ledger`: all except `inventory_auditor`; `inventory/putaway-rules`: `system_administrator \| warehouse_manager \| wms_operator \| picker`; `audit/adjustments` & `quarantine`: `warehouse_manager`; `audit/recounts`: `inventory_auditor \| warehouse_manager`; `analytics`: `system_administrator \| warehouse_manager`; `staff`: `system_administrator`; `settings`: all roles for `Leave Warehouse`). Existing shipped read/redaction guards on `audit/adjustments`, `inventory/ledger`, and `inventory/putaway-rules` remain unchanged (mutations and `inventory_auditor` redaction remain server-guarded; `quarantine`, `analytics`, and `staff` enforce hard page-level denials). Role switches reuse `switchActiveRoleAction` + `queryClient.clear()` + `ActiveCartBanner` | `src/modules/warehouses/domain/roles.ts`, `ADR-0002` |
| Error handling & recovery | `src/app/[locale]/error.tsx`, `src/app/[locale]/not-found.tsx`, `src/app/not-found.tsx`, `src/app/global-error.tsx`; display plain-language copy + optional opaque `error.digest` only — never `error.message` / stack / SQL | `ADR-0003`, `spec.md` `AC-12` |
| SEO & crawler exclusion | `NEXT_PUBLIC_APP_URL` → `VERCEL_PROJECT_PRODUCTION_URL` → `http://localhost:3000`; `robots.ts` disallows `/api/` only; `X-Robots-Tag: noindex, nofollow` + `meta noindex` on private/invite/auth paths; `sitemap.ts` lists public `uk`/`en` pages with `x-default -> /uk*`; static `public/og/rackloop-{uk,en}.png` | `src/shared/seo/`, `src/proxy.ts`, `ADR-0003`, `ADR-0005` |
| Caching | Zero `use cache` on authenticated or `warehouse_id`-scoped reads (`AGENTS.md`); public OG PNGs are immutable static assets | `AGENTS.md`, `ADR-0001` |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Serve public pages as hybrid SSR Server Components on a single web-frontend surface | Accepted | §4 |
| 0002 | Drive sidebar and in-memory command palette from one declarative RBAC navigation registry | Accepted | §4 |
| 0003 | Enforce non-indexing via X-Robots-Tag + meta noindex and serve direct 404 for invalid locales | Accepted | §4 |
| 0004 | Add WCAG-compliant active-nav/elevated Cobalt tokens and one SVG + Motion 15 RackLoop logo primitive | Accepted | §4, §8 |
| 0005 | Serve static bilingual OpenGraph PNG images instead of runtime ImageResponse generation | Accepted | §4, §7 |

ADR files live under `docs/features/landing-pricing-brand/adr/NNNN-<title>.md`.

## 10. Quality requirements

**QG-1. Visual fidelity, contrast & loading performance**
- **When:** Public pages (`/uk`, `/en`, `/uk/features`, `/en/features`, `/uk/pricing`, `/en/pricing`) and workspace shell load on desktop or mobile in Light or Dark theme.
- **Then:** LCP `<= 2.5 s` (desktop and mobile emulated 4G); CLS `<= 0.1` across `/uk`, `/en`, `/uk/features`, `/en/features`, `/uk/pricing`, `/en/pricing`, and workspace shell; WCAG 2.1 AA contrast `>= 4.5:1` for normal text and `>= 3:1` for large text and interactive boundaries (including Dark elevated cards and active navigation surfaces); touch targets `>= 44 px` height on `< 768px`; `100%` Ukrainian alphabet glyph coverage (`А–Я а–я І і Ї ї Є є Ґ ґ`) with `0` build warnings; GPU-composited transforms/opacity only with `0` continuous logo keyframes when `prefers-reduced-motion: reduce` is active or inside compact mobile/sidebar chrome.
- **How verify:** Lighthouse/Playwright performance trace, automated token contrast audit + `axe` check, mobile Chromium bounding-box test, `prefers-reduced-motion` Playwright check, and visual screenshot verification in `uk`.

**QG-2. Command palette responsiveness, RBAC & scanner safety**
- **When:** An authenticated `Account Holder` opens the workspace navigation command palette (`KeyK` shortcut or header/mobile trigger) and filters items or switches roles while working on `uk`/`en` keyboard layouts.
- **Then:** Client-side filter latency `<= 50 ms` with `0` network/database queries on open or filter; `100%` of palette items reflect strictly `activeRole`; focus is trapped and restored to the visible trigger on `Escape`; shortcuts inside inputs/barcode scanners/comboboxes/other dialogs are ignored; mobile drawer closes before opening the palette.
- **How verify:** Unit timing + RBAC matrix tests across all 9 roles, Playwright network listener asserting zero requests on palette open/filter, keyboard layout (`KeyK`) + focus-restore + `BarcodeScanInput` non-interference E2E tests.

**QG-3. SEO hygiene, privacy & recovery safety**
- **When:** Search crawlers or users hit public pages, private/invite URLs, invalid locales, or runtime error boundaries.
- **Then:** `100%` of public routes emit localized `<title>`, description, localized OpenGraph preview image (`1200 × 630` for `uk` and `en`), and reciprocal `hreflang` (`uk`, `en`, `x-default` → `/uk*`); `0` private/invite paths in sitemap; `100%` pass rate on updated smoke checks for `/` and `/en` (`RackLoop` heading) plus existing `/account` → `/en/pricing` contract; `0` raw error messages/stack traces/UUIDs exposed on recovery screens; `100%` `uk`/`en` key parity.
- **How verify:** Unit tests on `proxy-guard` / `sitemap` / `robots` / `messages` key parity, Playwright smoke + auth-shell + SEO metadata/header assertions (`desktop-chromium` + `mobile-chromium`).

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| Global font (`Manrope` + `Inter`) and `--color-accent` shift subtly alters text wrapping across shipped Steps 2–9 screens | Medium | Run full Playwright `desktop-chromium` + `mobile-chromium` suite and inspect key workspace screenshots after token rollout | Nazarii Lesniak |
| `src/proxy.ts` invalid-locale 404 pass-through could accidentally intercept dotted assets, `/api/*`, `sitemap.xml`, or `/robots.txt` | Medium | Isolate pure helper logic in `src/shared/i18n/proxy-guard.ts` with exhaustive unit tests covering valid locales, invalid locales, `/invite/[token]`, assets, and SEO routes | Tech Lead |
| Static `public/og/rackloop-{uk,en}.png` assets drift if marketing tagline changes later | Low | Regenerate both PNGs in one pass immediately after D4 copy sign-off before shipping | Nazarii Lesniak |
| Existing `docs/architecture-map.md` is stale (`reflects_commit: 645d1cb`) | Low | Run `/sdd:survey` after Step 10 ships to refresh the repo-wide architecture map | Tech Lead |
| Open decision: **Open Decision D4 (final verbatim `uk`/`en` copy approval)** | Open question | Resolve before `sdd:implement` UI copy task; default engineering-operational tone and 10-row honest quota matrix locked in `spec.md` (`AC-03`, `AC-14`) | Nazarii Lesniak |
| Open decision: **Footer contact & external links** | Open question | Resolve before `sdd:screens`; default GitHub repository link + internal navigation links only (no fabricated emails or dead links) | Nazarii Lesniak |

**Accepted debt (acceptable in v1, plan to fix later):**
- Standalone root `src/app/not-found.tsx` and `src/app/global-error.tsx` carry minimal static Ukrainian fallback copy duplicated from `messages/uk.json` because root boundaries sit outside `NextIntlClientProvider`.
- Simulated Paid (`$19.99/month`) upgrade stays ephemeral inside the dialog with zero DB persistence (`docs/idea-brief.md` §5, `spec.md` `AC-04`).

## 12. Glossary

Canonical domain roles and terms live in repo-root [CONTEXT.md](../../../CONTEXT.md) (`Public Visitor`, `Account Holder`, `Warehouse Owner`, `Custom Warehouse`, `Sandbox Warehouse`, `Seat`, `Bin`, `SKU`, `Role Switcher`, `Simulate Scan`, `Active Task/Cart Banner`, `Inventory Auditor`, and all 9 fixed operational roles). Feature-local architectural terms:

| Term | Meaning |
|---|---|
| `RackLoopLogo` | Shared SVG brand primitive rendering the static 3-box isometric mark across app chrome and the Motion 15 animated loop solely on desktop (`>= 1024 px`) hero with reduced-motion fallback. |
| Canonical Navigation Registry | Extended declarative definition in `src/modules/warehouses/domain/roles.ts` mapping top-level and nested routes to `allowedRoles`, message keys, and bilingual alias keys for both sidebar and Command Palette. |
| `PRIVATE_ROBOTS` | Shared non-indexing metadata configuration (`index: false, follow: false`) paired with `X-Robots-Tag: noindex, nofollow` headers from `src/proxy.ts` on private, invite, and auth paths. |
| `resolveSiteBaseUrl()` | Single helper returning canonical public origin from `NEXT_PUBLIC_APP_URL` → `https://${VERCEL_PROJECT_PRODUCTION_URL}` → `http://localhost:3000`. |
