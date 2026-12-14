---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-14"
feature_size: "L"
ticket: "inventory-ledger"
---

# 0001 — Deliver Inventory Ledger via Multi-Surface Hybrid SSR, Server Actions, and Focused Client Islands

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Nazarii Lesniak (Architect / Tech Lead)

## Context

`inventory-ledger` must expose both reusable backend transactional primitives (for `US-04` `FEFO / FIFO Allocation` and `US-05` four-tier `Putaway Rule` suggestions, expected stock commitments, and `Virtual Location` postings consumed by Steps 6–9) and 8 responsive UI screens (`SCR-01`–`SCR-08` in `ux-flows.md`) across mobile phones (`< 768px`) and desktop screens (`>= 1024px`) in `uk` (default) and `en`. Meanwhile, `src/modules/warehouses/domain/roles.ts` currently restricts the `inventory` navigation item to 4 roles (`availableInStep2: false`) rather than all 9 operational roles required by `spec.md` `AC-10`.

## Decision drivers

- `spec.md` §6: `p95 ≤ 200 ms` stock balance & `Stock Ledger` browse/filter (up to 5,000 rows) and `CLS ≤ 0.1` with `≥ 44px` mobile touch targets (`< 768px`).
- `spec.md` §6.1 & `AGENTS.md`: Zero `use cache` on authenticated or `warehouse_id`-scoped reads, server-side role re-verification across all 9 operational roles, and hide-existence (`Not Found`) for non-members.
- `docs/design-system.md` & `docs/adr/0002`: Reuse `src/shared/ui/` primitives (`DataTable`, `FilterBar`, `FormDialog`, `ConfirmDialog`, `StatusBadge`, `PageSkeleton`) and keep `src/app/` strictly routing-only.

## Considered options

1. **Multi-surface `[backend-service, web-frontend]` delivered via Hybrid SSR (`force-dynamic` RSC), `"use server"` Server Actions, and focused Client Islands (plus unlocking `inventory` nav for all 9 roles)** — Server Components render `SCR-01`, `SCR-02`, and `SCR-05` with URL-synced filters and zero `use cache`; Server Actions execute Zod-validated mutations; Client Islands handle `SCR-03`/`SCR-04`/`SCR-06`/`SCR-07`/`SCR-08` dialogs/bottom-sheets and 3-way barcode scanning.
2. **Multi-surface `[backend-service, web-frontend]` delivered via Hybrid SSR (`force-dynamic` RSC) + REST Route Handlers (`/api/w/[warehouseId]/inventory/...`) + TanStack Query mutations** — Keeps initial SSR page loads while routing `SCR-03`, `SCR-04`, `SCR-06`, and `SCR-07` mutations through explicit JSON API endpoints and client mutation hooks.
3. **Thin App Router shell + Client SPA fetching JSON API routes via TanStack Query** — Loads data client-side after hydration across all 8 screens, adding an extra network round-trip on Neon cold starts, risking `CLS > 0.1`, and diverging from `topology` and `catalog`.

## Decision outcome

**Chosen:** Option 1 (`[backend-service, web-frontend]` with Hybrid SSR, Server Actions, and focused Client Islands). It eliminates client-fetch waterfalls to meet `p95 ≤ 200 ms` reads and `CLS ≤ 0.1`, avoids client cache staleness on high-contention stock balances, aligns identically with shipped `warehouse-topology` and `sku-catalog-partners`, and unlocks `inventory` navigation for all 9 operational roles in `warehouses/domain/roles.ts`.

## Consequences

**Positive**
- Direct SSR reads keep initial render fast (`p95 ≤ 200 ms`) with zero client state drift and no `use cache` tenant-leak risk.
- Reuses all `src/shared/ui/` responsive primitives (`FormDialog` desktop modals / `< 768px` bottom sheets, `DataTable` stacked cards) while keeping backend service boundaries cleanly separated for Steps 6–9.

**Negative**
- Mutations require explicit `revalidatePath` / `router.refresh()` coordination so live `Stock Quant` and reconciliation totals refresh immediately after Server Action completion.
- Choosing two surfaces (`backend-service` + `web-frontend`) expands downstream `screens`, `ui` tasks, and Playwright desktop/mobile E2E scope.

**Neutral**
- `SCR-08` (`FEFO / FIFO Allocation` preview) stays strictly read-only in Step 5 (`ux-flows.md`), leaving execute/release UI workflows to Step 7 (`outbound`).

## Links

- Spec: [[../spec.md]] (`US-01`–`US-06`, `AC-10`, `AC-11`, `§6`, `§6.1`)
- SAD: [[../sad.md]] §4, §5
- Related ADR: `docs/adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md`
