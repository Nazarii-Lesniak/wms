---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
ticket: "Step 10 — landing-pricing-brand"
---

# 0003 — Enforce non-indexing via X-Robots-Tag + meta noindex and serve direct 404 for invalid locales

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Architect, Nazarii Lesniak

## Context

`src/shared/i18n/proxy-guard.ts:21-23` leaves `/invite/[token]` publicly reachable so invited staff can redeem tokens, while `/w/*`, `/account`, `/onboarding`, `/sign-in`, and `/sign-up` are private operational or auth surfaces. Currently the repository has no `robots.ts`, `sitemap.ts`, `not-found.tsx`, `error.tsx`, or `global-error.tsx`, and `src/proxy.ts` delegates unmatched paths directly to `next-intl` middleware (which redirects unknown first segments like `/fr/pricing` to `/uk/fr/pricing` instead of returning a direct 404).

## Decision drivers

- Prevent search-engine indexing of tenant workspace IDs and bearer invitation tokens (`spec.md` `AC-13`, §6.1).
- Return direct localized 404 recovery on invalid locale prefixes without redirect chains (`spec.md` `AC-12`).
- Keep `src/proxy.ts` free of DB imports and `drizzle-orm` (`biome.json:192-214`).
- Reuse the single canonical origin env var `NEXT_PUBLIC_APP_URL` already read by Better Auth (`src/modules/auth/infrastructure/better-auth.ts:33`) with `VERCEL_PROJECT_PRODUCTION_URL` and `http://localhost:3000` fallbacks.

## Considered options

1. **`X-Robots-Tag: noindex, nofollow` in `src/proxy.ts` + page-level `robots: PRIVATE_ROBOTS` metadata (`robots.ts` disallows `/api/` only) + explicit `isInvalidLocalePath()` pass-through to standalone Ukrainian `src/app/not-found.tsx` (plus `src/app/[locale]/[...rest]/page.tsx` for valid-locale 404s)** — Crawlers fetch headers/meta to honor `noindex` reliably (even if a private URL is linked externally); `sitemap.xml` lists only `/uk|/en` public routes with `x-default -> /uk*`; `/` and valid unprefixed app prefixes (`/pricing`, `/features`, `/sign-in`, `/sign-up`, `/account`, `/onboarding`, `/w/*`, `/invite/*`) continue to redirect to `/uk*`; invalid locale prefixes (e.g. `/fr/pricing`) bypass middleware redirect and render direct HTTP 404 via root `src/app/not-found.tsx` (which imports `./globals.css`), while unmatched paths inside valid locales hit `[locale]/[...rest]/page.tsx` → `[locale]/not-found.tsx`.
2. **Block private routes via `robots.txt Disallow` rules** — Saves minor crawler traffic, but prevents crawlers from reading `noindex` meta/headers, allowing externally linked `/invite/[token]` or `/w/[id]` URLs to appear as bare indexed entries.
3. **Current baseline: let `next-intl` middleware normalize unknown first segments (e.g. `/fr/pricing` → `/uk/fr/pricing`) before 404** — Requires zero custom proxy logic, but adds an extra redirect hop instead of returning HTTP 404 directly.

## Decision outcome

**Chosen:** Option 1. Pairing `X-Robots-Tag: noindex, nofollow` with page-level `meta noindex` while leaving `robots.txt` blocking only `/api/` follows search-engine best practice for excluding linked private URLs, and explicitly passing invalid locale prefixes straight to standalone `src/app/not-found.tsx` (alongside `src/app/global-error.tsx` owning its own `<html><body>`) delivers honest direct 404 recovery.

## Consequences

**Positive**
- Strongest crawl-exclusion guarantee for `/w/*`, `/invite/*`, `/account`, `/onboarding`, `/sign-in`, and `/sign-up`.
- Direct, redirect-free localized 404 recovery for invalid locales and standalone root fallback for shell failures.
- Single `resolveSiteBaseUrl()` helper reusing `NEXT_PUBLIC_APP_URL` avoids duplicating environment configuration.

**Negative**
- `src/proxy.ts` adds header-injection logic and invalid-locale detection that must be unit-tested carefully against static assets, `/api/*`, `/_next/*`, and `sitemap.xml`/`robots.txt`.
- Bare-root `src/app/not-found.tsx` and `src/app/global-error.tsx` cannot consume `NextIntlClientProvider`, so their standalone Ukrainian copy lives in a tiny static helper matching approved messages.

**Neutral**
- `src/app/[locale]/[...rest]/page.tsx` calls `notFound()` so `src/app/[locale]/not-found.tsx` renders full `uk`/`en` `next-intl` messages for unmatched paths inside valid locales; `notFound()` inside `LocaleLayout` (invalid locale) intentionally bubbles to root `src/app/not-found.tsx`, which imports `./globals.css` directly alongside `src/app/global-error.tsx`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0005-static-bilingual-opengraph-images]]
