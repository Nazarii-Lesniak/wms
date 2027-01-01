---
status: Accepted
owner: "Architect / Tech Lead"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2027-01-01"
feature_size: "L"
ticket: "roadmap-step-14"
---

# 0003 — Format browser-local timestamps in a hydration-safe client primitive

- **Status:** Accepted
- **Date:** 2027-01-01
- **Deciders:** Architect, Nazarii Lesniak

## Context

Per Step 13 (`ui-ux-overhaul-and-guide`), `warehouses.timezone` was retired from PostgreSQL so all server and database timestamps remain `UTC`. However, users expect operational timestamps in their local browser timezone (e.g., `Europe/Kyiv` in Ukraine) formatted cleanly across two lines (`dd.mm.yyyy` above `HH:mm`) with the exact ISO/UTC timestamp only in a hover tooltip, without causing React hydration mismatches when Vercel renders SSR HTML in `UTC`.

## Decision drivers

- Browser-local two-line timestamp rendering (`dd.mm.yyyy` + `HH:mm`) with `UTC` tooltip and zero `UTC` header badges (`spec.md` §5 AC-01).
- Zero layout shift (`CLS ≤ 0.1`) and zero React hydration errors on Vercel UTC SSR (`spec.md` §6 NFR).
- Non-goal: do not restore `warehouses.timezone` or server-side timezone storage (`spec.md` §3).

## Considered options

1. **Create a shared hydration-safe `<LocalTimestamp />` client primitive in `src/shared/ui/`** — Renders fixed-width two-line markup with `suppressHydrationWarning` (or post-mount `Intl.DateTimeFormat` in browser local timezone) and attaches the exact ISO/UTC string to `title`, keeping server/DB purely `UTC`.
2. **Store the browser's IANA timezone in a cookie via a client script and format timestamps on the server** — Re-introduces server-side timezone plumbing, breaks first-visit SSR before the cookie is set, and increases cache/vary complexity.

## Decision outcome

**Chosen:** Option 1. A single `<LocalTimestamp />` primitive in `src/shared/ui/` eliminates React hydration mismatches on Vercel UTC SSR, guarantees uniform `dd.mm.yyyy` / `HH:mm` formatting across all modules (including Step 15), and keeps server logic strictly `UTC`.

## Consequences

**Positive**
- Single reusable primitive prevents per-module date-formatting drift across Steps 14 and 15.
- Zero server/cookie state and zero DB schema impact.

**Negative**
- Brief pre-hydration server HTML renders the UTC date/time before client mount updates it in-place (mitigated by fixed `tabular-nums` width so `CLS = 0`).

**Neutral**
- Unit tests can inject a fixed `timeZone` prop or mock `Intl.DateTimeFormat` for deterministic assertions.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5, §8
- Related ADR: [[../../../../adr/0001-core-web-stack-biome-and-zero-budget-infra]]
