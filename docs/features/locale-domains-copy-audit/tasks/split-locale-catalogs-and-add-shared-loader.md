---
id: T1
title: "Split monolithic locale catalogs into 12 domain files and add shared i18n loader"
layer: "wiring"
deps: []
blocks: ["T2", "T3"]
acs: ["AC-05", "AC-06", "AC-08"]
files_hint: [
  "src/shared/i18n/load-messages.ts",
  "src/shared/i18n/request.ts",
  "src/shared/i18n/messages-parity.test.ts",
  "src/shared/i18n/messages.test.ts",
  "messages/en/",
  "messages/uk/",
  "messages/en.json",
  "messages/uk.json"
]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Split monolithic locale catalogs into 12 domain files and add shared i18n loader

## Place in the sequence

- **Blocked by:** none · **Blocks:** T2 (public copy & badges), T3 (workspace domain copy) · **Wave:** 1 (parallel with T4).
- **Lane:** own lane (establishes the 12-file domain catalog layout and shared loader before copy rewrites begin).

## Why (user story)

> **As a** Public Visitor or Account Holder
> **I want** every public and workspace surface backed by domain-scoped bilingual catalogs to render complete, structurally aligned Ukrainian and English text with intact dynamic values and glossary-aligned terminology
> **So that** switching languages never shows missing keys, broken placeholders, or contradictory terms across any module.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task establishes the 12-domain catalog structure (`messages/{en,uk}/<domain>.json`), the single shared loader with duplicate-namespace validation, and the upgraded parity test suite so all downstream copy edits and tests operate on modular catalogs.

## Inlined context

> The committed approach splits each language's monolithic catalog into twelve domain-scoped locale files loaded through a single shared localization loader (preserving all existing runtime translation namespace keys so screen bindings remain stable)
>
> — `spec.md §1, Committed approach, abridged` · full text: [spec.md](../spec.md)

> Split `messages/{en,uk}.json` into 12 domain files per locale (`common`, `public`, `auth`, `workspace`, `topology`, `catalog`, `inventory`, `inbound`, `outbound`, `tasks`, `audit`, `analytics`), merged via one shared loader in `src/shared/i18n/` so existing `t(...)` namespace keys remain unchanged across components.
>
> — `idea-brief.md §5, 12-file domain split, abridged` · full text: [idea-brief.md](../idea-brief.md)

> **Hard rule:** Bilingual key & placeholder parity: `100%` (0 missing/extra keys, 0 placeholder mismatches, 0 duplicate top-level namespaces across the 12 domain catalogs). `0` new runtime dependencies.
>
> — `spec.md §6, Non-functional requirements, abridged` · full text: [spec.md](../spec.md)

**12-domain namespace grouping map:**
1. `common.json`: `app`, `common`, `roles`, `notices`, `errors`, `recovery`, `labels`
2. `public.json`: `header`, `footer`, `landing`, `features`, `pricing`, `simulatedUpgrade`, `seo`
3. `auth.json`: `auth`, `invite`, `onboarding`, `account`
4. `workspace.json`: `shell`, `staff`, `warehouseSettings`, `warehouses`, `commandPalette`
5. `topology.json`: `topology`
6. `catalog.json`: `catalog`, `partners`
7. `inventory.json`: `inventory`
8. `inbound.json`: `inbound`
9. `outbound.json`: `outbound`
10. `tasks.json`: `tasks`
11. `audit.json`: `audit`
12. `analytics.json`: `sandbox`, `overview`, `analytics`

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) or [idea-brief.md](../idea-brief.md) in full and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-05 — happy path

> **Given** a `Public Visitor` or `Account Holder` switches the active interface language between Ukrainian and English on any public page, modal dialog, or workspace screen
> **When** the interface re-renders in the selected language
> **Then** every screen across all twelve functional domains (common, public, auth, workspace, topology, catalog, inventory, inbound, outbound, tasks, audit, and analytics) displays complete localized copy with intact dynamic values (such as counts, codes, dates, and warehouse names) and zero untranslated keys or missing fallback strings.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-06 — domain invariant

> **Given** the bilingual localization catalog is organized into twelve domain-scoped catalogs per language (common, public, auth, workspace, topology, catalog, inventory, inbound, outbound, tasks, audit, and analytics) loaded through one shared loader
> **When** automated parity verification runs across Ukrainian and English catalogs
> **Then** both languages contain identical domain files and identical leaf translation keys with zero duplicate top-level namespaces across domain files, identical dynamic interpolation placeholders on every paired string, zero obsolete monolithic catalog files remaining, and zero unused decorative status keys left behind.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — error

> **Given** a domain catalog introduces a missing translation key, an extra unmatched key, a mismatched dynamic placeholder between Ukrainian and English, or a duplicate top-level namespace across two domain files
> **When** automated catalog validation runs
> **Then** the validation fails immediately and reports the exact domain, key path, and mismatch reason in plain language so broken or asymmetric translations cannot ship; similarly, when an actor triggers any form validation or operational error in the interface, the displayed message explains the problem and next step in plain, jargon-free Ukrainian or English.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add `src/shared/i18n/load-messages.ts` exporting `LOCALE_DOMAINS` (the 12 canonical domain names), `loadLocaleMessages(locale)` (merges all 12 static imports for `next-intl` / Next.js bundling and throws a descriptive error on duplicate top-level namespaces), and a helper for inspecting per-domain catalogs in tests.
- [ ] Split `messages/en.json` and `messages/uk.json` into 12 paired JSON files under `messages/en/<domain>.json` and `messages/uk/<domain>.json` according to the 12-domain grouping map, preserving all existing leaf keys verbatim in this structural step.
- [ ] Delete obsolete monolithic `messages/en.json` and `messages/uk.json`.
- [ ] Update `src/shared/i18n/request.ts` to call `loadLocaleMessages(locale)`.
- [ ] Migrate all 31 test files that read `messages/{uk,en}.json` directly (across `src/app/`, `src/modules/*/presentation/`, `src/shared/i18n/`, `src/shared/labels/`, `src/shared/ui/`) to use `loadLocaleMessages(locale)`.
- [ ] Expand `src/shared/i18n/messages-parity.test.ts` and `src/shared/i18n/messages.test.ts` to verify: identical 12 domain file sets, zero duplicate top-level namespaces across domain files, 100% recursive leaf-key parity, identical ICU/interpolation `{placeholder}` sets on every paired string, non-empty strings, and absence of monolithic `messages/en.json` / `messages/uk.json` (plus unit tests for failure diagnostics on duplicate namespaces / mismatched placeholders).

## Edge cases

| Case | Behaviour |
|---|---|
| Duplicate top-level namespace across two domain JSON files | `loadLocaleMessages` throws immediately naming the duplicate namespace and conflicting domains; parity test fails. |
| Missing or extra key in one language's domain file | Parity test fails naming the exact domain and key path. |
| Mismatched dynamic placeholder (e.g. `{count}` in `en` vs `{total}` in `uk`) | Parity test fails naming the exact key path and expected vs. actual placeholder sets. |
| Monolithic `messages/en.json` or `messages/uk.json` left behind | Parity test fails asserting neither monolithic file exists. |

## Definition of Done

- [ ] `src/shared/i18n/messages-parity.test.ts`, `src/shared/i18n/messages.test.ts`, and all 31 migrated test files pass via `pnpm test:unit`.
- [ ] `messages/en/` and `messages/uk/` each contain the exact 12 domain JSON files and monolithic `messages/{en,uk}.json` are removed.
- [ ] Every Hard Rule inlined above still holds (zero new runtime dependencies, existing runtime namespace keys preserved).
- [ ] `pnpm typecheck` and `pnpm lint` pass with zero errors.
