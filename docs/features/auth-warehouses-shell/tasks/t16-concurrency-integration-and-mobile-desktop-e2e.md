---
id: T16
title: "Add PostgreSQL 18 concurrency/security integration tests and desktop + 360px mobile Playwright E2E suite"
layer: "tests"
deps: ["T12", "T13", "T14", "T15"]
blocks: []
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13", "AC-14"]
files_hint:
  - "src/modules/auth/auth.integration.test.ts"
  - "src/modules/warehouses/warehouses.integration.test.ts"
  - "tests/e2e/auth-warehouses-shell.spec.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T16 — Add PostgreSQL 18 concurrency/security integration tests and desktop + 360px mobile Playwright E2E suite

## Place in the sequence

- **Blocked by:** T12 — Auth route handler, `src/proxy.ts`, and `SCR-01`/`SCR-02`/`SCR-09`, T13 — `SCR-03`/`SCR-04`/`SCR-10`, T14 — `SCR-05`/`SCR-06`, T15 — `SCR-07`/`SCR-08` · **Blocks:** none · **Wave:** 6 (final verification gate across all 14 ACs and 3 quality goals).
- **Lane:** own lane.

## Why (user story)

> **As an** Account Holder
> **I want** an adaptive bilingual workspace shell with a collapsible and resizable click-accordion sidebar on desktop, a full navigation drawer on mobile, Light and Dark themes, `uk` and `en` language switching, bottom-left account controls (profile, logout, plan limits link), and layout-matched loading skeletons
> **So that** every operational and administrative control works identically on a phone and a desktop screen.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task adds the real PostgreSQL 18 concurrency & security integration suite (proving 0 quota overcommits, 0 duplicate invite redemptions, bidirectional collision isolation, and rate limits) and the Playwright desktop + 360 px mobile E2E suite verifying all 10 screens (`SCR-01`–`SCR-10`) in both `uk` and `en` with `0 px` horizontal overflow.

## Inlined context

> **QG-1. Tenant, quota & identity integrity:** Concurrent requests prove `0 quota overcommits` (`≤ 1` owned `Custom Warehouse`, `≤ 5` `Seat`s including unexpired `Pending Invitation`s), `0 duplicate invitation redemptions`, `0` cross-tenant leaks, `0` unverified-email external sign-in merge incidents, and exact rate-limit enforcement (`≤ 10 / 15m` IP+identifier, `≤ 50 / 15m` IP, `≤ 10 / 15m` signup, `≤ 10 / 1m` direct-add).
> **QG-3. Mobile & desktop bilingual layout parity:** Every screen in `SCR-01`–`SCR-10` achieves `0 px horizontal overflow at 360 px viewport in both uk and en`, `CLS <= 0.1 on shell load`, 100% click/tap parity, and `0` untranslated copy keys.
>
> — `sad.md §10, QG-1 & QG-3, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Use synthetic `example.test` emails only in tests; never inspect `response.statusText` (Node.js 26 HTTP/2 returns empty `statusText` — assert numeric `response.status`).
>
> — `data-model.md §Test fixtures & AGENTS.md, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [screens.md](../screens.md)) and follow it. Do not guess.

## Data delta

No DB changes (tests run against ephemeral PostgreSQL 18 test database).

## API contract

Exercises all 23 operations across Server Actions and `/api/auth/[...all]` end-to-end.

— `contracts/openapi.yaml, all 23 operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01..AC-14 — full-feature verification

> **Given** a `Custom Warehouse` on the Free tier where active members plus unexpired `Pending Invitation`s already equal 5 `Seat`s
> **When** a `System Administrator` attempts to create another `Pending Invitation` or directly add another `Account Holder`, or when anyone attempts to redeem an expired, revoked, or already-used invitation link
> **Then** the system enforces the 5-`Seat` Free quota and single-use invitation invariant by blocking the action and explaining plainly that the 5-`Seat` limit is reached or that the invitation link is no longer valid.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

> **Given** an authenticated member viewing a `Custom Warehouse`
> **When** the read-only active-work state contract reports an in-progress task or a non-empty virtual cart belonging to that member in the current warehouse whose owning operational role differs from the member's currently selected role in the `Role Switcher`
> **Then** the workspace shell displays a persistent, non-overlapping `Active Task/Cart Banner` warning the member about the active work with an interactive switch-back and resume action supplied by the contract until the work is resumed or cleared, and hides the banner whenever the member is viewing the owning role or when the active-work provider reports empty state.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Write `src/modules/auth/auth.integration.test.ts` testing bidirectional unverified-email vs. Google collision (`AC-03`), case-insensitive sign-in, and all 3 auth rate-limit buckets against PostgreSQL 18
- [ ] Write `src/modules/warehouses/warehouses.integration.test.ts` using `Promise.all` concurrency races: 5 parallel owned-warehouse creates (assert exactly 1 succeeds), 5 parallel seat/invite creates at 4/5 (assert exactly 1 succeeds), 5 parallel redemptions of 1 invite token (assert exactly 1 succeeds), plus `already_member` non-consumption, active-role clamping, owner/last-admin guards, `Danger Zone` cascade delete, and `Leave Warehouse`
- [ ] Write `tests/e2e/auth-warehouses-shell.spec.ts` covering sign-up/sign-in, onboarding, invite redemption, staff & role switching, `Active Task/Cart Banner` (via test double), `Danger Zone`, `Leave Warehouse`, Light/Dark theme, `uk`/`en` switch, and `document.documentElement.scrollWidth <= window.innerWidth` (`0 px` horizontal overflow) at `360 px` mobile + desktop viewports

## Edge cases

| Case | Behaviour |
|---|---|
| 5 concurrent `createCustomWarehouse` calls by same Free user | Exactly 1 returns `201`; 4 return `QUOTA_EXCEEDED` |
| 5 concurrent `redeemPendingInvitation` calls with same token by 5 distinct users | Exactly 1 returns `200`; 4 return `NOT_FOUND` (`warehouses.invitation_invalid`) |
| `360 px` mobile viewport in `uk` (longer Ukrainian strings) on `SCR-01`–`SCR-10` | `scrollWidth <= innerWidth` (`0 px` overflow) on every screen |

## Definition of Done

- [ ] `pnpm test:integration` passes all concurrency, quota, collision, and rate-limit tests against PostgreSQL 18
- [ ] `pnpm test:e2e` passes all desktop and `360 px` mobile flows in both `uk` and `en` with `0 px` horizontal overflow
- [ ] `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, and `pnpm build` all pass green
