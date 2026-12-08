---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-08"
feature_size: "M"
ticket: "Step 2 — auth-warehouses-shell"
---

# 0001 — Use Hybrid SSR Shell with Client Interactive Islands for Fullstack Web Surface

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Nazarii Lesniak (Architect / Owner)

## Context

`auth-warehouses-shell` delivers 10 responsive UI screens (`SCR-01`–`SCR-10` in `ux-flows.md`) plus authentication, tenant isolation, 9-role RBAC, and Free-tier quota enforcement on a single Next.js 16.5.0 deployment unit (`target_surfaces: [backend-service, web-frontend]`). The workspace shell must achieve p95 `≤ 250 ms` warm reads, `CLS ≤ 0.1`, `0 px` horizontal overflow at `360 px` in `uk` and `en`, and strict server-side authorization with zero `use cache` leakage across tenants.

## Decision drivers

- Warm read latency target p95 `≤ 250 ms` and layout stability `CLS ≤ 0.1` (`spec.md` §6).
- Strict server-side tenant & active-role verification on every request without shared tenant caching (`AGENTS.md`, `spec.md` §6.1).
- 100% mobile-and-desktop click/tap parity (`docs/design-system.md`, `ux-flows.md` `responsive-both`).
- Existing Next.js 16 App Router + React 19 + `next-intl` + shadcn/ui Radix stack (`docs/adr/0001`).

## Considered options

1. **Hybrid SSR Shell (RSC layouts/pages + Server Actions) with Client Interactive Islands** — Server Components verify session, membership, and live active role on every navigation and stream layout-matched skeletons; mutations run via Zod-validated Server Actions; thin Client Components handle sidebar accordion/resize, mobile drawer, `Role Switcher`, theme toggle, and RHF forms.
2. **Client-rendered SPA Shell over JSON Route Handlers + TanStack Query** — Render an empty client shell and fetch session, warehouses, roles, and staff lists via `/api/*` endpoints with TanStack Query caching.

## Decision outcome

**Chosen:** Option 1 (Hybrid SSR Shell with Client Interactive Islands). Rendering the workspace layout and authorization guards in React Server Components eliminates client auth waterfalls (keeping warm shell reads within p95 `≤ 250 ms` and `CLS ≤ 0.1`), prevents stale client-side role state from rendering unauthorized chrome, and pairs cleanly with Next.js Server Actions for mutations while reserving TanStack Query for future live-polling floor queues (Steps 6–7).

## Consequences

**Positive**
- Zero auth/role flash on initial render; server-rendered layouts enforce membership and active role before sending HTML.
- Smaller client JS bundle on warehouse-floor mobile devices; layout-matched Suspense skeletons avoid layout shift.
- Mutations reuse typed `Result<TValue, AppError>` domain use cases directly via Server Actions without duplicating REST serializers.

**Negative**
- Interactive chrome state (sidebar collapsed width, accordion groups, mobile drawer, theme) must be cleanly isolated in Client Components and hydrated without mismatches (`suppressHydrationWarning` + cookie/localStorage sync).
- Developers must never attach `use cache` to any authenticated or `warehouse_id`-scoped Server Component or helper.

**Neutral**
- Auth callback and Better Auth protocol endpoints still expose standard HTTP Route Handlers under `src/app/api/auth/[...all]/route.ts`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0003-scope-tenant-context-by-warehouse-url-path-and-db-active-role]]
