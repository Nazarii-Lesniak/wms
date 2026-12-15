---
id: T5
title: "Build inbound and tasks Drizzle repositories with SKIP LOCKED"
layer: "infra"
deps: ["T1", "T2"]
blocks: ["T6", "T7"]
acs: ["AC-01", "AC-03", "AC-04", "AC-05", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12"]
files_hint:
  - "src/modules/inbound/infrastructure/types.ts"
  - "src/modules/inbound/infrastructure/asn-repository.ts"
  - "src/modules/inbound/infrastructure/receipt-batch-repository.ts"
  - "src/modules/inbound/infrastructure/quarantine-disposition-repository.ts"
  - "src/modules/inbound/infrastructure/inbound-query-repository.ts"
  - "src/modules/inbound/infrastructure/index.ts"
  - "src/modules/tasks/infrastructure/types.ts"
  - "src/modules/tasks/infrastructure/warehouse-task-repository.ts"
  - "src/modules/tasks/infrastructure/task-query-repository.ts"
  - "src/modules/tasks/infrastructure/index.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Build inbound and tasks Drizzle repositories with SKIP LOCKED

## Place in the sequence

- **Blocked by:** T1, T2 · **Blocks:** T6, T7 · **Wave:** 2 (parallel with T4).
- **Lane:** own lane (`src/modules/inbound/infrastructure/` and `src/modules/tasks/infrastructure/`).

## Why (user story)

> **As a** Picker / Storekeeper
> **I want** to claim open `Putaway Task` items atomically from the shared queue, pick staged stock from the task's designated source `Bin` (`Receiving` Zone `Bin` from receipt or `Quarantine` Zone `Bin` from `Release to Good`) into `cart_user_<id>`, and place it into the `Putaway Rule`-suggested `Storage` `Bin`—receiving automatic redirection if the target `Bin` gets `Soft Freeze`, recovering `Needs Target Bin` tasks, or manually overriding to another active unfrozen capacity-valid `Storage` `Bin` with a mandatory `Reason Code` (or aborting and returning cart stock to the source `Bin` or an eligible active unfrozen `Bin` in the same source zone)
> **So that** received and released goods move smoothly to optimal shelves without double-claiming, frozen-bin deadlocks, or shelf overflows.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

Implements Drizzle repositories for `asns`, `asn_lines`, `inbound_receipt_batches`, `quarantine_dispositions`, and `warehouse_tasks` (including `FOR UPDATE SKIP LOCKED` claim and cursor pagination).

## Inlined context

> `FOR UPDATE SKIP LOCKED` on claim + partial unique index `UNIQUE(warehouse_id, assigned_to_user_id) WHERE status = 'in_progress'` — Lock the candidate open task row without blocking other claimers and let PostgreSQL enforce the single-active-task invariant atomically via a partial unique index.
>
> — `docs/features/inbound-receiving/adr/0004 §Considered options, verbatim` · full text: [ADR-0004](../adr/0004-claim-putaway-tasks-with-skip-locked-and-partial-unique-index.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([data-model.md](../data-model.md) · [sad.md](../sad.md) · [ADR-0004](../adr/0004-claim-putaway-tasks-with-skip-locked-and-partial-unique-index.md)) and follow it. Do not guess.

## Data delta

Reads/writes `asns`, `asn_lines`, `inbound_receipt_batches`, `quarantine_dispositions`, and `warehouse_tasks` via `@/shared/db/schema/inbound` and `@/shared/db/schema/tasks`.

— `data-model.md §Entities, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Serves cursor-paginated queries (`<= 100` items/page) for `listAsns`, `getAsn`, `listQuarantineDispositions`, and `listWarehouseTasks`.

— `contracts/openapi.yaml §paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-03 (US-02) — happy

> **Given** an authorized Receiver opens an `Expected` `ASN` in an active warehouse with at least one active, unfrozen `Receiving` Zone `Bin`
> **When** one or more Receivers start receiving (`Expected` to `In Receiving`), scan a `SKU`, `SKU Packaging` (which pre-fills `Base UoM` quantity while permitting splits across quality statuses), or `Bin` barcode via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`, enter or confirm any required `Batch` and expiry date, submit each single-tuple receipt batch `(ASN line / SKU, optional Batch, Quality Status, target Bin, positive integer Base UoM quantity)` for `good` stock into an active unfrozen `Receiving` Zone `Bin` (concurrently across Receivers if multiple workers unload the same delivery), and finish receiving once all lines match expected quantities one-to-one
> **Then** the system idempotently posts the inbound stock receipt through the single-owner inventory boundary, spawns exactly one `Putaway Task` per confirmed receipt batch (attaching the `Putaway Rule`-suggested `Storage` `Bin` with an expected-stock commitment, or marking the task `Needs Target Bin` without blocking receiving if all `Storage` `Bin` locations are full or frozen), and transitions the `ASN` to `Received` and automatically to `Closed` without requiring a `Reason Code`.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `inbound/infrastructure`: `asn-repository.ts`, `receipt-batch-repository.ts` (idempotency lookup), `quarantine-disposition-repository.ts`, `inbound-query-repository.ts` (cursor pagination)
- [ ] Implement `tasks/infrastructure`: `warehouse-task-repository.ts` (`FOR UPDATE SKIP LOCKED` claim, `23505` → `TASK_ALREADY_CLAIMED`/`CONFLICT`, `stagedPutawayQuantity`, `syncTasksAfterSoftFreeze`), `task-query-repository.ts`
- [ ] Add repository unit/integration tests

## Edge cases

| Case | Behaviour |
|---|---|
| Worker claims 2nd task while holding `in_progress` task | Postgres `23505` on `uq_warehouse_tasks_single_active_per_worker` mapped to `CONFLICT` |
| Duplicate `idempotency_key` in `inbound_receipt_batches` | Returns existing receipt batch + spawned task summary without re-posting |

## Definition of Done

- [ ] Repository tests pass for ASN CRUD, idempotent receipt lookup, `FOR UPDATE SKIP LOCKED` claim, and cursor pagination
- [ ] `pnpm typecheck` and `pnpm lint` pass
