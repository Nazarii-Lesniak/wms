# Changelog — `_scaffold`

## `_scaffold` — Project scaffold & engineering foundation

**What:** Materialized the greenfield App Router Modular Domain Monolith skeleton for the bilingual (`uk` default, `en`) multi-tenant WMS: Next.js 16.5.0 (`src/app/`, `src/proxy.ts`), TypeScript 7 (`strict: true`, `noUncheckedIndexedAccess: true`), Biome 2 layer-boundary and import-restriction rules (`biome.json`), all 11 vertical domain module barrels under `src/modules/*/index.ts`, the shared kernel (`src/shared/errors/`, `src/shared/ids/`, `src/shared/i18n/`, `src/shared/db/`), paired transactional SQL migration runner (`migrations/0001_init_foundation.{up,down}.sql`, `src/shared/db/migrate.ts`), Vitest 4 + Playwright smoke test harnesses, GitHub Actions CI workflow (`.github/workflows/ci.yml`), and distributed `CLAUDE.md` / `AGENTS.md` engineering contracts.

**Why:** Establishes the `$0`-ceiling engineering foundation, mechanical layer isolation, and dual-driver PostgreSQL 18 ACID transaction plumbing before Step 2 (`auth`, `warehouses`) and subsequent domain features are built.
- Architecture map: [`docs/architecture-map.md`](../../architecture-map.md)
- Task plan: [`docs/features/_scaffold/tasks.json`](tasks.json)
- Key decisions:
  - [`ADR-0001`](../../adr/0001-core-web-stack-biome-and-zero-budget-infra.md) — Core web stack, Biome 2, and `$0` Vercel + Neon + UploadThing infrastructure
  - [`ADR-0002`](../../adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md) — Modular domain monolith and Biome-enforced layer boundaries
  - [`ADR-0003`](../../adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md) — PostgreSQL 18 ACID ledger, WebSocket transactions, lock order, and paired migrations

**How to use:**
- Install dependencies: `pnpm install --frozen-lockfile`
- Local verification: `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, `pnpm build`
- Database migrations (requires PostgreSQL 18 via `docker-compose.yml` or `DATABASE_URL` per `.env.example`): `pnpm db:migrate`, `pnpm db:rollback`, `pnpm db:status`
- Health endpoint & localized root routes: `GET /api/health`, `/uk`, `/en`

**Operational notes:**
- Migration: adds `migrations/0001_init_foundation.up.sql` (creates `_schema_migrations` tracking table / foundation setup); applied via `pnpm db:migrate`.
- Feature flag / config: copy `.env.example` to `.env` for local PostgreSQL 18 (`docker-compose.yml`) or Neon WebSocket `DATABASE_URL`.
- Rollback: run `pnpm db:rollback` (`migrations/0001_init_foundation.down.sql`) and revert the commit (`98c458b`).

**Verification summary (local, 2026-12-08):**
- `pnpm lint` — passed (`biome check .`: 46 files checked, 0 fixes applied)
- `pnpm typecheck` — passed (`tsc --noEmit`: exit 0)
- `pnpm test:unit` — passed (`vitest run --project unit`: 2 files, 7 tests passed)
- `pnpm build` — passed (`next build` Next.js 16.5.0 Turbopack: `/_not-found`, `/uk`, `/en`, `/api/health`)
- Deferred (not run in sandbox): live HTTP probe (`next start`), Docker PostgreSQL 18 integration tests (`pnpm test:integration`), migration round-trip (`pnpm db:migrate` / `pnpm db:rollback`), and Playwright E2E (`pnpm test:e2e`).

**Tasks delivered:** `S1`–`S5` (`98c458b scaffold: materialize skeleton`).
