import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  CompanyContextNode,
  LeadStatus,
  LeadTier,
} from "@/types";
import {
  createCompanySchema,
  createContactSchema,
  createContextNodeSchema,
  parseOptionalDateInput,
  saveCompanyEmailDraftSchema,
  updateCompanySchema,
  updateContactSchema,
  updateContextNodeSchema,
} from "./validation";
import { z } from "zod";

export type CreateCompanyInput = z.input<typeof createCompanySchema>;
export type UpdateCompanyInput = z.input<typeof updateCompanySchema>;
export type CreateContactInput = z.input<typeof createContactSchema>;
export type UpdateContactInput = z.input<typeof updateContactSchema>;
export type CreateContextNodeInput = z.input<typeof createContextNodeSchema>;
export type UpdateContextNodeInput = z.input<typeof updateContextNodeSchema>;
export type SaveCompanyEmailDraftInput = z.input<typeof saveCompanyEmailDraftSchema>;

const STATUS_PRIORITY: Record<LeadStatus, number> = {
  FOLLOW_UP: 0,
  DRAFT_READY: 1,
  PENDING: 2,
  INTERVIEW: 3,
  SENT: 4,
  ARCHIVED: 5,
};

const TIER_PRIORITY: Record<LeadTier, number> = {
  TIER_1: 0,
  TIER_2: 1,
  TIER_3: 2,
};

export interface ListCompaniesFilters {
  tier?: LeadTier;
  status?: LeadStatus;
  q?: string;
  userId?: string;
}

/** Lists relational companies ordered by priority tier, actionable status, and recency. */
export async function listCompanies(filters: ListCompaniesFilters = {}) {
  const where: Prisma.CompanyWhereInput = {};

  if (filters.userId) {
    where.userId = filters.userId;
  }

  if (filters.tier) {
    where.tier = filters.tier;
  }
  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.q && filters.q.trim()) {
    const term = filters.q.trim();
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      { sector: { contains: term, mode: "insensitive" } },
      { techStack: { contains: term, mode: "insensitive" } },
      { generalSummary: { contains: term, mode: "insensitive" } },
      {
        contacts: {
          some: {
            OR: [
              { name: { contains: term, mode: "insensitive" } },
              { role: { contains: term, mode: "insensitive" } },
              { email: { contains: term, mode: "insensitive" } },
            ],
          },
        },
      },
    ];
  }

  const [companies, unreadGroups] = await Promise.all([
    prisma.company.findMany({
      where,
      include: {
        contacts: {
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        },
        _count: {
          select: {
            contacts: true,
            emails: true,
            contextNodes: true,
            chatSessions: true,
          },
        },
      },
      orderBy: [{ tier: "asc" }, { updatedAt: "desc" }],
    }),
    prisma.companyEmail.groupBy({
      by: ["companyId"],
      where: { direction: "INBOUND", isRead: false },
      _count: { _all: true },
    }),
  ]);

  const unreadByCompany = new Map(
    unreadGroups.map((row) => [row.companyId, row._count._all])
  );

  return companies
    .map((company) => ({
      ...company,
      unreadRepliesCount: unreadByCompany.get(company.id) ?? 0,
    }))
    .sort((a, b) => {
      const aUnread = a.unreadRepliesCount > 0 ? 1 : 0;
      const bUnread = b.unreadRepliesCount > 0 ? 1 : 0;
      if (aUnread !== bUnread) return bUnread - aUnread;
      const tierDiff =
        TIER_PRIORITY[a.tier as LeadTier] - TIER_PRIORITY[b.tier as LeadTier];
      if (tierDiff !== 0) return tierDiff;
      const statusDiff =
        STATUS_PRIORITY[a.status as LeadStatus] -
        STATUS_PRIORITY[b.status as LeadStatus];
      if (statusDiff !== 0) return statusDiff;
      return b.updatedAt.getTime() - a.updatedAt.getTime();
    });
}

/** Loads a full company dossier with contacts, email thread history, context nodes, and chat sessions. */
export async function getCompanyDetail(companyId: string) {
  return prisma.company.findUnique({
    where: { id: companyId },
    include: {
      contacts: {
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      },
      emails: {
        include: {
          contact: {
            select: {
              id: true,
              name: true,
              role: true,
              email: true,
            },
          },
        },
        orderBy: [{ sentAt: "asc" }, { createdAt: "asc" }],
      },
      contextNodes: {
        orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
      },
      chatSessions: {
        orderBy: { updatedAt: "desc" },
        include: {
          _count: { select: { messages: true } },
        },
      },
      _count: {
        select: {
          contacts: true,
          emails: true,
          contextNodes: true,
          chatSessions: true,
        },
      },
    },
  });
}

/** Finds a company by exact ID or case-insensitive name. */
export async function findCompanyByIdOrName(companyId?: string, name?: string) {
  if (companyId) {
    return prisma.company.findUnique({
      where: { id: companyId },
      include: { contacts: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] } },
    });
  }
  if (name && name.trim()) {
    return prisma.company.findFirst({
      where: { name: { equals: name.trim(), mode: "insensitive" } },
      include: { contacts: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] } },
    });
  }
  return null;
}

/** Creates a company alongside an optional initial primary contact and root OVERVIEW context node. */
export async function createCompanyWithInitialData(rawInput: CreateCompanyInput) {
  const parsed = createCompanySchema.parse(rawInput);
  const nextFollowUp = parseOptionalDateInput(parsed.nextFollowUpAt);

  return prisma.$transaction(async (tx) => {
    const company = await tx.company.create({
      data: {
        name: parsed.name,
        sector: parsed.sector ?? null,
        websiteUrl: parsed.websiteUrl ?? null,
        portalUrl: parsed.portalUrl ?? null,
        sourceEvent: parsed.sourceEvent ?? "InproInnova 2026",
        tier: parsed.tier,
        status: parsed.status,
        techStack: parsed.techStack ?? null,
        generalSummary: parsed.generalSummary ?? null,
        nextFollowUpAt: nextFollowUp ?? null,
      },
    });

    if (parsed.initialContact) {
      await tx.companyContact.create({
        data: {
          companyId: company.id,
          name: parsed.initialContact.name,
          role: parsed.initialContact.role ?? null,
          email: parsed.initialContact.email ?? null,
          phone: parsed.initialContact.phone ?? null,
          linkedinUrl: parsed.initialContact.linkedinUrl ?? null,
          isPrimary: true,
          notes: parsed.initialContact.notes ?? null,
        },
      });
    }

    await tx.companyContextNode.create({
      data: {
        companyId: company.id,
        nodeType: "OVERVIEW",
        title: `Alta de empresa: ${company.name}`,
        description:
          parsed.generalSummary?.trim() ||
          `Registro inicial (${company.sourceEvent})${
            company.techStack ? ` · Stack: ${company.techStack}` : ""
          }.`,
        source: "SYSTEM",
      },
    });

    return company;
  });
}

export async function updateCompany(companyId: string, rawInput: UpdateCompanyInput) {
  const parsed = updateCompanySchema.parse(rawInput);
  const nextFollowUp = parseOptionalDateInput(parsed.nextFollowUpAt);

  return prisma.company.update({
    where: { id: companyId },
    data: {
      ...(parsed.name !== undefined ? { name: parsed.name } : {}),
      ...(parsed.sector !== undefined ? { sector: parsed.sector } : {}),
      ...(parsed.websiteUrl !== undefined ? { websiteUrl: parsed.websiteUrl } : {}),
      ...(parsed.portalUrl !== undefined ? { portalUrl: parsed.portalUrl } : {}),
      ...(parsed.sourceEvent !== undefined ? { sourceEvent: parsed.sourceEvent } : {}),
      ...(parsed.tier !== undefined ? { tier: parsed.tier } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(parsed.techStack !== undefined ? { techStack: parsed.techStack } : {}),
      ...(parsed.generalSummary !== undefined
        ? { generalSummary: parsed.generalSummary }
        : {}),
      ...(nextFollowUp !== undefined ? { nextFollowUpAt: nextFollowUp } : {}),
    },
  });
}

export async function deleteCompany(companyId: string) {
  await prisma.company.delete({ where: { id: companyId } });
}

/** Creates a company contact, ensuring at most one primary contact per company. */
export async function createContact(companyId: string, rawInput: CreateContactInput) {
  const parsed = createContactSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const existingCount = await tx.companyContact.count({
      where: { companyId },
    });
    const shouldBePrimary = parsed.isPrimary || existingCount === 0;

    if (shouldBePrimary) {
      await tx.companyContact.updateMany({
        where: { companyId, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    return tx.companyContact.create({
      data: {
        companyId,
        name: parsed.name,
        role: parsed.role ?? null,
        email: parsed.email ?? null,
        phone: parsed.phone ?? null,
        linkedinUrl: parsed.linkedinUrl ?? null,
        isPrimary: shouldBePrimary,
        notes: parsed.notes ?? null,
      },
    });
  });
}

export async function updateContact(companyId: string, rawInput: UpdateContactInput) {
  const parsed = updateContactSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.companyContact.findFirst({
      where: { id: parsed.id, companyId },
    });
    if (!existing) {
      throw new Error("El contacto especificado no pertenece a esta empresa.");
    }

    if (parsed.isPrimary) {
      await tx.companyContact.updateMany({
        where: { companyId, isPrimary: true, NOT: { id: parsed.id } },
        data: { isPrimary: false },
      });
    }

    return tx.companyContact.update({
      where: { id: parsed.id },
      data: {
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.role !== undefined ? { role: parsed.role } : {}),
        ...(parsed.email !== undefined ? { email: parsed.email } : {}),
        ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
        ...(parsed.linkedinUrl !== undefined ? { linkedinUrl: parsed.linkedinUrl } : {}),
        ...(parsed.isPrimary !== undefined ? { isPrimary: parsed.isPrimary } : {}),
        ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
      },
    });
  });
}

export async function deleteContact(companyId: string, contactId: string) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.companyContact.findFirst({
      where: { id: contactId, companyId },
    });
    if (!existing) {
      throw new Error("El contacto especificado no existe en esta empresa.");
    }
    await tx.companyContact.delete({ where: { id: contactId } });

    if (existing.isPrimary) {
      const nextPrimary = await tx.companyContact.findFirst({
        where: { companyId },
        orderBy: { createdAt: "asc" },
      });
      if (nextPrimary) {
        await tx.companyContact.update({
          where: { id: nextPrimary.id },
          data: { isPrimary: true },
        });
      }
    }
  });
}

export async function createContextNode(
  companyId: string,
  rawInput: CreateContextNodeInput
) {
  const parsed = createContextNodeSchema.parse(rawInput);
  const occurredAt = parseOptionalDateInput(parsed.occurredAt) ?? new Date();

  let validParentId: string | null = null;
  if (parsed.parentId) {
    const parent = await prisma.companyContextNode.findFirst({
      where: { id: parsed.parentId, companyId },
      select: { id: true },
    });
    validParentId = parent?.id ?? null;
  }

  return prisma.companyContextNode.create({
    data: {
      companyId,
      parentId: validParentId,
      relatedEmailId: parsed.relatedEmailId ?? null,
      occurredAt,
      nodeType: parsed.nodeType,
      title: parsed.title,
      description: parsed.description,
      source: parsed.source,
    },
  });
}

export async function updateContextNode(
  companyId: string,
  rawInput: UpdateContextNodeInput
) {
  const parsed = updateContextNodeSchema.parse(rawInput);
  const occurredAt = parseOptionalDateInput(parsed.occurredAt);

  const existing = await prisma.companyContextNode.findFirst({
    where: { id: parsed.id, companyId },
  });
  if (!existing) {
    throw new Error("El nodo temporal no pertenece a esta empresa.");
  }

  let nextParentId = parsed.parentId;
  if (nextParentId === existing.id) {
    nextParentId = null;
  }

  return prisma.companyContextNode.update({
    where: { id: existing.id },
    data: {
      ...(nextParentId !== undefined ? { parentId: nextParentId } : {}),
      ...(occurredAt !== undefined && occurredAt !== null ? { occurredAt } : {}),
      ...(parsed.nodeType !== undefined ? { nodeType: parsed.nodeType } : {}),
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.description !== undefined ? { description: parsed.description } : {}),
    },
  });
}

export async function deleteContextNode(companyId: string, nodeId: string) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.companyContextNode.findFirst({
      where: { id: nodeId, companyId },
    });
    if (!existing) {
      throw new Error("Nodo temporal no encontrado.");
    }
    await tx.companyContextNode.updateMany({
      where: { parentId: nodeId },
      data: { parentId: existing.parentId },
    });
    await tx.companyContextNode.delete({ where: { id: nodeId } });
  });
}

/** Creates or updates a DRAFT CompanyEmail and moves PENDING companies to DRAFT_READY. */
export async function saveCompanyEmailDraft(
  companyId: string,
  rawInput: SaveCompanyEmailDraftInput
) {
  const parsed = saveCompanyEmailDraftSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    let resolvedToEmail = parsed.toEmail ?? null;
    const contactId = parsed.contactId ?? null;

    if (!resolvedToEmail && contactId) {
      const contact = await tx.companyContact.findFirst({
        where: { id: contactId, companyId },
      });
      resolvedToEmail = contact?.email ?? null;
    }

    let draft;
    if (parsed.id) {
      const existing = await tx.companyEmail.findFirst({
        where: { id: parsed.id, companyId, direction: "DRAFT" },
      });
      if (!existing) {
        throw new Error("Solo se pueden editar borradores existentes de esta empresa.");
      }
      draft = await tx.companyEmail.update({
        where: { id: existing.id },
        data: {
          contactId,
          toEmail: resolvedToEmail,
          subject: parsed.subject,
          body: parsed.body,
        },
        include: {
          contact: { select: { id: true, name: true, role: true, email: true } },
        },
      });
    } else {
      draft = await tx.companyEmail.create({
        data: {
          companyId,
          contactId,
          direction: "DRAFT",
          toEmail: resolvedToEmail,
          subject: parsed.subject,
          body: parsed.body,
        },
        include: {
          contact: { select: { id: true, name: true, role: true, email: true } },
        },
      });
    }

    await tx.company.updateMany({
      where: { id: companyId, status: "PENDING" },
      data: { status: "DRAFT_READY" },
    });

    return draft;
  });
}

/** Converts flat temporal context nodes into an ordered parent/child hierarchy without cycles. */
export function buildContextTreeHierarchy(
  nodes: CompanyContextNode[]
): CompanyContextNode[] {
  const cloned = nodes.map((node) => ({
    ...node,
    children: [] as CompanyContextNode[],
  }));
  const map = new Map<string, CompanyContextNode & { children: CompanyContextNode[] }>();
  for (const node of cloned) {
    map.set(node.id, node);
  }

  const roots: CompanyContextNode[] = [];
  for (const node of cloned) {
    if (node.parentId && node.parentId !== node.id && map.has(node.parentId)) {
      const parent = map.get(node.parentId)!;
      // Guard against accidental two-node cycles
      let ancestorId: string | null = parent.parentId;
      let hasCycle = false;
      const visited = new Set<string>([node.id, parent.id]);
      while (ancestorId) {
        if (visited.has(ancestorId)) {
          hasCycle = true;
          break;
        }
        visited.add(ancestorId);
        ancestorId = map.get(ancestorId)?.parentId ?? null;
      }
      if (!hasCycle) {
        parent.children.push(node);
        continue;
      }
    }
    roots.push(node);
  }

  return roots;
}
