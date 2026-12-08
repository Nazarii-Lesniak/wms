---
status: current
mode: current
updated_at: "2026-12-08"
reflects_commit: "645d1cb"
language: "typescript 7.0.2 (node 26.x)"
build_cmd: "pnpm build"
test_cmd: "pnpm test:unit"
lint_cmd: "pnpm lint"
migration_tool: "sql-runner (src/shared/db/migrate.ts + drizzle-kit 0.31.11)"
frontend: "next.js 16.5.0 + react 19.3.1 + tailwind css 4.3.5 + next-intl 4.16.3 + next-themes 0.4.6"
---

# Architecture map — wms

> The **current** architecture (what exists today in the materialized `_scaffold` skeleton), produced
> by `survey` and read by `specify` / `design` / `data-model` / `implement`. Refresh with `survey`
> when the repo drifts past `reflects_commit`. Locked foundation decisions remain in
> `docs/adr/0001`–`0003` and engineering contracts in `CLAUDE.md` / `AGENTS.md`.

## Stack

- **Language / runtime:** Node.js `26.x` (`package.json:7`), TypeScript `7.0.2` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowJs: false`, `tsconfig.json:5-9`), PNPM `>=10.0.0` (`package.json:8`, CI pinned to PNPM 12 in `.github/workflows/ci.yml:44`).
- **Installed frameworks & core libraries (`package.json:25-52`):**
  - Web framework: Next.js `16.5.0` (App Router, Turbopack, `typedRoutes: true`, `experimental.turbopackPluginRuntimeStrategy: "forceWorkerThreads"`, `next.config.ts:6-12`; proxy entrypoint `src/proxy.ts:1-8`), React `19.3.1` / React DOM `19.3.1`.
  - Database & ORM: PostgreSQL `18` (`postgres:18-alpine` in `docker-compose.yml:3` and `.github/workflows/ci.yml:20`; Neon Free PG 18 in prod), Drizzle ORM `0.45.4`, `pg` `8.23.1`, `@neondatabase/serverless` `1.2.2` + `ws` `8.23.1` (pooled WebSocket driver only), `drizzle-kit` `0.31.11`, `tsx` `4.23.15`, `dotenv` `18.0.10`.
  - Validation, UI & i18n: Zod `4.6.7`, Tailwind CSS `4.3.5` (`@tailwindcss/postcss` `4.3.5`, `postcss.config.mjs:1`), `next-intl` `4.16.3` (`uk` default, `en`), `next-themes` `0.4.6`.
  - Quality & testing: Biome `2.6.10` (`biome.json:1`), Vitest `4.1.12` (`vitest.config.ts:10`), Playwright `1.65.2` (`playwright.config.ts:5`).
- **Locked libraries queued for upcoming roadmap steps (not yet installed in `package.json`):** Better Auth `1.7+` (Step 2), shadcn/ui Radix primitives + Motion `12.x` + `react-hook-form` `7.x` + `@hookform/resolvers` `^5.0.0` (Step 2+), TanStack Query `5.90+` with idle/visibility-gated polling (Step 2+/6+), UploadThing `7.x` behind `StoragePort` (Step 4) — decided in `docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`.
- **Scripts (`package.json:10-24`):**
  - Dev / start: `pnpm dev` (`next dev`), `pnpm start` (`next start`)
  - Build: `pnpm build` (`next build`)
  - Typecheck: `pnpm typecheck` (`tsc --noEmit`)
  - Lint & format (incl. layer boundaries): `pnpm lint` (`biome check .`), `pnpm lint:fix` (`biome check --write .`), `pnpm format` (`biome format --write .`)
  - Tests: `pnpm test:unit` (`vitest run --project unit`), `pnpm test:integration` (`vitest run --project integration`), `pnpm test:e2e` (`playwright test`)
  - Migrations: `pnpm db:migrate` (`tsx src/shared/db/migrate.ts up`), `pnpm db:rollback` (`tsx src/shared/db/migrate.ts down`), `pnpm db:status` (`tsx src/shared/db/migrate.ts status`)

## C4 — system as it is

```mermaid
C4Container
    title Current containers — wms
    Person(user, "Evaluator / Warehouse User", "Accesses bilingual /uk (default) and /en routes and /api/health via desktop or mobile browser")
    Container(web_app, "WMS Web Application", "Next.js 16.5.0 App Router, React 19.3, TypeScript 7.0, Node 26", "Thin src/app shell, src/proxy.ts next-intl routing, src/shared kernel, and 11 scaffolded vertical domain module barrels")
    ContainerDb(postgres, "Primary PostgreSQL Database", "PostgreSQL 18 (Docker local / Neon Free prod)", "Tracks _schema_migrations and system_foundation_markers via dual-driver pg.Pool / Neon WebSocket Pool")
    Rel(user, web_app, "Requests localized pages and health JSON over HTTPS")
    Rel(web_app, postgres, "Runs Drizzle queries, withTransaction(), and paired SQL migrations over pooled TCP/WebSocket")
```

## Module inventory

### Materialized shell & shared kernel

| Module | Path | Layers | Wired at | Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| `app` (shell) | `src/app/` | thin routing shell | `src/app/layout.tsx:1`, `src/app/[locale]/layout.tsx:18`, `src/app/[locale]/page.tsx:3`, `src/app/api/health/route.ts:3`, `src/proxy.ts:4` | Next.js 16 App Router entrypoints, `next-intl` locale proxy (`uk`/`en`), static-param locale shell, `GET /api/health` |
| `shared/db` | `src/shared/db/` | kernel | `src/shared/db/client.ts:56`, `src/shared/db/transaction.ts:18`, `src/shared/db/migrate.ts:49`, `src/shared/db/schema/index.ts:3` | Dual-driver `pg.Pool` / Neon WebSocket `Pool` factory, `withTransaction()`, Drizzle schemas (`_schema_migrations`, `system_foundation_markers`), paired `.up.sql`/`.down.sql` runner |
| `shared/errors` | `src/shared/errors/` | kernel | `src/shared/errors/index.ts:1-50` | Canonical `APP_ERROR_CODES`, `AppError`, `Result<TValue, TError>`, `ok()`, `err()`, `createAppError()`, `isAppError()` |
| `shared/ids` | `src/shared/ids/` | kernel | `src/shared/ids/index.ts:10-46` | Monotonic RFC 9562 UUIDv7 generator (`generateUuidV7`) and validator (`isValidUuidV7`) |
| `shared/i18n` | `src/shared/i18n/` | kernel | `src/shared/i18n/routing.ts:3`, `src/shared/i18n/request.ts:1`, `next.config.ts:4` | `next-intl` routing (`uk` default, `en`, `localePrefix: "always"`, `localeDetection: false`) and message loading from `messages/uk.json` & `messages/en.json` |

### Scaffolded vertical domain modules (`src/modules/`)

Each of the 11 domain modules is materialized with its public facade barrel (`export {};`) and Biome-enforced 4-layer rules (`domain`, `application`, `infrastructure`, `presentation`), ready to be populated by Steps 2–9:

| Module | Path | Current state | Public barrel | Target responsibility |
| :--- | :--- | :--- | :--- | :--- |
| `auth` | `src/modules/auth` | scaffolded barrel | `src/modules/auth/index.ts:1` | Better Auth `1.7+` identity, sessions, active role context |
| `warehouses` | `src/modules/warehouses` | scaffolded barrel | `src/modules/warehouses/index.ts:1` | Multi-tenant warehouses, Free tier quotas, RBAC assignments, Danger Zone deletion |
| `topology` | `src/modules/topology` | scaffolded barrel | `src/modules/topology/index.ts:1` | Zones, 5-level bin hierarchy, capacity limits, `pick_sequence`, soft `is_frozen` lock |
| `catalog` | `src/modules/catalog` | scaffolded barrel | `src/modules/catalog/index.ts:1` | SKUs, categories, `SKU_Packaging` conversions, batches/holds, partners, thumbnail upload |
| `inventory` | `src/modules/inventory` | scaffolded barrel | `src/modules/inventory/index.ts:1` | **Sole stock owner:** `Stock_Quant`, immutable zero-sum `Stock_Ledger`, virtual locations, putaway & FEFO/FIFO allocation |
| `inbound` | `src/modules/inbound` | scaffolded barrel | `src/modules/inbound/index.ts:1` | Inbound ASNs, receiving terminal, defect/quarantine/surplus/shortage handling |
| `outbound` | `src/modules/outbound` | scaffolded barrel | `src/modules/outbound/index.ts:1` | Outbound orders, bound transit reservations, short-ship completion, post-pick `Putback` |
| `tasks` | `src/modules/tasks` | scaffolded barrel | `src/modules/tasks/index.ts:1` | `FOR UPDATE SKIP LOCKED` task queue, priority/VIP & role filtering, putaway/pick/putback execution |
| `audit` | `src/modules/audit` | scaffolded barrel | `src/modules/audit/index.ts:1` | Blind cycle counts, short-pick recounts, supervisor approval adjustments |
| `sandbox` | `src/modules/sandbox` | scaffolded barrel | `src/modules/sandbox/index.ts:1` | 1-click resettable Sandbox Warehouse seeder, evaluator Role Switcher & Active Task/Cart banner |
| `analytics` | `src/modules/analytics` | scaffolded barrel | `src/modules/analytics/index.ts:1` | Read-only operational and analytical dashboard projections |

## Conventions (cited — the rules a new feature must match)

- **Module wiring & Biome 2 layer boundaries:** Biome `2.6.10` enforces `noImportCycles: "error"` (`biome.json:55`) and layer-specific `noRestrictedImports` overrides (`biome.json:59-196`):
  - `src/app/**` cannot import `drizzle-orm`, `@/shared/db/*`, or deep module paths `@/modules/*/*` (`biome.json:174-196`).
  - `src/modules/*/domain/**` cannot import `react`, `react-dom`, `next`, `next/*`, `drizzle-orm`, `@/shared/db/*`, outer layers (`../application/*`, `../infrastructure/*`, `../presentation/*`), or deep cross-module paths (`biome.json:78-111`).
  - `src/modules/*/application/**` cannot import `react`, `react-dom`, `../presentation/*`, `../infrastructure/*`, deep cross-module paths, or `@/shared/db/schema/inventory` (`biome.json:113-144`).
  - `src/modules/*/presentation/**` cannot import `drizzle-orm`, `@/shared/db/*`, `../infrastructure/*`, or deep cross-module paths (`biome.json:146-172`).
- **Single-owner inventory writes:** Global `noRestrictedImports` blocks `@/shared/db/schema/inventory` and `@/shared/db/schema/inventory/*` everywhere (`biome.json:45-50`), overridden to allow only `src/modules/inventory/infrastructure/**` and `src/shared/db/**` (`biome.json:60-76`) — per `docs/adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md` and `src/modules/AGENTS.md:21-25`.
- **Error handling:** Use cases return typed `Result<TValue, AppError>` via `ok()` / `err()` / `createAppError()` with stable machine codes in `APP_ERROR_CODES` (`INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, `TASK_ALREADY_CLAIMED`, `QUOTA_EXCEEDED`, `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `INTERNAL_ERROR`) — `src/shared/errors/index.ts:1-50`.
- **IDs & naming:** App-generated monotonic RFC 9562 UUIDv7 via `generateUuidV7()` / `isValidUuidV7()` (`src/shared/ids/index.ts:10-46`); non-abbreviated `snake_case` in SQL and `camelCase` in TypeScript (`AGENTS.md:28`).
- **Persistence, dual-driver factory & transactions:** `resolveDatabaseDriver()` selects `neon` when `DATABASE_DRIVER=neon` or `DATABASE_URL` includes `.neon.tech`, otherwise `pg` (`src/shared/db/client.ts:43-54`). On Neon, `neonConfig.webSocketConstructor = ws` initializes `@neondatabase/serverless` `Pool` (`src/shared/db/client.ts:64-72`); locally, `pg.Pool` is used (`src/shared/db/client.ts:74-78`). `drizzle-orm/neon-http` is banned everywhere in `biome.json:42-44,68-70`. Multi-row mutations wrap in `withTransaction()` with zero external HTTP calls inside the callback (`src/shared/db/transaction.ts:14-23`), obeying the lock hierarchy and `FOR UPDATE` / `SKIP LOCKED` rules in `docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md` and `src/modules/AGENTS.md:27-33`.
- **Migrations:** Paired raw SQL files `migrations/NNNN_<verb>_<entity>.up.sql` and `.down.sql` (`migrations/0001_init_foundation.up.sql:1-9`, `migrations/0001_init_foundation.down.sql:1`) applied transactionally via `src/shared/db/migrate.ts:49-107` and tracked in `_schema_migrations` (`src/shared/db/migrate.ts:31-39`), mirrored in Drizzle schemas (`src/shared/db/schema/index.ts:3-12`, `drizzle.config.ts:1-11`).
- **Tests & CI:** Vitest `4.1.12` splits `unit` (`src/**/*.test.ts(x)`, excluding `*.integration.test.ts`, `vitest.config.ts:16-21`, e.g. `src/shared/errors/index.test.ts:1`, `src/shared/ids/index.test.ts:1`) and `integration` (`*.integration.test.ts`, 30s timeout, `vitest.config.ts:25-31`, e.g. `src/shared/db/transaction.integration.test.ts:8`). Playwright `1.65.2` runs `desktop-chromium` + `mobile-chromium` (Pixel 7) against `pnpm start` (`playwright.config.ts:15-30`, `tests/e2e/smoke.spec.ts:3-19`). GitHub Actions CI (`.github/workflows/ci.yml:12-74`) runs `typecheck`, `lint`, `test:unit`, `db:migrate -> db:rollback -> db:migrate`, `test:integration` against `postgres:18-alpine`, and `build`.
- **Inter-module communication:** Synchronous in-process calls strictly through `@/modules/<target>` (`index.ts` facade), passing the caller's `DatabaseTransaction` (`src/shared/db/transaction.ts:10-12`) when atomic cross-module persistence is required (`biome.json:101-104,130-133,162-165`, `src/modules/AGENTS.md:19`).
- **UI / styling / i18n:** Tailwind CSS `4.3.5` `@theme` tokens + input-safe default arrow cursor in `src/app/globals.css:1-28`, `next-intl` `4.16.3` routing (`uk` default, `en`) in `src/proxy.ts:1-8` + `src/shared/i18n/routing.ts:3-8` + `src/app/[locale]/layout.tsx:18-41`, and design canon in `docs/design-system.md:1-54`.
- **Git, comments & agent docs:** Conventional Commits with scope, why-only comments, and distributed engineering contracts in `CLAUDE.md`, `AGENTS.md`, `src/modules/AGENTS.md`, and `src/shared/AGENTS.md`.

## Datastores

| Store | Engine | Accessed via | Notes |
| :--- | :--- | :--- | :--- |
| Primary WMS Database (local dev & CI) | PostgreSQL `18` (`postgres:18-alpine`, `docker-compose.yml:3`, `.github/workflows/ci.yml:20`) | Drizzle ORM `0.45.4` over `pg` `8.23.1` (`src/shared/db/client.ts:74-78`) | Hosts `_schema_migrations` and `system_foundation_markers`; supports `FOR UPDATE` & `SKIP LOCKED` |
| Primary WMS Database (production) | Neon Free PostgreSQL `18` (`$0/mo`, 1 GB, 100 CU-hrs/mo, 5-min scale-to-zero) | Drizzle ORM `0.45.4` over `@neondatabase/serverless` `1.2.2` WebSocket `Pool` + `ws` (`src/shared/db/client.ts:64-72`) | `drizzle-orm/neon-http` banned by `biome.json:43` |
| Optional SKU Thumbnail Storage (queued Step 4) | UploadThing Free (`$0/mo`, 2 GB) | `StoragePort` adapter (`src/shared/storage/`, not yet materialized) | Locked in `docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`; never called inside `withTransaction()` |

## Frontend / UI foundation

> Code inventory of what exists today; design-side canon (tool: `code`, posture: `responsive-both`, interaction rules, and component registration) lives in [`docs/design-system.md`](design-system.md).

- **Component library / design system:** In-repo `src/shared/ui/` (not yet populated — `docs/design-system.md:36`) will hold customized shadcn/ui Radix primitives as UI features ship.
- **Design tokens:** Tailwind CSS `4.3.5` `@theme` tokens in `src/app/globals.css:3-13` (`--font-sans`, `--radius-sm/md/lg`, `--color-surface`, `--color-surface-muted`, `--color-ink`, `--color-ink-muted`, `--color-accent`).
- **Styling approach:** Tailwind CSS v4 utility-first styling (`@import "tailwindcss";` in `src/app/globals.css:1`, `@tailwindcss/postcss` in `postcss.config.mjs:1`) with input-safe default arrow cursor preserving text selection (`src/app/globals.css:15-28`).
- **Shared primitives (current):** `LocaleLayout` (`src/app/[locale]/layout.tsx:18`), `BaseCursorSurface` (`src/app/globals.css:15`), and initial `StatusPill` precedent (`src/app/[locale]/page.tsx:10`) — all registered in `docs/design-system.md:38-42`.
- **State / data-fetching (current):** Next.js App Router Server Components + `next-intl/server` (`src/app/[locale]/page.tsx:3-6`) and Route Handlers (`src/app/api/health/route.ts:3`). TanStack Query `5.90+` with idle/visibility-gated polling (`src/shared/polling/`) and hybrid Server Actions + Zod/RHF forms are queued for Step 2+.
- **Closest UI precedent:** Localized Server Component page at `src/app/[locale]/page.tsx:3-17` wrapped by `LocaleLayout` at `src/app/[locale]/layout.tsx:18-41`.

## Where things live / closest precedents

- A new vertical domain feature → `src/modules/<domain>/{domain,application,infrastructure,presentation}` + public barrel `src/modules/<domain>/index.ts`, wired into thin routes under `src/app/[locale]/...` (modelled on `src/app/[locale]/page.tsx:3-17` and `src/app/api/health/route.ts:3-12`).
- A new database schema + migration → staged in `docs/features/<slug>/migrations/NN_<verb>_<entity>.{up,down}.sql` by `/sdd:data-model`, promoted into `migrations/` (modelled on `migrations/0001_init_foundation.up.sql:1-9` & `.down.sql:1`) and mirrored in `src/shared/db/schema/` (modelled on `src/shared/db/schema/index.ts:1-12`).
- A new unit or integration test → `src/**/*.test.ts` (modelled on `src/shared/errors/index.test.ts:1` and `src/shared/ids/index.test.ts:1`) or `src/**/*.integration.test.ts` (modelled on `src/shared/db/transaction.integration.test.ts:8-25`).
- A new screen or shared UI primitive → composed from `src/shared/ui/` using `src/app/globals.css:3-13` tokens, following `docs/design-system.md:44-54`, and registered back into `docs/design-system.md`.
- User-facing copy (`uk` default, `en`) → `messages/uk.json` and `messages/en.json` via `next-intl`, subject to owner stage-gated approval per feature.

## Constraints & known tech-debt

- **Strict `$0` hosting ceiling** (`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`) — Must stay within Vercel Free + Neon Free (1 GB, 100 CU-hrs/mo, 5-min scale-to-zero) + UploadThing Free (2 GB).
- **No stateless `neon-http` driver** (`biome.json:42-44`, `src/shared/db/client.ts:65`) — Always use pooled WebSocket connections on Neon for interactive `FOR UPDATE` transactions.
- **Next.js 16 Turbopack Windows worker-thread workaround** (`next.config.ts:8-11`) — `experimental.turbopackPluginRuntimeStrategy: "forceWorkerThreads"` is enabled to avoid loopback TCP child-process `EACCES` under Windows firewalls/sandboxes on Node 26; emits a build-time Node 24.13+ teardown advisory warning.
- **TypeScript 7 + Biome 2 compatibility** (`package.json:38,50`, `tsconfig.json:1`) — Never introduce ESLint or tools relying on legacy `lib/typescript.js`; keep `strict: true` and `noUncheckedIndexedAccess: true`.
- **Next.js 16 + Node 26 runtime rules** (`AGENTS.md:26-27`, `src/proxy.ts:1`) — Keep `src/proxy.ts` (not deprecated `middleware.ts`), never use `use cache` on authenticated or `warehouse_id`-scoped reads, and inspect numeric `response.status` rather than `response.statusText`.
- **Deferred runtime verification from `_scaffold`:** Docker PostgreSQL 18 integration tests (`pnpm test:integration`), migration round-trip (`pnpm db:migrate` / `pnpm db:rollback`), and Playwright E2E (`pnpm test:e2e`) are wired in `.github/workflows/ci.yml:64-72` but were not run locally in the sandbox.

## Reconciliation with the authored architecture doc

No authored `docs/architecture.md` or `ARCHITECTURE.md` exists; this map is reconciled with `CLAUDE.md`, `AGENTS.md`, `src/modules/AGENTS.md`, `src/shared/AGENTS.md`, `docs/design-system.md`, and locked ADRs `docs/adr/0001`–`0003` (all three ADRs remain intact and authoritative).
