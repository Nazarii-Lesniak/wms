# Epic — locale-domains-copy-audit

> **Spec:** [spec.md](../spec.md) · **Brief:** [idea-brief.md](../idea-brief.md) · **Design:** N/A (owner-waived on `quick` route — zero schema, API, or module-boundary changes; `target_surfaces: [web-frontend]`) · **Data model:** N/A · **API:** N/A · **Repo ADRs:** [docs/adr/](../../../adr/) · **Design canon:** [design-system.md](../../design-system.md)

## Goal

Split the monolithic `messages/en.json` and `messages/uk.json` catalogs into 12 paired domain-scoped catalogs per language loaded through one shared `src/shared/i18n/` loader, rewrite all bilingual UI copy into clear, natural SaaS and canonical WMS terminology, remove redundant decorative status badges on public/upgrade surfaces, align `CONTEXT.md` with canonical UK/EN UI display labels, and bring all unit and Playwright E2E tests into 100% compliance.

## Scope

- **In:** `src/shared/i18n/` shared domain loader and parity tests, `messages/{en,uk}/<domain>.json` (12 domain files per locale), 3 public/dialog UI components removing decorative `StatusBadge` usage (`features/page.tsx`, `pricing/page.tsx`, `simulated-upgrade-dialog.tsx`), root `CONTEXT.md` glossary, and all 31 locale-reading unit tests + Playwright E2E specs (`tests/e2e/`).
- **Out:** Database schemas, migrations, API contracts, URL routes, business logic, internal code/enum identifiers, renaming runtime `next-intl` namespace keys across components, removing functional operational badges, adding real payment flows, or editing historical `docs/idea-brief.md` / prior feature specs (`spec.md §3`).

## Task map

```mermaid
flowchart LR
    T1["T1 wiring: split locales & loader"] --> T2["T2 ui: public copy & badges"]
    T1 --> T3["T3 ui: workspace domain copy"]
    T4["T4 docs: align CONTEXT.md"] --> T5["T5 tests: sync assertions & verify"]
    T2 --> T5
    T3 --> T5
```

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | Split monolithic locale catalogs into 12 domain files and add shared i18n loader | wiring | — | Shared loader merges 12 domain files with duplicate-namespace guard; 31 tests + `request.ts` migrated; parity & placeholder tests green; monolithic JSONs deleted. |
| T2 | Remove decorative public/dialog badges and rewrite public bilingual copy | ui | T1 | Decorative `StatusBadge` elements removed on `/features`, `/pricing`, and `SimulatedUpgradeDialog`; `public.json` rewritten cleanly in `uk` & `en` with audit redaction fixed; unit tests green. |
| T3 | Audit and rewrite workspace domain locale catalogs with canonical WMS terms | ui | T1 | Remaining 11 domain catalogs rewritten in `uk` & `en` using locked canonical terms (including «Поставка» without `(ASN)` in UK UI), unused `app.status` removed, `commandPalette` aliases synced; parity tests green. |
| T4 | Align root CONTEXT.md glossary with canonical UK and EN display labels | docs | — | UI-facing glossary terms in `CONTEXT.md` carry canonical UK + EN display labels with historical technical names in parentheses; historical `docs/idea-brief.md` untouched. |
| T5 | Sync text-coupled unit and Playwright E2E tests and run full verification | tests | T2, T3, T4 | All unit and Playwright E2E exact-copy assertions updated; `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm build`, and `pnpm test:e2e` pass 100%. |

## Risks / Hard rules

- **100% bilingual key, placeholder, and namespace parity (`spec.md §6`):** Zero missing/extra keys, zero interpolation placeholder mismatches, zero duplicate top-level namespaces across the 12 domain catalogs.
- **No runtime namespace key renames (`spec.md §3`):** Merged object returned by the shared loader preserves all existing top-level `next-intl` namespace keys so UI `t(...)` bindings stay intact.
- **Zero-cost simulated upgrade honesty (`spec.md §5 AC-07`, `§6.1`):** `SimulatedUpgradeDialog` collects zero payment/card inputs, discloses plainly in human language that billing is not connected, and never alters real Free-tier quotas.
- **RBAC & Auditor secrecy preserved (`spec.md §5 AC-09`, `§6.1`):** `commandPalette` remains static in-memory role-filtered navigation; `Inventory Auditor` blind-count redaction remains strictly enforced.
- **Engineering contract (`AGENTS.md`):** TypeScript 7 (`strict: true`, `noUncheckedIndexedAccess: true`), Biome 2 only, non-abbreviated identifiers, zero new runtime dependencies, `CLS <= 0.1`.
