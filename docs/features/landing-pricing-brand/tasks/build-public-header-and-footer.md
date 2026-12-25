---
id: T5
title: "Build PublicHeader (with mobile menu drawer) and PublicFooter shared primitives"
layer: "ui"
deps: ["T2", "T3", "T4"]
blocks: ["T7", "T8", "T12"]
acs: ["AC-01", "AC-05", "AC-07"]
files_hint: ["src/shared/ui/public-header.tsx", "src/shared/ui/public-footer.tsx"]
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Build PublicHeader (with mobile menu drawer) and PublicFooter shared primitives

## Place in the sequence

- **Blocked by:** T2, T3, T4 · **Blocks:** T7 (SCR-01 landing), T8 (SCR-02 & SCR-03), T12 (design-system registration) · **Wave:** 3 (runs in parallel with T9, T10, T11).
- **Lane:** Own lane (`src/shared/ui/public-header.tsx`, `src/shared/ui/public-footer.tsx`).

## Why (user story)

> **As a** Public Visitor
> **I want** to browse a bilingual (`uk` default, `en`) landing page and product overview featuring the `RackLoop` brand, animated 3D isometric box-loop mark, operational workflow walkthrough, key technical strengths, and uncluttered footer navigation
> **So that** I can immediately understand what the service solves on mobile or desktop and jump straight into launching an account or exploring the `Sandbox Warehouse`.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task builds the shared sticky public header (with `< 768 px` touch-safe mobile menu drawer) and uncluttered bilingual footer reused across `SCR-01`, `SCR-02`, and `SCR-03`.

## Inlined context

> `NEW: PublicHeader` — sticky top bar (`RackLoopLogo`, product overview link, pricing link, language switcher, theme switcher, sign-in + start-free for guests OR `Return to workspace` for signed-in users; logo links to `SCR-01` for guests and `SCR-02` for signed-in users; collapses below `768 px` into touch-safe drawer `>= 44 px`). `NEW: PublicFooter` — uncluttered bilingual footer (`Product`: Overview, Pricing; `Links`: GitHub repo + internal links only — no fabricated emails or dead URLs pending owner OQ). Reuses `RackLoopLogo`, `Button`, `@radix-ui/react-dialog`.
>
> — `screens.md §SCR-01, §SCR-02 & §New components, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) · [screens.md](../screens.md) · [design-system.md](../../../design-system.md) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. Auth state is passed from Server Component callers (`getSession()`).

## Acceptance criteria

### AC-01 — happy path

> **Given** a `Public Visitor` has no active session
> **When** the visitor opens the public landing page in the Ukrainian default locale or switches to the English locale
> **Then** the system displays the `RackLoop` sticky header (logo linking to the public landing page, product overview link, pricing link, language switcher, theme switcher, sign-in action, and start-free action on desktop; logo, language switcher, and menu toggle collapsing navigation, theme, sign-in, and start-free controls into a touch-safe mobile menu below tablet width), the hero with the 3D isometric box-loop mark, alternating operational-value and workflow-loop sections covering receiving, putaway, picking, packing, shipping, blind counting, and the resettable `Sandbox Warehouse` (whose call-to-action sends the visitor to standard account registration and existing one-click onboarding launch), and an uncluttered footer linking to service navigation, pricing, and project contacts in the selected language with zero leftover skeleton or generic "WMS" placeholder copy.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — cross-context

> **Given** an `Account Holder` holds an active valid session and visits the site root, the sign-in screen, or the sign-up screen
> **When** the request resolves
> **Then** the system redirects the `Account Holder` directly to their last active warehouse or the onboarding screen without showing guest landing or authentication forms; when the same `Account Holder` opens the public pricing page or the public product overview page, the system renders those pages normally with a primary action to return to their workspace, links the `RackLoop` header logo to the public product overview page (so clicking it never unexpectedly bounces them out of overview/pricing), and causes zero redirect loops.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — happy path

> **Given** a `Public Visitor` views any public page (landing, product overview, or pricing) or an `Account Holder` uses any workspace screen, authentication screen, onboarding screen, or account settings screen in either Ukrainian or English and switches between Light and Dark themes
> **When** headings, body copy, numeric stock tables, navigation links, and the brand mark render
> **Then** the system displays the `RackLoop` wordmark and static lightweight logo mark in workspace, authentication, onboarding, and account headers and sidebar, applies the Industrial Slate + Cobalt color tokens with readable contrast on elevated and active-navigation surfaces, renders Ukrainian Cyrillic headings and English text seamlessly in matching display and body fonts without mismatched system fallback glyphs, and keeps numeric counters aligned in tabular figures.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `src/shared/ui/public-header.tsx` reusing `RackLoopLogo` (`variant="static"`, `size="sm"`) and `Button`, with `locale`, `activePath`, and optional `workspaceHref` props.
- [ ] Implement locale switch preserving the current path (`/uk/pricing` ↔ `/en/pricing`, `/uk/features` ↔ `/en/features`, `/uk` ↔ `/en`) and `next-themes` Light/Dark switch.
- [ ] Implement `< 768 px` mobile menu drawer via `@radix-ui/react-dialog` with `min-h-11` (`>= 44 px`) controls matching `screens.md` `SCR-01 mobile-menu`.
- [ ] Route logo click to `/${locale}` for guests and `/${locale}/features` when `workspaceHref` is present (`AC-05`).
- [ ] Build `src/shared/ui/public-footer.tsx` with uncluttered bilingual links (`Product`: Overview, Pricing; `Links`: GitHub repository + internal links only — no fabricated emails or dead links).

## Edge cases

| Case | Behaviour |
|---|---|
| Signed-in user clicks logo on `/pricing` or `/features` | Navigates to `/${locale}/features`, never unexpectedly bouncing into workspace. |
| Mobile menu open while resizing/navigating | Closes cleanly on link selection or Escape. |
| Missing `workspaceHref` (guest or stale cookie) | Shows `Sign in` and `Start free` CTAs cleanly. |

## Definition of Done

- [ ] Component tests cover guest vs signed-in header CTAs, logo destination (`SCR-01` vs `SCR-02`), locale path preservation, and mobile menu drawer
- [ ] Every mobile header/menu/footer interactive target has `min-h-11` (`>= 44 px`)
- [ ] `pnpm typecheck` + `pnpm lint` clean
