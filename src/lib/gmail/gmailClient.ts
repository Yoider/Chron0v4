import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  GmailConnectionStatus,
  GmailReplyAlert,
  GmailSupervisorState,
  GmailSyncResult,
  LeadStatus,
} from "@/types";
import { getGmailOAuthConfig } from "./gmailConfig";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

interface GoogleTokenResponse {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
}

interface GoogleErrorPayload {
  error?: string | { message?: string; code?: number };
  error_description?: string;
}

interface GmailProfileResponse {
  emailAddress: string;
}

interface GmailSendResponse {
  id: string;
  threadId: string;
}

interface GmailMessagesListResponse {
  messages?: Array<{ id: string; threadId: string }>;
}

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailMessagePart {
  mimeType?: string;
  headers?: GmailHeader[];
  body?: {
    data?: string;
    size?: number;
  };
  parts?: GmailMessagePart[];
}

interface GmailThreadMessage {
  id: string;
  threadId?: string;
  snippet?: string;
  internalDate?: string;
  labelIds?: string[];
  payload?: GmailMessagePart;
}

interface GmailThreadResponse {
  id: string;
  messages?: GmailThreadMessage[];
}

export class GmailIntegrationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = "GmailIntegrationError";
    this.statusCode = statusCode;
  }
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function decodeGmailSnippet(snippet: string | undefined): string {
  if (!snippet) return "";
  return snippet
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function encodeSubjectRfc2047(subject: string): string {
  const clean = sanitizeHeaderValue(subject);
  const asciiOnly = /^[\x20-\x7E]*$/.test(clean);
  if (asciiOnly) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

export function encodeMimeEmail(params: {
  from: string;
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
}): string {
  const lines = [
    `From: ${sanitizeHeaderValue(params.from)}`,
    `To: ${sanitizeHeaderValue(params.to)}`,
    `Subject: ${encodeSubjectRfc2047(params.subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
  ];

  if (params.inReplyTo) {
    lines.push(`In-Reply-To: ${sanitizeHeaderValue(params.inReplyTo)}`);
  }
  if (params.references) {
    lines.push(`References: ${sanitizeHeaderValue(params.references)}`);
  }

  const rawMime = `${lines.join("\r\n")}\r\n\r\n${params.body}`;
  return Buffer.from(rawMime, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

async function extractGoogleError(res: Response): Promise<string> {
  try {
    const payload = (await res.json()) as GoogleErrorPayload;
    if (typeof payload.error_description === "string" && payload.error_description) {
      return payload.error_description;
    }
    if (typeof payload.error === "object" && payload.error?.message) {
      return payload.error.message;
    }
    if (typeof payload.error === "string") {
      return payload.error;
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  return `Google API devolvió HTTP ${res.status}`;
}

export async function getGmailConnectionStatus(): Promise<GmailConnectionStatus> {
  const cfg = getGmailOAuthConfig();
  const [account, unreadRepliesCount] = await Promise.all([
    prisma.gmailAccount.findFirst({
      orderBy: { updatedAt: "desc" },
    }),
    prisma.companyEmail.count({
      where: {
        direction: "INBOUND",
        isRead: false,
      },
    }),
  ]);

  return {
    configured: cfg.configured,
    connected: Boolean(account),
    email: account?.email ?? null,
    lastSyncedAt: account?.lastSyncedAt
      ? account.lastSyncedAt.toISOString()
      : null,
    redirectUri: cfg.redirectUri,
    supervisorEnabled: account?.supervisorEnabled ?? true,
    supervisorIntervalSec: account?.supervisorIntervalSec ?? 120,
    unreadRepliesCount,
  };
}

export async function disconnectGmailAccount(): Promise<void> {
  await prisma.gmailAccount.deleteMany();
}

export async function exchangeCodeForTokens(code: string) {
  const cfg = getGmailOAuthConfig();
  if (!cfg.configured) {
    throw new GmailIntegrationError(
      "Falta configurar GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en .env.",
      400
    );
  }

  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    throw new GmailIntegrationError(
      `No se pudo intercambiar el código OAuth: ${await extractGoogleError(tokenRes)}`,
      400
    );
  }

  const tokens = (await tokenRes.json()) as GoogleTokenResponse;

  const profileRes = await fetch(`${GMAIL_API_BASE}/profile`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (!profileRes.ok) {
    throw new GmailIntegrationError(
      `Error obteniendo perfil de Gmail: ${await extractGoogleError(profileRes)}`,
      400
    );
  }
  const profile = (await profileRes.json()) as GmailProfileResponse;

  const expiresAt = tokens.expires_in
    ? new Date(Date.now() + tokens.expires_in * 1000)
    : null;

  const existing = await prisma.gmailAccount.findUnique({
    where: { email: profile.emailAddress },
  });

  return prisma.gmailAccount.upsert({
    where: { email: profile.emailAddress },
    update: {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? existing?.refreshToken ?? null,
      scope: tokens.scope ?? existing?.scope ?? null,
      tokenType: tokens.token_type ?? "Bearer",
      expiresAt,
    },
    create: {
      email: profile.emailAddress,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? null,
      scope: tokens.scope ?? null,
      tokenType: tokens.token_type ?? "Bearer",
      expiresAt,
    },
  });
}

export async function getValidAccessToken(): Promise<{
  account: NonNullable<Awaited<ReturnType<typeof prisma.gmailAccount.findFirst>>>;
  accessToken: string;
}> {
  const account = await prisma.gmailAccount.findFirst({
    orderBy: { updatedAt: "desc" },
  });
  if (!account) {
    throw new GmailIntegrationError(
      "No hay ninguna cuenta de Gmail conectada en CHRON0V4.",
      401
    );
  }

  const refreshThreshold = Date.now() + 120_000;
  const needsRefresh =
    Boolean(account.expiresAt) &&
    account.expiresAt!.getTime() <= refreshThreshold;

  if (!needsRefresh) {
    return { account, accessToken: account.accessToken };
  }

  if (!account.refreshToken) {
    throw new GmailIntegrationError(
      "El token de Gmail ha caducado y no tiene refresh_token. Reconecta Gmail desde el botón Conectar Gmail.",
      401
    );
  }

  const cfg = getGmailOAuthConfig();
  if (!cfg.configured) {
    throw new GmailIntegrationError(
      "Faltan GOOGLE_CLIENT_ID o GOOGLE_CLIENT_SECRET en .env para renovar el token.",
      400
    );
  }

  const refreshRes = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: account.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!refreshRes.ok) {
    throw new GmailIntegrationError(
      `No se pudo renovar el acceso a Gmail: ${await extractGoogleError(refreshRes)}`,
      401
    );
  }

  const renewed = (await refreshRes.json()) as GoogleTokenResponse;
  const nextExpiresAt = renewed.expires_in
    ? new Date(Date.now() + renewed.expires_in * 1000)
    : account.expiresAt;

  const updated = await prisma.gmailAccount.update({
    where: { id: account.id },
    data: {
      accessToken: renewed.access_token,
      expiresAt: nextExpiresAt,
      scope: renewed.scope ?? account.scope,
    },
  });

  return { account: updated, accessToken: updated.accessToken };
}

export async function sendGmailForLead(params: {
  leadId: string;
  emailSubject?: string;
  emailDraft?: string;
}) {
  const lead = await prisma.companyLead.findUnique({
    where: { id: params.leadId },
  });
  if (!lead) {
    throw new GmailIntegrationError(
      `No se encontró el contacto con ID ${params.leadId}.`,
      404
    );
  }
  if (!lead.email || !lead.email.trim()) {
    throw new GmailIntegrationError(
      `La empresa ${lead.companyName} no tiene email registrado.`,
      400
    );
  }

  const subject =
    params.emailSubject?.trim() ||
    lead.emailSubject?.trim() ||
    `Seguimiento ${lead.sourceEvent || "InproInnova 2026"} — Yoider Murillo (Desarrollador Full Stack)`;
  const body = params.emailDraft?.trim() || lead.emailDraft?.trim();

  if (!body) {
    throw new GmailIntegrationError(
      `La empresa ${lead.companyName} no tiene borrador de correo listo para enviar.`,
      400
    );
  }

  const { account, accessToken } = await getValidAccessToken();
  const raw = encodeMimeEmail({
    from: account.email,
    to: lead.email.trim(),
    subject,
    body,
  });

  const sendRes = await fetch(`${GMAIL_API_BASE}/messages/send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      raw,
      ...(lead.externalThreadId ? { threadId: lead.externalThreadId } : {}),
    }),
  });

  if (!sendRes.ok) {
    throw new GmailIntegrationError(
      `Error enviando correo en Gmail: ${await extractGoogleError(sendRes)}`,
      sendRes.status === 401 ? 401 : 502
    );
  }

  const sent = (await sendRes.json()) as GmailSendResponse;
  const nextStatus: LeadStatus =
    lead.status === "INTERVIEW" ? "INTERVIEW" : "SENT";

  const updatedLead = await prisma.companyLead.update({
    where: { id: lead.id },
    data: {
      status: nextStatus,
      sentAt: new Date(),
      emailSubject: subject,
      emailDraft: body,
      externalThreadId: sent.threadId,
      lastGmailMessageId: sent.id,
      gmailThreadCount: Math.max(lead.gmailThreadCount, 0) + 1,
    },
  });

  return {
    lead: updatedLead,
    messageId: sent.id,
    threadId: sent.threadId,
    fromEmail: account.email,
  };
}

function getHeaderValue(
  headers: GmailHeader[] | undefined,
  headerName: string
): string {
  if (!headers) return "";
  const match = headers.find(
    (h) => h.name?.toLowerCase() === headerName.toLowerCase()
  );
  return match?.value ?? "";
}

function parseMessageTimestamp(msg: GmailThreadMessage): Date | null {
  if (msg.internalDate) {
    const ms = Number(msg.internalDate);
    if (!Number.isNaN(ms) && ms > 0) return new Date(ms);
  }
  const dateHeader = getHeaderValue(msg.payload?.headers, "Date");
  if (dateHeader) {
    const parsed = new Date(dateHeader);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

export async function syncGmailThreadsForLeads(
  leadId?: string
): Promise<GmailSyncResult> {
  const { account, accessToken } = await getValidAccessToken();
  const accountEmailLower = account.email.toLowerCase();

  const targetLeads = leadId
    ? await prisma.companyLead.findMany({ where: { id: leadId } })
    : await prisma.companyLead.findMany({
        where: {
          status: { not: "ARCHIVED" },
          OR: [{ email: { not: null } }, { externalThreadId: { not: null } }],
        },
        take: 40,
        orderBy: { updatedAt: "desc" },
      });

  let syncedLeads = 0;
  let repliesDetected = 0;
  const updatedLeadIds: string[] = [];
  const details: GmailSyncResult["details"] = [];

  for (const lead of targetLeads) {
    let threadId = lead.externalThreadId;
    const contactEmail = lead.email?.trim();

    if (!threadId && contactEmail) {
      const query = encodeURIComponent(
        `(from:${contactEmail} OR to:${contactEmail})`
      );
      const searchRes = await fetch(
        `${GMAIL_API_BASE}/messages?q=${query}&maxResults=5`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );

      if (searchRes.ok) {
        const listData = (await searchRes.json()) as GmailMessagesListResponse;
        threadId = listData.messages?.[0]?.threadId ?? null;
      }
    }

    if (!threadId) {
      continue;
    }

    const threadRes = await fetch(
      `${GMAIL_API_BASE}/threads/${encodeURIComponent(
        threadId
      )}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!threadRes.ok) {
      continue;
    }

    const thread = (await threadRes.json()) as GmailThreadResponse;
    const threadMessages = thread.messages ?? [];
    if (threadMessages.length === 0) {
      continue;
    }

    syncedLeads += 1;

    const chronological = [...threadMessages].sort((a, b) => {
      const tA = parseMessageTimestamp(a)?.getTime() ?? 0;
      const tB = parseMessageTimestamp(b)?.getTime() ?? 0;
      return tA - tB;
    });

    const latestMsg = chronological[chronological.length - 1];
    let latestIncoming: GmailThreadMessage | null = null;
    let latestOutgoing: GmailThreadMessage | null = null;

    for (const msg of chronological) {
      const fromVal = getHeaderValue(msg.payload?.headers, "From").toLowerCase();
      if (fromVal && !fromVal.includes(accountEmailLower)) {
        latestIncoming = msg;
      } else {
        latestOutgoing = msg;
      }
    }

    const nextReplyAt = latestIncoming
      ? parseMessageTimestamp(latestIncoming)
      : lead.lastReplyAt;
    const nextReplySnippet = latestIncoming
      ? decodeGmailSnippet(latestIncoming.snippet)
      : lead.lastReplySnippet;

    const latestIsIncoming = Boolean(
      latestIncoming && latestMsg.id === latestIncoming.id
    );
    const latestIsOutgoing = Boolean(
      latestOutgoing && latestMsg.id === latestOutgoing.id
    );

    let nextStatus: LeadStatus = lead.status as LeadStatus;
    let nextSentAt = lead.sentAt;
    let actionLabel = "Hilo sincronizado";

    if (latestIncoming) {
      const isNewReply =
        !lead.lastReplyAt ||
        (nextReplyAt && nextReplyAt.getTime() > lead.lastReplyAt.getTime());
      if (isNewReply) {
        repliesDetected += 1;
      }

      if (latestIsIncoming) {
        if (
          lead.status === "PENDING" ||
          lead.status === "DRAFT_READY" ||
          lead.status === "SENT"
        ) {
          nextStatus = "FOLLOW_UP";
          actionLabel =
            "Respuesta recibida → movido a Requiere mi respuesta";
        } else if (isNewReply) {
          actionLabel = "Nueva respuesta registrada";
        }
      }
    }

    if (
      latestIsOutgoing &&
      latestOutgoing &&
      (lead.status === "PENDING" ||
        lead.status === "DRAFT_READY" ||
        lead.status === "FOLLOW_UP")
    ) {
      nextStatus = "SENT";
      nextSentAt = parseMessageTimestamp(latestOutgoing) ?? new Date();
      actionLabel =
        lead.status === "FOLLOW_UP"
          ? "Tu respuesta enviada → movido a Enviado"
          : "Envío previo detectado → marcado como Enviado";
    }

    const changed =
      threadId !== lead.externalThreadId ||
      threadMessages.length !== lead.gmailThreadCount ||
      latestMsg.id !== lead.lastGmailMessageId ||
      nextStatus !== lead.status ||
      nextReplySnippet !== lead.lastReplySnippet;

    if (changed) {
      await prisma.companyLead.update({
        where: { id: lead.id },
        data: {
          externalThreadId: threadId,
          lastGmailMessageId: latestMsg.id,
          gmailThreadCount: threadMessages.length,
          lastReplyAt: nextReplyAt ?? null,
          lastReplySnippet: nextReplySnippet ?? null,
          status: nextStatus,
          sentAt: nextSentAt,
        },
      });
      updatedLeadIds.push(lead.id);
      details.push({
        leadId: lead.id,
        companyName: lead.companyName,
        action: actionLabel,
      });
    }
  }

  await prisma.gmailAccount.update({
    where: { id: account.id },
    data: { lastSyncedAt: new Date() },
  });

  return {
    syncedLeads,
    repliesDetected,
    updatedLeadIds,
    details,
  };
}

function extractAddressEmail(headerValue: string): string | null {
  const bracketMatch = headerValue.match(/<([^>]+@[^>]+)>/);
  if (bracketMatch?.[1]) {
    return bracketMatch[1].trim().toLowerCase();
  }
  const plainMatch = headerValue.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return plainMatch ? plainMatch[0].trim().toLowerCase() : null;
}

/** Sends a Gmail email for a relational Company / CompanyContact and logs a SYSTEM node in the Temporal Context Tree. */
export async function sendGmailForCompanyEmail(params: {
  companyId: string;
  emailId?: string;
  contactId?: string | null;
  toEmail?: string;
  subject?: string;
  body?: string;
  threadId?: string;
  inReplyTo?: string;
}) {
  const company = await prisma.company.findUnique({
    where: { id: params.companyId },
    include: {
      contacts: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] },
    },
  });
  if (!company) {
    throw new GmailIntegrationError(
      `No se encontró la empresa con ID ${params.companyId}.`,
      404
    );
  }

  const existingDraft = params.emailId
    ? await prisma.companyEmail.findFirst({
        where: { id: params.emailId, companyId: company.id },
      })
    : null;

  const resolvedContactId =
    params.contactId ??
    existingDraft?.contactId ??
    company.contacts.find((c) => Boolean(c.email))?.id ??
    null;

  const matchedContact = resolvedContactId
    ? company.contacts.find((c) => c.id === resolvedContactId) ?? null
    : null;

  const targetToEmail =
    params.toEmail?.trim() ||
    matchedContact?.email?.trim() ||
    existingDraft?.toEmail?.trim() ||
    "";

  if (!targetToEmail) {
    throw new GmailIntegrationError(
      `Selecciona o registra un contacto con email para ${company.name} antes de enviar.`,
      400
    );
  }

  const subject =
    params.subject?.trim() ||
    existingDraft?.subject?.trim() ||
    `Contacto ${company.sourceEvent || "InproInnova 2026"} — Yoider Murillo (Desarrollador Full Stack)`;
  const body = params.body?.trim() || existingDraft?.body?.trim() || "";

  if (!body) {
    throw new GmailIntegrationError(
      "El cuerpo del correo no puede estar vacío.",
      400
    );
  }

  const latestThreadEmail = await prisma.companyEmail.findFirst({
    where: {
      companyId: company.id,
      gmailThreadId: { not: null },
      ...(resolvedContactId ? { contactId: resolvedContactId } : {}),
    },
    orderBy: { sentAt: "desc" },
  });

  const resolvedThreadId =
    params.threadId?.trim() ||
    existingDraft?.gmailThreadId ||
    latestThreadEmail?.gmailThreadId ||
    undefined;

  const { account, accessToken } = await getValidAccessToken();
  const raw = encodeMimeEmail({
    from: account.email,
    to: targetToEmail,
    subject,
    body,
    inReplyTo: params.inReplyTo,
    references: params.inReplyTo,
  });

  const sendRes = await fetch(`${GMAIL_API_BASE}/messages/send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      raw,
      ...(resolvedThreadId ? { threadId: resolvedThreadId } : {}),
    }),
  });

  if (!sendRes.ok) {
    throw new GmailIntegrationError(
      `Error enviando correo en Gmail: ${await extractGoogleError(sendRes)}`,
      sendRes.status === 401 ? 401 : 502
    );
  }

  const sent = (await sendRes.json()) as GmailSendResponse;
  const now = new Date();
  const nextStatus: LeadStatus =
    company.status === "INTERVIEW" ? "INTERVIEW" : "SENT";

  const result = await prisma.$transaction(async (tx) => {
    const emailRecord =
      existingDraft && existingDraft.direction === "DRAFT"
        ? await tx.companyEmail.update({
            where: { id: existingDraft.id },
            data: {
              contactId: resolvedContactId,
              direction: "OUTBOUND",
              toEmail: targetToEmail,
              fromEmail: account.email,
              subject,
              body,
              gmailMessageId: sent.id,
              gmailThreadId: sent.threadId,
              sentAt: now,
            },
            include: {
              contact: { select: { id: true, name: true, role: true, email: true } },
            },
          })
        : await tx.companyEmail.create({
            data: {
              companyId: company.id,
              contactId: resolvedContactId,
              direction: "OUTBOUND",
              toEmail: targetToEmail,
              fromEmail: account.email,
              subject,
              body,
              gmailMessageId: sent.id,
              gmailThreadId: sent.threadId,
              sentAt: now,
            },
            include: {
              contact: { select: { id: true, name: true, role: true, email: true } },
            },
          });

    const updatedCompany = await tx.company.update({
      where: { id: company.id },
      data: { status: nextStatus },
    });

    const contextNode = await tx.companyContextNode.create({
      data: {
        companyId: company.id,
        relatedEmailId: emailRecord.id,
        occurredAt: now,
        nodeType: "EMAIL_SENT",
        title: `Correo enviado: ${subject}`,
        description: `Enviado desde ${account.email} a ${
          matchedContact ? `${matchedContact.name} (${targetToEmail})` : targetToEmail
        }.`,
        source: "SYSTEM",
      },
    });

    return { emailRecord, updatedCompany, contextNode };
  });

  return {
    company: result.updatedCompany,
    email: result.emailRecord,
    contextNode: result.contextNode,
    messageId: sent.id,
    threadId: sent.threadId,
    fromEmail: account.email,
  };
}

export interface CompanyGmailSyncResult {
  syncedCompanies: number;
  newMessagesLogged: number;
  repliesDetected: number;
  updatedCompanyIds: string[];
  newReplies: GmailReplyAlert[];
  unreadRepliesCount: number;
  lastSyncedAt: string;
  details: Array<{
    companyId: string;
    companyName: string;
    action: string;
  }>;
}

const FREE_OR_GENERIC_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.es",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "aol.com",
  "linkedin.com",
  "github.com",
  "instagram.com",
  "facebook.com",
  "x.com",
  "twitter.com",
  "youtube.com",
  "linktr.ee",
  "typeform.com",
  "google.com",
  "forms.gle",
]);

function decodeBase64UrlUtf8(data: string): string {
  try {
    const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
    const paddingLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(paddingLength);
    return Buffer.from(padded, "base64").toString("utf8");
  } catch {
    return "";
  }
}

function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function collectPartTextByMime(
  part: GmailMessagePart | undefined,
  targetMime: "text/plain" | "text/html"
): string | null {
  if (!part) return null;
  if (part.mimeType?.toLowerCase() === targetMime && part.body?.data) {
    const decoded = decodeBase64UrlUtf8(part.body.data);
    if (decoded.trim()) return decoded;
  }
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const nested = collectPartTextByMime(child, targetMime);
      if (nested) return nested;
    }
  }
  return null;
}

function extractPlainTextFromPayload(payload?: GmailMessagePart): string {
  if (!payload) return "";

  const plainPart = collectPartTextByMime(payload, "text/plain");
  if (plainPart) {
    return plainPart.trim().slice(0, 12_000);
  }

  const htmlPart = collectPartTextByMime(payload, "text/html");
  if (htmlPart) {
    return stripHtmlToPlainText(htmlPart).slice(0, 12_000);
  }

  if (payload.body?.data) {
    const raw = decodeBase64UrlUtf8(payload.body.data);
    const maybeHtml = /<[a-z][\s\S]*>/i.test(raw)
      ? stripHtmlToPlainText(raw)
      : raw.trim();
    return maybeHtml.slice(0, 12_000);
  }

  return "";
}

async function fetchFullMessageBody(
  accessToken: string,
  messageId: string,
  fallbackSnippet?: string
): Promise<{ body: string; messageIdHeader: string | null }> {
  try {
    const res = await fetch(
      `${GMAIL_API_BASE}/messages/${encodeURIComponent(messageId)}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (res.ok) {
      const fullMsg = (await res.json()) as GmailThreadMessage;
      const extracted = extractPlainTextFromPayload(fullMsg.payload);
      const messageIdHeader =
        getHeaderValue(fullMsg.payload?.headers, "Message-ID") || null;
      if (extracted) {
        return { body: extracted, messageIdHeader };
      }
      return {
        body:
          decodeGmailSnippet(fullMsg.snippet ?? fallbackSnippet) ||
          "(Mensaje sincronizado desde Gmail)",
        messageIdHeader,
      };
    }
  } catch {
    // Fall back gracefully to snippet
  }

  return {
    body:
      decodeGmailSnippet(fallbackSnippet) || "(Mensaje sincronizado desde Gmail)",
    messageIdHeader: null,
  };
}

function extractCorporateDomain(
  websiteUrl: string | null,
  emails: string[]
): string | null {
  for (const emailAddr of emails) {
    const atIdx = emailAddr.indexOf("@");
    if (atIdx < 1) continue;
    const domain = emailAddr.slice(atIdx + 1).trim().toLowerCase();
    if (
      domain.includes(".") &&
      !FREE_OR_GENERIC_DOMAINS.has(domain) &&
      /^[a-z0-9.-]+$/.test(domain)
    ) {
      return domain;
    }
  }

  if (websiteUrl && websiteUrl.trim()) {
    try {
      const normalizedUrl = /^https?:\/\//i.test(websiteUrl.trim())
        ? websiteUrl.trim()
        : `https://${websiteUrl.trim()}`;
      const hostname = new URL(normalizedUrl).hostname
        .toLowerCase()
        .replace(/^www\./, "");
      if (
        hostname.includes(".") &&
        !FREE_OR_GENERIC_DOMAINS.has(hostname) &&
        /^[a-z0-9.-]+$/.test(hostname)
      ) {
        return hostname;
      }
    } catch {
      return null;
    }
  }

  return null;
}

function formatSenderDisplay(
  fromHeader: string,
  fromAddr: string | null
): string {
  const cleaned = fromHeader.replace(/<[^>]+>/g, "").replace(/"/g, "").trim();
  return cleaned || fromAddr || "Remitente";
}

function formatReplySnippet(rawText: string, maxLen = 220): string {
  const singleLine = rawText.replace(/\s+/g, " ").trim();
  if (singleLine.length <= maxLen) return singleLine;
  return `${singleLine.slice(0, maxLen - 1)}…`;
}

function isPrismaUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

let inFlightAllCompaniesSync: Promise<CompanyGmailSyncResult> | null = null;

/** Syncs Gmail threads across relational CompanyContact emails, sent recipients & corporate domain, logging full bodies + unread alerts. */
export async function syncGmailThreadsForCompanies(
  companyId?: string
): Promise<CompanyGmailSyncResult> {
  if (!companyId) {
    if (inFlightAllCompaniesSync) {
      return inFlightAllCompaniesSync;
    }
    inFlightAllCompaniesSync = runSyncGmailThreadsForCompanies(undefined).finally(
      () => {
        inFlightAllCompaniesSync = null;
      }
    );
    return inFlightAllCompaniesSync;
  }

  return runSyncGmailThreadsForCompanies(companyId);
}

async function runSyncGmailThreadsForCompanies(
  companyId?: string
): Promise<CompanyGmailSyncResult> {
  const { account, accessToken } = await getValidAccessToken();
  const accountEmailLower = account.email.toLowerCase();

  const companies = companyId
    ? await prisma.company.findMany({
        where: { id: companyId },
        include: { contacts: true, emails: true },
      })
    : await prisma.company.findMany({
        where: { status: { not: "ARCHIVED" } },
        include: { contacts: true, emails: true },
        take: 40,
        orderBy: { updatedAt: "desc" },
      });

  let syncedCompanies = 0;
  let newMessagesLogged = 0;
  let repliesDetected = 0;
  const updatedCompanyIds: string[] = [];
  const newReplies: GmailReplyAlert[] = [];
  const details: CompanyGmailSyncResult["details"] = [];

  for (const company of companies) {
    const trackedEmails = Array.from(
      new Set(
        [
          ...company.contacts.map((c) => c.email),
          ...company.emails.map((e) => e.toEmail),
        ]
          .map((e) => e?.trim().toLowerCase())
          .filter(
            (e): e is string => Boolean(e) && e !== accountEmailLower
          )
      )
    );
    const corporateDomain = extractCorporateDomain(
      company.websiteUrl,
      trackedEmails
    );

    const knownThreadIds = new Set<string>(
      company.emails
        .map((e) => e.gmailThreadId)
        .filter((tid): tid is string => Boolean(tid))
    );

    if (
      trackedEmails.length === 0 &&
      knownThreadIds.size === 0 &&
      !corporateDomain
    ) {
      continue;
    }

    for (const emailAddr of trackedEmails.slice(0, 6)) {
      const query = encodeURIComponent(`(from:${emailAddr} OR to:${emailAddr})`);
      const searchRes = await fetch(
        `${GMAIL_API_BASE}/messages?q=${query}&maxResults=8`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (searchRes.ok) {
        const listData = (await searchRes.json()) as GmailMessagesListResponse;
        for (const item of listData.messages ?? []) {
          if (item.threadId) {
            knownThreadIds.add(item.threadId);
          }
        }
      }
    }

    if (corporateDomain) {
      const domainQuery = encodeURIComponent(
        `from:@${corporateDomain} newer_than:30d`
      );
      const domainRes = await fetch(
        `${GMAIL_API_BASE}/messages?q=${domainQuery}&maxResults=8`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (domainRes.ok) {
        const domainData = (await domainRes.json()) as GmailMessagesListResponse;
        for (const item of domainData.messages ?? []) {
          if (item.threadId) {
            knownThreadIds.add(item.threadId);
          }
        }
      }
    }

    if (knownThreadIds.size === 0) {
      continue;
    }

    syncedCompanies += 1;
    const knownMessageIds = new Set<string>(
      company.emails
        .map((e) => e.gmailMessageId)
        .filter((mid): mid is string => Boolean(mid))
    );

    let companyNewInbound = 0;
    let companyNewOutbound = 0;

    for (const threadId of knownThreadIds) {
      const threadRes = await fetch(
        `${GMAIL_API_BASE}/threads/${encodeURIComponent(
          threadId
        )}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!threadRes.ok) continue;

      const thread = (await threadRes.json()) as GmailThreadResponse;
      const threadMessages = [...(thread.messages ?? [])].sort((a, b) => {
        const tA = parseMessageTimestamp(a)?.getTime() ?? 0;
        const tB = parseMessageTimestamp(b)?.getTime() ?? 0;
        return tA - tB;
      });

      for (const msg of threadMessages) {
        if (knownMessageIds.has(msg.id)) {
          continue;
        }
        knownMessageIds.add(msg.id);

        const fromHeader = getHeaderValue(msg.payload?.headers, "From");
        const toHeader = getHeaderValue(msg.payload?.headers, "To");
        const subjectHeader =
          getHeaderValue(msg.payload?.headers, "Subject") ||
          `Hilo Gmail (${company.name})`;

        const fromAddr = extractAddressEmail(fromHeader);
        const toAddr = extractAddressEmail(toHeader);
        const isOutbound = Boolean(
          fromAddr && fromAddr === accountEmailLower
        );
        const matchedAddr = isOutbound ? toAddr : fromAddr;
        const matchedContact = matchedAddr
          ? company.contacts.find(
              (c) => c.email?.trim().toLowerCase() === matchedAddr
            ) ?? null
          : null;

        const msgDate = parseMessageTimestamp(msg) ?? new Date();
        const snippet = decodeGmailSnippet(msg.snippet);
        const fullMessage = await fetchFullMessageBody(
          accessToken,
          msg.id,
          msg.snippet
        );

        let createdEmail;
        try {
          createdEmail = await prisma.companyEmail.create({
            data: {
              companyId: company.id,
              contactId: matchedContact?.id ?? null,
              direction: isOutbound ? "OUTBOUND" : "INBOUND",
              fromEmail: fromAddr ?? (isOutbound ? account.email : null),
              toEmail: toAddr ?? (isOutbound ? null : account.email),
              subject: subjectHeader,
              body: fullMessage.body,
              inReplyTo: fullMessage.messageIdHeader,
              isRead: isOutbound ? true : false,
              gmailMessageId: msg.id,
              gmailThreadId: thread.id,
              sentAt: msgDate,
            },
          });
        } catch (err) {
          if (isPrismaUniqueViolation(err)) {
            continue;
          }
          throw err;
        }

        newMessagesLogged += 1;

        if (!isOutbound) {
          companyNewInbound += 1;
          repliesDetected += 1;
          const previewText = formatReplySnippet(snippet || fullMessage.body);
          await prisma.companyContextNode.create({
            data: {
              companyId: company.id,
              relatedEmailId: createdEmail.id,
              occurredAt: msgDate,
              nodeType: "EMAIL_REPLY",
              title: `Respuesta recibida: ${subjectHeader}`,
              description:
                previewText ||
                `Respuesta detectada desde ${fromHeader || "Gmail"}`,
              source: "SYSTEM",
            },
          });

          newReplies.push({
            emailId: createdEmail.id,
            companyId: company.id,
            companyName: company.name,
            fromEmail: createdEmail.fromEmail,
            fromDisplay: formatSenderDisplay(fromHeader, createdEmail.fromEmail),
            subject: createdEmail.subject,
            snippet: previewText,
            receivedAt: (createdEmail.sentAt ?? createdEmail.createdAt).toISOString(),
            gmailThreadId: createdEmail.gmailThreadId,
            isRead: false,
          });
        } else {
          companyNewOutbound += 1;
        }
      }
    }

    if (companyNewInbound > 0 || companyNewOutbound > 0) {
      let nextStatus = company.status;
      if (
        companyNewInbound > 0 &&
        (company.status === "PENDING" ||
          company.status === "DRAFT_READY" ||
          company.status === "SENT")
      ) {
        nextStatus = "FOLLOW_UP";
      } else if (
        companyNewInbound === 0 &&
        companyNewOutbound > 0 &&
        (company.status === "PENDING" || company.status === "DRAFT_READY")
      ) {
        nextStatus = "SENT";
      }

      if (nextStatus !== company.status) {
        await prisma.company.update({
          where: { id: company.id },
          data: { status: nextStatus },
        });
      }

      updatedCompanyIds.push(company.id);
      details.push({
        companyId: company.id,
        companyName: company.name,
        action:
          companyNewInbound > 0
            ? `${companyNewInbound} respuesta(s) detectada(s) en Gmail`
            : `${companyNewOutbound} correo(s) saliente(s) sincronizado(s)`,
      });
    }
  }

  const syncTimestamp = new Date();
  const [, unreadRepliesCount] = await Promise.all([
    prisma.gmailAccount.update({
      where: { id: account.id },
      data: { lastSyncedAt: syncTimestamp },
    }),
    prisma.companyEmail.count({
      where: {
        direction: "INBOUND",
        isRead: false,
      },
    }),
  ]);

  return {
    syncedCompanies,
    newMessagesLogged,
    repliesDetected,
    updatedCompanyIds,
    newReplies,
    unreadRepliesCount,
    lastSyncedAt: syncTimestamp.toISOString(),
    details,
  };
}

/** Returns lightweight DB state for the global Gmail Reply Supervisor UI. */
export async function getGmailSupervisorState(): Promise<GmailSupervisorState> {
  const cfg = getGmailOAuthConfig();

  const [
    account,
    trackedCompaniesCount,
    sentThreads,
    unreadCount,
    unreadRows,
  ] = await Promise.all([
    prisma.gmailAccount.findFirst({ orderBy: { updatedAt: "desc" } }),
    prisma.company.count({
      where: {
        status: { not: "ARCHIVED" },
        OR: [
          { contacts: { some: { email: { not: null } } } },
          { emails: { some: { gmailThreadId: { not: null } } } },
        ],
      },
    }),
    prisma.companyEmail.findMany({
      where: {
        direction: "OUTBOUND",
        gmailThreadId: { not: null },
        company: { status: { not: "ARCHIVED" } },
      },
      distinct: ["gmailThreadId"],
      select: { gmailThreadId: true },
    }),
    prisma.companyEmail.count({
      where: {
        direction: "INBOUND",
        isRead: false,
      },
    }),
    prisma.companyEmail.findMany({
      where: {
        direction: "INBOUND",
        isRead: false,
      },
      take: 20,
      orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }],
      include: {
        company: { select: { id: true, name: true } },
        contact: { select: { name: true, email: true } },
      },
    }),
  ]);

  const unreadReplies: GmailReplyAlert[] = unreadRows.map((row) => ({
    emailId: row.id,
    companyId: row.companyId,
    companyName: row.company.name,
    fromEmail: row.fromEmail,
    fromDisplay:
      row.contact?.name || row.fromEmail || row.company.name,
    subject: row.subject,
    snippet: formatReplySnippet(row.body),
    receivedAt: (row.sentAt ?? row.createdAt).toISOString(),
    gmailThreadId: row.gmailThreadId,
    isRead: row.isRead,
  }));

  return {
    configured: cfg.configured,
    connected: Boolean(account),
    email: account?.email ?? null,
    lastSyncedAt: account?.lastSyncedAt
      ? account.lastSyncedAt.toISOString()
      : null,
    supervisorEnabled: account?.supervisorEnabled ?? true,
    supervisorIntervalSec: account?.supervisorIntervalSec ?? 120,
    trackedCompaniesCount,
    activeSentThreadsCount: sentThreads.length,
    unreadRepliesCount: unreadCount,
    unreadReplies,
  };
}

/** Updates supervisor polling preferences persisted on GmailAccount. */
export async function updateGmailSupervisorSettings(input: {
  supervisorEnabled?: boolean;
  supervisorIntervalSec?: number;
}): Promise<GmailSupervisorState> {
  const account = await prisma.gmailAccount.findFirst({
    orderBy: { updatedAt: "desc" },
  });

  if (account) {
    const nextInterval =
      typeof input.supervisorIntervalSec === "number"
        ? Math.min(900, Math.max(30, Math.round(input.supervisorIntervalSec)))
        : account.supervisorIntervalSec;

    await prisma.gmailAccount.update({
      where: { id: account.id },
      data: {
        ...(typeof input.supervisorEnabled === "boolean"
          ? { supervisorEnabled: input.supervisorEnabled }
          : {}),
        supervisorIntervalSec: nextInterval,
      },
    });
  }

  return getGmailSupervisorState();
}

/** Marks one inbound reply, one company's replies, or all inbound replies as read. */
export async function markCompanyRepliesAsRead(input: {
  companyId?: string;
  emailId?: string;
  markAll?: boolean;
}): Promise<GmailSupervisorState> {
  if (input.emailId) {
    await prisma.companyEmail.updateMany({
      where: {
        id: input.emailId,
        direction: "INBOUND",
        isRead: false,
      },
      data: { isRead: true },
    });
  } else if (input.companyId) {
    await prisma.companyEmail.updateMany({
      where: {
        companyId: input.companyId,
        direction: "INBOUND",
        isRead: false,
      },
      data: { isRead: true },
    });
  } else if (input.markAll) {
    await prisma.companyEmail.updateMany({
      where: {
        direction: "INBOUND",
        isRead: false,
      },
      data: { isRead: true },
    });
  }

  return getGmailSupervisorState();
}
