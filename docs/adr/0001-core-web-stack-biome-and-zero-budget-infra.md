---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: []
updated_at: "2026-12-06"
feature_size: "N/A"
ticket: "repo-foundation"
---

# 0001 — Use Next.js 16, TypeScript 7, Better Auth, Biome 2, Tailwind v4, next-intl, TanStack Query, and UploadThing on $0 Vercel + Neon

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Nazarii Lesniak (Owner / Architect)

## Context

The WMS service is a greenfield, bilingual (`uk` default, `en`), mobile-and-desktop portfolio SaaS application that must run on a strict `$0` infrastructure budget while demonstrating production-grade warehouse operations and concurrency handling. The project needs a coherent, modern TypeScript web stack with pinned compatible versions, fast linting/formatting without legacy ESLint/TypeScript-API friction, zero-cost auth supporting Google OAuth plus Email/Username & Password without a paid email server, and Neon-safe real-time queue polling.

## Decision drivers

- **Strict `$0` infrastructure ceiling** (`docs/idea-brief.md` §5, §6): Vercel Free hosting + Neon Free PostgreSQL (100 CU-hrs/mo, 5-minute scale-to-zero) + zero paid transactional email service.
- **Full mobile + desktop parity and bilingual localization** (`docs/idea-brief.md` §2, §5): Ukrainian (`uk`, default) and English (`en`), adaptive layouts, hybrid Zod forms, Light/Dark themes.
- **TypeScript 7 native compiler compatibility**: TypeScript 7 (Go port) removes the legacy `lib/typescript.js` programmatic API, making ESLint/`typescript-eslint` fragile while pairing cleanly with Next.js 16.4+ (`tsc` CLI) and Biome 2.x.
- **Neon Free compute preservation** (`docs/idea-brief.md` §6): Unconditional 5–10s polling blocks Neon's 5-minute scale-to-zero and exhausts 100 CU-hrs/mo.

## Considered options

1. **Next.js 16.4+ + TypeScript 7.0/7.1 + Node.js 26 LTS + PNPM 10+ + Better Auth 1.7+ + Biome 2.x + Tailwind CSS 4.2+ / shadcn/ui / Motion 12 + next-intl 4 + Zod 4.6+ / RHF 7 (`@hookform/resolvers` 5+) + TanStack Query 5.90+ (idle/visibility-gated) + `StoragePort` (UploadThing 7 Free default) + Vitest 4 / Playwright 1.58+** — Unified full-stack TypeScript runtime with native TS7 support, single fast linter/formatter/boundary-enforcer, turnkey auth with username/email/Google, and swappable thumbnail storage.
2. **Next.js 16 + TypeScript 6 + Auth.js v5 + ESLint 9 + Prettier + custom fetch polling + direct Neon S3 SDK** — Requires hand-rolling Credentials username/password flows in Auth.js v5, maintaining ESLint + Prettier configs separately, and writing S3 presigned-URL upload routes for a single optional thumbnail.
3. **Separate SPA frontend (Vite/React) + standalone Node/Go API server** — Splits deployment across two free-tier hosts with cold-start coordination and CORS complexity, losing Next.js App Router SSR/SEO and Server Actions.

## Decision outcome

**Chosen:** Option 1. It meets the `$0` hosting ceiling on Vercel + Neon, runs natively on Node.js 26 LTS (Vercel default) and TypeScript 7 without `lib/typescript.js` breakage by using Biome 2.x instead of ESLint + Prettier, provides full username/email/Google auth via Better Auth 1.7+ without an email verification blocker, protects Neon CU-hrs via visibility + 90s idle-gated TanStack Query polling, and isolates optional SKU thumbnails behind `StoragePort` with UploadThing 7 Free as the zero-boilerplate default.

## Consequences

**Positive**
- Single deployment unit on Vercel (`$0`) with fast native TypeScript 7 `tsc` checks and single-tool Biome 2.x formatting, linting, and import-boundary checks.
- Better Auth 1.7+ supplies Drizzle PostgreSQL persistence, scrypt password hashing, username + email login, Google OAuth, and `emailVerified` readiness out of the box.
- `StoragePort` keeps SKU thumbnail storage vendor-agnostic so switching from UploadThing Free (2 GB) to Neon S3 Object Storage (5 GB) touches only one adapter file.
- Visibility + 90s idle-gated polling prevents idle tabs from keeping Neon awake past scale-to-zero.

**Negative**
- TypeScript 7 CLI type-checking in Next.js 16 prints native `tsc` diagnostics rather than legacy Next.js custom code frames.
- Zod 4.6+ with `react-hook-form` 7.x strictly requires `@hookform/resolvers` `^5.0.0` (older resolvers fail compilation).
- Better Auth 1.7+ requires all `@better-auth/*` packages to stay on the same minor release and includes the `account.issuer` schema column.

**Neutral**
- Next.js 16 uses `src/proxy.ts` (replacing legacy `middleware.ts`) and explicit `use cache` opt-in; authenticated tenant reads must never opt into shared caches.
- Node.js 26 LTS uses HTTP/2 by default in built-in `fetch` (`response.statusText` is empty on HTTP/2); code must inspect numeric `response.status`, never `statusText`.

## Links

- Brief: [idea-brief.md](../idea-brief.md)
- Architecture Map: [architecture-map.md](../architecture-map.md)
- Related ADRs: [0002-modular-domain-monolith-and-biome-layer-boundaries.md](./0002-modular-domain-monolith-and-biome-layer-boundaries.md), [0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md](./0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md)
