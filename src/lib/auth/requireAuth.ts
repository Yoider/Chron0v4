import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import type { User } from "@prisma/client";
import { validateSessionCookieValue } from "./authService";
import { SESSION_COOKIE, getSessionCookieFromRequest } from "./sessionCookie";

export async function getOptionalAuthUser(
  req?: Request | NextRequest
): Promise<User | null> {
  let cookieVal: string | null = null;
  if (req) {
    cookieVal = getSessionCookieFromRequest(req);
  }
  if (!cookieVal) {
    try {
      const store = await cookies();
      cookieVal = store.get(SESSION_COOKIE)?.value ?? null;
    } catch {
      cookieVal = null;
    }
  }
  if (!cookieVal) return null;

  const session = await validateSessionCookieValue(cookieVal);
  return session?.user ?? null;
}

export async function requireAuth(req?: Request | NextRequest): Promise<User> {
  const user = await getOptionalAuthUser(req);
  if (!user) {
    throw NextResponse.json(
      { success: false, error: "No autenticado" },
      { status: 401 }
    );
  }
  return user;
}

export async function requireAdmin(req?: Request | NextRequest): Promise<User> {
  const user = await requireAuth(req);
  if (user.role !== "ADMIN") {
    throw NextResponse.json(
      { success: false, error: "Se requieren permisos de administrador" },
      { status: 403 }
    );
  }
  return user;
}
