---
id: T7
title: "Build SCR-01 Public Landing Page with auth redirect and public SEO metadata"
layer: "ui"
deps: ["T1", "T2", "T4", "T5"]
blocks: ["T13"]
acs: ["AC-01", "AC-02", "AC-05", "AC-06", "AC-07", "AC-13"]
files_hint: ["src/app/[locale]/page.tsx"]
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Build SCR-01 Public Landing Page with auth redirect and public SEO metadata

## Place in the sequence

- **Blocked by:** T1, T2, T4, T5 · **Blocks:** T13 (verification suite) · **Wave:** 4 (parallel with T8 and T12).
- **Lane:** Own lane (`src/app/[locale]/page.tsx`).

## Why (user story)

> **As a** Public Visitor
> **I want** to browse a bilingual (`uk` default, `en`) landing page and product overview featuring the `RackLoop` brand, animated 3D isometric box-loop mark, operational workflow walkthrough, key technical strengths, and uncluttered footer navigation
> **So that** I can immediately understand what the service solves on mobile or desktop and jump straight into launching an account or exploring the `Sandbox Warehouse`.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task replaces the minimal skeleton home page with the full `RackLoop` `SCR-01` SSR landing page while preserving authenticated root redirects and safe stale-cookie degradation.

## Inlined context

> `SCR-01` (`/uk` default, `/en`): Server Component calling read-only `getSession()` (never `use cache`). Valid session → `resolvePostLoginLanding()` redirect to `/[locale]/w/[warehouseId]` or `/[locale]/onboarding`. No session or expired/invalid cookie → render `PublicHeader`, hero with `RackLoopLogo` (`variant="hero"`), alternating operational-value & workflow-loop sections (receiving → putaway → picking → packing → shipping, blind cycle counts & zero-sum 3-counter ledger, 9 roles + resettable solo Sandbox CTA → standard sign-up), and `PublicFooter`.
>
> — `screens.md §SCR-01 & sad.md §6, Critical flow 1, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Never use `use cache` on authenticated or `warehouse_id`-scoped reads (`AGENTS.md`); keep `<h1>` as `RackLoop` (`tests/e2e/smoke.spec.ts` updated in T13).
>
> — `sad.md §2 & §8, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) · [screens.md](../screens.md) · [ADR-0001](../adr/0001-hybrid-ssr-public-pages-on-web-frontend.md) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes existing read-only facades (`contracts/api-sync-report.md §Section A`):
- `getSession()` (`src/modules/auth/service.ts`) — returns `null` cleanly for expired/invalid cookies.
- `resolvePostLoginLanding(userId, lastVisitedWarehouseId)` (`src/modules/warehouses/service.ts`).

## Acceptance criteria

### AC-01 — happy path

> **Given** a `Public Visitor` has no active session
> **When** the visitor opens the public landing page in the Ukrainian default locale or switches to the English locale
> **Then** the system displays the `RackLoop` sticky header (logo linking to the public landing page, product overview link, pricing link, language switcher, theme switcher, sign-in action, and start-free action on desktop; logo, language switcher, and menu toggle collapsing navigation, theme, sign-in, and start-free controls into a touch-safe mobile menu below tablet width), the hero with the 3D isometric box-loop mark, alternating operational-value and workflow-loop sections covering receiving, putaway, picking, packing, shipping, blind counting, and the resettable `Sandbox Warehouse` (whose call-to-action sends the visitor to standard account registration and existing one-click onboarding launch), and an uncluttered footer linking to service navigation, pricing, and project contacts in the selected language with zero leftover skeleton or generic "WMS" placeholder copy.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — happy path

> **Given** a `Public Visitor` opens the public landing page on a desktop viewport (`>= 1024 px`) without reduced-motion preference enabled
> **When** the page finishes loading
> **Then** the 3D isometric three-box loop logo animates smoothly inside a fixed reserved square (`200 × 200 px` on tablet and desktop, `160 × 160 px` on mobile, `32 × 32 px` for compact header and sidebar marks) with zero layout shift; when viewed on mobile or tablet viewports (`< 1024 px`) or when reduced motion is enabled, the system renders a static isometric three-box mark inside that same reserved breakpoint box.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Mark `src/app/[locale]/page.tsx` `export const dynamic = "force-dynamic";` (no `use cache` on auth-aware root).
- [ ] Export `generateMetadata()` using `buildPublicPageMetadata()` from `src/shared/seo/metadata.ts` (localized `<title>`, description, `hreflang` with `x-default` → `/uk`, OG `/og/rackloop-{locale}.png`).
- [ ] Check `getSession()` — if valid session, redirect via `resolvePostLoginLanding()` to `/${locale}/w/${warehouseId}` or `/${locale}/onboarding`.
- [ ] Render `SCR-01` guest view composing `PublicHeader`, `RackLoopLogo` (`variant="hero"`), `StatusBadge`, `Button`, workflow/value sections, Sandbox CTA (`/${locale}/sign-up`), and `PublicFooter` with zero leftover skeleton or `"WMS"` copy.

## Edge cases

| Case | Behaviour |
|---|---|
| Expired/invalid session cookie | `getSession()` returns `null`; renders guest `SCR-01` cleanly with zero error or redirect loop. |
| Valid session with zero warehouses | Redirects to `/${locale}/onboarding`. |
| Mobile viewport (`< 768 px`) | Static `160×160` mark, stacked CTAs (`min-h-11`), zero horizontal overflow. |

## Definition of Done

- [ ] Renders full `SCR-01` in `uk` and `en` with `<h1>RackLoop</h1>` and zero leftover placeholder strings
- [ ] `generateMetadata` emits canonical, `hreflang` (`x-default` → `/uk`), and `/og/rackloop-{locale}.png`
- [ ] Auth redirect & stale-cookie guest degradation verified
- [ ] `pnpm typecheck` + `pnpm lint` clean
