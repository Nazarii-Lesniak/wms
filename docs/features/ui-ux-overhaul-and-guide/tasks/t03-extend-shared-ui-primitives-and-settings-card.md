---
id: T3
title: "Extend shared UI primitives and add SettingsSectionCard"
layer: "ui"
deps: []
blocks: ["T5", "T6", "T7", "T8", "T9", "T10"]
acs: ["AC-04", "AC-05", "AC-07", "AC-08", "AC-12"]
files_hint:
  - "src/shared/ui/error-alert.tsx"
  - "src/shared/ui/confirm-dialog.tsx"
  - "src/shared/ui/form-dialog.tsx"
  - "src/shared/ui/select-field.tsx"
  - "src/shared/ui/settings-section-card.tsx"
  - "src/shared/ui/index.ts"
  - "docs/design-system.md"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Extend shared UI primitives and add SettingsSectionCard

## Place in the sequence

- **Blocked by:** none · **Blocks:** T5, T6, T7, T8, T9, T10 · **Wave:** 1 (shared UI foundation, parallel with T1 and T2).
- **Lane:** Own lane (`src/shared/ui/`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** entity creation and edit modals with bottom-pinned action footers and vertically aligned multi-column inputs even when labels wrap, dropdown controls that never truncate text prematurely, and clean Settings and `Danger Zone` confirmation dialogs with vertically centered alert icons and touch-safe close buttons
> **So that** dense forms, settings cards, and dialogs remain legible, aligned, and safe across desktop and mobile.
>
> — `spec.md §4, US-03 & US-05, abridged` · full text: [spec.md](../spec.md)

This task updates the shared `src/shared/ui/*` primitives (`ErrorAlert`, `ConfirmDialog`, `FormDialog`, `SelectField`) and introduces the reusable `SettingsSectionCard` primitive.

## Inlined context

> **Chosen:** Option 1 (`ADR-0006`). Add opt-in `hideCancel?: boolean` (default `false`) to `ConfirmDialog` so all 6 operational modules keep `Cancel`, harden `ConfirmDialog` `X` close button to `>= 44 × 44 px` with `disabled={pending}`, vertically center `ErrorAlert` icon globally, pin `FormDialog` footer to bottom with aligned multi-column wrapped-label inputs, prevent premature `<select>` truncation in `SelectField`, and add `SettingsSectionCard` (registered in `docs/design-system.md`).
>
> — `adr/0006-extend-shared-ui-primitives-and-decouple-warehouse-switcher-authz.md §Decision outcome, ADR-0006, abridged` · full text: [ADR-0006](../adr/0006-extend-shared-ui-primitives-and-decouple-warehouse-switcher-authz.md)

> **Hard rule:** Mobile/touch interactive buttons and modal close controls (all viewports) `>= 44 × 44 px`; WCAG 2.1 AA contrast `>= 4.5:1` normal text, `>= 3:1` large text/boundaries; `0 px` horizontal viewport overflow.
>
> — `spec.md §6, NFR ergonomics & overflow, verbatim` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code -> read [screens.md](../screens.md), [design-system.md](../../../design-system.md), [ADR-0006](../adr/0006-extend-shared-ui-primitives-and-decouple-warehouse-switcher-authz.md).

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-12 — happy (shared modal & dropdown slice)

> **Given** an authorized warehouse member opens entity creation or edit modals (such as `SKU`, `Bin`, or `Zone` dialogs), interacts with dropdown filter or form selectors, views the Topology screen, or views the Inventory screen in Ukrainian or English
> **When** form labels wrap across lines, dropdown options contain long localized names, or the actor browses `Zone`s, `Bin`s, and stock balances
> **Then** modal action buttons stay pinned to the bottom footer of the modal without floating mid-dialog, paired multi-column modal form inputs align horizontally regardless of label line wrapping, dropdown selectors display their selected value and options cleanly without premature text truncation on desktop (expanding to fit full option labels while clamping or wrapping cleanly within mobile viewports with zero horizontal overflow), Topology displays `Zone` cards sorted alphabetically by `Zone` code in two equal-width columns on tablet and desktop viewports (`>= 768 px`, stacking cleanly into a single column on mobile viewports `< 768 px`) where clicking a `Zone` card filters the `Bin` table to that single selected `Zone` synced with the zone filter selector (clicking another `Zone` card switches the active filter, and clicking the active `Zone` card again or resetting clears the filter), all Topology `Bin` table headers and cell values align to the left edge with icon-only action buttons carrying accessible labels and tooltips, Inventory displays `Stock Movement Ledger`, `Putaway Rules`, and `FEFO / FIFO Allocation` preview actions beneath the page description, and the unplaced-stock filter control (`Лише нерозміщені` / `Unplaced only`) renders cleanly without broken multi-line text wrapping.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Center icon vertically in `src/shared/ui/error-alert.tsx` (`items-center`, remove top-pinning `mt-0.5`)
- [ ] Add `hideCancel?: boolean` (default `false`), `min-h-11 min-w-11` (`>= 44 px`), and `disabled={pending}` on `X` close button in `src/shared/ui/confirm-dialog.tsx`
- [ ] Pin footer strictly to bottom and support aligned multi-column wrapped-label inputs (`items-end` / flex-col `justify-between`) in `src/shared/ui/form-dialog.tsx`
- [ ] Prevent premature desktop option/selected truncation while holding `max-w-full` mobile safety in `src/shared/ui/select-field.tsx`
- [ ] Create `src/shared/ui/settings-section-card.tsx` (heading, description, control body, footer guidance + right-aligned action), export in `src/shared/ui/index.ts`, and register in `docs/design-system.md`
- [ ] Add/update unit tests in `src/shared/ui/`

## Edge cases

| Case | Behaviour |
|---|---|
| Operational floor `ConfirmDialog` called without `hideCancel` | Renders explicit `Cancel` button alongside `>= 44 px` `X` close |
| `ConfirmDialog` while `pending={true}` | Both confirm button and `X` close button are disabled |
| Long Ukrainian `<select>` label on 390px mobile | Clamps cleanly within viewport with `0 px` horizontal overflow |

## Definition of Done

- [ ] `src/shared/ui/` unit tests and `contrast.test.ts` pass
- [ ] `SettingsSectionCard` registered in `docs/design-system.md` §Component inventory with `file:line` anchor
- [ ] `pnpm typecheck` and `pnpm lint` clean
