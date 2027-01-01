import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import {
  resolveAuthSecret,
  shouldProxyUseSecureCookie,
} from "@/lib/auth-config";

const publicRoutes = ["/sign-in", "/login", "/auth/google/callback"];

function matchesRouteSegment(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}

export async function proxy(request: NextRequest) {
  const { nextUrl } = request;
  const pathname = nextUrl.pathname;

  // Let all API routes pass through to be handled by Route Handlers with JSON responses
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const secret = resolveAuthSecret();

  let token = null;
  if (!secret) {
    console.error("AUTH_SECRET / NEXTAUTH_SECRET is not configured.");
  } else {
    try {
      const useSecureCookie = shouldProxyUseSecureCookie({
        requestProtocol: nextUrl.protocol,
        forwardedProto: request.headers.get("x-forwarded-proto"),
      });

      token = await getToken({
        req: request,
        secret,
        secureCookie: useSecureCookie,
      });
    } catch (error) {
      console.error("proxy getToken error:", error);
    }
  }

  const isAuthPage =
    matchesRouteSegment(pathname, "/sign-in") ||
    matchesRouteSegment(pathname, "/login");

  if (isAuthPage) {
    if (token?.email) {
      return NextResponse.redirect(new URL("/dashboard", nextUrl));
    }
    return NextResponse.next();
  }

  const isPublicShareRoute = /^\/share\/[A-Za-z0-9_-]+$/.test(pathname);
  const isPublicRoute =
    publicRoutes.some((route) => matchesRouteSegment(pathname, route)) ||
    isPublicShareRoute;

  if (isPublicRoute) {
    return NextResponse.next();
  }

  const isMockRoute = matchesRouteSegment(pathname, "/mock");
  if (isMockRoute) {
    // Allowlisted users visiting /mock are redirected to /dashboard; others can view /mock (F-18)
    if (token?.email && token.isAllowed === true) {
      return NextResponse.redirect(new URL("/dashboard", nextUrl));
    }
    return NextResponse.next();
  }

  if (!token?.email) {
    return NextResponse.redirect(new URL("/sign-in", nextUrl));
  }

  if (token.isAllowed !== true) {
    return NextResponse.redirect(new URL("/mock", nextUrl));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|png|gif|svg|ttf|woff2?|ico|json|csv|zip)).*)",
  ],
};
