---
slug: landing-pricing-brand
date: 2026-12-28
triage: spec-bug
acs: [AC-01, AC-02, AC-05]
commit: f14992e
recurrence_of: none
---

# Fix: Logo navigation with smooth scroll-to-top, footer copyright & GitHub URL, hero badge removal, and 1.25x hero logo scaling

## Symptom

1. Clicking the `RackLoop` logo in `PublicHeader` as an authenticated user navigated to `/[locale]/features` instead of the active warehouse overview (`/[locale]/w/[warehouseId]`), the `WorkspaceShell` logo was non-interactive, and clicking the logo while already on the target page and scrolled down did not smoothly scroll to top.
2. `PublicFooter` rendered a verbose portfolio copyright string (`RackLoop · $0 Vercel + Neon PostgreSQL 18 ...`) instead of `"© 2026 RackLoop"`, and linked GitHub to generic `https://github.com` instead of `https://github.com/Nazarii-Lesniak/wms`.
3. The landing hero (`src/app/[locale]/page.tsx`) rendered an unwanted eyebrow badge block (`landing.heroBadge`: `"9 операційних ролей · Нульова розбіжність журналу"`).
4. The hero animated box-loop logo reserved `200×200` on desktop (`160×160` on mobile) instead of 1.25× scaled `250×250` on desktop (`200×200` on mobile) with zero CLS.

Scope: all guests and authenticated users across landing, product overview, pricing, and workspace pages since the initial `landing-pricing-brand` release.

## Root cause

- `docs/features/landing-pricing-brand/spec.md` AC-02 and AC-05 originally specified `200×200` / `160×160` hero dimensions and `/features` as the signed-in `PublicHeader` logo target, while `WorkspaceShellClient` (`src/modules/warehouses/presentation/workspace-shell-client.tsx`) rendered `<RackLoopLogo>` without a `<Link>` wrapper or same-page scroll-to-top handler.
- `src/shared/ui/public-footer.tsx:68` still had the placeholder `https://github.com` URL while §8 Open Question #2 remained open, and `messages/{uk,en}.json` held the verbose copyright copy and `landing.heroBadge`.

## The pinning test

Unit tests (GOOD RED verified before code edits):

- `src/shared/ui/public-header.test.ts` — `routes logo to landing for guests and warehouse overview for signed-in users` and `links PublicFooter GitHub to Nazarii-Lesniak/wms and keeps only © 2026 RackLoop copyright` failed against old `/uk/features`, `https://github.com`, verbose copyright, and defined `landing.heroBadge`.
- `src/shared/ui/rackloop-logo.test.ts` — `reserves fixed 32x32 compact and 200x200 / 250x250 hero squares` failed because `getLogoBoxClassName("hero")` returned `h-[160px] w-[160px] ... md:h-[200px] md:w-[200px]`; plus unit coverage added for `isSameLogoTargetPath` and `handleLogoLinkClick` (smooth scroll to top, modifier-key bypass, reduced-motion safety).
- `src/app/[locale]/page.test.ts` — `does not render the removed landing.heroBadge block` failed with:
  `AssertionError: expected 'import type { Metadata, Route } from …' not to contain 'landing.heroBadge'`
- `src/modules/warehouses/presentation/workspace-shell-client.test.ts` — failed at line 36:
  `expect(shellClient).toContain("handleLogoLinkClick")`
- `tests/e2e/landing-pricing-brand.spec.ts` — updated hero bounding box assertions (`250×250` desktop / `200×200` mobile), removed badge assertion, footer copyright + GitHub URL assertions, and authenticated `PublicHeader` logo link assertion (`header a[href="${warehousePath}"]`).

## Spec patch

Owner-confirmed `docs/features/landing-pricing-brand/spec.md` updates:

- **AC-01**: Clarified hero without eyebrow badge block, uncluttered 3-column footer with GitHub link `https://github.com/Nazarii-Lesniak/wms`, and `"© 2026 RackLoop"` copyright bar.
- **AC-02**: Before `200 × 200 px` tablet/desktop and `160 × 160 px` mobile → After `250 × 250 px` tablet/desktop and `200 × 200 px` mobile (zero CLS).
- **AC-05**: Before signed-in `PublicHeader` logo linked to `/features` → After `PublicHeader` and `WorkspaceShell` logos navigate authenticated users to `/[locale]/w/[warehouseId]` (or `/[locale]/onboarding`) and guests to `/[locale]`, smoothly scrolling to top when already on that target page and scrolled down.
- **§8 Open questions**: Marked Footer contact & external links resolved.

## Follow-ups

- None.
