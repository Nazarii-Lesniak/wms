---
id: T11
title: "Implement outbound and tasks Route Handlers and Server Actions"
layer: "ports"
deps: ["T6", "T7", "T8", "T9"]
blocks: ["T12", "T13", "T14", "T15", "T16"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13", "AC-13b", "AC-14", "AC-15"]
files_hint:
  - "src/app/api/w/[warehouseId]/outbound/orders/route.ts"
  - "src/app/api/w/[warehouseId]/outbound/orders/[orderId]/route.ts"
  - "src/app/api/w/[warehouseId]/outbound/orders/[orderId]/parcel-labels/route.ts"
  - "src/app/api/w/[warehouseId]/tasks/route.ts"
  - "src/modules/outbound/presentation/actions.ts"
  - "src/modules/tasks/presentation/actions.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "L"   # justified: thin HTTP/Server Action port layer binding all 25 OpenAPI operations and unified AppErrorCode HTTP mapping
status: "done"
step: "COMMIT"
---

# T11 — Implement outbound and tasks Route Handlers and Server Actions

## Place in the sequence

- **Blocked by:** `T6`, `T7`, `T8`, `T9` · **Blocks:** `T12`, `T13`, `T14`, `T15`, `T16` · **Wave:** 4 (parallel with `T10` wiring).
- **Lane:** own lane (`src/app/api/w/[warehouseId]/outbound/**`, `src/app/api/w/[warehouseId]/tasks/route.ts`, `src/modules/{outbound,tasks}/presentation/actions.ts`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, search, and filter tenant-scoped `Outbound Order` records and outbound picking / `Putback Task` queues in `uk` (default) or `en` across mobile and desktop with idle/visibility-gated auto-refresh
> **So that** every operational role has real-time outbound visibility without exceeding free-tier compute limits.
>
> — `spec.md §4, US-08, abridged` · full text: [spec.md](../spec.md)

This task mounts the thin Next.js 16 Route Handlers (for polling/CRUD/label metadata) and Server Actions (for all workflow transitions), mapping `AppErrorCode` cleanly to HTTP statuses (`400`, `401`, `403`, `404`, `409`, `429`).

## Inlined context

> Query & CRUD Route Handlers live at `/api/w/[warehouseId]/outbound/*` and `/api/w/[warehouseId]/tasks`; workflow transition mutations execute via Server Actions (`src/modules/{outbound,tasks}/presentation/actions.ts`) with identical Zod, RBAC, and `outbound_write` rate-limit invariants.
>
> — `contracts/openapi.yaml §info & sad.md §5, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

> **Hard rule:** `src/app/**` never imports `drizzle-orm`, `@/shared/db/*`, or deep module paths `@/modules/*/*`; never use `use cache` on tenant/auth reads; inspect numeric `response.status`, never `response.statusText`.
>
> — `AGENTS.md & biome.json, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([openapi.yaml](../contracts/openapi.yaml) · [spec.md](../spec.md) · [sad.md](../sad.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Implements all 25 operations in `contracts/openapi.yaml`:
- Route Handlers: `listOutboundOrders`, `createOutboundOrder`, `getOutboundOrder`, `updateNewOutboundOrder`, `deleteNewOutboundOrder`, `getOrderParcelLabelMetadata`, `listOutboundWarehouseTasks`.
- Server Actions: `allocateOutboundOrder`, `cancelOutboundOrder`, `setOutboundOrderVip`, `recordPickTransfer`, `reportShortPick`, `confirmPickShortShip`, `dropoffOrderToPacking`, `verifyPickedOrder`, `reportCheckerDiscrepancy`, `resolveOutboundSupervisorHold`, `packAndStageOrder`, `confirmOrderShipment`, `claimOutboundTask`, `reclaimOutboundTask`, `pickupPutbackTask`, `completePutbackTask`, `abortPutbackTask`, `reassignCartPutbackTask`.
- Error envelope `{code, message, details?}` mapped from `APP_ERROR_CODES`.

— `contracts/openapi.yaml, all 25 operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-14 — happy
> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses the `Outbound Order` directory or picking and `Putback Task` queues on mobile or desktop
> **When** the member browses, searches, or filters by status, Partner, SKU, VIP priority, `Short-Shipped` flag, discrepancy hold, or assignee
> **Then** the system displays only records belonging to the active warehouse in `uk` (default) or `en`, maintains full desktop and mobile parity, and pauses periodic queue auto-refresh whenever the browser tab is hidden or the user is idle for more than 90 seconds.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

### AC-15 — authorization
> **Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via `Role Switcher` to an operational role without mutation authority for the requested outbound action
> **When** the caller reads outbound orders, parcels, or tasks for a non-member warehouse, attempts order creation, editing, deletion, allocation, or pre-pick cancellation as a role other than `WMS Operator / Dispatcher` (with pre-pick cancellation also permitted for `Warehouse Manager / Supervisor`), attempts VIP priority toggle, post-pick cancellation, `Checker` discrepancy or hold resolution, or stalled task reclaim as a role other than `Warehouse Manager / Supervisor`, attempts picking or `Putback Task` execution as a role other than `Picker / Storekeeper`, attempts order checking or discrepancy flagging as a role other than `Checker`, attempts parceling or `Expedition` staging as a role other than `Packer` (with `Packed` parcel label re-printing permitted for `Packer` and `Loader / Shipper`), or attempts parcel load verification or `Shipped` write-off as a role other than `Loader / Shipper`
> **Then** the system hides non-member warehouse existence completely and denies unauthorized or stale-tab role mutations with a clear authorization explanation without mutating any order, task, or stock balance.
>
> — `spec.md §5, AC-15, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement Route Handlers under `src/app/api/w/[warehouseId]/outbound/orders/route.ts`, `[orderId]/route.ts`, `[orderId]/parcel-labels/route.ts` and extend `src/app/api/w/[warehouseId]/tasks/route.ts`.
- [ ] Implement Server Actions in `src/modules/outbound/presentation/actions.ts` and extend `src/modules/tasks/presentation/actions.ts` calling `revalidatePath` on mutations.
- [ ] Add unit/integration tests for HTTP status mapping (`400`/`401`/`403`/`404`/`409`/`429`), hide-existence non-member `404`, and stale-role `403`.

## Edge cases

| Case | Behaviour |
|---|---|
| Non-member probes `/api/w/{otherId}/outbound/orders` | Returns `404` `{code: "NOT_FOUND"}` hiding warehouse existence |
| Malformed JSON body or invalid UUID path param | Returns `400` `{code: "VALIDATION_ERROR"}` |
| `> 60` write calls/min per `(user, warehouse)` | Returns `429` `{code: "RATE_LIMITED"}` |

## Definition of Done

- [ ] Route Handler and Server Action tests pass for all 25 operations and error mappings
- [ ] Zero `use cache` or restricted imports in `src/app/**`
- [ ] `pnpm typecheck` and `pnpm lint` clean
