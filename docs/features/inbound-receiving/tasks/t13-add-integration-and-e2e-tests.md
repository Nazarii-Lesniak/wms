---
id: T13
title: "Add PostgreSQL 18 concurrency integration suite and Playwright E2E tests"
layer: "tests"
deps: ["T8", "T9", "T10", "T11", "T12"]
blocks: []
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13", "AC-14"]
files_hint:
  - "src/modules/inbound/infrastructure/inbound-concurrency.integration.test.ts"
  - "src/modules/tasks/infrastructure/tasks-concurrency.integration.test.ts"
  - "tests/e2e/inbound-receiving.spec.ts"
owner: "QA / Tech Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T13 — Add PostgreSQL 18 concurrency integration suite and Playwright E2E tests

## Place in the sequence

- **Blocked by:** T8, T9, T10, T11, T12 · **Blocks:** none · **Wave:** 6 (final verification gate).
- **Lane:** own lane (`*.integration.test.ts` and `tests/e2e/`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, search, and filter tenant-scoped `ASN` documents, discrepancy summaries, and `Putaway Task` queue items in `uk` (default) or `en` across mobile and desktop with idle/visibility-gated auto-refresh
> **So that** every warehouse role has real-time inbound and putaway visibility without exhausting free-tier compute limits.
>
> — `spec.md §4, US-07, verbatim` · full text: [spec.md](../spec.md)

Verifies all concurrency invariants against real PostgreSQL 18 (`pnpm test:integration`) and full desktop + mobile (`< 768px`) E2E flows (`pnpm test:e2e`).

## Inlined context

> `0` duplicate receipt postings under retries, `0` double-claimed `Putaway Task` records under concurrent claims, `0` orphaned expected commitments, and `0` negative virtual-cart balances; `0` background queue polling requests while hidden or idle `> 90` seconds; `CLS <= 0.1` and touch targets `>= 44px` on mobile (`< 768px`).
>
> — `spec.md §6, Non-functional requirements, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [screens.md](../screens.md)) and follow it. Do not guess.

## Data delta

No DB changes (uses deterministic UUIDv7 test fixtures with `@example.test` synthetic identities).

## API contract

Exercises all 21 `contracts/openapi.yaml` operations and `SCR-01`–`SCR-09` UI flows.

— `contracts/openapi.yaml §paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-13 (US-01..US-07) — authorization

> **Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via `Role Switcher` to an operational role without mutation authority for the requested action
> **When** the caller reads inbound or task records for a non-member warehouse, attempts `ASN` creation/edit/release/cancel as a role other than `WMS Operator / Dispatcher`, attempts dock receiving actions as a role other than `Receiver`, attempts `Discrepancy` closure/reopen, `Quarantine Disposition`, or stalled `Putaway Task` reclaim as a role other than `Warehouse Manager / Supervisor`, attempts `Putaway Task` claiming/execution/override/abort as a role other than `Picker / Storekeeper`, or attempts on-demand label printing as a role outside `Receiver`, `WMS Operator / Dispatcher`, or `Picker / Storekeeper`
> **Then** the system hides non-member warehouse existence completely and denies unauthorized role mutations with a clear authorization explanation without mutating any `ASN`, `Putaway Task`, or inventory balance.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Write PostgreSQL 18 integration tests (`Promise.all` concurrent `claimPutawayTask`, duplicate `confirmReceiptBatch` idempotency, `Soft Freeze` redirect, supervisor reclaim, `StagedPutawayGuardPort`, `hasActiveWorkInTx`, 9-role RBAC + rate limit)
- [ ] Write Playwright E2E tests (`desktop-chromium` + `mobile-chromium` Pixel 7) covering `SCR-01`–`SCR-09` in `uk` and `en`, label PDF download, and idle/visibility polling pause

## Edge cases

| Case | Behaviour |
|---|---|
| `Promise.all` of 2 workers claiming same open task | Exactly 1 succeeds (`200`); other receives `409 TASK_ALREADY_CLAIMED` |
| `Promise.all` of 1 worker claiming 2 tasks simultaneously | Partial unique index allows at most 1 `in_progress` task |

## Definition of Done

- [ ] `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e`, `pnpm typecheck`, `pnpm lint`, and `pnpm build` all pass
