# Changelog — warehouse-topology

## warehouse-topology — Physical Zones, 5-Level Bins, Snake-Route Bulk Generator & Soft Freeze Audit

**What:** Added bilingual (`uk` default, `en`) multi-tenant physical warehouse topology management (`SCR-01`–`SCR-07`) across desktop and mobile viewports. System Administrators can configure typed operational Zones (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`), create and edit 5-level canonically addressed Bins (`Zone -> Aisle -> Rack -> Tier -> Slot`) with `static`/`dynamic` storage modes and optional metric capacity limits (`kg`, `cm`), run an atomic snake-route Bulk Bin Generator (up to 100 Bins per request under a 10-attempts / trailing-60s rate limit), and deactivate, reactivate, or hard-delete unused Bins within atomic active-Bin quotas (`100` on Free `Custom Warehouse`, `200` on `Sandbox Warehouse`). Warehouse Managers / Supervisors can place and lift `Soft Freeze` holds using structured Reason Codes backed by an append-only audit log, while all 9 active warehouse roles gain read-only topology browsing, URL-synced filtering, barcode search, and Bin freeze-history inspection.

**Why:** Establishes the physical warehouse location schema, immutable barcode addressing, snake-route Pick Sequence ordering, and `Soft Freeze` operational safety controls required to unlock Step 5 (`inventory` ledger and putaway/allocation) while staying parallel-safe alongside Step 4 (`catalog`) ([`spec`](spec.md) §1–§2).
- Spec: [`docs/features/warehouse-topology/spec.md`](spec.md)
- Architecture: [`docs/features/warehouse-topology/sad.md`](sad.md)
- Review (`PASS`): [`docs/features/warehouse-topology/_review/review-2026-12-09-r3.md`](_review/review-2026-12-09-r3.md)
- Key decisions:
  - [`ADR-0001`](adr/0001-render-topology-via-hybrid-ssr-server-actions-and-client-islands.md) — Hybrid `force-dynamic` SSR directory, Zod-validated Server Actions, and focused Client Islands (`src/shared/ui/`)
  - [`ADR-0002`](adr/0002-model-physical-topology-as-dedicated-zones-bins-and-append-only-freeze-events.md) — Dedicated `zones`, `bins`, and append-only `bin_freeze_events` tables
  - [`ADR-0003`](adr/0003-serialize-bin-quotas-and-pick-sequences-via-warehouse-row-locking.md) — Warehouse row-level `FOR UPDATE` serialization for active-Bin quotas and `MAX(pick_sequence) + 10`
  - [`ADR-0004`](adr/0004-isolate-wave-3-occupancy-guards-behind-transactional-bin-occupancy-port.md) — Transactional IoC `BinOccupancyPort` isolating Wave 3 stock/task occupancy checks
  - [`ADR-0005`](adr/0005-enforce-bulk-generation-rate-limit-via-postgresql-sliding-window-log.md) — PostgreSQL sliding-window pre-flight rate-limit log with per-user advisory locks
  - [`ADR-0006`](adr/0006-expose-typed-topology-facade-with-isolated-automatic-freeze-and-minimal-warehouses-extensions.md) — Typed public module facade with isolated internal `applyAutomaticShortPickFreeze`

**How to use:**
- **UI routes:** `/[locale]/w/[warehouseId]/topology` (`SCR-01` Topology Directory with URL-synced `FilterBar`, Zone strip, `SCR-02` Zone dialog, `SCR-04` Bin dialog, `SCR-05` Bulk Bin Generator dialog, `SCR-06` Confirm dialog, `SCR-07` Soft Freeze / Unblock dialog) and `/[locale]/w/[warehouseId]/topology/bins/[binId]` (`SCR-03` Bin Detail & newest-first Soft Freeze history).
- **Module facade (`src/modules/topology/index.ts`):** `listZones`, `listBins`, `getBinDetail`, `createZone`, `updateZone`, `deleteZone`, `createBin`, `updateBin`, `bulkGenerateBins`, `deactivateBin`, `reactivateBin`, `deleteBin`, `softFreezeBin`, `unblockBin`, `setBinOccupancyProvider`, and `applyAutomaticShortPickFreeze`.
- Full interface contract & examples: [`docs/features/warehouse-topology/contracts/openapi.yaml`](contracts/openapi.yaml).

**Operational notes:**
- **Migrations (`0009`–`0012`):** Adds `migrations/0009_create_zones.up.sql`, `0010_create_bins.up.sql`, `0011_create_bin_freeze_events.up.sql`, and `0012_create_topology_bulk_rate_limit_events.up.sql` (plus paired `.down.sql` rollbacks). Run `pnpm db:migrate` against PostgreSQL 18 / Neon before deploying.
- **Configuration / Wave 3 IoC wiring:** No new environment variables or feature flags. By default `BinOccupancyPort` uses `noopBinOccupancyProvider` (reporting zero stock/task occupancy in Wave 3 until Steps 5–7 call `setBinOccupancyProvider(...)`).
- **Rollback:** Revert the branch merge/deploy and roll back migrations `0012` down to `0009` via `pnpm db:rollback` (paired `.down.sql` files).

**Verification summary (local, 2026-12-09):**
- `pnpm exec vitest run --project unit` (`src/modules/topology`, `src/modules/warehouses`, `messages.test.ts`, `topology-primitives.test.tsx`, `topology.test.ts`) — passed (`21` files, `69` tests).
- `pnpm exec biome lint .` (`205` files) and `pnpm exec biome check` on all `55` topology/shared/app/i18n/e2e files — passed (`0` errors).
- `pnpm typecheck` (`tsc --noEmit`) — passed (`0` errors).
- Runtime AC spot-checks via `pnpm exec tsx` (`AC-05` snake-route Pick Sequence, `AC-06` schema validation keys, `AC-06b` `retry_after_seconds` mapping, `AC-11` manual freeze guards) — passed.
- Deferred (Docker / PostgreSQL 18 unreachable and Turbopack junction creation restricted inside Windows sandbox): `pnpm db:migrate`, `pnpm test:integration`, `pnpm test:e2e`, and `pnpm build` — run in CI or staging with PostgreSQL 18 provisioned before merging.

**Acceptance criteria delivered:**
- `AC-01`–`AC-02`: Typed Zone CRUD with uppercase code normalization and populated-Zone immutability/delete guards.
- `AC-03`–`AC-04`: 5-level Bin CRUD, immutable canonical barcode address and `Tier Level`, `+10` Storage `Pick Sequence`, and positive 2-decimal metric limits.
- `AC-05`–`AC-06b`: Atomic snake-route Bulk Bin Generator (1–100 Bins), `FOR UPDATE` quota/collision serialization, and trailing-60s 10-attempt rate limiting.
- `AC-07`–`AC-09`: Clean hard-delete, soft deactivation/reactivation with Zone-type readiness warnings, `BinOccupancyPort` + freeze-history guards, and independent `200`-Bin Sandbox ceiling.
- `AC-10`–`AC-12`: Supervisor-only manual `Soft Freeze` / unblock (`short_pick_discrepancy` excluded from manual UI/actions) with append-only audit log and strict role-split enforcement.
- `AC-13`–`AC-14`: 9-role read-only desktop/mobile directory + detail views in `uk`/`en` and cross-tenant hide-existence `404` isolation.
