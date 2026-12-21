---
id: T12
title: "Build Putaway Queue (SCR-07), Execution (SCR-08), and Reclaim Dialog (SCR-09)"
layer: "ui"
deps: ["T3", "T8", "T9"]
blocks: ["T13"]
acs: ["AC-06", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13", "AC-14"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/tasks/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/tasks/[taskId]/page.tsx"
  - "src/modules/tasks/presentation/putaway-queue-client.tsx"
  - "src/modules/tasks/presentation/putaway-execution-client.tsx"
  - "src/modules/tasks/presentation/reclaim-task-dialog.tsx"
  - "messages/uk.json"
  - "messages/en.json"
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T12 — Build Putaway Queue (SCR-07), Execution (SCR-08), and Reclaim Dialog (SCR-09)

## Place in the sequence

- **Blocked by:** T3, T8, T9 · **Blocks:** T13 · **Wave:** 5 (parallel with T10, T11).
- **Lane:** shares `messages/{uk,en}.json` with T10, T11.

## Why (user story)

> **As a** Picker / Storekeeper
> **I want** to claim open `Putaway Task` items atomically from the shared queue, pick staged stock from the task's designated source `Bin` (`Receiving` Zone `Bin` from receipt or `Quarantine` Zone `Bin` from `Release to Good`) into `cart_user_<id>`, and place it into the `Putaway Rule`-suggested `Storage` `Bin`—receiving automatic redirection if the target `Bin` gets `Soft Freeze`, recovering `Needs Target Bin` tasks, or manually overriding to another active unfrozen capacity-valid `Storage` `Bin` with a mandatory `Reason Code` (or aborting and returning cart stock to the source `Bin` or an eligible active unfrozen `Bin` in the same source zone)
> **So that** received and released goods move smoothly to optimal shelves without double-claiming, frozen-bin deadlocks, or shelf overflows.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

Builds `SCR-07 Putaway Task Queue` (idle/visibility-gated polling + `SCR-04` label print), `SCR-08 Putaway Task Execution View`, and `SCR-09 Stalled Putaway Task Reclaim Dialog`.

## Inlined context

> `SCR-07` states: `default` (`WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `DataTable`, `StatusBadge`, `Button`), `loading`, `empty`, `error` (`403`/`404`/`409`/`429`), `polling-paused`.
> `SCR-08` states: `default` (`BarcodeScanInput`, `ActiveCartBanner`, `SelectField`, `TextAreaField`, `Button`), `loading`, `empty` (N/A), `warning` (`Soft Freeze` redirect / `Needs Target Bin`), `validation`, `error`, `success`.
> `SCR-09` states: `default` (`FormDialog`, `SelectField`, `TextAreaField`, `ErrorAlert`, `Button`), `loading`, `empty` (N/A), `validation`, `error`, `success`.
>
> — `screens.md §Screens, SCR-07, SCR-08 & SCR-09, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes `listWarehouseTasks`, `claimPutawayTask`, `pickupPutawayTask`, `completePutawayTask`, `abortPutawayTask`, `reclaimPutawayTask`, and `getLabelMetadata` (`SCR-04`).

— `contracts/openapi.yaml §paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-09 (US-05) — happy

> **Given** an authorized Picker / Storekeeper opens the shared `Putaway Task` queue in an active warehouse where an open `Putaway Task` is staged in its designated source `Bin` (`Receiving` Zone `Bin` from receipt or `Quarantine` Zone `Bin` from `Release to Good`)
> **When** the Picker / Storekeeper claims the task, scans the designated source `Bin` to move the staged quantity into `cart_user_<id>`, and scans the suggested target `Storage` `Bin` to confirm placement—or, when the target `Bin` receives `Soft Freeze` or the task is in `Needs Target Bin`, follows the newly auto-suggested `Storage` `Bin`, overrides manually to another active unfrozen capacity-valid `Storage` `Bin` with a mandatory `Reason Code`, or aborts and returns the cart stock to the source `Bin` (or an eligible active unfrozen `Bin` in the same source zone if the original became inactive or frozen)
> **Then** claiming atomically assigns the task to at most one Picker / Storekeeper (enforcing at most one active `In Progress` `Putaway Task` per worker in the warehouse at a time) and immediately transitions it to `In Progress` (even before source-`Bin` pickup, activating `Active Task/Cart Banner` and role-revocation guards; claiming a `Needs Target Bin` task lazily re-evaluates `Putaway Rule` on claim to attach any newly available `Storage` `Bin`, or lets the worker pick via manual override with a `Reason Code` or abort), completing placement transfers the stock out of `cart_user_<id>` into the target `Storage` `Bin` while releasing the expected-stock commitment and recording balanced `Stock Ledger` entries, manual override atomically releases the old expected commitment and validates new capacity, and aborting returns any cart stock cleanly to the source zone (or simply releases the assignment if pickup has not yet occurred) and re-queues the task.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `SCR-07` (`tasks/page.tsx` + `putaway-queue-client.tsx`) with `useIdleVisibilityGate(90_000)` and `LabelPrintDialog` (`SCR-04`)
- [ ] Build `SCR-08` (`tasks/[taskId]/page.tsx` + `putaway-execution-client.tsx`) with 3-way `BarcodeScanInput`, `Soft Freeze` warning, manual override + `Reason Code`, and abort
- [ ] Build `SCR-09` (`reclaim-task-dialog.tsx`) for Supervisor reclaim with mandatory `Reason Code`
- [ ] Add `uk` + `en` copy to `messages/uk.json` and `messages/en.json`

## Edge cases

| Case | Behaviour |
|---|---|
| Tab hidden or idle `> 90s` on `SCR-07` | Polling pauses completely (`0` requests) and shows passive `polling-paused` badge |
| Worker switches role while holding `In Progress` task | `ActiveCartBanner` stays visible across workspace shell with Resume link to `SCR-08` (`AC-14f`) |

## Definition of Done

- [ ] `SCR-07`, `SCR-08`, and `SCR-09` render all declared manifest states in `uk` and `en` on desktop and mobile
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm build` pass
