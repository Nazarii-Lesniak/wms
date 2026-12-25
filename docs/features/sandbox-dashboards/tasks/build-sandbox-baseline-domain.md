---
id: T4
title: "Implement sandbox deterministic ~95-day baseline builder, cooldown constants, and errors"
layer: "domain"
deps: []
blocks: ["T11"]
acs: ["AC-01", "AC-03", "AC-04", "AC-05", "AC-07"]
files_hint: ["src/modules/sandbox/domain"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Implement `sandbox` deterministic ~95-day baseline builder, cooldown constants, and errors

## Place in the sequence

- **Blocked by:** — · **Blocks:** T11 — Implement sandbox use-cases · **Wave:** 1 (pure domain layer; runs in parallel with T1, T5, T6, T7, T15).
- **Lane:** Own lane (`src/modules/sandbox/domain` — zero DB or cross-module deep imports).

## Why (user story)

> **As an** Account Holder
> **I want** to launch my own personal `Sandbox Warehouse` on demand from onboarding or the warehouse switcher without consuming my Free-tier `Custom Warehouse` quota
> **So that** I can evaluate the entire warehouse workflow and dashboards within five minutes on realistic, relative-dated data that balances to zero discrepancy.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task implements the pure deterministic ~95-day fixture builder, cooldown constants (`1/60 s`, `10/24 h`, `14 d` age nudge), and typed `sandbox.*` error helpers with zero I/O.

## Inlined context

> `buildDeterministicSandboxBaseline(warehouseId, ownerUserId, now)` (`src/modules/sandbox/domain/baseline-builder.ts`) — Pure deterministic builder generating the ~95-day relative-dated baseline (~35 `Bin`s across 5 `Zone`s, ~24 `SKU`s across `piece` and `gram` `Base UoM` families, `SKU Packaging`, `Batch`es with expiry dates + 1 active `Batch Hold`, 6 synthetic `Partner`s, ~15–20 `Putaway Rule`s, full-stage `ASN`s/`Outbound Order`s/`Cycle Count Campaign`, 2 frozen `Bin`s, and ~180–250 balanced `Stock Ledger` entries; zero external image assets; ≤ 500 KB logical rows).
>
> — `data-model.md §Test fixtures, buildDeterministicSandboxBaseline, verbatim` · full text: [data-model.md](../data-model.md)

> Cooldown ceilings locked from `spec.md` §8 #2: Sandbox Reset = 1 per 60s (`sandbox_reset_short`) and 10 per 24h (`sandbox_reset_daily`) per Account Holder ...
>
> — `contracts/openapi.yaml, info.description, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

> **Hard rule:** All synthetic names/addresses use non-PII `*.example.test` identifiers; zero external UploadThing image assets (`externalImageAssetsCount: 0`); logical baseline rows `<= 500 KB`; owner copy approval required for final seeded `SKU`/`Partner` names (`spec.md` §8 #1).
>
> — `spec.md §6 & §8 #1, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — defines error reason constants and summary DTOs matching `openapi.yaml`:
- Machine reasons (`Error.details.reason`): `sandbox.provision_failed`, `sandbox.owner_required`, `sandbox.not_sandbox_warehouse`, `sandbox.reset_in_progress`, `sandbox.reset_cooldown_active`, `sandbox.reset_failed`, `sandbox.invite_blocked`.
- `SandboxBaselineSummary` (`activeBinsCount`, `zonesCount`, `skusCount`, `baseUomFamiliesCount`, `partnersCount`, `putawayRulesCount`, `frozenBinsCount`, `ledgerEntriesCount`, `historySpanDays`, `externalImageAssetsCount: 0`, `logicalFootprintBytes <= 512000`).

— `contracts/openapi.yaml, components/schemas/SandboxBaselineSummary & paths /api/sandbox*, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

### AC-05 — authorization

> **Given** an actor is either not the `Warehouse Owner` of the target `Sandbox Warehouse` (including another `Account Holder` or a non-owner `System Administrator`) or targets any `Custom Warehouse`
> **When** the actor attempts to trigger `Sandbox Reset`
> **Then** the system blocks the action (hiding existence from non-members and denying non-owners) and explains that `Sandbox Reset` is strictly restricted to the `Warehouse Owner` of a `Sandbox Warehouse` and can never run on a `Custom Warehouse`.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — error

> **Given** a `Sandbox Reset` is already in progress for that `Sandbox Warehouse` or the owner triggered a reset within the cooldown window (initial `Sandbox Warehouse` creation and `Danger Zone` deletion do not consume the reset cooldown budget)
> **When** the `Warehouse Owner` triggers `Sandbox Reset` again (or another tab submits a concurrent mutation during an active reset)
> **Then** the system immediately rejects the duplicate reset with a wait message until the active reset or cooldown finishes, and immediately rejects any concurrent floor mutation on the resetting warehouse with a conflict notice rather than queuing it onto newly re-seeded records, leaving zero partial or inconsistent data.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Create `src/modules/sandbox/domain/constants.ts` (`SANDBOX_RESET_SHORT_COOLDOWN_SECONDS = 60`, `SANDBOX_RESET_DAILY_LIMIT = 10`, `SANDBOX_AGE_NUDGE_THRESHOLD_DAYS = 14`, `SANDBOX_MAX_FOOTPRINT_BYTES = 512_000`, advisory lock namespace).
- [ ] Create `src/modules/sandbox/domain/errors.ts` with typed `AppError` factories matching exact `sandbox.*` machine reasons.
- [ ] Create `src/modules/sandbox/domain/baseline-builder.ts` producing deterministic UUIDv7-free/seeded IDs relative to `now` covering every `AC-01` & `AC-03` entity, zero-sum ledger postings, 1 owner in-progress task max, 2 frozen `Bin`s with active holds, and open `Putaway Task` expected commitments.
- [ ] Create `src/modules/sandbox/domain/index.ts` and `src/modules/sandbox/domain/baseline-builder.test.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| Same `(warehouseId, ownerUserId, now)` called twice | Produces identical logical counts, SKU codes, and balanced ledger totals. |
| Baseline called near DST boundary in `Europe/Kyiv` | Relative timestamps still span `~95` calendar days across `7 / 30 / 90` and `30 / 60 / 90` windows cleanly. |
| Zero external images | Every seeded `SKU` has `imageUrl: null` (`externalImageAssetsCount === 0`). |

## Definition of Done

- [ ] Unit tests assert exact `AC-01` entity coverage (~35 `Bin`s / 5 `Zone`s, ~24 `SKU`s in `piece` + `gram`, 1 `Batch Hold`, 6 `Partner`s, ~15–20 `Putaway Rule`s, 3 `ASN`s, 1 `quarantine` lot, 4 `Outbound Order`s incl. VIP `Allocated`, 2 frozen `Bin`s, ~180–250 ledger rows spanning ~95 days, 0 external images, ≤ 500 KB estimate).
- [ ] Unit tests assert zero-sum `Stock Quant` vs. `Stock Ledger` balance, `<= 1` owner in-progress task, every frozen `Bin` has a hold, every open `Putaway Task` has an expected commitment.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
