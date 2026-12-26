---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
ticket: "Step 10 — landing-pricing-brand"
---

# 0001 — Serve public pages as hybrid SSR Server Components on a single web-frontend surface

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Architect, Nazarii Lesniak

## Context

`landing-pricing-brand` introduces public landing (`/[locale]`), product overview (`/[locale]/features`), and pricing (`/[locale]/pricing`) pages alongside client interactivity (mobile menu drawer, two-step simulated upgrade dialog, theme switch, 3D logo animation, and workspace command palette) without adding any database table or backend API endpoint. `AC-05` and `AC-06` require signed-in visitors on `/pricing` and `/features` to see a `"Return to workspace"` action with zero layout shift while expired cookies degrade silently to guest mode.

## Decision drivers

- Zero new schema migrations and zero new backend API endpoints (`docs/features/landing-pricing-brand/spec.md` §1, §3).
- `CLS <= 0.1` and `LCP <= 2.5 s` across public pages (`spec.md` §6).
- Existing read-only session check (`getSession`) already handles expired cookies gracefully (`src/modules/auth`).
- Clean Biome 2 boundary: `src/app/**` may invoke `@/modules/auth` and `@/modules/warehouses` facades only (`biome.json:192-214`).

## Considered options

1. **Declare `target_surfaces: [web-frontend]` with hybrid SSR Server Components + minimal client islands** — Render `/`, `/features`, and `/pricing` on the server (calling existing read-only `getSession()` so signed-in headers render immediately with zero swap and stale cookies render guest mode), isolating interactive state in small Client Components.
2. **Fully static HTML public pages with a client-side session probe** — Eliminates the server session read on `/pricing` and `/features`, but introduces an extra client round-trip and risks header button swapping / layout shift or extra loading states.
3. **Declare `[backend-service, web-frontend]` with a dedicated public status API** — Adds a new API surface and contract overhead even though no new data model or external mutation exists.

## Decision outcome

**Chosen:** Option 1. Keeping `target_surfaces: [web-frontend]` with hybrid SSR Server Components reuses the existing `getSession()` and `resolvePostLoginLanding()` facades, avoids layout shift between guest and signed-in headers, degrades expired cookies safely, and keeps the feature footprint minimal.

## Consequences

**Positive**
- Zero header CTA flicker (`CLS = 0` on auth-state chrome) and graceful handling of expired/invalid session cookies.
- Reuses existing `src/modules/auth` and `src/modules/warehouses` facades with zero new API endpoints or database migrations.
- Keeps JavaScript bundles small by keeping marketing copy and pricing matrix markup server-rendered.

**Negative**
- `/[locale]/pricing` and `/[locale]/features` run dynamically (`force-dynamic`) rather than serving fully static edge-cached HTML due to the read-only session check.
- One lightweight session lookup occurs when an authenticated or cookie-bearing browser loads `/pricing` or `/features` (explicitly accounted for in `spec.md` §7).

**Neutral**
- If future marketing traffic warrants pure static edge caching, moving auth state to a cookie-free public subdomain or reserved-width client check remains straightforward.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0002-single-rbac-navigation-registry-and-in-memory-palette]]
