---
id: T8
title: "Wire Composition Root in src/instrumentation.ts and warehouses guards"
layer: "wiring"
deps: ["T6", "T7"]
blocks: ["T10", "T11", "T12", "T13"]
acs: ["AC-12", "AC-13", "AC-14"]
files_hint:
  - "src/instrumentation.ts"
  - "src/modules/warehouses/application/"
  - "src/modules/warehouses/domain/roles.ts"
  - "src/modules/warehouses/presentation/module-access.ts"
  - "src/modules/warehouses/index.ts"
owner: "Tech Lead"
estimate: "S"
context_budget: "S"
status: "done"
step: "COMMIT"
---

# T8 — Wire Composition Root in src/instrumentation.ts and warehouses guards

## Place in the sequence

- **Blocked by:** T6, T7 · **Blocks:** T10, T11, T12, T13 · **Wave:** 4 (parallel with T9).
- **Lane:** own lane (`src/instrumentation.ts` and `src/modules/warehouses/`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, search, and filter tenant-scoped `ASN` documents, discrepancy summaries, and `Putaway Task` queue items in `uk` (default) or `en` across mobile and desktop with idle/visibility-gated auto-refresh
> **So that** every warehouse role has real-time inbound and putaway visibility without exhausting free-tier compute limits.
>
> — `spec.md §4, US-07, verbatim` · full text: [spec.md](../spec.md)

Composes all cross-module IoC adapters in `src/instrumentation.ts` (`ADR-0007`), wires `hasActiveWorkInTx` into `warehouses` staff/leave mutations (`AC-14d`), and enables `inbound`/`tasks` navigation in `roles.ts` and `module-access.ts`.

## Inlined context

> `src/instrumentation.ts` composes `inventory`, `inbound`, and `tasks` adapters into unified implementations of `BinOccupancyPort`, `CatalogUsagePort`, `ActiveWorkProviderPort` (extended with `hasActiveWorkInTx`), `InventoryFreezeRedirectProvider`, and `StagedPutawayGuardPort`.
>
> — `sad.md §4, Strategic choice 7, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Export a deterministic `registerWorkspaceCrossModuleProviders()` helper and invoke it in integration test setup so tests bypassing Next.js `src/instrumentation.ts` do not hit no-op ports.
>
> — `sad.md §11, Risk 1, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([sad.md](../sad.md) · [ADR-0007](../adr/0007-compose-cross-module-ioc-ports-in-instrumentation-root.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-14 (US-02, US-04, US-05, US-06, US-07) — cross-context

> **Given** `inbound-receiving` operates alongside `inventory`, `topology`, `catalog`, and `warehouses` in the same warehouse
> **When** (a) a Picker / Storekeeper attempts a manual bin-to-bin move out of a `Receiving` or `Quarantine` `Bin` that would reduce on-hand stock below the total quantity staged for open `Putaway Task` records on that `Bin`; (b) a Warehouse Manager / Supervisor places a `Soft Freeze` on a `Storage` `Bin` targeted by an active `Putaway Task`; (c) a Warehouse Manager / Supervisor executes `Quarantine Disposition` `Release to Good` (including on a `Batch` under `Batch Hold` or past expiry); (d) a System Administrator attempts to revoke a member's `Picker / Storekeeper` role or remove the member from the warehouse, or an invited Account Holder attempts to leave the warehouse voluntarily, while that member holds an `In Progress` `Putaway Task` or non-empty `cart_user_<id>`; (e) a Warehouse Manager / Supervisor closes a `Discrepancy` `ASN` while already-spawned `Putaway Task` records are still open or in progress; or (f) a member holding an `In Progress` `Putaway Task` or non-empty `cart_user_<id>` switches via `Role Switcher` to any role other than `Picker / Storekeeper`
> **Then** (a) the manual move is blocked to prevent poaching staged putaway stock across both `Receiving` and `Quarantine` source bins; (b) `Soft Freeze` atomically redirects the `Putaway Task` to the next eligible `Storage` `Bin` (or flags it `Needs Target Bin` if none exists); (c) `Release to Good` blocks held or expired `Batch` lots and otherwise invokes the single-owner inventory boundary to convert `Quality Status` to `good` atomically before spawning the `Storage` `Putaway Task`; (d) role revocation, member removal, and voluntary warehouse departure are all blocked until the cart/task is completed, aborted, or supervisor-reclaimed; (e) closing the `ASN` leaves already-spawned `Putaway Task` records and their expected commitments intact; and (f) the workspace shell displays the persistent `Active Task/Cart Banner` with a resume action until the task and virtual cart are cleared.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Create/update `src/instrumentation.ts` exporting `registerWorkspaceCrossModuleProviders()` and `register()`
- [ ] Update `warehouses` (`updateMemberRoles`, `removeWarehouseMember`, `leaveWarehouse`) to invoke transactional `hasActiveWorkInTx` (`AC-14d`)
- [ ] Update `warehouses/domain/roles.ts` and `module-access.ts` to enable `inbound` and `tasks` navigation for all 9 roles

## Edge cases

| Case | Behaviour |
|---|---|
| Worker holds non-empty `cart_user_<id>` even if role-switched | `hasActiveWorkInTx` blocks role revocation, removal, and voluntary leave |
| Worker holds `In Progress` task with `picked_up_at IS NULL` | `hasActiveWorkInTx` still blocks role revocation/leave and shows `ActiveCartBanner` |

## Definition of Done

- [ ] `registerWorkspaceCrossModuleProviders()` wires all 5 IoC ports without overwriting sibling adapters
- [ ] `warehouses` role-revocation/leave tests, `pnpm typecheck`, and `pnpm lint` pass
