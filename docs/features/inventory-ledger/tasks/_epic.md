# Epic — inventory-ledger

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** [data-model.md](../data-model.md) · **API:** [openapi.yaml](../contracts/openapi.yaml) · **Screens:** [screens.md](../screens.md) · **ADRs:** [adr/](../adr/)

## Goal

Deliver the bilingual (`uk` default, `en`), multi-tenant, concurrency-safe `inventory-ledger` engine inside `src/modules/inventory` as the sole transactional owner of live three-counter `Stock Quant` balances (`on-hand`, `allocated`, `expected`), an immutable zero-sum double-entry `Stock Ledger`, configurable `Putaway Rule` cascades, warehouse-local `FEFO / FIFO Allocation`, atomic manual bin-to-bin moves, and Reason-Coded `lost_and_found` adjustments. Accessible with full mobile and desktop parity (`SCR-01`–`SCR-08`), Step 5 closes the core stock accounting foundation required for Inbound (`Step 6`), Outbound (`Step 7`), Audit (`Step 8`), and Sandbox/Analytics (`Step 9`).

## Scope

- **In:** `migration` (`0021`–`0025` + Drizzle `inventory.ts`), `domain` (lock keys, FIFO lineage, capacity math, 4-tier putaway, FEFO/FIFO selector), `infra` (Drizzle repos, sliding-window rate limiter, query repo), `app` (Putaway Rules, `lost_and_found`, manual moves, FEFO/FIFO allocate/release/preview, putaway/expected/`Soft Freeze` redirect, virtual postings), `wiring` (dual-tier facade + `src/instrumentation.ts`), `ports` (sibling hooks in `warehouses`, `topology`, `catalog` + Server Actions & `uk`/`en` messages), `ui` (`SCR-01`–`SCR-08`), `tests` (Postgres 18 concurrency integration + Playwright desktop/mobile E2E).
- **Out:** Inbound ASN documents and receiving terminals (`Step 6`), outbound orders, snake-route picking carts, packing/shipping stations (`Step 7`), blind cycle count workflows (`Step 8`), 3D bin-packing, nested LPNs, and financial COGS valuation (`spec.md` §3).

## Task map

```mermaid
flowchart LR
    T1[T1 migration] --> T3[T3 infra repos]
    T1 --> T4[T4 infra rate-limit & queries]
    T2[T2 domain] --> T3
    T2 --> T4
    T2 --> T5[T5 app rules]
    T2 --> T6[T6 app adjust & move]
    T2 --> T7[T7 app fefo-fifo]
    T2 --> T8[T8 app putaway & virtual]
    T3 --> T5
    T3 --> T6
    T3 --> T7
    T3 --> T8
    T4 --> T5
    T4 --> T6
    T4 --> T7
    T4 --> T8
    T5 --> T9[T9 wiring facade & IoC]
    T6 --> T9
    T7 --> T9
    T8 --> T9
    T9 --> T10[T10 ports sibling hooks]
    T9 --> T11[T11 ports actions & i18n]
    T10 --> T12[T12 ui SCR-01 & SCR-02]
    T11 --> T12
    T11 --> T13[T13 ui SCR-03 SCR-04 SCR-08]
    T11 --> T14[T14 ui SCR-05 SCR-06 SCR-07]
    T10 --> T15[T15 tests pg concurrency]
    T12 --> T16[T16 tests e2e mobile/desktop]
    T13 --> T16
    T14 --> T16
```

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | [Promote inventory-ledger SQL migrations and Drizzle schema](./t1-promote-migrations-and-schema.md) | migration | — | Staged 01..05 apply/revert cleanly as 0021..0025 and `inventory.ts` passes schema tests |
| T2 | [Implement inventory domain invariants, capacity math, putaway cascade, and FEFO/FIFO selector](./t2-implement-domain-engine.md) | domain | — | Pure-domain unit tests pass for lock keys, FIFO lineage, capacity, putaway, and FEFO/FIFO |
| T3 | [Build Stock Quant, Ledger, Putaway Rule, and Expected Commitment Drizzle repositories](./t3-build-core-repositories.md) | infra | T1, T2 | Repo tests verify upsert, canonical `FOR UPDATE`, append-only ledger, and reference checks |
| T4 | [Implement PostgreSQL sliding-window write rate limiter and read/query repositories](./t4-build-rate-limit-and-queries.md) | infra | T1, T2 | Rate-limit (`<= 60/min`) and cursor-paginated query/reconciliation repo tests pass |
| T5 | [Implement Putaway Rule CRUD and lifecycle use cases](./t5-implement-putaway-rule-use-cases.md) | app | T2, T3, T4 | Tests verify `System Administrator` CRUD, static-bin uniqueness, and `CONFLICT` delete lock |
| T6 | [Implement Lost & Found adjustments and Manual Bin-to-Bin Move use cases](./t6-implement-adjustments-and-moves.md) | app | T2, T3, T4 | Tests verify `lost_and_found`, manual moves (`Available` first + `ReservationRelocationPort`), and guards |
| T7 | [Implement FEFO/FIFO Allocation, Release, and Read-Only Preview use cases](./t7-implement-fefo-fifo-use-cases.md) | app | T2, T3, T4 | Tests verify warehouse-local expiry, all-or-nothing vs partial, release, and `SCR-08` preview |
| T8 | [Implement Putaway Suggestion, Expected Commitment, Soft Freeze Redirect, and Virtual Posting use cases](./t8-implement-putaway-and-virtual-postings.md) | app | T2, T3, T4 | Tests verify 4-tier putaway, `Soft Freeze` redirect (`is_unplaced`), and virtual transfers |
| T9 | [Implement Inventory cross-context IoC adapters and wire dual-tier facade + instrumentation](./t9-wire-facade-and-ioc.md) | wiring | T5, T6, T7, T8 | Live `BinOccupancyPort`/`InventoryFreezeRedirectPort`/`CatalogUsagePort` + `instrumentation.ts` pass |
| T10 | [Wire sibling hooks in warehouses roles, topology occupancy/freeze redirect, and catalog usage checks](./t10-wire-sibling-hooks.md) | ports | T9 | 9-role nav, `topology` `updateBin`/`Soft Freeze` redirect, and `catalog` guards pass |
| T11 | [Implement Inventory Zod schemas, error mapping, Server Actions, and uk/en i18n catalog](./t11-implement-actions-and-i18n.md) | ports | T9 | Zod schemas, `uk`/`en` `next-intl` messages, error mapping, and 6 Server Actions pass |
| T12 | [Build Inventory Stock & Reconciliation page (SCR-01) and Stock Ledger History page (SCR-02)](./t12-build-stock-and-ledger-pages.md) | ui | T10, T11 | `SCR-01` (`unplaced-alert`, reconciliation) and `SCR-02` (boundary offsets) component tests pass |
| T13 | [Build Manual Move (SCR-03), Lost & Found Adjustment (SCR-04), and FEFO Preview (SCR-08) dialogs](./t13-build-stock-operation-dialogs.md) | ui | T11 | `SCR-03`, `SCR-04`, `SCR-08` component tests pass for all declared states |
| T14 | [Build Putaway Rules Directory (SCR-05) and Rule Create/Edit/Lifecycle dialogs (SCR-06, SCR-07)](./t14-build-putaway-rules-ui.md) | ui | T11 | `SCR-05`, `SCR-06`, `SCR-07` component tests pass including `409` soft-deactivate fallback |
| T15 | [Add PostgreSQL 18 integration, concurrency, and cross-context lock test suite](./t15-add-pg-concurrency-integration-tests.md) | tests | T10 | Docker PG 18 `Promise.all` concurrency, rate-limit, and sibling lock integration tests pass |
| T16 | [Add Playwright desktop and mobile (Pixel 7) E2E tests for SCR-01..SCR-08](./t16-add-playwright-e2e-tests.md) | tests | T12, T13, T14 | Desktop + Pixel 7 mobile E2E tests pass including `CLS <= 0.1` and `>= 44px` touch targets |

## Risks / Hard rules

- **Lock hierarchy & canonical row order:** `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`; lock `stock_quants` in `ORDER BY location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC FOR UPDATE` (`sad.md` §2, `ADR-0003`).
- **Single-owner schema & layer isolation:** Only `src/modules/inventory/infrastructure/**` and `src/shared/db/**` may import `@/shared/db/schema/inventory`; zero external HTTP calls inside `withTransaction()`; zero `use cache` on `warehouse_id`/auth reads (`AGENTS.md`, `biome.json`).
- **Cold-start IoC registration:** Register `BinOccupancyPort`, `InventoryFreezeRedirectPort`, and `CatalogUsagePort` in `src/instrumentation.ts` so cold-started `topology` / `catalog` actions enforce `AC-12` (`sad.md` §11, `ADR-0009`).
- **AuthZ & rate limiting:** Hide-existence `Not Found` for non-members, server-side role re-verification across all 9 roles (`AC-11`), `<= 60 req/min` sliding-window limit on external Step 5 writes only (`ADR-0008`), cursor pagination `<= 100` rows/page (`spec.md` §6.1).
