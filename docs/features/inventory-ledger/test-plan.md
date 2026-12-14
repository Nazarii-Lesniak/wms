---
status: Approved
owner: "QA / Tech Lead"
reviewers: ["Nazarii Lesniak"]
updated_at: "2026-12-14"
feature_size: "L"
---

# Test plan — inventory-ledger

Ensure zero-discrepancy double-entry stock accounting, concurrency-safe FEFO/FIFO allocation, four-tier rule-guided putaway, cross-context locks, and bilingual mobile/desktop operational parity across `SCR-01`–`SCR-08`.

## Levels

| Level | Scope | Strategy (generic — no tool names) |
|---|---|---|
| unit | Pure logic: canonical lock-key ordering, FIFO lineage, Base UoM capacity math, 4-tier putaway cascade, FEFO/FIFO selector, Zod validation, and error mapping — no I/O. | In-memory, no external dependency. |
| integration | Transactional repositories, concurrent `FOR UPDATE` locking, sliding-window rate limiting, cross-context IoC hooks (`AC-12`), virtual postings (`AC-13`), and zero-sum reconciliation (`AC-10`). | An ephemeral real PostgreSQL 18 container spun up per suite. |
| contract | Boundary shapes between UI/actions/downstream modules and the `openapi.yaml` 13-operation contract + `APP_ERROR_CODES` error envelope. | Validate real request/response/error payloads against the agreed contract; no hand-rolled stubs. |
| e2e | Backend-to-DB end-to-end flows for virtual-location posting primitives (`AC-13`) and cross-module `Soft Freeze` redirection (`AC-12`). | Exercised through real service entry points against ephemeral PostgreSQL 18. |
| load | Numeric §6 NFR validation: read latency (`p95 <= 200 ms`), write latency (`p95 <= 250 ms`), allocation/putaway latency (`p95 <= 350 ms`), and throughput (`>= 25 req/s`). | The load tool already in your repo, or e.g. k6 or Locust. |
| component | `SCR-01`–`SCR-08` UI screens, dialogs, drawers, and states (`default`, `unplaced-alert`, `loading`, `empty`, `validation`, `error`, `success`) in isolation. | Render in a component harness; assert output + interactions without full app boot. |
| e2e-through-UI | Critical user flows (`US-01`, `US-02`, `US-03`, `US-04` preview, `US-06`, role-switch authZ) driven through the rendered desktop and mobile (`< 768px`) UI. | Exercised through the rendered UI against ephemeral dependencies, asserting `CLS <= 0.1` and `>= 44px` touch targets. |

<!-- visual-regression: N/A — layout stability and touch-target geometry are verified via CLS <= 0.1 and bounding-box checks in e2e-through-UI. -->

## AC coverage

| AC (spec.md §5) | Test name (intent-based) | Level | Expected outcome |
|---|---|---|---|
| AC-01 (happy) | Static-bin primary-SKU and dynamic Putaway Rule CRUD lifecycle succeeds | unit + integration + component + e2e-through-UI | Rule persists within warehouse, applies to putaway suggestions, and unused rule deletes cleanly without altering Bin topology |
| AC-02 (error) | Invalid Putaway Rule bounds, duplicate active static-bin binding, or referenced hard-delete is blocked | unit + integration + component + e2e-through-UI | Save or delete is blocked with clear validation or conflict explanation; existing rules remain unchanged; soft deactivation succeeds |
| AC-03 (happy) | Reason-coded `lost_and_found` positive and negative adjustments update Stock Quant and append zero-sum ledger entry | unit + integration + component + e2e-through-UI | Physical Bin balance updates non-negatively, earliest-receipt timestamp initializes from zero, immutable ledger entry records Reason Code and actor, and `lost_and_found` stays off shelf stock |
| AC-04 (domain invariant) | `lost_and_found` adjustment on frozen/inactive/virtual location, below allocated, or invalid Quarantine/Batch/Reason is blocked | unit + integration + component | Adjustment is blocked atomically with plain-language invariant reason; Stock Quant and Stock Ledger remain unchanged |
| AC-05 (happy) | Manual bin-to-bin move consumes Available Stock first, transfers unheld allocated stock, and preserves FIFO lineage | unit + integration + component + e2e-through-UI | Source/destination balances and FIFO earliest-receipt timestamps update atomically, immutable zero-sum ledger entry is appended, and warehouse totals stay unchanged |
| AC-06 (domain invariant) | Manual bin-to-bin move violating Virtual/Frozen/Zone/Batch Hold/Quarantine/static-bin/Base-UoM metric capacity is blocked | unit + integration + component | Move is blocked atomically with clear invariant explanation while multi-SKU/Batch consolidation on eligible dynamic Bins remains permitted |
| AC-07 (happy) | Warehouse-local FEFO/FIFO allocation reserves earliest valid `good` stock in all-or-nothing or partial mode and releases caller slices | unit + integration + component + e2e-through-UI | Expired, held, frozen, and non-`good` lots are excluded using warehouse-local today; slices allocate deterministically without double-booking and release cleanly; partial zero-eligible returns empty slices and full shortfall |
| AC-08 (error) | Shortfall in all-or-nothing allocation, invalid quantity/inactive SKU, or over-sized release slice is blocked | unit + integration + component | Allocation or release is blocked atomically with zero allocated mutations and exact shortfall or validation message |
| AC-09 (happy) | Four-tier putaway suggestion, atomic expected commit/release, and Soft Freeze redirect (with unplaced fallback) succeed | unit + integration + e2e + component | Highest-ranked eligible Bin across Tiers 1–4 is selected within metric weight and dimensions; Soft Freeze redirects expected stock or flags unplaced exception on frozen Bin |
| AC-10 (happy) | All 9 roles browse/filter Stock Quants and Stock Ledger with bilingual labels and zero-sum reconciliation | integration + contract + component + e2e-through-UI | Only active-warehouse records appear in `uk`/`en`, cursor pagination stays bounded, and physical + cart on-hand equals net boundary inflows minus outflows |
| AC-11 (authorization) | Non-member access is hidden and unauthorized role mutations are denied across all 9 operational roles | integration + contract + component + e2e-through-UI | Non-member warehouse existence is hidden; stale or unauthorized role mutations fail with authorization denial and zero state change |
| AC-12 (cross-context) | Live topology occupancy/Soft-Freeze hooks, catalog usage/metric guards, and allocated-move relocation boundary execute in-transaction | integration + e2e | Topology `updateBin` and catalog `SKU`/`Category` locks reject conflicting edits, Soft Freeze redirects expected stock in-tx, and allocated moves notify reservation relocation oldest-first |
| AC-13 (happy) | Service-level virtual-location transfers (`external_supplier -> Bin`, `Bin <-> cart_user_<id>`, `cart_user_<id> -> shipped`) succeed | integration + contract + e2e | Physical `Bin` and `cart_user_<id>` Stock Quants update non-negatively with FIFO lineage; boundary endpoints stay ledger-only with immutable zero-sum entries |

## Edge cases / error paths

- **AC-02 (error):** Duplicate active primary SKU on same static `Bin`, dynamic rule missing scope or placement constraint, `minTierLevel > maxTierLevel`, or hard-deleting a rule referenced by `expected_commitments` / `stock_ledger_entries` → expected: operation blocked, caller informed of violated rule and offered soft deactivation on referenced delete.
- **AC-04 (domain invariant):** Negative `lost_and_found` delta reducing `on_hand` below `allocated`, positive `defect`/`quarantine` placed outside `Quarantine` Zone, `other` reason without explanation, or `Soft Freeze` / `Virtual Location` target → expected: blocked atomically with invariant explanation and zero balance/ledger change.
- **AC-06 (domain invariant):** Self-move, `Virtual Location` endpoint, unweighed `SKU` into weight-capped `Bin`, `Base UoM` weight (`on-hand + expected + incoming`) or per-unit dimensions exceeding limit, `allocated` stock on `Batch Hold`, or `static` `Bin` without matching rule → expected: blocked atomically with safety/capacity explanation.
- **AC-08 (error):** Shortfall in `all_or_nothing` FEFO/FIFO mode, release slice exceeding `quantity_allocated`, or inactive `SKU` → expected: zero allocated mutations and exact shortfall/validation message returned.
- **AC-11 (authorization):** Non-member probing another warehouse (`hide-existence`) or stale `Role Switcher` tab submitting mutation outside granted role → expected: warehouse existence hidden (`Not Found`) or mutation denied without modifying stock/rules.
- **Concurrent write contention & rate limit:** Two workers concurrently allocating or moving the last available units, reverse-order two-bin moves (`A->B` vs `B->A`), or >60 external writes/min per `(user, warehouse)` → expected: zero deadlocks, zero negative/over-allocated balances, and 61st external write rejected with retry cooldown while internal batch primitives remain unthrottled.

## Test data

- Seed strategy: deterministic UUIDv7 factory helpers (`buildPutawayRuleInput`, `buildStockQuantRecord`, `buildExpectedCommitmentRecord`) and synthetic `@example.test` identities matching `data-model.md` entities — zero PII or production seeds.
- Integration dependency: an ephemeral real PostgreSQL 18 container spun up per suite, NOT a mocked datastore.
- Cleanup boundary: per-test isolated warehouse tenant rows / transactional rollback for unit & integration suites; per-spec clean warehouse seed for `e2e` and `e2e-through-UI`.

## NFR validation (load)

- Latency p95 inventory write `<= 250 ms` (`spec.md` §6) → scenario: sustain `25 req/s` mixed manual moves, `lost_and_found` adjustments, and putaway reservations for `60 s` against ephemeral PostgreSQL 18 using the load tool already in your repo (or e.g. k6 or Locust), assert `p95 <= 250 ms` and `0` integrity errors.
- Latency p95 FEFO/FIFO allocation & putaway suggestion `<= 350 ms` (`spec.md` §6) → scenario: sustain `25 req/s` allocation + 4-tier putaway cascade for `60 s`, assert `p95 <= 350 ms`.
- Latency p95 stock balance & Stock Ledger browse/filter `<= 200 ms` up to `5,000` ledger rows (`spec.md` §6) → scenario: sustain `25 req/s` cursor-paginated filtered queries (`<= 100` rows/page) for `60 s`, assert `p95 <= 200 ms`.
- Throughput `>= 25 req/s` per instance (`spec.md` §6) → scenario: sustain `25 req/s` mixed read/write profile for `120 s`, assert `0` 5xx/deadlock regressions.

## CI placement

- On every PR: `unit`, `component`, and `contract` fast suites, plus `integration` against ephemeral PostgreSQL 18.
- On pre-release / nightly schedule: `e2e`, `e2e-through-UI` (desktop + mobile viewport geometry), and `load` NFR benchmarks.
