---
id: T8
title: "Wire topology service, public facade, Zod schemas, Server Actions, and error mapping"
layer: "ports"
deps: ["T6", "T7"]
blocks: ["T9", "T10", "T11"]
acs: ["AC-01b", "AC-04", "AC-06b", "AC-11", "AC-12", "AC-14"]
files_hint:
  - "src/modules/topology/service.ts"
  - "src/modules/topology/index.ts"
  - "src/modules/topology/presentation/schemas.ts"
  - "src/modules/topology/presentation/error-mapping.ts"
  - "src/modules/topology/presentation/actions.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T8 — Wire topology service, public facade, Zod schemas, Server Actions, and error mapping

## Place in the sequence

- **Blocked by:** T6 — Implement Zone CRUD, individual Bin CRUD, and read-only topology query use cases, T7 — Implement BinOccupancyPort, Bulk Bin Generator, Bin lifecycle, and Soft Freeze use cases · **Blocks:** T9 — Build SCR-02 (Zone Form), SCR-04 (Bin Form), and SCR-05 (Bulk Bin Generator) dialogs, T10 — Build SCR-06 (Lifecycle & Zone Delete Confirm) and SCR-07 (Soft Freeze / Unblock) dialogs, T11 — Build SCR-01 (Topology Directory) and SCR-03 (Bin Detail & Freeze History) pages · **Wave:** 4 (ports & public module facade).
- **Lane:** Own lane (`service.ts`, `index.ts`, `presentation/{schemas,error-mapping,actions}.ts`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to place or lift a Soft Freeze on an active Bin with a mandatory Reason Code (and explanation when required) and inspect its append-only freeze history
> **So that** problematic bins are immediately excluded from new allocations and putaway suggestions while preserving an accountable operational audit trail.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task wires the `src/modules/topology/service.ts` composition root (including `setBinOccupancyProvider()`), exports the public `@/modules/topology` facade (`index.ts`), and implements Zod 4 request validation, `"use server"` Server Actions with live `auth` + `warehouses` session/membership/role verification, `revalidatePath`, and localized `error-mapping.ts`.

## Inlined context

> Server Actions call `auth.requireAuth()` -> `warehouses.requireWarehouseContext()` -> `warehouses.assertRole(...)` (`system_administrator` vs `warehouse_manager`). Use cases return typed `Result<TValue, AppError>` reusing `APP_ERROR_CODES` paired with typed `details.reason` (`TOPOLOGY_ERROR_REASONS`) mapped to `next-intl` keys in `topology/presentation/error-mapping.ts`.
>
> — `sad.md §8, Authentication & Error handling, abridged` · full text: [sad.md](../sad.md)

> Structured server logs (`module="topology"`, `operation`, `warehouseId`, `actorUserId`, `durationMs`, `outcome`); never expose raw SQL or stack traces to UI clients.
>
> — `sad.md §8, Logging & observability, verbatim` · full text: [sad.md](../sad.md)

> **Hard rule:** `SCR-07` manual freeze Zod schema must accept only the 5 manual freeze Reason Codes and reject `short_pick_discrepancy`; `applyAutomaticShortPickFreeze(tx, ...)` is exported only on the server facade, never as a Server Action (`ADR-0006`).
>
> — `adr/0006, Decision outcome & Consequences, abridged` · full text: [ADR-0006](../adr/0006-expose-typed-topology-facade-with-isolated-automatic-freeze-and-minimal-warehouses-extensions.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Wires Server Actions and server reads backing all 13 operations in `contracts/openapi.yaml`:
- Reads: `listZones`, `listBins`, `getBinDetail` (live session + active membership, hide-existence `404`).
- `System Administrator` actions: `createZone`, `updateZone`, `deleteZone`, `createBin`, `updateBin`, `bulkGenerateBins`, `deactivateBin`, `reactivateBin`, `deleteBin`.
- `Warehouse Manager / Supervisor` actions: `softFreezeBin`, `unblockBin`.
- All actions return the Step 2 Server Action envelope `{ ok, data?, errorKey?, errorParams?, fieldErrors? }` and call `revalidatePath` on success.

— `contracts/openapi.yaml, all 13 operationIds, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01b (US-01) — error

> **Given** an authorized System Administrator is creating or editing a Zone in the active warehouse
> **When** the System Administrator submits a duplicate zone code within the same warehouse, a blank or out-of-syntax zone code (non-alphanumeric characters, spaces/hyphens, or length outside 2–8 characters), a blank display name, or an unrecognized operational type
> **Then** the system blocks the save and shows clearly which field failed validation without changing existing Zone records.
>
> — `spec.md §5, AC-01b, verbatim` · full text: [spec.md](../spec.md)

### AC-04 (US-02) — error

> **Given** an authorized System Administrator is creating or editing a Bin
> **When** the System Administrator submits a canonical barcode address that duplicates any existing active or inactive Bin in the same warehouse, blank or out-of-syntax address segments (non-alphanumeric characters, internal hyphens/spaces, out-of-range lengths, or non-integer/out-of-range Tier), a Pick Sequence that is zero, negative, or non-integer, or any of the four capacity limits (weight, length, width, height) that is zero, negative, or exceeds 2 decimal places
> **Then** the system blocks the save and shows clearly which field failed validation, stating that canonical addresses must be unique across all active and inactive Bins per warehouse, address segments must match the canonical syntax rules, Pick Sequence must be a positive integer (`≥ 1`) or blank, and each capacity limit must be greater than zero (up to 2 decimal places) or left blank for unlimited.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-06b (US-03) — error

> **Given** an Account Holder has already submitted 10 Bulk Bin Generator attempts (successful or rejected, across Custom and Sandbox Warehouses combined) within the trailing 60-second window
> **When** the Account Holder submits another Bulk Bin Generator request before the window resets
> **Then** the system blocks the request with zero Bins created and explains in plain language that the bulk-generation rate limit has been reached and how many seconds to wait before retrying.
>
> — `spec.md §5, AC-06b, verbatim` · full text: [spec.md](../spec.md)

### AC-11 (US-05) — error

> **Given** an authorized Warehouse Manager / Supervisor attempts to change a Bin's Soft Freeze state
> **When** the target Bin is inactive, the target Bin is already in the requested freeze state (freezing an already-frozen Bin or unblocking an already-unfrozen Bin), or the submitted Reason Code or required `Other` explanation is missing or blank
> **Then** the system blocks the action without appending a history record and explains in plain language that only active Bins can be frozen, the Bin is already in that state, or a valid Reason Code and non-empty explanation are required.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-12 (US-05) — authorization

> **Given** an active warehouse member whose current selected role in the warehouse is not Warehouse Manager / Supervisor (such as System Administrator or Picker / Storekeeper) attempts to freeze or unblock a Bin, or a member whose current selected role is not System Administrator attempts to create, edit, deactivate, or delete a Zone or Bin
> **When** the member submits the unauthorized action
> **Then** the system re-verifies the caller's active role and warehouse membership, denies the action in plain language, and leaves the Zone or Bin state unchanged.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-14 (US-06) — authorization

> **Given** an Account Holder does not hold an active membership in a target Custom Warehouse
> **When** the Account Holder attempts to view, search, or mutate any Zone or Bin belonging to that warehouse
> **Then** the system denies access and hides the existence of the target warehouse's Zones and Bins completely so no cross-tenant topology data is disclosed.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Wire default repository instances, `setBinOccupancyProvider()`, structured `durationMs` logging helper, and all use cases + `applyAutomaticShortPickFreeze(tx, ...)` in `src/modules/topology/service.ts`.
- [ ] Define Zod 4 input schemas (zones, single bin, bulk generator, manual soft freeze, unblock, directory query params) in `src/modules/topology/presentation/schemas.ts`.
- [ ] Map every `TOPOLOGY_ERROR_REASONS` and `AppErrorCode` (including `retryAfterSeconds`, `remainingActiveBins`, `conflictingAddress`, `totalBinCount`) to `next-intl` message keys + interpolation params in `src/modules/topology/presentation/error-mapping.ts`.
- [ ] Implement `"use server"` Server Actions in `src/modules/topology/presentation/actions.ts` with live auth + warehouse membership + active-role checks and `revalidatePath`.
- [ ] Export public facade in `src/modules/topology/index.ts` and add unit tests in `src/modules/topology/presentation/schemas-and-error-mapping.test.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| Crafted Server Action payload submits `reasonCode: "short_pick_discrepancy"` to `softFreezeBinAction` | Rejected immediately by Zod schema with `VALIDATION_ERROR` before reaching the database. |
| Stale browser tab where user's active role switched from `system_administrator` to `picker` | Server Action re-verifies live role via `warehouses.requireWarehouseContext` and returns `errorKey: "topology.errors.systemAdminRequired"`. |
| Rate-limited bulk action (`429`) | Maps `details.retryAfterSeconds` into `errorParams: { seconds }` for plain-language localized cooldown display. |

## Definition of Done

- [ ] Unit tests in `src/modules/topology/presentation/schemas-and-error-mapping.test.ts` pass for all Zod schemas, manual-only freeze code rejection, and every `TOPOLOGY_ERROR_REASONS` mapping.
- [ ] `src/modules/topology/index.ts` exports the clean facade without leaking internal repositories or exposing `applyAutomaticShortPickFreeze` as a Server Action.
- [ ] Every Hard Rule inlined above still holds (zero raw SQL/stack traces in action responses).
- [ ] `pnpm typecheck` and `pnpm lint` pass cleanly.
