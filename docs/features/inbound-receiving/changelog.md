# Changelog — `inbound-receiving`

## `inbound-receiving` — Inbound ASN receiving, quarantine dispositions, barcode label printing & putaway task queue

**What:** Adds end-to-end inbound warehouse receiving (`SCR-01`..`SCR-09`) across bilingual (`uk`/`en`) desktop and mobile surfaces:
- **ASN lifecycle (`SCR-01`, `SCR-02`, `SCR-05`):** Create, edit, delete, release, and cancel ASNs (`draft -> expected -> in_receiving -> discrepancy -> closed | cancelled`), with per-line packaging tiers, 1:1 `good + defect/quarantine` routing to `discrepancy` for supervisor review without requiring shortage/surplus reason codes, and discrepancy reopen/close flows.
- **Dock receiving (`SCR-03`):** 3-way barcode input (USB keyboard-wedge with focused-input guard, camera scan, manual/1-tap simulate), structured batch QR payload parsing, `SKU Packaging` barcode resolution, client UUIDv7 idempotency replay with spawned task summary, warehouse-local IANA timezone expiry checking, and automatic quarantine routing prompts preserving `defect` status.
- **Browser-local barcode labels (`SCR-04`):** Interactive SKU/bin metadata picker (`<= 50` labels per batch), thermal (`58x40`, `100x50`), custom (`30..210 x 20..297 mm`), and A4 sheet PDF generation rendered locally with Cyrillic support and strict validation.
- **Quarantine dispositions (`SCR-06`):** Supervisor-only `release_to_good` (spawning a `Putaway Task` with propagated `targetBinId`), `return_to_supplier`, and `write_off_scrap` actions with expired-lot and `Batch Hold` enforcement and warehouse-local `Expired` badge evaluation.
- **Putaway task queue & execution (`SCR-07`, `SCR-08`, `SCR-09`):** `FOR UPDATE SKIP LOCKED` claiming, single-active-task enforcement, source/target bin scan confirmation, manual target override, pre-pickup and post-pickup abort, supervisor reclaim with cart return and fallback source-bin updates, `Soft Freeze` target redirection, and idle/visibility-gated TanStack Query polling (`90s` idle / hidden tab pause).

**Why:** Delivers Step 6 of the WMS roadmap ([spec](spec.md) §1/§2) so receivers, operators, pickers, and warehouse managers can execute receiving and putaway atomically on the `$0` Vercel + Neon stack. Key architectural decisions:
- [ADR-0001](adr/0001-declare-fullstack-backend-and-web-frontend-surfaces.md) — fullstack backend & web-frontend surfaces
- [ADR-0002](adr/0002-use-hybrid-rsc-and-idle-gated-tanstack-query-polling.md) — hybrid RSC + idle-gated TanStack Query polling
- [ADR-0003](adr/0003-orchestrate-cross-module-writes-in-single-database-transaction.md) — single-transaction cross-module writes (`withResultTransaction` rolls back on `err(...)`)
- [ADR-0004](adr/0004-claim-putaway-tasks-with-skip-locked-and-partial-unique-index.md) — `FOR UPDATE SKIP LOCKED` + single-active-task partial unique index
- [ADR-0005](adr/0005-enforce-client-uuidv7-receipt-idempotency-and-partial-quarantine-disposition.md) — client UUIDv7 receipt idempotency & partial quarantine disposition
- [ADR-0006](adr/0006-render-vector-barcodes-and-pdf-labels-locally-in-browser.md) — browser-local vector barcodes & PDF label generation
- [ADR-0007](adr/0007-compose-cross-module-ioc-ports-in-instrumentation-root.md) — composition-root IoC wiring in `src/instrumentation.ts`

**How to use:**
- UI routes: `/{locale}/w/{warehouseId}/inbound`, `/inbound/{asnId}/receive`, `/inbound/{asnId}/discrepancy`, `/inbound/quarantine`, `/tasks`, `/tasks/{taskId}`.
- REST read/write endpoints (see [openapi.yaml](contracts/openapi.yaml)):
  - `GET/POST /api/w/{warehouseId}/inbound/asns` (`?after=` cursor pagination, `status`/`partnerId`/`skuId`/`search` filters)
  - `GET/PATCH/DELETE /api/w/{warehouseId}/inbound/asns/{asnId}` (`AsnDetail` envelope `{ asn, lines, receiptBatches }`, `204` on `DELETE`)
  - `GET/POST /api/w/{warehouseId}/inbound/quarantine/dispositions` (returns `QuarantineDispositionResult` with `spawnedTask.targetBinId`)
  - `GET /api/w/{warehouseId}/inbound/labels/metadata` (returns `LabelMetadataItem[]` for `receiver`/`wms_operator`/`picker`)
  - `GET /api/w/{warehouseId}/tasks` (`ASC` ordering, `status`/`skuId`/`assignedToUserId`/`needsTargetBin`/`search` filters)

**Operational notes:**
- **Migrations:** Promotes paired transactional raw SQL migrations `0026`–`0033` into `migrations/` (`0026_alter_auth_rate_limits_add_inbound_tasks_scope`, `0027_alter_stock_ledger_entries_for_quality_conversion`, `0028_alter_expected_commitments_add_warehouse_id_unique`, `0029_create_asns`, `0030_create_asn_lines`, `0031_create_inbound_receipt_batches`, `0032_create_quarantine_dispositions`, `0033_create_warehouse_tasks`). Run `pnpm db:migrate` on deploy.
- **Feature flag / config:** None.
- **Rollback:** Run `pnpm db:rollback` to revert `0033` down to `0026` in reverse order and revert the deploy.

**Acceptance criteria delivered:** `AC-01`..`AC-14` (`AC-14a`–`AC-14f`). Final clean-context review verdict: `PASS` ([review-2026-12-21-r3.md](_review/review-2026-12-21-r3.md)).

## 2026-12-30 — Turbopack cross-module provider registry, receiving putaway banner & capacity `errorReason` localization

**What:**
- Replaced module-level `let` provider/logger variables across all 8 module services and `src/instrumentation.ts` with a shared `globalThis[Symbol.for("wms.crossModuleProviders.v1")]` registry (`src/shared/runtime/provider-registry.ts`) plus strict non-test runtime guards against silent `noop` execution.
- Surfaced spawned putaway task status (and explicit `Needs Target Bin` warnings) on dock receiving (`SCR-03`) with a 44px mobile-safe link to `/tasks`.
- Routed putaway and putback capacity conflict `errorReason` codes (`SKU_WEIGHT_REQUIRED_FOR_BIN`, `BIN_WEIGHT_CAPACITY_EXCEEDED`, `BIN_DIMENSION_CAPACITY_EXCEEDED`) to localized `uk`/`en` `inventory.errors.*` messages.
- Added a production-build Playwright E2E regression test (`tests/e2e/production-cross-module-flow.spec.ts`) with `PLAYWRIGHT_FRESH_SERVER=1` support.

**Why:** Fixes production Next.js 16 + Turbopack split-runtime `moduleCache` and setter tree-shaking that prevented `Putaway Task` creation on `good` receipts ([spec](spec.md) `AC-03`, `AC-10`, `AC-14`; [ADR-0007](adr/0007-compose-cross-module-ioc-ports-in-instrumentation-root.md); fix record [_fixes/2026-12-30-turbopack-providers-and-receiving-putaway-ux.md](_fixes/2026-12-30-turbopack-providers-and-receiving-putaway-ux.md)).

**Operational notes:**
- **Migrations:** None.
- **Feature flag / config:** Optional `PLAYWRIGHT_FRESH_SERVER=1` disables `reuseExistingServer` in `playwright.config.ts`.
- **Rollback:** Revert the deploy commit; no schema rollback required.

**Review verdict:** `PASS` ([review-2026-12-30.md](_review/review-2026-12-30.md)).
