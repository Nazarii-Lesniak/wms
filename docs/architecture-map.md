---
status: current
mode: greenfield-bootstrap
updated_at: "2026-12-06"
reflects_commit: "8285ee3"
language: "typescript 7 (node 26)"
build_cmd: "pnpm build"
test_cmd: "pnpm test:unit"
lint_cmd: "pnpm lint"
migration_tool: "sql-runner (paired up/down SQL + drizzle-kit 0.31+)"
frontend: "next.js 16.4+ + tailwind css 4.2+ + shadcn/ui + motion 12 + next-intl 4"
---

# Architecture map — wms

> The **target greenfield foundation** (`mode: greenfield-bootstrap`), produced by `survey` from
> `docs/idea-brief.md` and read by `roadmap` / `scaffold` / `specify` / `design` / `data-model` /
> `implement`. Refresh with `survey` after `scaffold` materializes the skeleton or when the repo
> drifts past `reflects_commit`.

## Stack

- Language / runtime: **Node.js 26 LTS (`26.x`)** (`engines.node: "26.x"`), **TypeScript `7.0` / `7.1`** (`strict: true`, `noUncheckedIndexedAccess: true`), **PNPM `10.x+`** (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`)
- Frameworks & core libraries:
  - Web framework: **Next.js `16.4+`** (App Router, Turbopack, `src/proxy.ts`) (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`)
  - Database & ORM: **PostgreSQL `18.7`** (Docker `postgres:18-alpine` locally; **Neon Free PG 18** in prod), **Drizzle ORM `0.45+`**, **`pg` `8.x`**, **`@neondatabase/serverless` `1.0+`** (pooled WebSocket driver only), **`drizzle-kit` `0.31+`** (`docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md`)
  - Authentication: **Better Auth `1.7+`** (Drizzle PostgreSQL adapter; Email + Username + Password + Google OAuth; `emailVerified` column ready, no verification email gate) (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`)
  - Validation & forms: **Zod `4.6+`**, **`react-hook-form` `7.x`**, **`@hookform/resolvers` `^5.0.0`** (required for Zod 4 type compatibility), hybrid `useActionState` + RHF pattern (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`)
  - UI, styling & i18n: **Tailwind CSS `4.2+`** (`@theme` tokens), **shadcn/ui (Radix)**, **Motion `12.x`**, **`next-themes` `0.4+`**, **`next-intl` `4.x`** (`uk` default, `en`) (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`)
  - Server state & uploads: **TanStack Query `5.x` (`5.90+`)** (with visibility + 90s idle-gated 8–10s polling), **UploadThing `7.x`** Free (2 GB) behind `StoragePort` (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`)
  - Testing & quality: **Vitest `4.x`** (unit + Docker Postgres 18 integration), **Playwright `1.58+`** (desktop + mobile E2E), **Biome `2.x`** (replaces ESLint + Prettier; formatting, linting, import-cycle checks, and layer-boundary enforcement) (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`, `docs/adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md`)
- Build / test / lint / migrate commands (target baseline for `scaffold` and `implement`):
  - Build: `pnpm build` (`next build`)
  - Typecheck: `pnpm typecheck` (`tsc --noEmit`)
  - Lint & format check (incl. boundaries): `pnpm lint` (`biome check .`)
  - Unit tests: `pnpm test:unit` (`vitest run --project unit`)
  - Integration tests (Docker Postgres 18): `pnpm test:integration` (`vitest run --project integration`)
  - E2E tests: `pnpm test:e2e` (`playwright test`)
  - Migrations: `pnpm db:migrate` (apply pending `.up.sql`) / `pnpm db:rollback` (revert latest `.down.sql`)

## C4 — system as it is

```mermaid
C4Container
    title Target greenfield baseline containers — wms
    Person(evaluator, "Evaluator / Warehouse Team", "Uses mobile or desktop web UI in Ukrainian (uk) or English (en) across 8 operational roles")
    Container(web_app, "WMS Web Application", "Next.js 16.4+ App Router, TypeScript 7, Node 26", "App Router Modular Domain monolith: thin src/app shell + 11 vertical domain modules under src/modules + shared kernel")
    ContainerDb(postgres, "Primary Warehouse Database", "PostgreSQL 18.7 (Docker local / Neon Free prod)", "Multi-tenant warehouse_id-isolated tables: auth, topology, catalog, three-counter Stock_Quant, immutable Stock_Ledger, documents, tasks, audit")
    System_Ext(google_oauth, "Google OAuth", "External identity provider for Better Auth social sign-in")
    System_Ext(uploadthing, "UploadThing Free Storage", "Optional <=2 MB SKU thumbnail object storage behind StoragePort")
    Rel(evaluator, web_app, "Interacts via HTTPS, Server Actions, and idle/visibility-gated polling")
    Rel(web_app, postgres, "Reads and runs interactive FOR UPDATE transactions via Drizzle ORM over pooled TCP/WebSocket")
    Rel(web_app, google_oauth, "Authenticates OAuth users via Better Auth 1.7+")
    Rel(web_app, uploadthing, "Uploads optional SKU thumbnails via StoragePort outside DB transactions")
```

## Module inventory

Target baseline modules under `src/modules/` (to be materialized by `/sdd:scaffold` and populated per feature):

| Module | Path | Layers | Wired at | Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| `auth` | `src/modules/auth` | domain / application / infrastructure / presentation | `src/app/api/auth/[...all]/route.ts`, `src/proxy.ts` | Better Auth 1.7+ identity (Google OAuth + Email/Username/Password), sessions, active role context |
| `warehouses` | `src/modules/warehouses` | domain / application / infrastructure / presentation | `src/app/[locale]/(workspace)/` | Multi-tenant warehouses, Free tier quotas (1 custom + 1 Sandbox, 200 SKUs, 100 bins, 5 seats), RBAC assignments, Owner-only verbatim Danger Zone deletion |
| `topology` | `src/modules/topology` | domain / application / infrastructure / presentation | `src/app/[locale]/(workspace)/topology/` | Zones, 5-level bin hierarchy (`Zone -> Aisle -> Rack -> Tier -> Slot`), weight/dimension limits, static/dynamic modes, `pick_sequence`, soft `is_frozen` lock |
| `catalog` | `src/modules/catalog` | domain / application / infrastructure / presentation | `src/app/[locale]/(workspace)/catalog/` | SKUs, categories, `SKU_Packaging` base-UoM conversions, batches & batch holds, suppliers/clients, optional thumbnail upload via `StoragePort` |
| `inventory` | `src/modules/inventory` | domain / application / infrastructure / presentation | `src/modules/inventory/index.ts` | **Sole stock owner:** three-counter `Stock_Quant` (`on_hand`, `allocated`, `expected`), immutable zero-sum `Stock_Ledger`, virtual transit/system locations (`cart_user_<id>`, `external_supplier`, `shipped`, `lost_and_found`), putaway & FEFO/FIFO allocation engines |
| `inbound` | `src/modules/inbound` | domain / application / infrastructure / presentation | `src/app/[locale]/(workspace)/inbound/` | Inbound ASNs (`Draft -> Expected -> In Receiving -> Received/Discrepancy -> Closed`), receiving terminal, defect/quarantine/surplus/shortage handling |
| `outbound` | `src/modules/outbound` | domain / application / infrastructure / presentation | `src/app/[locale]/(workspace)/outbound/` | Outbound orders (`New -> Allocated -> In Picking -> Picked -> Checked -> Packed -> Shipped` or `Cancelled`), bound transit reservations, short-ship completion, post-pick `Putback` triggers |
| `tasks` | `src/modules/tasks` | domain / application / infrastructure / presentation | `src/app/[locale]/(workspace)/tasks/` | Task queue (`Created -> Queued -> In Progress -> Completed/Short-Picked/Cancelled`), priority/VIP & role filtering, atomic `SKIP LOCKED` claiming, putaway/snake-pick/putback execution |
| `audit` | `src/modules/audit` | domain / application / infrastructure / presentation | `src/app/[locale]/(workspace)/audit/` | Blind cycle counts, short-pick recounts, supervisor approval adjustments, mandatory Reason Codes |
| `sandbox` | `src/modules/sandbox` | domain / application / infrastructure / presentation | `src/app/[locale]/(workspace)/sandbox/` | 1-click resettable Sandbox Warehouse seeder, evaluator Role Switcher controls, Active Task/Cart banner state |
| `analytics` | `src/modules/analytics` | application / infrastructure / presentation | `src/app/[locale]/(workspace)/dashboard/` | Read-only operational and analytical dashboard projections (fill rate, ABC, dead stock, active tasks, document progress) |

## Conventions (cited — the rules a new feature must match)

- **Module wiring & layer boundaries:** Four internal layers (`domain`, `application`, `infrastructure`, `presentation`) plus one public `index.ts` facade per module; `src/app/` is routing-only; Biome 2.x `overrides` (`noRestrictedImports` + `noImportCycles`) mechanically block illegal layer imports, deep cross-module imports, and `drizzle-orm/neon-http` — decided in `docs/adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md` (target config: `biome.json`).
- **Single-owner stock writes:** Only `src/modules/inventory` may write to `stock_quants` and `stock_ledger`; Biome forbids importing `@/shared/db/schema/inventory` outside `src/modules/inventory/infrastructure/**` and `src/shared/db/**` — decided in `docs/adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md` and `docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md`.
- **Error handling:** Use cases return typed `Result<T, AppError>` with stable machine error codes (`INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, `TASK_ALREADY_CLAIMED`, `QUOTA_EXCEEDED`, `VALIDATION_ERROR`, `FORBIDDEN`); `presentation/` maps codes to localized `uk`/`en` user-friendly messages and never exposes raw SQL or backend stack traces — decided in `docs/idea-brief.md` §5 and `docs/adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md` (target: `src/shared/errors/`).
- **IDs & naming:** App-generated time-sortable **UUIDv7** stored in native Postgres `uuid` columns; non-abbreviated `snake_case` in SQL and non-abbreviated `camelCase` in TypeScript (no shorthand like `qty`, `loc`, `wh`, `usr`, `err`; canonical domain acronyms `id`, `sku`, `asn`, `uom` remain glossary terms) — decided in `docs/idea-brief.md` §5 and `docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md` (target: `src/shared/ids/`).
- **Persistence, transactions & lock ordering:** Dual-driver factory (`pg.Pool` locally, `@neondatabase/serverless` WebSocket `Pool` on Neon; `neon-http` strictly forbidden); all multi-row or read-then-write mutations run inside `withTransaction(async (tx) => ...)` with zero external HTTP calls inside `tx`; task claiming uses `FOR UPDATE SKIP LOCKED`; multi-row `stock_quants` locks sort `ORDER BY location_id ASC, sku_id ASC, batch_id ASC NULLS FIRST FOR UPDATE`; cross-table lock hierarchy is `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`; every domain table carries `warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE` and every repository method takes explicit verified `warehouseId`; DB enforces `PK`/`FK`/`UNIQUE`/`CHECK` constraints (`quantity_on_hand >= 0`, `quantity_allocated >= 0`, `quantity_expected >= 0`, `quantity_allocated <= quantity_on_hand` on physical bins) with zero business-logic triggers or stored procedures — decided in `docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md` (target: `src/shared/db/`).
- **Migrations:** Paired raw SQL files `migrations/NNNN_<verb>_<entity>.up.sql` + `migrations/NNNN_<verb>_<entity>.down.sql` executed transactionally via `pnpm db:migrate` / `pnpm db:rollback` (tracked in `_schema_migrations`), paired with Drizzle TypeScript schemas in `src/shared/db/schema/` and `drizzle-kit` `0.31+` as a dev diff helper; `/sdd:data-model` stages feature-local pairs under `docs/features/<slug>/migrations/` promoted by `/sdd:implement` — decided in `docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md` (target: `migrations/`, `src/shared/db/migrate.ts`).
- **Tests:** Vitest `4.x` split into `unit` (pure `domain/` tests, no DB, `*.test.ts`) and `integration` (real Docker PostgreSQL 18 tests verifying `FOR UPDATE` contention, lock ordering, and zero-sum ledger reconciliation, `*.integration.test.ts`), plus Playwright `1.58+` E2E smoke tests (`tests/e2e/`) across desktop and mobile viewports — decided in `docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md` (target: `vitest.config.ts`, `playwright.config.ts`).
- **Inter-module communication:** Synchronous in-process calls strictly through `src/modules/<target>/index.ts` public facades, passing the caller's active `tx` handle when atomic cross-module persistence is required; zero direct imports of another module's `domain/`, `application/`, `infrastructure/`, or `presentation/` internals — decided in `docs/adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md`.
- **UI / styling & polling:** Tailwind CSS `4.2+` `@theme` tokens + shadcn/ui (Radix) + Motion `12.x` + `next-themes` `0.4+` + `next-intl` `4.x` (`uk` default, `en`) + TanStack Query `5.90+` wrapped in `useIdleVisibilityGate(90_000)` (8–10s polling paused when tab hidden or idle >=90s) — decided in `docs/idea-brief.md` §5 and `docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md` (target: `src/shared/ui/`, `src/shared/polling/`).
- **Git, comments & agent docs:** Conventional Commits with scope; `why`-only comments for non-obvious invariants; root `CLAUDE.md` + distributed `AGENTS.md` files across root, `src/modules/`, and `src/shared/` — decided in `docs/idea-brief.md` §5 and `docs/raw-draft.md` §8.5.

## Datastores

| Store | Engine | Accessed via | Notes |
| :--- | :--- | :--- | :--- |
| Primary WMS Database (local dev & CI) | PostgreSQL `18.7` (`postgres:18-alpine` via Docker Compose) | Drizzle ORM `0.45+` over `pg` `8.x` (`pg.Pool`) | Supports full interactive `SELECT ... FOR UPDATE` & `SKIP LOCKED`; hosts `_schema_migrations` |
| Primary WMS Database (production) | Neon Free PostgreSQL `18` (`$0/mo`, 1 GB, 100 CU-hrs/mo, 5-min scale-to-zero) | Drizzle ORM `0.45+` over `@neondatabase/serverless` `1.0+` WebSocket `Pool` | `drizzle-orm/neon-http` is banned by Biome; idle/visibility-gated polling protects CU-hr budget |
| Optional SKU Thumbnail Storage | UploadThing `7.x` Free (`$0/mo`, 2 GB) | `StoragePort` adapter (`src/shared/storage/`) | <=2 MB single SKU thumbnail; swappable to Neon Free S3 Object Storage (5 GB) in one adapter file; never called inside DB transactions |

## Frontend / UI foundation

> Target UI foundation established by `survey` (visual tokens, brand palette, typography, and component inventory will be canonized in `docs/design-system.md` by `/sdd:design-system`).

- **Component library / design system:** shadcn/ui (Radix UI primitives) customized inside `src/shared/ui/` — decided in `docs/idea-brief.md` §5 and `docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`.
- **Design tokens:** Tailwind CSS `4.2+` `@theme` tokens (colors, subtle rounding radii, spacing, non-Geist/non-mono readable typography, Light + Dark themes via `next-themes` `0.4+`) — target file `src/app/globals.css`, decided in `docs/idea-brief.md` §5.
- **Styling approach:** Tailwind CSS `4.2+` utility-first styling + Motion `12.x` (desktop-rich micro-interactions, reduced motion on mobile) + input-safe arrow-cursor default preserving text selection — decided in `docs/idea-brief.md` §5 and `docs/raw-draft.md` §8.2.
- **Shared primitives (target):** Click-accordion collapsible/resizable sidebar (icon-rail popover when collapsed), adaptive mobile/desktop workspace shell, 3-way barcode input (USB keyboard-wedge + mobile camera + 1-tap Simulate Scan), Active Task/Cart role-switch warning banner, layout-matched Suspense skeletons, SVG/CSS 3D isometric box-loop logo — target path `src/shared/ui/`, decided in `docs/idea-brief.md` §5.
- **State / data-fetching:** Server Components for initial page loads, Server Actions + Hybrid Zod forms (`useActionState` for simple forms; `react-hook-form` `7.x` + `@hookform/resolvers` `^5.0.0` for complex multi-line forms) for mutations, TanStack Query `5.90+` with visibility + 90s idle-gated 8–10s polling (`src/shared/polling/`) for live queues/dashboards — decided in `docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`.
- **Closest UI precedent:** Greenfield — first materialized workspace shell and health screen from `/sdd:scaffold` + `/sdd:design-system` will become the UI precedent.

## Where things live / closest precedents

- A new business capability → `src/modules/<domain>/{domain,application,infrastructure,presentation}` + public barrel `src/modules/<domain>/index.ts`, with thin route wiring in `src/app/[locale]/...` (`docs/adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md`).
- A new database schema change → staged first in `docs/features/<slug>/migrations/NN_<verb>_<entity>.{up,down}.sql` by `/sdd:data-model`, then promoted into `migrations/` and mirrored in `src/shared/db/schema/` during `/sdd:implement` (`docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md`).
- A new screen or shared UI primitive → composed from `src/shared/ui/` and registered back into `docs/design-system.md` once `/sdd:design-system` runs (`docs/idea-brief.md` §5).
- User-facing copy (`uk` default, `en`) → `messages/uk.json` and `messages/en.json` via `next-intl` `4.x`, subject to owner stage-gated copy approval (`docs/idea-brief.md` §5).

## Constraints & known tech-debt

- **Strict `$0` hosting ceiling** (`docs/idea-brief.md` §5, §6) — Every architectural choice must fit Vercel Free + Neon Free (1 GB storage, 100 CU-hrs/mo, 5-min scale-to-zero) + UploadThing Free (2 GB); no paid queues, Redis, or email servers.
- **No stateless `neon-http` driver** (`docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md`) — Always use pooled WebSocket connections on Neon (`@neondatabase/serverless` `Pool`) so interactive `SELECT ... FOR UPDATE` transactions work; banned in `biome.json`.
- **Zod 4 + React Hook Form resolver floor** (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`) — Must install `@hookform/resolvers` `^5.0.0` (older v3/v4 resolvers are incompatible with Zod 4.6+).
- **TypeScript 7 + Biome 2 compatibility** (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`) — TypeScript 7 removes legacy `lib/typescript.js`; do not introduce ESLint plugins or tools that depend on the JS Compiler API; keep Next.js `16.4+` native `tsc` CLI and Biome `2.x`.
- **Next.js 16 runtime conventions** (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`) — Use `src/proxy.ts` (not deprecated `middleware.ts`), never opt authenticated or `warehouse_id`-scoped queries into `use cache`, and avoid relying on `response.statusText` under Node.js 26 HTTP/2 `fetch`.
- **Better Auth 1.7+ schema & plugin alignment** (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`) — Keep all `@better-auth/*` packages aligned on the exact same `1.7.x` minor version and include the 1.7 `account.issuer` column in auth migrations.
- **Per-feature copy approval & deferred Landing copy** (`docs/idea-brief.md` §5) — Meaningful `uk`/`en` UI copy requires owner approval per feature; Landing Page marketing copy is authored last.

## Reconciliation with the authored architecture doc

No authored `docs/architecture.md` or `ARCHITECTURE.md` exists in this greenfield repository; this map (backed by `docs/idea-brief.md` and `docs/adr/0001`–`0003`) is the canonical architecture reference.
