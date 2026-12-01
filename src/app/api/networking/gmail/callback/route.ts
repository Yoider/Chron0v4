import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  GmailIntegrationError,
  exchangeCodeForTokens,
} from "@/lib/gmail/gmailClient";
import {
  GMAIL_OAUTH_STATE_COOKIE,
  GMAIL_RETURN_TO_COOKIE,
  appendQueryParam,
  resolveSafeGmailReturnPath,
} from "@/lib/gmail/gmailConfig";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = url.origin;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  const cookieStore = await cookies();
  const storedRaw = cookieStore.get(GMAIL_OAUTH_STATE_COOKIE)?.value ?? "";
  const returnTo = resolveSafeGmailReturnPath(
    cookieStore.get(GMAIL_RETURN_TO_COOKIE)?.value
  );
  const validStates = storedRaw.split(",").filter(Boolean);
  cookieStore.delete(GMAIL_OAUTH_STATE_COOKIE);
  cookieStore.delete(GMAIL_RETURN_TO_COOKIE);

  if (oauthError) {
    return NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "gmail_error", oauthError)}`
    );
  }

  if (!code || !state || !validStates.includes(state)) {
    return NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "gmail_error", "invalid_state")}`
    );
  }

  try {
    await exchangeCodeForTokens(code);
    return NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "gmail", "connected")}`
    );
  } catch (error) {
    const reason =
      error instanceof GmailIntegrationError
        ? error.message
        : "token_exchange_failed";
    return NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "gmail_error", reason)}`
    );
  }
}
