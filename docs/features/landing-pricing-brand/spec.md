---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-28"
feature_size: "M"
---

# Spec — landing-pricing-brand

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Reference module / docs / channels used:** [docs/idea-brief.md](../../idea-brief.md), [docs/design-system.md](../../design-system.md), [docs/roadmap.md](../../roadmap.md), [docs/raw-draft.md](../../raw-draft.md), `src/modules/warehouses/domain/roles.ts`, `src/modules/warehouses/presentation/workspace-shell-client.tsx`, `messages/uk.json`, `messages/en.json`, `tests/e2e/smoke.spec.ts`, `tests/e2e/auth-warehouses-shell.spec.ts`.

## 1. Context

Technical evaluators, recruiters, and small manual-rack warehouse teams currently arrive at a minimal placeholder home screen labeled only with generic skeleton copy, a "coming soon" pricing link on the account screen, default system typography, and no localized recovery pages, public search-indexing boundaries, or workspace-wide navigation shortcut. With the full operational core now complete across Steps 1–9—multi-tenant warehouses with nine fixed operational roles, five-level bin topology, catalog and packaging conversions, zero-sum three-counter stock ledger, inbound receiving and putaway, outbound fulfillment, blind cycle counts, resettable solo Sandbox Warehouse, and management analytics—evaluators need a cohesive, trustworthy front door and branded workspace that accurately communicate what the service does without misrepresenting simulated billing or unbuilt capabilities.

This feature is the final planned step (Step 10) of the product roadmap, immediately following the completed core warehouse operations and the resolved D1 brand canon (`RackLoop`, Industrial Slate + Cobalt palette, Manrope + Inter full-Cyrillic typography, and the 3D isometric box-loop mark). It also closes the scope definition for Open Decision D4 (engineering-operational bilingual marketing copy structure, honest 10-row pricing matrix, and copy approval gate before implementation).

The committed approach delivers five coordinated, zero-schema-change upgrades: (1) a bilingual (`uk` default, `en`) public landing page at the root for unauthenticated visitors plus a dedicated public product overview page so signed-in evaluators can inspect product capabilities while root visits keep redirecting straight into the active workspace; (2) a publicly accessible pricing comparison page (`$0/month` Free with verified project quotas vs. `$19.99/month` Paid explicitly labeled as a preview-only concept simulation with zero payment fields, zero quota mutations, and an interactive demo confirmation dialog); (3) full rollout of the `RackLoop` brand canon—Industrial Slate + Cobalt Light/Dark tokens meeting accessibility contrast minimums, Manrope + Inter full-Cyrillic fonts, and a 3D isometric three-box loop mark (animated on desktop landing with reduced-motion fallback, static lightweight mark in mobile header and sidebar); (4) an instant, in-memory, role-aware workspace navigation command palette (`Ctrl+K` / `Cmd+K` plus header/mobile trigger) that strictly filters permitted routes, global quick actions, and role switches without issuing entity queries or interfering with barcode scanners; and (5) localized not-found and unexpected-error recovery pages plus baseline bilingual search-engine metadata that explicitly blocks indexing of private workspace, invitation, account, onboarding, and authentication surfaces.

Traceability: reuses owner-accepted constraints from `docs/idea-brief.md` (`§2`, `§5`, `§6`, `§7`), design canon decisions from `docs/design-system.md` (D1, updated from `Plus Jakarta Sans` to `Manrope` after verifying missing standard `cyrillic` subset in font metadata), raw-draft UX requirements (`docs/raw-draft.md` `§2`, `§3`, `§8.2`–`§8.5`), and a clean-context failure-mode critique covering routing/redirect loops, simulated-billing honesty, command-palette secrecy, scanner shortcut collisions, font/contrast regressions, private-route indexing leaks, and copy-gate enforcement.

## 2. Goals

- Present `RackLoop` clearly and honestly to both `Public Visitor` evaluators and returning warehouse teams through a bilingual, responsive landing page, product overview, and transparent Free vs. Paid pricing simulation with zero deceptive billing claims.
- Unify the entire product surface—from public pages and authentication through account settings and all nine-role workspace screens—under the `RackLoop` Industrial Slate + Cobalt brand canon, verified full-Cyrillic typography, WCAG-compliant Light/Dark contrast, and the reduced-motion-safe 3D isometric box-loop mark.
- Accelerate everyday mobile and desktop navigation inside a warehouse via a role-aware, zero-query command palette while preserving active-role permissions, blind-count secrecy, active-work banners, and barcode-scanner ergonomics.
- Protect product polish, privacy, and discoverability through localized recovery screens for missing pages or unexpected errors, bilingual search-engine metadata on public pages, and strict non-indexing on private operational and invitation surfaces.

## 3. Non-goals

- Real payment processing, credit-card entry, invoicing, tax compliance, webhooks, or persisted Paid-plan database flags — excluded because portfolio scope stays strictly within a zero-cost hosting ceiling and simulated upgrade UX (`docs/idea-brief.md` `§5`).
- Entity-level global search across `SKU`, `Bin`, `ASN`, `Outbound Order`, or `Partner` records inside the command palette — excluded to avoid extra database compute usage on free-tier infrastructure and prevent accidental blind-count exposure; record search stays contextual inside each module's filter bar.
- Changing the authenticated root redirect behavior — excluded so signed-in teams retain immediate entry to their active warehouse or onboarding screen (product overview remains reachable via its dedicated public page).
- Heavy three-dimensional canvas scenes, marketing video embeds, automated email capture / waitlist forms, blog/CMS engines, or multi-step legal/compliance centers — excluded to preserve fast loading, zero third-party costs, and focused solo scope.
- Shipping unapproved final marketing copy or changing actual Free-tier warehouse/seat/bin/SKU quotas — excluded under the owner copy-approval requirement (`docs/raw-draft.md` `§8.5`, D4) and confirmed zero-schema-change preview scope.

## 4. User stories

### US-01: Explore RackLoop as a Public Visitor
**As a** Public Visitor
**I want** to browse a bilingual (`uk` default, `en`) landing page and product overview featuring the `RackLoop` brand, animated 3D isometric box-loop mark, operational workflow walkthrough, key technical strengths, and uncluttered footer navigation
**So that** I can immediately understand what the service solves on mobile or desktop and jump straight into launching an account or exploring the `Sandbox Warehouse`.

### US-02: Compare Plans and Test Simulated Paid Upgrade
**As a** Public Visitor or Account Holder
**I want** to view a transparent comparison of Free (`$0/month` with real project quotas) vs. Paid (`$19.99/month` concept simulation) from the landing page, footer, or account settings, and click through an interactive demo upgrade dialog
**So that** I can evaluate the SaaS tier structure and upgrade flow honestly with zero real charges, zero payment-data requests, and zero false changes to my real Free-tier limits.

### US-03: Navigate Consistently as an Account Holder
**As an** Account Holder
**I want** root visits to continue taking me straight into my last warehouse or onboarding, while still being able to open the public pricing and product overview pages anytime without broken links or redirect loops
**So that** daily warehouse shifts start with zero friction and I can still inspect product details or plan comparisons whenever needed.

### US-04: Experience Unified RackLoop Brand Across Workspace
**As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** consistent `RackLoop` branding, crisp Ukrainian and English typography with tabular numeric alignment, high-contrast Light and Dark themes, and a lightweight static logo mark inside mobile headers and the sidebar
**So that** the entire operational interface feels cohesive, readable, and battery-friendly during long shifts on both phones and desktops.

### US-05: Jump Quickly via Role-Aware Command Palette
**As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** to open an instant navigation command palette via keyboard shortcut or header/mobile trigger to search and open permitted pages, switch language or theme, and switch among my allowed roles—without interfering with barcode scanning
**So that** I can navigate multi-module workflows faster while preserving strict role boundaries, blind-count secrecy, and active-work warnings.

### US-06: Recover Safely From Missing Pages and Unexpected Errors
**As a** Public Visitor or Account Holder
**I want** localized Ukrainian or English recovery screens for missing addresses and unexpected failures, with clear next-step navigation and zero technical internals exposed
**So that** I never hit a raw English crash screen, lose my way, or see sensitive system details.

### US-07: Discover Public Pages While Keeping Private Routes Hidden
**As a** Public Visitor
**I want** public pages to expose accurate bilingual titles, descriptions, social preview metadata, and alternate-language links, while private warehouse, invitation, account, and onboarding surfaces stay excluded from search-engine indexing
**So that** search previews represent `RackLoop` accurately without ever exposing tenant workspaces or bearer invitation tokens.

## 5. Acceptance criteria

### AC-01 (US-01) — happy path
**Given** a `Public Visitor` has no active session
**When** the visitor opens the public landing page in the Ukrainian default locale or switches to the English locale
**Then** the system displays the `RackLoop` sticky header (logo linking to the public landing page and smoothly scrolling to top if already on it and scrolled down, product overview link, pricing link, language switcher, theme switcher, sign-in action, and start-free action on desktop; logo, language switcher, and menu toggle collapsing navigation, theme, sign-in, and start-free controls into a touch-safe mobile menu below tablet width), the hero heading and 3D isometric box-loop mark (without an eyebrow badge block above the heading), alternating operational-value and workflow-loop sections covering receiving, putaway, picking, packing, shipping, blind counting, and the resettable `Sandbox Warehouse` (whose call-to-action sends the visitor to standard account registration and existing one-click onboarding launch), and an uncluttered footer with brand, product, and links columns (GitHub repository linking to `https://github.com/Nazarii-Lesniak/wms`) above a `"© 2026 RackLoop"` copyright bar in the selected language with zero leftover skeleton or generic "WMS" placeholder copy.

### AC-02 (US-01) — happy path
**Given** a `Public Visitor` opens the public landing page on a desktop viewport (`>= 1024 px`) without reduced-motion preference enabled
**When** the page finishes loading
**Then** the 3D isometric three-box loop logo animates smoothly inside a fixed reserved square (`250 × 250 px` on tablet and desktop, `200 × 200 px` on mobile, `32 × 32 px` for compact header and sidebar marks) with zero layout shift; when viewed on mobile or tablet viewports (`< 1024 px`) or when reduced motion is enabled, the system renders a static isometric three-box mark inside that same reserved breakpoint box.

### AC-03 (US-02) — happy path
**Given** a `Public Visitor` or `Account Holder` opens the public pricing page from the landing page, footer, or account settings screen
**When** the page renders in either Ukrainian or English
**Then** the system displays an accessible two-tier, ten-row comparison matrix matching the real Free-tier (`$0/month`) quotas alongside Paid (`$19.99/month`) concept-simulation targets explicitly marked as concept / coming-soon: (1) owned `Custom Warehouse` count (`1` vs. up to `10`), (2) solo `Sandbox Warehouse` (`1`, one-click reset vs. `1`, one-click reset), (3) `Seat`s (up to `5` vs. up to `50`), (4) active `Bin`s (up to `100` vs. up to `2,000`), (5) `SKU`s (up to `200` vs. up to `5,000`), (6) nine fixed operational roles with `Role Switcher` (included vs. included), (7) bilingual interface with Light and Dark themes (included vs. included), (8) three-way barcode scanning with `Simulate Scan` (included vs. included), (9) label printing (standard templates vs. branded templates), and (10) analytics and support (core dashboards and self-service vs. report exports and priority support); all Paid-only expansions are labeled as concept, zero out-of-scope enterprise claims appear, and the account settings screen link no longer reads "coming soon".

### AC-03b (US-01) — happy path
**Given** a `Public Visitor` or `Account Holder` opens the public product overview page in Ukrainian or English
**When** the page renders
**Then** the system displays the shared `RackLoop` header and footer, a concise introduction (without duplicating the landing hero), a structured breakdown of the five core product pillars (topology and catalog, zero-sum three-counter stock ledger, inbound and outbound operational loop, blind cycle counts and management analytics, and solo `Sandbox Warehouse` with nine roles), a concise honest summary of intentional MVP exclusions, and clear dual actions linking to the public pricing page and either account creation (for a `Public Visitor`) or return to workspace (for an `Account Holder`).

### AC-04 (US-02) — domain invariant
**Given** a `Public Visitor` or `Account Holder` views the Paid (`$19.99/month`) column on the public pricing page
**When** the actor selects the simulated upgrade action and confirms inside the dialog
**Then** the dialog clearly states that this is a portfolio concept simulation with zero real charges and zero payment fields, transitions to an in-dialog confirmation step explaining that real Free-tier quotas remain enforced, offers a contextual next action (create a free account for a `Public Visitor`, or return to workspace for an `Account Holder`) plus a close button that leaves the pricing page repeatable for another demo walkthrough, never requests card or billing personal data, and never flips the actor's real plan label in account settings or raises enforced Free-tier warehouse, `Seat`, `Bin`, or `SKU` quotas even after a page refresh.

### AC-05 (US-03) — cross-context
**Given** an `Account Holder` holds an active valid session and visits the site root, the sign-in screen, or the sign-up screen
**When** the request resolves
**Then** the system redirects the `Account Holder` directly to their last active warehouse or the onboarding screen without showing guest landing or authentication forms; when the same `Account Holder` opens the public pricing page or the public product overview page, the system renders those pages normally with a primary action to return to their workspace and zero redirect loops; clicking the `RackLoop` logo in `PublicHeader` or `WorkspaceShell` (desktop sidebar, mobile drawer, or mobile top bar) navigates authenticated users to their active warehouse overview (`/[locale]/w/[warehouseId]`, or `/[locale]/onboarding` if no warehouse exists yet) and guests to `/[locale]`, smoothly scrolling to the top (respecting `prefers-reduced-motion`) if already on that target page and scrolled down.

### AC-06 (US-03) — error
**Given** a `Public Visitor` carries an expired or invalid session cookie and visits the public landing page, public product overview page, or public pricing page
**When** the page resolves
**Then** the system treats the visitor as unauthenticated and renders the requested public page cleanly without throwing an error or entering a sign-in redirect loop.

### AC-07 (US-04) — happy path
**Given** a `Public Visitor` views any public page (landing, product overview, or pricing) or an `Account Holder` uses any workspace screen, authentication screen, onboarding screen, or account settings screen in either Ukrainian or English and switches between Light and Dark themes
**When** headings, body copy, numeric stock tables, navigation links, and the brand mark render
**Then** the system displays the `RackLoop` wordmark and static lightweight logo mark in workspace, authentication, onboarding, and account headers and sidebar, applies the Industrial Slate + Cobalt color tokens with readable contrast on elevated and active-navigation surfaces, renders Ukrainian Cyrillic headings and English text seamlessly in matching display and body fonts without mismatched system fallback glyphs, and keeps numeric counters aligned in tabular figures.

### AC-08 (US-05) — happy path
**Given** an authenticated `Account Holder` works inside a warehouse with any granted operational role
**When** the actor opens the workspace navigation command palette via the keyboard shortcut or the visible header/mobile trigger and views or filters entries using a Ukrainian or English query
**Then** the system immediately displays grouped entries (permitted navigation, quick actions, and allowed role switches) strictly filtered for the currently active role (including permitted sub-pages such as stock ledger, putaway rules, discrepancy adjustments, quarantine, analytics, staff, and warehouse settings—keeping warehouse settings reachable for every role solely to allow leaving a warehouse), matches substring queries across both the active-language label and short bilingual keyword aliases in memory with zero entity lookups, shows a concise empty state when nothing matches, preserves the current screen and active filters when switching language, exposes direct Light and Dark theme switches, leaves warehouse switching and `Sandbox Reset` to the existing header switcher and settings controls, and supports pointer or keyboard selection with focus trapped inside the dialog until closed via Escape, repeat shortcut press, backdrop tap, or selection.

### AC-09 (US-05) — authorization
**Given** an invited `Account Holder` holds only `Picker / Storekeeper` inside a `Custom Warehouse`, OR a `Warehouse Owner` / multi-role `Account Holder` currently operates under a restricted active role such as `Picker / Storekeeper` or `Inventory Auditor`
**When** the actor opens the workspace navigation command palette and searches for restricted screens or other roles
**Then** the system omits destinations outside the currently active role (such as quarantine dispositions, analytical dashboard, staff management, or audit adjustments — requiring an explicit role-switch item first even for multi-role holders), restricts role-switch actions strictly to roles actually granted to that actor (or all nine roles for the `Warehouse Owner` / `Sandbox Warehouse`), and enforces server-side access denial even if a restricted address is typed directly into the browser.

### AC-10 (US-05) — cross-context
**Given** an `Account Holder` holding multiple roles (such as a `Warehouse Owner` or multi-role member) currently has an in-progress picking task or non-empty transit cart, or is currently operating as `Inventory Auditor`
**When** the actor triggers a role switch through the workspace navigation command palette
**Then** the system runs the exact same role-switch flow as the header `Role Switcher`, clearing stale client-side query results, preserving and displaying the `Active Task/Cart Banner`, hiding expected stock balances, `SKU` lists, and variance hints whenever `Inventory Auditor` is active, and never displaying stock counts or entity labels inside command-palette results.

### AC-11 (US-05) — domain invariant
**Given** a `Receiver`, `Picker / Storekeeper`, or `Inventory Auditor` works on either the English or Ukrainian keyboard layout and has keyboard focus inside a barcode scan input, text field, dropdown, combobox, editable region, or another open dialog, or opens the palette from inside the mobile navigation drawer
**When** the physical shortcut key combination matching the command-palette trigger fires (working identically on Ukrainian and English keyboard layouts, and toggling closed if the command palette itself is already open) or the mobile trigger is tapped
**Then** the system ignores the shortcut while focused inside an input, barcode terminal, combobox, or another open dialog so scanned digits never trigger navigation, closes the mobile navigation drawer before opening the command palette so only one focus trap is active, restores keyboard focus to the persistent visible header trigger (or mobile menu button if the drawer is closed) when dismissed, and requires explicit item selection before navigating.

### AC-12 (US-06) — error
**Given** a `Public Visitor` or `Account Holder` navigates to a non-existent address (including an invalid locale prefix) or encounters an unexpected runtime failure (including a root-shell failure outside the locale layout)
**When** the system handles the failure
**Then** the system responds directly with a localized recovery screen without redirecting invalid locales first, renders Ukrainian or English copy (defaulting cleanly to standalone Ukrainian when no valid locale applies or inside root-level failure recovery), displays clear recovery actions (retry where applicable and return home — which routes authenticated actors back into their workspace with zero extra checks on the recovery page), optionally displays only a short opaque support reference code when available, and never displays raw error messages, stack traces, internal identifiers, or database details.

### AC-13 (US-07) — authorization
**Given** an automated search-engine crawler or link-preview bot inspects the site
**When** the crawler reads crawler directives, the public sitemap, or private routes (warehouse workspaces, invitation links, account settings, onboarding, sign-in, and sign-up)
**Then** the sitemap lists only canonical bilingual public pages (landing, product overview, and pricing in Ukrainian and English) with reciprocal language alternates designating the Ukrainian pages as the default fallback, automated crawler blocking applies only to machine interfaces rather than hiding private pages from seeing non-indexing directives, and private workspace, invitation, account, onboarding, and authentication screens carry explicit non-indexing and no-follow directives so crawlers observe and honor exclusion without indexing tenant identifiers or bearer invitation tokens.

### AC-14 (US-01) — domain invariant
**Given** the engineering-operational bilingual copy batch for `RackLoop` (landing sections, product overview, pricing matrix, command palette labels/keywords, and recovery screens) is prepared for release
**When** translation completeness and brand consistency are verified across Ukrainian and English
**Then** both languages have 100% key parity with zero untranslated placeholder strings, zero stale "coming soon" labels for the pricing page, zero claims of out-of-scope enterprise features (such as live billing, wave picking, nested LPN hierarchies, or EDI), and exact quota numbers matching the enforced Free-tier limits.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Public page initial Largest Contentful Paint (LCP) | `<= 2.5 s` (desktop and mobile emulated 4G) | Lighthouse / browser performance trace in CI verification |
| Cumulative Layout Shift (CLS) on font load and logo mount | `<= 0.1` across `/uk`, `/en`, `/uk/features`, `/en/features`, `/uk/pricing`, `/en/pricing`, and workspace shell | Playwright / Lighthouse layout-shift measurement |
| Command palette client-side filter latency | `<= 50 ms` for typing across all navigation and role items, `0` network/database queries on open or filter | Unit timing assertion + Playwright network listener verifying zero extra requests |
| Accessibility contrast ratio (Light & Dark themes) | WCAG 2.1 AA `>= 4.5:1` for normal text, `>= 3:1` for large text and interactive boundaries (including Dark elevated cards and active navigation surfaces) | Automated contrast audit script across semantic color token pairs + `axe` check |
| Touch target sizing on mobile (`< 768px`) | `>= 44 px` height on all header controls, pricing CTAs, footer links, command palette items, and recovery buttons | Playwright bounding-box check on mobile Chromium profile |
| Keyboard & screen-reader parity | 100% of pricing matrix cells use semantic table/row/column headers, comparison checkmarks pair icons with text labels, palette traps focus and restores trigger focus on `Escape` | Playwright keyboard walkthrough + accessibility audit |
| Animation & motion safety | GPU-composited transforms/opacity only; `0` continuous logo keyframes running when `prefers-reduced-motion: reduce` is active or inside compact mobile/sidebar chrome | Playwright reduced-motion media test + CSS inspection |
| Cyrillic typography integrity | 100% coverage of Ukrainian alphabet glyphs (`А–Я а–я І і Ї ї Є є Ґ ґ`) via verified font subsets with `0` build warnings or mixed-font fallback | Installed font subset check + visual screenshot check in `uk` locale |
| Public SEO metadata & sitemap hygiene | 100% of public routes emit localized `<title>`, description, localized OpenGraph preview image (`1200 × 630` for `uk` and `en`), and reciprocal `hreflang` (`uk`, `en`, `x-default` → `/uk*`); `0` private/invite paths in sitemap | Automated HTML metadata, image response, & XML sitemap assertion in Playwright / integration test |
| Existing E2E contract stability | 100% pass rate on updated smoke checks for `/` and `/en` (`RackLoop` heading) plus existing `/account` -> `/en/pricing` contract | Playwright CI suite (`desktop-chromium` + `mobile-chromium`) |

## 6.1 Security / privacy

- **Data classification:** Public on landing, product overview, pricing, sitemap, and robots directives; confidential/internal inside authenticated workspace navigation metadata.
- **Personal data touched:** None collected on public landing, product overview, pricing comparison, or simulated upgrade dialog (zero card details, zero waitlist emails, zero tracking pixels). Command palette runs strictly over in-memory navigation labels and the authenticated caller's already-loaded role context.
- **AuthZ/AuthN impact:** Public routes (`/uk`, `/en`, `/uk/pricing`, `/en/pricing`, `/uk/features`, `/en/features`) require no authentication and must never fail or loop on stale cookies. Command palette filtering is strictly a UX convenience layered on top of authoritative server-side role guards; role switches reuse the existing server-verified role-switch action scoped to the active `(Account Holder, warehouse)` pair.
- **Abuse cases:**
  - *Cross-tenant / unauthorized route probing via command palette or direct URL:* palette omits unauthorized entries and server guards deny/hide unauthorized warehouse resources regardless of client input.
  - *Blind-count secrecy leak via command palette or cached view:* palette contains zero entity names, stock totals, or adjustment counts, and role switches clear cached query data and preserve `Active Task/Cart Banner`.
  - *Search-engine indexing of invite bearer tokens or workspace IDs:* `robots.txt` disallows `/api/` only (never blocking crawlers from reading non-indexing instructions on private routes), while both `X-Robots-Tag: noindex, nofollow` response headers and page-level `robots: { index: false, follow: false }` metadata apply to `/w/*`, `/invite/*`, `/account`, `/onboarding`, `/sign-in`, and `/sign-up`; `hreflang` `x-default` points to the Ukrainian canonical URL (`/uk`, `/uk/pricing`, `/uk/features`).
  - *Misleading billing / phishing-like card capture on simulated Paid tier:* zero payment inputs, no external checkout redirect, explicit "Concept / Simulated Demo — no real charges" disclosure inside both the pricing card and confirmation dialog.
  - *Error-boundary information leakage:* unexpected-error recovery screens display only localized generic guidance and a safe reference/retry option, never raw exception messages, stack traces, SQL snippets, or internal UUIDs.
- **Security review:** Required — verifies no private routes/invite tokens enter `sitemap.xml` or indexed metadata, Dark/Light contrast & error-boundary redaction hold, and command-palette role switching preserves existing tenant and `Inventory Auditor` invariants.

## 7. Metrics / KPIs

- **Evaluator landing-to-start conversion (qualitative/funnel test):** baseline: `0` (skeleton placeholder only), target: evaluator completes `Landing -> Pricing (demo modal) -> Sign Up -> Sandbox Launch` in `<= 2 minutes` during smoke walkthrough within `14 days` of ship.
- **Bilingual copy & brand consistency:** baseline: leftover `"WMS"` / `"coming soon"` strings across `messages/*.json` and hardcoded English metadata, target: `0` stale placeholder strings and `100%` `uk`/`en` key parity verified by automated check at merge.
- **Accessibility & visual quality floor:** baseline: Dark-mode active-nav Cobalt contrast `2.57:1` (fail) and missing `cyrillic` subset risk on display font, target: `>= 4.5:1` text contrast across every Light/Dark token pair, `CLS <= 0.1`, and `0` critical/serious accessibility violations across public pages and command palette at ship.
- **Zero-cost compute footprint of new navigation & public surfaces:** baseline: `0` extra queries, target: `0` database queries added by command palette filtering and marketing content rendering (one existing read-only session validity check on `/pricing` and `/features` is permitted so signed-in headers show "Return to workspace" cleanly with `CLS = 0` and stale cookies degrade gracefully), verified in browser network check at ship.

## 8. Open questions

- [ ] **Open Decision D4 (final verbatim copy approval):** Review and approve the final Ukrainian (`uk`) and English (`en`) copy catalog batch (landing Hero/sections/workflow/footer, product overview, 10-row Free vs. Paid matrix, simulated upgrade dialog, command palette aliases, SEO descriptions, and 404/error recovery messages) before UI implementation. Default now: engineering-operational portfolio tone and honest 10-row quota matrix defined in this spec; exact strings drafted in `messages/uk.json` + `messages/en.json` for owner sign-off. — owner: Nazarii Lesniak, due: before `sdd:implement` UI copy task.
- [x] Footer contact & external links: Resolved (`2026-12-28`) — keep the 3-column upper section (Brand, Product, Links), point the GitHub repository link to `https://github.com/Nazarii-Lesniak/wms`, and keep only `"© 2026 RackLoop"` in the bottom copyright line. — owner: Nazarii Lesniak.
- [ ] Canonical public site origin for SEO metadata / sitemap / OpenGraph: Confirm the production domain (e.g. Vercel deployment URL or custom domain environment variable) used to generate absolute canonical, `hreflang`, and OpenGraph URLs. Default now: read from a configured public site URL environment variable with localhost fallback in local dev/CI. — owner: Nazarii Lesniak, due: before `sdd:design`.
