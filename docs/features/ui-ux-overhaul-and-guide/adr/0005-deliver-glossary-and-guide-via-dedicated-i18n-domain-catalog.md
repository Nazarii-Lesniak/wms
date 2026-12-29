---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-29"
feature_size: "L"
ticket: "roadmap-step-13"
---

# 0005 — Deliver WMS Glossary and role-scoped System Guide from a dedicated guide next-intl domain catalog

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Nazarii Lesniak (Owner / Tech Lead), Antigravity Architect

## Context

`ui-ux-overhaul-and-guide` introduces two in-app bilingual (`uk` / `en`) onboarding screens under Administration: a searchable two-column `WMS Glossary` (`Довідник` / `Glossary`, accessible to all nine operational roles) and a role-filtered A-to-Z `System Guide` (`Посібник` / `Guide`, full manual for active `System Administrator`, `Warehouse Manager / Supervisor`, and `WMS Operator / Dispatcher`; role-specific chapters for each of the six floor roles). The repository currently splits translations into 12 domain-scoped JSON files (`messages/{uk,en}/*.json`) validated for 100% key and placeholder parity by `src/shared/i18n/messages-parity.test.ts`.

## Decision drivers

- Client-side `WMS Glossary` search latency `<= 50 ms` per keystroke with `0` extra network or database queries (`spec.md` §6, `AC-13`).
- `100%` key and interpolation placeholder parity across `uk` and `en` enforced automatically in CI (`spec.md` §6, `AC-14`).
- Dynamic server-side role filtering on `System Guide` without leaking unrelated role workflows or `Inventory Auditor` blind-count secrets (`spec.md` §6.1, `AC-15`, `AC-16`).
- Zero external CMS or additional hosting infrastructure (`spec.md` §3 Non-goals, `$0/month` ceiling).

## Considered options

1. **Add a 13th `next-intl` domain catalog `messages/{uk,en}/guide.json` registered in `LOCALE_DOMAINS` + `load-messages.ts` with typed role-visibility metadata and in-memory client search** — Structured glossary terms (with canonical English acronyms indexed for bilingual search) and role-tagged guide chapters live in `guide.json`, verified automatically by `messages-parity.test.ts`; Server Components filter guide chapters by `activeRole` before rendering, and the glossary filters in memory.
2. **Append all Glossary terms and Guide chapters to existing `messages/{uk,en}/workspace.json`** — Avoid changing `LOCALE_DOMAINS` (12 files), at the cost of bloating the workspace catalog loaded on every operational page.
3. **Store Glossary and Guide as standalone Markdown files parsed at build/request time** — Author prose in `.md` files with a Markdown parser, requiring new parser dependencies and bespoke parity/role-filtering verification outside `messages-parity.test.ts`.

## Decision outcome

**Chosen:** Option 1. A dedicated `messages/{uk,en}/guide.json` domain catalog isolates documentation payload size from operational screens, plugs directly into `messages-parity.test.ts` for automatic `100%` `uk`/`en` key and placeholder enforcement, requires zero new dependencies or database queries, and supports sub-50 ms client-side glossary filtering alongside server-enforced active-role guide scoping.

## Consequences

**Positive**
- CI immediately fails with exact domain and key names if any `uk`/`en` glossary term or guide section drifts (`AC-14`).
- `0` database queries on glossary search or guide navigation; `<= 50 ms` client-side filtering.
- `workspace.json` stays lean and focused on shell/settings strings.

**Negative**
- Updating documentation copy requires a normal code commit/deploy (acceptable per `spec.md` §3 Non-goals).
- Requires updating `LOCALE_DOMAINS` in `src/shared/i18n/load-messages.ts` and its unit test expectations from 12 to 13 domain files.

**Neutral**
- Role-to-chapter visibility mapping stays typed in TypeScript (`domain/`) referencing `guide.json` chapter IDs so every one of the 9 canonical roles is exhaustively verified at compile time and in unit tests.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0001-co-locate-backend-and-web-frontend-in-nextjs-monolith]]
