import { NextResponse, type NextRequest } from "next/server";
import { deleteSessionByCookieValue } from "@/lib/auth/authService";
import { SESSION_COOKIE, getSessionCookieFromRequest } from "@/lib/auth/sessionCookie";

export async function POST(req: NextRequest) {
  try {
    const cookieVal = getSessionCookieFromRequest(req);
    await deleteSessionByCookieValue(cookieVal);
  } catch {
    // ignore cleanup error
  }

  const res = NextResponse.json({ success: true });
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
