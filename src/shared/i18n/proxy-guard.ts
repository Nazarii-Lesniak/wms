const SUPPORTED_LOCALES = new Set(["uk", "en"]);
const PROTECTED_PREFIXES = ["/w/", "/w", "/onboarding", "/account"];
const NOINDEX_PREFIXES = ["/w", "/invite", "/account", "/onboarding", "/sign-in", "/sign-up"];
const VALID_UNPREFIXED_FIRST_SEGMENTS = new Set([
  "pricing",
  "features",
  "sign-in",
  "sign-up",
  "account",
  "onboarding",
  "w",
  "invite",
  "api",
  "_next",
  "_vercel",
]);

function stripLocalePrefix(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  const firstSegment = segments[0] ?? "";
  if (!SUPPORTED_LOCALES.has(firstSegment)) {
    return pathname;
  }
  const rest = segments.slice(1).join("/");
  return rest ? `/${rest}` : "/";
}

export interface ProxyRedirectInput {
  readonly pathname: string;
  readonly hasSessionCookie: boolean;
}

/**
 * Fast-path edge redirect for unauthenticated visits to protected workspace/account/onboarding
 * routes while preserving the active locale (`uk` or `en`) and leaving `/invite/[token]` public.
 */
export function resolveProxyRedirect(input: ProxyRedirectInput): string | null {
  const segments = input.pathname.split("/").filter(Boolean);
  const firstSegment = segments[0] ?? "";
  const locale = SUPPORTED_LOCALES.has(firstSegment) ? firstSegment : "uk";
  const pathWithoutLocale = stripLocalePrefix(input.pathname);

  if (pathWithoutLocale.startsWith("/invite/")) {
    return null;
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathWithoutLocale === prefix || pathWithoutLocale.startsWith(`${prefix}/`),
  );

  if (isProtected && !input.hasSessionCookie) {
    return `/${locale}/sign-in`;
  }

  return null;
}

/**
 * Identifies private, invitation, account, onboarding, and auth routes that must receive
 * `X-Robots-Tag: noindex, nofollow` so search crawlers never index tenant IDs or invite tokens.
 */
export function shouldNoIndexPath(pathname: string): boolean {
  const pathWithoutLocale = stripLocalePrefix(pathname);
  return NOINDEX_PREFIXES.some(
    (prefix) => pathWithoutLocale === prefix || pathWithoutLocale.startsWith(`${prefix}/`),
  );
}

/**
 * Identifies unknown first segments (e.g. `/fr/pricing`) so `src/proxy.ts` bypasses next-intl
 * locale-prefix normalization and serves a direct HTTP 404 via `src/app/not-found.tsx`.
 */
export function isInvalidLocalePath(pathname: string): boolean {
  if (pathname === "/") {
    return false;
  }
  const segments = pathname.split("/").filter(Boolean);
  const firstSegment = segments[0] ?? "";
  const lastSegment = segments.at(-1) ?? "";
  if (!firstSegment || firstSegment.includes(".") || lastSegment.includes(".")) {
    return false;
  }
  if (SUPPORTED_LOCALES.has(firstSegment)) {
    return false;
  }
  return !VALID_UNPREFIXED_FIRST_SEGMENTS.has(firstSegment);
}
