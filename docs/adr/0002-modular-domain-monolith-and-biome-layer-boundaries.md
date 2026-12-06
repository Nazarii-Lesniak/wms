---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: []
updated_at: "2026-12-06"
feature_size: "N/A"
ticket: "repo-foundation"
---

# 0002 — Organize Codebase as an App Router Modular Domain Monolith with Biome-Enforced Layer Boundaries

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Nazarii Lesniak (Owner / Architect)

## Context

The WMS spans 11 closely coordinated business capabilities (auth, multi-tenant warehouses, topology, catalog, inventory ledger, inbound, outbound, task queue, audit, sandbox, and analytics) inside one Next.js App Router application. Without explicit module ownership and automated import boundaries, App Router codebases quickly degenerate into tangled SQL queries inside React pages and cross-module mutations that bypass inventory ledger invariants.

## Decision drivers

- **Inventory ledger integrity** (`docs/idea-brief.md` §5): Only one owner (`inventory`) may mutate `stock_quants` and append to `stock_ledger`; other workflows must go through transactional domain APIs.
- **App Router Modular Domain requirement** (`docs/idea-brief.md` §5): Explicitly uses `src/modules/<domain>` + `src/shared`, rejecting strict SPA Feature-Sliced Design (FSD).
- **Extensibility and AI-assisted maintainability** (`docs/raw-draft.md` §8.5): Predictable folder layout with distributed `AGENTS.md` files and mechanically verifiable boundaries.
- **Biome-only linting stack** (`ADR-0001`): Boundary rules must be enforced without reintroducing ESLint.

## Considered options

1. **App Router Modular Domain Monolith (`src/modules/<module>/{domain,application,infrastructure,presentation}` + public `index.ts` facade + thin `src/app/` routing shell + `src/shared/` kernel) enforced via Biome 2.x `overrides` (`noRestrictedImports` + `noImportCycles`)** — Strict 4-layer separation per module, single-owner `inventory` stock writes, atomic cross-module transactions via passed `tx`, and zero extra lint tools.
2. **Feature-Sliced Design (FSD: `app/pages/widgets/features/entities/shared`)** — Built for client-heavy SPAs; clashes with Next.js App Router file-system routing, Server Components/Server Actions, and transactional backend domain ownership.
3. **Flat Next.js layer folders (`src/actions/`, `src/services/`, `src/components/`, `src/db/`)** — Fast to start, but mixes all 11 WMS domains together and cannot prevent a UI component or outbound action from updating `stock_quants` directly.

## Decision outcome

**Chosen:** Option 1. Organizing into 11 cohesive modules under `src/modules/` with four internal layers (`domain`, `application`, `infrastructure`, `presentation`) plus a single public `index.ts` facade gives clean vertical ownership, keeps `domain/` pure and unit-testable without a database, keeps `src/app/` strictly routing-only, and lets Biome 2.x mechanically reject illegal layer or cross-module deep imports on every `pnpm lint` run.

## Consequences

**Positive**
- `domain/` contains pure TypeScript state machines, putaway/FEFO calculators, and invariants with zero Next.js, React, or Drizzle dependencies — Vitest unit tests run in milliseconds.
- Single-owner stock invariant is enforceable at lint time: Biome `overrides` forbid importing `@/shared/db/schema/inventory` outside `src/modules/inventory/infrastructure/**` and `src/shared/db/**`.
- Cross-module workflows (e.g., `outbound` picking calling `inventory` ledger posting) compose cleanly through public `index.ts` facades sharing one Postgres `Transaction` handle.
- Distributed `AGENTS.md` files map 1:1 to `src/modules/` and `src/shared/` boundaries.

**Negative**
- Small CRUD features still create files across up to four folders (`domain`, `application`, `infrastructure`, `presentation`), adding minor structural boilerplate compared to flat Server Actions.
- Biome `noRestrictedImports` pattern matching relies on consistent path aliases (`@/*`) and relative-path discipline; deep relative traversals (`../../other-module/...`) are explicitly banned by rule patterns.

**Neutral**
- `analytics` acts as a read-only projection module allowed to query read-only views/tables via its own `infrastructure/` without duplicating write logic.
- All user-facing errors cross `application → presentation` as typed `AppError` machine codes translated via `next-intl`; raw SQL/Drizzle errors never cross into `presentation/`.

## Links

- Brief: [idea-brief.md](../idea-brief.md)
- Architecture Map: [architecture-map.md](../architecture-map.md)
- Related ADRs: [0001-core-web-stack-biome-and-zero-budget-infra.md](./0001-core-web-stack-biome-and-zero-budget-infra.md), [0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md](./0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md)
