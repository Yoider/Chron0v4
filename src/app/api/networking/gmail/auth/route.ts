import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  GMAIL_OAUTH_STATE_COOKIE,
  GMAIL_RETURN_TO_COOKIE,
  appendQueryParam,
  buildGmailAuthUrl,
  getGmailOAuthConfig,
  resolveSafeGmailReturnPath,
} from "@/lib/gmail/gmailConfig";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = url.origin;
  const returnTo = resolveSafeGmailReturnPath(url.searchParams.get("returnTo"));
  const cfg = getGmailOAuthConfig();

  if (!cfg.configured) {
    return NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "gmail_error", "not_configured")}`
    );
  }

  const cookieStore = await cookies();
  const prevRaw = cookieStore.get(GMAIL_OAUTH_STATE_COOKIE)?.value ?? "";
  const prevStates = prevRaw.split(",").filter(Boolean).slice(-2);
  const state = crypto.randomUUID();
  const authUrl = buildGmailAuthUrl(state);
  const response = NextResponse.redirect(authUrl);

  response.cookies.set(
    GMAIL_OAUTH_STATE_COOKIE,
    [...prevStates, state].join(","),
    {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
      secure: process.env.NODE_ENV === "production",
    }
  );

  response.cookies.set(GMAIL_RETURN_TO_COOKIE, returnTo, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
    secure: process.env.NODE_ENV === "production",
  });

  return response;
}
