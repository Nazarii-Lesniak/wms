---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-09"
feature_size: "M"
ticket: "warehouse-topology"
---

# 0001 — Render Topology via Hybrid SSR, Server Actions, and Focused Client Islands

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** Nazarii Lesniak (Owner / Architect)

## Context

`warehouse-topology` delivers both backend domain logic and 7 responsive bilingual (`uk`/`en`) web screens (`SCR-01`–`SCR-07` in `ux-flows.md`) with 100% mobile (`< 768px`) and desktop (`>= 1024px`) parity inside the existing Next.js 16.5.0 App Router modular monolith. Every read must verify active warehouse membership without caching tenant data (`no use cache`), every mutation must re-verify role-split permissions (`System Administrator` vs `Warehouse Manager / Supervisor`) on the server, and mobile/desktop layouts must maintain `CLS <= 0.1` and `p95 <= 200 ms` browse/filter reads (up to 500 Bins).

## Decision drivers

- **Mobile & desktop layout stability** (`spec.md` §6 NFR): `CLS <= 0.1` and touch targets `>= 44px` on mobile (`< 768px`).
- **Warm read & write latency** (`spec.md` §6 NFR): `p95 <= 200 ms` browse/filter/search (up to 500 Bins), `p95 <= 250 ms` single write & Soft Freeze, `p95 <= 800 ms` Bulk Bin Generator.
- **Role-split security & tenant isolation** (`spec.md` §6.1, `AGENTS.md`): Live server-side membership and active-role re-verification on every read/mutation; no `use cache` on tenant/auth reads.
- **Architectural consistency with Step 2** (`docs/features/auth-warehouses-shell/sad.md` ADR-0001): Workspace routes under `src/app/[locale]/w/[warehouseId]/` use `force-dynamic` Server Components + Zod-validated `"use server"` Server Actions + `src/shared/ui/` Client Islands.

## Considered options

1. **Hybrid SSR Directory (`force-dynamic` Server Components + URL query-param filters) + Zod-validated Server Actions + Focused Client Islands (`SCR-02`–`SCR-07` dialogs/forms/bulk preview)** — Renders filtered Zones, Bins, active-Bin quota counters, and `SCR-03` Bin details/freeze history directly on the server with live auth/role checks; executes mutations via `"use server"` Server Actions + `revalidatePath`; isolates interactive forms and live bulk-count calculation in thin Client Components reusing `src/shared/ui/`.
2. **Client-driven SPA over JSON Route Handlers (`/api/w/[warehouseId]/topology/*`) + TanStack Query (`@tanstack/react-query`)** — Thin SSR shell mounts a client Topology app fetching and caching Zones, Bins, and freeze history via JSON Route Handlers for instant local filtering/sorting and reusable REST endpoints, at the cost of a heavier client bundle, two-step HTML-to-JSON waterfall (`CLS` risk on mobile), duplicated Route Handler auth/tenant guards, and mandatory client-cache invalidation across role/warehouse switches.

## Decision outcome

**Chosen:** Option 1 (Hybrid SSR Directory + Server Actions + Focused Client Islands). It guarantees live server-side tenant and role-split enforcement on every view and mutation without client cache staleness across role switches, minimizes mobile JS hydration and layout shift (`CLS <= 0.1`), preserves `SCR-01` search/filter state cleanly in URL query parameters across `SCR-03` detail navigation, and aligns 100% with the Step 2 workspace shell architecture.

## Consequences

**Positive**
- Server-rendered HTML with layout-matched `PageSkeleton` streaming keeps `CLS <= 0.1` on mobile and desktop.
- Zero client-side cross-tenant or stale-role cache leakage when switching warehouses or active roles in `Role Switcher`.
- Reuses Step 2's `requireWorkspacePageContext()`, Server Action result envelope (`{ ok, errorKey?, fieldErrors? }`), and `src/shared/ui/` primitives directly.
- URL-synced filter state makes `SCR-01 -> SCR-03 -> SCR-01` navigation bookmarkable and preserves active filters automatically.

**Negative**
- Filter/search changes trigger a dynamic server round-trip (mitigated by ~250 ms input debouncing on barcode search and composite PostgreSQL indexes keeping `<= 500`-Bin queries well under `200 ms` p95).
- External REST consumers are not served automatically by Server Actions (a thin Route Handler layer can still wrap the same `src/modules/topology` application use cases later if an external API is needed).

**Neutral**
- `SCR-05` Bulk Bin Generator computes its live batch-count preview and quota delta in its Client Island from server-supplied quota props, while the authoritative quota and collision checks always execute atomically on the server inside `withTransaction()`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: `docs/features/auth-warehouses-shell/adr/0001-*` (Step 2 Hybrid SSR Shell precedent)
