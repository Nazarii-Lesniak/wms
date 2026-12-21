# Epic — outbound-fulfillment

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** [data-model.md](../data-model.md) · **API:** [openapi.yaml](../contracts/openapi.yaml) · **Screens:** [screens.md](../screens.md) · **ADRs:** [adr/](../adr/)

## Goal

Deliver Step 7 (`outbound-fulfillment`): an end-to-end, concurrency-safe, bilingual (`uk` default, `en`) outbound customer fulfillment loop across desktop and mobile (`New -> Allocated -> In Picking -> Picked -> Checked -> Packed -> Shipped`, or `Cancelled`), preserving zero-sum `Stock Ledger` reconciliation, per-order bound transit reservations across `cart_user_<id>`, `Packing`, and `Expedition`, atomic `Short-Pick` `Soft Freeze`/recount/reallocation recovery, independent `Checker` verification and `Packer` multi-parcel vector labels, single-winner `Loader / Shipper` dispatch, and mandatory post-pick `Putback Task` return-to-stock.

## Scope

- **In:** `migration` (9 staged SQL pairs -> `0034`..`0042` + Drizzle schemas), `domain` (`outbound` + `tasks`), `infra` (`auth`, `inventory`, `topology`, `warehouses` extensions + `outbound`/`tasks` Drizzle repositories), `app` (`outbound` + `tasks` use cases), `wiring` (`src/instrumentation.ts` AC-16 IoC ports), `ports` (Route Handlers + Server Actions), `ui` (`src/shared/labels` `shipping_parcel` mode + `SCR-01`..`SCR-10` + `messages/{uk,en}.json`), `tests` (PostgreSQL 18 concurrency/reconciliation integration suite + Playwright desktop/mobile E2E).
- **Out:** Multi-order wave/batch/cluster/zone picking, automatic child backorder splitting, post-`Shipped` RMA returns, cross-docking, nested LPN container hierarchies, external carrier/YMS/scale/print SaaS integrations, and Step 8 blind cycle-count execution UI (`spec.md` §3).

## Task map

```mermaid
flowchart LR
    T1["T1 migration"] --> T4["T4 infra facades"]
    T1 --> T5["T5 infra repos"]
    T2["T2 domain"] --> T4
    T2 --> T5
    T2 --> T6["T6 app orders"]
    T2 --> T7["T7 app picking"]
    T2 --> T8["T8 app check/pack/ship"]
    T2 --> T9["T9 app tasks"]
    T4 --> T6
    T4 --> T7
    T4 --> T8
    T4 --> T9
    T5 --> T6
    T5 --> T7
    T5 --> T8
    T5 --> T9
    T4 --> T10["T10 wiring"]
    T5 --> T10
    T6 --> T10
    T7 --> T10
    T8 --> T10
    T9 --> T10
    T6 --> T11["T11 ports"]
    T7 --> T11
    T8 --> T11
    T9 --> T11
    T3["T3 ui labels"] --> T12["T12 ui SCR-01/02/09"]
    T3 --> T14["T14 ui SCR-05/06/07/08"]
    T3 --> T15["T15 ui SCR-03/10"]
    T10 --> T12
    T11 --> T12
    T10 --> T13["T13 ui SCR-04"]
    T11 --> T13
    T10 --> T14
    T11 --> T14
    T10 --> T15
    T11 --> T15
    T10 --> T16["T16 tests"]
    T11 --> T16
    T12 --> T16
    T13 --> T16
    T14 --> T16
    T15 --> T16
```

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | Promote outbound-fulfillment SQL migrations and Drizzle schemas | migration | — | Staged `01`..`09` promoted to `migrations/0034+`, apply & revert cleanly; Drizzle schema tests pass. |
| T2 | Implement outbound and tasks domain state machines and invariants | domain | — | Pure-domain unit tests pass for lifecycle, holds, reason codes, parcels, snake-route, and task rules. |
| T3 | Extend shared LabelPrintDialog with shipping_parcel 1/N..N/N mode | ui | — | Unit tests pass for `shipping_parcel` SVG/PDF layout, escaping, mm bounds, and `<= 50` cap (`SCR-07`). |
| T4 | Extend auth, inventory, topology, and warehouses cross-module facades | infra | T1, T2 | Unit/integration tests pass for `outbound_write` limiter, 7 `*InTx` primitives, `ReservationRelocationPort`, and `BinOccupancyPort`. |
| T5 | Build outbound Drizzle repositories and extend tasks repositories | infra | T1, T2 | Integration tests pass for outbound CRUD/allocations/parcels/discrepancies and VIP-first `SKIP LOCKED` / `bound_pending` tasks. |
| T6 | Implement outbound order CRUD, FEFO/FIFO allocation, cancel, and VIP use cases | app | T2, T4, T5 | Use-case tests pass for `New` CRUD, 100% allocation, pre-pick/post-pick cancel, VIP toggle, and queries. |
| T7 | Implement outbound picking and atomic Short-Pick recovery use cases | app | T2, T4, T5 | Use-case tests pass for pick transfer, atomic `Short-Pick` freeze/recount/reallocation, `Short-Shipped`, and `Packing` drop-off. |
| T8 | Implement Checker verify/discrepancy, supervisor hold, Packer, and Shipped use cases | app | T2, T4, T5 | Use-case tests pass for `Checked`, discrepancy/hold resolution, `1..N` parceling, and single-winner `Shipped`. |
| T9 | Extend tasks application use cases for pick, two-mode reclaim, and Putback | app | T2, T4, T5 | Use-case tests pass for VIP claim, two-mode reclaim, `Putback` pickup/complete/abort/auto-promotion, and cart reassignment. |
| T10 | Wire outbound AC-16 IoC ports in src/instrumentation.ts and public barrel | wiring | T4, T5, T6, T7, T8, T9 | Integration tests pass for AC-16a manual move retargeting, AC-16b last-bin guard, `CatalogUsagePort`, and `ActiveWorkProviderPort`. |
| T11 | Implement outbound and tasks Route Handlers and Server Actions | ports | T6, T7, T8, T9 | Handler/action tests pass for all 25 OpenAPI operations with RBAC, hide-existence `404`, and `429` rate limiting. |
| T12 | Build Outbound Orders Directory (SCR-01), Create/Edit (SCR-02), and Supervisor Dialog (SCR-09) | ui | T3, T10, T11 | Component tests pass for `SCR-01`/`SCR-02`/`SCR-09` states, 90s idle-gated polling, and `uk`/`en` copy. |
| T13 | Build Snake-Route Picking Terminal (SCR-04) | ui | T10, T11 | Component tests pass for `SCR-04` 3-way scan, inline `Short-Pick`/`Short-Shipped`, `Order Cancelled`, and `Packing` drop-off. |
| T14 | Build Checker (SCR-05), Packer (SCR-06/SCR-07), and Loader/Shipper (SCR-08) terminals | ui | T3, T10, T11 | Component tests pass for local scan buffers, `1/N..N/N` parceling/re-printing, and complete-parcel loading guard. |
| T15 | Extend Picking & Putback Queue (SCR-03) and build Putback Terminal (SCR-10) | ui | T3, T10, T11 | Component tests pass for VIP-first queue, `bound_pending` badge, `SCR-10` placement/override/abort-block, and `ActiveCartBanner`. |
| T16 | Add PostgreSQL 18 concurrency integration suite and Playwright desktop/mobile E2E tests | tests | T10, T11, T12, T13, T14, T15 | Integration concurrency/zero-sum reconciliation + Playwright desktop & `Pixel 7` E2E pass for `AC-01`..`AC-16`. |

## Risks / Hard rules

- **Single-owner inventory boundary (`docs/adr/0002`, `ADR-0003`):** Never import `@/shared/db/schema/inventory` outside `src/modules/inventory/infrastructure/**`; all stock mutations go through `@/modules/inventory` `*InTx` primitives.
- **Strict lock order & WebSocket transactions (`docs/adr/0003`, `ADR-0006`):** Always acquire `lockWarehouseForUpdate` first (`warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`); zero external HTTP inside `withResultTransaction()`; never use `drizzle-orm/neon-http`.
- **No `use cache` on tenant/auth reads & `$0` polling hygiene (`AGENTS.md`, `ADR-0002`):** Zero `use cache` on warehouse-scoped queries; pause polling (`0` requests) when tab is hidden or idle `> 90s`.
- **Composition Root in tests (`sad.md` §11):** Every `outbound`, `tasks`, `inventory`, `topology`, and `warehouses` integration test suite must invoke `registerWorkspaceCrossModuleProviders()`.
- **No `response.statusText` assumptions & strict TS 7 / Biome 2 (`AGENTS.md`):** Inspect numeric `response.status`; keep `strict: true` and `noUncheckedIndexedAccess: true`; zero ESLint.
