export const GMAIL_OAUTH_STATE_COOKIE = "chron0v4_gmail_oauth_state";
export const GMAIL_RETURN_TO_COOKIE = "chron0v4_gmail_return_to";

const ALLOWED_GMAIL_RETURN_PATHS = [
  "/?view=companies",
  "/",
] as const;

export function resolveSafeGmailReturnPath(raw: string | null | undefined): string {
  const trimmed = raw?.trim() ?? "";
  if ((ALLOWED_GMAIL_RETURN_PATHS as readonly string[]).includes(trimmed)) {
    return trimmed;
  }
  return "/?view=companies";
}

export function appendQueryParam(pathWithQuery: string, key: string, value: string): string {
  const separator = pathWithQuery.includes("?") ? "&" : "?";
  return `${pathWithQuery}${separator}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}

export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
  "openid",
  "email",
] as const;

export interface GmailOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  configured: boolean;
}

export function getGmailOAuthConfig(): GmailOAuthConfig {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    "http://localhost:3000/api/networking/gmail/callback";

  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
  };
}

export function buildGmailAuthUrl(state: string): string {
  const { clientId, redirectUri } = getGmailOAuthConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    scope: GMAIL_SCOPES.join(" "),
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}
