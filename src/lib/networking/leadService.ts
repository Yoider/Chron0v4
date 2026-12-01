import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { LeadStatus, LeadTier, LeadsSummaryMetrics } from "@/types";
import {
  createLeadSchema,
  parseOptionalDateInput,
  updateLeadSchema,
  upsertLeadToolSchema,
} from "./validation";
import { z } from "zod";

export type CreateLeadInput = z.input<typeof createLeadSchema>;
export type UpdateLeadInput = z.input<typeof updateLeadSchema>;
export type UpsertLeadToolInput = z.input<typeof upsertLeadToolSchema>;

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

export interface ListLeadsFilters {
  tier?: LeadTier;
  status?: LeadStatus;
  q?: string;
}

export async function listLeads(filters: ListLeadsFilters = {}) {
  const where: Prisma.CompanyLeadWhereInput = {};

  if (filters.tier) {
    where.tier = filters.tier;
  }
  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.q && filters.q.trim()) {
    const term = filters.q.trim();
    where.OR = [
      { companyName: { contains: term, mode: "insensitive" } },
      { contactName: { contains: term, mode: "insensitive" } },
      { contactRole: { contains: term, mode: "insensitive" } },
      { email: { contains: term, mode: "insensitive" } },
      { techStack: { contains: term, mode: "insensitive" } },
      { conversationNotes: { contains: term, mode: "insensitive" } },
    ];
  }

  const leads = await prisma.companyLead.findMany({
    where,
    orderBy: [{ tier: "asc" }, { updatedAt: "desc" }],
  });

  return leads.sort((a, b) => {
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

export async function createLead(rawInput: CreateLeadInput) {
  const parsed = createLeadSchema.parse(rawInput);
  const sentAtParsed = parseOptionalDateInput(parsed.sentAt);
  const nextFollowUpParsed = parseOptionalDateInput(parsed.nextFollowUpAt);

  const effectiveStatus = parsed.status;
  const effectiveSentAt =
    sentAtParsed !== undefined
      ? sentAtParsed
      : effectiveStatus === "SENT"
      ? new Date()
      : null;

  return prisma.companyLead.create({
    data: {
      companyName: parsed.companyName,
      contactName: parsed.contactName ?? null,
      contactRole: parsed.contactRole ?? null,
      email: parsed.email ?? null,
      phone: parsed.phone ?? null,
      websiteUrl: parsed.websiteUrl ?? null,
      portalUrl: parsed.portalUrl ?? null,
      sourceEvent: parsed.sourceEvent ?? "InproInnova 2026",
      tier: parsed.tier,
      status: effectiveStatus,
      techStack: parsed.techStack ?? null,
      conversationNotes: parsed.conversationNotes ?? null,
      emailSubject: parsed.emailSubject ?? null,
      emailDraft: parsed.emailDraft ?? null,
      sentAt: effectiveSentAt,
      nextFollowUpAt: nextFollowUpParsed ?? null,
    },
  });
}

export async function updateLead(rawInput: UpdateLeadInput) {
  const parsed = updateLeadSchema.parse(rawInput);
  const existing = await prisma.companyLead.findUnique({
    where: { id: parsed.id },
  });
  if (!existing) {
    throw new Error(`No existe ningún contacto con ID ${parsed.id}`);
  }

  const sentAtParsed = parseOptionalDateInput(parsed.sentAt);
  const nextFollowUpParsed = parseOptionalDateInput(parsed.nextFollowUpAt);

  let nextSentAt = sentAtParsed;
  if (
    parsed.status === "SENT" &&
    existing.status !== "SENT" &&
    sentAtParsed === undefined &&
    !existing.sentAt
  ) {
    nextSentAt = new Date();
  } else if (
    (parsed.status === "PENDING" || parsed.status === "DRAFT_READY") &&
    sentAtParsed === undefined
  ) {
    nextSentAt = null;
  }

  const data: Prisma.CompanyLeadUpdateInput = {};
  if (parsed.companyName !== undefined) data.companyName = parsed.companyName;
  if (parsed.contactName !== undefined) data.contactName = parsed.contactName;
  if (parsed.contactRole !== undefined) data.contactRole = parsed.contactRole;
  if (parsed.email !== undefined) data.email = parsed.email;
  if (parsed.phone !== undefined) data.phone = parsed.phone;
  if (parsed.websiteUrl !== undefined) data.websiteUrl = parsed.websiteUrl;
  if (parsed.portalUrl !== undefined) data.portalUrl = parsed.portalUrl;
  if (parsed.sourceEvent !== undefined) data.sourceEvent = parsed.sourceEvent;
  if (parsed.tier !== undefined) data.tier = parsed.tier;
  if (parsed.status !== undefined) data.status = parsed.status;
  if (parsed.techStack !== undefined) data.techStack = parsed.techStack;
  if (parsed.conversationNotes !== undefined) {
    data.conversationNotes = parsed.conversationNotes;
  }
  if (parsed.emailSubject !== undefined) data.emailSubject = parsed.emailSubject;
  if (parsed.emailDraft !== undefined) data.emailDraft = parsed.emailDraft;
  if (parsed.externalThreadId !== undefined) {
    data.externalThreadId = parsed.externalThreadId;
  }
  if (nextSentAt !== undefined) data.sentAt = nextSentAt;
  if (nextFollowUpParsed !== undefined) {
    data.nextFollowUpAt = nextFollowUpParsed;
  }

  return prisma.companyLead.update({
    where: { id: parsed.id },
    data,
  });
}

export async function deleteLead(id: string) {
  return prisma.companyLead.delete({
    where: { id },
  });
}

export async function upsertLeadByCompany(rawInput: UpsertLeadToolInput) {
  const parsed = upsertLeadToolSchema.parse(rawInput);

  const existing = parsed.leadId
    ? await prisma.companyLead.findUnique({ where: { id: parsed.leadId } })
    : await prisma.companyLead.findFirst({
        where: {
          companyName: {
            equals: parsed.companyName.trim(),
            mode: "insensitive",
          },
        },
      });

  const nextFollowUpParsed = parseOptionalDateInput(parsed.nextFollowUpAt);

  if (existing) {
    // Intelligent merge: preserve existing fields when tool does not overwrite them
    const nextNotes =
      parsed.conversationNotes && existing.conversationNotes
        ? existing.conversationNotes.includes(parsed.conversationNotes)
          ? existing.conversationNotes
          : `${existing.conversationNotes}\n\n${parsed.conversationNotes}`
        : parsed.conversationNotes ?? existing.conversationNotes;

    const inferredStatus: LeadStatus =
      parsed.status ??
      (parsed.emailDraft && existing.status === "PENDING"
        ? "DRAFT_READY"
        : (existing.status as LeadStatus));

    const updated = await prisma.companyLead.update({
      where: { id: existing.id },
      data: {
        companyName: parsed.companyName,
        contactName: parsed.contactName ?? existing.contactName,
        contactRole: parsed.contactRole ?? existing.contactRole,
        email: parsed.email ?? existing.email,
        phone: parsed.phone ?? existing.phone,
        websiteUrl: parsed.websiteUrl ?? existing.websiteUrl,
        portalUrl: parsed.portalUrl ?? existing.portalUrl,
        sourceEvent: parsed.sourceEvent ?? existing.sourceEvent,
        tier: parsed.tier ?? existing.tier,
        status: inferredStatus,
        techStack: parsed.techStack ?? existing.techStack,
        conversationNotes: nextNotes,
        emailSubject: parsed.emailSubject ?? existing.emailSubject,
        emailDraft: parsed.emailDraft ?? existing.emailDraft,
        sentAt:
          inferredStatus === "SENT" && !existing.sentAt
            ? new Date()
            : existing.sentAt,
        nextFollowUpAt: nextFollowUpParsed ?? existing.nextFollowUpAt,
      },
    });

    return { action: "updated" as const, lead: updated };
  }

  const initialStatus: LeadStatus =
    parsed.status ?? (parsed.emailDraft ? "DRAFT_READY" : "PENDING");

  const created = await prisma.companyLead.create({
    data: {
      companyName: parsed.companyName,
      contactName: parsed.contactName ?? null,
      contactRole: parsed.contactRole ?? null,
      email: parsed.email ?? null,
      phone: parsed.phone ?? null,
      websiteUrl: parsed.websiteUrl ?? null,
      portalUrl: parsed.portalUrl ?? null,
      sourceEvent: parsed.sourceEvent ?? "InproInnova 2026",
      tier: parsed.tier ?? "TIER_2",
      status: initialStatus,
      techStack: parsed.techStack ?? null,
      conversationNotes: parsed.conversationNotes ?? null,
      emailSubject: parsed.emailSubject ?? null,
      emailDraft: parsed.emailDraft ?? null,
      sentAt: initialStatus === "SENT" ? new Date() : null,
      nextFollowUpAt: nextFollowUpParsed ?? null,
    },
  });

  return { action: "created" as const, lead: created };
}

export async function getLeadsSummary(): Promise<LeadsSummaryMetrics> {
  const leads = await listLeads();

  const byTier: Record<LeadTier, number> = {
    TIER_1: 0,
    TIER_2: 0,
    TIER_3: 0,
  };

  const byStatus: Record<LeadStatus, number> = {
    PENDING: 0,
    DRAFT_READY: 0,
    SENT: 0,
    FOLLOW_UP: 0,
    INTERVIEW: 0,
    ARCHIVED: 0,
  };

  for (const lead of leads) {
    byTier[lead.tier as LeadTier] += 1;
    byStatus[lead.status as LeadStatus] += 1;
  }

  const actionableStatuses: LeadStatus[] = ["PENDING", "DRAFT_READY", "FOLLOW_UP"];
  const pendingActionCount =
    byStatus.PENDING + byStatus.DRAFT_READY + byStatus.FOLLOW_UP;

  const priorityQueue = leads
    .filter((lead) => actionableStatuses.includes(lead.status as LeadStatus))
    .slice(0, 12)
    .map((lead) => ({
      id: lead.id,
      companyName: lead.companyName,
      contactName: lead.contactName,
      tier: lead.tier as LeadTier,
      status: lead.status as LeadStatus,
      hasDraft: Boolean(lead.emailDraft),
    }));

  return {
    total: leads.length,
    byTier,
    byStatus,
    pendingActionCount,
    priorityQueue,
  };
}
