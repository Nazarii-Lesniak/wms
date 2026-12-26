/**
 * Resolves the canonical public origin for metadata, sitemaps, and robots directives.
 * Reuses NEXT_PUBLIC_APP_URL (shared with Better Auth) before Vercel and localhost fallbacks.
 */
export function resolveSiteBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  const vercelProductionUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProductionUrl) {
    return `https://${vercelProductionUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  return "http://localhost:3000";
}
