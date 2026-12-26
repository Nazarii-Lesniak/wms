---
id: T3
title: "Roll out WCAG-compliant brand tokens, Manrope/Inter fonts, and base layout metadata"
layer: "ui"
deps: []
blocks: ["T4", "T5", "T6", "T9", "T10", "T11"]
acs: ["AC-07"]
files_hint: ["src/app/globals.css", "src/app/[locale]/layout.tsx"]
owner: "Frontend Lead"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Roll out WCAG-compliant brand tokens, Manrope/Inter fonts, and base layout metadata

## Place in the sequence

- **Blocked by:** None · **Blocks:** T4, T5, T6, T9, T10, T11 · **Wave:** 1 (foundation, parallel with T1 and T2).
- **Lane:** Own lane (`src/app/globals.css`, `src/app/[locale]/layout.tsx`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** consistent `RackLoop` branding, crisp Ukrainian and English typography with tabular numeric alignment, high-contrast Light and Dark themes, and a lightweight static logo mark inside mobile headers and the sidebar
> **So that** the entire operational interface feels cohesive, readable, and battery-friendly during long shifts on both phones and desktops.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task updates the global Industrial Slate + Cobalt color tokens with WCAG-compliant active-nav/elevated Cobalt text pairs and loads full-Cyrillic `Manrope` + `Inter` fonts inside `LocaleLayout`.

## Inlined context

> Add dedicated semantic tokens (`--color-accent-text`, `--color-nav-active-surface`, `--color-nav-active-ink`) + `next/font/google` `Manrope`/`Inter` (verified full `cyrillic` + `latin` subsets) — Light `#2563eb` accent / `#1d4ed8` hover / `#1d4ed8` text on `#eff6ff` active surface; Dark `#3b82f6` accent / `#60a5fa` `--color-accent-text` on `#1e293b` (`5.75:1`), `#93c5fd` or `#f8fafc` ink on `#172554` / `#1e3a8a` active surface.
>
> — `adr/0004-semantic-wcag-brand-tokens-and-svg-motion-logo.md §Decision outcome, abridged` · full text: [ADR-0004](../adr/0004-semantic-wcag-brand-tokens-and-svg-motion-logo.md)

> **Hard rule:** `src/app/[locale]/layout.tsx` sets base `metadataBase` / default title only — never global public OpenGraph or `hreflang` alternates (so private routes never leak public SEO tags).
>
> — `sad.md §5, Internal decomposition, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read [design-system.md](../../../design-system.md) · [ADR-0004](../adr/0004-semantic-wcag-brand-tokens-and-svg-motion-logo.md) · [globals.css](../../../../src/app/globals.css) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-07 — happy path

> **Given** a `Public Visitor` views any public page (landing, product overview, or pricing) or an `Account Holder` uses any workspace screen, authentication screen, onboarding screen, or account settings screen in either Ukrainian or English and switches between Light and Dark themes
> **When** headings, body copy, numeric stock tables, navigation links, and the brand mark render
> **Then** the system displays the `RackLoop` wordmark and static lightweight logo mark in workspace, authentication, onboarding, and account headers and sidebar, applies the Industrial Slate + Cobalt color tokens with readable contrast on elevated and active-navigation surfaces, renders Ukrainian Cyrillic headings and English text seamlessly in matching display and body fonts without mismatched system fallback glyphs, and keeps numeric counters aligned in tabular figures.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Update `src/app/globals.css` with canonical Light (`#2563eb` accent, `#1d4ed8` hover) and Dark (`#3b82f6` accent, `#60a5fa` hover) tokens plus `--color-accent-text`, `--color-nav-active-surface`, and `--color-nav-active-ink` in both `@theme` and `.dark`.
- [ ] Map `--font-display` and `--font-sans` CSS variables in `src/app/globals.css` and keep `BaseCursorSurface` input-safe cursor rules intact.
- [ ] Load `Manrope` (`variable: "--font-display"`, `subsets: ["cyrillic", "latin"]`) and `Inter` (`variable: "--font-sans"`, `subsets: ["cyrillic", "latin"]`) via `next/font/google` in `src/app/[locale]/layout.tsx`.
- [ ] Attach font variable classes to `<html>` (preserving `suppressHydrationWarning`) and keep `generateMetadata` limited to `metadataBase` and default localized title (no public OG/`hreflang`).

## Edge cases

| Case | Behaviour |
|---|---|
| Ukrainian-specific glyphs (`І і Ї ї Є є Ґ ґ`) | Rendered from `cyrillic` subset of `Manrope`/`Inter` with zero build warnings or mixed fallback glyphs. |
| Dark mode active-nav link | Uses `--color-nav-active-ink` on `--color-nav-active-surface` (`>= 4.5:1`), never `#3b82f6` on `#0c4a6e` (`2.57:1`). |

## Definition of Done

- [ ] Automated contrast check confirms Light and Dark `--color-accent-text` on `--color-surface-elevated` and `--color-nav-active-ink` on `--color-nav-active-surface` meet WCAG 2.1 AA `>= 4.5:1`
- [ ] `pnpm build` loads `Manrope` and `Inter` with `cyrillic` + `latin` and 0 font warnings
- [ ] `src/app/[locale]/layout.tsx` emits no global public OG/`hreflang` on child routes
- [ ] `pnpm typecheck` + `pnpm lint` clean
