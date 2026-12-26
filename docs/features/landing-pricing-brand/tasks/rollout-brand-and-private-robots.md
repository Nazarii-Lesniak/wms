---
id: T9
title: "Roll out RackLoop brand mark, honest plans link, and PRIVATE_ROBOTS on private routes"
layer: "ui"
deps: ["T1", "T2", "T3", "T4"]
blocks: ["T13"]
acs: ["AC-03", "AC-05", "AC-07", "AC-13"]
files_hint: ["src/shared/ui/auth-card.tsx", "src/modules/auth/presentation/account-settings-client.tsx", "src/app/[locale]/(auth)/sign-in/page.tsx", "src/app/[locale]/(auth)/sign-up/page.tsx", "src/app/[locale]/account/page.tsx", "src/app/[locale]/onboarding/page.tsx", "src/app/[locale]/invite/[token]/page.tsx", "src/app/[locale]/w/[warehouseId]/layout.tsx"]
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Roll out RackLoop brand mark, honest plans link, and PRIVATE_ROBOTS on private routes

## Place in the sequence

- **Blocked by:** T1, T2, T3, T4 · **Blocks:** T13 (verification suite) · **Wave:** 3 (parallel with T5, T10, T11).
- **Lane:** Own lane (`auth-card.tsx`, `account-settings-client.tsx`, private/auth/invite route metadata exports).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** consistent `RackLoop` branding, crisp Ukrainian and English typography with tabular numeric alignment, high-contrast Light and Dark themes, and a lightweight static logo mark inside mobile headers and the sidebar
> **So that** the entire operational interface feels cohesive, readable, and battery-friendly during long shifts on both phones and desktops.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task brings `SCR-05` (`AuthCard`), `SCR-06` (`AccountSettingsClient`), and all private/invite/auth metadata exports into full compliance with the `RackLoop` brand canon, honest `"View plans"` link, and `PRIVATE_ROBOTS` non-indexing policy.

## Inlined context

> `SCR-05` (`AuthCard`): replace hardcoded `"WMS"` with static `RackLoopLogo` (`32×32`) + `RackLoop` wordmark. `SCR-06` (`AccountSettingsClient`): add static `RackLoopLogo` header mark and replace `"coming soon"` pricing text with honest `"View plans"` link preserving `a[href="/en/pricing"]` (`tests/e2e/auth-warehouses-shell.spec.ts:102`). Export `robots: PRIVATE_ROBOTS` on `sign-in`, `sign-up`, `account`, `onboarding`, `invite/[token]`, and `w/[warehouseId]/layout`.
>
> — `screens.md §SCR-05/06 & sad.md §5, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) · [sad.md](../sad.md) · [ADR-0003](../adr/0003-proxy-noindex-headers-and-direct-invalid-locale-404.md) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. Metadata only (`PRIVATE_ROBOTS = { index: false, follow: false }`).

## Acceptance criteria

### AC-03 — happy path

> **Given** a `Public Visitor` or `Account Holder` opens the public pricing page from the landing page, footer, or account settings screen
> **When** the page renders in either Ukrainian or English
> **Then** the system displays an accessible two-tier, ten-row comparison matrix matching the real Free-tier (`$0/month`) quotas alongside Paid (`$19.99/month`) concept-simulation targets explicitly marked as concept / coming-soon: (1) owned `Custom Warehouse` count (`1` vs. up to `10`), (2) solo `Sandbox Warehouse` (`1`, one-click reset vs. `1`, one-click reset), (3) `Seat`s (up to `5` vs. up to `50`), (4) active `Bin`s (up to `100` vs. up to `2,000`), (5) `SKU`s (up to `200` vs. up to `5,000`), (6) nine fixed operational roles with `Role Switcher` (included vs. included), (7) bilingual interface with Light and Dark themes (included vs. included), (8) three-way barcode scanning with `Simulate Scan` (included vs. included), (9) label printing (standard templates vs. branded templates), and (10) analytics and support (core dashboards and self-service vs. report exports and priority support); all Paid-only expansions are labeled as concept, zero out-of-scope enterprise claims appear, and the account settings screen link no longer reads "coming soon".
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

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

### AC-13 — authorization

> **Given** an automated search-engine crawler or link-preview bot inspects the site
> **When** the crawler reads crawler directives, the public sitemap, or private routes (warehouse workspaces, invitation links, account settings, onboarding, sign-in, and sign-up)
> **Then** the sitemap lists only canonical bilingual public pages (landing, product overview, and pricing in Ukrainian and English) with reciprocal language alternates designating the Ukrainian pages as the default fallback, automated crawler blocking applies only to machine interfaces rather than hiding private pages from seeing non-indexing directives, and private workspace, invitation, account, onboarding, and authentication screens carry explicit non-indexing and no-follow directives so crawlers observe and honor exclusion without indexing tenant identifiers or bearer invitation tokens.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Update `src/shared/ui/auth-card.tsx` to render static `RackLoopLogo` (`32×32`, wordmark) instead of hardcoded `"WMS"`.
- [ ] Update `src/modules/auth/presentation/account-settings-client.tsx` to render static `RackLoopLogo` in the header and replace `"coming soon"` pricing label with honest `"View plans"` copy (keeping `href="/${locale}/pricing"`).
- [ ] Export `robots: PRIVATE_ROBOTS` (via `metadata` or `generateMetadata`) in `sign-in/page.tsx`, `sign-up/page.tsx`, `account/page.tsx`, `onboarding/page.tsx`, `invite/[token]/page.tsx`, and `w/[warehouseId]/layout.tsx`.

## Edge cases

| Case | Behaviour |
|---|---|
| Valid session visits `/uk/sign-in` or `/en/sign-up` | Existing server redirect sends user to workspace/onboarding (no form flash). |
| Crawler inspects `/en/invite/<token>` | Receives both `X-Robots-Tag: noindex, nofollow` (T1) and `<meta name="robots" content="noindex, nofollow">`. |

## Definition of Done

- [ ] Zero hardcoded `"WMS"` in `AuthCard` and zero `"coming soon"` pricing text on `SCR-06`
- [ ] Existing `a[href="/en/pricing"]` contract preserved on `/en/account`
- [ ] All 6 listed private/invite/auth routes export `robots: PRIVATE_ROBOTS`
- [ ] `pnpm typecheck` + `pnpm lint` clean
