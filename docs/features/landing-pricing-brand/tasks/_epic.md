# Epic — landing-pricing-brand

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** [data-model.md](../data-model.md) · **API report:** [api-sync-report.md](../contracts/api-sync-report.md) · **Screens:** [screens.md](../screens.md) · **ADRs:** [adr/](../adr/)

## Goal

Deliver the final Step 10 front door and brand rollout for `RackLoop`: bilingual (`uk` default, `en`) public landing (`SCR-01`), product overview (`SCR-02`), honest 10-row Free vs. Paid (concept simulation) pricing matrix (`SCR-03`) with a two-step simulated upgrade dialog (`SCR-04`), full Industrial Slate + Cobalt Light/Dark WCAG-compliant brand canon (`Manrope` + `Inter`, static/animated `RackLoopLogo`), role-aware zero-query workspace `CommandPalette` (`SCR-08`), localized not-found/error recovery (`SCR-09`/`SCR-10`), and crawler-safe SEO metadata keeping private and invitation paths unindexed (`spec.md §2`).

## Scope

- **In:** `web-frontend` surface — `src/proxy.ts`, `src/shared/seo/`, `src/shared/i18n/proxy-guard.ts`, `src/shared/ui/`, `src/app/`, `src/modules/warehouses/{domain/roles.ts,presentation/workspace-shell-client.tsx}`, `src/modules/auth/presentation/account-settings-client.tsx`, `messages/{uk,en}.json`, `public/og/`, `docs/design-system.md`, and unit/Playwright E2E tests.
- **Out:** Real payment processing, credit-card entry, invoicing, persisted Paid plan flags, entity-level global search in `CommandPalette`, changing authenticated root redirect behavior, WebGL/3D canvas scenes, email capture/waitlist forms, CMS/blog, and any database schema migrations (`spec.md §3`).

## Task map

```mermaid
flowchart LR
    T1["T1 wiring: SEO & proxy"] --> T7["T7 ui: SCR-01 landing"]
    T1 --> T8["T8 ui: SCR-02 & SCR-03"]
    T1 --> T9["T9 ui: SCR-05/06 & PRIVATE_ROBOTS"]
    T1 --> T11["T11 ui: SCR-09 & SCR-10 recovery"]
    T2["T2 wiring: roles.ts & copy"] --> T5["T5 ui: PublicHeader & Footer"]
    T2 --> T6["T6 ui: Dialog & Palette"]
    T2 --> T7
    T2 --> T8
    T2 --> T9
    T2 --> T10["T10 ui: SCR-07 shell & Palette"]
    T2 --> T11
    T3["T3 ui: tokens & fonts"] --> T4["T4 ui: RackLoopLogo & OG PNGs"]
    T3 --> T5
    T3 --> T6
    T3 --> T9
    T3 --> T10
    T3 --> T11
    T4 --> T5
    T4 --> T7
    T4 --> T8
    T4 --> T9
    T4 --> T10
    T4 --> T11
    T4 --> T12["T12 docs: design-system.md"]
    T5 --> T7
    T5 --> T8
    T5 --> T12
    T6 --> T8
    T6 --> T10
    T6 --> T12
    T10 --> T12
    T7 --> T13["T13 tests: unit & E2E verification"]
    T8 --> T13
    T9 --> T13
    T10 --> T13
    T11 --> T13
    T12 --> T13
```

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | Add SEO helpers, crawler routes, and proxy noindex + direct invalid-locale 404 | wiring | — | `robots.ts`, `sitemap.ts`, `site-url.ts`, `metadata.ts`, `proxy-guard.ts`, and `proxy.ts` pass unit tests |
| T2 | Extend `roles.ts` RBAC navigation registry and prepare bilingual `messages/{uk,en}.json` copy | wiring | — | All 9 roles + `settings` + aliases mapped in `roles.ts`; `uk`/`en` reach 100% key parity (D4 gate) |
| T3 | Roll out WCAG-compliant Industrial Slate + Cobalt tokens, `Manrope`/`Inter` fonts, and base layout metadata | ui | — | Contrast tokens >= 4.5:1 across Light/Dark; `next/font/google` loads Cyrillic cleanly; `layout.tsx` free of public OG leak |
| T4 | Build `RackLoopLogo` (SVG + Motion 15) and commit static `public/og/rackloop-{uk,en}.png` | ui | T3 | Reserved square sizes, desktop-only motion with `reducedMotion="user"`, static `1200×630` PNGs verified |
| T5 | Build `PublicHeader` (with `< 768 px` mobile menu) and `PublicFooter` | ui | T2, T3, T4 | Sticky header, touch-safe mobile menu, guest/signed-in CTAs, logo routing (`SCR-01` vs `SCR-02`), uncluttered footer |
| T6 | Build `SimulatedUpgradeDialog` (`SCR-04`) and `CommandPalette` (`SCR-08`) | ui | T2, T3 | 2-step zero-charge demo dialog; in-memory `KeyK` palette (`<= 50 ms`, 0 queries, scanner-safe, focus trap/restore) |
| T7 | Build `SCR-01` Public Landing Page (`/[locale]/page.tsx`) | ui | T1, T2, T4, T5 | Auth redirect preserved; stale cookies degrade to guest; hero/workflow/Sandbox CTA + public SEO metadata |
| T8 | Build `SCR-02` Product Overview and `SCR-03` Pricing Matrix (`features` & `pricing`) | ui | T1, T2, T4, T5, T6 | 5 pillars + exclusions on `SCR-02`; 10-row matrix + `SCR-04` dialog on `SCR-03`; open to guests & signed-in users |
| T9 | Roll out brand mark, honest `"View plans"` link, and `PRIVATE_ROBOTS` across `SCR-05`, `SCR-06`, and private routes | ui | T1, T2, T3, T4 | `AuthCard` replaces `"WMS"`, `SCR-06` removes `"coming soon"`, all private/invite/auth routes export `PRIVATE_ROBOTS` |
| T10 | Upgrade `SCR-07` workspace shell with `RackLoopLogo`, WCAG active-nav tokens, drawer coordination, and `CommandPalette` | ui | T2, T3, T4, T6 | Single focus trap on mobile drawer → palette; `switchActiveRoleAction` + `queryClient.clear()` + Auditor redaction kept |
| T11 | Build `SCR-09` and `SCR-10` localized and standalone Ukrainian recovery screens | ui | T1, T2, T3, T4 | Valid-locale `[...rest]` 404, direct invalid-locale root 404, locale/root errors leaking zero internals |
| T12 | Register 5 new UI primitives in `docs/design-system.md` | docs | T4, T5, T6, T10 | `RackLoopLogo`, `PublicHeader`, `PublicFooter`, `SimulatedUpgradeDialog`, `CommandPalette` anchored with `file:line` |
| T13 | Update smoke/auth E2E specs and verify contrast, CLS, KeyK scanner safety, SEO, and recovery | tests | T7, T8, T9, T10, T11, T12 | All unit + Playwright `desktop-chromium`/`mobile-chromium` tests pass covering `AC-01`–`AC-14` |

## Risks / Hard rules

- **Zero DB migrations / zero new `/api/*` endpoints** (`data-model.md`, `api-sync-report.md`, `ADR-0001`).
- **Owner D4 copy gate** — final verbatim `uk`/`en` strings in `messages/{uk,en}.json` require owner approval (`spec.md §8`, `AC-14`) before shipping.
- **Footer external links OQ** — default to GitHub repository link + internal navigation links only until owner confirms otherwise (`spec.md §8`).
- **No `use cache` on authenticated or `warehouse_id`-scoped reads** (`AGENTS.md`).
- **Biome 2 layer boundaries** — `src/app/**` and `src/proxy.ts` never import `drizzle-orm`, `@/shared/db/*`, or `@/modules/*/*`.
- **WCAG 2.1 AA contrast `>= 4.5:1`** normal text / `>= 3:1` UI boundaries on both Light and Dark elevated/active-nav surfaces (`ADR-0004`).
- **No raw exception messages, stack traces, SQL, or UUIDs** on `SCR-09`/`SCR-10` (`AC-12`).
- **Static `public/og/rackloop-{uk,en}.png` regeneration** if tagline changes after D4 sign-off (`sad.md §11`).
