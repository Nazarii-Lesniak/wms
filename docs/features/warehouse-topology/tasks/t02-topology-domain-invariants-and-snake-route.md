---
id: T2
title: "Implement topology domain invariants, snake-route generator, and freeze unions"
layer: "domain"
deps: []
blocks: ["T5", "T6", "T7"]
acs: ["AC-01b", "AC-03", "AC-04", "AC-05", "AC-06", "AC-10", "AC-11"]
files_hint:
  - "src/modules/topology/domain/"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T2 — Implement topology domain invariants, snake-route generator, and freeze unions

## Place in the sequence

- **Blocked by:** None · **Blocks:** T5 — Implement Drizzle topology repositories and sliding-window bulk rate-limit repository, T6 — Implement Zone CRUD, individual Bin CRUD, and read-only topology query use cases, T7 — Implement BinOccupancyPort, Bulk Bin Generator, Bin lifecycle, and Soft Freeze use cases · **Wave:** 1 (pure domain — starts in parallel with T1, T3, T4).
- **Lane:** Own lane (`src/modules/topology/domain/`).

## Why (user story)

> **As a** System Administrator
> **I want** to generate multiple Bins at once from aisle, rack, tier, and slot ranges with automatic step-10 snake-route Pick Sequence assignment and pre-commit quota validation
> **So that** I can set up an entire manual-rack aisle in seconds without manually entering repetitive bin forms or misordering pick paths.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task implements all pure TypeScript domain rules for Zones, 5-level Bins, canonical barcode formatting, immutable `Tier Level` derivation, snake-route Bulk Bin Generator expansion, freeze Reason Code unions, `TOPOLOGY_ERROR_REASONS`, and `BinOccupancySnapshot`.

## Inlined context

> Inside `src/modules/topology/`, `domain/` holds pure TypeScript invariants (zone/bin segment normalization, canonical barcode formatting, immutable `Tier Level` derivation, snake-route `Pick Sequence` ordering, freeze Reason Code unions, `TOPOLOGY_ERROR_REASONS`, and `BinOccupancySnapshot`).
>
> — `sad.md §5, Building block view, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** `SCR-07` cannot submit `short_pick_discrepancy` even via crafted Server Action payloads because manual and automatic freeze Reason Code unions are distinct types.
>
> — `adr/0006, Consequences, verbatim` · full text: [ADR-0006](../adr/0006-expose-typed-topology-facade-with-isolated-automatic-freeze-and-minimal-warehouses-extensions.md)

> **Hard rule:** `domain/` must never import `@/shared/db/*`, `drizzle-orm`, or React/Next.js APIs (Biome `noRestrictedImports`); `BinOccupancySnapshot` stays pure in `domain/`.
>
> — `adr/0004, Consequences, abridged` · full text: [ADR-0004](../adr/0004-isolate-wave-3-occupancy-guards-behind-transactional-bin-occupancy-port.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface (defines canonical domain enums matching `ZoneType`, `StorageMode`, `ManualFreezeReasonCode`, `UnblockReasonCode`, `FreezeReasonCode`, and `TOPOLOGY_ERROR_REASONS` in [openapi.yaml](../contracts/openapi.yaml)).

## Acceptance criteria

### AC-01b (US-01) — error

> **Given** an authorized System Administrator is creating or editing a Zone in the active warehouse
> **When** the System Administrator submits a duplicate zone code within the same warehouse, a blank or out-of-syntax zone code (non-alphanumeric characters, spaces/hyphens, or length outside 2–8 characters), a blank display name, or an unrecognized operational type
> **Then** the system blocks the save and shows clearly which field failed validation without changing existing Zone records.
>
> — `spec.md §5, AC-01b, verbatim` · full text: [spec.md](../spec.md)

### AC-03 (US-02) — happy

> **Given** an authorized System Administrator has an existing Zone in the active warehouse
> **When** the System Administrator creates a 5-level Bin (`Zone -> Aisle -> Rack -> Tier -> Slot`, where Aisle and Rack are 1–4 ASCII alphanumeric characters with single-digit numbers zero-padded to 2 digits, Tier is an unpadded positive integer `1..99`, and Slot is 1–4 ASCII alphanumeric characters preserved after trim/uppercase) with storage mode (`static` or `dynamic`), an optional Pick Sequence (positive integer `≥ 1`, duplicates allowed with canonical barcode address as deterministic tie-breaker), and up to four independently optional positive metric capacity limits with up to 2 decimal places (maximum weight in `kg`, maximum length, width, and height in `cm`), and later updates its storage mode, Pick Sequence, or capacity limits while the Bin is active and not frozen
> **Then** the system generates the unique hyphen-delimited uppercase canonical barcode address (`<ZONE>-<AISLE>-<RACK>-<TIER>-<SLOT>`, e.g., `STG-01-02-1-A`), derives and stores Tier Level directly from the numeric `Tier` segment (`1..99`, where `1` is the lowest floor level) as an immutable putaway preference hint, auto-assigns `(warehouse highest existing Pick Sequence across all active and inactive Bins, or 0 if none) + 10` when Pick Sequence is omitted in a `Storage` Zone (leaving it unset in non-Storage Zones), records the Bin as active, confirms creation, and persists the updated mutable attributes while keeping the canonical barcode address unchanged.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 (US-02) — error

> **Given** an authorized System Administrator is creating or editing a Bin
> **When** the System Administrator submits a canonical barcode address that duplicates any existing active or inactive Bin in the same warehouse, blank or out-of-syntax address segments (non-alphanumeric characters, internal hyphens/spaces, out-of-range lengths, or non-integer/out-of-range Tier), a Pick Sequence that is zero, negative, or non-integer, or any of the four capacity limits (weight, length, width, height) that is zero, negative, or exceeds 2 decimal places
> **Then** the system blocks the save and shows clearly which field failed validation, stating that canonical addresses must be unique across all active and inactive Bins per warehouse, address segments must match the canonical syntax rules, Pick Sequence must be a positive integer (`≥ 1`) or blank, and each capacity limit must be greater than zero (up to 2 decimal places) or left blank for unlimited.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 (US-03) — happy

> **Given** an authorized System Administrator selects an existing Zone in the active warehouse with sufficient remaining active-Bin quota
> **When** the System Administrator runs the Bulk Bin Generator with inclusive integer ranges (`from ≤ to`) for Aisle, Rack, and Tier, and either an inclusive integer range or single-letter alphabetic range (`A–Z`) for Slot producing between 1 and 100 Bins, along with a shared storage mode (default `dynamic`) and optional shared metric capacity limits
> **Then** the system atomically creates all Bins in the range with normalized canonical barcode addresses and the shared attributes, assigns snake-route Pick Sequences traversing Aisles ascending, Racks ascending on odd Aisle numbers and descending on even Aisle numbers, Tiers ascending (bottom-to-top), and Slots ascending, starting at `(warehouse highest existing Pick Sequence across all active and inactive Bins, or 0 if none) + 10` in increments of 10 (using canonical barcode address as the deterministic tie-breaker), and confirms the total count created.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-06 (US-03) — domain invariant

> **Given** an authorized System Administrator is configuring a Custom Warehouse subject to the Free-tier 100-active-Bin cap
> **When** the System Administrator submits a Bulk Bin Generator range whose bounds are inverted (`from > to`), whose size exceeds 100 Bins, would push the warehouse's active Bins above 100 (including under concurrent creation requests), or contains any address colliding with an existing active or inactive Bin in that warehouse
> **Then** the system rejects the entire batch atomically with zero partial Bins created and explains the invalid range, the remaining active-Bin quota, or the conflicting canonical address.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-10 (US-05) — happy

> **Given** an authorized Warehouse Manager / Supervisor views an active Bin in the active warehouse
> **When** the Warehouse Manager / Supervisor places a Soft Freeze on an unfrozen Bin using a freeze Reason Code (`Damaged Rack / Safety Hazard`, `Quality / Contamination Hold`, `Inventory Discrepancy / Cycle Count`, `Blocked Access / Maintenance`, or `Other`; with `Short-Pick Discrepancy` reserved for downstream automatic freezes) or lifts an existing Soft Freeze using an unblock Reason Code (`Issue Resolved / Repaired`, `Count / Audit Verified`, `Freeze Placed in Error`, or `Other`), providing a mandatory explanation when `Other` is chosen (and an optional note for other codes)
> **Then** the system updates the Bin's Soft Freeze state, appends an immutable freeze history record containing actor, timestamp, action, Reason Code, and explanation/note, confirms the change, and displays a non-blocking readiness warning if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-11 (US-05) — error

> **Given** an authorized Warehouse Manager / Supervisor attempts to change a Bin's Soft Freeze state
> **When** the target Bin is inactive, the target Bin is already in the requested freeze state (freezing an already-frozen Bin or unblocking an already-unfrozen Bin), or the submitted Reason Code or required `Other` explanation is missing or blank
> **Then** the system blocks the action without appending a history record and explains in plain language that only active Bins can be frozen, the Bin is already in that state, or a valid Reason Code and non-empty explanation are required.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement Zone constants, code normalization (`trim` + `toUpperCase`, `^[A-Z0-9]{2,8}$`), display name (`1..80`), and `ZONE_TYPES` in `src/modules/topology/domain/zones.ts`.
- [ ] Implement Bin address normalization (single-digit Aisle/Rack zero-padded to 2 digits, unpadded Tier `1..99`, trimmed uppercase Slot `1..4`, `<ZONE>-<AISLE>-<RACK>-<TIER>-<SLOT>`, immutable `tierLevel = tier`), metric limit validation (`> 0`, `<= 2` decimals), and `pickSequence` validation (`>= 1` integer) in `src/modules/topology/domain/bins.ts`.
- [ ] Implement snake-route Bulk Bin Generator planner (`1..100` cap, odd Aisle → Rack asc, even Aisle → Rack desc, Tier asc, Slot asc, step `+10` from `maxPickSequence + 10`) in `src/modules/topology/domain/bulk-generator.ts`.
- [ ] Implement distinct `MANUAL_FREEZE_REASON_CODES` (5 codes, excluding `short_pick_discrepancy`), `AUTOMATIC_FREEZE_REASON_CODE`, `UNBLOCK_REASON_CODES` (4 codes), note validation (`other` requires non-blank `1..500`), `TOPOLOGY_ERROR_REASONS`, quota constants (`100` Custom / `200` Sandbox), and `BinOccupancySnapshot` in `src/modules/topology/domain/freeze.ts` & `errors.ts`.
- [ ] Export public domain barrel in `src/modules/topology/domain/index.ts` and add thorough Vitest unit tests in `src/modules/topology/domain/*.test.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| Single-digit numeric Aisle/Rack (`"1"`, `"9"`) vs alphanumeric (`"A1"`, `"12"`) | `"1"` → `"01"`, `"9"` → `"09"`; `"A1"` → `"A1"`, `"12"` → `"12"`; Slot `"a"` → `"A"` (never zero-padded). |
| Metric limit with `0`, negative, or `12.345` (3 decimals) | Rejected with field-level validation error. |
| Bulk range inverted (`rackFrom: 5, rackTo: 2`) or total `> 100` (`101` Bins) | Rejected before DB writes with explicit validation error. |
| Bulk even Aisle (`aisle: 2`) with Racks `1..3` | Generated in order Rack `03`, Rack `02`, Rack `01` (snake-route), Tiers ascending, Slots ascending. |
| Manual freeze input submits `"short_pick_discrepancy"` or `other` with `"   "` | Rejected as invalid manual freeze Reason Code / blank required explanation. |

## Definition of Done

- [ ] Unit tests in `src/modules/topology/domain/*.test.ts` pass covering zone/bin normalization, canonical barcode formatting, `Tier Level`, snake-route bulk ordering, metric/sequence limits, manual vs automatic freeze unions, and `BinOccupancySnapshot`.
- [ ] Every Hard Rule inlined above still holds (zero DB/React/Next imports in `domain/`).
- [ ] `pnpm typecheck` and `pnpm lint` pass cleanly.
