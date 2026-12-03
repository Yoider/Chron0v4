import { NextResponse, type NextRequest } from "next/server";
import {
  getSessionCookieFromRequest,
  verifySignedSessionCookie,
} from "@/lib/auth/sessionCookie";

function isPublicPath(pathname: string, searchParams: URLSearchParams): boolean {
  if (pathname === "/login" || pathname.startsWith("/login/")) return true;
  if (pathname.startsWith("/share/")) return true;
  if (pathname === "/api/auth/login" || pathname === "/api/auth/logout") {
    return true;
  }
  if (pathname.startsWith("/api/share/")) return true;
  if (
    (pathname.startsWith("/studio/") || pathname.startsWith("/api/studio/")) &&
    Boolean(searchParams.get("shareToken")?.trim())
  ) {
    return true;
  }
  // Note: /api/media/[assetId] validates either shareToken+PIN or c0v4_session internally
  if (pathname.startsWith("/api/media/")) return true;
  return false;
}

export async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;

  if (isPublicPath(pathname, searchParams)) {
    return NextResponse.next();
  }

  const cookieVal = getSessionCookieFromRequest(request);
  const token = await verifySignedSessionCookie(cookieVal);

  if (token) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { success: false, error: "No autenticado" },
      { status: 401 }
    );
  }

  const loginUrl = new URL("/login", request.url);
  if (pathname !== "/") {
    loginUrl.searchParams.set("next", `${pathname}${search}`);
  }
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};
