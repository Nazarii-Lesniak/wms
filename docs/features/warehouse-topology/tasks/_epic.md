# Epic — warehouse-topology

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** [data-model.md](../data-model.md) · **API:** [openapi.yaml](../contracts/openapi.yaml) · **Screens:** [screens.md](../screens.md) · **ADRs:** [adr/](../adr/)

## Goal

Deliver the bilingual (`uk` default, `en`), tenant-isolated physical warehouse topology module (`warehouse-topology`, Wave 3) so a `System Administrator` can configure typed `Zone`s and 5-level canonically addressed `Bin`s (`Zone -> Aisle -> Rack -> Tier -> Slot`) individually or via an atomic step-10 snake-route Bulk Bin Generator under strict active-Bin quotas (`100` Custom / `200` Sandbox). Empower a `Warehouse Manager / Supervisor` to place and lift `Soft Freeze` holds backed by mandatory structured Reason Codes and an append-only audit trail, while granting all 9 active warehouse roles read-only browse, filter, and search parity on desktop and mobile (`SCR-01`–`SCR-07`).

## Scope

- **In:**
  - `migrations` & `src/shared/db/schema/topology.ts` — staged paired SQL migrations `01`–`04` (`zones`, `bins`, `bin_freeze_events`, `topology_bulk_rate_limit_events`) promoted to `migrations/0009`–`0012`.
  - `src/modules/warehouses/` — minimal Step 2 extensions (`ADR-0003`, `ADR-0006`): `lockWarehouseForUpdate(tx, warehouseId)` export and 9-role `topology` Workspace Shell navigation.
  - `src/modules/topology/` — 4-layer vertical domain module (`domain`, `application` + `BinOccupancyPort`, `infrastructure`, `presentation` + Server Actions + Client Islands) and public `index.ts` facade (including isolated `applyAutomaticShortPickFreeze(tx, ...)`).
  - `src/shared/ui/` & `docs/design-system.md` — 4 new shared primitives (`FilterBar`, `FormDialog`, `SelectField`, `TextAreaField`) + `messages/{uk,en}.json` topology microcopy.
  - `src/app/[locale]/w/[warehouseId]/topology/` — thin `force-dynamic` App Router pages (`SCR-01`, `loading.tsx`, `SCR-03`).
  - `tests/e2e/` & `src/modules/topology/*.integration.test.ts` — PostgreSQL 18 concurrency/security integration tests and desktop + mobile Pixel 7 Playwright E2E suite.
- **Out:**
  - Primary-SKU binding for static Bins (Step 5 `inventory` putaway rules — Wave 3 parallel-safety boundary).
  - Virtual transit and system locations (`cart_user_<id>`, `external_supplier`, `shipped`, `lost_and_found` — Step 5 `inventory`).
  - Forklift or MHE upper-tier task locks (`Tier Level` is a putaway preference hint only).
  - Printable barcode label generation, nested LPN container hierarchies, and CSV topology import/export.

## Task map

```mermaid
flowchart LR
    T1["T1 migration: SQL & Drizzle schema"] --> T5["T5 infra: Drizzle & rate-limit repos"]
    T2["T2 domain: invariants & snake-route"] --> T5
    T2 --> T6["T6 app: Zones, Bins & queries"]
    T2 --> T7["T7 app: Bulk, lifecycle & freeze"]
    T3["T3 wiring: warehouses lock & 9-role nav"] --> T6
    T3 --> T7
    T3 --> T11["T11 ui: SCR-01 & SCR-03 pages"]
    T5 --> T6
    T5 --> T7
    T6 --> T8["T8 ports: facade, Zod & Server Actions"]
    T7 --> T8
    T4["T4 ui: 4 shared primitives & i18n"] --> T9["T9 ui: SCR-02, SCR-04 & SCR-05 forms"]
    T4 --> T10["T10 ui: SCR-06 & SCR-07 dialogs"]
    T4 --> T11
    T8 --> T9
    T8 --> T10
    T8 --> T11
    T9 --> T11
    T10 --> T11
    T1 --> T12["T12 tests: PG concurrency & E2E"]
    T11 --> T12
```

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | [Promote topology SQL migrations (01–04) and add Drizzle schema](./t01-promote-topology-migrations-and-schema.md) | migration | — | Staged migrations 01–04 promoted to `migrations/0009`–`0012`, apply/rollback/re-apply cleanly, and match `src/shared/db/schema/topology.ts`. |
| T2 | [Implement topology domain invariants, snake-route generator, and freeze unions](./t02-topology-domain-invariants-and-snake-route.md) | domain | — | Pure unit tests pass for zone/bin normalization, `Tier Level`, step-10 snake-route generator, manual vs automatic freeze unions, and `BinOccupancySnapshot`. |
| T3 | [Extend warehouses facade with lockWarehouseForUpdate and 9-role topology nav](./t03-warehouses-lock-helper-and-nine-role-nav.md) | wiring | — | `lockWarehouseForUpdate(tx, warehouseId)` exported on `warehouses/index.ts`, `topology` nav enabled for all 9 roles, and `warehouses` regression tests pass. |
| T4 | [Build 4 new shared UI primitives, register in design system, and add uk/en microcopy](./t04-shared-ui-primitives-and-bilingual-microcopy.md) | ui | — | `FilterBar`, `FormDialog`, `SelectField`, `TextAreaField` built in `src/shared/ui/`, registered in `docs/design-system.md`, and `uk`/`en` key-parity tests pass. |
| T5 | [Implement Drizzle topology repositories and sliding-window bulk rate-limit repository](./t05-topology-drizzle-and-rate-limit-repositories.md) | infra | T1, T2 | PG 18 repository integration tests pass for `zones`, `bins`, append-only `bin_freeze_events`, and `topology_bulk_rate_limit_events` advisory-locked sliding window. |
| T6 | [Implement Zone CRUD, individual Bin CRUD, and read-only topology query use cases](./t06-zones-bins-and-directory-use-cases.md) | app | T2, T3, T5 | Unit tests pass for Zone/Bin CRUD, populated-Zone immutability, row-locked quotas, hide-existence reads, and role-split authorization. |
| T7 | [Implement BinOccupancyPort, Bulk Bin Generator, Bin lifecycle, and Soft Freeze use cases](./t07-bulk-lifecycle-occupancy-and-freeze-use-cases.md) | app | T2, T3, T5 | Unit tests pass for `BinOccupancyPort` doubles, atomic bulk generation + rate limit, deactivate/delete/reactivate, manual freeze/unblock, and `applyAutomaticShortPickFreeze`. |
| T8 | [Wire topology service, public facade, Zod schemas, Server Actions, and error mapping](./t08-topology-facade-zod-actions-and-error-mapping.md) | ports | T6, T7 | `service.ts`, `index.ts`, Zod schemas, Server Actions, and `error-mapping.ts` pass unit tests enforcing role-split RBAC, manual-only freeze codes, and localized errors. |
| T9 | [Build SCR-02 (Zone Form), SCR-04 (Bin Form), and SCR-05 (Bulk Bin Generator) dialogs](./t09-zone-bin-and-bulk-generator-dialogs.md) | ui | T4, T8 | `SCR-02`, `SCR-04`, and `SCR-05` Client Islands implement all `screens.md` states (live preview, quota delta, cooldown, inline validation) with unit tests passing. |
| T10 | [Build SCR-06 (Lifecycle & Zone Delete Confirm) and SCR-07 (Soft Freeze / Unblock) dialogs](./t10-lifecycle-confirm-and-soft-freeze-dialogs.md) | ui | T4, T8 | `SCR-06` and `SCR-07` Client Islands implement all `screens.md` states (4 confirm modes, 5 manual freeze / 4 unblock codes, mandatory `Other` note) with unit tests passing. |
| T11 | [Build SCR-01 (Topology Directory) and SCR-03 (Bin Detail & Freeze History) pages](./t11-topology-directory-and-bin-detail-pages.md) | ui | T3, T4, T8, T9, T10 | `force-dynamic` RSC `SCR-01`, `loading.tsx`, and `SCR-03` implement all `screens.md` states (zero `use cache`, URL-synced filters, role-gated controls, readiness warnings) with unit tests passing. |
| T12 | [Add PostgreSQL 18 concurrency/security integration tests and desktop + mobile Playwright E2E suite](./t12-concurrency-integration-and-mobile-desktop-e2e.md) | tests | T1, T11 | PG 18 concurrency/security integration tests and desktop + mobile Pixel 7 Playwright E2E tests (`CLS <= 0.1`, `>= 44px` targets, `uk`/`en`) pass alongside full CI gate. |

## Risks / Hard rules

- **Lock ordering & transactions (`AGENTS.md`, `ADR-0003`):** Always lock `warehouses -> documents -> tasks -> bins/locations -> stock_quants -> stock_ledger` inside `withTransaction()`; zero external HTTP calls inside `tx`; `drizzle-orm/neon-http` is banned by Biome.
- **No `use cache` on tenant/auth reads (`AGENTS.md`, `ADR-0001`):** Topology routes (`SCR-01`, `SCR-03`) must remain `force-dynamic` with live session, membership, and active-role re-verification on every read and mutation.
- **Wave 3 parallel safety & acyclic modules (`spec.md` §3, `ADR-0004`):** Never import `catalog`, `inventory`, or `tasks` from `topology`; never add premature placeholder tables; isolate occupancy checks behind `BinOccupancyPort` defaulting to `noopBinOccupancyProvider`.
- **RBAC isolation of automatic vs manual Soft Freeze (`ADR-0006`):** `SCR-07` and manual `softFreezeBin` must reject `short_pick_discrepancy` at both TypeScript and Zod layers; only `Warehouse Manager / Supervisor` may place/lift manual freezes and only `System Administrator` may mutate Zones/Bins.
- **Zero-budget serverless bounds (`spec.md` §6, `ADR-0005`):** No paid Redis or background cron jobs; opportunistic expired-row cleanup on `topology_bulk_rate_limit_events` preserves Neon Free 5-minute scale-to-zero.
- **Layout & bilingual parity (`spec.md` §6, `docs/design-system.md`):** `CLS <= 0.1`, touch targets `>= 44px` on mobile (`< 768px`), and owner-approved `uk` (default) / `en` microcopy with zero raw SQL or internal error codes exposed to UI clients.
