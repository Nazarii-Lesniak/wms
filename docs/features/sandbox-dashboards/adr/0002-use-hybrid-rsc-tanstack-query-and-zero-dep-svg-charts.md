---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
ticket: "Step 9 — sandbox-dashboards"
---

# 0002 — Use hybrid RSC, lifted TanStack Query cache, and zero-dep SVG charts

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Architect, Nazarii Lesniak

## Context

The brownfield scan revealed two frontend constraints: (1) `<PollingQueryProvider>` currently mounts *inside* `<WorkspaceShellClient>` (`src/app/[locale]/w/[warehouseId]/layout.tsx`), so `handleRoleSwitch` cannot call `queryClient.clear()`, creating a risk of flashing cached manager metrics when switching to `Inventory Auditor` (`AC-20`); and (2) no charting library (`recharts`, `chart.js`, etc.) is installed in `package.json`. Meanwhile, `spec.md` §6 requires 9-second idle/visibility-gated polling on Operational Overview, zero automatic polling on Analytical Dashboard, `CLS <= 0.1`, and 100% mobile/desktop parity.

## Decision drivers

- `AC-20` requires immediate client cache clearing on role switch so manager stock metrics never flash inside `Inventory Auditor` view.
- `AC-11` and `AC-16` require 9-second / 90-second `useIdleVisibilityGate` polling on Operational Overview and manual-only fetches on Analytical Dashboard.
- `spec.md` §6 requires `CLS <= 0.1`, `375px` mobile + `>= 1024px` desktop parity, and reuse of existing `src/app/globals.css` Tailwind v4 tokens (`docs/design-system.md`).

## Considered options

1. **Hybrid App Router + lifted `<PollingQueryProvider>` + zero-dependency SVG/CSS charts** — Keep Server Components for initial auth/shell guard, lift `<PollingQueryProvider>` above `<WorkspaceShellClient>` so `handleRoleSwitch` invokes `queryClient.clear()` (and keys queries by `warehouseId` + `activeRole`), reuse `useIdleVisibilityGate` strictly for Overview, disable polling on Analytical Dashboard, and build lightweight accessible SVG/CSS visualizations (`Fill Rate` bars, `ABC Classification` Pareto bar/table, daily flow bar/line chart) using Tailwind v4 tokens.
2. **Hybrid App Router + lifted `<PollingQueryProvider>` + `recharts`** — Same rendering and cache architecture, but install `recharts` for Analytical Dashboard charts.
3. **Pure Server Components + `router.refresh()` without TanStack Query** — Render both dashboards purely as Server Components and call `router.refresh()` on a timer for Overview.

## Decision outcome

**Chosen:** Option 1. Lifting `<PollingQueryProvider>` closes the `AC-20` role-switch cache leak deterministically across every module, TanStack Query + `useIdleVisibilityGate` reuses the proven 9 s / 90 s idle-gated polling primitive without re-rendering the entire RSC layout, and lightweight SVG/CSS components avoid adding third-party React 19 peer-dependency risk or client JS weight while keeping `CLS <= 0.1` on mobile and desktop.

## Consequences

**Positive**
- Zero new npm runtime dependencies and minimal client JavaScript bundle on mobile devices.
- Role switches and warehouse switches immediately evict all cached dashboard/inventory queries before the next role renders.
- Analytical Dashboard enforces `refetchInterval: false` and `refetchOnWindowFocus: false` at the query layer, guaranteeing 0 background requests.

**Negative**
- Custom SVG/CSS charts (axes, tooltips, responsive scaling, empty-state legends) must be authored and tested in-repo under `src/shared/ui/` or `src/modules/analytics/presentation/`.

**Neutral**
- New chart primitives can be registered in `docs/design-system.md` and reused by any future reporting view; swapping to a charting library later remains localized to presentation components.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0001-target-backend-service-and-responsive-web-frontend]]
