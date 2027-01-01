---
status: living
updated_at: "2027-01-01"
---

# Roadmap — wms

> **A decomposition, not a promise.** The overall idea broken into incremental steps: what each
> step is, where it comes from, how big it is — or that nobody has looked at it yet — and in which
> order, and parallel lanes, we walk them. **No dates** (except shipped history), **no scores** —
> order is the prioritization. The *solution* for any step lives in its `docs/features/<slug>/`
> spec, not here.

## Destination

A technical evaluator or small manual-rack warehouse team can run a full, bilingual (`uk`/`en`) mobile-and-desktop warehouse loop—from multi-tenant role setup, 5-level bin topology, and SKU catalog through ACID three-counter inventory ledger tracking, ASN receiving with putaway, and FEFO snake-route picking, packing, and shipping—reconciling every stock movement to zero discrepancy on a `$0` Vercel + Neon stack.

## Steps

| # | Step | Source | Size | Status |
|---|---|---|:---:|---|
| 1 | Project scaffold & engineering foundation (`_scaffold`: Next.js 16, TS 7, Biome 2 boundaries, Drizzle dual-driver Postgres 18 + paired SQL migrations, `next-intl` `uk`/`en`, Vitest/Playwright smoke tests, CI, `AGENTS.md`) | `docs/architecture-map.md` `## Stack` | S | shipped |
| 2 | Auth, multi-tenant warehouses & 9-role workspace shell (Better Auth Google/Email/Username, `warehouse_id` isolation, owned-only Free quotas for 1 custom warehouse + 5 seats, 9 fixed operational roles + `Warehouse Owner`, scoped Role Switcher + Active Task/Cart banner, Owner-only verbatim Danger Zone delete, adaptive mobile/desktop shell with click-accordion sidebar, themes, `uk`/`en` switch) — [`auth-warehouses-shell`](features/auth-warehouses-shell/spec.md) | `docs/idea-brief.md` `## 3. Users`, `## 5. Out of scope` | M | shipped |
| 3 | Warehouse topology & 5-level bin addressing (zones, `Zone -> Aisle -> Rack -> Tier -> Slot` hierarchy, weight/dimension limits, static/dynamic modes, `pick_sequence` ordering, soft `is_frozen` lock/unblock, 100-bin Free quota) — [`warehouse-topology`](features/warehouse-topology/spec.md) | `docs/idea-brief.md` `## 3. Users`, `## 5. Out of scope` | M | shipped |
| 4 | SKU catalog, packaging conversions, batches & partners (SKUs under 200-SKU Free quota, categories, `SKU_Packaging` base-UoM conversions, batch/expiry tracking & batch holds, suppliers/clients directory, optional ≤2 MB thumbnail via `StoragePort`) — [`sku-catalog-partners`](features/sku-catalog-partners/spec.md) | `docs/idea-brief.md` `## 3. Users`, `## 5. Out of scope` | M | shipped |
| 5 | ACID three-counter inventory ledger & movement engine (`Stock_Quant` on-hand/allocated/expected, immutable zero-sum `Stock_Ledger`, virtual transit/system locations `cart_user_<id>` / `external_supplier` / `shipped` / `lost_and_found`, deterministic `FOR UPDATE` locking, static-bin & rule-based putaway suggestion, FEFO/FIFO allocation, manual bin-to-bin moves & stock view) — [`inventory-ledger`](features/inventory-ledger/spec.md) | `docs/idea-brief.md` `## 2. Problem`, `## 5. Out of scope` | L | shipped |
| 6 | Inbound ASN receiving, quarantine & putaway tasks (`Draft -> Expected -> In Receiving -> Received/Discrepancy -> Closed`, 3-way barcode input with USB wedge / camera / 1-tap Simulate Scan, batch/expiry entry, defect/quarantine/surplus/shortage Reason Codes, SKU/bin label printing, `FOR UPDATE SKIP LOCKED` task queue for rule-suggested putaway with soft-frozen bin redirection) — [`inbound-receiving`](features/inbound-receiving/spec.md) | `docs/idea-brief.md` `## 3. Users`, `## 5. Out of scope` | M | shipped |
| 7 | Outbound orders, FEFO snake-picking, packing & shipping (`New -> Allocated -> In Picking -> Picked -> Checked -> Packed -> Shipped` / `Cancelled`, VIP priority, bound transit reservations across `cart -> pack_station -> expedition`, `pick_sequence` snake-route picking, `short-pick` soft-freeze + alternate re-allocation / Short-Shipped completion, distinct Checker & Packer verification + package labels, Loader/Shipper final write-off, post-pick `Cancelled` mandatory `Putback` task) — [`outbound-fulfillment`](features/outbound-fulfillment/spec.md) | `docs/idea-brief.md` `## 3. Users`, `## 5. Out of scope` | L | shipped |
| 8 | Blind cycle counts, short-pick recounts & supervisor audit adjustments (manual `Cycle Count Campaign` launches + `Short-Pick` `Blind Recount Task` queue, full-`Bin` blind counting with `Unmatched Finding` capture & secrecy redaction, origin-tagged `Freeze Hold` coexistence, whole-`Bin` `Discrepancy Adjustment` review with `lost_and_found` & `Quarantine` routing, `Account Holder` segregation of duties, stalled recount reclaim) — [`cycle-counts-audit`](features/cycle-counts-audit/spec.md) | `docs/idea-brief.md` `## 3. Users`, `## 5. Out of scope` | M | shipped |
| 9 | Evaluator Sandbox Warehouse seeder & operational/analytical dashboards (1 on-demand solo `Sandbox Warehouse` per `Account Holder`, owner-only 1-click `Sandbox Reset` preserving warehouse identity across ~35 `Bin`s / ~24 `SKU`s / 6 `Partner`s / 3 `ASN`s / 4 `Outbound Order`s / 1 `Cycle Count Campaign` / ~180–250 ~95-day relative-dated `Stock Ledger` rows, role-adapted Operational Overview with 9s idle/visibility-gated refresh & `Inventory Auditor` redaction, manual-refresh Analytical Dashboard with `Fill Rate`, `Base UoM`-isolated `ABC Classification`, age-gated `Dead Stock`, boundary flow trends, separated `Checker` vs. `Short-Pick` `Freeze Hold` counts & cycle-count accuracy) — [`sandbox-dashboards`](features/sandbox-dashboards/spec.md) | `docs/idea-brief.md` `## 2. Problem`, `## 7. Recommendation` | M | shipped |
| 10 | Public landing page, simulated Pricing tier, `RackLoop` brand rollout, navigation command palette & SEO/recovery pages — [`landing-pricing-brand`](features/landing-pricing-brand/spec.md) | `docs/idea-brief.md` `## 5. Out of scope`, `## 8. Open questions` | M | shipped |
| 11 | Per-domain locale split (`messages/{en,uk}/<domain>.json`), full bilingual copy & terminology audit, decorative badge cleanup, `CONTEXT.md` UI-label sync & test updates — [`locale-domains-copy-audit`](features/locale-domains-copy-audit/spec.md) | `docs/features/locale-domains-copy-audit/idea-brief.md` `## 2. Problem`, `## 5. Out of scope` | S | shipped |
| 12 | Bilingual portfolio README (`README.md` EN root + `docs/readme/README.uk.md` UK subfolder + theme-adaptive screenshots + MIT license), adaptive cross-platform favicons & web app manifest, and repository hygiene (`.nvmrc`, `.gitattributes`, `.gitignore`, `package.json` metadata) — [`portfolio-readme-favicons`](features/portfolio-readme-favicons/spec.md) | `docs/features/portfolio-readme-favicons/spec.md` | XS | shipped |
| 13 | UI/UX visual overhaul, settings & per-warehouse timezone retirement, independent-scroll workspace shell, modal/Topology/Inventory ergonomics, recount label cleanup, and bilingual searchable `WMS Glossary` + role-scoped `System Guide` — [`ui-ux-overhaul-and-guide`](features/ui-ux-overhaul-and-guide/spec.md) | `docs/features/ui-ux-overhaul-and-guide/idea-brief.md` `## 1. Raw idea`, `## 5. Out of scope`, `## 7. Recommendation` | L | shipped |
| 14 | Global UX patterns, workspace shell, role dashboards & barcode label printing (Blocks A, B, C, F: single-row filter bars, `<select>` truncation, disabled/dirty-state forms, modal geometry, compact icon-only actions, browser-local `dd.mm.yyyy` timestamps with `UTC` tooltip, Header/Sidebar height sync & warehouse name move, multi-role localized `ActiveWorkProviderPort`, `/settings` switch retention & account-quota `+ Create warehouse`, 9-role dashboards without `9s` copy, and 820px 2-column label printing with 0-selected state) — [`global-ux-shell-dashboards-labels`](features/global-ux-shell-dashboards-labels/spec.md) | `docs/features/ux-audit-and-sandbox-overhaul/idea-brief.md` `## 5. Out of scope`, `## 7. Recommendation` | L | shipped |
| 15 | Operational modules UX, targeted schema & RBAC upgrades (Blocks D, E, G, H, I, J, K: paired SQL migrations for `partners.tax_id`, `partners.delivery_note`, and `outbound_orders.desired_ship_date`; `warehouse_manager` outbound order prep with Supervisor-only VIP; read-side confirmation pre-checks; Topology/Bin modals & detail page; SKU Catalog/Categories/Packaging/Partners overhaul; persistent Inventory & Cycle Counts tabs; Ledger date-range filter & `inventory_auditor`-safe CSV export; Putaway Rule priority reorder; Dock Receiving, 3-step Picking Terminal, Exception Resolution & prioritized Task Queue) — `operational-modules-ux-schema-rbac` | `docs/features/ux-audit-and-sandbox-overhaul/idea-brief.md` `## 5. Out of scope`, `## 7. Recommendation` | L | idea |
| 16 | Clean-start Ukrainian Demo Warehouse seed redesign (Block L: zero pre-claimed `in_progress` tasks, empty user cart, zero blocking bin collisions, independent open queues for every operational role with varied multi-line ~2/~8/~15-line documents, 3-month historical ledger for Analytics, realistic Ukrainian brands & electronics spanning `>= 2` `Base UoM` families, and locale-aware `uk`/`en` zone/category/campaign names) — `sandbox-ukrainian-clean-seed` | `docs/features/ux-audit-and-sandbox-overhaul/idea-brief.md` `## 5. Out of scope`, `## 7. Recommendation` | M | idea |

## Not yet specified

None — all planned steps (Steps 14–16) are formulated and sized.

## Out of scope

- Live payment processing, merchant tax/invoicing compliance, and paid-subscription webhooks — `$0` portfolio scope uses a simulated Free vs. Paid upgrade flow (`docs/idea-brief.md` `## 5. Out of scope`).
- Multi-order wave, batch, cluster, and zone picking; cross-docking; kitting/repacking; Yard Management (YMS) & ramp time-slot scheduling; ERP REST/EDI integrations; and hardware serial integrations (scales, conveyors, sorters) — enterprise breadth rejected in favor of pragmatic manual-rack operations (`docs/idea-brief.md` `## 5. Out of scope`).
- Forklift / MHE (`Equipment_Type`) upper-tier task locks — target warehouses operate ladder-accessible racks (`tier_level` stays a putaway preference only).
- Mandatory nested LPN container hierarchies (`Pallet -> Box -> SKU`) and partner returnable-tare debt tracking — stock sits directly in bins and moves via virtual transit locations.
- 3PL multi-depositor (`Owner`) accounting/tariffs, standalone Customer Returns (RMA) documents, and automatic child-backorder document splitting — explicitly cut to keep solo MVP state machines clean.
- Mandatory signup email verification gates, outbound transactional email servers, persistent WebSocket/SSE notification inboxes, offline IndexedDB sync engines, multi-photo damage galleries, custom dynamic RBAC matrix builders, piece-rate payroll billing, separate DB projects per warehouse, strict SPA Feature-Sliced Design (FSD), hover-flyout sidebars, and WebGL/Three.js 3D scenes — violate `$0` hosting limits or rejected architectural/UX patterns (`docs/idea-brief.md` `## 5. Out of scope`).
- Restoring `warehouses.timezone` in PostgreSQL, granting `wms_operator` VIP priority authority, restricting account-level `+ Create warehouse` inside Warehouse Settings to `system_administrator`, or generating oversized 150-line Sandbox Seed documents (`docs/features/ux-audit-and-sandbox-overhaul/idea-brief.md` `## 5. Out of scope`).

## Open decisions

None — all consequential decisions for Steps 14–16 are locked in `docs/features/ux-audit-and-sandbox-overhaul/idea-brief.md`.

## Decisions so far

- Core web stack pinned to Next.js 16.4+, TypeScript 7, Node 26, Better Auth 1.7+, Biome 2, Tailwind CSS v4 + shadcn/ui + Motion 12, `next-intl` 4 (`uk`/`en`), TanStack Query with 90s idle/visibility-gated polling, and UploadThing Free behind `StoragePort` on `$0` Vercel + Neon → [`docs/adr/0001-core-web-stack-biome-and-zero-budget-infra.md`](adr/0001-core-web-stack-biome-and-zero-budget-infra.md)
- Codebase organized as an App Router Modular Domain monolith (`src/modules/<domain>` + `src/shared`) with Biome-enforced 4-layer boundaries and single-owner `inventory` writes → [`docs/adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md`](adr/0002-modular-domain-monolith-and-biome-layer-boundaries.md)
- PostgreSQL 18 ACID inventory integrity enforced via dual-driver WebSocket transactions (`neon-http` banned), deterministic `FOR UPDATE` / `SKIP LOCKED` lock ordering, UUIDv7 keys, and paired `.up.sql`/`.down.sql` migrations → [`docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md`](adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md)
- MVP scope, Free-tier quotas (1 custom + 1 Sandbox, 200 SKUs, 100 bins, 5 seats), 8 fixed operational roles, scoped Role Switcher, and manual-rack exception rules (`short-pick` soft-freeze, Short-Shipped completion, post-pick `Putback`) locked with owner → [`docs/idea-brief.md`](idea-brief.md)
- Greenfield target architecture map and 5-task skeleton plan (`S1`–`S5`) established for `/sdd:scaffold` → [`docs/architecture-map.md`](architecture-map.md) & [`docs/features/_scaffold/tasks.json`](features/_scaffold/tasks.json)
- Static-bin primary-SKU bindings are stored inside the Inventory putaway rules (Step 5) rather than a direct FK on `locations`, keeping Warehouse topology (Step 3) and SKU catalog (Step 4) conflict-safe in Wave 3 → confirmed during roadmap review
- Barcode label printing (Open Decision D2) resolved as non-blocking, on-demand client-side vector Code128/QR preview and exact-dimension PDF generation supporting thermal presets (`58x40 mm`, `100x50 mm`), custom user-defined millimeter dimensions within scannable bounds, and A4 sheet layouts — zero server overhead and reusable across Step 6 receiving and Step 7 packing → [`docs/features/inbound-receiving/spec.md`](features/inbound-receiving/spec.md)
- Sandbox Warehouse dataset shape & reset trigger (Open Decision D3) resolved as 1 on-demand solo `Sandbox Warehouse` per `Account Holder` (~35 active `Bin`s, ~24 `SKU`s, 6 `Partner`s, ~15–20 `Putaway Rule`s, 3 `ASN`s, 1 `Quarantine` lot, 4 `Outbound Order`s, 1 `Cycle Count Campaign` / `Blind Recount Task`, 1 frozen `Bin`, and ~180–250 ~95-day relative-dated `Stock Ledger` entries) with owner-only, cooldown-protected 1-click `Sandbox Reset` preserving warehouse identity → [`docs/features/sandbox-dashboards/spec.md`](features/sandbox-dashboards/spec.md)
- Visual brand canon, color palette, typography, and service name (Open Decision D1) locked as **RackLoop**, **Industrial Slate + Cobalt** (Light + Dark, WCAG 2.1 AA contrast-verified), **Manrope** (display) + **Inter** (UI/tables, verified full `cyrillic` + `latin` + `tabular-nums`; updated from `Plus Jakarta Sans` after verifying missing base `cyrillic` subset), and pure SVG/CSS + Motion 12 **3D isometric box-loop** animated logo → [`docs/design-system.md`](design-system.md)
- Post-MVP UX audit & Sandbox Seed overhaul (Blocks A–L) decomposed into 3 sequential steps (Steps 14–16) with 3 optional PostgreSQL columns (`partners.tax_id`, `partners.delivery_note`, `outbound_orders.desired_ship_date`), `warehouse_manager` outbound order preparation with preserved Supervisor-only VIP, account-quota `+ Create warehouse` in Settings, structured multi-role `ActiveWorkProviderPort`, and a clean-start Ukrainian electronics Demo Warehouse seed with 3-month history and varied multi-line documents → [`docs/features/ux-audit-and-sandbox-overhaul/idea-brief.md`](features/ux-audit-and-sandbox-overhaul/idea-brief.md)

## Dependency graph

```mermaid
flowchart LR
  s1["1 · Project scaffold & foundation"] -->|Next.js/TS/Biome skeleton, DB tx & migration runner| s2["2 · Auth, warehouses & 8-role shell"]
  s2 -->|warehouse_id tenant FK, quotas, Admin RBAC & shell| s3["3 · Warehouse topology & bins"]
  s2 -->|warehouse_id tenant FK, quotas, Operator RBAC & shell| s4["4 · SKU catalog, UoMs, batches & partners"]
  s3 -->|locations FK, pick_sequence & is_frozen state| s5["5 · ACID inventory ledger & engine"]
  s4 -->|skus, packaging UoMs & batches FKs| s5
  s5 -->|sole-owner stock facade, virtual locations & putaway rules| s6["6 · Inbound ASN receiving & putaway"]
  s5 -->|sole-owner stock facade, FEFO allocation & transit carts| s7["7 · Outbound picking, packing & shipping"]
  s6 -->|shared SKIP LOCKED task queue & 3-way barcode input| s7
  s5 -->|lost_and_found compensating ledger entries| s8["8 · Blind cycle counts & audit"]
  s7 -->|short-pick recount triggers & frozen bins| s8
  s6 -->|inbound ASN & putaway domain tables| s9["9 · Sandbox seeder & dashboards"]
  s7 -->|outbound order & picking domain tables| s9
  s8 -->|blind recounts, freeze holds & balance view logs| s9
  s2 -->|auth signup & Free vs. Paid warehouse quotas| s10["10 · Landing, Pricing & brand polish"]
  s13["13 · UI/UX overhaul, settings & glossary"] -->|viewport shell, settings cards & UTC retirement| s14["14 · Global UX, shell, dashboards & labels"]
  s14 -->|shared UI primitives, local-time formatter & ActiveWorkProviderPort| s15["15 · Operational modules UX, schema & RBAC"]
  s15 -->|partners/outbound columns & updated operational queues| s16["16 · Clean-start Ukrainian Sandbox seed"]
```

## Execution path

| Wave | Steps | Zone per step (why parallel-safe) | Unlocks |
|:---:|---|---|---|
| 1 | 1 | 1: `src/app/ (new)`, `src/shared/ (new)`, `migrations/ (new)`, `.github/workflows/ (new)` | 2 |
| 2 | 2 | 2: `src/modules/auth (new)`, `src/modules/warehouses (new)`, `src/app/[locale]/(workspace)/ (new)` | 3, 4 |
| 3 | 3 ∥ 4 | 3: `src/modules/topology (new)`, `src/app/[locale]/(workspace)/topology/ (new)` · 4: `src/modules/catalog (new)`, `src/app/[locale]/(workspace)/catalog/ (new)`, `src/shared/storage/ (new)` (disjoint modules & routes) | 5 |
| 4 | 5 | 5: `src/modules/inventory (new)` | 6, 7 |
| 5 | 6 | 6: `src/modules/inbound (new)`, `src/modules/tasks (new)`, `src/app/[locale]/(workspace)/inbound/ (new)`, `src/app/[locale]/(workspace)/tasks/ (new)` | 7 |
| 6 | 7 | 7: `src/modules/outbound (new)`, `src/modules/tasks (new)`, `src/app/[locale]/(workspace)/outbound/ (new)` | 8, 9 (recon) |
| 7 | 14 | 14: `src/shared/ui/`, `src/shared/labels/`, `src/modules/warehouses/`, `src/modules/analytics/`, `src/instrumentation.ts`, `messages/` | 15 |
| 8 | 15 | 15: `migrations/`, `src/shared/db/schema/`, `src/modules/topology/`, `src/modules/catalog/`, `src/modules/inventory/`, `src/modules/inbound/`, `src/modules/outbound/`, `src/modules/tasks/`, `src/modules/audit/`, `messages/` | 16 |
| 9 | 16 | 16: `src/modules/sandbox/`, `messages/` | — |

## Shipped

| Step | Shipped | Link |
|---|---|---|
| 1 · Project scaffold & engineering foundation (`_scaffold`) | 2026-12-08 | [changelog](features/_scaffold/changelog.md) |
| 2 · Auth, multi-tenant warehouses & 9-role workspace shell (`auth-warehouses-shell`) | 2026-12-09 (updated 2026-12-28) | [changelog](features/auth-warehouses-shell/changelog.md) |
| 3 · Warehouse topology & 5-level bin addressing (`warehouse-topology`) | 2026-12-09 | [changelog](features/warehouse-topology/changelog.md) |
| 4 · SKU catalog, packaging conversions, batches & partners (`sku-catalog-partners`) | 2026-12-14 | [changelog](features/sku-catalog-partners/changelog.md) |
| 5 · ACID three-counter inventory ledger & movement engine (`inventory-ledger`) | 2026-12-15 | [changelog](features/inventory-ledger/changelog.md) |
| 6 · Inbound ASN receiving, quarantine & putaway tasks (`inbound-receiving`) | 2026-12-21 | [changelog](features/inbound-receiving/changelog.md) |
| 7 · Outbound orders, FEFO snake-picking, packing & shipping (`outbound-fulfillment`) | 2026-12-22 | [changelog](features/outbound-fulfillment/changelog.md) |
| 8 · Blind cycle counts, short-pick recounts & supervisor audit adjustments (`cycle-counts-audit`) | 2026-12-25 | [changelog](features/cycle-counts-audit/changelog.md) |
| 9 · Evaluator Sandbox Warehouse seeder & operational/analytical dashboards (`sandbox-dashboards`) | 2026-12-25 | [changelog](features/sandbox-dashboards/changelog.md) |
| 10 · Public landing page, simulated Pricing tier, `RackLoop` brand rollout, navigation command palette & SEO/recovery pages (`landing-pricing-brand`) | 2026-12-26 | [changelog](features/landing-pricing-brand/changelog.md) |
| 11 · Per-domain locale split (`messages/{en,uk}/<domain>.json`), full bilingual copy & terminology audit, decorative badge cleanup, `CONTEXT.md` UI-label sync & test updates (`locale-domains-copy-audit`) | 2026-12-28 | [changelog](features/locale-domains-copy-audit/changelog.md) |
| 12 · Bilingual portfolio README, adaptive cross-platform favicons & repository hygiene (`portfolio-readme-favicons`) | 2026-12-29 | [changelog](features/portfolio-readme-favicons/changelog.md) |
| 13 · UI/UX overhaul, settings & timezone retirement, independent-scroll shell, and bilingual WMS Glossary + System Guide (`ui-ux-overhaul-and-guide`) | 2026-12-29 | [changelog](features/ui-ux-overhaul-and-guide/changelog.md) |
| 14 · Global UX patterns, workspace shell alignment, 9-role Operational Overview dashboards & 2-column barcode label printing (`global-ux-shell-dashboards-labels`) | 2027-01-01 | [changelog](features/global-ux-shell-dashboards-labels/changelog.md) |
