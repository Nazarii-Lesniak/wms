# Data-model audit — landing-pricing-brand (2026-12-25)

## Summary

- **Schema change:** None (`0` new tables, `0` altered tables, `0` new indexes, `0` new seeds).
- **Staged migration files:** None (`docs/features/landing-pricing-brand/migrations/` intentionally not created — zero schema changes).
- **Live `migrations/` tree:** Untouched. (Note: migrations are always staged under `docs/features/<slug>/migrations/` and promoted by `implement`; for this feature there are none to promote.)
- **Promote-time convention hint (informational):** Repo uses sequential 4-digit paired transactional SQL files `migrations/NNNN_<verb>_<entity>.up.sql` + `.down.sql` applied by `src/shared/db/migrate.ts` and tracked in `_schema_migrations`. Current highest migration is `0053_create_analytics_composite_indexes`, so the next live number for any future schema-changing feature is `0054` (not claimed here).

## Self-check (4 mandatory)

| Check | Result | Notes |
|---|---|---|
| Naming matches repo convention | PASS | Documented existing tables/columns match `snake_case` SQL and `camelCase` Drizzle conventions (`AGENTS.md`). |
| Down reversibility | PASS (N/A — 0 migrations) | No `.up.sql` / `.down.sql` files emitted. |
| FK indexes | PASS | Every FK on touched tables (`sessions.user_id`, `warehouses.owner_id`, `warehouse_memberships.warehouse_id`, `warehouse_memberships.user_id`) is indexed. |
| Convention adherence | PASS | Follows `docs/architecture-map.md`, `docs/adr/0003`, and `sad.md` §2/§6 (zero new tables/columns, zero `neon-http`, zero PII). |

## Drift detection

- **Scope checked:** `src/shared/db/schema/auth.ts` and `src/shared/db/schema/warehouses.ts` against `docs/features/landing-pricing-brand/data-model.md` and `sad.md §6`.
- **Findings:** `0` (`field-without-column`: 0, `column-without-field`: 0, `type-mismatch`: 0, `nullability-mismatch`: 0).
- **`_drift/` proposals:** None.

## Convention deviations, breaking changes & TBDs

- **Convention deviations:** None.
- **Breaking-change decompositions:** None.
- **`<!-- TBD -->` items:** `0`.

## Next stage

- Forward: `/sdd:api landing-pricing-brand` (or fast-lane skip to `/sdd:screens landing-pricing-brand` on `standard` route since there is no API contract change).
