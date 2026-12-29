# Changelog — `portfolio-readme-favicons`

## `portfolio-readme-favicons` — Bilingual portfolio README, adaptive cross-platform favicons & repository hygiene

**What:** Turns the RackLoop repository into a self-contained portfolio showcase, adds a complete cross-platform adaptive favicon and web app manifest set, and closes repository hygiene gaps:
- **Bilingual portfolio README & MIT license (`AC-01`, `AC-02`, `AC-05`, `AC-06`):** Adds English default `README.md` at the repository root and Ukrainian `docs/readme/README.uk.md` with a top-of-page bidirectional language switcher, theme-adaptive `<picture>` `Sandbox Warehouse` dashboard screenshots in matching UI languages (`docs/readme/assets/hero-{en,uk}-{light,dark}.png`), vector brand logo (`docs/readme/assets/logo.svg`), warehouse floor origin story, AI-assisted spec-driven development section, verified engineering decisions table, registration-first live demo steps, author contacts, and root `LICENSE` (MIT).
- **Adaptive cross-platform favicons, web app manifest & chrome theme color (`AC-03`, `AC-05`, `AC-07`):** Generates light/dark adaptive `src/app/icon.svg` (`prefers-color-scheme: dark`), multi-size legacy `src/app/favicon.ico` (`16/32/48 px`), opaque `180×180` `src/app/apple-icon.png`, Android/PWA icons in `public/icons/{icon-192,icon-512,icon-maskable-512}.png` (maskable safe-zone padded), `src/app/manifest.ts` (`/manifest.webmanifest`), adaptive `viewport.themeColor` (`#ffffff` / `#0b1120`) in `src/app/[locale]/layout.tsx`, and unit test coverage in `src/app/manifest.test.ts`. All dot-suffixed static icon and manifest routes bypass locale/auth redirects cleanly via `src/proxy.ts`.
- **Repository hygiene (`AC-04`, `AC-06`):** Adds `package.json` metadata (`description`, `license`, `author`, `homepage`, `repository`), `.nvmrc` (`26`), `.gitattributes` (LF text normalization + explicit `binary` rules for image/icon assets), and `!.env.example` in `.gitignore` so local secrets stay ignored while the example template remains trackable.

**Why:** Gives technical recruiters, engineering managers, and collaborators an immediate, trustworthy portfolio entry point in English and Ukrainian while ensuring RackLoop displays crisp, theme-adaptive icons across desktop browsers and mobile home screens ([spec](spec.md) §1/§2). Route `quick` (size `XS`): zero DB schema, API, or domain-boundary changes (existing foundation ADRs `0001`–`0003` remain unchanged).

**How to use:**
- **Repository landing page:** Open the repository root for English (`README.md`) or click **Українська** in the top-right switcher for `docs/readme/README.uk.md`.
- **Browser & mobile icons:** Next.js automatically serves `/icon.svg`, `/favicon.ico`, `/apple-icon.png`, and `/manifest.webmanifest` (referencing `/icons/*.png`) with zero manual `<head>` wiring.

**Operational notes:**
- Migration: none (zero DB schema or migration changes).
- Feature flag / config: none.
- Rollback: revert the merge commit on `main`; no database or environment rollback is needed.

**Acceptance criteria delivered:** `AC-01`, `AC-02`, `AC-03`, `AC-04`, `AC-05`, `AC-06`, `AC-07`. Final independent clean-context review verdict: `PASS` (`REVIEW_CLEAN: ef859a2..8ff5b81`, [review-2026-12-29.md](_review/review-2026-12-29.md)).
