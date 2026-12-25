---
id: T1
title: "Add SEO helpers, crawler routes, and proxy noindex + direct invalid-locale 404"
layer: "wiring"
deps: []
blocks: ["T7", "T8", "T9", "T11"]
acs: ["AC-12", "AC-13"]
files_hint: ["src/shared/seo/site-url.ts", "src/shared/seo/metadata.ts", "src/shared/i18n/proxy-guard.ts", "src/proxy.ts", "src/app/robots.ts", "src/app/sitemap.ts"]
owner: "Tech Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Add SEO helpers, crawler routes, and proxy noindex + direct invalid-locale 404

## Place in the sequence

- **Blocked by:** None · **Blocks:** T7 (SCR-01 landing), T8 (SCR-02 & SCR-03), T9 (SCR-05/06 & PRIVATE_ROBOTS), T11 (SCR-09 & SCR-10 recovery) · **Wave:** 1 (foundation, runs in parallel with T2 and T3).
- **Lane:** Own lane (`src/shared/seo/`, `src/shared/i18n/proxy-guard.ts`, `src/proxy.ts`, `src/app/robots.ts`, `src/app/sitemap.ts`).

## Why (user story)

> **As a** Public Visitor
> **I want** public pages to expose accurate bilingual titles, descriptions, social preview metadata, and alternate-language links, while private warehouse, invitation, account, and onboarding surfaces stay excluded from search-engine indexing
> **So that** search previews represent `RackLoop` accurately without ever exposing tenant workspaces or bearer invitation tokens.
>
> — `spec.md §4, US-07, verbatim` · full text: [spec.md](../spec.md)

This task implements the shared canonical URL resolver, public/private metadata helpers, `robots.ts`, `sitemap.ts`, `X-Robots-Tag: noindex, nofollow` proxy injection, and direct invalid-locale 404 pass-through (`US-06`, `US-07`).

## Inlined context

> `X-Robots-Tag: noindex, nofollow` in `src/proxy.ts` + page-level `robots: PRIVATE_ROBOTS` metadata (`robots.ts` disallows `/api/` only) + explicit `isInvalidLocalePath()` pass-through to standalone Ukrainian `src/app/not-found.tsx` (plus `src/app/[locale]/[...rest]/page.tsx` for valid-locale 404s)
>
> — `adr/0003-proxy-noindex-headers-and-direct-invalid-locale-404.md §Considered options, Option 1, verbatim` · full text: [ADR-0003](../adr/0003-proxy-noindex-headers-and-direct-invalid-locale-404.md)

> **Hard rule:** Reuse existing `NEXT_PUBLIC_APP_URL` (`.env.example:8`, `src/modules/auth/infrastructure/better-auth.ts:33`) with `https://${VERCEL_PROJECT_PRODUCTION_URL}` and `http://localhost:3000` fallbacks — no duplicate `NEXT_PUBLIC_SITE_URL` introduced.
>
> — `sad.md §2, Technical, verbatim` · full text: [sad.md](../sad.md)

> **Hard rule:** `src/app/**` and `src/proxy.ts` may not import `drizzle-orm`, `@/shared/db/*`, or `@/modules/*/*` (`biome.json:192-214`).
>
> — `sad.md §2, Technical, verbatim` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) · [sad.md](../sad.md) · [ADR-0003](../adr/0003-proxy-noindex-headers-and-direct-invalid-locale-404.md) · [api-sync-report.md](../contracts/api-sync-report.md) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumed/added framework metadata routes (0 DB queries):
- `GET /robots.txt` (`src/app/robots.ts`) — `Disallow: /api/` only + `Sitemap` pointer.
- `GET /sitemap.xml` (`src/app/sitemap.ts`) — 6 canonical public URLs (`/uk`, `/en`, `/uk/features`, `/en/features`, `/uk/pricing`, `/en/pricing`) with `hreflang` (`x-default` → `/uk*`); 0 private paths.
- `X-Robots-Tag: noindex, nofollow` header via `src/proxy.ts` on `/w/*`, `/invite/*`, `/account`, `/onboarding`, `/sign-in`, `/sign-up`.

— `contracts/api-sync-report.md §Section A, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

## Acceptance criteria

### AC-12 — error

> **Given** a `Public Visitor` or `Account Holder` navigates to a non-existent address (including an invalid locale prefix) or encounters an unexpected runtime failure (including a root-shell failure outside the locale layout)
> **When** the system handles the failure
> **Then** the system responds directly with a localized recovery screen without redirecting invalid locales first, renders Ukrainian or English copy (defaulting cleanly to standalone Ukrainian when no valid locale applies or inside root-level failure recovery), displays clear recovery actions (retry where applicable and return home — which routes authenticated actors back into their workspace with zero extra checks on the recovery page), optionally displays only a short opaque support reference code when available, and never displays raw error messages, stack traces, internal identifiers, or database details.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — authorization

> **Given** an automated search-engine crawler or link-preview bot inspects the site
> **When** the crawler reads crawler directives, the public sitemap, or private routes (warehouse workspaces, invitation links, account settings, onboarding, sign-in, and sign-up)
> **Then** the sitemap lists only canonical bilingual public pages (landing, product overview, and pricing in Ukrainian and English) with reciprocal language alternates designating the Ukrainian pages as the default fallback, automated crawler blocking applies only to machine interfaces rather than hiding private pages from seeing non-indexing directives, and private workspace, invitation, account, onboarding, and authentication screens carry explicit non-indexing and no-follow directives so crawlers observe and honor exclusion without indexing tenant identifiers or bearer invitation tokens.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Create `src/shared/seo/site-url.ts` exporting `resolveSiteBaseUrl()` (`NEXT_PUBLIC_APP_URL` → `https://${VERCEL_PROJECT_PRODUCTION_URL}` → `http://localhost:3000`, trailing slash stripped).
- [ ] Create `src/shared/seo/metadata.ts` exporting `PRIVATE_ROBOTS` (`{ index: false, follow: false }`) and `buildPublicPageMetadata()` (title, description, canonical, reciprocal `hreflang` with `x-default` → `/uk*`, OpenGraph `1200×630` pointing to `/og/rackloop-{locale}.png`).
- [ ] Extend `src/shared/i18n/proxy-guard.ts` with pure helpers `shouldNoIndexPath(pathname)` and `isInvalidLocalePath(pathname)` (explicitly allowing `/`, `/pricing`, `/features`, `/sign-in`, `/sign-up`, `/account`, `/onboarding`, `/w/*`, `/invite/*`, `/api/*`, `/_next/*`, `robots.txt`, `sitemap.xml`, and dotted assets).
- [ ] Update `src/proxy.ts` to attach `X-Robots-Tag: noindex, nofollow` when `shouldNoIndexPath()` matches and return `NextResponse.next()` (no redirect) when `isInvalidLocalePath()` matches so `src/app/not-found.tsx` returns HTTP 404 directly.
- [ ] Create `src/app/robots.ts` (`Disallow: /api/` only, sitemap URL via `resolveSiteBaseUrl()`).
- [ ] Create `src/app/sitemap.ts` (6 canonical URLs with `alternates.languages` including `x-default` → `/uk*`).

## Edge cases

| Case | Behaviour |
|---|---|
| Invalid locale prefix `/fr/pricing` | `isInvalidLocalePath` returns `true`; proxy passes straight through without 307/308 redirect to `/uk/fr/pricing`. |
| Unprefixed valid route `/pricing`, `/invite/abc` | Allowed through to `next-intl` redirect to `/uk/*`; `/invite/abc` still gets `X-Robots-Tag: noindex, nofollow`. |
| Static assets (`/*.png`, `/_next/*`, `/robots.txt`, `/sitemap.xml`) | Never flagged as invalid locale and never blocked. |
| Missing `NEXT_PUBLIC_APP_URL` in CI/local | Falls back to `https://${VERCEL_PROJECT_PRODUCTION_URL}` or `http://localhost:3000`. |

## Definition of Done

- [ ] Pure unit tests cover `resolveSiteBaseUrl()`, `buildPublicPageMetadata()`, `shouldNoIndexPath()`, `isInvalidLocalePath()`, `robots()`, and `sitemap()`
- [ ] `robots.ts` blocks `/api/` only; `sitemap.ts` has 0 private/invite paths and `x-default` → `/uk*`
- [ ] Every Hard Rule inlined above still holds (no DB/drizzle imports in `src/proxy.ts` or `src/app/**`)
- [ ] `pnpm typecheck` + `pnpm lint` clean
