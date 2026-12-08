# AGENTS.md — `src/modules/` Domain Boundaries

Every vertical domain module under `src/modules/<module>/` follows a strict four-layer architecture plus a single public facade:

```text
src/modules/<module>/
├── domain/          # Pure TypeScript: entities, value objects, state machines, invariants
├── application/     # Use cases, port interfaces, transactional orchestration, Result<T, AppError>
├── infrastructure/  # Drizzle repositories, external adapters (StoragePort, Better Auth)
├── presentation/    # Server Actions, Zod schemas, React components, next-intl error mapping
└── index.ts         # Public facade — the ONLY import target allowed from other modules or src/app/
```

## Biome-Enforced Layer Rules (`biome.json`)

1. **`domain/` is pure TypeScript:** Must NEVER import `react`, `react-dom`, `next`, `next/*`, `drizzle-orm`, `@/shared/db/*`, or outer layers (`../application/*`, `../infrastructure/*`, `../presentation/*`).
2. **`application/` orchestrates via ports:** Must NEVER import `react`, `../presentation/*`, or `../infrastructure/*`. Returns typed `Result<T, AppError>` with stable machine error codes (`INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, `TASK_ALREADY_CLAIMED`, `QUOTA_EXCEEDED`, `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `INTERNAL_ERROR`).
3. **`presentation/` never touches the DB:** Must NEVER import `drizzle-orm`, `@/shared/db/*`, or `../infrastructure/*`. Maps `AppError.code` to localized `uk`/`en` messages and never leaks raw SQL or stack traces.
4. **No deep cross-module imports:** Cross-module calls go synchronously through `@/modules/<target>` (`index.ts`), passing the caller's active `DatabaseTransaction` (`tx`) handle when atomic persistence is required. Never import `@/modules/<other>/*` or traverse `../../**`.

## Single-Owner Inventory Invariant

- **Only `src/modules/inventory`** may write to `stock_quants` and `stock_ledger`.
- Importing `@/shared/db/schema/inventory` outside `src/modules/inventory/infrastructure/**` and `src/shared/db/**` is mechanically blocked by Biome.
- Other modules (`inbound`, `outbound`, `tasks`, `audit`, `sandbox`) must call `src/modules/inventory/index.ts` inside a shared `withTransaction(async (tx) => ...)` boundary.

## Multi-Tenant & Concurrency Checklist

- Every repository method takes an explicit verified `warehouseId` and filters every query/mutation by `warehouse_id`.
- Never execute external HTTP requests (OAuth, UploadThing) inside `withTransaction()`.
- Obey the lock hierarchy: `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`.
- Lock multi-row `stock_quants` queries in deterministic order: `ORDER BY location_id ASC, sku_id ASC, batch_id ASC NULLS FIRST FOR UPDATE`.
- Claim queued tasks with `FOR UPDATE SKIP LOCKED`.
