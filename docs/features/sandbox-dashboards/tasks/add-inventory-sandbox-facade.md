---
id: T7
title: "Add typed sandbox wipe, seed, and reconcile facade to @/modules/inventory"
layer: "infra"
deps: []
blocks: ["T10", "T11"]
acs: ["AC-01", "AC-03", "AC-04"]
files_hint: ["src/modules/inventory/infrastructure/sandbox-seed-repository.ts", "src/modules/inventory/index.ts"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Add typed `sandbox` wipe, seed, and reconcile facade to `@/modules/inventory`

## Place in the sequence

- **Blocked by:** — · **Blocks:** T10 — Build sandbox infra adapters, T11 — Implement sandbox use-cases · **Wave:** 1 (runs in parallel with T1, T4, T5, T6, T15).
- **Lane:** Shares `src/modules/inventory/index.ts` with T8 (serialized — `T8` waits on `T3` so they naturally sequence cleanly).

## Why (user story)

> **As an** Account Holder
> **I want** to launch my own personal `Sandbox Warehouse` on demand from onboarding or the warehouse switcher without consuming my Free-tier `Custom Warehouse` quota
> **So that** I can evaluate the entire warehouse workflow and dashboards within five minutes on realistic, relative-dated data that balances to zero discrepancy.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task keeps all `stock_quants`, `stock_ledger_entries`, `putaway_rules`, and expected-commitment writes/wipes strictly inside `src/modules/inventory` behind narrow typed facade exports.

## Inlined context

> Expose narrow, typed facade functions on `@/modules/inventory` — Add read-only indexed analytics query functions (consumed by `analytics`) and transaction-scoped wipe/seed/reconcile helpers (consumed by `sandbox`) to `src/modules/inventory/index.ts`, maintaining a strict acyclic graph (`analytics -> inventory`, `sandbox -> inventory`).
>
> — `adr/0004-access-inventory-via-typed-facade-for-sandbox-and-analytics.md §Considered options & Decision outcome, abridged` · full text: [ADR-0004](../adr/0004-access-inventory-via-typed-facade-for-sandbox-and-analytics.md)

> **Hard rule:** `@/shared/db/schema/inventory` and `@/shared/db/schema/inventory/*` are forbidden everywhere outside `src/modules/inventory/infrastructure/**` and `src/shared/db/**`. `inventory` must NEVER import from `sandbox` or `analytics` (`noImportCycles: "error"`).
>
> — `sad.md §2 & ADR-0004, verbatim` · full text: [ADR-0004](../adr/0004-access-inventory-via-typed-facade-for-sandbox-and-analytics.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [ADR-0004](../adr/0004-access-inventory-via-typed-facade-for-sandbox-and-analytics.md)) and follow it. Do not guess.

## Data delta

Touches existing `inventory`-owned tables strictly inside caller-supplied `DatabaseTransaction` (no schema changes): `putaway_rules`, `expected_commitments` (table name as defined in `src/shared/db/schema/inventory.ts`), `stock_quants`, `stock_ledger_entries`.

— `data-model.md §Entities, header note, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — typed facade exports on `@/modules/inventory`:
- `wipeWarehouseInventoryInTx(transaction, warehouseId)` (child-to-parent safe delete for `Sandbox Reset`).
- `seedSandboxInventoryInTx(transaction, input)` (bulk insert ~15–20 `Putaway Rule`s, ~180–250 `Stock Ledger` entries, matching `Stock Quant`s, and expected commitments).
- `reconcileSandboxInventoryInTx(transaction, warehouseId)` (asserts `0` `Stock Quant` vs. `Stock Ledger` discrepancy across physical `Bin`s and `Virtual Location`s).
- `inspectSandboxOwnerCartCountInTx(transaction, warehouseId, userId)` (counts non-empty `cart_user` `stock_quants` rows for `SCR-03` preflight warning).

## Acceptance criteria

### AC-01 — happy path

> **Given** an authenticated `Account Holder` owns zero `Sandbox Warehouse` records (whether or not they already own one Free-tier `Custom Warehouse`)
> **When** the `Account Holder` chooses to launch a `Sandbox Warehouse` from onboarding or the warehouse switcher
> **Then** the system creates a solo `Sandbox Warehouse` excluded from the Free-tier `Custom Warehouse` limit, opens it on the warehouse home screen with `Warehouse Manager / Supervisor` as the initial active role and the unrestricted `Role Switcher` enabled across all 9 roles, and populates a deterministic baseline (using no external uploaded image assets so zero file-storage quota is consumed) containing roughly 35 active `Bin`s across all 5 `Zone`s (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`), roughly 24 `SKU`s spanning at least 2 `Base UoM` families (with `SKU Packaging`, `Batch` expiry dates, and 1 active `Batch Hold` on a `Storage` lot), 6 `Partner`s, roughly 15 to 20 static and dynamic `Putaway Rule`s, live documents spanning every operational stage (3 `ASN`s in `Expected`, `In Receiving`, and `Discrepancy`; 1 physical `quarantine`-status lot inside the `Quarantine` `Zone`; 4 `Outbound Order`s in `New`, highest-priority VIP `Allocated`, `Checked`, and `Packed`; 1 active `Cycle Count Campaign` with a `Blind Recount Task` holding an audit `Freeze Hold` on its `Bin`; 1 separate `Short-Pick`-frozen `Bin`—2 frozen `Bin`s in total; historical `Checker` packing discrepancy entries; completed accurate, variance, rejected-superseded, and pending-review recount/adjustment records; `opening_balance` entries distinct from write-off shrinkage, `Quarantine` `Write-off / Scrap`, and `Return to Supplier` entries; and slow-moving plus expired `good` `Storage` lots aged beyond 90 days), and roughly 180 to 250 relative-dated `Stock Ledger` entries spanning roughly 95 days so every flow and `ABC Classification` window (`7 / 30 / 90` days) and every `Dead Stock` threshold (`30 / 60 / 90` days) displays non-empty results immediately.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-03 — cross-context

> **Given** a `Sandbox Warehouse` has just been created or reset
> **When** inventory reconciliation, task queues, `Freeze Hold` status, and `Putaway Task` commitments are inspected across modules
> **Then** every `Stock Quant` balance matches posted `Stock Ledger` history with zero discrepancy across physical `Bin`s and `Virtual Location`s, at most one in-progress task is assigned to the `Warehouse Owner`, every frozen `Bin` carries a matching active `Freeze Hold`, and every open `Putaway Task` carries its corresponding expected-stock commitment.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — happy path

> **Given** a `Warehouse Owner` is inside their `Sandbox Warehouse` after modifying stock, documents, or floor tasks
> **When** the `Warehouse Owner` confirms `Sandbox Reset` through the simple confirmation dialog (which warns only when the `Warehouse Owner` holds an active in-progress task or non-empty virtual cart and does not require typing the warehouse name)
> **Then** the system atomically wipes all operational records belonging exclusively to that `Sandbox Warehouse` while preserving the warehouse identity, name, configured time zone, owner membership, and prior non-redacted balance-view logs (so blind-count prior-view safeguards remain intact), re-seeds the fresh relative-dated ~95-day baseline (consuming zero external image-storage quota), redirects to the warehouse home screen under the `Warehouse Manager / Supervisor` active role, clears any stale active work banner, and confirms that the reset succeeded.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Inspect exact table/FK order in `src/shared/db/schema/inventory.ts` before writing `wipeWarehouseInventoryInTx`.
- [ ] Create `src/modules/inventory/infrastructure/sandbox-seed-repository.ts` defining self-contained input DTOs (no import from `sandbox`).
- [ ] Export the 4 typed helpers from `src/modules/inventory/index.ts`.
- [ ] Add unit/integration test asserting `reconcileSandboxInventoryInTx` reports `0` drift on a balanced seed and non-zero drift when a `Stock Quant` row is perturbed.

## Edge cases

| Case | Behaviour |
|---|---|
| `wipeWarehouseInventoryInTx` called for a `warehouseId` with zero rows | Succeeds cleanly with zero errors. |
| Single `Stock Quant` differs from summed `Stock Ledger` by 1 unit | `reconcileSandboxInventoryInTx` returns `ledgerDiscrepancyCount >= 1` so caller rolls back atomically. |
| Owner holds `cart_user` stock > 0 | `inspectSandboxOwnerCartCountInTx` returns exact non-zero item count. |

## Definition of Done

- [ ] `wipeWarehouseInventoryInTx`, `seedSandboxInventoryInTx`, `reconcileSandboxInventoryInTx`, and `inspectSandboxOwnerCartCountInTx` exported from `@/modules/inventory`.
- [ ] Zero Biome import-boundary or cycle errors (`pnpm lint`).
- [ ] Reconciliation test detects both balanced (`0`) and perturbed (`> 0`) states cleanly.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
