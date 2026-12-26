---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
ticket: "Step 10 — landing-pricing-brand"
---

# 0004 — Add WCAG-compliant active-nav/elevated Cobalt tokens and one SVG + Motion 15 RackLoop logo primitive

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Architect, Nazarii Lesniak

## Context

Verified WCAG 2.1 luminance checks revealed that the existing Dark-mode active navigation class (`bg-[var(--color-info-surface)] text-[var(--color-accent)]` in `workspace-shell-client.tsx:418`) yields only `2.57:1` contrast (`#3b82f6` on `#0c4a6e`), and even `#60a5fa` (`3.72:1`) or `#38bdf8` (`4.42:1`) fall below `4.5:1` for normal text on `#0c4a6e`. Meanwhile, `docs/design-system.md` upgrades typography to `Manrope` + `Inter` (verified full `cyrillic` + `latin` subsets) and introduces the 3D isometric 3-box loop logo across landing, auth, onboarding, account, and workspace chrome. `motion` (`^15.0.1`) is already installed in `package.json:37`.

## Decision drivers

- WCAG 2.1 AA `>= 4.5:1` normal text and `>= 3:1` UI boundaries across both Light and Dark themes (`spec.md` §6, `AC-07`).
- Full Ukrainian Cyrillic glyph coverage (`А–Я а–я І і Ї ї Є є Ґ ґ`) with zero font fallback mismatch (`spec.md` §6).
- `CLS <= 0.1` with fixed breakpoint squares (`200 × 200 px`, `160 × 160 px`, `32 × 32 px`) and zero continuous keyframes on `< 1024 px`, compact chrome, or `prefers-reduced-motion: reduce` (`spec.md` `AC-02`).
- Zero new npm dependencies and `$0` runtime budget (no WebGL/Three.js).

## Considered options

1. **Add dedicated semantic tokens (`--color-accent-text`, `--color-nav-active-surface`, `--color-nav-active-ink`) + `next/font/google` `Manrope`/`Inter` + single shared `RackLoopLogo` primitive (SVG + Motion 15 desktop hero, static variant elsewhere)** — Fixes active-nav and elevated-card contrast without distorting semantic `--color-info-surface` alerts elsewhere, uses the already-installed `motion` package, and keeps static chrome zero-overhead.
2. **Globally darken `--color-info-surface` in `.dark` to accommodate `#3b82f6`** — Touches unrelated `ErrorAlert` / `StatusBadge` info tones across Steps 2–9 and still leaves `#3b82f6` failing `4.5:1` on `--color-surface-elevated` (`#1e293b`, `3.98:1`).
3. **Pure CSS `@keyframes` only for the 3D isometric logo without Motion 15** — Slightly smaller JS on the landing hero, but harder to orchestrate coordinated 3-box hoist/move/open/pack phasing and `MotionConfig reducedMotion="user"` parity cleanly.

## Decision outcome

**Chosen:** Option 1. Dedicated tokens cleanly isolate active-navigation and elevated-text contrast (e.g., Light `#1d4ed8` text / `#eff6ff` active surface, Dark `#93c5fd` or `#f8fafc` ink on `#172554` / `#1e3a8a` active surface and `#60a5fa` for `--color-accent-text` on `#1e293b` at `5.75:1`), `Manrope` + `Inter` guarantee crisp Cyrillic, and one `RackLoopLogo` primitive guarantees brand consistency across `SCR-01`–`SCR-07`.

## Consequences

**Positive**
- Every Light/Dark token pair passes WCAG 2.1 AA `>= 4.5:1` without regressing semantic `info` badges/alerts.
- Reuses already-installed `motion` `^15.0.1` (`0` new packages) while keeping mobile/tablet/sidebar completely static (zero continuous motion overhead).
- Single `RackLoopLogo` primitive prevents visual drift across public, auth, onboarding, account, and workspace surfaces.

**Negative**
- Changing global fonts and `--color-accent` subtly alters text wrapping across existing screens (requires visual smoke verification on desktop and mobile Playwright profiles).
- Adds a small Client Component boundary exclusively for the animated hero variant (`>= 1024 px`).

**Neutral**
- `src/app/globals.css` remains the sole token source per `docs/design-system.md`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §8
- Related ADR: [[0001-hybrid-ssr-public-pages-on-web-frontend]]
