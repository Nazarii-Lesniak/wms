---
status: Living
tool: code
figma_file: ""
pen_file: ""
updated_at: "2026-12-25"
---

# Design system — RackLoop (wms)

> The project's **design canon**, produced once per repo by `design-system` and read by
> `ux-flows` / `screens` / `implement` / `review`. Committed — the tool choice and the inventory
> are team-wide, not per-developer. `architecture-map.md` §Frontend / UI foundation stays the
> inventory of the **code**; this file is the **design-side** canon (tool, posture, tokens,
> component inventory, cross-screen conventions). Refresh via `/sdd:design-system` when the
> foundation changes.

## Platform posture

- **Posture:** responsive-both — 100% functional parity across warehouse-floor mobile phones and dispatcher/manager desktop screens; every operational flow must work end-to-end on both viewports without desktop-only or hover-only traps.
- **Breakpoints / device classes:** Tailwind CSS v4 defaults — mobile (`< 768px`, single-column stacked cards, touch targets `>= 44px`, bottom/sheet drawers, reduced motion), tablet (`768px–1023px`, collapsible rail + compact grid), desktop (`>= 1024px`, resizable click-accordion sidebar + high-density tables and split views).

## Design tool

- **Tool:** code — inline markdown wireframes inside each feature's `docs/features/<slug>/screens.md` for MVP speed with zero external MCP dependency.
- **Library location:** the in-repo components under `src/shared/ui/` (customized shadcn/ui Radix primitives styled with Tailwind v4 `@theme` tokens) are the library.

## Brand identity

- **Service name:** `RackLoop` — concise, bilingual-friendly (`uk`/`en`) name referencing manual-rack warehouse operations and the closed-loop box cycle.
- **Visual direction:** **Industrial Slate + Cobalt** — high-contrast neutral slate surfaces, crisp cobalt accent, subtle rounding (`--radius-sm`/`md`/`lg`), full Light + Dark theme parity, and dense operational clarity without decorative clutter.
- **Animated logo concept (3D isometric box-loop):** Pure SVG/CSS + Motion `15.x` (`package.json:37`, no WebGL/Three.js) depicting three isometric 3D boxes in a continuous circular hoist → move → open/pack loop paired with the `RackLoop` wordmark, styled with Cobalt + Slate facet tokens; respects `prefers-reduced-motion` (renders a static isometric stack) and keeps continuous motion desktop-focused (`>= 1024 px`) with zero layout shift.

## Token source

- **Colors (Industrial Slate + Cobalt, Light + Dark):** Tailwind CSS v4 `@theme` semantic tokens in `src/app/globals.css:9-26` (Light) and `.dark` overrides in `src/app/globals.css:28-45` (Dark).
  - *Light theme:* surfaces `#ffffff` (`--color-surface`, `--color-surface-elevated`) / `#f8fafc` (`--color-surface-muted`), ink `#0f172a` / `#475569`, border `#e2e8f0`, Cobalt accent `#2563eb` (hover `#1d4ed8`, ink `#ffffff` — canonical brand target upgrading the initial `#1d4ed8`/`#1e40af` placeholder in Step 10).
  - *Dark theme:* surfaces `#0b1120` (`--color-surface`) / `#111827` (`--color-surface-muted`) / `#1e293b` (`--color-surface-elevated`), ink `#f8fafc` / `#94a3b8`, border `#334155`, Cobalt accent `#3b82f6` (hover `#60a5fa`, ink `#0b1120`). On `--color-surface-elevated` (`#1e293b`), use `#60a5fa` (`5.75:1`, WCAG AA pass) rather than `#3b82f6` (`3.98:1`) for normal text; on `--color-info-surface` (`#0c4a6e`) active-navigation surfaces, `#3b82f6` (`2.57:1`), `#60a5fa` (`3.72:1`), and `#38bdf8` (`4.42:1`) all fall below `4.5:1` for normal text — pair with high-contrast light ink (e.g., `#f8fafc` or `#93c5fd`) or a darker active-navigation surface so every text/UI pair meets WCAG 2.1 AA `>= 4.5:1` / `>= 3:1`.
  - *Semantic statuses:* paired ink + surface tokens for `info`, `success`, `warning`, and `danger` (`src/app/globals.css:19-26`, `src/app/globals.css:38-45`) — visually distinct from the Cobalt primary accent.
- **Spacing / sizing:** Tailwind CSS v4 spacing scale + subtle rounding radii — `src/app/globals.css:5-7` (`--radius-sm: 0.25rem`, `--radius-md: 0.375rem`, `--radius-lg: 0.5rem`), touch targets `>= 44px` (`min-h-11`).
- **Typography (Manrope + Inter):** Non-Geist, non-monospace bilingual font pairing loaded via `next/font/google` (`cyrillic` + `latin` subsets — verified in installed `next/font` font data; replaces `Plus Jakarta Sans` which lacked the standard `cyrillic` subset) — **Manrope** (`--font-display`, headings, hero, brand wordmark) and **Inter** (`--font-sans`, UI body, forms, tables — canonical brand target upgrading the initial `system-ui` fallback at `src/app/globals.css:4` in Step 10); tabular numerals (`tabular-nums`) required for stock counters, quantities, weights, and table metrics.

## Component inventory

> Shared UI primitives materialized under `src/shared/ui/` and `src/shared/labels/` across Steps 1–9. New features reuse these primitives first; any new shared primitive declared as `NEW: <name>` in `screens.md` is registered here by `/sdd:implement` with its `file:line` anchor.

| Component | Source (`file:line` / node / URL) | States it supports | Notes |
|---|---|---|---|
| `LocaleLayout` | `src/app/[locale]/layout.tsx:18` | default (`uk` / `en`) / not-found | Root bilingual `NextIntlClientProvider` shell with `suppressHydrationWarning` for `next-themes`. |
| `StatusPill` (precedent) | `src/app/[locale]/page.tsx:10` | info (static) | Initial subtle-rounded pill badge precedent; replaced by shared `StatusBadge` in `src/shared/ui/status-badge.tsx`. |
| `BaseCursorSurface` | `src/app/globals.css:44` | default / text-input | Enforces surface/ink tokens and input-safe default arrow cursor preserving text selection inside inputs/textareas. |
| `AuthCard` | `src/shared/ui/auth-card.tsx:11` | default / headerAction / footer | Centered responsive card container for auth (`SCR-01`/`SCR-02`), invite redemption (`SCR-03`), and onboarding (`SCR-04`). |
| `Button` | `src/shared/ui/button.tsx:26` | primary / secondary / ghost / danger / pending / disabled | Touch-safe (`min-h-11`, `>= 44px`) button with built-in pending/disabled double-submit guard. |
| `TextField` | `src/shared/ui/text-field.tsx:15` | default / invalid / hint / password toggle | Labeled input wiring `aria-invalid`, `aria-describedby` Zod error text, and accessible password visibility toggle. |
| `ErrorAlert` | `src/shared/ui/error-alert.tsx:22` | info / warning / error / action CTA | Persistent semantic alert banner with `role="alert"` and localized guidance. |
| `StatusBadge` | `src/shared/ui/status-badge.tsx:28` | neutral / info / success / warning / danger | Compact semantic pill pairing surface/ink contrast with a leading status dot (never color-only). |
| `PageSkeleton` | `src/shared/ui/page-skeleton.tsx:6` | card / table / shell | Layout-matched Suspense loading skeleton holding `CLS <= 0.1`. |
| `EmptyState` | `src/shared/ui/empty-state.tsx:9` | default / CTA | Structured title + concise operational explanation + single primary CTA block. |
| `WorkspaceShell` | `src/shared/ui/workspace-shell.tsx:41` | desktop expanded / collapsed icon-rail / resizable / mobile drawer | Responsive shell with click-accordion sidebar, click-triggered icon-rail Popovers, drag-resize, and mobile Dialog drawer. |
| `ActiveCartBanner` | `src/shared/ui/active-cart-banner.tsx:20` | hidden (`null`) / warning + resume CTA | Persistent non-overlapping cross-role active-work warning slot with Switch back & Resume action. |
| `DataTable` | `src/shared/ui/data-table.tsx:18` | desktop table / mobile stacked cards / empty | High-density `tabular-nums` sticky-header desktop table collapsing to stacked mobile cards `< 768px`. |
| `RoleCheckboxGroup` | `src/shared/ui/role-checkbox-group.tsx:20` | unchecked / checked / disabled / validation error | Accessible Radix Checkbox multi-select grid for the 9 canonical operational roles. |
| `ConfirmDialog` | `src/shared/ui/confirm-dialog.tsx:31` | default / verbatim confirmation / danger / pending | Accessible Radix Dialog supporting destructive confirmations (`Danger Zone` verbatim match, `Leave Warehouse`) and modal creation (`SCR-10`). |
| `Toast` | `src/shared/ui/toast.tsx:12` | hidden (`null`) / success / info / dismissible | Transient non-blocking accessible status notification (`aria-live="polite"`). |
| `SelectField` | `src/shared/ui/select-field.tsx:19` | default / placeholder / disabled / invalid / hint | Touch-safe (`min-h-11`) labeled `<select>` wiring `aria-invalid` and `aria-describedby` inline error feedback. |
| `TextAreaField` | `src/shared/ui/text-area-field.tsx:12` | default / required / counter (`N / 500`) / invalid / hint | Accessible multiline `<textarea>` with live `maxLength` counter and inline Zod error alert. |
| `FormDialog` | `src/shared/ui/form-dialog.tsx:26` | desktop modal / mobile bottom-sheet / error summary / pending / disabled | Multi-field scrollable Radix Dialog with `ErrorAlert` summary slot and sticky touch-safe footer actions. |
| `FilterBar` | `src/shared/ui/filter-bar.tsx:21` | desktop horizontal bar / mobile filter drawer (`>= 44px`) / active count / reset | URL-syncable search and multi-filter bar with collapsible mobile drawer and explicit Reset action. |
| `MediaThumbnail` | `src/shared/ui/media-thumbnail.tsx:16` | image / fallback placeholder / `sm` / `md` / `lg` | Fixed-dimension product thumbnail with non-blocking `onError` fallback placeholder (`CLS <= 0.1`). |
| `ImageUploadField` | `src/shared/ui/image-upload-field.tsx:18` | empty / selected / existing / remove-toggled / error / disabled | Touch-safe (`min-h-11`) submit-time raster file picker (`JPEG`/`PNG`/`WebP`) with preview & Remove toggle. |
| `CheckboxField` | `src/shared/ui/checkbox-field.tsx:11` | unchecked / checked / disabled / locked hint | Accessible Radix Checkbox row (`min-h-11`) with label, helper description, and post-use lock support. |
| `SettingsSectionCard` | `src/shared/ui/settings-section-card.tsx:16` | default / danger / with-footer / without-footer | Structured sectioned card (heading, description, control body, muted footer guidance + right-aligned action) shared across Account Settings (`SCR-08`/`SCR-09`) and Warehouse Settings (`SCR-10`). |
| `BarcodeScanInput` | `src/shared/ui/barcode-scan-input.tsx:26` | wedge enter / scan button / camera / simulate / matched / not-found | 3-way barcode scanner input (USB keyboard-wedge, camera trigger, and 1-tap Simulate Scan). |
| `LabelPrintDialog` | `src/shared/labels/label-print-dialog.tsx:164` | default / metadata picker / `shipping_parcel` (`1/N..N/N`, Code128/QR, non-mutating `Packed` re-print) / custom mm / A4 <= 50 / validation error / PDF download | Browser-local vector Code128/QR SVG preview & `pdf-lib` PDF generator shared across `inbound`, `outbound`, and `tasks`. |
| `MetricCard` | `src/shared/ui/metric-card.tsx:22` | default / tone (`neutral`/`info`/`success`/`warning`/`danger`) / linked (`min-h-11`) | KPI summary card with `tabular-nums`, semantic status dot, and optional navigation link. |
| `ZoneFillBarChart` | `src/shared/ui/zone-fill-bar-chart.tsx:18` | populated / zero-capacity (`—`) / `Soft Freeze` badge | Accessible CSS progress bars per `Storage` `Zone` with `tabular-nums` capacity counts. |
| `AbcParetoChart` | `src/shared/ui/abc-pareto-chart.tsx:16` | populated / zero-volume empty guard | Zero-dep responsive SVG `viewBox` Pareto bars + cumulative curve + `80%`/`95%` lines + `sr-only` table. |
| `DailyFlowChart` | `src/shared/ui/daily-flow-chart.tsx:37` | populated / continuous zero days / partial today / empty | Zero-dep responsive SVG `viewBox` multi-series line chart + `sr-only` table. |
| `RackLoopLogo` | `src/shared/ui/rackloop-logo.tsx:54` | static (`32×32`, `160×160` mobile) / hero animated (`200×200` desktop `>= 1024 px`, `reducedMotion="user"`) | Pure SVG + Motion 15 3-box isometric loop mark with optional `Manrope` wordmark and fixed layout boxes (`CLS = 0`). |
| `PublicHeader` | `src/shared/ui/public-header.tsx:34` | guest / signed-in / mobile drawer (`< 768 px`) | Sticky bilingual public header with path-preserving locale switch, theme toggle, and touch-safe (`min-h-11`) mobile menu. |
| `PublicFooter` | `src/shared/ui/public-footer.tsx:10` | default (`uk` / `en`) | Uncluttered bilingual footer linking to product overview, pricing, auth, and GitHub repo. |
| `SimulatedUpgradeDialog` | `src/shared/ui/simulated-upgrade-dialog.tsx:29` | disclose (1-step) | Single-step portfolio concept-simulation Radix Dialog with zero payment inputs, full-width primary CTA, no Cancel button, and `>= 44 px` close button. |
| `CommandPalette` | `src/shared/ui/command-palette.tsx:86` | empty query / filtered / empty match / dismissed | In-memory role-filtered Radix Dialog (`event.code === "KeyK"`), bilingual aliases, scanner-safe guard, focus trap & trigger restore. |
| `LocalTimestamp` | `src/shared/ui/local-timestamp.tsx:62` | valid (`dd.mm.yyyy` + `HH:mm` + `UTC` tooltip) / null or invalid (`—`) | Hydration-safe browser-local two-line timestamp primitive with `tabular-nums` fixed width and exact ISO/UTC hover tooltip. |

## Interaction & writing conventions

- **Tables:** Compact high-density tables on desktop (`>= 768px`) with sticky headers, right-aligned `tabular-nums` stock/quantity columns, explicit sort indicators, and visible row actions (never hover-only); below `768px`, rows collapse into stacked operational cards exposing the same fields and actions.
- **Filters:** Single horizontal filter bar above tables and task queues on desktop (collapsible filter drawer/sheet on mobile) with search input (SKU, barcode, document, bin), quick status/role filter chips, and an explicit reset action; persist active filters in URL search params so views survive refresh and sharing.
- **Scanning & input forms:** Barcode-enabled flows provide the 3-way input pattern — focused USB keyboard-wedge text input (Enter submits), mobile camera scan trigger, and a 1-tap "Simulate Scan" button for solo evaluation; use `useActionState` for simple single-entity mutations and `react-hook-form` + `@hookform/resolvers` (`^5.0.0`) + Zod 4 for multi-line forms; label all quantity inputs with base UoM / packaging conversion context.
- **Status badges:** Compact subtle-rounded pills (`--radius-md`) pairing semantic surface/ink contrast with a text label and optional leading dot/icon (never color-only): neutral (`Draft`, `New`, `Created`), info/accent (`Expected`, `Allocated`, `Queued`), active (`In Receiving`, `In Picking`, `In Progress`, `Checked`, `Packed`), success (`Received`, `Picked`, `Shipped`, `Completed`, `Closed`), warning (`Discrepancy`, `Short-Picked`, `Partially Fulfilled`, `Frozen`), danger (`Cancelled`, `Quarantine`, `Defect`).
- **Errors:** Map typed `AppErrorCode` values (`src/shared/errors/index.ts:1-10`) to localized `uk`/`en` messages and never expose raw SQL or stack traces — inline field errors for `VALIDATION_ERROR`, persistent in-form/terminal alert banners with next-step guidance for operational blocks (`INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, `TASK_ALREADY_CLAIMED`, `QUOTA_EXCEEDED`), transient toasts for async action feedback, and section-level error states with retry CTA for failed loads.
- **Empty states:** Concise title + one-line operational explanation + single primary CTA (e.g. create document, reset filters, or seed Sandbox) — no decorative filler illustrations.
- **Loading:** Layout-matched Suspense skeletons mirroring final table/card geometry (`PageSkeleton`); button-level pending spinners/disabled states on form submission to prevent double-submits.
- **Validation:** Validate on submit and on blur for touched fields; attach Zod error messages directly beneath the offending input (`aria-invalid` + `aria-describedby`) and summarize multi-line form errors at the top of the form.
- **Microcopy tone:** Operational, concise, and unambiguous in both Ukrainian (`uk`, default) and English (`en`) using canonical WMS glossary terms (never raw internal codes or slang); meaningful UI copy requires owner approval per feature.
