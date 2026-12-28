---
slug: _scaffold
date: 2026-12-28
triage: no-spec
acs: []
commit: 87afa7b
recurrence_of: none
---

# Fix: CI workflow missing Playwright E2E smoke & route-render job

## Symptom

Running GitHub Actions CI (`.github/workflows/ci.yml`) on pull requests targeting `main`, expected RSC runtime crashes (such as invoking a `"use client"` export from a Server Component) to fail CI before merge, got a green CI run because `.github/workflows/ci.yml` only executed `typecheck`, `lint`, `test:unit`, migrations, `test:integration`, and `next build` without starting the built Next.js server or executing Playwright route-render E2E checks.

Scope: all PRs and pushes to `main` since `_scaffold` task `S4` introduced `.github/workflows/ci.yml`.

## Root cause

Task `S4` in `docs/features/_scaffold/tasks.json` configured `.github/workflows/ci.yml` with a single `verify` job (`typecheck`, `lint`, `test:unit`, migration round-trip, `test:integration`, `next build`). Because `tsc --noEmit`, Vitest unit tests, and `next build` do not enforce the React Server Components client-reference boundary at runtime, an RSC server-to-client invocation crash (see `docs/features/auth-warehouses-shell/_fixes/2026-12-28-rsc-client-search-params.md`) could pass CI undetected.

## The pinning test

- **Test:** `src/ci-workflow.test.ts` (unit) — `GitHub Actions CI workflow > defines a Playwright E2E smoke job against postgres:18-alpine with BETTER_AUTH_SECRET, build, and route-render checks`
- **RED proof (before fix):**
  ```text
  FAIL   unit  src/ci-workflow.test.ts > GitHub Actions CI workflow > defines a Playwright E2E smoke job against postgres:18-alpine with BETTER_AUTH_SECRET, build, and route-render checks
  AssertionError: expected '' not to be '' // Object.is equality
   ❯ src/ci-workflow.test.ts:27:29
  ```
- **GREEN + local runtime verification (after fix):**
  - `pnpm exec vitest run --project unit src/ci-workflow.test.ts` — `1 passed`
  - `pnpm typecheck` — `0` errors; `pnpm lint` (`biome check .`, 672 files) — `0` errors
  - Local Playwright E2E (`BETTER_AUTH_SECRET=ci-e2e-smoke-better-auth-secret-32chars-min`, `NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100`, `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3100`, live PostgreSQL 18 + `next start`): `pnpm exec playwright test tests/e2e/smoke.spec.ts tests/e2e/workspace-route-render.spec.ts` — `6 passed (35.7s)` across `desktop-chromium` and `mobile-chromium`.

## Spec patch

no spec to patch — `_scaffold` owns `.github/workflows/ci.yml` (task `S4` in `docs/features/_scaffold/tasks.json`) and has no `spec.md`; the related RSC runtime regression is already documented under `docs/features/auth-warehouses-shell/_fixes/2026-12-28-rsc-client-search-params.md`.

## Follow-ups

- Consider caching Playwright Chromium binaries (`~/.cache/ms-playwright`) in `.github/workflows/ci.yml` if CI E2E job duration becomes a bottleneck.
