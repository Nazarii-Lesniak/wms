---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead"]
updated_at: "2026-12-15"
feature_size: "M"
ticket: "roadmap-step-6-inbound-receiving"
---

# 0005 — Enforce client UUIDv7 receipt idempotency and partial Quarantine Disposition

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Nazarii Lesniak, Architect

## Context

Dock receiving suffers from double-taps, flaky mobile connections, and rapid barcode-scanner replays (AC-05), yet a `Receiver` must still be able to post two distinct physical receipt batches of identical `SKU` and quantity on the same `ASN` (e.g., two identical pallets of 10 boxes). Additionally, Spec §8 Open Question #2 (due before `sdd:design`) asked whether `Quarantine Disposition` should support partial integer `Base UoM` quantities or only full-quant resolution.

## Decision drivers

- AC-05 & Spec §6 NFR: 0 duplicate receipt postings under retries without collapsing two distinct physical receipt batches of identical `SKU` and quantity.
- AC-08 & Spec §8 Open Question #2: supervisors frequently need to release undamaged units (`Release to Good`) while scrapping damaged ones (`Write-off / Scrap`) from the same quarantine lot.
- `AGENTS.md` / `src/shared/ids/`: RFC 9562 UUIDv7 is the repository's canonical ID format.

## Considered options

1. **Client-generated UUIDv7 `idempotency_key` (`UNIQUE(warehouse_id, idempotency_key)`) + partial integer `Base UoM` `Quarantine Disposition`** — The receiving form generates a fresh UUIDv7 per receipt confirmation attempt (rotating it only after success or explicit reset), while `Quarantine Disposition` accepts any positive integer `1 <= quantity <= quant.quantityOnHand`.
2. **Client-generated UUIDv7 `idempotency_key` + full-quant-only `Quarantine Disposition`** — Same receipt idempotency, but every disposition resolves the entire `Quarantine` `Stock Quant` balance in one action.
3. **Server-side time-window deduplication on `(asn_line_id, sku_id, batch_id, quantity)`** — Reject identical receipt tuples submitted within N seconds.

## Decision outcome

**Chosen:** Option 1 (Client-generated UUIDv7 `idempotency_key` + partial integer `Base UoM` `Quarantine Disposition`). Explicit client idempotency keys cleanly distinguish retries from two legitimate identical pallets, and partial-quantity disposition natively fits `stock_quants` and `stock_ledger_entries` while resolving Spec §8 Open Question #2.

## Consequences

**Positive**
- Retries of an in-flight receipt confirmation safely return the original receipt + `Putaway Task` outcome with zero duplicate stock or tasks.
- Supervisors can split a single quarantine lot across `Release to Good`, `Write-off / Scrap`, and `Return to Supplier` without workarounds.

**Negative**
- The receiving UI must manage `idempotency_key` lifecycle carefully (rotate on confirmed receipt or edited payload; retain on network timeout/retry).
- Partial disposition requires an integer quantity input and balance validation (`1 <= quantity <= quant.quantityOnHand` on the target `defect`/`quarantine` `Stock Quant` inside the `Quarantine` `Bin`).

**Neutral**
- Resolves Spec §8 Open Question #2; no open architectural decision remains for `Quarantine Disposition` granularity.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0003-orchestrate-cross-module-writes-in-single-database-transaction]]
