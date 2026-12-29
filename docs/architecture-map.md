---
status: current
mode: current
updated_at: "2026-12-29"
reflects_commit: "cddfa06"
language: "typescript 7.0.2 (node 26.x)"
build_cmd: "pnpm build"
test_cmd: "pnpm test:unit"
lint_cmd: "pnpm lint"
migration_tool: "sql-runner (src/shared/db/migrate.ts + drizzle-kit 0.31.11)"
frontend: "next.js 16.5.0 + react 19.3.1 + tailwind css 4.3.5 + radix ui + motion 15.0.1 + next-intl 4.16.3 + next-themes 0.4.6 + tanstack query 5.108.6"
---

# Architecture map — wms (RackLoop)

> The **current** architecture (Steps 1–12 shipped, Step 13 `ui-ux-overhaul-and-guide` designed — incremental re-survey against HEAD `cddfa06`),
> produced by `survey` and read by `specify` / `design` / `data-model` / `implement`. Refresh with
> `survey` when the repo drifts past `reflects_commit`. Locked foundation decisions remain in
> `docs/adr/0001`–`0003` and engineering contracts in `CLAUDE.md` / `AGENTS.md`.

## Stack

- **Language / runtime:** Node.js `26.x` (`package.json:19`, `.nvmrc`), TypeScript `7.0.2` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`, `tsconfig.json:5-10`), PNPM `>=10.0.0` (`package.json:20`; CI pinned to PNPM 12 in `.github/workflows/ci.yml:44`).
- **Installed frameworks & core libraries (exact resolved versions from `node_modules/*/package.json`, declared in `package.json:37-79`):**
  - Web framework: Next.js `16.5.0` (App Router, Turbopack, `typedRoutes: true`, `experimental.turbopackPluginRuntimeStrategy: "forceWorkerThreads"`, `serverActions.bodySizeLimit: "3mb"`, `next.config.ts:6-15`; proxy entrypoint `src/proxy.ts:1-41`; startup IoC hook `src/instrumentation.ts:266-268`), React `19.3.1` / React DOM `19.3.1`.
  - Database & ORM: PostgreSQL `18` (`postgres:18-alpine` in `docker-compose.yml:3` and `.github/workflows/ci.yml:20`; Neon Free PG 18 in prod), Drizzle ORM `0.45.4`, `pg` `8.23.1`, `@neondatabase/serverless` `1.2.2` + `ws` `8.23.1` (pooled WebSocket `Pool` only), `drizzle-kit` `0.31.11`, `tsx` `4.23.15`, `dotenv` `18.0.10`.
  - Auth, validation, state & storage: Better Auth `1.7.30`, Zod `4.6.7`, TanStack Query `5.108.6`, `react-hook-form` `7.93.0` + `@hookform/resolvers` `7.0.12`, UploadThing `7.7.4` (behind `StoragePort`).
  - UI, icons, animation, labels & i18n: Tailwind CSS `4.3.5` (`@tailwindcss/postcss` `4.3.5`, `postcss.config.mjs:1`), Radix UI (`react-checkbox` `1.4.3`, `react-dialog` `1.3.3`, `react-dropdown-menu` `2.2.3`, `react-popover` `1.3.3`), `lucide-react` `1.88.0`, Motion `15.0.1`, `next-intl` `4.16.3` (`uk` default, `en`), `next-themes` `0.4.6`, `jsbarcode` `3.12.3`, `qrcode` `1.5.4`, `pdf-lib` `1.17.1`.
  - Quality & testing: Biome `2.6.10` (`biome.json:1`), Vitest `4.1.12` (`vitest.config.ts:10`), Playwright `1.65.2` (`playwright.config.ts:5`).
- **Scripts (`package.json:22-36`):**
  - Dev / start / build: `pnpm dev` (`next dev`), `pnpm start` (`next start`), `pnpm build` (`next build`)
  - Typecheck & lint: `pnpm typecheck` (`tsc --noEmit`), `pnpm lint` (`biome check .`), `pnpm lint:fix` (`biome check --write .`), `pnpm format` (`biome format --write .`)
  - Tests: `pnpm test:unit` (`vitest run --project unit`), `pnpm test:integration` (`vitest run --project integration`), `pnpm test:e2e` (`playwright test`)
  - Migrations: `pnpm db:migrate` (`tsx src/shared/db/migrate.ts up`), `pnpm db:rollback` (`tsx src/shared/db/migrate.ts down`), `pnpm db:status` (`tsx src/shared/db/migrate.ts status`)

## C4 — system as it is

```mermaid
C4Container
    title Current containers — wms (RackLoop)
    Person(visitor, "Visitor / Evaluator", "Browses /uk and /en landing, features, pricing, and invite pages")
    Person(worker, "Warehouse User / Manager / Auditor", "Runs receiving, picking, packing, shipping, counts, sandbox, and analytics on desktop or mobile")
    System_Boundary(wms_boundary, "RackLoop WMS") {
        Container(web_app, "Next.js 16 App Router Monolith", "Next.js 16.5.0, React 19.3, TS 7.0, Node 26", "Thin src/app shell (40 pages, 30 API routes), src/proxy.ts guards, src/instrumentation.ts IoC wiring, 9 src/shared packages, and 11 vertical domain modules")
        ContainerDb(postgres, "Primary PostgreSQL Database", "PostgreSQL 18 (Docker local / Neon Free prod)", "45 Drizzle tables, 53 paired SQL migrations, ACID stock ledger, task queue, rate-limit buckets, and advisory locks")
    }
    System_Ext(google_oauth, "Google OAuth", "Optional social sign-in and account linking via Better Auth")
    System_Ext(uploadthing, "UploadThing Free", "Optional SKU raster thumbnails up to 2 MB via StoragePort")
    Rel(visitor, web_app, "Requests localized public, invite, and SEO pages over HTTPS")
    Rel(worker, web_app, "Invokes Server Actions, API routes, and gated TanStack Query polling over HTTPS")
    Rel(web_app, postgres, "Runs Drizzle queries, interactive transactions, and paired SQL migrations over pooled TCP/WebSocket")
    Rel(web_app, google_oauth, "Handles OAuth callbacks outside DB transactions")
    Rel(web_app, uploadthing, "Uploads or compensates SKU thumbnails outside DB transactions")
```

## Module inventory

### App shell, proxy, startup IoC & shared kernel

| Module | Path | Layers | Wired at | Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| `app` (shell) | `src/app/` | thin routing shell (122 files: 40 `page.tsx`, 3 `layout.tsx`, 29 `loading.tsx`, 2 error boundaries, 2 `not-found.tsx`, 30 API `route.ts`, `robots.ts`, `sitemap.ts`, `manifest.ts`, 3 favicon/icon assets, 3 helpers, 6 tests) | `src/app/layout.tsx:3`, `src/app/[locale]/layout.tsx:45`, `src/app/[locale]/w/[warehouseId]/layout.tsx:11`, `src/app/manifest.ts:3`, `src/app/api/health/route.ts` | Public RackLoop pages (`/` / `/features` / `/pricing`), auth/onboarding/account/invite routes, `/w/[warehouseId]/*` workspace routes, recovery boundaries, adaptive icons/PWA manifest (`public/icons/*`), SEO routes, and 30 REST/auth/health handlers |
| `proxy` | `src/proxy.ts` | edge/proxy guard | `src/proxy.ts:12-41` | `next-intl` locale routing (`uk` default, `en`), unknown-locale direct 404 bypass, session-cookie presence redirect for private paths, and `X-Robots-Tag: noindex, nofollow` headers |
| `instrumentation` | `src/instrumentation.ts` | IoC composition root | `src/instrumentation.ts:50-268` | Startup `register()` calling `registerWorkspaceCrossModuleProviders()` to bind inverted cross-module ports (`binOccupancy`, `catalogUsage`, `inboundTaskCreation`, `outboundTaskLifecycle`, `reservationRelocation`, `stagedPutawayGuard`, `inventoryFreezeRedirect`, `activeWork`, and balance-view loggers) |
| `shared/db` | `src/shared/db/` | kernel | `src/shared/db/client.ts:82`, `src/shared/db/transaction.ts:19,38`, `src/shared/db/migrate.ts:121`, `src/shared/db/schema/index.ts:3` | Dual-driver `pg.Pool` / Neon WebSocket `Pool`, `withTransaction()`, `withResultTransaction()`, paired SQL migration runner, and 45 Drizzle `pgTable` definitions across 10 schema files (12 schema tests + 1 integration test) |
| `shared/errors` | `src/shared/errors/` | kernel | `src/shared/errors/index.ts:1-53` | 11 canonical `APP_ERROR_CODES`, `AppError`, `Result<TValue, TError>`, `createAppError()`, `ok()`, `err()`, `isAppError()` (1 unit test) |
| `shared/ids` | `src/shared/ids/` | kernel | `src/shared/ids/index.ts:11-51` | Monotonic RFC 9562 UUIDv7 generator (`generateUuidV7`) and validators (`isValidUuidV7`, `isValidUuid`) (1 unit test) |
| `shared/i18n` | `src/shared/i18n/` | kernel | `src/shared/i18n/routing.ts:3`, `src/shared/i18n/load-messages.ts:27,106`, `src/shared/i18n/request.ts:6`, `src/shared/i18n/proxy-guard.ts:34,60,71`, `next.config.ts:4` | `next-intl` config (`uk`/`en`, `localePrefix: "always"`, `localeDetection: false`), domain-scoped message loader (`LOCALE_DOMAINS`, 12 JSON files per locale in `messages/{uk,en}/*.json`, 34 namespaces, 1,746 leaf keys each), and proxy path guards (3 unit tests) |
| `shared/labels` | `src/shared/labels/` | kernel + UI | `src/shared/labels/barcode-svg.ts:192`, `src/shared/labels/pdf-generator.ts:352`, `src/shared/labels/label-print-dialog.tsx:161` | Vector Code128/QR SVG preview, structured batch QR codecs, browser-local `pdf-lib` PDF generation (`thermal_58x40`, `thermal_100x50`, `custom`, `a4_sheet` <= 50), and `LabelPrintDialog` (2 unit tests) |
| `shared/polling` | `src/shared/polling/` | kernel | `src/shared/polling/query-provider.tsx:6`, `src/shared/polling/use-idle-visibility-gate.ts:5,6,71` | TanStack Query provider (`staleTime: 5_000`, `retry: 1`) and `useIdleVisibilityGate` (`9s` poll interval, `90s` idle timeout, visibility-pause) (1 unit test) |
| `shared/seo` | `src/shared/seo/` | kernel | `src/shared/seo/site-url.ts:5`, `src/shared/seo/metadata.ts:4,16` | Base URL resolver, `PRIVATE_ROBOTS` (`noindex, nofollow`), and `buildPublicPageMetadata()` with canonical, `hreflang`, and static `/og/rackloop-{locale}.png` cards (2 unit tests) |
| `shared/storage` | `src/shared/storage/` | kernel | `src/shared/storage/port.ts:3,24,66,134`, `src/shared/storage/uploadthing-adapter.ts:5` | `StoragePort` interface, JPEG/PNG/WebP magic-byte validator (`<= 2 MB`, SVG rejected), in-memory test adapter, and UploadThing v7 `UTApi` adapter (1 unit test) |
| `shared/ui` | `src/shared/ui/` | shared UI library | `src/shared/ui/index.ts` (31 primitive files) | Customized Radix + Tailwind v4 UI primitives, `WorkspaceShell`, `CommandPalette`, `RackLoopLogo`, `PublicHeader`/`PublicFooter`, zero-dep SVG charts, `ThemeProvider`, and WCAG contrast test (8 unit tests) |

### Implemented vertical domain modules (`src/modules/`)

Every domain module follows the 4-layer structure (`domain/`, `application/`, `infrastructure/`, `presentation/`) plus a public facade `index.ts` **and** a root-level `service.ts` composition root (re-exported via `export * from "./service"`).

| Module | Path | Tables owned / primary writes | Cross-module facade deps (`src`) | Wired at (`src/app/` & boot) | Tests (unit / integ.) | Responsibility |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `auth` | `src/modules/auth` | `users`, `sessions`, `accounts`, `verifications`, `auth_rate_limits` | none (base module) | `api/auth/[...all]`, auth/account/onboarding/invite/public pages, `workspace-guard.ts`, 25+ API routes | 5 / 2 | Better Auth email/password + Google OAuth, disabled built-in mutating endpoints, bidirectional email isolation, account settings, shared DB fixed-window rate limiter |
| `warehouses` | `src/modules/warehouses` | `warehouses`, `warehouse_memberships`, `warehouse_invitations` (plus cascade deletes in `warehouse-repository.ts:235-322`) | `auth` | `instrumentation.ts:47`, `layout.tsx`, `workspace-guard.ts`, onboarding/invite/staff/settings/public pages | 12 / 2 | Multi-tenant warehouse lifecycle, 9 operational roles + owner, active-role switcher + `ActiveWorkProviderPort`, Free quotas (1 custom / 5 seats), SHA-256 invites, sandbox advisory lock helpers, `lockWarehouseForUpdate` |
| `topology` | `src/modules/topology` | `zones`, `bins`, `bin_freeze_events`, `bin_freeze_holds`, `topology_bulk_rate_limit_events` | `warehouses`, `auth` | `instrumentation.ts:46`, `pricing`, `topology/*`, plus pickers/selectors in `audit`, `inbound`, `inventory`, `outbound`, `tasks` | 10 / 1 | Zones, 5-level bin addressing, bulk generator (<= 100/batch, 10/60s rate limit), lifecycle, soft freeze + origin-tagged `Freeze Hold`s, pure `search-params.ts` parser, `BinOccupancyPort` & `InventoryFreezeRedirectPort` |
| `catalog` | `src/modules/catalog` | `sku_categories`, `skus`, `sku_packaging`, `catalog_barcodes`, `batches`, `batch_hold_events`, `partners`, `upload_rate_limit_events` | `topology`, `warehouses`, `auth` | `instrumentation.ts:7`, `pricing`, `catalog/*`, `partners`, plus lookups in `audit`, `inbound`, `inventory`, `outbound` | 12 / 1 | SKUs (200 custom / 500 sandbox cap), categories, packaging conversions, unified barcode registry, batches + holds, partners, UploadThing thumbnails outside TX (15/60s), pure `search-params.ts` parser, `CatalogUsagePort` |
| `inventory` | `src/modules/inventory` | **Sole stock owner:** `putaway_rules`, `stock_quants`, `stock_ledger_entries`, `expected_commitments`, `inventory_write_rate_limit_events` | `warehouses`, `catalog`, `topology`, `auth` | `instrumentation.ts:25`, `inventory/*`, `inbound/quarantine` | 17 / 1 | Three-counter `Stock_Quant`, append-only double-entry ledger, FEFO/FIFO allocation, putaway cascade, virtual transfers, auditor redaction, 60/60s write rate limit, analytics read SQL, pure `search-params.ts` parser, sandbox seed/wipe/reconcile |
| `inbound` | `src/modules/inbound` | `asns`, `asn_lines`, `inbound_receipt_batches`, `quarantine_dispositions` | `auth`, `catalog`, `inventory`, `warehouses` | `instrumentation.ts:15`, `inbound/*`, `api/w/[warehouseId]/inbound/*` | 6 / 1 | ASN lifecycle, idempotent dock receiving, defect/quarantine dispositions, label metadata, inverted `InboundTaskCreationPort`, `useIdleVisibilityGate` polling |
| `outbound` | `src/modules/outbound` | `outbound_orders`, `outbound_order_lines`, `outbound_order_allocations`, `outbound_shipping_parcels`, `outbound_shipping_parcel_items`, `outbound_discrepancies` *(also writes `warehouse_tasks` in `cross-module-adapters.ts:457,563`)* | `auth`, `inventory`, `tasks`, `topology`, `warehouses` | `instrumentation.ts:36`, `outbound/*`, `api/w/[warehouseId]/outbound/*` | 10 / 2 | Outbound order lifecycle, VIP priority, FEFO snake-picking, short-pick soft-freeze & reallocation, Checker/Packer/Loader verification, parcels, supervisor holds |
| `tasks` | `src/modules/tasks` | `warehouse_tasks` | `auth`, `inventory`, `warehouses` | `instrumentation.ts:45`, `tasks/*`, `api/w/[warehouseId]/tasks`, `inbound/discrepancy`, `outbound` | 7 / 1 | Shared floor queue (`putaway`, `pick`, `putback`, `blind_recount`), `FOR UPDATE SKIP LOCKED` claims, single-active-task-per-worker invariant, cart-bound putback, reclaim/reassign |
| `audit` | `src/modules/audit` | `cycle_count_campaigns`, `cycle_count_campaign_bins`, `discrepancy_adjustments`, `discrepancy_adjustment_lines`, `unmatched_findings`, `audit_balance_view_logs` | `auth`, `inventory`, `tasks`, `topology`, `warehouses` | `instrumentation.ts:6`, `audit/*`, `topology/bins/[binId]`, 14 `api/w/[warehouseId]/audit/*` routes | 15 / 1 | Manual campaigns (<= 100 bins), blind recounts & unmatched findings, whole-bin adjustments, manual freeze holds, 24h prior-view secrecy logs, SoD badges, pure `search-params.ts` parser, raw-interval `useAuditPolling` |
| `sandbox` | `src/modules/sandbox` | Orchestrates deterministic reset/seed across 6 modules' tables + raw SQL on `auth_rate_limits` *(delegates `inventory` to facade)* | `auth`, `inventory`, `warehouses` | `onboarding`, `w/[warehouseId]/page.tsx`, `settings`, `api/sandbox`, `api/w/[warehouseId]/sandbox/*` | 4 / 1 | 1 solo Sandbox Warehouse per owner, owner-only reset preserving warehouse ID & balance-view logs, ~95-day relative-dated baseline, 60s / 10-per-day cooldowns, advisory lock `0x53425831` |
| `analytics` | `src/modules/analytics` | Read-only SQL projections over `warehouses` + ops tables + raw SQL on `auth_rate_limits` (`analytics_manual_refresh`) | `inventory` | `instrumentation.ts:1`, `w/[warehouseId]/page.tsx`, `analytics/page.tsx`, `api/w/[warehouseId]/analytics/*` | 4 / 1 | Role-adapted Operational Overview (`9s` / `90s` idle-gated polling, auditor redaction) and manual-refresh Analytical Dashboard (`5s` cooldown, advisory lock `0x414e4c31`) |

## Conventions (cited — the rules a new feature must match)

- **Module wiring, root `service.ts` & Biome 2 layer boundaries:** Biome `2.6.10` enforces `noImportCycles: "error"` (`biome.json:55`) and layer-specific `noRestrictedImports` overrides (`biome.json:59-196`) for `src/modules/*/domain/**`, `application/**`, `presentation/**`, and `src/app/**` + `src/proxy.ts`. Cross-module calls go through `@/modules/<target>` (`index.ts`), and each module concentrates composition/authz/tx wiring in `src/modules/<module>/service.ts`. Inverted cross-module ports are bound once at startup in `src/instrumentation.ts:50-268`.
- **Single-owner inventory writes:** Global `noRestrictedImports` blocks `@/shared/db/schema/inventory` and `@/shared/db/schema/inventory/*` outside `src/modules/inventory/infrastructure/**` and `src/shared/db/**` (`biome.json:45-76`). *(See known barrel-import gap in `Constraints & known tech-debt` below.)*
- **Error handling:** Use cases return typed `Result<TValue, AppError>` via `ok()` / `err()` / `createAppError()` with 11 machine codes in `APP_ERROR_CODES` (`INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, `TASK_ALREADY_CLAIMED`, `QUOTA_EXCEEDED`, `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `INTERNAL_ERROR`) — `src/shared/errors/index.ts:1-53`.
- **IDs & naming:** App-generated monotonic RFC 9562 UUIDv7 via `generateUuidV7()` (`src/shared/ids/index.ts:11-43`); non-abbreviated `snake_case` in SQL and `camelCase` in TypeScript (`AGENTS.md:27`).
- **Persistence, dual-driver factory & transactions:** `resolveDatabaseDriver()` picks `neon` (`DATABASE_DRIVER=neon` or `.neon.tech` URL) vs `pg` (`src/shared/db/client.ts:44-54`). On Neon, `neonConfig.webSocketConstructor = ws` configures `@neondatabase/serverless` WebSocket `Pool` (`src/shared/db/client.ts:65-72`); `drizzle-orm/neon-http` is banned everywhere (`biome.json:42-44`). Multi-row mutations use `withTransaction()` or `withResultTransaction()` (auto-rollbacks on `{ ok: false }`, `src/shared/db/transaction.ts:19-57`) with zero external HTTP calls inside `tx`.
- **Lock ordering & concurrency:** Root warehouse lock `lockWarehouseForUpdate` (`src/modules/warehouses/service.ts:245-269`) acquires `pg_try_advisory_xact_lock_shared` (namespace `0x53425831`, `src/modules/warehouses/infrastructure/sandbox-lock.ts:4-20,60-81`) for sandbox warehouses before `SELECT ... FOR UPDATE` on `warehouses`. Multi-row `stock_quants` locks sort deterministically via `compareStockQuantLockKeys` (`src/modules/inventory/domain/lock-keys.ts:37-73`) matching `ORDER BY location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC FOR UPDATE` (`src/modules/inventory/infrastructure/stock-quant-repository.ts:76,245-246`). Open task claims use `FOR UPDATE SKIP LOCKED` (`src/modules/tasks/infrastructure/warehouse-task-repository.ts:113-130,625-657`).
- **External I/O outside transactions:** Thumbnail uploads validate raster magic bytes (`src/shared/storage/port.ts:66`), rate-limit (15/60s via advisory lock), upload to UploadThing **outside** `withTransaction()`, and run compensating `deleteObject()` if the DB transaction fails (`src/modules/catalog/application/skus-use-cases.ts:77-111,175-289`).
- **Migrations:** 53 paired raw SQL migrations (`migrations/0001_init_foundation.{up,down}.sql` through `0053_create_analytics_composite_indexes.{up,down}.sql`, 106 files, 0 gaps) applied transactionally via `src/shared/db/migrate.ts:63-77,95-106`, tracked in `_schema_migrations`, and mirrored in `src/shared/db/schema/` (45 `pgTable` definitions, `drizzle.config.ts:4-10`).
- **Tests & CI:** Vitest `4.1.12` splits `unit` (`src/**/*.test.ts(x)`, excluding `*.integration.test.ts`, 141 files, `vitest.config.ts:16-21`) and `integration` (`*.integration.test.ts`, 15 files, 30s timeout, `vitest.config.ts:25-31`). Playwright `1.65.2` runs 11 spec files across `desktop-chromium` + `mobile-chromium` (Pixel 7) against `pnpm start` (`playwright.config.ts:15-30`, `tests/e2e/smoke.spec.ts` through `tests/e2e/workspace-route-render.spec.ts`). GitHub Actions CI (`.github/workflows/ci.yml`, verified by `src/ci-workflow.test.ts`) runs two jobs: `verify` (`ci.yml:13-74`: `typecheck`, `lint`, `test:unit`, `db:migrate -> db:rollback -> db:migrate`, `test:integration`, `build`) and `e2e-smoke` (`ci.yml:76-141`: Chromium Playwright `smoke.spec.ts` + `workspace-route-render.spec.ts` against `postgres:18-alpine`).
- **i18n, SEO & caching posture:** `uk` default + `en` (`localePrefix: "always"`, `localeDetection: false`, `src/shared/i18n/routing.ts:3-8`); 12 domain-scoped JSON files per locale (`messages/{uk,en}/*.json`), 34 top-level namespaces, and 1,746 leaf keys verified in 100% key and placeholder parity via `src/shared/i18n/load-messages.ts` and `messages-parity.test.ts`. Zero `use cache` / `revalidate` usage in `src/app/`; all 39 rendered pages and `w/[warehouseId]/layout.tsx` set `dynamic = "force-dynamic"`. Public routes call `buildPublicPageMetadata()` (`src/shared/seo/metadata.ts:16`); private routes set `PRIVATE_ROBOTS` + proxy `X-Robots-Tag: noindex, nofollow` (`src/proxy.ts:32-34`).

## Datastores

| Store | Engine | Accessed via | Notes |
| :--- | :--- | :--- | :--- |
| Primary WMS Database (local dev) | PostgreSQL `18` (`postgres:18-alpine`, `docker-compose.yml:3`) | Drizzle ORM `0.45.4` over `pg` `8.23.1` (`src/shared/db/client.ts:74-78`) | Host port `${POSTGRES_PORT:-5433}:5432` (`docker-compose.yml:11`), matching `drizzle.config.ts:9` fallback (`127.0.0.1:5433`) |
| Primary WMS Database (CI) | PostgreSQL `18` (`postgres:18-alpine`, `.github/workflows/ci.yml:20`) | Drizzle ORM `0.45.4` over `pg` `8.23.1` | Port `5432` (`ci.yml:26,34`); hosts 45 tables across 53 migrations |
| Primary WMS Database (production) | Neon Free PostgreSQL `18` (`$0/mo`, 1 GB, 100 CU-hrs/mo, 5-min scale-to-zero) | Drizzle ORM `0.45.4` over `@neondatabase/serverless` `1.2.2` WebSocket `Pool` + `ws` (`src/shared/db/client.ts:65-72`) | `drizzle-orm/neon-http` banned (`biome.json:42-44`) |
| Optional SKU Thumbnail Storage | UploadThing Free (`$0/mo`, 2 GB) | `StoragePort` (`src/shared/storage/uploadthing-adapter.ts:5`) | JPEG/PNG/WebP magic-byte validated `<= 2 MB`; never called inside `withTransaction()` |

## Frontend / UI foundation

> Code inventory of what exists today; design-side canon (tool: `code`, posture: `responsive-both`, RackLoop brand direction, and interaction rules) lives in [`docs/design-system.md`](design-system.md).

- **Component library / design system:** In-repo `src/shared/ui/` (31 primitive files + `index.ts`) built on Radix UI (`react-dialog`, `react-checkbox`, `react-popover`, `react-dropdown-menu`), `lucide-react` `1.88.0`, and `motion` `15.0.1` (`rackloop-logo.tsx:3` only), plus `LabelPrintDialog` in `src/shared/labels/label-print-dialog.tsx:161`.
- **Design tokens (`src/app/globals.css:3-56`):** Tailwind CSS `4.3.5` `@theme` tokens (Light defaults + `.dark` overrides) for Industrial Slate + Cobalt palette (`--color-surface*`, `--color-ink*`, `--color-border`, `--color-accent*`, `--color-nav-active-*`, paired `info`/`success`/`warning`/`danger`), radii (`--radius-sm/md/lg`), and fonts `--font-sans` (`Inter`) / `--font-display` (`Manrope`) loaded via `next/font/google` with `cyrillic`+`latin` subsets in `src/app/[locale]/layout.tsx:12-22`. WCAG 2.1 AA `>= 4.5:1` contrast ratios are asserted by `src/shared/ui/contrast.test.ts:35-92`.
- **Styling approach:** Tailwind CSS v4 utility-first (`@import "tailwindcss";` in `src/app/globals.css:1`, `@tailwindcss/postcss` in `postcss.config.mjs:1`) with input-safe default arrow cursor preserving `cursor: text` on inputs/textareas/contenteditable (`src/app/globals.css:58-78`).
- **Shared primitives (`src/shared/ui/`):**
  - Layout, brand & navigation: `WorkspaceShell`, `PublicHeader`, `PublicFooter`, `RackLoopLogo`, `CommandPalette`, `AuthCard`, `ActiveCartBanner`, `ThemeProvider`, `PageSkeleton`, `EmptyState`.
  - Forms & inputs: `Button`, `TextField`, `TextAreaField`, `SelectField`, `CheckboxField`, `RoleCheckboxGroup`, `ImageUploadField`, `BarcodeScanInput`, `FilterBar`.
  - Feedback, overlays & display: `StatusBadge`, `ErrorAlert`, `Toast`, `ConfirmDialog`, `FormDialog`, `SimulatedUpgradeDialog`, `DataTable`, `MediaThumbnail`, `MetricCard`.
  - Zero-dep visualizations: `ZoneFillBarChart` (HTML/CSS bars), `AbcParetoChart` (inline SVG, top 12 SKUs), `DailyFlowChart` (inline SVG multi-series with partial-today dashed segment).
- **State / data-fetching:** Server Components + Server Actions (`useActionState` / `react-hook-form` + `@hookform/resolvers` + Zod 4) + `PollingQueryProvider` wrapping `src/app/[locale]/w/[warehouseId]/layout.tsx:24-46`. `useIdleVisibilityGate` (`9s` interval / `90s` idle timeout / hidden-tab pause, `src/shared/polling/use-idle-visibility-gate.ts:5-6,71`) gates live polling in `inbound`, `outbound`, `tasks`, and `analytics` overview (`audit` uses raw `setInterval` in `use-audit-polling.ts:40`). Analytical Dashboard sets `refetchInterval: false`.
- **Closest UI precedents:** Authenticated workspace page `src/app/[locale]/w/[warehouseId]/layout.tsx:11-46` + module clients (`src/modules/inbound/presentation/asn-directory-client.tsx`, `src/modules/analytics/presentation/operational-overview-client.tsx`); public page `src/app/[locale]/page.tsx:13-91` + `PublicHeader`/`PublicFooter`.

## Where things live / closest precedents

- **Strict 4-layer CRUD + IoC feature:** `src/modules/topology/` — cleanest facade (zero `infrastructure/*` re-exports), `warehouse -> zone/bin` locking, advisory-locked pre-flight rate limit, and `noop*` IoC port defaults.
- **Transactional workflow + polling feature:** `src/modules/inbound/` — dedicated `lookup-repository.ts`, `withResultTransaction` wrapping `@/modules/inventory` facade writes, idempotency keys, `useIdleVisibilityGate`, and unit + concurrency integration tests.
- **Read-model / dashboard projection:** `src/modules/analytics/` — zero Drizzle/schema imports in `service.ts`, pure `domain/` math, role-scoped redaction, advisory-locked manual refresh cooldown.
- **Single-owner ACID ledger & cross-module `*InTx` facade:** `src/modules/inventory/` — deterministic 5-column `FOR UPDATE` lock ordering, split external vs trusted `*InTx` API, auditor redaction.
- **External object-storage I/O outside TX:** `src/modules/catalog/` — magic-byte validation, rate limit, UploadThing upload outside `withTransaction()`, compensating delete on TX failure.
- **Database schema + migration:** `migrations/NNNN_<verb>_<entity>.{up,down}.sql` (paired raw SQL) mirrored in `src/shared/db/schema/<domain>.ts` and exported from `src/shared/db/schema/index.ts`.
- **Tests:** unit `src/**/*.test.ts(x)`, PostgreSQL integration `src/**/*.integration.test.ts`, Playwright E2E `tests/e2e/<slug>.spec.ts`.
- **User-facing copy (`uk` default, `en`):** 12 domain-scoped JSON catalogs per locale in `messages/uk/*.json` and `messages/en/*.json` loaded via `src/shared/i18n/load-messages.ts` (`LOCALE_DOMAINS`, 1:1 key & `{placeholder}` parity enforced by `messages-parity.test.ts`).

## Constraints & known tech-debt

- **Strict `$0` hosting ceiling & no `neon-http`** (`docs/adr/0001`, `docs/adr/0003`, `biome.json:42-44`) — Vercel Free + Neon Free + UploadThing Free; pooled WebSocket `Pool` only.
- **Next.js 16 Turbopack Windows workaround** (`next.config.ts:8-10`) — `experimental.turbopackPluginRuntimeStrategy: "forceWorkerThreads"` prevents loopback TCP child-process `EACCES` on Windows/Node 26.
- **Biome `noRestrictedImports` gaps (actual enforcement vs. ADR-0002 intent):**
  - Blocking `@/shared/db/schema/inventory` does **not** block barrel imports from `@/shared/db/schema` (`biome.json:45-53`). Consequently, `src/modules/warehouses/infrastructure/warehouse-repository.ts:3-42` imports inventory tables (`stockQuants`, `stockLedgerEntries`, `expectedCommitments`, `putawayRules`) plus all other modules' tables for `deleteWarehouseCascade` (omitting rate-limit tables `inventoryWriteRateLimitEvents`, `topologyBulkRateLimitEvents`, `uploadRateLimitEvents`).
  - No Biome override restricts `src/modules/*/infrastructure/**`, and all 11 modules keep a root-level `service.ts` (outside the 4-layer diagram in `src/modules/AGENTS.md`); `warehouses/index.ts:1-6` and `inventory/index.ts:2-28` re-export directly from `./infrastructure/*`.
- **Cross-module write / boundary drift to watch:**
  - `src/modules/outbound/infrastructure/cross-module-adapters.ts:457,563` inserts directly into `warehouse_tasks` instead of calling `@/modules/tasks` facade.
  - `src/modules/sandbox/infrastructure/sandbox-wipe-and-seed-repository.ts:13-49` directly writes/wipes tables of 6 other modules (keeping `inventory` behind its facade); `sandbox/infrastructure/cooldown-repository.ts:52,123,132` and `analytics/infrastructure/refresh-cooldown-repository.ts:39,51` write raw SQL to `auth_rate_limits`; `audit/infrastructure/rate-limit-adapter.ts:22` reuses `scope: "outbound_write"`.
  - `src/modules/audit/` has the broadest layer drift: `domain/schemas.ts:1` imports `zod`, `application/ports.ts:1-3,15-16` imports `@/shared/db/*`, `service.ts:34-35,713` runs inline Drizzle queries and re-exports `getDatabase`, `use-audit-polling.ts:40` uses raw `setInterval` instead of TanStack Query, and `service.ts:261-263` maps `short_pick_freeze` to `cycle_count_campaign`.
  - Large root `service.ts` files: `inventory/service.ts` (1,256 lines), `catalog/service.ts` (872 lines), `audit/service.ts` (713 lines), `topology/service.ts` (712 lines), `outbound/service.ts` (648 lines), `tasks/service.ts` (584 lines), `warehouses/service.ts` (519 lines), `inbound/service.ts` (509 lines).
- **Shared-package & API edge-case debt:**
  - `src/shared/labels/label-print-dialog.tsx:207` directly `fetch`es `/api/w/${warehouseId}/inbound/labels/metadata`, coupling `src/shared/labels/` to an `inbound` route.
  - `src/app/api/w/[warehouseId]/{inbound,outbound,tasks,audit}/**` omit explicit `Cache-Control: no-store` (only `sandbox` and `analytics` API routes set it via `src/app/api/sandbox/_http.ts:4`).
  - `src/app/not-found.tsx` and `src/app/global-error.tsx` hardcode Ukrainian `<html lang="uk">` without attaching `Manrope`/`Inter` font variables.
  - 7 workspace pages (`analytics`, `topology/bins/[binId]`, `audit/campaigns/[campaignId]`, `audit/recounts`, `audit/recounts/[taskId]`, `audit/adjustments`, `audit/adjustments/[adjustmentId]`) have no sibling `loading.tsx`.
  - Test helpers inside production `infrastructure/`: `src/modules/sandbox/infrastructure/test-user-factory.ts` and `src/modules/analytics/infrastructure/analytics-benchmark.fixture.ts`.
  - `src/shared/db/schema/inventory.ts` exports no `$inferSelect`/`$inferInsert` types; `src/shared/db/schema/auth.ts` omits `VerificationRecord`.
  - `src/shared/ui/index.ts` omits `COMMAND_PALETTE_GROUP_ORDER`/`orderCommandPaletteEntries`; `src/shared/polling/index.ts` omits `attachIdleVisibilityGate`.
  - `src/app/[locale]/page.tsx:78-90` routes both `startFreeCta` and `trySandboxCta` to `/${locale}/sign-up`; `src/modules/warehouses/presentation/module-access.ts:3` retains legacy `UPCOMING_MODULE_SEGMENTS = ["inventory", "audit"]` and `src/app/[locale]/w/[warehouseId]/[module]/page.tsx` placeholder route.
  - `VALID_UNPREFIXED_FIRST_SEGMENTS` (`src/shared/i18n/proxy-guard.ts:4-17`) must stay manually synced with unprefixed top-level App Router routes.
  - `docker-compose.yml:11` and `drizzle.config.ts:9` default to local port `5433`, whereas `.github/workflows/ci.yml:26,34` uses `5432`.

## Reconciliation with the authored architecture doc

No authored `docs/architecture.md` or `ARCHITECTURE.md` exists; this map is reconciled with `CLAUDE.md`, `AGENTS.md`, `src/modules/AGENTS.md`, `src/shared/AGENTS.md`, `docs/design-system.md`, `docs/roadmap.md`, and locked ADRs `docs/adr/0001`–`0003` (all authoritative and untouched). Drift detected in supporting docs (not overwritten by `survey`):

- `CLAUDE.md` & `src/modules/AGENTS.md`: list a 3-column `stock_quants` lock order (`location_id, sku_id, batch_id NULLS FIRST`), whereas `src/modules/inventory/domain/lock-keys.ts` and `stock-quant-repository.ts:76,245-246` lock on 5 columns (`location_id, location_type, sku_id, batch_id NULLS FIRST, quality_status`); also omit root `service.ts` and `src/instrumentation.ts`.
- `src/shared/AGENTS.md`: omits `labels/` and `seo/` packages and still marks `ui/`, `polling/`, and `storage/` as future placeholders.
- `docs/roadmap.md`: marks Steps 1–12 `shipped` and Step 13 (`ui-ux-overhaul-and-guide`) `spec'd` (SAD + ADRs `0001`–`0006` now committed at `cddfa06`), while retaining minor historical prose drift in older Wave/Decisions notes.
