import { type NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { resolveProxyRedirect } from "@/modules/auth/presentation/proxy-guard";
import { routing } from "@/shared/i18n/routing";

const intlMiddleware = createMiddleware(routing);

export default function proxy(request: NextRequest) {
  const hasSessionCookie =
    request.cookies.has("better-auth.session_token") ||
    request.cookies.has("__Secure-better-auth.session_token");

  const redirectTarget = resolveProxyRedirect({
    pathname: request.nextUrl.pathname,
    hasSessionCookie,
  });

  if (redirectTarget) {
    return NextResponse.redirect(new URL(redirectTarget, request.url));
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
