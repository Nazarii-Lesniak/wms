---
slug: auth-warehouses-shell
date: 2026-12-28
triage: regression
acs: [AC-12, warehouse-topology:AC-13, sku-catalog-partners:AC-12, inventory-ledger:AC-01, inventory-ledger:AC-10]
commit: c5d2c75
recurrence_of: none
---

# Fix: RSC runtime crash calling `parse*SearchParams()` from `"use client"` modules

## Symptom

Visiting authenticated workspace routes `/topology`, `/catalog`, `/partners`, `/inventory`, `/inventory/ledger`, and `/inventory/putaway-rules` in a live Next.js 16 production server, expected HTTP 200 rendered workspace pages, got Next.js RSC runtime crash `Attempted to call parse*SearchParams() from the server but parse*SearchParams is on the client` (surfacing the `LocaleErrorPage` error boundary `"Something went wrong"`).

Scope: affects all authenticated users across all warehouses whenever Next.js evaluates those Server Component routes at runtime (`next dev` / `next start`).

## Root cause

Six pure URL search-parameter parsers (`parseTopologyDirectorySearchParams`, `parseCatalogSearchParams`, `parsePartnersSearchParams`, `parseStockSearchParams`, `parseLedgerSearchParams`, and `parsePutawayRulesSearchParams`) were defined inside `"use client"` component files (`src/modules/topology/presentation/topology-directory-client.tsx`, `src/modules/catalog/presentation/catalog-list-client.tsx`, `src/modules/catalog/presentation/partners-client.tsx`, `src/modules/inventory/presentation/stock-list-client.tsx`, `src/modules/inventory/presentation/ledger-list-client.tsx`, `src/modules/inventory/presentation/putaway-rules-client.tsx`), re-exported through their module `index.ts` facades, and invoked directly from Server Component `page.tsx` files under `src/app/[locale]/w/[warehouseId]/`. In Next.js 16 / React 19 RSC, every export of a `"use client"` module is compiled into a client-reference proxy that throws if invoked on the server.

An audit of every `src/app/**` server file and `src/modules/audit/presentation/*-client.tsx` confirmed zero additional active server-side calls to `"use client"` non-component exports, and identified two latent parsers following the same pattern (`parseAdjustmentsSearchParams` in `adjustments-queue-client.tsx` and `parseCampaignsSearchParams` in `campaigns-directory-client.tsx`), which were also extracted into `src/modules/audit/presentation/search-params.ts`.

Why it slipped past existing tests: `next build` and TypeScript compile `"use client"` re-exports without error; Vitest unit tests execute modules without the React Server Components client-reference boundary; and prior Playwright E2E runs were either skipped without credentials or did not exercise all workspace routes against a fresh production build on live PostgreSQL.

## The pinning test

- **Test:** `tests/e2e/workspace-route-render.spec.ts` — `workspace RSC route-render regression suite (live PG) > renders every workspace route with HTTP 200 and zero RSC/runtime crashes` (`desktop-chromium` + `mobile-chromium` against `next start` + live PostgreSQL 18).
- **Coverage:** Signs up a fresh user, launches a seeded Sandbox Warehouse, visits all 17 static workspace routes (including all 6 affected routes with query strings and role alignment for `/staff` and `/settings`) plus seeded dynamic detail routes (`/topology/bins/*`, `/catalog/*`, `/audit/campaigns/*`, etc.), asserting HTTP 200, visible non-error `<h1>`, and zero fatal runtime `pageerror`s.
- **RED proof (pre-fix build, `desktop-chromium`):**
  ```text
  [WebServer] ⨯ Error: Attempted to call parseTopologyDirectorySearchParams() from the server but parseTopologyDirectorySearchParams is on the client. It's not possible to invoke a client function from the server, it can only be rendered as a Component or passed to props of a Client Component.
  Error: Unexpected error boundary on /topology
  Received string: "Something went wrong"
  ```
- **GREEN verification (post-fix build):** `2 passed (13.5s)` (`desktop-chromium` and `mobile-chromium`).

## Spec patch

none — specs were right; `auth-warehouses-shell` AC-12, `warehouse-topology` AC-13, `sku-catalog-partners` AC-12, and `inventory-ledger` AC-01 & AC-10 re-verified.

## Follow-ups

- Audit and extract remaining non-component helper/constant re-exports from `"use client"` modules in barrel facades (`src/modules/analytics/index.ts`, `src/shared/polling/index.ts`, `src/shared/ui/index.ts`) into non-client helper files so future RSC callers cannot hit the same client-reference proxy trap.
- Fix pre-existing React hydration mismatch `#418` in `src/modules/audit/presentation/adjustments-queue-client.tsx:166` (`new Date(row.countedAt).toLocaleString()` omits explicit `locale` and `timeZone`, diverging between Node SSR and Chromium).
- Add missing `messages/{uk,en}.json` keys observed during `/inventory/ledger` SSR (`inventory.movementKinds.quality_conversion`, `inventory.reasonCodes.quarantine_release_to_good`, `inventory.reasonCodes.quarantine_scrap`, `inventory.reasonCodes.outbound_pick_reclaim`, `inventory.reasonCodes.outbound_cart_handoff`, `inventory.reasonCodes.outbound_putback_override`).
- Harden `src/modules/sandbox/domain/baseline-builder.ts` deterministic UUID seeding against same-millisecond `zones_pkey` collisions when two users provision Sandbox Warehouses concurrently within the same millisecond.
- Run `ANALYZE stock_ledger_entries` before the `EXPLAIN` assertion in `src/modules/analytics/analytics.integration.test.ts:304` so PostgreSQL planner index selection stays deterministic on populated local dev databases.
