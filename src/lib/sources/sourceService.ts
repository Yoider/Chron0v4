import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  createSourceRelationSchema,
  normalizeWebSourceUrl,
  upsertWebSourceSchema,
} from "./validation";
import type { z } from "zod";

export type UpsertWebSourceInput = z.input<typeof upsertWebSourceSchema>;
export type CreateSourceRelationInput = z.input<
  typeof createSourceRelationSchema
>;

export interface ListWebSourcesFilters {
  q?: string;
  companyId?: string;
  clientId?: string;
  sessionId?: string;
  tag?: string;
  userId?: string;
}

const SOURCE_INCLUDE = {
  company: { select: { id: true, name: true } },
  client: { select: { id: true, name: true } },
  session: { select: { id: true, title: true } },
  outgoingLinks: {
    include: {
      toSource: { select: { id: true, title: true, url: true, domain: true } },
    },
    orderBy: { createdAt: "desc" as const },
  },
  incomingLinks: {
    include: {
      fromSource: { select: { id: true, title: true, url: true, domain: true } },
    },
    orderBy: { createdAt: "desc" as const },
  },
} satisfies Prisma.WebSourceInclude;

/** Lists saved WebSources with company/client/session context and bidirectional relations. */
export async function listWebSources(filters: ListWebSourcesFilters = {}) {
  const where: Prisma.WebSourceWhereInput = {};

  if (filters.userId) {
    where.userId = filters.userId;
  }

  if (filters.companyId) {
    where.companyId = filters.companyId;
  }
  if (filters.clientId) {
    where.clientId = filters.clientId;
  }
  if (filters.sessionId) {
    where.sessionId = filters.sessionId;
  }
  if (filters.tag && filters.tag.trim()) {
    where.tags = { contains: filters.tag.trim(), mode: "insensitive" };
  }
  if (filters.q && filters.q.trim()) {
    const term = filters.q.trim();
    where.OR = [
      { title: { contains: term, mode: "insensitive" } },
      { url: { contains: term, mode: "insensitive" } },
      { domain: { contains: term, mode: "insensitive" } },
      { summary: { contains: term, mode: "insensitive" } },
      { excerpt: { contains: term, mode: "insensitive" } },
      { tags: { contains: term, mode: "insensitive" } },
      { sourceQuery: { contains: term, mode: "insensitive" } },
    ];
  }

  return prisma.webSource.findMany({
    where,
    include: SOURCE_INCLUDE,
    orderBy: { updatedAt: "desc" },
    take: 80,
  });
}

/** Resolves optional relational foreign keys safely without failing on mismatched names or stale IDs. */
async function resolveSourceRelationsInput(parsed: {
  companyId?: string | null;
  clientId?: string | null;
  sessionId?: string | null;
  contextNodeId?: string | null;
}) {
  let resolvedCompanyId: string | null | undefined = parsed.companyId;
  if (typeof parsed.companyId === "string" && parsed.companyId.trim()) {
    const rawCompany = parsed.companyId.trim();
    const company = await prisma.company.findFirst({
      where: {
        OR: [
          { id: rawCompany },
          { name: { equals: rawCompany, mode: "insensitive" } },
        ],
      },
      select: { id: true },
    });
    resolvedCompanyId = company?.id ?? null;
  }

  let resolvedClientId: string | null | undefined = parsed.clientId;
  if (typeof parsed.clientId === "string" && parsed.clientId.trim()) {
    const rawClient = parsed.clientId.trim();
    const client = await prisma.client.findFirst({
      where: {
        OR: [
          { id: rawClient },
          { name: { equals: rawClient, mode: "insensitive" } },
          { name: { contains: rawClient, mode: "insensitive" } },
        ],
      },
      select: { id: true },
    });
    resolvedClientId = client?.id ?? null;
  }

  let resolvedSessionId: string | null | undefined = parsed.sessionId;
  if (typeof parsed.sessionId === "string" && parsed.sessionId.trim()) {
    const session = await prisma.chatSession.findUnique({
      where: { id: parsed.sessionId.trim() },
      select: { id: true },
    });
    resolvedSessionId = session?.id ?? null;
  }

  let resolvedNodeId: string | null | undefined = parsed.contextNodeId;
  if (typeof parsed.contextNodeId === "string" && parsed.contextNodeId.trim()) {
    const node = await prisma.companyContextNode.findUnique({
      where: { id: parsed.contextNodeId.trim() },
      select: { id: true },
    });
    resolvedNodeId = node?.id ?? null;
  }

  return { resolvedCompanyId, resolvedClientId, resolvedSessionId, resolvedNodeId };
}

/** Saves or updates a WebSource keyed by normalized URL. */
export async function upsertWebSource(rawInput: UpsertWebSourceInput) {
  const parsed = upsertWebSourceSchema.parse(rawInput);
  const { url, domain } = normalizeWebSourceUrl(parsed.url);
  const resolvedTitle = parsed.title || domain;
  const { resolvedCompanyId, resolvedClientId, resolvedSessionId, resolvedNodeId } =
    await resolveSourceRelationsInput(parsed);

  return prisma.webSource.upsert({
    where: { url },
    update: {
      domain,
      title: resolvedTitle,
      ...(parsed.summary !== undefined ? { summary: parsed.summary } : {}),
      ...(parsed.excerpt !== undefined ? { excerpt: parsed.excerpt } : {}),
      ...(parsed.tags !== undefined ? { tags: parsed.tags } : {}),
      ...(parsed.sourceQuery !== undefined
        ? { sourceQuery: parsed.sourceQuery }
        : {}),
      ...(resolvedCompanyId !== undefined ? { companyId: resolvedCompanyId } : {}),
      ...(resolvedClientId !== undefined ? { clientId: resolvedClientId } : {}),
      ...(resolvedSessionId !== undefined ? { sessionId: resolvedSessionId } : {}),
      ...(resolvedNodeId !== undefined ? { contextNodeId: resolvedNodeId } : {}),
    },
    create: {
      url,
      domain,
      title: resolvedTitle,
      summary: parsed.summary ?? null,
      excerpt: parsed.excerpt ?? null,
      tags: parsed.tags ?? null,
      sourceQuery: parsed.sourceQuery ?? null,
      createdBy: parsed.createdBy,
      companyId: resolvedCompanyId ?? null,
      clientId: resolvedClientId ?? null,
      sessionId: resolvedSessionId ?? null,
      contextNodeId: resolvedNodeId ?? null,
    },
    include: SOURCE_INCLUDE,
  });
}

export async function linkWebSources(rawInput: CreateSourceRelationInput) {
  const parsed = createSourceRelationSchema.parse(rawInput);

  return prisma.webSourceRelation.upsert({
    where: {
      fromSourceId_toSourceId_relationType: {
        fromSourceId: parsed.fromSourceId,
        toSourceId: parsed.toSourceId,
        relationType: parsed.relationType,
      },
    },
    update: {
      ...(parsed.note !== undefined ? { note: parsed.note } : {}),
    },
    create: {
      fromSourceId: parsed.fromSourceId,
      toSourceId: parsed.toSourceId,
      relationType: parsed.relationType,
      note: parsed.note ?? null,
    },
    include: {
      fromSource: { select: { id: true, title: true, url: true, domain: true } },
      toSource: { select: { id: true, title: true, url: true, domain: true } },
    },
  });
}

export async function unlinkWebSources(relationId: string) {
  await prisma.webSourceRelation.delete({ where: { id: relationId } });
}

export async function deleteWebSource(sourceId: string) {
  await prisma.webSource.delete({ where: { id: sourceId } });
}
