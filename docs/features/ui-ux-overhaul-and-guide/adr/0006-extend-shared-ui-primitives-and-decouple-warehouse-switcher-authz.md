---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-29"
feature_size: "L"
ticket: "roadmap-step-13"
---

# 0006 — Extend shared UI primitives with opt-in cancel hiding and decouple Warehouse Switcher from admin metadata gating

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Nazarii Lesniak (Owner / Tech Lead), Antigravity Architect

## Context

`ConfirmDialog` (`src/shared/ui/confirm-dialog.tsx`) is shared across six domain modules (`catalog`, `inventory`, `outbound`, `sandbox`, `topology`, and `warehouses`, including mobile floor bottom sheets), where its `X` close button currently measures `36 px` (`min-h-9 min-w-9`) and does not disable while a destructive submission is pending. The overhaul removes the redundant `Cancel` button strictly in `SimulatedUpgradeDialog` and Settings / `Danger Zone` confirmation dialogs while preserving `Cancel` on operational floor modals (`AC-07`, `AC-08`). Simultaneously, relocating the Warehouse Switcher card into `WarehouseSettingsClient` requires rendering it for all nine operational roles (including `Sandbox Warehouse`'s default `Warehouse Manager / Supervisor` role) without exposing `System Administrator` metadata edits or `Warehouse Owner`-only destructive actions (`AC-09`).

## Decision drivers

- Touch-target ergonomics `>= 44 × 44 px` on mobile/touch interactive buttons and modal close controls across all viewports (`spec.md` §6, `AC-07`).
- Operational floor safety: retain explicit `Cancel` buttons on all non-Settings/non-Danger-Zone confirmation dialogs (`spec.md` §3 Non-goals, `AC-08`).
- Strict multi-tenant and role authorization inside Warehouse Settings (`spec.md` §6.1, `AC-09`).
- Reuse of existing `src/shared/ui/*` primitives (`docs/design-system.md`) without duplicating dialog or alert components.

## Considered options

1. **Extend existing `src/shared/ui/*` primitives (`ErrorAlert`, `ConfirmDialog`, `FormDialog`, `SelectField`, plus shared `SettingsSectionCard`) and split Warehouse Switcher rendering from `canEditMetadata` / owner-only gates** — Add an opt-in `hideCancel?: boolean` prop to `ConfirmDialog` (default `false` so all operational modals keep `Cancel`), harden `ConfirmDialog`'s `X` close control to `>= 44 × 44 px` with `disabled={pending}`, vertically center `ErrorAlert` iconography globally, introduce `SettingsSectionCard` for Account & Warehouse Settings parity, and render Warehouse Switcher unconditionally for all 9 roles while keeping server-side `System Administrator` and `Warehouse Owner` checks intact.
2. **Create separate Settings-only `SettingsConfirmDialog` and `SettingsErrorAlert` components** — Isolate Settings and Pricing dialogs from operational floor modals by duplicating dialog/alert primitives.

## Decision outcome

**Chosen:** Option 1. Extending the shared `src/shared/ui/*` primitives with an opt-in `hideCancel` flag satisfies `docs/design-system.md`'s reuse canon, fixes the `36 px` close-button touch-target defect across the entire application in one place, protects all seven operational modules by default, and keeps Warehouse Settings authorization strictly enforced on both server and client boundaries.

## Consequences

**Positive**
- Single source of truth for dialog accessibility, pending-safe close buttons (`>= 44 px`), vertically centered alert icons, and Vercel-style sectioned settings cards.
- Zero regression to operational floor confirmation modals (`catalog`, `inventory`, `outbound`, `sandbox`, `topology`, and non-Danger-Zone `warehouses` dialogs).
- All nine operational roles can switch warehouses or open/launch `Sandbox Warehouse` from Warehouse Settings without gaining edit, reset, or delete privileges.

**Negative**
- Modifying shared `FormDialog`, `ConfirmDialog`, `ErrorAlert`, and `SelectField` touches all 11 domain modules, requiring full unit and desktop+mobile Playwright E2E regression verification.

**Neutral**
- `SettingsSectionCard` will be registered in `docs/design-system.md` as a new shared primitive during `/sdd:implement`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §5
- Related ADR: [[0002-use-hybrid-app-router-embedded-account-and-local-sidebar-state]]
