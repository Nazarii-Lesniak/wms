---
id: T9
title: "Implement inbound, tasks, and label-metadata Route Handlers and Server Actions"
layer: "ports"
deps: ["T6", "T7"]
blocks: ["T10", "T11", "T12", "T13"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13"]
files_hint:
  - "src/app/api/w/[warehouseId]/inbound/asns/route.ts"
  - "src/app/api/w/[warehouseId]/inbound/asns/[asnId]/route.ts"
  - "src/app/api/w/[warehouseId]/inbound/quarantine/dispositions/route.ts"
  - "src/app/api/w/[warehouseId]/inbound/labels/metadata/route.ts"
  - "src/app/api/w/[warehouseId]/tasks/route.ts"
  - "src/modules/inbound/presentation/actions.ts"
  - "src/modules/tasks/presentation/actions.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Implement inbound, tasks, and label-metadata Route Handlers and Server Actions

## Place in the sequence

- **Blocked by:** T6, T7 · **Blocks:** T10, T11, T12, T13 · **Wave:** 4 (parallel with T8).
- **Lane:** own lane (`src/app/api/w/[warehouseId]/` and `src/modules/*/presentation/actions.ts`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, search, and filter tenant-scoped `ASN` documents, discrepancy summaries, and `Putaway Task` queue items in `uk` (default) or `en` across mobile and desktop with idle/visibility-gated auto-refresh
> **So that** every warehouse role has real-time inbound and putaway visibility without exhausting free-tier compute limits.
>
> — `spec.md §4, US-07, verbatim` · full text: [spec.md](../spec.md)

Exposes the thin Route Handlers (read/polling + label metadata, never co-located with `page.tsx`) and Server Actions for all `inbound` and `tasks` mutations.

## Inlined context

> `src/app/**` cannot import `drizzle-orm`, `@/shared/db/*`, or deep module paths `@/modules/*/*` (`biome.json:174-196`).
>
> — `docs/architecture-map.md §Conventions, verbatim` · full text: [architecture-map.md](../../../architecture-map.md)

> **Hard rule:** Never opt authenticated or `warehouse_id`-scoped queries into shared caches (`use cache`); inspect numeric `response.status` rather than `response.statusText`.
>
> — `AGENTS.md §Universal Engineering Rules, abridged` · full text: [AGENTS.md](../../../../AGENTS.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([openapi.yaml](../contracts/openapi.yaml) · [sad.md](../sad.md) · [spec.md](../spec.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Implements HTTP/Server-Action bindings for all 21 operations in `contracts/openapi.yaml` (`listAsns`, `createAsn`, `getAsn`, `updateDraftAsn`, `deleteDraftAsn`, `releaseAsn`, `cancelAsn`, `startReceivingAsn`, `confirmReceiptBatch` with `Idempotency-Key`, `finishReceivingAsn`, `reopenDiscrepancyAsn`, `closeDiscrepancyAsn`, `getLabelMetadata`, `listQuarantineDispositions`, `createQuarantineDisposition`, `listWarehouseTasks`, `claimPutawayTask`, `pickupPutawayTask`, `completePutawayTask`, `abortPutawayTask`, `reclaimPutawayTask`).

— `contracts/openapi.yaml §paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-13 (US-01, US-02, US-03, US-04, US-05, US-06, US-07) — authorization

> **Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via `Role Switcher` to an operational role without mutation authority for the requested action
> **When** the caller reads inbound or task records for a non-member warehouse, attempts `ASN` creation/edit/release/cancel as a role other than `WMS Operator / Dispatcher`, attempts dock receiving actions as a role other than `Receiver`, attempts `Discrepancy` closure/reopen, `Quarantine Disposition`, or stalled `Putaway Task` reclaim as a role other than `Warehouse Manager / Supervisor`, attempts `Putaway Task` claiming/execution/override/abort as a role other than `Picker / Storekeeper`, or attempts on-demand label printing as a role outside `Receiver`, `WMS Operator / Dispatcher`, or `Picker / Storekeeper`
> **Then** the system hides non-member warehouse existence completely and denies unauthorized role mutations with a clear authorization explanation without mutating any `ASN`, `Putaway Task`, or inventory balance.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement Route Handlers in `src/app/api/w/[warehouseId]/inbound/` and `src/app/api/w/[warehouseId]/tasks/` (auth + warehouse membership + Zod validation + `{code, message, details?}` mapping)
- [ ] Implement Server Actions in `src/modules/inbound/presentation/actions.ts` and `src/modules/tasks/presentation/actions.ts`
- [ ] Add unit tests for HTTP status mapping (`400`/`401`/`403`/`404`/`409`/`429`)

## Edge cases

| Case | Behaviour |
|---|---|
| Non-member warehouse probe | Returns `404 NOT_FOUND` (hide-existence) with zero disclosure |
| Missing/invalid `Idempotency-Key` on `confirmReceiptBatch` | Returns `400 VALIDATION_ERROR` before opening DB transaction |

## Definition of Done

- [ ] All Route Handlers and Server Actions enforce auth, active role, rate limit, and `openapi.yaml` response envelopes
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass
