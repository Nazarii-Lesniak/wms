---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-29"
feature_size: "L"
ticket: "roadmap-step-13"
---

# 0003 — Drop warehouses.timezone column and standardize all seven operational modules to UTC

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Nazarii Lesniak (Owner / Tech Lead), Antigravity Architect

## Context

`warehouses.timezone` (`VARCHAR(64) NOT NULL DEFAULT 'Europe/Kyiv'`) currently adds unused configuration clutter in Warehouse Onboarding and Warehouse Settings while threading through seven operational modules (`warehouses`, `inbound`, `inventory`, `outbound`, `audit`, `analytics`, `sandbox`) to evaluate calendar-day boundaries and `YYYY-MM-DD` batch-expiry stock-safety cutoffs. The owner requested complete removal of per-warehouse timezone configuration across UI, domain logic, and persistence (`spec.md` `AC-07`, `AC-08`).

## Decision drivers

- `100%` transactional `up -> down -> up` migration round-trip pass rate with `0` orphaned timezone references (`spec.md` §6).
- Deterministic calendar-day analytics and `YYYY-MM-DD` batch-expiry stock-safety cutoffs across all seven operational modules (`AC-08`).
- Clean domain DTOs and SQL queries without dead per-warehouse configuration baggage (`spec.md` §3 Non-goals).

## Considered options

1. **Drop `warehouses.timezone` via paired SQL migration (`0054_drop_warehouses_timezone.{up,down}.sql`) and standardize all 7 modules to `UTC` with shared UTC date helpers** — Remove the column from PostgreSQL and Drizzle schema (`.down.sql` restores `VARCHAR(64) NOT NULL DEFAULT 'UTC'`), delete timezone fields from onboarding/settings/DTOs, replace `AT TIME ZONE ${timezone}` and local-date helpers with deterministic UTC helpers, display a UTC badge on daily analytics and expiry views, and keep general event timestamps formatted in browser-local time.
2. **Drop `warehouses.timezone` and hardcode `'Europe/Kyiv'` across all 7 modules** — Remove the column and UI clutter while keeping Kyiv local midnight boundaries for daily analytics and batch-expiry checks.

## Decision outcome

**Chosen:** Option 1. Dropping `warehouses.timezone` and standardizing all seven modules to deterministic UTC eliminates dead schema/DTO baggage completely, avoids DST seasonal shifts in bilingual/international evaluation, and ensures uniform calendar-day and batch-expiry semantics across every module.

## Consequences

**Positive**
- Zero remaining per-warehouse timezone inputs, DTO fields, SQL `AT TIME ZONE` parameters, or dead columns.
- Eliminates DST edge cases in daily analytics bucketing and `YYYY-MM-DD` expiry checks.
- Simplifies onboarding, Warehouse Settings, and `Sandbox Reset` copy in both `uk` and `en`.

**Negative**
- Dropping the column irreversibly discards any custom per-warehouse timezone values stored prior to migration; `.down.sql` restores a static `'UTC'` default.
- Calendar-day analytics and batch-expiry midnight cutoffs shift by 2–3 hours relative to `Europe/Kyiv` (explicitly accepted by the owner in `idea-brief.md` Q7).
- Requires updating ~50 existing unit and integration test fixtures that previously passed a `timezone` field.

**Neutral**
- PostgreSQL `TIMESTAMPTZ` instant columns (`timestamp(..., { withTimezone: true })`) remain untouched across all tables; only the `warehouses.timezone` configuration column is removed.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0001-co-locate-backend-and-web-frontend-in-nextjs-monolith]]
