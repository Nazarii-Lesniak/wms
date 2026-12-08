const SUPPORTED_LOCALES = new Set(["uk", "en"]);
const PROTECTED_PREFIXES = ["/w/", "/w", "/onboarding", "/account"];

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
  const pathWithoutLocale = SUPPORTED_LOCALES.has(firstSegment)
    ? `/${segments.slice(1).join("/")}`
    : input.pathname;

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
