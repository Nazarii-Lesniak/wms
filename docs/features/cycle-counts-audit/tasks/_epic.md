# Epic — cycle-counts-audit

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** [data-model.md](../data-model.md) · **API:** [openapi.yaml](../contracts/openapi.yaml) · **ADRs:** [adr/](../adr/) · **UX flows:** [ux-flows.md](../ux-flows.md)

> **Note:** `docs/features/cycle-counts-audit/screens.md` has not been generated yet; `ui` tasks (`T14`–`T18`) cite `ux-flows.md` (`SCR-01`..`SCR-07`, `responsive-both`), `spec.md` §5, `contracts/openapi.yaml`, and `docs/design-system.md` directly. Run `/sdd:screens cycle-counts-audit` before `implement` if per-state markdown wireframes are desired.

## Goal

Close the physical-to-system inventory accuracy control loop across mobile and desktop by enabling `Inventory Auditor` workers to execute strictly blind full-`Bin` counts (for `Short-Pick` recounts and manual `Cycle Count Campaign` batches) and enabling `Warehouse Manager / Supervisor` users to resolve every discrepancy atomically to zero `Stock Ledger` drift. Enforce shelf safety and audit independence through independent origin-tagged `Freeze Hold` coexistence, `allocated` / `expected` protection, `Unmatched Finding` escalation and catalog re-linking, stalled-task reclaim, live `on_hand` baseline re-verification, `Account Holder`-level segregation of duties, and server-side `Inventory Auditor` balance/variance redaction across bilingual `uk` (default) and `en` views under the `$0` hosting ceiling.

## Scope

- **In:** Staged paired PostgreSQL 18 migrations `01`–`08` (promoting at ≈ `0043`–`0050`), Drizzle schemas (`topology`, `tasks`, `audit`), `topology` origin-tagged `bin_freeze_holds`, `tasks` `blind_recount` extensions (`claim_token`, `attempt_number`, `prior_auditor_user_id`, `stalled_recount`), `inventory` `settleAuditDiscrepancyInTx` + `Inventory Auditor` redaction, `warehouses` `countOtherActiveRoleHoldersInTx` + `inventory_auditor` revocation guard + 9-role `audit` nav enablement, new `src/modules/audit` 4-layer vertical module, `src/instrumentation.ts` IoC & non-redacted prior-view logger hooks, 15 Route Handlers (17 operations) + Server Actions at `/api/w/[warehouseId]/audit/*`, bilingual `messages/{uk,en}.json` copy (owner approval gate), responsive `SCR-01`..`SCR-07` UI under `src/app/[locale]/w/[warehouseId]/audit/` + `bin-detail-client.tsx` hold panel, PostgreSQL concurrency/security integration tests, and Playwright desktop + mobile E2E tests.
- **Out:** Recurring automated cycle-count schedulers or ABC auto-generation timers; variance tolerance auto-write-offs (even ±1 `Base UoM` requires supervisor review); cycle counts on non-`Storage` zones (`Receiving`, `Packing`, `Expedition`, `Quarantine`); financial valuation / ERP ledger sync; partial-line approval inside one `Bin` count; direct `SKU` / `Batch` authoring by `Inventory Auditor`.

## Task map

```mermaid
flowchart LR
    T1["T1 migration: holds + tasks"] --> T2["T2 migration: audit tables"]
    T1 --> T4["T4 infra: topology freeze holds"]
    T1 --> T5["T5 infra: tasks blind recount"]
    T1 --> T6["T6 app: inventory settle + redact"]
    T3["T3 domain: audit rules + zod"] --> T6
    T3 --> T7["T7 app: warehouses SoD + nav"]
    T2 --> T8["T8 infra: audit repos + queries"]
    T3 --> T8
    T3 --> T9["T9 app: campaign + recount UCs"]
    T4 --> T9
    T5 --> T9
    T6 --> T9
    T7 --> T9
    T8 --> T9
    T6 --> T10["T10 app: adjustment + hold UCs"]
    T7 --> T10
    T8 --> T10
    T9 --> T10
    T4 --> T11["T11 wiring: IoC + prior-view"]
    T5 --> T11
    T6 --> T11
    T10 --> T11
    T10 --> T12["T12 ports: campaign + recount API"]
    T10 --> T13["T13 ports: adjustment + hold API"]
    T12 --> T13
    T10 --> T14["T14 ui: copy + polling + drafts"]
    T13 --> T17["T17 ui: SCR-05 + SCR-06"]
    T14 --> T17
    T13 --> T18["T18 ui: SCR-07 + bin detail"]
    T14 --> T18
    T12 --> T15["T15 ui: SCR-01 + SCR-02"]
    T14 --> T15
    T18 --> T15
    T12 --> T16["T16 ui: SCR-03 + SCR-04"]
    T14 --> T16
    T18 --> T16
    T11 --> T19["T19 tests: PG18 integration"]
    T15 --> T19
    T16 --> T19
    T17 --> T19
    T18 --> T19
    T11 --> T20["T20 tests: Playwright E2E"]
    T15 --> T20
    T16 --> T20
    T17 --> T20
    T18 --> T20
```

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | Promote freeze-hold and task-audit migrations with Drizzle schema | migration | — | Staged `01`–`02` promote cleanly, apply/revert twice, and schema tests pass |
| T2 | Promote audit schema migrations and Drizzle definitions | migration | T1 | Staged `03`–`08` promote cleanly, apply/revert twice, and schema tests pass |
| T3 | Implement audit domain rules, reason codes, and Zod schemas | domain | — | Pure unit tests cover state machines, variance/reclass math, SoD, and Zod bounds |
| T4 | Implement origin-tagged bin freeze holds in topology | infra | T1 | Hold repo/service keeps `bins.is_frozen` exact and rejects duplicate active `manual` holds |
| T5 | Extend tasks module for blind recount campaigns and reclaim | infra | T1 | Claim/complete/cancel/reclaim preserve `claim_token`, `attempt_number`, and uniqueness |
| T6 | Add inventory audit settlement facade and auditor read redaction | app | T1, T3 | `settleAuditDiscrepancyInTx` passes drift/allocated/expiry checks; auditor reads redact |
| T7 | Add warehouses SoD counter, auditor revoke guard, and nav access | app | T3 | Dynamic membership counter, `inventory_auditor` revoke block, and 9-role nav pass tests |
| T8 | Build audit Drizzle repositories, redacted queries, and test fixtures | infra | T2, T3 | Repos enforce cursor pagination, redacted SQL search exclusion, and `build*` fixtures |
| T9 | Implement campaign launch/cancel and blind recount use cases | app | T3, T4, T5, T6, T7, T8 | Use cases handle 100-bin cap, overlap link, detach cancel, empty-`Bin`, and draft invalidation |
| T10 | Implement adjustment settlement, freeze-hold facades, and audit service | app | T6, T7, T8, T9 | Re-link/Approve/Reject, SoD override, `attempt + 1`, and `service.ts` barrel pass unit tests |
| T11 | Wire cross-module IoC hooks and non-redacted prior-view logging | wiring | T4, T5, T6, T10 | `src/instrumentation.ts` enforces Bin/revoke guards, banner resume, and prior-view upsert |
| T12 | Expose campaign and recount API routes, Server Actions, and error map | ports | T10 | 9 operations enforce Zod, RBAC, hide-existence `404`, `60/min` limit, and redacted DTOs |
| T13 | Expose adjustment and freeze-hold API routes and Server Actions | ports | T10, T12 | 8 operations enforce `additionalProperties: false`, SoD/lifecycle `403`/`409`, and rate limit |
| T14 | Add bilingual audit copy, idle-gated polling hook, and draft store | ui | T10 | Owner-approved `uk`/`en` keys, 8–10 s visibility/idle polling, and `claimToken` drafts pass tests |
| T15 | Build SCR-01 Campaigns Directory and SCR-02 Launch Campaign Dialog | ui | T12, T14, T18 | Responsive campaign list/detail/cancel/launch UI with auditor redaction renders cleanly |
| T16 | Build SCR-03 Recount Queue and SCR-04 Blind Count Execution Terminal | ui | T12, T14, T18 | 3-way scan, Q3 QR/manual `Batch`, empty-`Bin` confirm, and `Unmatched Finding` work |
| T17 | Build SCR-05 Adjustments Queue and SCR-06 Review & Settlement UI | ui | T13, T14 | Redacted `SCR-05`, inline re-link, `Quarantine` override, badges, and Approve/Reject work |
| T18 | Build SCR-07 Reclaim & Freeze Hold Dialog and Bin detail hold panel | ui | T13, T14 | Reclaim, layer `manual` hold, blocked full unblock, and `manual_only` release work |
| T19 | Add PostgreSQL 18 concurrency, hold-coexistence, and secrecy tests | tests | T11, T15, T16, T17, T18 | All concurrency, SoD, drift, redaction, revocation, and rollback tests pass |
| T20 | Add Playwright desktop and mobile E2E tests for cycle-counts-audit | tests | T11, T15, T16, T17, T18 | Full E2E suite passes in `uk`/`en` with `CLS <= 0.1`, `>= 44px` targets, and 0 hidden polling |

## Risks / Hard rules

- **Single-owner inventory writes (`docs/adr/0002`, ADR-0004):** Only `src/modules/inventory` may mutate `stock_quants` and `stock_ledger_entries`; `audit` settles solely through `settleAuditDiscrepancyInTx` without loosening manual `lost_and_found` freeze guards.
- **Deterministic lock order (`docs/adr/0003`):** Always lock `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`; use `FOR UPDATE SKIP LOCKED` for task claiming.
- **Blind-count secrecy & search non-oracle (ADR-0005, `spec.md` §6.1, AC-11):** Redact expected `SKU` lists, `SKU`-scoped campaign titles/filters, `Stock Quant`/`Stock Ledger` balances, outcome tags, and all variance amounts server-side whenever `activeRole === "inventory_auditor"`, and exclude redacted fields from SQL `WHERE` search predicates. Never upsert `audit_balance_view_logs` on redacted routes.
- **Independent `Freeze Hold` ownership (ADR-0002, AC-09, AC-10):** Auto-unfreeze clears only `cycle_count` and `short_pick` holds; `bins.is_frozen = EXISTS(active holds)` updates atomically; reject duplicate active `manual` holds; block full unblock during active recounts or `Pending Review` adjustments.
- **`Account Holder`-level SoD & Claim-time exclusion (ADR-0006, AC-06, AC-08):** Evaluate active accepted `warehouse_memberships` dynamically (counting `Warehouse Owner`, excluding `Pending Invitation` and deactivated seats); never rely on `activeRole` alone.
- **Zero-budget & security hygiene (`spec.md` §6, §6.1):** No `use cache` on tenant/auth reads; no cron/background schedulers; 8–10 s polling pauses when tab hidden or idle > 90 s; 0 server writes per barcode scan; persistent `≤ 60 write req/min` per `(Account Holder, warehouse)`; bounded text (`≤ 120` codes/titles, `≤ 500` notes/explanations); inspect numeric `response.status`; TypeScript 7 + Biome 2 only.
- **Migration backfill risk (`sad.md` §11):** `01_create_bin_freeze_holds.up.sql` seeds active holds for currently frozen bins idempotently reusing `bins.id`; verify `db:migrate -> db:rollback -> db:migrate` in `T1` and `T19`.
- **UI copy approval gate (`AGENTS.md`):** Meaningful `uk`/`en` microcopy in `T14` requires owner approval before finalizing UI tasks.
