# Epic — inbound-receiving

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** [data-model.md](../data-model.md) · **API:** [openapi.yaml](../contracts/openapi.yaml) · **Screens:** [screens.md](../screens.md) · **ADRs:** [adr/](../adr/)

## Goal

Deliver Step 6 (`inbound-receiving`): end-to-end bilingual (`uk` default, `en`) inbound `ASN` management, 3-way barcode dock receiving with `Batch`/expiry & auto-quarantine protection, browser-local vector Code128/QR PDF label printing, Supervisor `Discrepancy` & `Quarantine Disposition` workflows, and the concurrency-safe `Putaway Task` queue reusable by Step 7 (`outbound-picking`).

## Scope

- **In:** `migration` (`01`–`08` → `0026`–`0033`), `domain` (`inbound`, `tasks`), `infra` (`auth`, `catalog`, `topology`, `inventory` extensions + `inbound`/`tasks` Drizzle repos), `app` (`inbound`, `tasks` use cases & barrels), `wiring` (`src/instrumentation.ts` Composition Root + `warehouses` `AC-14d`/nav), `ports` (Route Handlers + Server Actions), `ui` (`src/shared/labels/`, `src/shared/polling/`, `SCR-01`–`SCR-09`), and `tests` (Vitest integration concurrency/RBAC + Playwright desktop/mobile E2E).
- **Out:** YMS/dock scheduling, EDI/ERP ASN import, standalone RMA, nested LPN (`Pallet -> Box -> SKU`), raw ZPL/ESC-POS printer bridges, and outbound picking/packing/cycle-count (`spec.md` §3).

## Task map

```mermaid
flowchart LR
    T1[T1 migration] --> T4[T4 infra extensions]
    T1 --> T5[T5 infra repos]
    T2[T2 domain] --> T4
    T2 --> T5
    T4 --> T6[T6 app inbound]
    T5 --> T6
    T4 --> T7[T7 app tasks]
    T5 --> T7
    T6 --> T8[T8 wiring]
    T7 --> T8
    T6 --> T9[T9 ports]
    T7 --> T9
    T3[T3 ui shared] --> T10[T10 ui asn]
    T8 --> T10
    T9 --> T10
    T3 --> T11[T11 ui receiving]
    T8 --> T11
    T9 --> T11
    T3 --> T12[T12 ui putaway]
    T8 --> T12
    T9 --> T12
    T10 --> T13[T13 tests]
    T11 --> T13
    T12 --> T13
```

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | Promote inbound-receiving SQL migrations and Drizzle schemas | migration | — | Staged `01`..`08` apply & revert cleanly as `0026`..`0033`; Drizzle schema tests pass |
| T2 | Implement inbound and tasks domain state machines and invariants | domain | — | Pure-domain unit tests pass for ASN, Batch/TZ, Quarantine, and Putaway invariants |
| T3 | Build shared browser-local label generator and idle/visibility polling hook | ui | — | `src/shared/labels/` (`SCR-04`) and `src/shared/polling/` unit tests pass |
| T4 | Extend auth, catalog, topology, and inventory cross-module facades | infra | T1, T2 | Integration tests verify `ensureOrCreateBatchInTx`, `quality_conversion`, `StagedPutawayGuardPort`, and freeze redirect |
| T5 | Build inbound and tasks Drizzle repositories with SKIP LOCKED | infra | T1, T2 | Repo tests verify ASN CRUD, idempotent receipts, `FOR UPDATE SKIP LOCKED`, and single-active-task index |
| T6 | Implement inbound application use cases and public barrel | app | T4, T5 | Use-case tests pass for ASN lifecycle, receipt confirmation, discrepancy review, and quarantine disposition |
| T7 | Implement tasks application use cases and public barrel | app | T4, T5 | Use-case tests pass for putaway claim, pickup, complete, override, abort, reclaim, and freeze sync |
| T8 | Wire Composition Root in src/instrumentation.ts and warehouses guards | wiring | T6, T7 | `AC-14` cross-module guards and `warehouses` nav enablement pass integration tests |
| T9 | Implement inbound, tasks, and label-metadata Route Handlers and Server Actions | ports | T6, T7 | Handlers enforce auth, active role, rate limit, and `openapi.yaml` response envelopes |
| T10 | Build Inbound ASNs Directory (SCR-01) and ASN Create/Edit Form (SCR-02) | ui | T3, T8, T9 | `SCR-01` & `SCR-02` render all manifest states in `uk`/`en` on desktop & mobile |
| T11 | Build Dock Receiving (SCR-03), Discrepancy (SCR-05), and Quarantine (SCR-06) | ui | T3, T8, T9 | `SCR-03`, `SCR-05`, `SCR-06` render all manifest states with 3-way scan & `SCR-04` |
| T12 | Build Putaway Queue (SCR-07), Execution (SCR-08), and Reclaim Dialog (SCR-09) | ui | T3, T8, T9 | `SCR-07`–`SCR-09` render all manifest states with idle-gated polling |
| T13 | Add PostgreSQL 18 concurrency integration suite and Playwright E2E tests | tests | T8, T9, T10, T11, T12 | `pnpm test:integration` and `pnpm test:e2e` (desktop + mobile) pass with 0 concurrency drift |

## Risks / Hard rules

- **Lock order (`docs/adr/0003`, `sad.md` §2):** Always acquire `lockWarehouseForUpdate(tx, warehouseId)` first: `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`. Zero external HTTP calls inside `withTransaction()`.
- **Biome 2 boundaries (`biome.json`):** `@/shared/db/schema/inventory` forbidden outside `src/modules/inventory/infrastructure/**`; no deep `@/modules/*/*` imports; no `drizzle-orm/neon-http`.
- **Runtime rules (`AGENTS.md`):** Never use `use cache` on tenant/auth reads; inspect numeric `response.status`; non-abbreviated identifiers; `uk` (default) + `en` copy in `messages/{uk,en}.json`.
- **Compute hygiene (`spec.md` §6):** `0` background polling requests when tab hidden or idle `> 90s` (`8–10s` active interval).
