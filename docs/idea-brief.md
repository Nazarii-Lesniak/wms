---
status: Draft
owner: "Nazarii Lesniak"
updated_at: "2026-12-06"
depth: "medium"
---

# Idea brief — wms

## 1. Raw idea

Session prompt (verbatim):

> Run /sdd-interview . Read docs/raw-draft.md in full as the primary input. Do not make silent assumptions: extract all unresolved decisions, WMS business-logic contradictions, and hidden risks. For each open item, propose an MVP option and a scalable option, and walk through them with me in batches until we finalize docs/idea-brief.md.

Primary input `docs/raw-draft.md` §1 opening (verbatim; full 317-line raw input preserved unchanged at `docs/raw-draft.md`):

> Hi, I want to create a new project for my portfolio. I would like it to be a fairly complex project—specifically, something similar to a **WMS (Warehouse Management System)** for warehouse accounting, order picking, assembly, receiving, shipping, and so on.
>
> It should be a convenient web application with a web interface for desktop computers/laptops as well as mobile phones. The functionality on both should be practically identical—meaning you should be able to do everything on a phone that you can do on a computer.
>
> I will try to explain step-by-step what I think about this project, how I envision it—specifically its features and functionality—so that in the future you can help me write various user stories. I want to describe the functionality I imagine having in the initial MVP.

## 2. Problem

- **Observed/reported gap (`owner-reported`, `docs/raw-draft.md:5–9,97,289`):** Typical developer portfolio projects only demonstrate shallow CRUD, while real-world warehouse software the owner operated in a prior warehouse job suffered from inconvenient sidebar/navigation ergonomics despite relying on a clear, repeatable physical workflow.
- **Desired observable outcome (`owner-accepted`, Batches 1–5):** Deliver a bilingual (**Ukrainian `uk` default + English `en`**), mobile-and-desktop web WMS service on a strict `$0` infrastructure budget that proves production-grade inventory integrity—append-only double-entry stock ledger, three-counter stock tracking (`quantity_on_hand`, `quantity_allocated`, `quantity_expected`), transactional concurrency locking, and rule-based putaway/FEFO picking—verifiable end-to-end in minutes by a solo technical evaluator via a 1-click resettable Sandbox Warehouse and an instant Role Switcher.

## 3. Users

- **Technical evaluators, recruiters, and hiring managers (`owner-reported`, `docs/raw-draft.md:5,236`; `owner-accepted`, Batches 1 & 5):** Primary portfolio audience inspecting architecture, concurrency handling, mobile/desktop ergonomics, and edge-case resilience solo via the pre-seeded Sandbox Warehouse, Role Switcher, and 1-tap "Simulate Scan" mode without needing multiple logins or physical barcode scanners.
- **Small manual-rack warehouse teams (`owner-reported`, `docs/raw-draft.md:44–46,97,189–199`; `owner-accepted`, Batches 1, 2 & 5):** Up to 5 seats per Free-tier custom warehouse operating on ladder-accessible racks across 8 fixed operational roles:
  1. **System Administrator** — configures warehouse topology (zones, 5-level bin addresses, weight/dimension limits, static/dynamic modes), putaway/allocation rules, and staff accounts/assigned roles.
  2. **Warehouse Manager / Supervisor** — monitors live operational/analytical dashboards, adjusts order priorities (VIP), freezes/unblocks bins, and approves receiving/quarantine dispositions and recount adjustments.
  3. **WMS Operator / Dispatcher** — maintains SKU catalog, packaging hierarchies, and partners; creates inbound ASNs and outbound orders; releases tasks and prints accompanying documents.
  4. **Receiver** — executes ASN receiving, enters batch/expiry dates, flags damaged/surplus/shortage items into Quarantine/Defect, and prints SKU/bin barcode labels.
  5. **Picker / Storekeeper** — executes rule-suggested putaway, internal bin-to-bin moves, and `pick_sequence` snake-route single-order picking into virtual user carts, reporting exceptions via `short-pick`.
  6. **Checker** & **7. Packer** — execute distinct `Checked` and `Packed` verification/packing steps at the packing station (operable by two workers in tandem or one worker granted both roles), generating package labels and moving parcels to expedition.
  8. **Loader / Shipper** & **Inventory Auditor** *(distinct floor roles — 8 role profiles total when Checker and Packer are counted separately, 9 including separate Shipper + Auditor)* — **Loader / Shipper** verifies truck/order loading from expedition and triggers final write-off to `shipped`; **Inventory Auditor** executes blind cycle counts and `short-pick` recount tasks.

## 4. Why now

- **Trigger (`owner-reported`, `docs/raw-draft.md:5–9`):** Intentional greenfield build of a flagship portfolio system drawing directly on the owner's prior warehouse floor experience (`docs/raw-draft.md:96–98`). No external commercial launch date or hard calendar deadline established.

## 5. Out of scope

**Agreed MVP exclusions (`owner-accepted`, Batches 1–5):**
- Live payment processing, merchant tax/invoicing compliance, and paid-subscription webhooks (Pricing page `$0` Free vs. `$19.99` Paid uses a simulated/sandbox upgrade flow).
- Multi-order wave, batch, cluster, and zone picking; cross-docking; kitting/repacking; Yard Management (YMS) & ramp time-slot scheduling; ERP REST/EDI integrations; and hardware serial integrations (scales, conveyors, sorters).
- Forklift / MHE (`Equipment_Type`) upper-tier task locks (`tier_level` is kept on bins strictly as a putaway preference for ladder-accessible racks).
- Mandatory nested LPN container hierarchies (`Pallet → Box → SKU`) and partner returnable-tare debt tracking (stock sits directly in bins `Location → Stock_Quant` and moves via virtual transit locations `cart_user_<id>`, `external_supplier`, `shipped`, `lost_and_found`).
- 3PL multi-depositor (`Owner`) accounting/tariffs, standalone Customer Returns (RMA) documents, and automatic child-backorder document splitting.
- Mandatory signup email verification gates, outbound transactional email servers, persistent WebSocket/SSE notification inboxes, offline IndexedDB sync engines, multi-photo damage galleries, custom dynamic RBAC matrix builders, piece-rate payroll billing, separate DB projects per warehouse, strict SPA Feature-Sliced Design (FSD), hover-flyout sidebars, and WebGL/Three.js 3D scenes.

**Confirmed owner-required constraints to preserve (`docs/raw-draft.md` §1–§8; `owner-accepted`, Batches 1–5):**
- **100% `$0` infrastructure:** Next.js (App Router) + TypeScript + PNPM; local Docker PostgreSQL (dev/LAN) + Neon Free PostgreSQL on Vercel (production) via Drizzle ORM using Neon's pooled WebSocket transactional driver (never stateless HTTP) so interactive `SELECT ... FOR UPDATE` locks work.
- **Tenant & Role safeguards:** Single DB with strict `warehouse_id` row isolation; Free quotas = 1 custom warehouse + 1 resettable Sandbox Warehouse, 200 SKUs, 100 bins, 5 seats; GitHub-style Danger Zone verbatim-name warehouse deletion restricted strictly to the **Warehouse Owner**; unrestricted Role Switcher enabled in Sandbox and for the Warehouse Owner, while invited custom-warehouse seats switch only among Admin-granted roles; switching roles with an `In Progress` task or non-empty `cart_user_<id>` displays a persistent Active Task/Cart banner.
- **Core WMS integrity:** Immutable append-only `Stock_Ledger` balancing to zero; `Stock_Quant` (`quantity_on_hand`, `quantity_allocated`, `quantity_expected`) in smallest base UoM (`SKU_Packaging` conversions); FEFO/FIFO allocation; mandatory Reason Codes on all exceptions; outbound states `New → Allocated → In Picking → Picked → Checked → Packed → Shipped` (or `Cancelled`); transit reservations stay bound across `cart → pack_station → expedition` until `Shipped`; `short-pick` soft-freezes the bin (`is_frozen = true` blocking new allocations/putaways while redirecting in-flight putaways), spawns a blind recount task, re-allocates from an alternate bin, or permits **Partially Fulfilled / Short-Shipped** completion when no alternate stock exists; post-pick `Cancelled` orders spawn a mandatory **Return-to-Stock (`Putback`)** task to clear virtual transit stock.
- **Architecture, UX & Localization:** App Router Modular Domain structure (`src/modules/<domain>` + `src/shared`); Hybrid Zod forms (`useActionState` for simple forms, `react-hook-form` for complex multi-line forms) with friendly non-raw validation errors; Auth via Google OAuth + Email/Username & Password with `email_verified` column readiness and strict auth redirects; 100% functional parity across mobile and desktop via adaptive layouts; 3-way barcode input (USB keyboard-wedge + mobile camera scan + 1-tap "Simulate Scan"); visibility + 90s idle-gated queue/dashboard polling (8–10s) + action toasts; Tailwind CSS v4 `@theme` tokens in `shadcn/ui` + lightweight `Motion`; Light + Dark themes with subtle rounding and readable non-Geist/non-mono font; click-accordion sidebar (icon-rail popover when collapsed) + desktop resize; input-safe arrow-cursor default preserving text selection; SVG/CSS 3D isometric box-loop logo; **two locales only — Ukrainian (`uk`, default) and English (`en`)** via `next-intl` with per-feature stage-gated batch copy approval (Landing Page service copy authored last); non-abbreviated identifiers, `why`-only comments, Conventional Commits, living `docs/`, and distributed `AGENTS.md` files.

## 6. Risks

- **Weakest consequential assumption (`assumption` / solo execution scope):** Even after cutting enterprise bloat, an 8–9 role bilingual WMS with an immutable double-entry ledger, Sandbox seeder, dashboards, and marketing/pricing surfaces is a large solo build; mitigating by shipping in dependency-ordered roadmap waves (core ledger + floor loop before marketing polish).
- **Reversibility & operational ownership (`owner-accepted`):** Irreversible warehouse deletion is owner-only behind a verbatim-name Danger Zone gate; `Stock_Ledger` is append-only (corrections happen via compensating adjustment/putback transactions, never destructive `UPDATE`/`DELETE`). Nazarii Lesniak owns deployment, Neon/Vercel quotas, and copy sign-off.

**Evidence & independent critique ledger** (`sdd:devils-advocate` ran in clean-context `mode: interview` over `docs/raw-draft.md` and `docs/idea-brief.md`, returning 3 cited findings—all 3 resolved with owner in Batch 5):

| Claim / Question | Class | Source / Origin | Finding / Limit |
| :--- | :--- | :--- | :--- |
| Neon Free plan: `$0/mo`, 100 projects, 1 GB Postgres/project (20 GB account cap), 100 CU-hrs/mo, mandatory 5-min scale-to-zero, 5 GB S3 Object Storage/project | `source-verified` | `https://neon.com/docs/introduction/plans` (updated 2026-12-01, inspected 2026-12-06) | Unconditional 5–10s polling on 1 open tab (730 hrs/mo) blocks 5-min scale-to-zero and exhausts 100 CU-hrs mid-month (independent critique #1) → mitigated via visibility + 90s idle-gated polling |
| Resend Free plan: `$0/mo`, 3,000 emails/mo (100/day), 3 custom domains, but `onboarding@resend.dev` is test-only and requires a verified custom domain for external users | `source-verified` | `https://resend.com/pricing` & `https://resend.com/docs/send-with-nextjs` (inspected 2026-12-06) | Cannot email external users from `.vercel.app` via Resend without purchasing a domain → mitigated via instant auth without mandatory email verification |
| Pragmatic manual-rack workflow (ASN → Quarantine/Label → Putaway → Snake Pick → Check → Pack → Ship + Cycle Count) matches real small-warehouse operations | `owner-reported` | `docs/raw-draft.md:94–98,189–199` | Reflects owner's prior warehouse employment; does not independently prove external SaaS market willingness-to-pay (`$19.99` tier is portfolio simulation) |
| Deferred child backorders + `short-pick` / post-pick `Cancelled` could deadlock orders or strand `on_hand` inside virtual transit carts | `assumption` (independent critique #2) | `docs/idea-brief.md` §5 vs `docs/raw-draft.md:149,213,231` | Hypothesis resolved by owner (Batch 5): allow Partially Fulfilled/Short-Shipped completion, spawn mandatory `Putback` task on post-pick cancel, and treat `is_frozen` as soft freeze redirecting in-flight putaways |
| Unrestricted Role Switcher in 5-seat custom warehouses risks privilege escalation (Danger Zone delete, blind-count peeking, self-approved write-offs) and stranded carts | `assumption` (independent critique #3) | `docs/raw-draft.md:49,83,115,166` | Hypothesis resolved by owner (Batch 5): restrict full switcher to Sandbox + Warehouse Owner, scope invited seats to Admin-granted roles, lock Danger Zone delete to Owner, and show persistent Active Task/Cart banner |

## 7. Recommendation

- **Chosen direction (`owner-accepted`, Batch 5):** Proceed with the full scoped MVP—multi-tenant SaaS shell (`warehouse_id` isolation, Free quotas, simulated `$0` vs. `$19.99` Pricing, Danger Zone) + 1-click resettable Sandbox Warehouse + Role Switcher + pragmatic §5.6 manual-rack WMS floor loop backed by an ACID three-counter / immutable-ledger engine—decomposed into incremental waves so the core WMS ledger and floor operations ship before marketing/landing polish.
- **Observable intended result:** An evaluator opening the Vercel URL on a phone or laptop can sign in (or launch the Sandbox Warehouse), switch roles across Admin → Operator → Receiver → Picker → Checker → Packer → Shipper → Auditor, scan or 1-tap simulate barcodes through inbound, putaway, FEFO snake-picking, short-pick recount, packing, and shipping, and verify that every stock counter and immutable ledger row reconciles to zero discrepancy in Ukrainian (`uk`, default) and English (`en`).
- **Major tradeoff:** Accepting slightly higher initial schema/state rigor (virtual transit carts, bound reservations, putback tasks, idle-gated polling) in exchange for genuine WMS transactional correctness and `$0` Neon quota safety, while sacrificing enterprise breadth (waves, nested LPNs, 3PL, YMS, live billing).
- **Rejected credible alternatives:**
  1. *Sandbox-only single-warehouse demo without multi-tenant signup/quotas/Pricing (`rejected by owner`, Batch 5):* Faster to first demo, but drops the multi-tenant SaaS architecture, auth flows, and Danger Zone isolation showcase requested in `docs/raw-draft.md` §3–§4.
  2. *Full enterprise WMS scope from `docs/raw-draft.md` §5.2–§5.4 (5 wave strategies, nested LPNs, MHE tier locks, 3PL billing, live Stripe, offline sync) (`rejected by owner`, Batches 1–4):* Prohibitive solo scope and contradicts manual-rack pragmatism (`§5.6`) and the `$0` infrastructure ceiling.
- **Outcome:** `ready-for-roadmap`
- **Next action:** Run `/sdd:survey` (to establish the greenfield `docs/architecture-map.md` + scaffold plan) and `/sdd:design-system` (to lock visual tokens, typography, and subtle-rounding UI canon), or proceed directly to `/sdd:roadmap` to decompose the WMS MVP into dependency-ordered execution waves.

## 8. Open questions

- **Visual brand references, color palette & service name (`docs/raw-draft.md:18,273,301`):** Needed before finalizing theme palette and header/landing branding — *affects visual styling only, not domain/schema decomposition | nonblocking | owner supplies reference colors and chosen service name during `/sdd-design-system` | Owner: Nazarii Lesniak*.
- **UploadThing Free (2 GB) vs. Neon Free S3 Object Storage (5 GB) for optional SKU thumbnails (`docs/raw-draft.md:298`, Batch 3):** Both satisfy the `$0` ≤2 MB single-thumbnail requirement — *affects only the upload adapter inside the SKU catalog module | nonblocking | inspect Next.js App Router SDK ergonomics during `/sdd-survey` / SKU `/sdd-design` and pick one | Owner: Nazarii Lesniak*.
