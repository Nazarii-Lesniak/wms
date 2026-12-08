---
id: T5
title: "Populate approved uk/en microcopy catalogs and Light/Dark @theme tokens"
layer: "ui"
deps: []
blocks: ["T11"]
acs: ["AC-01", "AC-02", "AC-12"]
files_hint:
  - "messages/uk.json"
  - "messages/en.json"
  - "src/app/globals.css"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Populate approved uk/en microcopy catalogs and Light/Dark @theme tokens

## Place in the sequence

- **Blocked by:** none · **Blocks:** T11 — Build 13 shared UI primitives in `src/shared/ui/` and register them in `docs/design-system.md` · **Wave:** 1 (runs in parallel with T1, T3, T4).
- **Lane:** own lane.

## Why (user story)

> **As an** Account Holder
> **I want** an adaptive bilingual workspace shell with a collapsible and resizable click-accordion sidebar on desktop, a full navigation drawer on mobile, Light and Dark themes, `uk` and `en` language switching, bottom-left account controls (profile, logout, plan limits link), and layout-matched loading skeletons
> **So that** every operational and administrative control works identically on a phone and a desktop screen.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task populates the owner-approved Ukrainian (`uk`, default) and English (`en`) translation catalogs for all `SCR-01`–`SCR-10` screens and extends `src/app/globals.css` with Light/Dark `.dark` semantic surface, ink, border, status, warning, and danger `@theme` tokens.

## Inlined context

> **Reused design-system foundations:** `LocaleLayout` (`src/app/[locale]/layout.tsx:18`), `BaseCursorSurface` (`src/app/globals.css:15`), Tailwind CSS v4 `@theme` tokens (`src/app/globals.css:4-12`: `--font-sans`, `--radius-sm/md/lg`, `--color-surface`, `--color-surface-muted`, `--color-ink`, `--color-ink-muted`, `--color-accent`). Light + Dark `.dark` overrides and semantic status/danger/warning/success tokens extend `src/app/globals.css`.
>
> — `docs/design-system.md §Token source & §Component inventory, abridged` · full text: [design-system.md](../../../design-system.md)

> **Approved microcopy (roles & critical errors):**
> - Roles (`uk` / `en`): `system_administrator` (Системний адміністратор / System Administrator), `warehouse_manager` (Керівник складу / Warehouse Manager), `wms_operator` (Оператор WMS / WMS Operator), `receiver` (Приймальник / Receiver), `picker` (Комплектувальник / Picker), `checker` (Контролер / Checker), `packer` (Пакувальник / Packer), `loader` (Вантажник-відвантажувач / Loader), `inventory_auditor` (Інвентаризатор / Inventory Auditor).
> - Critical errors (`auth.invalid_credentials`, `auth.rate_limited`, `auth.unverified_email_collision`, `auth.google_email_collision`, `warehouses.direct_add_unavailable`, `warehouses.seat_quota_reached`, `warehouses.owned_warehouse_quota_reached`, `warehouses.danger_zone_warning`, `warehouses.confirmation_name_mismatch`, `warehouses.owner_cannot_leave`) must match `screens.md` verbatim.
>
> — `screens.md §Approved bilingual microcopy (uk / en), abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `0 px` horizontal overflow at `360 px` viewport in both `uk` and `en`; `BaseCursorSurface` must preserve text selection under the default arrow cursor; `uk` and `en` message catalogs must have identical key trees with zero missing keys.
>
> — `spec.md §6 & AC-12, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [screens.md](../screens.md) · [design-system.md](../../../design-system.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-02 — error

> **Given** an unauthenticated visitor on the sign-in or registration screen
> **When** the visitor submits malformed registration fields or invalid credentials
> **Then** the system blocks the request and displays clear, localized, plain-language validation messages beneath the offending inputs without exposing raw internal errors.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — happy path

> **Given** an authenticated `Account Holder` using the workspace shell on either a desktop screen or a narrow mobile phone
> **When** the `Account Holder` switches warehouses or initiates creating their first owned `Custom Warehouse` (when owning 0) via the shell warehouse switcher, expands or collapses role-filtered navigation groups (live Step 2 destinations plus localized empty-state placeholders for upcoming WMS modules), collapses or resizes the desktop sidebar, opens the mobile navigation drawer, switches Light or Dark theme, switches language between `uk` and `en`, or uses bottom-left account settings (editing display name, username, password change or setup, explicit Google sign-in linking, viewing current Free-tier quota usage with a link to the future Pricing page, and logging out of the current session)
> **Then** every control is accessible via click or tap with identical functionality across desktop and mobile, displays layout-matched loading skeletons while loading, preserves text selection under the default arrow cursor, and renders Ukrainian and English labels without horizontal overflow or hidden controls.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Populate `messages/uk.json` and `messages/en.json` with identical nested namespaces (`auth`, `invite`, `onboarding`, `shell`, `roles`, `staff`, `warehouseSettings`, `account`, `errors`, `common`) using the verbatim approved copy from `screens.md`
- [ ] Extend `src/app/globals.css` with Light and `.dark` CSS custom properties for semantic borders, muted surfaces, info/success/warning/danger surfaces & inks while preserving `BaseCursorSurface`
- [ ] Add a unit test verifying `messages/uk.json` and `messages/en.json` have 100% key parity and zero empty strings

## Edge cases

| Case | Behaviour |
|---|---|
| Key added to `messages/en.json` but missing in `messages/uk.json` | Key-parity unit test fails in `pnpm test:unit` |
| Dark mode toggled via `next-themes` (`.dark` class on `<html>`) | Semantic CSS variables switch cleanly without hydration mismatch (`suppressHydrationWarning`) |

## Definition of Done

- [ ] Unit test verifying 100% key parity between `messages/uk.json` and `messages/en.json` passes via `pnpm test:unit`
- [ ] All 9 role labels and all 10 critical error/warning messages match `screens.md` §Approved bilingual microcopy verbatim
- [ ] Light and `.dark` semantic tokens are defined in `src/app/globals.css` without breaking `BaseCursorSurface`
- [ ] `pnpm typecheck` and `pnpm lint` clean
