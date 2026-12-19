import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import {
  resolveAuthSecret,
  shouldProxyUseSecureCookie,
} from "@/lib/auth-config";

const publicRoutes = ["/sign-in", "/login", "/auth/google/callback", "/mock"];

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
    console.error("AUTH_SECRET / NEXTAUTH_SECRET is not configured in production.");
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

  const isAuthPage = pathname === "/sign-in" || pathname === "/login";

  if (isAuthPage) {
    if (token?.email) {
      return NextResponse.redirect(new URL("/dashboard", nextUrl));
    }
    return NextResponse.next();
  }

  const isPublicNoteRoute = /^\/notes\/[^/]+$/.test(pathname) && pathname !== "/notes/new";
  const isPublicRoute =
    publicRoutes.some((route) => pathname.startsWith(route)) || isPublicNoteRoute;

  if (isPublicRoute) {
    return NextResponse.next();
  }

  if (!token?.email) {
    return NextResponse.redirect(new URL("/sign-in", nextUrl));
  }

  const isAllowed = token.isAllowed === true;
  const isMockRoute = pathname.startsWith("/mock");

  if (!isAllowed && !isMockRoute) {
    return NextResponse.redirect(new URL("/mock", nextUrl));
  }

  if (isAllowed && isMockRoute) {
    return NextResponse.redirect(new URL("/dashboard", nextUrl));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|png|gif|svg|ttf|woff2?|ico|json|csv|zip)).*)",
  ],
};
