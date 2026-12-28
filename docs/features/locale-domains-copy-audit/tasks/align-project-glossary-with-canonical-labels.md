---
id: T4
title: "Align root CONTEXT.md glossary with canonical UK and EN display labels"
layer: "docs"
deps: []
blocks: ["T5"]
acs: ["AC-10"]
files_hint: [
  "CONTEXT.md"
]
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "S"
status: "done"
step: "COMMIT"
---

# T4 — Align root CONTEXT.md glossary with canonical UK and EN display labels

## Place in the sequence

- **Blocked by:** none · **Blocks:** T5 (sync tests & verify) · **Wave:** 1 (parallel with T1).
- **Lane:** own lane (`CONTEXT.md` only).

## Why (user story)

> **As a** Warehouse Manager / Supervisor or WMS Operator / Dispatcher
> **I want** clear, unambiguous labels and plain-language explanations across counterparties, bin holds, batch holds, stock movements, discrepancy adjustments, and dashboards
> **So that** I can manage orders, holds, and audit decisions accurately without decoding internal database jargon.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task updates the single canonical project glossary (`CONTEXT.md`) so every UI-facing term records its locked Ukrainian and English display labels alongside historical technical names in parentheses, preventing future terminology drift.

## Inlined context

> Update root `CONTEXT.md` by adding canonical UK + EN UI display labels to glossary entries and removing awkward jargon from prose while retaining technical/historical term names in parentheses so prior feature specs remain readable.
>
> — `idea-brief.md §5, CONTEXT.md rule, verbatim` · full text: [idea-brief.md](../idea-brief.md)

> **Hard rule:** Do NOT alter historical MVP discovery records (`docs/idea-brief.md`) or past feature specifications — `CONTEXT.md` retains technical/historical term names in parentheses alongside the new canonical display labels.
>
> — `spec.md §3, Non-goals, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) or [idea-brief.md](../idea-brief.md) in full and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-10 — cross-context

> **Given** canonical Ukrainian and English display labels are locked across all twelve domain catalogs and decorative badges are removed from public surfaces
> **When** the project glossary, workspace command-palette aliases, and all automated verification suites run together
> **Then** every glossary entry reflects the canonical Ukrainian and English display labels (retaining historical technical names in parentheses for backward readability of prior specs), every automated test loads translations through the shared domain loader, and all text-coupled unit and end-to-end assertions pass against the updated copy with zero stale-term failures.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Audit all 54 terms and invariants in `CONTEXT.md` against the locked canonical terminology table (`spec.md §5 AC-02..AC-04`).
- [ ] Annotate every UI-facing term in `CONTEXT.md` with its canonical UK and EN UI display labels (e.g., `Demo Warehouse` / «Демо-склад» (historically `Sandbox Warehouse`), `Bin Hold` / «Блокування комірки» (historically `Soft Freeze`), `Stock Movement Ledger` / «Журнал руху товарів» (historically zero-sum three-counter ledger), `ASN` / «Поставка» in UK UI & «Накладна приймання» in UK explanations, `Picking` / «Відбір», `Picker` / «Комплектувальник», `Partners` / «Контрагенти», `Cycle Count` / «Циклічна інвентаризація» / «Перерахунок», `Putback` / «Повернення на полицю», `Short-Pick` / «Нестача при відборі», `Lost & Found` / «Коригування залишків» / «Списання та надлишки»).
- [ ] Clean awkward internal jargon from `CONTEXT.md` prose while preserving every domain invariant and backward-compatible technical term reference.

## Edge cases

| Case | Behaviour |
|---|---|
| Prior feature spec references `Sandbox Warehouse`, `Soft Freeze`, or `ASN` | Historical technical name remains visible in parentheses in `CONTEXT.md`, so prior specs stay unambiguous. |
| Role names used across `spec.md` and `roles.ts` | Canonical 12 role definitions remain intact and mapped to their updated UK/EN UI labels. |

## Definition of Done

- [ ] Every UI-facing entry in `CONTEXT.md` includes canonical UK and EN UI display labels matching `spec.md §5 AC-02..AC-04`, with historical names preserved in parentheses.
- [ ] `docs/idea-brief.md` and prior feature specs remain completely untouched (`git diff --name-only` shows only `CONTEXT.md`).
- [ ] Markdown lint / formatting is clean.
