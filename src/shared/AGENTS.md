# AGENTS.md — `src/shared/` Shared Kernel

`src/shared/` holds cross-cutting technical primitives shared across modules. It must NEVER contain business rules or import from `src/modules/*`.

## Kernel Packages

- `src/shared/db/` — Dual-driver PostgreSQL 18 + Drizzle ORM `0.45+` factory (`client.ts`), `withTransaction()` helper (`transaction.ts`), Drizzle table schemas (`schema/`), and transactional paired SQL migration runner (`migrate.ts`).
  - **Driver rule:** Local dev and CI use `pg.Pool` (`drizzle-orm/node-postgres`); Neon production uses `@neondatabase/serverless` WebSocket `Pool` (`drizzle-orm/neon-serverless`). `drizzle-orm/neon-http` is strictly forbidden by Biome (ADR-0003).
  - **Schema rule:** Enforce `PK`, `FK`, `UNIQUE`, and `CHECK` constraints in PostgreSQL (`quantity_on_hand >= 0`, `quantity_allocated >= 0`, `quantity_expected >= 0`, `quantity_allocated <= quantity_on_hand` on physical bins). Zero business-logic triggers or stored procedures.
- `src/shared/errors/` — Typed `Result<T, AppError>` and canonical WMS machine error codes (`APP_ERROR_CODES`).
- `src/shared/ids/` — RFC 9562 monotonic UUIDv7 generator (`generateUuidV7`) and validator (`isValidUuidV7`). IDs are generated in TypeScript before `INSERT` so domain logic stays pure and testable without a DB.
- `src/shared/i18n/` — `next-intl` `4.x` routing (`uk` default, `en`) and request configuration.
- `src/shared/ui/` — (Populated in `/sdd:design-system` and UI features) shadcn/ui Radix primitives, Tailwind v4 `@theme` tokens, Motion 12 helpers.
- `src/shared/polling/` — (Populated with live queues) TanStack Query `5.90+` wrapper with `useIdleVisibilityGate(90_000)` to protect Neon Free CU-hrs.
- `src/shared/storage/` — (Populated with catalog) `StoragePort` interface and UploadThing `7.x` adapter for optional `<=2 MB` SKU thumbnails (never called inside DB transactions).
