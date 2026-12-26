---
id: T12
title: "Register 5 new UI primitives in docs/design-system.md"
layer: "docs"
deps: ["T4", "T5", "T6", "T10"]
blocks: ["T13"]
acs: ["AC-07", "AC-14"]
files_hint: ["docs/design-system.md"]
owner: "Frontend Lead"
estimate: "S"
context_budget: "S"
status: "done"
step: "COMMIT"
---

# T12 — Register 5 new UI primitives in docs/design-system.md

## Place in the sequence

- **Blocked by:** T4, T5, T6, T10 · **Blocks:** T13 (verification suite) · **Wave:** 4 (parallel with T7 and T8).
- **Lane:** Own lane (`docs/design-system.md`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** consistent `RackLoop` branding, crisp Ukrainian and English typography with tabular numeric alignment, high-contrast Light and Dark themes, and a lightweight static logo mark inside mobile headers and the sidebar
> **So that** the entire operational interface feels cohesive, readable, and battery-friendly during long shifts on both phones and desktops.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task closes the design-system loop by registering the 5 newly built shared primitives with exact `file:line` anchors in `docs/design-system.md`.

## Inlined context

> `screens.md §New components`: `RackLoopLogo`, `PublicHeader`, `PublicFooter`, `SimulatedUpgradeDialog`, and `CommandPalette` — `implement` registers each back into `docs/design-system.md §Component inventory` with its `file:line` anchor once materialized.
>
> — `screens.md §New components, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read [design-system.md](../../../design-system.md) · [screens.md](../screens.md) and follow it. Do not guess.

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

### AC-14 — domain invariant

> **Given** the engineering-operational bilingual copy batch for `RackLoop` (landing sections, product overview, pricing matrix, command palette labels/keywords, and recovery screens) is prepared for release
> **When** translation completeness and brand consistency are verified across Ukrainian and English
> **Then** both languages have 100% key parity with zero untranslated placeholder strings, zero stale "coming soon" labels for the pricing page, zero claims of out-of-scope enterprise features (such as live billing, wave picking, nested LPN hierarchies, or EDI), and exact quota numbers matching the enforced Free-tier limits.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add rows for `RackLoopLogo`, `PublicHeader`, `PublicFooter`, `SimulatedUpgradeDialog`, and `CommandPalette` in `docs/design-system.md §Component inventory` with exact `file:line` anchors and supported states.
- [ ] Update token note in `docs/design-system.md §Token source` with the shipped `--color-accent-text`, `--color-nav-active-surface`, and `--color-nav-active-ink` anchors and `updated_at`.

## Edge cases

| Case | Behaviour |
|---|---|
| Stale placeholder line reference | Verify exact export line numbers from disk before updating `docs/design-system.md`. |

## Definition of Done

- [ ] All 5 new primitives registered with real `file:line` anchors in `docs/design-system.md`
- [ ] Token source section reflects shipped Light/Dark contrast tokens
