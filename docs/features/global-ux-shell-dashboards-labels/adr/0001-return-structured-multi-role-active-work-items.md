---
status: Accepted
owner: "Architect / Tech Lead"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2027-01-01"
feature_size: "L"
ticket: "roadmap-step-14"
---

# 0001 — Return structured multi-role active-work items from ActiveWorkProviderPort

- **Status:** Accepted
- **Date:** 2027-01-01
- **Deciders:** Architect, Nazarii Lesniak

## Context

`ActiveWorkProviderPort.getActiveWorkForMember` (`src/modules/warehouses/domain/active-work-port.ts`) currently returns a single `ActiveWorkBannerPayload | null` carrying a pre-formatted English `summary: string`, and `src/instrumentation.ts` early-returns when an `in_progress` task exists without checking whether the same member also holds a non-empty virtual cart in another role. As a result, users switching roles see raw English text and DB UUID prefixes (`Blind recount task 01a2c0e3`) and lose visibility into coexisting unfinished work across 2+ roles.

## Decision drivers

- Multi-role unfinished-work recovery with localized human-readable bin addresses and order numbers (`spec.md` §5 AC-05).
- Multi-role Active Task/Cart resolution p95 ≤ 150 ms (`spec.md` §6 NFR).
- Strict Biome 2 4-layer boundaries keeping `src/instrumentation.ts` decoupled from UI presentation/i18n bundles (`docs/adr/0002`).

## Considered options

1. **Return a structured `readonly ActiveWorkItem[]` tagged union from `ActiveWorkProviderPort` and localize in `ActiveCartBanner` via `next-intl`** — Checks both `findActiveTaskForWorkerInTx` and `hasNonEmptyVirtualCartInTx` in one transaction, joins human-readable `canonical_address` / `order_number`, returns every affected role's structured item, and delegates all wording to client i18n.
2. **Pass `locale` into `getActiveWorkForMember` and format localized strings on the server in `src/instrumentation.ts`** — Loads translation catalogs inside the IoC composition root and couples domain port return types to presentation copy.

## Decision outcome

**Chosen:** Option 1. Returning a structured `readonly ActiveWorkItem[]` keeps the domain port pure, guarantees bilingual parity in `messages/{uk,en}/`, eliminates raw English/UUID leaks, and surfaces both active tasks and non-empty virtual carts simultaneously within a single DB transaction.

## Consequences

**Positive**
- Zero raw English strings or untranslated DB identifiers can leak from `src/instrumentation.ts`.
- Supports 1-role single-button banner and 2+-role multi-chip banner cleanly from one contract.
- Easy to unit-test both server resolution and bilingual UI rendering independently.

**Negative**
- Requires updating `ActiveWorkProviderPort`, `resolveActiveWorkBanner`, `src/instrumentation.ts`, `WorkspaceShell`, and `ActiveCartBanner` together in one coordinated change.

**Neutral**
- Future floor work types (e.g., open receiving sessions) can extend the discriminated union without breaking existing variants.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5, §6
- Related ADR: [[../../../../adr/0002-modular-domain-monolith-and-biome-layer-boundaries]]
