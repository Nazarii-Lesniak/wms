---
id: T14
title: "Build SCR-05 (Packaging Form), SCR-06 (Batch Form), and SCR-07 (Batch Hold Dialog) dialogs"
layer: "ui"
deps: ["T5", "T12"]
blocks: ["T16"]
acs: ["AC-07", "AC-08", "AC-09", "AC-09b", "AC-10", "AC-10b"]
files_hint:
  - "src/modules/catalog/presentation/packaging-form-dialog.tsx"
  - "src/modules/catalog/presentation/batch-form-dialog.tsx"
  - "src/modules/catalog/presentation/batch-hold-dialog.tsx"
  - "src/modules/catalog/presentation/sku-subresource-dialogs.test.tsx"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T14 — Build SCR-05 (Packaging Form), SCR-06 (Batch Form), and SCR-07 (Batch Hold Dialog) dialogs

## Place in the sequence

- **Blocked by:** T5 — 3 shared UI primitives & bilingual microcopy, T12 — Catalog facade, Zod & Server Actions · **Blocks:** T16 — SCR-01 & SCR-02 pages · **Wave:** 6 (parallel UI dialogs — runs alongside T13 and T15).
- **Lane:** Own lane (`packaging-form-dialog.tsx`, `batch-form-dialog.tsx`, `batch-hold-dialog.tsx`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to place or lift a Batch Hold with a mandatory Reason Code, inspect the append-only hold history, and see any affected active allocations
> **So that** quarantined or recalled lots are immediately blocked from new outbound allocations with an accountable audit trail.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task builds the three `SCR-02` sub-resource dialogs: `SCR-05` (SKU Packaging Form), `SCR-06` (Batch Register / Edit Form), and `SCR-07` (Batch Hold / Release Dialog), matching every state in `screens.md`.

## Inlined context

> - **SCR-05 (SKU Packaging Form):** `default (create)` on active parent SKU (`tier_name`, integer `base_uom_multiplier >= 2`, optional `barcode`, metric dims); `default (edit — post-use multiplier/barcode lock)` (read-only multiplier & barcode with lock hint when referenced); `loading`; `validation`; `error (conflict / forbidden)`. Reuses: `FormDialog`, `TextField`, `ErrorAlert`, `Button`.
> - **SCR-06 (Batch Register / Edit Form):** `default (register)` (`batch_number`, optional `manufactured_date`, `expiry_date` required when `requires_expiry = true`); `default (edit pre-use dates)` (`batch_number` read-only); `loading`; `validation`; `error (conflict / forbidden)`. Reuses: `FormDialog`, `TextField`, `ErrorAlert`, `Button`.
> - **SCR-07 (Batch Hold / Release Dialog):** `Supervisor`-only. `default (place hold)` (5 hold Reason Codes + optional `<= 500` note); `default (lift hold)` (4 release Reason Codes + optional `<= 500` note); `default (Other selected)` (mandatory non-blank explanation with counter); `loading`; `validation`; `error (conflict / forbidden)`; `success` (passes back affected active allocations & open pick count). Reuses: `FormDialog`, `SelectField`, `TextAreaField`, `ErrorAlert`, `Button`.
>
> — `screens.md §Screens, SCR-05, SCR-06 & SCR-07, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Invokes Server Actions from T12: `createSkuPackagingAction`, `updateSkuPackagingAction`, `createBatchAction`, `updateBatchDatesAction`, `placeBatchHoldAction`, `releaseBatchHoldAction`.

— `contracts/openapi.yaml, operationIds *SkuPackaging, createBatch, updateBatchDates, *BatchHold, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-07 (US-04) — happy
> **Given** an authorized WMS Operator / Dispatcher manages SKU Packaging for a SKU in the active warehouse (the parent SKU must be active to add a new tier, while existing tiers may also be maintained, softly deactivated, or hard-deleted on an inactive SKU)
> **When** the WMS Operator / Dispatcher adds a SKU Packaging tier with a non-empty single-string tier name (trimmed, preserving display case, unique case-insensitively across active and inactive tiers for that SKU), an integer Base UoM conversion multiplier (`≥ 2`), an optional unique warehouse barcode (following the same trimmed uppercase printable ASCII 1–64 character rule preserving leading zeros; blank input treated as absent), and optional positive metric weight and dimensions (up to 2 decimal places), updates mutable packaging metadata (tier name, weight, dimensions, or barcode while unused), softly deactivates or reactivates a tier, or hard-deletes an unused SKU Packaging tier
> **Then** the system normalizes the packaging barcode, saves the SKU Packaging tier bound to that SKU, confirms creation, and persists allowed metadata edits or clean removals.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-08 (US-04) — domain invariant
> **Given** an authorized WMS Operator / Dispatcher manages SKU Packaging for a SKU
> **When** the WMS Operator / Dispatcher attempts to add a new SKU Packaging tier to an inactive SKU, submits a non-integer or `< 2` conversion multiplier, submits a blank or case-insensitively colliding packaging tier name (across active or inactive tiers on the same SKU), submits a malformed barcode (non-ASCII, internal whitespace, or exceeding 64 characters), submits a barcode colliding with any active or inactive SKU or SKU Packaging barcode or matching any active or inactive Bin canonical address or 5-segment Bin address syntax in the warehouse, or attempts to change the conversion multiplier or hard-delete a SKU Packaging tier already referenced by stock or operational documents (evaluated via the cross-module usage boundary)
> **Then** the system blocks the action and explains plainly that new tiers require an active SKU, packaging multipliers must be integers `≥ 2`, warehouse barcodes must be unique, and conversion multipliers on referenced tiers are immutable (instructing the operator to deactivate the tier and add a new packaging tier instead).
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 (US-05) — happy
> **Given** an authorized WMS Operator / Dispatcher manages a Batch in the active warehouse (the target SKU must be active and have `track_batches` enabled to register a new Batch; existing strictly unused Batches may still be hard-deleted even if the parent SKU is later deactivated)
> **When** the WMS Operator / Dispatcher registers a Batch with a non-empty normalized batch number (trimmed uppercase ASCII alphanumeric or hyphen/underscore/dot/slash with no internal whitespace, 1–64 characters, unique per `(warehouse, SKU, batch_number)`), an optional manufacturing date, and an expiry date (mandatory when `requires_expiry` is enabled on the SKU, optional otherwise), or updates manufacturing/expiry dates or hard-deletes a strictly unused Batch that has zero stock, zero document references, and zero Batch Hold history records
> **Then** the system records the Batch in that warehouse with unheld status, displays its lot and expiry metadata alongside the SKU, persists allowed pre-use date corrections (enforcing `requires_expiry` and date order), and permanently removes strictly unused Batches upon deletion.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-09b (US-05) — error
> **Given** an authorized WMS Operator / Dispatcher attempts to register, edit, or delete a Batch
> **When** the target SKU is inactive during new Batch creation or has `track_batches` disabled, the SKU has `requires_expiry` enabled and `expiry_date` is omitted, `expiry_date` is earlier than the provided manufacturing date, the batch number is blank or violates the 1–64 character uppercase ASCII lot format (no internal whitespace or unsupported characters), the normalized batch number matches any existing Batch (including case or outer whitespace variants) for that SKU in the warehouse, or the operator attempts to modify the batch number, edit dates, or hard-delete a Batch that already has stock, document references, or any Batch Hold history
> **Then** the system blocks the action without mutating or silently overwriting existing Batch data and explains the exact validation, duplicate-lot conflict, or post-use immutability invariant in plain language.
>
> — `spec.md §5, AC-09b, verbatim` · full text: [spec.md](../spec.md)

### AC-10 (US-06) — happy
> **Given** an authorized Warehouse Manager / Supervisor inspects an existing Batch in the active warehouse (regardless of whether the parent SKU is currently active or inactive)
> **When** the Warehouse Manager / Supervisor places a Batch Hold on an unheld Batch using a hold Reason Code (`Quality / Contamination Hold`, `Supplier Recall`, `Damaged / Compromised Lot`, `Expired / Near-Expiry Hold`, or `Other`) or lifts an existing Batch Hold using a release Reason Code (`Issue Resolved / Cleared`, `Re-inspection Passed`, `Hold Placed in Error`, or `Other`), with a mandatory explanation when `Other` is selected
> **Then** the system updates the Batch Hold state, appends an immutable hold-history record containing actor, timestamp, action, Reason Code, and explanation/note, blocks new outbound allocations for that Batch while keeping stock visible, and surfaces any active allocations or open picking counts reported by the cross-module usage boundary.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-10b (US-06) — error
> **Given** an authorized Warehouse Manager / Supervisor attempts to change a Batch Hold state
> **When** the Batch is already in the requested hold state, or the Reason Code or required `Other` explanation is missing or blank
> **Then** the system blocks the action without appending a history record and explains in plain language that the Batch is already in that state or that a valid Reason Code and explanation are required.
>
> — `spec.md §5, AC-10b, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `PackagingFormDialog` (`src/modules/catalog/presentation/packaging-form-dialog.tsx`) with post-use read-only lock UI on `base_uom_multiplier` and `barcode`.
- [ ] Build `BatchFormDialog` (`src/modules/catalog/presentation/batch-form-dialog.tsx`) enforcing SKU `requires_expiry` label indicator and read-only `batch_number` on pre-use date edits.
- [ ] Build `BatchHoldDialog` (`src/modules/catalog/presentation/batch-hold-dialog.tsx`) switching Reason Codes by hold vs release mode, requiring non-blank `note` (`<= 500`) for `other`, and returning `affectedActiveAllocationsCount` / `openPickingTasksCount`.
- [ ] Write component unit tests in `src/modules/catalog/presentation/sku-subresource-dialogs.test.tsx`.

## Edge cases

| Case | Behaviour |
|---|---|
| `SCR-07` toggles from `"Quality / Contamination Hold"` to `"Other"` | Immediately switches explanation `TextAreaField` to required and blocks blank submit client + server side (`AC-10b`) |
| `SCR-05` opens for an existing referenced packaging tier | Renders `base_uom_multiplier` and `barcode` disabled with plain-language deactivation hint (`AC-08`) |
| `SCR-06` opens on SKU with `requires_expiry: true` | Shows required `*` marker on `expiry_date` input and validates non-empty client + server side (`AC-09b`) |

## Definition of Done

- [ ] `SCR-05`, `SCR-06`, and `SCR-07` Client Islands match all `screens.md` states and pass `sku-subresource-dialogs.test.tsx`.
- [ ] Touch targets meet `>= 44px` on mobile and compose `src/shared/ui/` primitives cleanly.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
