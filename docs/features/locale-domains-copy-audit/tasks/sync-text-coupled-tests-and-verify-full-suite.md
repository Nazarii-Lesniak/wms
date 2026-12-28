---
id: T5
title: "Sync text-coupled unit and Playwright E2E tests and run full verification"
layer: "tests"
deps: ["T2", "T3", "T4"]
blocks: []
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10"]
files_hint: [
  "src/shared/i18n/messages.test.ts",
  "src/shared/i18n/messages-parity.test.ts",
  "src/shared/ui/public-header.test.ts",
  "tests/e2e/landing-pricing-brand.spec.ts",
  "tests/e2e/smoke.spec.ts",
  "tests/e2e/"
]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Sync text-coupled unit and Playwright E2E tests and run full verification

## Place in the sequence

- **Blocked by:** T2 (public copy & badges), T3 (workspace domain copy), T4 (align `CONTEXT.md`) · **Blocks:** none · **Wave:** 3 (final verification wave).
- **Lane:** own lane (converges all upstream edits into a 100% green unit, build, and E2E verification gate).

## Why (user story)

> **As a** Public Visitor or Account Holder
> **I want** every public and workspace surface backed by domain-scoped bilingual catalogs to render complete, structurally aligned Ukrainian and English text with intact dynamic values and glossary-aligned terminology
> **So that** switching languages never shows missing keys, broken placeholders, or contradictory terms across any module.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task updates all exact-copy assertions across unit and Playwright E2E test suites to match the rewritten bilingual copy, removed decorative badges, and updated command-palette search aliases, then verifies the entire build, lint, typecheck, unit, and E2E gate.

## Inlined context

> **Hard rule:** Automated build, lint, typecheck & test pass rate: `100%` (0 lint/type errors, 100% pass rate across existing unit and E2E suites). `0` new runtime dependencies; `CLS <= 0.1` preserved.
>
> — `spec.md §6, Non-functional requirements, abridged` · full text: [spec.md](../spec.md)

> **Hard rule:** `Inventory Auditor` redaction remains intact after copy and alias updates, never revealing expected stock balances or variance hints. `SimulatedUpgradeDialog` collects zero payment or card inputs and discloses plainly in human language that billing is not connected.
>
> — `spec.md §6.1, Abuse cases, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) in full and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01, AC-07 — public pages & simulated upgrade dialog

> **Given** a `Public Visitor` or `Account Holder` opens the public landing page, the product overview page, or the pricing page in Ukrainian or English
> **When** the page finishes rendering
> **Then** all visible copy reads in natural product language without internal engineering jargon, without Ukrainian anglicisms, with the blind-count redaction description accurately explaining that expected stock balances are hidden from auditors rather than edited, and without the redundant decorative status badges on the product overview exclusions section or the Paid plan card (while preserving the current Free-plan badge and all interactive navigation controls).
>
> — `spec.md §5, AC-01, abridged` · full text: [spec.md](../spec.md)

### AC-09 — authorization

> **Given** an `Account Holder` holds a restricted role (such as `Picker / Storekeeper` or `Inventory Auditor`) in a `Custom Warehouse`
> **When** the actor opens workspace navigation, operational overview, or the command palette and searches using updated Ukrainian or English canonical terms (such as «Контрагенти», «Коригування залишків», or «Журнал руху товарів»)
> **Then** the system continues to hide unauthorized screens and redact expected stock balances and variance hints for `Inventory Auditor`, ensuring that copy and search-alias updates never expose restricted destinations or blind-count secrets.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — cross-context

> **Given** canonical Ukrainian and English display labels are locked across all twelve domain catalogs and decorative badges are removed from public surfaces
> **When** the project glossary, workspace command-palette aliases, and all automated verification suites run together
> **Then** every glossary entry reflects the canonical Ukrainian and English display labels (retaining historical technical names in parentheses for backward readability of prior specs), every automated test loads translations through the shared domain loader, and all text-coupled unit and end-to-end assertions pass against the updated copy with zero stale-term failures.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Run `pnpm test:unit` and update every unit test asserting exact pre-rewrite strings (including `src/shared/i18n/messages.test.ts`, `src/shared/ui/public-header.test.ts`, and module presentation tests) to match the locked canonical copy and removed decorative badges.
- [ ] Update `tests/e2e/landing-pricing-brand.spec.ts` and any other text-coupled specs in `tests/e2e/` (`smoke.spec.ts`, `auth-warehouses-shell.spec.ts`, `sandbox-dashboards.spec.ts`, `cycle-counts-audit.spec.ts`, etc.) to assert the updated copy, absence of decorative badges on `/features`, `/pricing` (Paid card), and `SimulatedUpgradeDialog`, presence of `freeCurrentBadge`, updated `CommandPalette` canonical search queries, and preserved `Inventory Auditor` redaction.
- [ ] Run full verification gate: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm build`, and `pnpm test:e2e`.

## Edge cases

| Case | Behaviour |
|---|---|
| E2E test asserts removed decorative badge text (e.g. «Концепт / Скоро (симуляція)») | Replaced with assertion that the decorative badge is absent while plain demo-preview disclosure text and zero payment inputs are present. |
| Unit test hardcodes old Ukrainian role/error string (e.g. `messages.test.ts` or module presentation tests) | Updated to match the owner-approved canonical string from the rewritten domain catalog. |
| `Inventory Auditor` searches «Журнал руху товарів» or «Коригування залишків» in `CommandPalette` | E2E / unit assertion confirms unauthorized routes stay hidden and blind-count expected quantities remain redacted. |

## Definition of Done

- [ ] `pnpm typecheck` passes with 0 errors.
- [ ] `pnpm lint` passes with 0 errors.
- [ ] `pnpm test:unit` passes 100% across all unit test suites.
- [ ] `pnpm build` succeeds cleanly with 0 new runtime dependencies.
- [ ] `pnpm test:e2e` passes 100% across desktop and mobile projects (or reports any environment-specific DB/server prerequisite clearly).
