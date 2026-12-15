---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-15"
feature_size: "M"
ticket: "roadmap-step-6-inbound-receiving"
---

# 0006 — Render vector barcodes and PDF labels locally in the browser

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Nazarii Lesniak, Architect

## Context

AC-06 and AC-07 require on-demand printing of crisp vector `SKU` and `Bin` labels—Code128 for `Bin` addresses and non-batch `SKU`s, structured QR payloads (`SKU`, `Batch`, expiry) for batch-bearing labels—across thermal presets (`58x40 mm`, `100x50 mm`), custom millimeter dimensions, and A4 sheets (up to 50 labels/sheet) in both `uk` (Cyrillic) and `en`, locally in the browser without blocking receiving when no printer is connected.

## Decision drivers

- Spec §6 NFR: p95 ≤ 400 ms for client-side barcode decode & vector PDF label generation (up to 50 labels per sheet).
- Spec §2 Constraints: `$0/mo` Vercel Free ceiling (no third-party print/barcode SaaS, minimal serverless compute/bundle bloat).
- Spec §6.1 Security: untrusted characters in `SKU` names, `Batch` codes, or notes must be safely escaped/encoded before vector barcode and PDF generation.
- AC-06: preserve all unsaved receiving form state across preview and PDF download on both mobile and desktop.

## Considered options

1. **100% browser-local vector SVG + PDF generation in `src/shared/labels/` (`jsbarcode` + `qrcode` + `pdf-lib` with embedded Cyrillic/Unicode font subset, lazy-loaded)** — Render SVG previews and exact-millimeter vector PDFs directly in the client browser via a shared pure-client utility (zero module imports, allowing both `inbound/presentation` and `tasks/presentation` to launch `SCR-04` without Biome `noImportCycles` violations).
2. **Server-side PDF generation via Next.js Route Handler** — Generate PDFs on the server and stream `application/pdf` responses to the browser.
3. **Browser HTML/CSS `@media print` only** — Render DOM labels and rely exclusively on `window.print()` without generating a downloadable PDF file.

## Decision outcome

**Chosen:** Option 1 (100% browser-local vector SVG + PDF generation). It keeps server compute at zero, works reliably across mobile and desktop browsers with exact millimeter page boxes and barcode quiet zones, preserves unsaved receiving form state inside a modal/drawer (`SCR-04`), and stays within the 400 ms client-side budget.

## Consequences

**Positive**
- Zero Vercel serverless CPU or bandwidth cost for label generation; works even when no physical printer is attached.
- Exact millimeter dimensions, mandatory quiet zones, deterministic text truncation, and Cyrillic (`uk`) glyph fidelity in generated PDFs.

**Negative**
- Adds ~150–250 KB of lazy-loaded client JavaScript plus an embedded Unicode font asset (loaded dynamically only when `SCR-04` opens).
- Requires unit/E2E verification of Code128/QR encoding and string sanitization in both `uk` and `en`.

**Neutral**
- Custom millimeter bounds (default `30..210 mm` width, `20..297 mm` height) remain configurable constants to be finalized before `sdd:screens` per Spec §8 Open Question #1.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0002-use-hybrid-rsc-and-idle-gated-tanstack-query-polling]]
