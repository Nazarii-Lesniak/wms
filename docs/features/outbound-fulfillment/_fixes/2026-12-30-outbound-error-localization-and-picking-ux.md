---
slug: outbound-fulfillment
date: 2026-12-30
triage: regression
acs: [AC-02, AC-04, AC-06, AC-14]
commit: 3ee16dd
recurrence_of: none
---

# Fix: outbound task lifecycle provider in Turbopack, localized outbound errors, and picking terminal UX

## Symptom

1. In a Next.js 16 + Turbopack production build (`pnpm build && pnpm start`), claiming a `pick` task left the `Outbound Order` in `allocated` instead of transitioning it to `in_picking`, causing the picking terminal to fail with raw English `Order must be 'in_picking' with no active hold (current: 'allocated', hold: 'none').`.
2. Six outbound client components rendered raw server `result.errorMessage` strings directly in the UI, leaking English status text and internal SKU UUIDs (e.g. `Insufficient eligible stock for SKU <uuid>: ...`).
3. In `picking-terminal.tsx`, both `BarcodeScanInput` buttons reused `confirmPick` as `scanLabel`, stop rows lacked a text separator between bin address and SKU code, and bin scan options concatenated bin address with SKU code.

Scope: all users on outbound allocation, picking, checking, packing, shipping, and supervisor hold screens.

## Root cause

`src/modules/tasks/service.ts` stored `outboundTaskLifecycleProvider` in a module-local `let` variable that remained `undefined` in Turbopack SSR/Server Action chunks because `src/instrumentation.ts` executed in a separate Turbopack runtime `moduleCache`. In `src/modules/tasks/application/outbound-tasks.ts:109-116`, `if (... && ports.outboundLifecycle)` silently skipped `onPickTaskClaimedInTx`. Outbound Server Actions (`src/modules/outbound/presentation/actions.ts`) did not forward structured shortfall details, and the 6 outbound presentation components passed raw `result.errorMessage` to error banners.

The fix moves `tasks:outboundTaskLifecycleProvider` to the shared `globalThis` registry (`src/shared/runtime/provider-registry.ts`) with a strict non-test runtime guard, adds `nonStorageAvailableQuantity` to `selectFefoFifoSlices` (`src/modules/inventory/domain/fefo-fifo-selector.ts`), forwards structured `errorDetails` in outbound actions, introduces `mapOutboundActionError` across all 6 outbound client components with localized `uk`/`en` messages (including a non-storage putaway hint), and fixes `picking-terminal.tsx` scan labels, stop text separator, and bin scan option labels.

## The pinning test

- Unit test in `src/instrumentation.test.ts` (`persists all 12 registered cross-module providers across isolated module caches (Turbopack SSR/runtime split)`) verifying `buildDefaultTasksPorts().outboundLifecycle` survives `vi.resetModules()`.
- Unit test in `src/modules/outbound/presentation/outbound-error-mapper.test.ts` pinning localized `INSUFFICIENT_STOCK` formatting with `nonStorageAvailableQuantity` hint and zero UUID leakage.
- Unit test in `src/modules/inventory/domain/fefo-fifo-selector.test.ts` pinning `nonStorageAvailableQuantity` reporting when `good` stock sits in `receiving`.

## Spec patch

none — spec was right; `AC-02`, `AC-04`, `AC-06`, and `AC-14` re-verified.

## Follow-ups

- Consider adding localized `errorReason` handling for any future outbound hold sub-reasons in `mapOutboundActionError`.
