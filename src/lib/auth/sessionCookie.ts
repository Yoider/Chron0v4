import type { NextRequest } from "next/server";

export const SESSION_COOKIE = "c0v4_session";
export const SESSION_TTL_DAYS = 30;

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.SHARE_COOKIE_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    "chron0v4-local-session-secret"
  );
}

export function parseCookieHeader(
  header: string | null | undefined,
  name: string
): string | null {
  if (!header) return null;
  const parts = header.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function getSessionCookieFromRequest(req: Request | NextRequest): string | null {
  if ("cookies" in req && typeof req.cookies?.get === "function") {
    return req.cookies.get(SESSION_COOKIE)?.value ?? null;
  }
  return parseCookieHeader(req.headers.get("cookie"), SESSION_COOKIE);
}

export async function signSessionToken(token: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(getSessionSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(token));
  const hex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${token}.${hex}`;
}

export async function verifySignedSessionCookie(
  cookieVal: string | null | undefined
): Promise<string | null> {
  if (!cookieVal) return null;
  const dotIdx = cookieVal.lastIndexOf(".");
  if (dotIdx <= 10) return null;
  const token = cookieVal.slice(0, dotIdx);
  if (!token) return null;

  const expected = await signSessionToken(token);
  if (expected.length !== cookieVal.length) return null;

  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ cookieVal.charCodeAt(i);
  }
  return diff === 0 ? token : null;
}
