---
id: T9
title: "Build SCR-02 (Zone Form), SCR-04 (Bin Form), and SCR-05 (Bulk Bin Generator) dialogs"
layer: "ui"
deps: ["T4", "T8"]
blocks: ["T11"]
acs: ["AC-01", "AC-01b", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-06b"]
files_hint:
  - "src/modules/topology/presentation/zone-form-dialog.tsx"
  - "src/modules/topology/presentation/bin-form-dialog.tsx"
  - "src/modules/topology/presentation/bulk-bin-generator-dialog.tsx"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Build SCR-02 (Zone Form), SCR-04 (Bin Form), and SCR-05 (Bulk Bin Generator) dialogs

## Place in the sequence

- **Blocked by:** T4 — Build 4 new shared UI primitives, register in design system, and add uk/en microcopy, T8 — Wire topology service, public facade, Zod schemas, Server Actions, and error mapping · **Blocks:** T11 — Build SCR-01 (Topology Directory) and SCR-03 (Bin Detail & Freeze History) pages · **Wave:** 5 (UI dialogs — runs in parallel with T10).
- **Lane:** Own lane (`zone-form-dialog.tsx`, `bin-form-dialog.tsx`, `bulk-bin-generator-dialog.tsx` — disjoint from T10).

## Why (user story)

> **As a** System Administrator
> **I want** to generate multiple Bins at once from aisle, rack, tier, and slot ranges with automatic step-10 snake-route Pick Sequence assignment and pre-commit quota validation
> **So that** I can set up an entire manual-rack aisle in seconds without manually entering repetitive bin forms or misordering pick paths.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task builds the three `System Administrator` configuration Client Island dialogs (`SCR-02`, `SCR-04`, `SCR-05`) reusing `FormDialog`, `TextField`, `SelectField`, `ErrorAlert`, `StatusBadge`, and `Button` from `src/shared/ui/`.

## Inlined context

> - **SCR-02 (Zone Create/Edit Form):** states `default (create)`, `default (edit empty)`, `default (edit populated — code & zone_type read-only + info ErrorAlert)`, `loading`, `validation`, `error (conflict: duplicate code / populated immutable)`, `error (forbidden)`. Components: `FormDialog`, `TextField`, `SelectField`, `ErrorAlert`, `Button`.
> - **SCR-04 (Bin Create/Edit Form):** states `default (create — live normalized canonical address & Tier Level preview)`, `default (edit — canonical_address & tier_level read-only)`, `loading`, `validation`, `error (conflict: duplicate address / inactive edit blocked)`, `error (quota: 100 Custom / 200 Sandbox)`, `error (frozen: 423)`, `error (forbidden)`. Components: `FormDialog`, `SelectField`, `TextField`, `ErrorAlert`, `Button`.
> - **SCR-05 (Bulk Bin Generator):** states `default (target Zone, Aisle/Rack/Tier ranges, Slot numeric/alpha toggle + range, shared storage_mode default dynamic, optional limits, live batch-count & remaining-quota StatusBadge preview)`, `loading`, `validation`, `error (collision naming conflicting barcode)`, `error (quota)`, `error (rate-limited with exact retry_after_seconds cooldown)`, `error (forbidden)`. Components: `FormDialog`, `SelectField`, `TextField`, `StatusBadge`, `ErrorAlert`, `Button`.
>
> — `screens.md §Screens, SCR-02, SCR-04, SCR-05, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `SCR-05` computes live batch-count preview and quota delta from server-supplied quota props, while authoritative quota/collision checks always run atomically on the server (`ADR-0001`). Touch targets `>= 44px` (`min-h-11`), `CLS <= 0.1`, bilingual `uk`/`en` via `next-intl`.
>
> — `adr/0001 & spec.md §6, abridged` · full text: [ADR-0001](../adr/0001-render-topology-via-hybrid-ssr-server-actions-and-client-islands.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Invokes Server Actions from T8 corresponding to:
- `createZone` / `updateZone` (`SCR-02`) — fields: `code`, `display_name`, `zone_type`; errors: `400`, `403`, `409`.
- `createBin` / `updateBin` (`SCR-04`) — fields: `zone_id`, `aisle`, `rack`, `tier`, `slot`, `storage_mode`, `pick_sequence`, `max_weight_kg`, `max_length_cm`, `max_width_cm`, `max_height_cm`; errors: `400`, `403`, `409`, `422`, `423`.
- `bulkGenerateBins` (`SCR-05`) — fields: `zone_id`, `aisle_from/to`, `rack_from/to`, `tier_from/to`, `slot_type`, `slot_from/to`, `storage_mode`, optional `max_*`; errors: `400`, `403`, `409`, `422`, `429`.

— `contracts/openapi.yaml, operationIds createZone, updateZone, createBin, updateBin, bulkGenerateBins, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 (US-01) — happy

> **Given** an authorized System Administrator is working in an active warehouse
> **When** the System Administrator creates a Zone with a unique zone code (2–8 ASCII alphanumeric characters `A–Z`, `0–9`, no spaces or hyphens), a non-empty display name, and one of the five operational types (`Receiving`, `Storage`, `Quarantine`, `Packing`, or `Expedition`), updates the Zone's code, type, or display name while it contains zero Bins (active or inactive), updates its display name after it contains Bins, or deletes an empty Zone containing zero active and zero inactive Bins
> **Then** the system trims and normalizes the zone code to uppercase, records the Zone in that warehouse, confirms creation, persists the allowed updates (preserving code and type once populated), and permanently removes an empty Zone upon deletion.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-01b (US-01) — error

> **Given** an authorized System Administrator is creating or editing a Zone in the active warehouse
> **When** the System Administrator submits a duplicate zone code within the same warehouse, a blank or out-of-syntax zone code (non-alphanumeric characters, spaces/hyphens, or length outside 2–8 characters), a blank display name, or an unrecognized operational type
> **Then** the system blocks the save and shows clearly which field failed validation without changing existing Zone records.
>
> — `spec.md §5, AC-01b, verbatim` · full text: [spec.md](../spec.md)

### AC-02 (US-01) — domain invariant

> **Given** a Zone in the active warehouse already contains at least one Bin (active or inactive)
> **When** the System Administrator attempts to change the Zone's code or operational type, or attempts to delete the Zone
> **Then** the system blocks the action atomically and explains in plain language that a populated Zone's code and operational type are immutable and that a Zone must contain zero active and zero inactive Bins before it can be deleted.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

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

### AC-06b (US-03) — error

> **Given** an Account Holder has already submitted 10 Bulk Bin Generator attempts (successful or rejected, across Custom and Sandbox Warehouses combined) within the trailing 60-second window
> **When** the Account Holder submits another Bulk Bin Generator request before the window resets
> **Then** the system blocks the request with zero Bins created and explains in plain language that the bulk-generation rate limit has been reached and how many seconds to wait before retrying.
>
> — `spec.md §5, AC-06b, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `ZoneFormDialog` (`SCR-02`) in `src/modules/topology/presentation/zone-form-dialog.tsx` with create, edit-empty, and edit-populated (read-only code/type + info `ErrorAlert`) modes, pending state, and inline field/server errors.
- [ ] Implement `BinFormDialog` (`SCR-04`) in `src/modules/topology/presentation/bin-form-dialog.tsx` with live canonical barcode & `Tier Level` preview on create, locked `canonical_address` & `tier_level` on edit, and inline/conflict/quota/frozen error display.
- [ ] Implement `BulkBinGeneratorDialog` (`SCR-05`) in `src/modules/topology/presentation/bulk-bin-generator-dialog.tsx` with `numeric`/`alpha` Slot toggle, live batch-count & quota-delta `StatusBadge`, and inline range, collision, quota, and `429` cooldown error display.
- [ ] Add component unit tests in `src/modules/topology/presentation/config-dialogs.test.tsx` covering all `SCR-02`, `SCR-04`, and `SCR-05` states from `screens.md`.

## Edge cases

| Case | Behaviour |
|---|---|
| `SCR-02` edit on populated Zone (`total_bin_count > 0`) | `code` and `zone_type` inputs are disabled/read-only with info `ErrorAlert`; only `display_name` is editable. |
| `SCR-05` live range computes `120` Bins (`> 100`) or exceeds remaining quota | Live preview highlights overflow and inline validation blocks submission before server call (server also enforces atomically). |
| `SCR-05` receives `429` with `retryAfterSeconds: 42` | Displays persistent warning `ErrorAlert` stating the exact seconds to wait (`42s`). |

## Definition of Done

- [ ] `SCR-02`, `SCR-04`, and `SCR-05` Client Islands implement every state declared in `screens.md` reusing `src/shared/ui/` primitives.
- [ ] Unit tests in `src/modules/topology/presentation/config-dialogs.test.tsx` pass.
- [ ] Every Hard Rule inlined above still holds (`>= 44px` controls, `next-intl` copy, zero raw internal errors).
- [ ] `pnpm typecheck` and `pnpm lint` pass cleanly.
