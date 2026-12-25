# API sync report — landing-pricing-brand (2026-12-25)

## Interface-kind determination

- **Declared `target_surfaces` (from `sad.md` frontmatter):** `[web-frontend]`.
- **Contract form (per `_shared/surfaces.md`):** Consumes existing backend facades and in-app Server Actions — authors **no** new HTTP/REST API endpoints, **no** new async events, and **no** new database tables or columns (`data-model.md`).
- **Artifacts emitted:**
  - `contracts/openapi.yaml` — **not emitted** (`0` new or changed `/api/*` endpoints; per `sdd-api` & `_shared/surfaces.md`, a `web-frontend`-only feature with no backend contract delta does not author a synthetic OpenAPI file).
  - `contracts/events.md` — **not emitted** (`0` async flows, queues, webhooks, or dead-letter paths in `sad.md §6`).
  - `contracts/api-sync-report.md` — **this document** (records every consumed existing contract/facade, static crawler/SEO HTTP resource, error code check, and bidirectional AC/sequence trace).
- **No external API breaking changes:** Existing `/api/health`, `/api/auth/[...all]`, `/api/sandbox`, and `/api/w/[warehouseId]/**` routes remain unchanged.

---

## Section A — Consumed contract, facade & SEO-route origins

Every runtime call, constant, and non-UI HTTP resource used by `landing-pricing-brand` traces to a verified existing source or planned `web-frontend` route from `sad.md §5`/`§8`:

| surface_item | origin | confidence |
|---|---|---|
| `getSession()` → `AuthenticatedSession \| null` | `src/modules/auth/service.ts` (`users`, `sessions` in `data-model.md`; read-only, never `use cache`) | high |
| `resolvePostLoginLanding(userId, lastVisitedWarehouseId)` → `PostLoginLandingResult` | `src/modules/warehouses/service.ts` (`users.last_visited_warehouse_id`, `warehouse_memberships` in `data-model.md`) | high |
| `FREE_TIER_QUOTAS.maxOwnedCustomWarehouses` (`1`) | `src/modules/warehouses/domain/invariants.ts:5` (`spec.md` `AC-03`, `AC-14`) | high |
| `FREE_TIER_QUOTAS.maxWarehouseSeats` (`5`) | `src/modules/warehouses/domain/invariants.ts:6` (`spec.md` `AC-03`, `AC-14`) | high |
| `TOPOLOGY_FREE_TIER_QUOTAS.customActiveBinCap` (`100`) | `src/modules/topology/domain/errors.ts:4` (`spec.md` `AC-03`, `AC-14`) | high |
| `CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT` (`200`) | `src/modules/catalog/domain/errors.ts:3` (`spec.md` `AC-03`, `AC-14`) | high |
| `switchActiveRoleAction({ locale, warehouseId, targetRole })` → `SwitchRoleActionState` (`{ ok, errorKey? }`) | `src/modules/warehouses/presentation/shell-actions.ts:16` (`warehouse_memberships.active_role` in `data-model.md`; redirects on `NOT_FOUND` or missing auth) | high |
| `signOutFromShellAction(locale)` | `src/modules/warehouses/presentation/shell-actions.ts:48` (unchanged shell action) | high |
| `WORKSPACE_NAVIGATION_GROUPS`, `OPERATIONAL_ROLES`, `resolveSwitchableRoles()` | `src/modules/warehouses/domain/roles.ts` (extended in `implement` per `ADR-0002` to include nested sub-pages, bilingual alias keys, and `settings` for all roles) | high |
| `GET /robots.txt` (new framework metadata route) | `sad.md §5` (`src/app/robots.ts`), `ADR-0003`, `spec.md` `AC-13` (`Disallow: /api/` only + `Sitemap` pointer; 0 DB queries) | high |
| `GET /sitemap.xml` (new framework metadata route) | `sad.md §5` (`src/app/sitemap.ts`), `ADR-0003`, `spec.md` `AC-13` (6 canonical public URLs: `/uk`, `/en`, `/uk/features`, `/en/features`, `/uk/pricing`, `/en/pricing` with `hreflang` `x-default` → `/uk*`; 0 private paths; 0 DB queries) | high |
| `GET /og/rackloop-uk.png`, `GET /og/rackloop-en.png` (new static assets) | `sad.md §5`, `ADR-0005`, `spec.md §6` (`1200 × 630 px` static PNGs; 0 serverless/DB cost) | high |
| `X-Robots-Tag: noindex, nofollow` response header | `src/proxy.ts` + `src/shared/i18n/proxy-guard.ts` (`ADR-0003`, `spec.md` `AC-13`; applied to `/w/*`, `/invite/*`, `/account`, `/onboarding`, `/sign-in`, `/sign-up`) | high |
| `PRIVATE_ROBOTS` (`{ index: false, follow: false }`) | `src/shared/seo/metadata.ts` (`ADR-0003`, `spec.md` `AC-13`; paired with `X-Robots-Tag`) | high |
| `resolveSiteBaseUrl()` | `src/shared/seo/site-url.ts` (`NEXT_PUBLIC_APP_URL` → `https://${VERCEL_PROJECT_PRODUCTION_URL}` → `http://localhost:3000`; `sad.md §2`/`§8`) | high |
| `SCR-04` Simulated Upgrade Dialog confirmation | Pure ephemeral client state (`sad.md §6` `US-02`; 0 API calls, 0 persistence, 0 payment fields) | high |
| `SCR-08` Command Palette search & filter | Pure in-memory filter over `WORKSPACE_NAVIGATION_GROUPS` (`sad.md §6` Critical flow 2; `<= 50 ms`, 0 network/DB calls) | high |

---

## Section B — Bidirectional drift findings (4-point checklist)

| # | Check | Status | Notes |
|---|---|---|---|
| 1 | **Endpoint ↔ data-model** *(core)* | ✓ PASS | `0` new API endpoints; all consumed reads (`getSession`, `resolvePostLoginLanding`) and the single reused mutation (`switchActiveRoleAction`) map directly to the 4 existing tables documented in `data-model.md` (`users`, `sessions`, `warehouses`, `warehouse_memberships`). |
| 2 | **Error code ↔ repo error definition** *(core)* | ✓ PASS | Checked against `APP_ERROR_CODES` (`src/shared/errors/index.ts`) and `WAREHOUSE_ERROR_REASONS` (`src/modules/warehouses/domain/invariants.ts`). Every error outcome referenced in `sad.md §6` maps to existing codes: `UNAUTHORIZED` (redirect to `/sign-in`), `NOT_FOUND` (redirect to fallback warehouse/onboarding with `notice=access_removed`), `FORBIDDEN` + `warehouses.ungranted_role` (rejected role switch), `INTERNAL_ERROR` (temporary store failure / localized `SCR-10` fallback). Recovery screens expose only opaque `error.digest` (never raw `AppError.message` or stack traces). |
| 3 | **Validation ↔ constraint** *(core)* | ✓ PASS | All displayed Free-tier quota values in `AC-03` match live domain invariants verbatim (`1` Custom Warehouse, `5` Seats, `100` active Bins, `200` active SKUs). No new request bodies or DB columns are introduced. |
| 4 | **Contract ↔ sequence** *(supporting)* | ✓ PASS | All 8 flows in `sad.md §6` align with consumed facades, static SEO routes, and ephemeral UI interactions; zero `# orphan-sequence` flows and zero unmapped `alt`/`else` branches. |

### Back-feed coverage cross-check (`spec.md §5` AC → contract / facade / route)

| AC | Backing facade / route / mechanism | Status |
|---|---|---|
| AC-01 | SSR `/[locale]/page.tsx` + `getSession()` (read-only) | Covered |
| AC-02 | Client `RackLoopLogo` (`motion` `^15.0.1`, static `< 1024 px` / reduced motion) | Covered |
| AC-03 | SSR `/[locale]/pricing/page.tsx` + `FREE_TIER_QUOTAS` / `TOPOLOGY_FREE_TIER_QUOTAS` / `CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT` | Covered |
| AC-03b | SSR `/[locale]/features/page.tsx` + `getSession()` (read-only) | Covered |
| AC-04 | Ephemeral client `SCR-04` dialog (`0` network/DB calls) | Covered |
| AC-05 | `getSession()` + `resolvePostLoginLanding()` redirect on `/`, `sign-in`, `sign-up`; open `features`/`pricing` | Covered |
| AC-06 | `getSession()` returning `null` on expired/invalid cookie (degrades cleanly to guest) | Covered |
| AC-07 | Global `@theme` CSS tokens, `next/font/google` (`Manrope` + `Inter`), static `RackLoopLogo` | Covered |
| AC-08 | In-memory `WORKSPACE_NAVIGATION_GROUPS` filter (`0` network/DB calls) | Covered |
| AC-09 | `activeRole` filtering + existing server-side route guards (`resolveSwitchableRoles`, `switchActiveRoleAction`) | Covered |
| AC-10 | `switchActiveRoleAction` + `queryClient.clear()` + existing `ActiveCartBanner` / `Inventory Auditor` redaction | Covered |
| AC-11 | Client `KeyK` physical-code listener (`event.code === "KeyK"`), input/dialog guard, drawer close, focus restore | Covered |
| AC-12 | `src/app/not-found.tsx`, `src/app/global-error.tsx`, `src/app/[locale]/not-found.tsx`, `src/app/[locale]/error.tsx`, `src/app/[locale]/[...rest]/page.tsx` | Covered |
| AC-13 | `src/app/robots.ts`, `src/app/sitemap.ts`, `public/og/rackloop-{uk,en}.png`, `X-Robots-Tag` in `src/proxy.ts`, `PRIVATE_ROBOTS` metadata | Covered |
| AC-14 | Build/test-time `uk`/`en` copy parity + owner D4 sign-off (non-runtime) | Covered |

### Non-blocking implementation alignment note

- `src/modules/warehouses/domain/roles.ts:154-160` currently restricts `settings` to `["system_administrator"]`. Per `ADR-0002` and `spec.md` `AC-08`, `implement` updates `WORKSPACE_NAVIGATION_GROUPS` so `settings` is visible to all 9 roles solely to reach `Leave Warehouse` (no new backend contract needed — `leaveWarehouse` already enforces `canLeaveWarehouse` server-side).
- No `# stale`, `# unused-in-spec`, `# manual-addition`, or `# unresolved` flags.
- Core failures: **`0`**; total flags: **`0`**.

---

## Defaults / deviations

- OpenAPI 3.1 / cursor pagination / URL versioning / `BearerAuth` / `{code, message, details?}` envelope defaults do not produce a new YAML artifact because `target_surfaces: [web-frontend]` authors no new HTTP endpoints (`ADR-0001`). Existing `/api/*` routes keep their shipped contracts unchanged.
- `spectral lint` is N/A (no `contracts/openapi.yaml` emitted).

## Next stage

- Forward: `/sdd:screens landing-pricing-brand` (`target_surfaces` includes `web-frontend`, so `screens` runs).
