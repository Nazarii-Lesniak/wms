---
id: T9
title: "Implement SKU Packaging conversion use cases and barcode registry checks"
layer: "app"
deps: ["T2", "T6", "T8"]
blocks: ["T12"]
acs: ["AC-07", "AC-08", "AC-11b", "AC-13"]
files_hint:
  - "src/modules/catalog/application/packaging-use-cases.ts"
  - "src/modules/catalog/application/packaging-use-cases.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Implement SKU Packaging conversion use cases and barcode registry checks

## Place in the sequence

- **Blocked by:** T2 — Domain normalization/invariants, T6 — Category/SKU/Packaging repositories, T8 — `CatalogUsagePort` + SKU/Category use cases · **Blocks:** T12 — Facade, Zod & Server Actions · **Wave:** 4 (parallel application branch — runs alongside T10 and T11).
- **Lane:** Own lane (`packaging-use-cases.ts`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to add, update metadata for, softly deactivate, or hard-delete unused SKU Packaging tiers with integer Base UoM multipliers (≥ 2), optional metric dimensions/weight, and unique warehouse barcodes
> **So that** receiving and picking scanners accurately convert cases or boxes into integer Base UoM units.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task implements `createPackagingUseCases` (`US-04`), enforcing active parent SKU checks on creation, integer `>= 2` conversion multipliers, per-SKU case-insensitive tier name uniqueness, warehouse-wide `catalog_barcodes` and `Bin` canonical address uniqueness, and post-use multiplier/barcode/hard-delete immutability via `CatalogUsagePort`.

## Inlined context

> `S` reads parent SKU status, existing tiers for SKU, Bin canonical address check, and `CatalogUsagePort`. Multiplier change or hard-delete blocked by stock or document references instructs operator to deactivate tier and add a new tier instead.
>
> — `sad.md §6, US-04 flow, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Adding a new packaging tier requires an active parent `SKU`, whereas existing tiers may still be edited, deactivated, reactivated, or hard-deleted even after the parent SKU is inactive (`AC-07`); barcodes match normalized uppercase 1–64 chars and are rejected if matching 5-segment Bin syntax or any active/inactive `Bin` canonical address (`ADR-0002`); `base_uom_multiplier` and referenced `barcode` lock permanently once `CatalogUsagePort` reports stock/document usage (`AC-08`).
>
> — `spec.md §5 & adr/0002, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [ADR-0002](../adr/0002-enforce-warehouse-barcode-uniqueness-via-registry-and-topology-facade.md)) and follow it. Do not guess.

## Data delta

Mutates `sku_packaging` and synchronizes `catalog_barcodes` (`0015`, `0016`) inside `withTransaction()`, calling `topology.hasBinCanonicalAddressInTx` for non-null barcodes.

— `data-model.md §Entities, sku_packaging & catalog_barcodes, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Application operations backing: `createSkuPackaging`, `updateSkuPackaging`, `deactivateSkuPackaging`, `reactivateSkuPackaging`, `deleteSkuPackaging`.

— `contracts/openapi.yaml §paths /catalog/skus/{sku_id}/packaging*, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

### AC-11b (US-07) — cross-context
> **Given** a SKU has child `SKU Packaging` tiers or `Batch` records, or a SKU, SKU Packaging tier, or Partner is referenced by inventory balances, ledger entries, inbound ASNs, or outbound orders reported by the pluggable cross-module usage boundary (verified in Wave 3 via controlled test doubles until Steps 5–7 wire live inventory and document sources)
> **When** a WMS Operator / Dispatcher attempts to hard-delete that Partner or SKU, softly deactivate a referenced Partner (including one with open documents), or attempts to narrow a Partner's role type (removing `supplier` when referenced by inbound ASNs or removing `customer` when referenced by outbound orders)
> **Then** the system permits soft deactivation of the Partner while keeping existing open and historical documents traceable, blocks hard-deletion or incompatible role narrowing, names the blocking child or cross-module reference invariant (instructing the operator to remove unused `SKU Packaging` / `Batch` records first if no stock or documents exist, or to softly deactivate once referenced by stock or documents), and preserves historical traceability.
>
> — `spec.md §5, AC-11b, verbatim` · full text: [spec.md](../spec.md)

### AC-13 (US-01, US-02, US-03, US-04, US-05, US-06, US-07, US-08) — authorization
> **Given** an Account Holder lacks active membership in a target Custom Warehouse, or holds an active membership whose current selected role lacks privilege for the requested mutation (such as a `Picker / Storekeeper` attempting catalog edits, or a `WMS Operator / Dispatcher` attempting to place or lift a Batch Hold)
> **When** the caller attempts to read, search, or mutate any SKU Category, SKU, thumbnail, SKU Packaging, Batch, Batch Hold, or Partner
> **Then** the system re-verifies warehouse membership and active role on every operation, completely hides existence across non-member tenants, denies unauthorized role actions in plain language, and leaves all catalog, Batch Hold, and external media state unchanged.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `createSkuPackaging` (active parent SKU required, `tier_name` uniqueness, `multiplier >= 2`, barcode + Bin collision check).
- [ ] Implement `updateSkuPackaging` (metadata edit on active or inactive SKU, `multiplier` & referenced `barcode` immutability via `CatalogUsagePort`).
- [ ] Implement `deactivateSkuPackaging`, `reactivateSkuPackaging`, and `deleteSkuPackaging` (blocked with soft-deactivate guidance if `CatalogUsagePort` reports stock/documents).
- [ ] Write unit tests in `src/modules/catalog/application/packaging-use-cases.test.ts` with `CatalogUsagePort` & `BinAddressLookupPort` doubles.

## Edge cases

| Case | Behaviour |
|---|---|
| Add tier on an inactive parent SKU | Blocked with `CONFLICT` (`catalog.parent_sku_inactive`) (`AC-08`) |
| Hard-delete or deactivate existing tier on an inactive parent SKU | Permitted when unused by stock/documents (`AC-07`) |
| Attempt to change `base_uom_multiplier` after `CatalogUsagePort` reports usage | Blocked with `CONFLICT` (`catalog.packaging_multiplier_immutable`) guiding deactivation + new tier (`AC-08`) |

## Definition of Done

- [ ] `packaging-use-cases.ts` handles create, update, deactivate/reactivate, and unused delete enforcing all `AC-07`/`AC-08`/`AC-11b`/`AC-13` invariants.
- [ ] Unit tests in `src/modules/catalog/application/packaging-use-cases.test.ts` pass cleanly.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
