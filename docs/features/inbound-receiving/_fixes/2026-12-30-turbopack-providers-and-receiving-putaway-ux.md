---
slug: inbound-receiving
date: 2026-12-30
triage: regression
acs: [AC-03, AC-10, AC-14]
commit: acf1546, 79b9263
recurrence_of: none
---

# Fix: Turbopack cross-module provider split, receiving putaway feedback, and putaway capacity errorReason

## Symptom

1. In a Next.js 16 + Turbopack production build (`pnpm build && pnpm start`), confirming a `good` receipt batch on an `In Receiving` ASN succeeded without spawning a `warehouse_tasks` putaway row, leaving stock stranded in `Receiving` and invisible to Pickers.
2. On dock receiving (`dock-receiving-client.tsx`), `spawnedTaskId` and `needsTargetBin` returned by `confirmReceiptBatchAction` were ignored, giving no link to the spawned task or warning when auto-suggestion fell back to `Needs Target Bin` (including when `SKU_WEIGHT_REQUIRED_FOR_BIN` excluded weight-limited storage bins).
3. On putaway execution (`putaway-execution-client.tsx`), `errorReason` was discarded, showing only a generic `CONFLICT` message instead of localized capacity reasons (`SKU_WEIGHT_REQUIRED_FOR_BIN`, `BIN_WEIGHT_CAPACITY_EXCEEDED`, `BIN_DIMENSION_CAPACITY_EXCEEDED`).

Scope: all users running production builds (`pnpm build && pnpm start`).

## Root cause

All 12 cross-module providers/loggers and registration flags were stored in module-level `let` variables across 8 module `service.ts` files (`analytics`, `catalog`, `inbound`, `inventory`, `outbound`, `tasks`, `topology`, `warehouses`) and `src/instrumentation.ts`. In Turbopack production builds, `server/instrumentation.js` executes under `server/chunks/[turbopack]_runtime.js` while SSR pages and Server Actions execute under `server/chunks/ssr/[turbopack]_runtime.js`, each with an isolated `moduleCache = new Map()`. Additionally, Turbopack tree-shook exported setters in chunks that never read the module-local `let` variable into empty `function(a){}` stubs. Integration tests called `registerWorkspaceCrossModuleProviders()` in-process and bypassed Turbopack chunk splitting.

The fix introduces a shared `globalThis[Symbol.for("wms.crossModuleProviders.v1")]` registry (`src/shared/runtime/provider-registry.ts`) used by all 8 module services and `src/instrumentation.ts`, adds strict non-test runtime guards against silent `noop` execution for critical mutation providers, surfaces `spawnedTaskId` / `needsTargetBin` in `dock-receiving-client.tsx`, and maps `errorReason` to localized `inventory.errors.*` messages in `putaway-execution-client.tsx` and `dock-receiving-client.tsx`.

## The pinning test

- Unit test in `src/instrumentation.test.ts` (`persists all 12 registered cross-module providers across isolated module caches (Turbopack SSR/runtime split)`) using `vi.resetModules()` to simulate isolated Turbopack runtime caches — failed before the fix with:
  > `AssertionError: expected { …(1) } not to be { …(1) } // Object.is equality` (`❯ src/instrumentation.test.ts:39:43`)
- Unit test in `src/modules/tasks/presentation/task-error-mapper.test.ts` pinning `SKU_WEIGHT_REQUIRED_FOR_BIN`, `BIN_WEIGHT_CAPACITY_EXCEEDED`, and `BIN_DIMENSION_CAPACITY_EXCEEDED` resolution.
- Production build verification against freshly compiled `.next/server/instrumentation.js` confirming all 14 keys (12 providers/loggers + 2 registration flags) populate `globalThis[Symbol.for("wms.crossModuleProviders.v1")]`, plus new Playwright E2E spec `tests/e2e/production-cross-module-flow.spec.ts` (with `PLAYWRIGHT_FRESH_SERVER=1` support in `playwright.config.ts`).

## Spec patch

none — spec was right; `AC-03`, `AC-10`, and `AC-14` re-verified. Owner confirmed keeping the strict `SKU_WEIGHT_REQUIRED_FOR_BIN` capacity invariant and surfacing the exact localized reason in UI.

## Follow-ups

- Run `PLAYWRIGHT_FRESH_SERVER=1 pnpm test:e2e tests/e2e/production-cross-module-flow.spec.ts --project=desktop-chromium` in CI or locally with PostgreSQL running on port `5433` to exercise the full browser chain end-to-end.
