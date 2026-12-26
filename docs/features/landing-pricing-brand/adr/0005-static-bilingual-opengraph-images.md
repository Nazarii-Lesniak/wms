---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
ticket: "Step 10 — landing-pricing-brand"
---

# 0005 — Serve static bilingual OpenGraph PNG images instead of runtime ImageResponse generation

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Architect, Nazarii Lesniak

## Context

`spec.md` §6 requires localized OpenGraph preview images (`1200 × 630 px`) for both `uk` and `en` public routes (`/uk`, `/en`, `/uk/features`, `/en/features`, `/uk/pricing`, `/en/pricing`) so links shared in Telegram, Slack, LinkedIn, and GitHub display crisp branded `RackLoop` cards.

## Decision drivers

- Zero runtime compute overhead on Vercel Free (`$0` hosting ceiling).
- Full Ukrainian Cyrillic rendering reliability without bundling extra `.ttf`/`.woff` font binaries into serverless functions.
- Reliable static asset serving past `src/proxy.ts` (`matcher` excludes `.*\\..*` paths).
- Deterministic build across local Windows dev, GitHub Actions Linux CI, and Vercel production.

## Considered options

1. **Commit two pre-rendered static `1200 × 630` PNG assets (`public/og/rackloop-uk.png`, `public/og/rackloop-en.png`) referenced by `generateMetadata` per locale** — Zero serverless invocation cost, guaranteed crisp Cyrillic typography, instant CDN delivery, and trivial Playwright verification (`200` + PNG dimensions).
2. **Generate cards dynamically at runtime with `next/og` (`ImageResponse` / Satori)** — Allows updating text purely in code, but requires bundling custom Cyrillic font files into the route bundle, consumes serverless compute/memory on every crawler fetch, and risks Satori/SVG layout quirks across environments.

## Decision outcome

**Chosen:** Option 1. Static bilingual PNG assets in `public/og/` deliver identical visual quality, guaranteed Cyrillic rendering, zero runtime compute cost, and straightforward maintenance (regenerated only when brand identity or tagline changes).

## Consequences

**Positive**
- Zero serverless compute or cold-start latency when social preview bots scrape links.
- Guaranteed pixel-accurate `Manrope`/`Inter` Cyrillic rendering with `0` extra font binaries in the server bundle.
- Bypassed cleanly by `src/proxy.ts` matcher (`.*\\..*`) and verified directly via HTTP `200` check.

**Negative**
- Changing the `og:image` tagline after D4 copy edits requires regenerating the two PNG files once (acceptable for a stable portfolio brand card).

**Neutral**
- Both images share identical `RackLoop` Industrial Slate + Cobalt layout; only localized title/subtitle text differs between `uk` and `en`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §7
- Related ADR: [[0003-proxy-noindex-headers-and-direct-invalid-locale-404]]
