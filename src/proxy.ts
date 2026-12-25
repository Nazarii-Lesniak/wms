import { type NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import {
  isInvalidLocalePath,
  resolveProxyRedirect,
  shouldNoIndexPath,
} from "@/shared/i18n/proxy-guard";
import { routing } from "@/shared/i18n/routing";

const intlMiddleware = createMiddleware(routing);

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isInvalidLocalePath(pathname)) {
    return NextResponse.next();
  }

  const hasSessionCookie =
    request.cookies.has("better-auth.session_token") ||
    request.cookies.has("__Secure-better-auth.session_token");

  const redirectTarget = resolveProxyRedirect({
    pathname,
    hasSessionCookie,
  });

  const response = redirectTarget
    ? NextResponse.redirect(new URL(redirectTarget, request.url))
    : intlMiddleware(request);

  if (shouldNoIndexPath(pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return response;
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
