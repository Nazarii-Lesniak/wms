# CLAUDE.md — wms

Read `AGENTS.md` (and local `src/modules/AGENTS.md` / `src/shared/AGENTS.md` when editing inside those trees) together with `docs/architecture-map.md` and `docs/adr/0001`–`0003` before making changes.

## Locked Stack Baseline

- **Runtime & Language:** Node.js `26.x` LTS, TypeScript `7.x` (`strict: true`, `noUncheckedIndexedAccess: true`), PNPM `10+` (lockfile v12)
- **Web & UI:** Next.js `16.4+` (App Router, Turbopack, `src/proxy.ts`), Tailwind CSS `4.2+` (`@theme`), shadcn/ui (Radix), Motion `12.x`, `next-themes` `0.4+`, `next-intl` `4.x` (`uk` default, `en`)
- **Database & ORM:** PostgreSQL `18.7` (local Docker `postgres:18-alpine` / Neon Free PG 18), Drizzle ORM `0.45+`, `pg` `8.x`, `@neondatabase/serverless` `1.0+` (pooled WebSocket `Pool` only), `drizzle-kit` `0.31+`
- **Auth, Forms & State:** Better Auth `1.7+`, Zod `4.6+`, `react-hook-form` `7.x` + `@hookform/resolvers` `^5.0.0`, TanStack Query `5.90+` (visibility + 90s idle-gated polling), UploadThing `7.x` behind `StoragePort`
- **Quality & Tests:** Biome `2.x` (replaces ESLint + Prettier; enforces layer boundaries), Vitest `4.x` (`unit` + `integration`), Playwright `1.58+`

## Commands

- `pnpm typecheck` — TypeScript 7 `tsc --noEmit`
- `pnpm lint` — Biome 2.x formatting, linting, and layer-boundary enforcement
- `pnpm test:unit` — Vitest unit tests (pure `domain/` and `shared/`, no DB)
- `pnpm test:integration` — Vitest integration tests against Docker PostgreSQL 18
- `pnpm test:e2e` — Playwright desktop + mobile smoke & E2E tests
- `pnpm db:migrate` / `pnpm db:rollback` / `pnpm db:status` — transactional paired SQL migration runner
- `pnpm build` — Next.js production build

## Non-Negotiable Rules

1. **Modular Domain Monolith:** Vertical domain modules live in `src/modules/<domain>/{domain,application,infrastructure,presentation}` with one public `index.ts` facade. `src/app/` is a thin routing shell only.
2. **Single-Owner Inventory Writes:** Only `src/modules/inventory` may mutate `stock_quants` and `stock_ledger` or import `@/shared/db/schema/inventory`.
3. **Interactive Transactions & Lock Ordering:** Never import `drizzle-orm/neon-http`. Wrap multi-row or read-then-write mutations in `withTransaction(async (tx) => ...)` with zero external HTTP calls inside `tx`. Claim tasks via `FOR UPDATE SKIP LOCKED`, lock `stock_quants` in deterministic `ORDER BY location_id ASC, sku_id ASC, batch_id ASC NULLS FIRST FOR UPDATE`, and obey the cross-table lock hierarchy `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`.
4. **Multi-Tenant Isolation:** Every domain table carries `warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE`, and every repository method accepts an explicit verified `warehouseId`.
5. **Naming, Errors, Comments & Git:** Use app-generated UUIDv7 IDs; non-abbreviated `snake_case` in SQL and `camelCase` in TypeScript (no `qty`, `loc`, `wh`, `usr`, `err`; domain acronyms `id`, `sku`, `asn`, `uom` are allowed); return typed `Result<T, AppError>` from use cases; write `why`-only comments for non-obvious invariants; use Conventional Commits with scope.
