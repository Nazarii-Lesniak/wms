---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-08"
feature_size: "M"
ticket: "Step 2 — auth-warehouses-shell"
---

# 0006 — Isolate Auth and Warehouses Modules with an IoC ActiveWorkProviderPort for Banner State

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Nazarii Lesniak (Architect / Owner)

## Context

`auth-warehouses-shell` populates two scaffolded vertical modules (`src/modules/auth` and `src/modules/warehouses`, per `docs/architecture-map.md`) and must render the persistent `Active Task/Cart Banner` (`AC-11`) whenever the member's in-progress task or virtual cart belongs to an operational role different from their currently selected `Role Switcher` role. However, task queues (`tasks`) and virtual carts (`inventory`) will not be implemented until Steps 5–6, and Biome enforces `noImportCycles: "error"` across all modules (`docs/adr/0002`).

## Decision drivers

- Zero circular imports enforced by Biome `noImportCycles: "error"` (`docs/adr/0002`).
- Independent Step 2 delivery of the `Active Task/Cart Banner` shell contract returning empty state until Steps 5–6 connect (`spec.md` §3, `AC-11`).
- Clean separation between global identity (`auth`) and tenant/RBAC governance (`warehouses`) across all 11 vertical modules.

## Considered options

1. **One-way `warehouses → auth` facade dependency + read-only `ActiveWorkProviderPort` (Inversion of Control) owned by `warehouses`** — `auth` owns Better Auth identity, sessions, OAuth collision guard, rate limits, and `SCR-01/02/09`; `warehouses` depends on `@/modules/auth` facade for session/identity lookups and defines a read-only `ActiveWorkProviderPort` (`getActiveWorkForMember(userId, warehouseId)`) defaulting to an empty no-op provider in Step 2 and injected from `src/app/` wiring when `tasks`/`inventory` ship in Steps 5–6.
2. **Direct composition in `src/app/[locale]/w/[warehouseId]/layout.tsx` passing raw banner props into `WorkspaceShell` without a domain port in `warehouses`** — Avoids defining an explicit port interface inside `warehouses/domain`, but leaks active-work domain types and role-mismatch comparison rules (`owningRole != activeRole`) up into the thin `src/app/` routing layer.
3. **Merge `auth` and `warehouses` into one combined `tenant-auth` module** — Reduces one facade boundary but bloats a single module with both Better Auth OAuth/credential mechanics and 9-role warehouse RBAC/shell UI, diverging from the 11-module layout locked in `docs/architecture-map.md`.

## Decision outcome

**Chosen:** Option 1. Keeping `auth` and `warehouses` strictly separated with a one-way `warehouses → auth` dependency preserves the repository's 11-module architecture (avoiding Option 3), and inverting the `Active Task/Cart Banner` dependency via `ActiveWorkProviderPort` keeps role-mismatch logic inside `warehouses` rather than leaking it into thin `src/app/` layouts (Option 2), while letting Step 2 ship and test the full banner UI via test doubles with zero circular imports when `tasks` and `inventory` plug in during Steps 5–6.

## Consequences

**Positive**
- Zero circular dependencies across `auth`, `warehouses`, `tasks`, `inventory`, and `sandbox`.
- `AC-11` banner behavior is 100% unit- and E2E-testable in Step 2 by injecting a stub `ActiveWorkProviderPort`.
- Clear module ownership makes Wave 3 parallel work (`topology`, `catalog`) safe against merge conflicts.

**Negative**
- Thin `src/app/[locale]/w/[warehouseId]/layout.tsx` wiring must pass the concrete `ActiveWorkProviderPort` implementation once Steps 5–6 land.

**Neutral**
- `auth` never imports from `warehouses`; post-login landing resolution (`AC-01`) composes both facades at the thin `src/app/` route boundary.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §5
- Related ADR: [[0003-scope-tenant-context-by-warehouse-url-path-and-db-active-role]]
