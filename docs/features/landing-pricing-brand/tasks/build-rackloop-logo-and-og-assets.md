---
id: T4
title: "Build RackLoopLogo primitive and static bilingual OpenGraph PNG assets"
layer: "ui"
deps: ["T3"]
blocks: ["T5", "T7", "T8", "T9", "T10", "T11", "T12"]
acs: ["AC-02", "AC-07", "AC-13"]
files_hint: ["src/shared/ui/rackloop-logo.tsx", "public/og/rackloop-uk.png", "public/og/rackloop-en.png"]
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Build RackLoopLogo primitive and static bilingual OpenGraph PNG assets

## Place in the sequence

- **Blocked by:** T3 — Roll out WCAG-compliant brand tokens, Manrope/Inter fonts, and base layout metadata · **Blocks:** T5, T7, T8, T9, T10, T11, T12 · **Wave:** 2 (runs in parallel with T6).
- **Lane:** Own lane (`src/shared/ui/rackloop-logo.tsx`, `public/og/rackloop-{uk,en}.png`).

## Why (user story)

> **As a** Public Visitor
> **I want** to browse a bilingual (`uk` default, `en`) landing page and product overview featuring the `RackLoop` brand, animated 3D isometric box-loop mark, operational workflow walkthrough, key technical strengths, and uncluttered footer navigation
> **So that** I can immediately understand what the service solves on mobile or desktop and jump straight into launching an account or exploring the `Sandbox Warehouse`.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task delivers the shared `RackLoopLogo` primitive (pure SVG + already-installed `motion` `^15.0.1`) used across `SCR-01`–`SCR-07`, `SCR-09`, and `SCR-10`, plus the two static `1200×630` bilingual OpenGraph PNG cards.

## Inlined context

> Pure SVG/CSS + Motion `15.x` (`package.json:37`, no WebGL/Three.js) depicting three isometric 3D boxes in a continuous circular hoist → move → open/pack loop paired with the `RackLoop` wordmark, styled with Cobalt + Slate facet tokens; respects `prefers-reduced-motion` (renders a static isometric stack) and keeps continuous motion desktop-focused (`>= 1024 px`) with zero layout shift.
>
> — `docs/design-system.md §Brand identity, Animated logo concept, verbatim` · full text: [design-system.md](../../../design-system.md)

> Commit two pre-rendered static `1200 × 630` PNG assets (`public/og/rackloop-uk.png`, `public/og/rackloop-en.png`) referenced by `generateMetadata` per locale — Zero serverless invocation cost, guaranteed crisp Cyrillic typography, instant CDN delivery, and trivial Playwright verification (`200` + PNG dimensions).
>
> — `adr/0005-static-bilingual-opengraph-images.md §Considered options, Option 1, verbatim` · full text: [ADR-0005](../adr/0005-static-bilingual-opengraph-images.md)

> **Screens manifest:** `NEW: RackLoopLogo` — static `32×32` (headers/sidebar/auth/account/recovery), static `160×160` mobile / `200×200` tablet hero, animated `200×200` desktop hero (`>= 1024 px`, `reducedMotion="user"`).
>
> — `screens.md §SCR-01 & §New components, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read [ADR-0004](../adr/0004-semantic-wcag-brand-tokens-and-svg-motion-logo.md) · [ADR-0005](../adr/0005-static-bilingual-opengraph-images.md) · [screens.md](../screens.md) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Static assets served past `src/proxy.ts`: `GET /og/rackloop-uk.png`, `GET /og/rackloop-en.png` (`1200×630` PNG, 0 serverless/DB cost).

— `contracts/api-sync-report.md §Section A, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

## Acceptance criteria

### AC-02 — happy path

> **Given** a `Public Visitor` opens the public landing page on a desktop viewport (`>= 1024 px`) without reduced-motion preference enabled
> **When** the page finishes loading
> **Then** the 3D isometric three-box loop logo animates smoothly inside a fixed reserved square (`200 × 200 px` on tablet and desktop, `160 × 160 px` on mobile, `32 × 32 px` for compact header and sidebar marks) with zero layout shift; when viewed on mobile or tablet viewports (`< 1024 px`) or when reduced motion is enabled, the system renders a static isometric three-box mark inside that same reserved breakpoint box.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Build `src/shared/ui/rackloop-logo.tsx` supporting `variant="static" | "hero"`, `size="sm" (32×32) | "hero"`, and optional `showWordmark` (`Manrope` `RackLoop`).
- [ ] Wrap animated hero boxes in `<MotionConfig reducedMotion="user">` (from already-installed `motion` `^15.0.1`), activating continuous GPU-composited `transform`/`opacity` keyframes only when `(min-width: 1024px)` matches and reduced motion is off.
- [ ] Reserve exact fixed dimensions (`h-[160px] w-[160px] md:h-[200px] md:w-[200px]` for hero, `h-8 w-8` for compact mark) for `CLS = 0`.
- [ ] Generate and commit `public/og/rackloop-uk.png` and `public/og/rackloop-en.png` (`1200×630 px`, Industrial Slate + Cobalt card, crisp Cyrillic `uk` / `en` copy).

## Edge cases

| Case | Behaviour |
|---|---|
| `prefers-reduced-motion: reduce` on desktop | Renders static 3-box isometric stack inside `200×200` box with 0 running continuous keyframes. |
| Mobile/tablet `< 1024 px` | Renders static mark (`160×160` mobile, `200×200` tablet) with 0 continuous keyframes. |
| High-DPI / Dark theme | Uses semantic Cobalt + Slate facet tokens staying crisp in both Light and Dark themes. |

## Definition of Done

- [ ] Component test confirms `RackLoopLogo` renders static mark for compact/mobile/reduced-motion variants and reserved dimensions
- [ ] `public/og/rackloop-uk.png` and `public/og/rackloop-en.png` verified valid PNGs at exactly `1200×630` pixels
- [ ] Zero new npm packages added (reuses `motion` `^15.0.1`)
- [ ] `pnpm typecheck` + `pnpm lint` clean
