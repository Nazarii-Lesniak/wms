---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-13"
feature_size: "M"
ticket: "sku-catalog-partners"
---

# 0001 — Use hybrid SSR and Server Actions for catalog and partners UI

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Nazarii Lesniak, Architect

## Context

`sku-catalog-partners` introduces nine responsive screens (`SCR-01`–`SCR-09` in `ux-flows.md`) serving all nine active warehouse roles on both mobile phones and desktop screens. Because the repository is an App Router Modular Domain Monolith (`docs/adr/0001`, `docs/adr/0002`), we must choose the target surfaces and UI rendering/mutation architecture for `catalog` before designing containers and routes.

## Decision drivers

- Browse/filter/barcode search latency `p95 ≤ 200 ms` and single mutation latency `p95 ≤ 250 ms` (`spec.md` §6 NFR).
- Mobile and desktop layout stability (`CLS ≤ 0.1`, touch targets `≥ 44px` on `< 768px`, `spec.md` §6 NFR).
- No `use cache` on authenticated or `warehouse_id`-scoped reads (`AGENTS.md`, `sad.md` §2).
- Consistency with existing `warehouses` and `topology` presentation layers (`src/modules/topology/presentation/actions.ts`).

## Considered options

1. **Hybrid Next.js App Router SSR + Server Actions (`backend-service` + `web-frontend`)** — Render dynamic Server Component routes (`catalog`, `catalog/[skuId]`, `partners`) with `"use server"` actions calling `src/modules/catalog/service.ts` and responsive `src/shared/ui/` dialogs/drawers.
2. **Client SPA + REST Route Handlers (`backend-service` + `web-frontend`)** — Serve thin client shells that fetch JSON from `/api/w/[warehouseId]/catalog/...` Route Handlers via TanStack Query.

## Decision outcome

**Chosen:** Option 1 (Hybrid Next.js App Router SSR + Server Actions). It eliminates client-side waterfall fetches on initial load, keeps auth/tenant checks on the server edge (`workspace-guard.ts`), reuses `src/shared/ui/` primitives (`DataTable`, `FilterBar`, `FormDialog`, `ConfirmDialog`), and matches the established `topology` module pattern.

## Consequences

**Positive**
- Initial catalog and partner pages stream server-rendered HTML with zero client auth-bootstrapping waterfall, supporting `p95 ≤ 200 ms` and `CLS ≤ 0.1`.
- `"use server"` actions naturally accept `FormData` for submit-time thumbnail uploads (`ADR-0004`) without maintaining a separate REST upload endpoint.
- Reuses `revalidatePath(..., "layout")` and existing `src/shared/ui/` components.

**Negative**
- Rich client-side optimistic updates require explicit React state or `useTransition` handling inside interactive dialogs/drawers.
- External API consumers (if ever added post-MVP) would require thin Route Handler wrappers over `src/modules/catalog/service.ts`.

**Neutral**
- `src/modules/warehouses/domain/roles.ts` must be updated to expose `catalog` and `partners` navigation to all 9 active warehouse roles (read-only for non-operators) and remove `"catalog"` from `UPCOMING_MODULE_SEGMENTS`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0004-upload-sku-thumbnails-on-submit-via-storage-port-with-compensating-cleanup]]
