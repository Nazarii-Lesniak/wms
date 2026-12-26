---
id: T13
title: "Update smoke/auth E2E specs and verify contrast, CLS, KeyK safety, SEO, and recovery"
layer: "tests"
deps: ["T7", "T8", "T9", "T10", "T11", "T12"]
blocks: []
acs: ["AC-01", "AC-02", "AC-03", "AC-03b", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13", "AC-14"]
files_hint: ["tests/e2e/smoke.spec.ts", "tests/e2e/landing-pricing-brand.spec.ts", "src/shared/i18n/proxy-guard.test.ts"]
owner: "Tech Lead"
estimate: "M"
context_budget: "L"   # justified: final cross-AC verification task aggregating desktop/mobile E2E assertions across all 15 ACs
status: "done"
step: "COMMIT"
---

# T13 — Update smoke/auth E2E specs and verify contrast, CLS, KeyK safety, SEO, and recovery

## Place in the sequence

- **Blocked by:** T7, T8, T9, T10, T11, T12 · **Blocks:** None · **Wave:** 5 (final verification gate).
- **Lane:** Own lane (`tests/e2e/smoke.spec.ts`, `tests/e2e/landing-pricing-brand.spec.ts`, `src/shared/i18n/proxy-guard.test.ts`).

## Why (user story)

> **As a** Public Visitor
> **I want** to browse a bilingual (`uk` default, `en`) landing page and product overview featuring the `RackLoop` brand, animated 3D isometric box-loop mark, operational workflow walkthrough, key technical strengths, and uncluttered footer navigation
> **So that** I can immediately understand what the service solves on mobile or desktop and jump straight into launching an account or exploring the `Sandbox Warehouse`.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task updates existing E2E smoke assertions (`<h1>RackLoop</h1>`) and adds full unit + Playwright `desktop-chromium` and `mobile-chromium` verification across `AC-01`–`AC-14` (`QG-1`, `QG-2`, `QG-3`).

## Inlined context

> `QG-1`: LCP `<= 2.5 s`, CLS `<= 0.1`, WCAG 2.1 AA `>= 4.5:1` / `>= 3:1`, touch targets `>= 44 px` on `< 768 px`, full Ukrainian Cyrillic glyphs, `0` continuous keyframes when `prefers-reduced-motion: reduce` or `< 1024 px`. `QG-2`: palette filter `<= 50 ms`, `0` network/DB requests on open/filter, `activeRole` filtering, `KeyK` scanner safety, drawer-close focus restore. `QG-3`: public `<title>`, description, `1200×630` OG PNGs, `hreflang` (`x-default` → `/uk*`), `0` private/invite paths in sitemap, `X-Robots-Tag: noindex, nofollow`, direct invalid-locale 404, `0` leaked error internals, `100%` `uk`/`en` key parity.
>
> — `sad.md §10, QG-1–QG-3, abridged` · full text: [sad.md](../sad.md)

> Existing E2E contract: `tests/e2e/smoke.spec.ts:15,18` (`<h1>RackLoop</h1>`) and `tests/e2e/auth-warehouses-shell.spec.ts:102` (preserves `a[href="/en/pricing"]` from `/en/account`).
>
> — `sad.md §2, Conventions, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) · [sad.md](../sad.md) · [screens.md](../screens.md) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Verifies consumed/added HTTP responses using numeric `response.status` (never `response.statusText`, `AGENTS.md`):
- `GET /robots.txt` (`200`, `Disallow: /api/` only)
- `GET /sitemap.xml` (`200`, 6 public URLs, `x-default` → `/uk*`)
- `GET /og/rackloop-uk.png` & `/og/rackloop-en.png` (`200`, `1200×630`)
- `GET /uk/pricing`, `/en/features` (`200`, `X-Robots-Tag` absent)
- `GET /uk/account`, `/en/sign-in`, `/uk/invite/test-token` (`X-Robots-Tag: noindex, nofollow`)
- `GET /fr/pricing` (direct `404`, no redirect chain)

## Acceptance criteria

### AC-01 — happy path
> **Given** a `Public Visitor` has no active session **When** opening landing in `uk` or `en` **Then** renders sticky header, mobile menu `< 768 px`, hero, workflow sections, Sandbox CTA, and uncluttered footer with 0 placeholder `"WMS"` copy. — `spec.md §5, AC-01, abridged`

### AC-02 — happy path
> **Given** desktop `>= 1024 px` without reduced motion **When** landing loads **Then** 3D mark animates inside reserved square (`CLS <= 0.1`); static on `< 1024 px` or reduced motion. — `spec.md §5, AC-02, abridged`

### AC-03 — happy path
> **Given** visitor or account holder opens pricing **When** rendered in `uk` or `en` **Then** 10-row matrix matches real Free quotas (`1`, `5`, `100`, `200`) vs labeled Paid concept targets; account settings link drops `"coming soon"`. — `spec.md §5, AC-03, abridged`

### AC-03b — happy path
> **Given** visitor or account holder opens product overview **When** rendered **Then** shows shared header/footer, 5 core pillars, honest MVP exclusions, and dual CTAs. — `spec.md §5, AC-03b, abridged`

### AC-04 — domain invariant
> **Given** Paid column on pricing **When** confirming simulated upgrade dialog **Then** zero charges/cards, step-2 confirmation, repeatable Close, and Free quotas/account label stay unchanged after refresh. — `spec.md §5, AC-04, abridged`

### AC-05 — cross-context
> **Given** valid session **When** visiting `/`, sign-in, sign-up, pricing, or features **Then** root/auth redirect cleanly while pricing/features remain open (logo → `SCR-02`, `Return to workspace` CTA). — `spec.md §5, AC-05, abridged`

### AC-06 — error
> **Given** expired/invalid cookie **When** visiting public pages **Then** renders guest mode cleanly with 0 error or redirect loop. — `spec.md §5, AC-06, abridged`

### AC-07 — happy path
> **Given** Light/Dark + `uk`/`en` across public/auth/account/workspace **When** rendered **Then** static `RackLoop` mark, Cyrillic fonts, WCAG AA contrast, and `tabular-nums` hold. — `spec.md §5, AC-07, abridged`

### AC-08 — happy path
> **Given** authenticated member inside warehouse **When** opening `CommandPalette` **Then** shows grouped `activeRole` items + bilingual aliases in memory (`<= 50 ms`, `0` network calls), empty state, path-preserving locale switch, theme toggles, and focus trap. — `spec.md §5, AC-08, abridged`

### AC-09 — authorization
> **Given** restricted single-role or multi-role active role **When** searching restricted destinations **Then** omitted until switched; server guards still deny direct URL probes. — `spec.md §5, AC-09, abridged`

### AC-10 — cross-context
> **Given** active work or `Inventory Auditor` **When** switching roles via palette **Then** clears client cache, preserves `ActiveCartBanner`, keeps redaction, and exposes 0 entity data. — `spec.md §5, AC-10, abridged`

### AC-11 — domain invariant
> **Given** `uk`/`en` keyboard layout, focused input/scanner/dialog, or open mobile drawer **When** `KeyK` or mobile trigger fires **Then** ignored inside input/scanner/dialog, drawer closes first, focus restores on dismiss. — `spec.md §5, AC-11, abridged`

### AC-12 — error
> **Given** unknown path, invalid locale, or runtime error **When** handled **Then** direct localized/standalone `uk` recovery screen with optional opaque digest, Retry/Home, and 0 leaked internals. — `spec.md §5, AC-12, abridged`

### AC-13 — authorization
> **Given** crawler inspects `robots.txt`, `sitemap.xml`, public, or private/invite routes **When** fetched **Then** public sitemap only, `/api/` disallow only, and `X-Robots-Tag` + `meta noindex` on private/invite/auth routes. — `spec.md §5, AC-13, abridged`

### AC-14 — domain invariant
> **Given** `messages/{uk,en}.json` **When** checked **Then** 100% key parity, 0 stale `"coming soon"`, 0 out-of-scope enterprise claims, exact Free quotas. — `spec.md §5, AC-14, abridged`

## Checklist

- [ ] Extend `src/shared/i18n/proxy-guard.test.ts` with cases for invalid locales, unprefixed app routes, assets, SEO routes, and `X-Robots-Tag` matching.
- [ ] Update `tests/e2e/smoke.spec.ts` to assert `<h1>RackLoop</h1>` on `/` and `/en` (keeping `auth-warehouses-shell.spec.ts:102` green).
- [ ] Add `tests/e2e/landing-pricing-brand.spec.ts` covering `SCR-01`–`SCR-10`, reduced motion, `CLS <= 0.1`, mobile touch targets `>= 44 px`, `SCR-04` repeatability, `KeyK` scanner non-interference, `0` network calls on palette open/filter, direct `/fr/pricing` 404, `robots.txt`/`sitemap.xml`/OG PNG `1200×630`/`X-Robots-Tag`, and contrast audit.

## Edge cases

| Case | Behaviour |
|---|---|
| `response.statusText` empty on HTTP/2 | Assert numeric `response.status` strictly (`200`, `404`, etc.). |
| `/fr/pricing` redirect check | Assert `maxRedirects: 0` returns direct `404` status. |

## Definition of Done

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm build`, and Playwright `desktop-chromium` + `mobile-chromium` suites pass
- [ ] Zero unresolved failures across `AC-01`–`AC-14`
