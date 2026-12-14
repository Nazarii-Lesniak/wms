---
id: T16
title: "Add Playwright desktop and mobile (Pixel 7) E2E tests for SCR-01..SCR-08"
layer: "tests"
deps: ["T12", "T13", "T14"]
blocks: []
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-10", "AC-11"]
files_hint:
  - "tests/e2e/inventory-ledger.spec.ts"
owner: "QA / Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T16 — Add Playwright desktop and mobile (Pixel 7) E2E tests for SCR-01..SCR-08

## Place in the sequence

- **Blocked by:** T12, T13, T14 · **Blocks:** None · **Wave:** 6.
- **Lane:** Own lane (`tests/e2e/inventory-ledger.spec.ts`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, filter, and search live `Stock Quant` balances and inspect the immutable `Stock Ledger` history on mobile and desktop
> **So that** every warehouse role has real-time, verifiable stock visibility and full traceability from receipt to shipment or adjustment.
>
> — `spec.md §4, US-06, abridged` · full text: [spec.md](../spec.md)

This task verifies end-to-end bilingual (`uk`/`en`) UI flows across `SCR-01`–`SCR-08` on desktop and mobile (`Pixel 7`), including `CLS <= 0.1` and `>= 44px` touch targets.

## Inlined context

> **QG-3:** Playwright `1.65+` desktop & mobile (`Pixel 7`) E2E checks asserting `CLS ≤ 0.1` and bounding-box target sizes `≥ 44px` on mobile (`< 768px`), plus role-switch authorization denials and non-member `Not Found`.
>
> — `sad.md §10, QG-3, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [sad.md](../sad.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Tests live UI routes `/[locale]/w/[warehouseId]/inventory`, `/ledger`, and `/putaway-rules` (`SCR-01`–`SCR-08`).

— `screens.md §Screens, SCR-01..SCR-08, abridged` · full text: [screens.md](../screens.md)

## Acceptance criteria

### AC-11 (US-01, US-02, US-03, US-04, US-05, US-06) — authorization
> **Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via Role Switcher to an operational role without mutation authority for the requested action
> **When** the caller requests inventory balances or Stock Ledger history for a non-member warehouse, attempts to manage Putaway Rule entries as any role other than System Administrator, attempts a `lost_and_found` adjustment as any role other than Warehouse Manager / Supervisor, attempts a manual bin-to-bin move as a role other than Picker / Storekeeper, attempts to invoke FEFO / FIFO Allocation service operations as a role other than WMS Operator / Dispatcher (or an authorized downstream workflow), attempts putaway suggestions or direct expected-stock commitment updates as a role other than Receiver, Picker / Storekeeper, or WMS Operator / Dispatcher (outside topology-triggered atomic `Soft Freeze` redirection), or invokes a virtual-location posting primitive (`external_supplier -> Bin`, `Bin <-> cart_user_<id>`, or `cart_user_<id> -> shipped`) as any role other than Receiver, Picker / Storekeeper, or Loader / Shipper respectively
> **Then** the system hides non-member warehouse existence completely and denies unauthorized role mutations with a clear authorization explanation without altering any stock or rule state.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Test Putaway Rule CRUD & soft-deactivate fallback (`SCR-05`, `SCR-06`, `SCR-07`)
- [ ] Test `lost_and_found` adjustment (`SCR-04`), manual move (`SCR-03`), and FEFO preview (`SCR-08`)
- [ ] Test Stock & Ledger filtering, zero-sum reconciliation display (`SCR-01`, `SCR-02`), and Role Switcher auth denials
- [ ] Assert `CLS <= 0.1` and `>= 44px` touch targets on `Pixel 7` mobile viewport

## Edge cases

| Case | Expected behaviour |
|---|---|
| Mobile viewport (`< 768px`) | `DataTable` renders stacked cards with `>= 44px` interactive targets and zero horizontal overflow (`spec.md` §6). |
| Non-member navigates to `/uk/w/<otherId>/inventory` | Renders `Not Found` without leaking warehouse existence (`AC-11`). |
