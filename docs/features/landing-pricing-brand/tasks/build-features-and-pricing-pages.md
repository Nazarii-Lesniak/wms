---
id: T8
title: "Build SCR-02 Product Overview and SCR-03 Pricing Matrix pages"
layer: "ui"
deps: ["T1", "T2", "T4", "T5", "T6"]
blocks: ["T13"]
acs: ["AC-03", "AC-03b", "AC-04", "AC-05", "AC-06", "AC-07", "AC-13"]
files_hint: ["src/app/[locale]/features/page.tsx", "src/app/[locale]/pricing/page.tsx"]
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T8 — Build SCR-02 Product Overview and SCR-03 Pricing Matrix pages

## Place in the sequence

- **Blocked by:** T1, T2, T4, T5, T6 · **Blocks:** T13 (verification suite) · **Wave:** 4 (parallel with T7 and T12).
- **Lane:** Own lane (`src/app/[locale]/features/page.tsx`, `src/app/[locale]/pricing/page.tsx`).

## Why (user story)

> **As a** Public Visitor or Account Holder
> **I want** to view a transparent comparison of Free (`$0/month` with real project quotas) vs. Paid (`$19.99/month` concept simulation) from the landing page, footer, or account settings screen, and click through an interactive demo upgrade dialog
> **So that** I can evaluate the SaaS tier structure and upgrade flow honestly with zero real charges, zero payment-data requests, and zero false changes to my real Free-tier limits.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task implements the two open public routes: `SCR-02` (`/features` — 5 pillars + honest MVP exclusions) and `SCR-03` (`/pricing` — accessible 10-row matrix backed by live Free-tier quota constants and `SCR-04` `SimulatedUpgradeDialog`).

## Inlined context

> `SCR-02` (`/[locale]/features`): shared `PublicHeader` + `PublicFooter`, concise intro (no landing hero duplicate), 5 core pillars (`Topology & Catalog`, `Zero-Sum 3-Counter Stock Ledger`, `Inbound & Outbound Loop`, `Blind Cycle Counts & Analytics`, `Solo Sandbox Warehouse & 9 Roles`), honest MVP exclusions, dual CTAs (`View pricing` + guest `Create free account` / signed-in `Return to workspace`).
>
> — `screens.md §SCR-02, abridged` · full text: [screens.md](../screens.md)

> `SCR-03` (`/[locale]/pricing`): semantic 10-row `<table>` (`<th>` row/col headers, `tabular-nums`, icon + text labels) driven by live domain constants (`FREE_TIER_QUOTAS`: `1` warehouse, `5` Seats; `TOPOLOGY_FREE_TIER_QUOTAS`: `100` Bins; `CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT`: `200` SKUs), Paid `$19.99/month` concept simulation targets marked with `StatusBadge`, wired to `SimulatedUpgradeDialog` (`SCR-04`).
>
> — `screens.md §SCR-03 & contracts/api-sync-report.md §Section A, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) · [screens.md](../screens.md) · [ADR-0001](../adr/0001-hybrid-ssr-public-pages-on-web-frontend.md) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes existing read-only facades & constants (`contracts/api-sync-report.md §Section A`):
- `getSession()` + `resolvePostLoginLanding()` (for `workspaceHref` CTA; never redirects away from `/features` or `/pricing`).
- `FREE_TIER_QUOTAS`, `TOPOLOGY_FREE_TIER_QUOTAS`, `CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT` (imported strictly via public module barrels `@/modules/*`).

## Acceptance criteria

### AC-03 — happy path

> **Given** a `Public Visitor` or `Account Holder` opens the public pricing page from the landing page, footer, or account settings screen
> **When** the page renders in either Ukrainian or English
> **Then** the system displays an accessible two-tier, ten-row comparison matrix matching the real Free-tier (`$0/month`) quotas alongside Paid (`$19.99/month`) concept-simulation targets explicitly marked as concept / coming-soon: (1) owned `Custom Warehouse` count (`1` vs. up to `10`), (2) solo `Sandbox Warehouse` (`1`, one-click reset vs. `1`, one-click reset), (3) `Seat`s (up to `5` vs. up to `50`), (4) active `Bin`s (up to `100` vs. up to `2,000`), (5) `SKU`s (up to `200` vs. up to `5,000`), (6) nine fixed operational roles with `Role Switcher` (included vs. included), (7) bilingual interface with Light and Dark themes (included vs. included), (8) three-way barcode scanning with `Simulate Scan` (included vs. included), (9) label printing (standard templates vs. branded templates), and (10) analytics and support (core dashboards and self-service vs. report exports and priority support); all Paid-only expansions are labeled as concept, zero out-of-scope enterprise claims appear, and the account settings screen link no longer reads "coming soon".
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-03b — happy path

> **Given** a `Public Visitor` or `Account Holder` opens the public product overview page in Ukrainian or English
> **When** the page renders
> **Then** the system displays the shared `RackLoop` header and footer, a concise introduction (without duplicating the landing hero), a structured breakdown of the five core product pillars (topology and catalog, zero-sum three-counter stock ledger, inbound and outbound operational loop, blind cycle counts and management analytics, and solo `Sandbox Warehouse` with nine roles), a concise honest summary of intentional MVP exclusions, and clear dual actions linking to the public pricing page and either account creation (for a `Public Visitor`) or return to workspace (for an `Account Holder`).
>
> — `spec.md §5, AC-03b, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — domain invariant

> **Given** a `Public Visitor` or `Account Holder` views the Paid (`$19.99/month`) column on the public pricing page
> **When** the actor selects the simulated upgrade action and confirms inside the dialog
> **Then** the dialog clearly states that this is a portfolio concept simulation with zero real charges and zero payment fields, transitions to an in-dialog confirmation step explaining that real Free-tier quotas remain enforced, offers a contextual next action (create a free account for a `Public Visitor`, or return to workspace for an `Account Holder`) plus a close button that leaves the pricing page repeatable for another demo walkthrough, never requests card or billing personal data, and never flips the actor's real plan label in account settings or raises enforced Free-tier warehouse, `Seat`, `Bin`, or `SKU` quotas even after a page refresh.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — cross-context

> **Given** an `Account Holder` holds an active valid session and visits the site root, the sign-in screen, or the sign-up screen
> **When** the request resolves
> **Then** the system redirects the `Account Holder` directly to their last active warehouse or the onboarding screen without showing guest landing or authentication forms; when the same `Account Holder` opens the public pricing page or the public product overview page, the system renders those pages normally with a primary action to return to their workspace, links the `RackLoop` header logo to the public product overview page (so clicking it never unexpectedly bounces them out of overview/pricing), and causes zero redirect loops.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-06 — error

> **Given** a `Public Visitor` carries an expired or invalid session cookie and visits the public landing page, public product overview page, or public pricing page
> **When** the page resolves
> **Then** the system treats the visitor as unauthenticated and renders the requested public page cleanly without throwing an error or entering a sign-in redirect loop.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — happy path

> **Given** a `Public Visitor` views any public page (landing, product overview, or pricing) or an `Account Holder` uses any workspace screen, authentication screen, onboarding screen, or account settings screen in either Ukrainian or English and switches between Light and Dark themes
> **When** headings, body copy, numeric stock tables, navigation links, and the brand mark render
> **Then** the system displays the `RackLoop` wordmark and static lightweight logo mark in workspace, authentication, onboarding, and account headers and sidebar, applies the Industrial Slate + Cobalt color tokens with readable contrast on elevated and active-navigation surfaces, renders Ukrainian Cyrillic headings and English text seamlessly in matching display and body fonts without mismatched system fallback glyphs, and keeps numeric counters aligned in tabular figures.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — authorization

> **Given** an automated search-engine crawler or link-preview bot inspects the site
> **When** the crawler reads crawler directives, the public sitemap, or private routes (warehouse workspaces, invitation links, account settings, onboarding, sign-in, and sign-up)
> **Then** the sitemap lists only canonical bilingual public pages (landing, product overview, and pricing in Ukrainian and English) with reciprocal language alternates designating the Ukrainian pages as the default fallback, automated crawler blocking applies only to machine interfaces rather than hiding private pages from seeing non-indexing directives, and private workspace, invitation, account, onboarding, and authentication screens carry explicit non-indexing and no-follow directives so crawlers observe and honor exclusion without indexing tenant identifiers or bearer invitation tokens.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Create `src/app/[locale]/features/page.tsx` (`force-dynamic`, `buildPublicPageMetadata()`), rendering `SCR-02` with guest vs signed-in header/CTAs (`workspaceHref`).
- [ ] Create/replace `src/app/[locale]/pricing/page.tsx` (`force-dynamic`, `buildPublicPageMetadata()`), reading live Free-tier quota constants from public module barrels (`@/modules/warehouses`, `@/modules/topology`, `@/modules/catalog` — re-export from barrels if needed without violating Biome boundaries).
- [ ] Render semantic 10-row comparison `<table>` with `scope="col"` / `scope="row"`, `tabular-nums`, paired icon + text labels, horizontally scrollable wrapper with sticky first column on `< 768 px`, and wire `SimulatedUpgradeDialog` (`SCR-04`).

## Edge cases

| Case | Behaviour |
|---|---|
| Signed-in user visits `/uk/pricing` or `/en/features` | Renders page normally (no redirect), shows `Return to workspace`, header logo links to `SCR-02`. |
| Expired cookie on `/pricing` or `/features` | Renders guest mode cleanly (`Start free` CTA), zero redirect loop. |
| Mobile `< 768 px` 10-row table | First column stays legible inside horizontal scroll container; CTAs are `>= 44 px`. |

## Definition of Done

- [ ] Both pages pass Biome layer rules (zero `@/modules/*/*` deep imports)
- [ ] All 10 matrix rows display verified live Free-tier numbers (`1`, `5`, `100`, `200`) and labeled Paid concept targets
- [ ] `SCR-04` opens, cancels, confirms, closes, and remains repeatable without modifying `/account` plan label
- [ ] `pnpm typecheck` + `pnpm lint` clean
