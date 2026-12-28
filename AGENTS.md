# AGENTS.md — Repository Engineering Contract

This repository is an **App Router Modular Domain Monolith** for a bilingual (`uk` default, `en`) multi-tenant Warehouse Management System built on a strict `$0` hosting ceiling (Vercel Free + Neon Free PostgreSQL 18 + UploadThing Free).

Canonical architecture references:

- `docs/architecture-map.md`
- `docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`
- `docs/adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md`
- `docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md`

## Directory Map

- `src/app/` — Thin Next.js `16.4+` App Router shell (`[locale]/`, `api/`, `globals.css`). Routing and wiring only; never import `drizzle-orm`, `@/shared/db/*`, or module internals (`@/modules/*/*`).
- `src/proxy.ts` — Next.js 16 proxy entrypoint (replaces deprecated `middleware.ts`). Handles `next-intl` locale routing (`uk` default, `en`) and auth session guards.
- `src/modules/` — 11 vertical domain modules (`auth`, `warehouses`, `topology`, `catalog`, `inventory`, `inbound`, `outbound`, `tasks`, `audit`, `sandbox`, `analytics`). See `src/modules/AGENTS.md`.
- `src/shared/` — Cross-cutting kernel (`db`, `errors`, `ids`, `i18n`, `ui`, `polling`, `storage`). See `src/shared/AGENTS.md`.
- `migrations/` — Paired transactional raw SQL files (`NNNN_<verb>_<entity>.up.sql` + `.down.sql`) tracked in `_schema_migrations`.
- `messages/` — Bilingual localization catalogs (`uk.json`, `en.json`). Meaningful UI copy requires owner approval per feature.
- `tests/e2e/` — Playwright `1.58+` desktop + mobile E2E tests.

## Universal Engineering Rules

- **TypeScript 7 + Biome 2 only:** Never introduce ESLint or tools relying on legacy `lib/typescript.js`. Keep `strict: true` and `noUncheckedIndexedAccess: true`.
- **No `response.statusText` assumptions:** Node.js 26 built-in `fetch` uses HTTP/2 where `statusText` is empty; inspect numeric `response.status`.
- **No `use cache` on tenant/auth reads:** Never opt authenticated or `warehouse_id`-scoped queries into shared caches.
- **Non-abbreviated naming:** Use full descriptive `snake_case` in SQL and `camelCase` in TypeScript (`quantity`, `location`, `warehouse`, `user`, `error` — never `qty`, `loc`, `wh`, `usr`, `err`). Canonical glossary acronyms (`id`, `sku`, `asn`, `uom`) are permitted.
- **Why-only comments:** Do not narrate what code does; document only non-obvious invariants, lock ordering, or runtime constraints.
- **Conventional Commits with scope:** e.g. `feat(inventory): post zero-sum ledger transfer`, `fix(tasks): enforce skip-locked claim`.
- **Never auto-merge PRs:** Agents must never run `gh pr merge` or merge pull requests into `main` automatically. Opening a pull request is the terminal step; merging is strictly a human owner action.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
