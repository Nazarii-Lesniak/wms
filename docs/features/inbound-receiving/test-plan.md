---
status: Draft
owner: "QA / Tech Lead"
reviewers: ["Backend Lead", "Frontend Lead"]
updated_at: "2026-12-15"
feature_size: "M"
---

# Test plan — inbound-receiving

End-to-end verification plan for `inbound-receiving` (`ASN` lifecycle, 3-way barcode dock receiving with `Batch`/expiry & auto-quarantine protection, browser-local vector Code128/QR PDF label printing, Supervisor `Discrepancy` & `Quarantine Disposition`, and concurrency-safe `Putaway Task` execution).

## Levels

| Level | Scope | Strategy (generic — no tool names) |
|---|---|---|
| Unit | Pure logic: state machines, warehouse-TZ expiry rules, reason-code validators, label dimension bounds, polling idle/visibility gate. | In-memory, no external dependency. |
| Integration | Persistence, `FOR UPDATE SKIP LOCKED` claiming, `idempotency_key` deduplication, lock order, `AC-14` cross-module guards, and 9-role RBAC + rate limits. | An ephemeral real database dependency (throwaway container) spun up per suite. |
| Contract | Request/response and error-envelope shapes across `inbound` and `tasks` endpoints. | Validate the real shape against `contracts/openapi.yaml`; no hand-rolled stubs. |
| E2E | Full user-story flows across backend + UI (`SCR-01`–`SCR-09`). | Exercised through the real entry points against ephemeral dependencies. |
| Load | Numeric NFR validation (p95 latency and throughput). | The load tool already in your repo, or e.g. k6 or Locust. |
| Component *(UI surface)* | Isolated UI components (`LabelPrintDialog`, `SCR-01`–`SCR-09` state rendering). | Render in a component harness; assert output + interactions for every `screens.md` state. |
| Visual-regression *(web UI)* | `<!-- N/A: layout stability asserted via CLS <= 0.1 and mobile >= 44px touch-target checks rather than pixel-diff baselines -->` | — |
| E2E-through-UI *(UI surface)* | Full `US-01`–`US-07` journeys driven through the rendered desktop and mobile UI (`uk` and `en`). | Exercised through the rendered UI against ephemeral dependencies. |

## AC coverage

| AC (spec.md §5) | Test name (intent-based) | Level | Expected outcome |
|---|---|---|---|
| AC-01 (happy) | Draft ASN create, edit, delete, release to Expected, and cancel Expected without Reason Code | unit + integration + contract + e2e-through-UI | ASN lifecycle persists cleanly in active warehouse with zero physical stock balance mutation |
| AC-02 (error) | Invalid Partner, zero/duplicate SKU lines, invalid UoM/packaging, or post-Draft edit/post-receiving cancel is blocked | unit + integration + contract + e2e-through-UI | Action is rejected with plain-language validation or lifecycle explanation and existing ASN records stay unchanged |
| AC-03 (happy) | Concurrent 3-way scan dock receipt of good stock into Receiving Bin spawns Putaway Task (or Needs Target Bin) and auto-closes 1:1 ASN | unit + integration + e2e-through-UI | Receipt posts once, exactly one Putaway Task spawns per confirmed batch, and 1:1 ASN transitions to Closed without Reason Code |
| AC-04 (happy) | Defect/quarantine or auto-detected expired (warehouse TZ) / Batch Hold receipt routes to Quarantine Bin and locks ASN in Discrepancy | unit + integration + e2e-through-UI | Expired/held lots never enter sellable storage, defect/quarantine stock lands in confirmed Quarantine Bin, and ASN locks in Discrepancy |
| AC-05 (error) | Stray non-scan input ignored, bad scan/batch/expiry/reason/bin rejected, late submit blocked, and duplicate receipt retries deduplicated | unit + integration + contract + e2e-through-UI | Malformed scans do not corrupt focused inputs, invalid batches/bins are blocked, and retries deduplicate without collapsing distinct pallets |
| AC-06 (happy) | On-demand Code128 and structured batch QR label preview and PDF generation across thermal, custom mm, and A4 up to 50 labels | unit + component + contract + e2e-through-UI | Crisp vector labels render in Ukrainian and English with quiet zones and truncation while preserving caller receiving form inputs |
| AC-07 (error) | Non-numeric, zero, negative, or out-of-bounds custom label millimeter dimensions are blocked | unit + component + e2e-through-UI | Label generation is blocked with allowed millimeter bounds explained while unsaved receiving inputs stay intact |
| AC-08 (happy) | Supervisor reopens Discrepancy ASN append-only or closes with Reason Code, and executes partial/full Quarantine Disposition | unit + integration + contract + e2e-through-UI | Reopen preserves prior batches; close leaves spawned tasks intact; Release to Good blocks held/expired lots and otherwise spawns Putaway Task |
| AC-09 (happy) | Atomic Putaway Task claim, lazy Needs Target Bin eval, source-to-cart pickup, Soft Freeze redirect, manual override, and abort | unit + integration + e2e-through-UI | At most one In Progress task per worker; placement clears cart and commitment; abort returns cart stock to source zone |
| AC-10 (domain invariant) | Double-claim, second active task, invalid/frozen/static/full target Bin, missing override reason, or empty source-zone abort is blocked | unit + integration + contract + e2e-through-UI | Operation is blocked atomically with plain-language invariant message and balances, commitments, and task state remain unchanged |
| AC-11 (happy) | Supervisor reclaims stalled In Progress Putaway Task with mandatory Reason Code and returns stranded virtual-cart stock | unit + integration + contract + e2e-through-UI | Cart stock returns to source zone (or blocks if zero active unfrozen source-zone bins exist), commitment releases, and task re-queues open |
| AC-12 (happy) | All 9 roles browse, search, and filter tenant-scoped ASN directory and Putaway queue in uk/en with idle/visibility-gated polling | component + integration + e2e-through-UI | Desktop and mobile views show active-warehouse records only and emit zero background requests when tab hidden or idle over 90s |
| AC-13 (authorization) | Non-member warehouse access is hidden and unauthorized or stale-role mutations are denied across all 9 roles | integration + contract + e2e-through-UI | Non-member existence is hidden and unauthorized role mutations fail cleanly without altering ASN, task, or stock state |
| AC-14 (cross-context) | Staged-putaway poaching block, Soft Freeze task sync, Release to Good hold/expiry guard, role-revocation/leave block, and Active Task/Cart Banner | integration + component + e2e-through-UI | All cross-module invariants hold atomically and Active Task/Cart Banner remains visible until task and virtual cart are cleared |

## Edge cases / error paths

- Duplicate confirmation retry with identical idempotency key → expected: returns original receipt and spawned task summary without duplicate stock or task creation.
- Two distinct physical receipt batches of identical SKU and quantity with distinct idempotency keys → expected: both batches post independently and spawn two separate Putaway Tasks.
- USB keyboard-wedge scan while a non-scan numeric or text field is focused → expected: stray scan is ignored without corrupting the focused input.
- Batch expiry evaluated across UTC day boundary vs warehouse IANA timezone → expected: expiry comparison uses the active warehouse's local calendar date.
- `Release to Good` on a Batch under `Batch Hold` or past warehouse-local expiry → expected: blocked with instruction to lift Batch Hold first or use Write-off / Return to Supplier.
- Abort or supervisor reclaim while stock is in `cart_user_<id>` and zero active unfrozen Bins exist in source zone → expected: blocked with plain-language instruction to unfreeze or activate a source-zone Bin first.
- Worker holds `In Progress` task or non-empty virtual cart when System Administrator revokes `Picker / Storekeeper` role or worker leaves warehouse → expected: blocked until task/cart is completed, aborted, or reclaimed.
- Write burst exceeding 60 write requests per minute per `(Account Holder, warehouse)` → expected: rejected with localized retry-later message without mutating state.

## Test data

- **Seed strategy:** Deterministic RFC 9562 UUIDv7 factory helpers (`buildAsnDraftInput`, `buildReceiptBatchInput`, `buildQuarantineDispositionInput`, `buildPutawayTaskRecord`) using `@example.test` synthetic identities (zero PII).
- **Integration dependency:** An ephemeral real database dependency (throwaway container) spun up for the suite, NOT a mocked datastore.
- **Cleanup boundary:** Per-test isolated warehouse tenant or transactional rollback cleanup so parallel and repeated runs stay independent and deterministic.

## NFR validation (load)

- **Write p95 latency (`≤ 300 ms`):** `confirmReceiptBatch`, `claimPutawayTask`, `completePutawayTask`, and `createQuarantineDisposition` — scenario: sustain `25 req/s` mixed write workload for `60 s` against a warehouse with `2,000` active tasks, assert p95 latency `≤ 300 ms` and `0%` unexpected errors (using the load tool already in your repo, or e.g. k6 or Locust).
- **Read p95 latency (`≤ 200 ms`):** `listAsns` and `listWarehouseTasks` — scenario: sustain `25 req/s` filtered browse/poll requests for `60 s` against `2,000` tasks, assert p95 latency `≤ 200 ms` (using the load tool already in your repo, or e.g. k6 or Locust).
- **Throughput (`≥ 25 req/s` per instance):** scenario: ramp from `5` to `25 req/s` over `30 s` and hold `25 req/s` for `60 s`, assert zero error-rate regression and zero double-claims or duplicate receipts.
- **Client-side label generation (`≤ 400 ms` for 50 labels):** unit/e2e-through-UI timing assertion on 50-item A4 vector PDF generation (`≤ 400 ms` p95).

## CI placement

- **On every PR:** `unit`, `component`, `contract`, and `integration` concurrency/RBAC suites against the ephemeral throwaway database container.
- **On schedule / pre-release:** `e2e`, `e2e-through-UI` (desktop + mobile viewports), and `load` NFR scenarios.
