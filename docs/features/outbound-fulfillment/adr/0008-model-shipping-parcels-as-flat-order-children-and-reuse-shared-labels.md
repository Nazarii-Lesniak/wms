---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-21"
feature_size: "L"
ticket: "Step 7 — outbound-fulfillment"
---

# 0008 — Model Shipping Parcels as flat order children and reuse browser-local src/shared/labels

- **Status:** Accepted
- **Date:** 2026-12-21
- **Deciders:** Architect, Nazarii Lesniak

## Context

`outbound-fulfillment` requires `Packer` users to pack `Checked` orders into `1..N` numbered `Shipping Parcel` packages (`1/N..N/N`), print on-demand thermal (`58x40 mm`, `100x50 mm`), custom-dimension (`30..210 mm` × `20..297 mm`), or A4 vector Code128/QR labels without blocking packing (and allow `Packer` or `Loader / Shipper` to re-print while `Packed`), and require `Loader / Shipper` to scan every distinct parcel before `Shipped` (AC-09, AC-10, AC-11). Meanwhile, `spec.md` §3 explicitly excludes nested LPN container hierarchies (`Pallet -> Box -> SKU`).

## Decision drivers

- Spec §3 Non-goals: no nested LPN container hierarchies or external printer hardware bridges.
- Spec §6 NFR: p95 ≤ 400 ms client-side vector PDF generation (up to 50 labels); `$0` hosting ceiling.
- Spec §6.1 Security: safe escaping/encoding of untrusted `Partner` names, order numbers, `SKU` names, and notes before barcode/PDF generation.
- `docs/roadmap.md` Open Decision D2: reuse Step 6's `src/shared/labels/` vector generator across inbound and outbound.

## Considered options

1. **Flat `outbound_shipping_parcels` + `outbound_shipping_parcel_items` child tables + extend `src/shared/labels/` (`LabelPrintDialog`)** — Store `1..N` parcels directly under `outbound_orders` with unique warehouse-scoped parcel barcodes (immutable once `Checked -> Packed`), and extend `src/shared/labels/` with a `shipping_parcel` payload mode reusing `jsbarcode`, `qrcode`, `pdf-lib`, and Cyrillic canvas/transliteration handling.
2. **Build a dedicated parcel label generator inside `src/modules/outbound/presentation/`** — Duplicate PDF/barcode rendering logic for outbound parcels.

## Decision outcome

**Chosen:** Option 1. Flat order-child parcel tables enforce 100% unit assignment and complete `1/N..N/N` scan verification without LPN nesting overhead, and extending `src/shared/labels/` avoids duplicating `pdf-lib`/Code128/QR code and preserves Biome's `noImportCycles` boundary.

## Consequences

**Positive**
- Zero duplication of thermal/custom/A4 vector PDF layout, quiet-zone enforcement, and text sanitization.
- Non-mutating `Packed` re-printing works identically from `SCR-01`, `SCR-06`, and `SCR-08` via the shared `SCR-07` modal/bottom-sheet.

**Negative**
- `src/shared/labels/` grows a third entity mode (`shipping_parcel` alongside `sku`/`batch` and `bin`) and must keep zero imports from any `src/modules/*` domain.

**Neutral**
- Parcel contents and count `N` lock atomically on `Checked -> Packed`; post-pick cancellation of a `Packed` order voids the parcels and spawns `Putback Task` records from the `Expedition` `Bin` per `(origin, SKU, optional Batch)`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0002-use-hybrid-rsc-client-scan-buffers-and-idle-gated-polling]]
