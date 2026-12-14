# Epic — sku-catalog-partners

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** [data-model.md](../data-model.md) · **API:** [openapi.yaml](../contracts/openapi.yaml) · **Screens:** [screens.md](../screens.md) · **ADRs:** [adr/](../adr/)

## Goal

Deliver the bilingual (`uk` default, `en`), multi-tenant product catalog, batch hold, and partners master-data module (`sku-catalog-partners`, Wave 3, Step 4) inside `src/modules/catalog` with full mobile and desktop parity (`SCR-01`–`SCR-09`). `WMS Operator / Dispatcher` users can manage `SKU Category`, `SKU`, optional submit-time `≤ 2 MB` raster thumbnails (`StoragePort` + UploadThing `7.x` outside `withTransaction()`), integer `SKU Packaging` conversion tiers (`≥ 2`), pre-registered `Batch` lots, and unified `Partner` records under a warehouse-wide unique `catalog_barcodes` pool and serialized active-SKU quotas (`200` Custom / `500` Sandbox). `Warehouse Manager / Supervisor` users control `Batch Hold` placement and release backed by mandatory `Reason Code`s and an append-only audit log, while all 9 active warehouse roles get read-only browse, filter, and normalized barcode/batch/partner search.

## Scope

- **In:**
  - `migrations` & `src/shared/db/schema/catalog.ts` — staged paired SQL migrations `01`–`08` (`sku_categories`, `skus`, `sku_packaging`, `catalog_barcodes`, `batches`, `batch_hold_events`, `partners`, `upload_rate_limit_events`) promoted to `migrations/0013`–`0020`.
  - `src/shared/storage/` & `next.config.ts` — `StoragePort`, server-side magic-byte validator (`JPEG`/`PNG`/`WebP`, `≤ 2 MB`), UploadThing `7.x` adapter, and `3mb` Server Action body limit.
  - `src/modules/topology/` & `src/modules/warehouses/` — minimal Step 2/3 extensions (`ADR-0001`, `ADR-0002`): read-only `hasBinCanonicalAddressInTx` facade export, 9-role `catalog` + `partners` navigation items, and removal of `"catalog"` from `UPCOMING_MODULE_SEGMENTS`.
  - `src/modules/catalog/` — 4-layer vertical domain module (`domain`, `application` + pluggable `CatalogUsagePort`, `infrastructure`, `presentation` + Server Actions + Client Islands) and public `index.ts` facade.
  - `src/shared/ui/`, `docs/design-system.md`, & `messages/{uk,en}.json` — 3 new shared primitives (`MediaThumbnail`, `ImageUploadField`, `CheckboxField`) and bilingual catalog/partners microcopy.
  - `src/app/[locale]/w/[warehouseId]/catalog/` & `partners/` — thin `force-dynamic` App Router SSR pages (`SCR-01`, `SCR-02`, `SCR-08`, `loading.tsx`).
  - `tests/e2e/` & `src/modules/catalog/catalog.integration.test.ts` — PostgreSQL 18 concurrency/security integration tests and desktop + mobile Pixel 7 Playwright E2E suite.
- **Out:**
  - Static-bin primary-SKU bindings and live stock balance or ledger tracking (Step 5 `inventory` — Wave 3 parallel-safety boundary).
  - Printable SKU barcode labels and nested LPN container hierarchies (`Pallet -> Box -> SKU`).
  - 3PL multi-depositor owner tariffs, partner returnable-tare debt tracking, and CSV bulk catalog import/export.
  - SVG image uploads, multi-photo product galleries, and public marketing product pages.

## Task map

```mermaid
flowchart LR
    T1["T1 migration: SQL & Drizzle schema"]
    T2["T2 domain: normalization & invariants"]
    T3["T3 wiring: topology lookup & 9-role nav"]
    T4["T4 infra: StoragePort & UploadThing"]
    T5["T5 ui: 3 shared primitives & i18n"]
    T6["T6 infra: Category, SKU, Barcode & Pkg repos"]
    T7["T7 infra: Batch, Hold, Partner & RateLimit repos"]
    T8["T8 app: UsagePort, Categories, SKUs & Thumbnails"]
    T9["T9 app: SKU Packaging conversions"]
    T10["T10 app: Batches & Batch Holds"]
    T11["T11 app: Partners & Read Queries"]
    T12["T12 ports: Service, Facade, Zod & Actions"]
    T13["T13 ui: SCR-03 SKU Form & SCR-04 Categories"]
    T14["T14 ui: SCR-05 Pkg, SCR-06 Batch & SCR-07 Hold"]
    T15["T15 ui: SCR-08 Partners & SCR-09 Form"]
    T16["T16 ui: SCR-01 Catalog & SCR-02 SKU Detail"]
    T17["T17 tests: PG concurrency & E2E suite"]

    T1 --> T6
    T1 --> T7
    T1 --> T17
    T2 --> T6
    T2 --> T7
    T2 --> T8
    T2 --> T9
    T2 --> T10
    T2 --> T11
    T3 --> T12
    T3 --> T15
    T3 --> T16
    T4 --> T8
    T4 --> T12
    T5 --> T13
    T5 --> T14
    T5 --> T15
    T5 --> T16
    T6 --> T8
    T6 --> T9
    T6 --> T11
    T7 --> T10
    T7 --> T11
    T8 --> T9
    T8 --> T10
    T8 --> T11
    T8 --> T12
    T9 --> T12
    T10 --> T12
    T11 --> T12
    T12 --> T13
    T12 --> T14
    T12 --> T15
    T12 --> T16
    T13 --> T16
    T14 --> T16
    T15 --> T16
    T15 --> T17
    T16 --> T17
```

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | [Promote catalog SQL migrations (01–08) and add Drizzle schema](./t01-promote-catalog-migrations-and-schema.md) | migration | — | Staged migrations 01–08 promoted to `migrations/0013`–`0020`, apply/rollback/re-apply cleanly, and match `src/shared/db/schema/catalog.ts`. |
| T2 | [Implement catalog domain normalization, capabilities, invariants, and error helpers](./t02-catalog-domain-normalization-and-invariants.md) | domain | — | Pure unit tests pass for normalization, 5-segment Bin syntax guard, role capabilities, closed UoM/Reason Code sets, metric/date invariants, and quota helpers. |
| T3 | [Expose topology Bin canonical address lookup, 9-role catalog/partners nav, and Action upload limit](./t03-topology-bin-lookup-nine-role-nav-and-body-limit.md) | wiring | — | `hasBinCanonicalAddressInTx` exported on `topology/index.ts`, 9-role `catalog` + `partners` nav active in `warehouses`, `bodySizeLimit: "3mb"` set, and tests pass. |
| T4 | [Materialize shared StoragePort, raster header-byte validator, and UploadThing adapter](./t04-shared-storage-port-validator-and-uploadthing.md) | infra | — | `src/shared/storage/` exports `StoragePort`, magic-byte validator (`JPEG`/`PNG`/`WebP <= 2 MB`, rejects `SVG`), and UploadThing `7.x` adapter with unit tests passing. |
| T5 | [Build 3 new shared UI primitives, register in design system, and add uk/en microcopy](./t05-shared-ui-primitives-and-bilingual-microcopy.md) | ui | — | `MediaThumbnail`, `ImageUploadField`, and `CheckboxField` built and tested in `src/shared/ui/`, registered in `docs/design-system.md`, and `uk`/`en` parity tests pass. |
| T6 | [Implement Drizzle category, SKU, barcode registry, and packaging repositories](./t06-category-sku-barcode-and-packaging-repositories.md) | infra | T1, T2 | Drizzle repositories pass tests for `sku_categories`, `skus` + `catalog_barcodes` sync, active-SKU counts, and `sku_packaging` with strict `warehouse_id` scoping. |
| T7 | [Implement Drizzle batch, append-only hold event, partner, and upload rate-limit repositories](./t07-batch-hold-partner-and-rate-limit-repositories.md) | infra | T1, T2 | Drizzle repositories pass tests for `batches`, append-only `batch_hold_events`, `partners`, and advisory-locked `upload_rate_limit_events` (`15/min`). |
| T8 | [Define CatalogUsagePort and implement SKU Category, SKU lifecycle, quota, and thumbnail use cases](./t08-catalog-usage-port-category-sku-and-thumbnail-use-cases.md) | app | T2, T4, T6 | Unit tests pass for `CatalogUsagePort` doubles, Category CRUD, SKU CRUD + row-locked quotas (`200`/`500`), and outside-tx thumbnail upload + compensation. |
| T9 | [Implement SKU Packaging conversion use cases and barcode registry checks](./t09-sku-packaging-conversion-use-cases.md) | app | T2, T6, T8 | Unit tests pass for `SKU Packaging` create/edit/toggle/delete, active parent check, multiplier `>= 2`, Bin/barcode checks, and post-use multiplier immutability. |
| T10 | [Implement Batch registration and Supervisor Batch Hold use cases](./t10-batch-and-batch-hold-use-cases.md) | app | T2, T7, T8 | Unit tests pass for `Batch` registration/pre-use edit/delete, Supervisor-only `Batch Hold` / release, append-only audit, same-state blocks, and active allocation count. |
| T11 | [Implement unified Partners and read-only catalog query use cases](./t11-partner-and-catalog-query-use-cases.md) | app | T2, T6, T7, T8 | Unit tests pass for Partner CRUD, soft deactivation with open docs, role-narrowing/delete blocks, and 9-role read-only browse, filter, and normalized barcode search. |
| T12 | [Wire catalog service root, public facade, Zod schemas, Server Actions, and error mapping](./t12-catalog-facade-zod-actions-and-error-mapping.md) | ports | T3, T4, T8, T9, T10, T11 | `service.ts`, `index.ts`, Zod schemas, Server Actions (`FormData` + JSON), and `error-mapping.ts` pass tests enforcing dual-role RBAC, audit logs, and error localization. |
| T13 | [Build SCR-03 (SKU Create/Edit Form) and SCR-04 (SKU Categories Manager) dialogs](./t13-sku-form-and-categories-manager-dialogs.md) | ui | T5, T12 | `SCR-03` and `SCR-04` Client Islands implement all `screens.md` states (post-use field locks, submit-time thumbnail replace/remove, quota/rate errors) with unit tests passing. |
| T14 | [Build SCR-05 (Packaging Form), SCR-06 (Batch Form), and SCR-07 (Batch Hold Dialog) dialogs](./t14-packaging-batch-and-batch-hold-dialogs.md) | ui | T5, T12 | `SCR-05`, `SCR-06`, and `SCR-07` Client Islands implement all `screens.md` states (post-use locks, 5 hold / 4 release codes, mandatory `Other` note) with unit tests passing. |
| T15 | [Build SCR-08 (Partners Directory) page and SCR-09 (Partner Form) dialog](./t15-partners-directory-page-and-form-dialog.md) | ui | T3, T5, T12 | `force-dynamic` SSR `SCR-08`, `loading.tsx`, and `SCR-09` implement all `screens.md` states (role/status filters, soft-deactivate guidance, role-gated controls) with tests passing. |
| T16 | [Build SCR-01 (Catalog & SKU List) and SCR-02 (SKU Detail & Sub-resources) pages](./t16-catalog-list-and-sku-detail-pages.md) | ui | T3, T5, T12, T13, T14, T15 | `force-dynamic` SSR `SCR-01`, `SCR-02`, and `loading.tsx` pages mount `SCR-03`–`SCR-07`, export client shells on `catalog/index.ts`, and pass component tests across all states. |
| T17 | [Add PostgreSQL 18 concurrency/security integration tests and desktop + mobile Playwright E2E suite](./t17-pg-concurrency-integration-and-e2e-suite.md) | tests | T1, T15, T16 | PG 18 concurrency/security integration tests (`0` quota/barcode breaches, `0` orphaned media) and desktop + Pixel 7 mobile Playwright E2E tests pass full CI gate. |

## Risks / Hard rules

- **Lock ordering & external I/O (`AGENTS.md`, `ADR-0004`, `ADR-0005`):** Lock parent `warehouses` row via `warehouses.lockWarehouseForUpdate` first inside `withTransaction()`; never execute `StoragePort` (`UploadThing`) HTTP calls inside any PostgreSQL transaction (`drizzle-orm/neon-http` is banned by Biome).
- **No `use cache` on tenant/auth reads (`AGENTS.md`, `ADR-0001`):** Catalog (`SCR-01`, `SCR-02`) and Partners (`SCR-08`) routes must remain `export const dynamic = "force-dynamic"` with live session, warehouse membership, and active-role re-verification on every read and write.
- **Wave 3 parallel safety & Biome module boundaries (`spec.md` §3, `ADR-0002`, `ADR-0003`):** Never import `inventory`, `inbound`, or `outbound` tables or add premature placeholder tables; query `topology` strictly via `hasBinCanonicalAddressInTx` on `@/modules/topology`; isolate downstream checks behind `CatalogUsagePort` defaulting to `noopCatalogUsageProvider`.
- **Upload security & rate-limit durability (`spec.md` §6.1, `ADR-0004`):** Server-side file-header byte inspection permits strictly `JPEG`, `PNG`, and `WebP` (`<= 2 MB`, no `SVG`/HTML), enforced on form submit with `15/min` durable `pg_advisory_xact_lock` throttling and compensating `deleteObject()` cleanup on DB rollback, replacement, removal, or unused SKU delete.
- **Role-split RBAC isolation (`spec.md` §6.1, `ADR-0006`):** Only `WMS Operator / Dispatcher` may mutate `SKU Category`, `SKU`, thumbnail, `SKU Packaging`, `Batch`, or `Partner`; only `Warehouse Manager / Supervisor` may place/lift `Batch Hold` (`is_held` + append-only `batch_hold_events`); all 9 active roles get read-only access with mutation controls hidden.
- **Mobile & bilingual parity (`spec.md` §6, `docs/design-system.md`):** Maintain `CLS <= 0.1` (fixed thumbnail container boxes + layout-matched `loading.tsx`), mobile (`< 768px`) touch targets `>= 44px`, and bilingual (`uk` default, `en`) system enums and copy without leaking raw SQL or internal error codes.
