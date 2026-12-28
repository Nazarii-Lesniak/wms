---
id: T2
title: "Remove decorative public/dialog badges and rewrite public bilingual copy"
layer: "ui"
deps: ["T1"]
blocks: ["T5"]
acs: ["AC-01", "AC-05", "AC-07"]
files_hint: [
  "src/app/[locale]/features/page.tsx",
  "src/app/[locale]/pricing/page.tsx",
  "src/shared/ui/simulated-upgrade-dialog.tsx",
  "messages/uk/public.json",
  "messages/en/public.json"
]
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T2 — Remove decorative public/dialog badges and rewrite public bilingual copy

## Place in the sequence

- **Blocked by:** T1 (split locales & loader) · **Blocks:** T5 (sync tests & verify) · **Wave:** 2 (parallel with T3).
- **Lane:** own lane (`files_hint` is disjoint from T3; T3 owns `common.json` and the other 10 workspace catalogs).

## Why (user story)

> **As a** Public Visitor or Account Holder
> **I want** to browse the landing page, product overview, pricing comparison, and simulated upgrade dialog in natural Ukrainian or English without internal engineering jargon or redundant decorative status badges, while still seeing a plain explanation that paid billing is a demo preview with no real charges
> **So that** I immediately understand what `RackLoop` does and how plans compare without technical confusion or visual clutter.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task removes the four redundant decorative `StatusBadge` usages on `/features`, `/pricing`, and `SimulatedUpgradeDialog` and rewrites all public-facing Ukrainian and English copy in `messages/{uk,en}/public.json` in natural SaaS product language.

## Inlined context

> Use natural SaaS product language (no internal engineering jargon such as *"zero-sum"*, *"SKIP LOCKED"*, *"PostgreSQL locks"*, or repetitive *"portfolio / concept simulation"* labels); remove decorative badges (`features.exclusionsBadge`, `pricing.paidBadge`, `simulatedUpgrade.badgeDisclose`, `simulatedUpgrade.badgeConfirmed`, and unused `app.status`); keep only a plain human explanation inside the Paid (`$19.99`) upgrade modal that billing is not connected yet (demo preview, no real charges). Functional workspace status badges (`ownerBadge`, order/bin statuses, `VIP`, `freeCurrentBadge`, `404`) stay intact with cleaned-up wording.
>
> — `idea-brief.md §5, Public positioning & decorative indicators, verbatim` · full text: [idea-brief.md](../idea-brief.md)

> **Hard rule:** Simulated upgrade dialog collects zero payment or card inputs and discloses plainly in human language that billing is not connected. `CLS <= 0.1` preserved.
>
> — `spec.md §6 & §6.1, Security / privacy & NFR, abridged` · full text: [spec.md](../spec.md)

**UI component reuse (`docs/design-system.md`):** Keep all existing shared primitives (`PublicHeader`, `PublicFooter`, `RackLoopLogo`, `SimulatedUpgradeDialog`, `StatusBadge` for `pricing.freeCurrentBadge`) — no new components introduced.

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md), [idea-brief.md](../idea-brief.md), or [design-system.md](../../design-system.md) in full and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01 — happy path

> **Given** a `Public Visitor` or `Account Holder` opens the public landing page, the product overview page, or the pricing page in Ukrainian or English
> **When** the page finishes rendering
> **Then** all visible copy reads in natural product language without internal engineering jargon (no zero-sum ledger jargon, database locking terms, or repetitive portfolio-concept phrasing), without Ukrainian anglicisms, with the blind-count redaction description accurately explaining that expected stock balances are hidden from auditors rather than edited, and without the redundant decorative status badges on the product overview exclusions section or the Paid plan card (while preserving the current Free-plan badge and all interactive navigation controls).
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — happy path

> **Given** a `Public Visitor` or `Account Holder` switches the active interface language between Ukrainian and English on any public page, modal dialog, or workspace screen
> **When** the interface re-renders in the selected language
> **Then** every screen across all twelve functional domains (common, public, auth, workspace, topology, catalog, inventory, inbound, outbound, tasks, audit, and analytics) displays complete localized copy with intact dynamic values (such as counts, codes, dates, and warehouse names) and zero untranslated keys or missing fallback strings.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — domain invariant

> **Given** a `Public Visitor` or `Account Holder` opens the simulated Paid plan upgrade dialog from the pricing page in Ukrainian or English
> **When** the actor inspects the initial dialog step and confirms the demo preview
> **Then** neither step displays redundant decorative concept or simulation badges, both steps explain in plain human language that billing is not connected yet and that this is a demo preview with zero real charges and zero payment inputs, and confirming never alters the actor's real Free-tier quotas or plan label.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Remove the decorative `StatusBadge` rendering `features.exclusionsBadge` from `src/app/[locale]/features/page.tsx` (and drop unused `StatusBadge` import if no longer used in that file).
- [ ] Remove the decorative `StatusBadge` rendering `pricing.paidBadge` from `src/app/[locale]/pricing/page.tsx` while keeping the functional `pricing.freeCurrentBadge` `StatusBadge` intact.
- [ ] Remove the decorative `StatusBadge` rendering `simulatedUpgrade.badgeDisclose` / `simulatedUpgrade.badgeConfirmed` from `src/shared/ui/simulated-upgrade-dialog.tsx` (and drop unused `StatusBadge` import if no longer used) while preserving the two-step zero-charge / zero-card-input demo-preview flow and repeatable close/contextual next step.
- [ ] Delete the removed badge keys (`features.exclusionsBadge`, `pricing.paidBadge`, `simulatedUpgrade.badgeDisclose`, `simulatedUpgrade.badgeConfirmed`) from `messages/uk/public.json` and `messages/en/public.json`.
- [ ] Rewrite all namespaces in `messages/uk/public.json` and `messages/en/public.json` (`header`, `footer`, `landing`, `features`, `pricing`, `simulatedUpgrade`, `seo`) in natural SaaS product language: remove zero-sum / SKIP LOCKED / PostgreSQL lock / portfolio-concept jargon and Ukrainian anglicisms, fix `features.pillars.auditBody` so Ukrainian accurately states that expected stock balances are hidden from auditors during blind counts, and apply canonical terms («Демо-склад», «Власний склад», «Журнал руху товарів», «Відбір», «Поставка» without `(ASN)` in UK UI, «Контрагенти»).

## Edge cases

| Case | Behaviour |
|---|---|
| Visitor opens `SimulatedUpgradeDialog` and confirms in `uk` or `en` | Neither step renders a decorative badge; plain text explains billing is not connected (zero charges, zero payment inputs); Free-tier quotas (`1`, `5`, `100`, `200`) remain unchanged. |
| Visitor inspects `/uk/features` audit pillar | Copy explains blind cycle counts hide expected stock quantities from auditors (never says "editing" / «Редактування»). |
| Visitor views `/uk/pricing` or `/en/pricing` | Free plan card keeps its functional `freeCurrentBadge`; Paid plan card renders cleanly without a decorative concept badge. |

## Definition of Done

- [ ] `src/shared/i18n/messages-parity.test.ts` passes with 100% key and placeholder parity for `public.json` and confirms deleted badge keys are absent.
- [ ] Decorative `StatusBadge` usages are absent from `features/page.tsx`, `pricing/page.tsx` (Paid card), and `simulated-upgrade-dialog.tsx` while `freeCurrentBadge` remains rendered.
- [ ] `pnpm typecheck` and `pnpm lint` pass with zero errors.
