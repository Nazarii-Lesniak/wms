<p align="right"><b>English</b> · <a href="docs/readme/README.uk.md">Українська</a></p>

<div align="center">
  <img src="docs/readme/assets/logo.svg" alt="RackLoop logo" width="80" height="80">
  <h1>RackLoop</h1>
  <p><b>A bilingual warehouse management system for small rack warehouses —<br>
  from receiving to shipping, with every stock movement accounted for.</b></p>

<a href="https://rackloop.vercel.app"><img src="https://img.shields.io/badge/Live_demo-rackloop.vercel.app-2563eb?style=for-the-badge" alt="Live demo"></a>
<br><br>
<a href="https://github.com/Nazarii-Lesniak/wms/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Nazarii-Lesniak/wms/ci.yml?branch=main&style=flat-square&label=CI" alt="CI status"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT license"></a>
</div>

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/assets/hero-en-dark.png">
  <img src="docs/readme/assets/hero-en-light.png" alt="RackLoop dashboard: stock levels, active tasks and document progress in the Sandbox Warehouse">
</picture>

## About

RackLoop runs the daily loop of a small warehouse: setting up storage locations, receiving
goods, putting them away, picking, packing and shipping orders, and counting stock.
It works on desktop and on a phone on the warehouse floor, in Ukrainian and English.

**Why I built this.** I worked my way up in a warehouse from picker to deputy manager, and I
was there when our warehouse rolled out a WMS. I hold user certificates for that system, both
on handheld scanners and on desktop. RackLoop is the system I know from the floor, rebuilt
from scratch the way I think it should work.

## Features

- **Receiving.** Accept deliveries against expected shipments and move damaged, surplus or missing items to quarantine.
- **Putaway and picking.** The system suggests where to store goods and gives pickers a route through the racks, earliest expiry first.
- **Packing and shipping.** Separate check and pack steps, then shipping. Labels and barcodes are printable.
- **Cycle counts.** Blind recounts catch discrepancies, and a supervisor approves each correction.
- **Team roles.** Nine operational roles plus the owner. Each role sees only its own work.
- **Sandbox Warehouse.** A pre-filled demo warehouse with a role switcher and a _Simulate Scan_ button, so you don't need a real scanner or a team.
- **Everywhere.** Desktop and mobile layouts, Ukrainian and English, light and dark themes.

## Try it

1. Sign up at **[rackloop.vercel.app](https://rackloop.vercel.app)**.
2. Launch the **Sandbox Warehouse**. It is pre-filled with products, orders and tasks.
3. Switch roles in the header to work as a receiver, picker, packer or manager. Use **Simulate Scan** in place of a barcode scanner.

## Built with AI agents, spec-first

I didn't write this code by hand. I acted as product owner, architect and reviewer, and
AI coding agents wrote the code inside a **spec-driven development** pipeline:

```mermaid
flowchart LR
  A["Idea and roadmap"] --> B["Spec with acceptance criteria"]
  B --> C["Architecture and ADRs"]
  C --> D["Task breakdown"]
  D --> E["Test-first implementation"]
  E --> F["Independent review"]
  F --> G["Ship"]
```

My part: I decided what to build and why, approved each spec and architecture decision, ran
the agents, and reviewed and corrected what they produced. My warehouse experience shaped the
domain model, the roles and the workflows. The repository keeps the full trail:

- [Roadmap](docs/roadmap.md): how the product was split into steps
- [Feature specs](docs/features/): spec, design, tasks, review and changelog for every feature
- [Architecture decisions](docs/adr/) and the [domain glossary](CONTEXT.md)

## Key engineering decisions

| Problem                                                         | Solution                                                                                                                                                                                                                                              |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stock numbers must never drift, even if a request fails halfway | Every stock change is written as a ledger entry, and the balance is updated in the same database transaction. Either both happen or neither does ([ADR-0003](docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md)). |
| Two workers must not grab the same task or the same stock       | Tasks are claimed with `FOR UPDATE SKIP LOCKED`. Stock rows are always locked in the same order, which prevents deadlocks.                                                                                                                            |
| Many companies share one database                               | Every query is scoped to a warehouse, and integration tests check that one warehouse can't see another's data.                                                                                                                                        |
| The codebase must not turn into a tangle                        | 11 domain modules. Linter rules fail CI when a module reaches into another module's internals ([ADR-0002](docs/adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md)).                                                                      |
| Database changes must be reversible                             | 53 paired up/down SQL migrations. CI applies them, rolls them back and applies them again.                                                                                                                                                            |
| Hosting budget: $0                                              | Built around the limits of Vercel Hobby and Neon Free Postgres ([ADR-0001](docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md)).                                                                                                             |

## Architecture

```mermaid
flowchart LR
  UI["Next.js App Router<br>pages and API routes"] --> M["Domain modules<br>inventory, inbound, outbound,<br>tasks, audit, ..."]
  M --> K["Shared kernel<br>db, errors, i18n, ui"]
  K --> DB[("PostgreSQL 18<br>Neon")]
```

Details are in the [architecture map](docs/architecture-map.md).

## Testing and quality

- **160+ test files**: unit tests, integration tests against a real PostgreSQL 18, and Playwright end-to-end tests for every feature on desktop and mobile viewports.
- **CI on every push and pull request**: type check, lint with module boundaries, unit tests, a migration round-trip, integration tests, a production build and an end-to-end smoke suite.
- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`).

## Tech stack

Next.js 16 · React 19 · TypeScript · PostgreSQL 18 (Neon) · Drizzle ORM · Better Auth ·
next-intl · TanStack Query · Tailwind CSS 4 · Biome · Vitest · Playwright · GitHub Actions · Vercel

## Run locally

Requirements: Node.js 26, pnpm 10+, Docker.

```bash
git clone https://github.com/Nazarii-Lesniak/wms.git
cd wms
pnpm install
cp .env.example .env
docker compose up -d
pnpm db:migrate
pnpm dev
```

Open http://localhost:3000. Tests: `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e`.

## Status

The full warehouse loop works end to end. Polishing continues; see the [roadmap](docs/roadmap.md).

## Author

**Nazarii Lesniak**, Frontend / Full-stack / AI-first Software Engineer

[Portfolio](https://nazarii-lesniak-dev.vercel.app/en) · [LinkedIn](https://www.linkedin.com/in/nazarii-lesniak) · [nazarii.lesniak@gmail.com](mailto:nazarii.lesniak@gmail.com)

<sub>Released under the [MIT License](LICENSE).</sub>
