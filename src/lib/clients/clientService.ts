import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  ClientPlanOption,
  ClientStatus,
  ClientsSummaryMetrics,
  DeliverableCategory,
  DeliverableStatus,
  PaymentStatus,
} from "@/types";
import { ensureInitialClientSeeded } from "./seedInitialClient";
import { deleteClientStorageDir } from "./mediaStorage";
import {
  createClientProposalSchema,
  createClientSchema,
  createClientTimelineNodeSchema,
  createDeliverableSchema,
  createPaymentSchema,
  parseOptionalClientDate,
  updateClientProposalSchema,
  updateClientSchema,
  updateDeliverableSchema,
  updatePaymentSchema,
  updateClientTimelineNodeSchema,
} from "./validation";
import type { z } from "zod";

export type CreateClientInput = z.input<typeof createClientSchema>;
export type UpdateClientInput = z.input<typeof updateClientSchema>;
export type CreateClientProposalInput = z.input<typeof createClientProposalSchema>;
export type UpdateClientProposalInput = z.input<typeof updateClientProposalSchema>;
export type CreateDeliverableInput = z.input<typeof createDeliverableSchema>;
export type UpdateDeliverableInput = z.input<typeof updateDeliverableSchema>;
export type CreatePaymentInput = z.input<typeof createPaymentSchema>;
export type UpdatePaymentInput = z.input<typeof updatePaymentSchema>;
export type CreateClientTimelineNodeInput = z.input<typeof createClientTimelineNodeSchema>;
export type UpdateClientTimelineNodeInput = z.input<typeof updateClientTimelineNodeSchema>;

const CLIENT_STATUS_ORDER: Record<ClientStatus, number> = {
  FREE_TRIAL: 0,
  ACTIVE: 1,
  PROPOSAL_SENT: 2,
  PROSPECT: 3,
  PAUSED: 4,
  CLOSED: 5,
};

export function parsePlansJsonSafe(raw: string | null | undefined): ClientPlanOption[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ClientPlanOption[]) : [];
  } catch {
    return [];
  }
}

/** Generates a clean WhatsApp-ready pitch text from structured proposal fields. */
export function formatProposalForWhatsApp(params: {
  clientName: string;
  trialSummary?: string | null;
  webSetupSummary?: string | null;
  plans: ClientPlanOption[];
}): string {
  const lines: string[] = [];
  lines.push(`Hola, te paso la propuesta actualizada para *${params.clientName}*:`);
  lines.push("");

  if (params.trialSummary?.trim()) {
    lines.push("*1. Arranque / Semana de Prueba:*");
    lines.push(params.trialSummary.trim());
    lines.push("");
  }

  if (params.webSetupSummary?.trim()) {
    lines.push("*2. Web y Puesta en Marcha:*");
    lines.push(params.webSetupSummary.trim());
    lines.push("");
  }

  if (params.plans.length > 0) {
    lines.push("*3. Opciones de Plan:*");
    for (const plan of params.plans) {
      const cycle = plan.billingCycle === "ONE_TIME" ? "pago único" : "€/mes";
      const priceLabel =
        plan.billingCycle === "ONE_TIME" ? `${plan.priceEur} €` : `${plan.priceEur} ${cycle}`;
      const badge = plan.recommended ? " *(Recomendado)*" : "";
      const featText =
        plan.features.length > 0 ? ` — ${plan.features.join(" · ")}` : "";
      lines.push(`• *${plan.name} (${priceLabel})*${badge}${featText}`);
    }
    lines.push("");
  }

  lines.push("¿Qué día te viene mejor para verlo y arrancar?");
  return lines.join("\n");
}

export interface ListClientsFilters {
  status?: ClientStatus;
  q?: string;
}

export interface AuthUserRef {
  id: string;
  role: string;
}

function buildAccessibleClientWhere(
  user?: AuthUserRef | null
): Prisma.ClientWhereInput | undefined {
  if (!user) return undefined;
  const branches: Prisma.ClientWhereInput[] = [
    { ownerId: user.id },
    { userAccesses: { some: { userId: user.id } } },
  ];
  if (user.role === "ADMIN") {
    branches.push({ ownerId: null });
  }
  return { OR: branches };
}

/** Lists freelance/agency clients accessible to the user with pending summaries. */
export async function listClients(
  filters: ListClientsFilters = {},
  user?: AuthUserRef | null
) {
  await ensureInitialClientSeeded();

  const andClauses: Prisma.ClientWhereInput[] = [];
  const accessWhere = buildAccessibleClientWhere(user);
  if (accessWhere) {
    andClauses.push(accessWhere);
  }
  if (filters.status) {
    andClauses.push({ status: filters.status });
  }
  if (filters.q && filters.q.trim()) {
    const term = filters.q.trim();
    andClauses.push({
      OR: [
        { name: { contains: term, mode: "insensitive" } },
        { businessType: { contains: term, mode: "insensitive" } },
        { contactName: { contains: term, mode: "insensitive" } },
        { instagramUrl: { contains: term, mode: "insensitive" } },
        { generalSummary: { contains: term, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.ClientWhereInput =
    andClauses.length > 0 ? { AND: andClauses } : {};

  const [clients, pendingDelivGroups, pendingPayGroups] = await Promise.all([
    prisma.client.findMany({
      where,
      include: {
        owner: { select: { id: true, name: true } },
        userAccesses: user
          ? { where: { userId: user.id }, select: { role: true } }
          : false,
        _count: {
          select: {
            proposals: true,
            deliverables: true,
            payments: true,
            timelineNodes: true,
            chatSessions: true,
            userAccesses: true,
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.clientDeliverable.groupBy({
      by: ["clientId"],
      where: { status: { not: "DELIVERED" } },
      _count: { _all: true },
    }),
    prisma.clientPayment.groupBy({
      by: ["clientId"],
      where: { status: { in: ["PENDING", "OVERDUE"] } },
      _sum: { amountEur: true },
    }),
  ]);

  const delivMap = new Map(
    pendingDelivGroups.map((g) => [g.clientId, g._count._all])
  );
  const payMap = new Map(
    pendingPayGroups.map((g) => [g.clientId, g._sum.amountEur ?? 0])
  );

  return clients
    .map((c) => {
      const explicitAccess = Array.isArray(c.userAccesses)
        ? c.userAccesses[0]?.role
        : undefined;
      const myRole =
        !user || c.ownerId === user.id || (user.role === "ADMIN" && c.ownerId === null)
          ? ("OWNER" as const)
          : (explicitAccess ?? "VIEWER");
      return {
        ...c,
        myRole,
        ownerName: c.owner?.name ?? null,
        sharedUsersCount: c._count.userAccesses ?? 0,
        pendingDeliverablesCount: delivMap.get(c.id) ?? 0,
        pendingPaymentsEur: payMap.get(c.id) ?? 0,
      };
    })
    .sort((a, b) => {
      const rankA = CLIENT_STATUS_ORDER[a.status as ClientStatus] ?? 9;
      const rankB = CLIENT_STATUS_ORDER[b.status as ClientStatus] ?? 9;
      if (rankA !== rankB) return rankA - rankB;
      return b.updatedAt.getTime() - a.updatedAt.getTime();
    });
}

/** Computes KPI metrics & upcoming deliverables/payments for the Clients header and Mi Día rail. */
export async function getClientsSummaryMetrics(
  user?: AuthUserRef | null
): Promise<ClientsSummaryMetrics> {
  await ensureInitialClientSeeded();
  const accessWhere = buildAccessibleClientWhere(user);

  const [clients, upcomingDelivs, pendingPayments] = await Promise.all([
    prisma.client.findMany({
      where: accessWhere,
      select: {
        id: true,
        status: true,
        monthlyFeeEur: true,
      },
    }),
    prisma.clientDeliverable.findMany({
      where: {
        status: { not: "DELIVERED" },
        client: accessWhere
          ? { AND: [{ status: { not: "CLOSED" } }, accessWhere] }
          : { status: { not: "CLOSED" } },
      },
      include: { client: { select: { id: true, name: true } } },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      take: 12,
    }),
    prisma.clientPayment.findMany({
      where: {
        status: { in: ["PENDING", "OVERDUE"] },
        ...(accessWhere ? { client: accessWhere } : {}),
      },
      include: { client: { select: { id: true, name: true } } },
      orderBy: [{ status: "desc" }, { dueDate: "asc" }],
      take: 12,
    }),
  ]);

  let activeCount = 0;
  let freeTrialCount = 0;
  let proposalSentCount = 0;
  let mrrEur = 0;

  for (const c of clients) {
    if (c.status === "ACTIVE") {
      activeCount += 1;
      mrrEur += Number(c.monthlyFeeEur || 0);
    } else if (c.status === "FREE_TRIAL") {
      freeTrialCount += 1;
    } else if (c.status === "PROPOSAL_SENT") {
      proposalSentCount += 1;
    }
  }

  let pendingPaymentsEur = 0;
  let overduePaymentsCount = 0;
  for (const p of pendingPayments) {
    pendingPaymentsEur += Number(p.amountEur || 0);
    if (p.status === "OVERDUE") {
      overduePaymentsCount += 1;
    }
  }

  return {
    totalClients: clients.length,
    activeCount,
    freeTrialCount,
    proposalSentCount,
    mrrEur: Math.round(mrrEur * 100) / 100,
    pendingPaymentsEur: Math.round(pendingPaymentsEur * 100) / 100,
    overduePaymentsCount,
    pendingDeliverablesCount: upcomingDelivs.length,
    upcomingDeliverables: upcomingDelivs.slice(0, 6).map((d) => ({
      id: d.id,
      clientId: d.clientId,
      clientName: d.client.name,
      title: d.title,
      category: d.category as DeliverableCategory,
      status: d.status as DeliverableStatus,
      dueDate: d.dueDate ? d.dueDate.toISOString() : null,
    })),
    pendingPayments: pendingPayments.slice(0, 6).map((p) => ({
      id: p.id,
      clientId: p.clientId,
      clientName: p.client.name,
      concept: p.concept,
      amountEur: p.amountEur,
      status: p.status as PaymentStatus,
      dueDate: p.dueDate ? p.dueDate.toISOString() : null,
    })),
  };
}

function parsePdfConfigJsonSafe(raw: string | null | undefined) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as import("@/types").ProposalPdfConfig)
      : null;
  } catch {
    return null;
  }
}

/** Loads a full client dossier including versioned proposals, deliverables, payments, timeline and chat sessions. */
export async function getClientDetail(
  clientId: string,
  user?: AuthUserRef | null
) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: {
      owner: { select: { id: true, name: true } },
      userAccesses: user
        ? { where: { userId: user.id }, select: { role: true } }
        : false,
      _count: { select: { userAccesses: true } },
      proposals: { orderBy: { version: "desc" } },
      deliverables: { orderBy: [{ status: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }] },
      payments: { orderBy: [{ status: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }] },
      timelineNodes: { orderBy: { occurredAt: "desc" } },
      chatSessions: {
        orderBy: { updatedAt: "desc" },
        include: { _count: { select: { messages: true } } },
      },
    },
  });

  if (!client) return null;

  const explicitAccess = Array.isArray(client.userAccesses)
    ? client.userAccesses[0]?.role
    : undefined;
  if (
    user &&
    client.ownerId !== user.id &&
    !explicitAccess &&
    !(user.role === "ADMIN" && client.ownerId === null)
  ) {
    return null;
  }

  const myRole =
    !user || client.ownerId === user.id || (user.role === "ADMIN" && client.ownerId === null)
      ? ("OWNER" as const)
      : (explicitAccess ?? "VIEWER");

  return {
    ...client,
    myRole,
    ownerName: client.owner?.name ?? null,
    sharedUsersCount: client._count.userAccesses ?? 0,
    proposals: client.proposals.map((p) => ({
      ...p,
      plans: parsePlansJsonSafe(p.plansJson),
      pdfConfig: parsePdfConfigJsonSafe(p.pdfConfigJson),
    })),
  };
}

export async function findClientByIdOrName(idOrName: string) {
  const clean = idOrName.trim();
  if (!clean) return null;

  const byId = await prisma.client.findUnique({ where: { id: clean } });
  if (byId) return byId;

  const exact = await prisma.client.findFirst({
    where: { name: { equals: clean, mode: "insensitive" } },
  });
  if (exact) return exact;

  return prisma.client.findFirst({
    where: { name: { contains: clean, mode: "insensitive" } },
  });
}

export async function createClientWithInitialData(
  rawInput: CreateClientInput,
  ownerId?: string | null
) {
  const parsed = createClientSchema.parse(rawInput);

  return prisma.client.create({
    data: {
      ...(ownerId ? { ownerId } : {}),
      name: parsed.name,
      businessType: parsed.businessType ?? null,
      status: parsed.status,
      contactName: parsed.contactName ?? null,
      contactRole: parsed.contactRole ?? null,
      whatsapp: parsed.whatsapp ?? null,
      email: parsed.email ?? null,
      instagramUrl: parsed.instagramUrl ?? null,
      websiteDemoUrl: parsed.websiteDemoUrl ?? null,
      websiteProdUrl: parsed.websiteProdUrl ?? null,
      googleMapsUrl: parsed.googleMapsUrl ?? null,
      monthlyFeeEur: parsed.monthlyFeeEur ?? 0,
      currency: parsed.currency ?? "EUR",
      nextBillingDate: parseOptionalClientDate(parsed.nextBillingDate) ?? null,
      trialEndsAt: parseOptionalClientDate(parsed.trialEndsAt) ?? null,
      generalSummary: parsed.generalSummary ?? null,
      accessNotes: parsed.accessNotes ?? null,
      timelineNodes: parsed.generalSummary
        ? {
            create: {
              nodeType: "OVERVIEW",
              title: `Alta inicial de ${parsed.name}`,
              description: parsed.generalSummary,
              source: "SYSTEM",
            },
          }
        : undefined,
    },
  });
}

export async function updateClient(clientId: string, rawInput: UpdateClientInput) {
  const parsed = updateClientSchema.parse(rawInput);
  return prisma.client.update({
    where: { id: clientId },
    data: {
      ...(parsed.name !== undefined ? { name: parsed.name } : {}),
      ...(parsed.businessType !== undefined ? { businessType: parsed.businessType } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(parsed.contactName !== undefined ? { contactName: parsed.contactName } : {}),
      ...(parsed.contactRole !== undefined ? { contactRole: parsed.contactRole } : {}),
      ...(parsed.whatsapp !== undefined ? { whatsapp: parsed.whatsapp } : {}),
      ...(parsed.email !== undefined ? { email: parsed.email } : {}),
      ...(parsed.instagramUrl !== undefined ? { instagramUrl: parsed.instagramUrl } : {}),
      ...(parsed.websiteDemoUrl !== undefined ? { websiteDemoUrl: parsed.websiteDemoUrl } : {}),
      ...(parsed.websiteProdUrl !== undefined ? { websiteProdUrl: parsed.websiteProdUrl } : {}),
      ...(parsed.googleMapsUrl !== undefined ? { googleMapsUrl: parsed.googleMapsUrl } : {}),
      ...(parsed.monthlyFeeEur !== undefined ? { monthlyFeeEur: parsed.monthlyFeeEur } : {}),
      ...(parsed.currency !== undefined ? { currency: parsed.currency } : {}),
      ...(parsed.nextBillingDate !== undefined
        ? { nextBillingDate: parseOptionalClientDate(parsed.nextBillingDate) ?? null }
        : {}),
      ...(parsed.trialEndsAt !== undefined
        ? { trialEndsAt: parseOptionalClientDate(parsed.trialEndsAt) ?? null }
        : {}),
      ...(parsed.generalSummary !== undefined ? { generalSummary: parsed.generalSummary } : {}),
      ...(parsed.accessNotes !== undefined ? { accessNotes: parsed.accessNotes } : {}),
    },
  });
}

export async function deleteClient(clientId: string) {
  await prisma.client.delete({ where: { id: clientId } });
  await deleteClientStorageDir(clientId);
}

export async function createClientProposal(
  clientId: string,
  rawInput: CreateClientProposalInput
) {
  const parsed = createClientProposalSchema.parse(rawInput);
  const [client, latest] = await Promise.all([
    prisma.client.findUnique({ where: { id: clientId }, select: { name: true } }),
    prisma.clientProposal.findFirst({
      where: { clientId },
      orderBy: { version: "desc" },
      select: { version: true },
    }),
  ]);
  if (!client) {
    throw new Error("Cliente no encontrado.");
  }

  const plans: ClientPlanOption[] = parsed.plans
    ? parsed.plans
    : parsePlansJsonSafe(parsed.plansJson);

  const whatsappMessage =
    parsed.whatsappMessage !== undefined
      ? parsed.whatsappMessage
      : formatProposalForWhatsApp({
          clientName: client.name,
          trialSummary: parsed.trialSummary,
          webSetupSummary: parsed.webSetupSummary,
          plans,
        });

  const resolvedPdfConfigJson =
    parsed.pdfConfig !== undefined
      ? parsed.pdfConfig
        ? JSON.stringify(parsed.pdfConfig)
        : null
      : parsed.pdfConfigJson ?? null;

  const created = await prisma.clientProposal.create({
    data: {
      clientId,
      version: (latest?.version ?? 0) + 1,
      title: parsed.title,
      status: parsed.status,
      trialSummary: parsed.trialSummary ?? null,
      webSetupSummary: parsed.webSetupSummary ?? null,
      plansJson: JSON.stringify(plans),
      whatsappMessage: whatsappMessage ?? null,
      notes: parsed.notes ?? null,
      pdfConfigJson: resolvedPdfConfigJson,
      validUntil: parseOptionalClientDate(parsed.validUntil) ?? null,
    },
  });

  await prisma.clientTimelineNode.create({
    data: {
      clientId,
      nodeType: "MILESTONE",
      title: `Propuesta v${created.version}: ${created.title}`,
      description: `Estado ${created.status}. ${plans.length} plan(es) configurados.`,
      source: "SYSTEM",
    },
  });

  return {
    ...created,
    plans,
    pdfConfig: parsePdfConfigJsonSafe(created.pdfConfigJson),
  };
}

export async function updateClientProposal(
  clientId: string,
  rawInput: UpdateClientProposalInput
) {
  const parsed = updateClientProposalSchema.parse(rawInput);
  const existing = await prisma.clientProposal.findFirst({
    where: { id: parsed.id, clientId },
  });
  if (!existing) {
    throw new Error("Propuesta no encontrada para este cliente.");
  }

  const resolvedPlansJson =
    parsed.plans !== undefined
      ? JSON.stringify(parsed.plans)
      : parsed.plansJson !== undefined
      ? parsed.plansJson
      : existing.plansJson;

  const resolvedPdfConfigJson =
    parsed.pdfConfig !== undefined
      ? parsed.pdfConfig
        ? JSON.stringify(parsed.pdfConfig)
        : null
      : parsed.pdfConfigJson !== undefined
      ? parsed.pdfConfigJson
      : undefined;

  const updated = await prisma.clientProposal.update({
    where: { id: existing.id },
    data: {
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(parsed.trialSummary !== undefined ? { trialSummary: parsed.trialSummary } : {}),
      ...(parsed.webSetupSummary !== undefined ? { webSetupSummary: parsed.webSetupSummary } : {}),
      plansJson: resolvedPlansJson,
      ...(parsed.whatsappMessage !== undefined
        ? { whatsappMessage: parsed.whatsappMessage }
        : {}),
      ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
      ...(resolvedPdfConfigJson !== undefined
        ? { pdfConfigJson: resolvedPdfConfigJson }
        : {}),
      ...(parsed.validUntil !== undefined
        ? { validUntil: parseOptionalClientDate(parsed.validUntil) ?? null }
        : {}),
    },
  });

  return {
    ...updated,
    plans: parsePlansJsonSafe(updated.plansJson),
    pdfConfig: parsePdfConfigJsonSafe(updated.pdfConfigJson),
  };
}

export async function deleteClientProposal(clientId: string, proposalId: string) {
  await prisma.clientProposal.deleteMany({ where: { id: proposalId, clientId } });
}

export async function createClientDeliverable(
  clientId: string,
  rawInput: CreateDeliverableInput
) {
  const parsed = createDeliverableSchema.parse(rawInput);
  return prisma.clientDeliverable.create({
    data: {
      clientId,
      title: parsed.title,
      category: parsed.category,
      status: parsed.status,
      dueDate: parseOptionalClientDate(parsed.dueDate) ?? null,
      notes: parsed.notes ?? null,
      assetUrl: parsed.assetUrl ?? null,
      completedAt: parsed.status === "DELIVERED" ? new Date() : null,
    },
  });
}

export async function updateClientDeliverable(
  clientId: string,
  rawInput: UpdateDeliverableInput
) {
  const parsed = updateDeliverableSchema.parse(rawInput);
  const existing = await prisma.clientDeliverable.findFirst({
    where: { id: parsed.id, clientId },
  });
  if (!existing) {
    throw new Error("Entregable no encontrado para este cliente.");
  }

  let completedAt = existing.completedAt;
  if (parsed.status === "DELIVERED" && existing.status !== "DELIVERED") {
    completedAt = new Date();
  } else if (parsed.status && parsed.status !== "DELIVERED") {
    completedAt = null;
  }

  return prisma.clientDeliverable.update({
    where: { id: existing.id },
    data: {
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.category !== undefined ? { category: parsed.category } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(parsed.dueDate !== undefined
        ? { dueDate: parseOptionalClientDate(parsed.dueDate) ?? null }
        : {}),
      ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
      ...(parsed.assetUrl !== undefined ? { assetUrl: parsed.assetUrl } : {}),
      completedAt,
    },
  });
}

export async function deleteClientDeliverable(clientId: string, deliverableId: string) {
  await prisma.clientDeliverable.deleteMany({
    where: { id: deliverableId, clientId },
  });
}

export async function createClientPayment(
  clientId: string,
  rawInput: CreatePaymentInput
) {
  const parsed = createPaymentSchema.parse(rawInput);
  const paidAtResolved =
    parsed.paidAt !== undefined
      ? parseOptionalClientDate(parsed.paidAt) ?? null
      : parsed.status === "PAID"
      ? new Date()
      : null;

  return prisma.clientPayment.create({
    data: {
      clientId,
      concept: parsed.concept,
      amountEur: parsed.amountEur,
      status: parsed.status,
      dueDate: parseOptionalClientDate(parsed.dueDate) ?? null,
      paidAt: paidAtResolved,
      method: parsed.method ?? null,
      notes: parsed.notes ?? null,
    },
  });
}

export async function updateClientPayment(
  clientId: string,
  rawInput: UpdatePaymentInput
) {
  const parsed = updatePaymentSchema.parse(rawInput);
  const existing = await prisma.clientPayment.findFirst({
    where: { id: parsed.id, clientId },
  });
  if (!existing) {
    throw new Error("Registro de pago no encontrado para este cliente.");
  }

  let nextPaidAt =
    parsed.paidAt !== undefined
      ? parseOptionalClientDate(parsed.paidAt) ?? null
      : existing.paidAt;

  if (parsed.status === "PAID" && !nextPaidAt) {
    nextPaidAt = new Date();
  } else if (parsed.status && parsed.status !== "PAID" && parsed.paidAt === undefined) {
    nextPaidAt = null;
  }

  return prisma.clientPayment.update({
    where: { id: existing.id },
    data: {
      ...(parsed.concept !== undefined ? { concept: parsed.concept } : {}),
      ...(parsed.amountEur !== undefined ? { amountEur: parsed.amountEur } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(parsed.dueDate !== undefined
        ? { dueDate: parseOptionalClientDate(parsed.dueDate) ?? null }
        : {}),
      paidAt: nextPaidAt,
      ...(parsed.method !== undefined ? { method: parsed.method } : {}),
      ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
    },
  });
}

export async function deleteClientPayment(clientId: string, paymentId: string) {
  await prisma.clientPayment.deleteMany({
    where: { id: paymentId, clientId },
  });
}

export async function createClientTimelineNode(
  clientId: string,
  rawInput: CreateClientTimelineNodeInput
) {
  const parsed = createClientTimelineNodeSchema.parse(rawInput);

  return prisma.clientTimelineNode.create({
    data: {
      clientId,
      parentId: parsed.parentId ?? null,
      occurredAt: parseOptionalClientDate(parsed.occurredAt) ?? new Date(),
      nodeType: parsed.nodeType,
      title: parsed.title,
      description: parsed.description,
      source: parsed.source,
    },
  });
}

export async function updateClientTimelineNode(
  clientId: string,
  rawInput: UpdateClientTimelineNodeInput
) {
  const parsed = updateClientTimelineNodeSchema.parse(rawInput);
  const existing = await prisma.clientTimelineNode.findFirst({
    where: { id: parsed.id, clientId },
  });
  if (!existing) {
    throw new Error("Nodo no encontrado para este cliente.");
  }

  return prisma.clientTimelineNode.update({
    where: { id: existing.id },
    data: {
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.description !== undefined ? { description: parsed.description } : {}),
      ...(parsed.nodeType !== undefined ? { nodeType: parsed.nodeType } : {}),
      ...(parsed.parentId !== undefined ? { parentId: parsed.parentId } : {}),
      ...(parsed.occurredAt !== undefined
        ? { occurredAt: parseOptionalClientDate(parsed.occurredAt) ?? existing.occurredAt }
        : {}),
    },
  });
}

export async function deleteClientTimelineNode(clientId: string, nodeId: string) {
  await prisma.clientTimelineNode.deleteMany({
    where: { id: nodeId, clientId },
  });
}
