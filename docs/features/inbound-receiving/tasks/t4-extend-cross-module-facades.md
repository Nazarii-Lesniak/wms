---
id: T4
title: "Extend auth, catalog, topology, and inventory cross-module facades"
layer: "infra"
deps: ["T1", "T2"]
blocks: ["T6", "T7"]
acs: ["AC-03", "AC-04", "AC-08", "AC-09", "AC-10", "AC-11", "AC-14"]
files_hint:
  - "src/modules/auth/domain/index.ts"
  - "src/modules/auth/infrastructure/rate-limit-repository.ts"
  - "src/modules/catalog/index.ts"
  - "src/modules/catalog/application/"
  - "src/modules/topology/index.ts"
  - "src/modules/topology/application/"
  - "src/modules/inventory/index.ts"
  - "src/modules/inventory/application/"
  - "src/modules/inventory/infrastructure/"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Extend auth, catalog, topology, and inventory cross-module facades

## Place in the sequence

- **Blocked by:** T1, T2 · **Blocks:** T6, T7 · **Wave:** 2 (parallel with T5).
- **Lane:** own lane (existing module facade extensions).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to review `Discrepancy` `ASN` documents, either reopen them to `In Receiving` or approve and close them (`Discrepancy -> Closed`) with a mandatory `Reason Code`, and resolve `defect` / `quarantine` stock in `Quarantine` Zone `Bin` locations via `Quarantine Disposition` (`Release to Good` spawning a `Putaway Task`, `Write-off / Scrap`, or `Return to Supplier`)
> **So that** receiving variances and damaged goods are resolved under auditable supervisor oversight without stranding stock in quarantine.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

Implements the targeted `*InTx` facade extensions on `auth`, `catalog`, `topology`, and `inventory` required by `ADR-0003` and `ADR-0007`.

## Inlined context

> Extending `catalog` with `ensureOrCreateBatchInTx` and extending `inventory` with `convertQualityStatusInTx` (adding `quality_conversion` `movement_kind` to `stock_ledger_entries`), `returnToSupplierInTx`, `writeOffToLostAndFoundInTx`, `hasNonEmptyVirtualCartInTx`, and `static`-bin / zone-type checks inside `postVirtualLocationTransferInTx` — strictly obeying `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`.
>
> — `sad.md §4, Strategic choice 3, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([sad.md](../sad.md) · [adr/0003](../adr/0003-orchestrate-cross-module-writes-in-single-database-transaction.md) · [adr/0007](../adr/0007-compose-cross-module-ioc-ports-in-instrumentation-root.md)) and follow it. Do not guess.

## Data delta

Uses `0026_alter_auth_rate_limits_add_inbound_tasks_scope` (`inbound_tasks_write`) and `0027_alter_stock_ledger_entries_for_quality_conversion` (`quality_conversion` + `source_quality_status`).

— `data-model.md §Entities, Existing-table schema extensions, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-14 (US-02, US-04, US-05, US-06, US-07) — cross-context

> **Given** `inbound-receiving` operates alongside `inventory`, `topology`, `catalog`, and `warehouses` in the same warehouse
> **When** (a) a Picker / Storekeeper attempts a manual bin-to-bin move out of a `Receiving` or `Quarantine` `Bin` that would reduce on-hand stock below the total quantity staged for open `Putaway Task` records on that `Bin`; (b) a Warehouse Manager / Supervisor places a `Soft Freeze` on a `Storage` `Bin` targeted by an active `Putaway Task`; (c) a Warehouse Manager / Supervisor executes `Quarantine Disposition` `Release to Good` (including on a `Batch` under `Batch Hold` or past expiry); (d) a System Administrator attempts to revoke a member's `Picker / Storekeeper` role or remove the member from the warehouse, or an invited Account Holder attempts to leave the warehouse voluntarily, while that member holds an `In Progress` `Putaway Task` or non-empty `cart_user_<id>`; (e) a Warehouse Manager / Supervisor closes a `Discrepancy` `ASN` while already-spawned `Putaway Task` records are still open or in progress; or (f) a member holding an `In Progress` `Putaway Task` or non-empty `cart_user_<id>` switches via `Role Switcher` to any role other than `Picker / Storekeeper`
> **Then** (a) the manual move is blocked to prevent poaching staged putaway stock across both `Receiving` and `Quarantine` source bins; (b) `Soft Freeze` atomically redirects the `Putaway Task` to the next eligible `Storage` `Bin` (or flags it `Needs Target Bin` if none exists); (c) `Release to Good` blocks held or expired `Batch` lots and otherwise invokes the single-owner inventory boundary to convert `Quality Status` to `good` atomically before spawning the `Storage` `Putaway Task`; (d) role revocation, member removal, and voluntary warehouse departure are all blocked until the cart/task is completed, aborted, or supervisor-reclaimed; (e) closing the `ASN` leaves already-spawned `Putaway Task` records and their expected commitments intact; and (f) the workspace shell displays the persistent `Active Task/Cart Banner` with a resume action until the task and virtual cart are cleared.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] `auth`: add `'inbound_tasks_write'` to `RateLimitScope` (`<= 60/min per (user, warehouse)`)
- [ ] `catalog`: export `ensureOrCreateBatchInTx` from `src/modules/catalog/index.ts` (enforcing expiry-date conflict checks)
- [ ] `topology`: extend `InventoryFreezeRedirectPort` to return commitment→targetBin mappings
- [ ] `inventory`: add `convertQualityStatusInTx`, `returnToSupplierInTx`, `writeOffToLostAndFoundInTx`, `hasNonEmptyVirtualCartInTx`, `StagedPutawayGuardPort`, and `static`-bin / zone-type checks in `postVirtualLocationTransferInTx`

## Edge cases

| Case | Behaviour |
|---|---|
| `ensureOrCreateBatchInTx` with conflicting `expiryDate` on existing batch | Returns `CONFLICT` / `VALIDATION_ERROR` without mutating `batches` |
| Manual bin-to-bin move reducing `Receiving`/`Quarantine` Bin below staged task sum | Blocked via `StagedPutawayGuardPort` (`INSUFFICIENT_STOCK` / `CONFLICT`) |

## Definition of Done

- [ ] Unit/integration tests pass for all new `auth`, `catalog`, `topology`, and `inventory` `*InTx` helpers and `StagedPutawayGuardPort`
- [ ] `pnpm typecheck` and `pnpm lint` pass
