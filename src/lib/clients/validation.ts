import { z } from "zod";
import { contextNodeTypeSchema } from "@/lib/companies/validation";

export const clientStatusSchema = z.enum([
  "PROSPECT",
  "PROPOSAL_SENT",
  "FREE_TRIAL",
  "ACTIVE",
  "PAUSED",
  "CLOSED",
]);

export const proposalStatusSchema = z.enum([
  "DRAFT",
  "SENT",
  "ACCEPTED",
  "REJECTED",
]);

export const deliverableStatusSchema = z.enum([
  "TODO",
  "IN_PROGRESS",
  "REVIEW",
  "DELIVERED",
]);

export const deliverableCategorySchema = z.enum([
  "REEL",
  "VIDEO",
  "PHOTO",
  "WEB",
  "AUTOMATION",
  "OTHER",
]);

export const paymentStatusSchema = z.enum([
  "PENDING",
  "PAID",
  "OVERDUE",
  "CANCELLED",
]);

function normalizeOptionalString(val: unknown): unknown {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function normalizeNullableString(val: unknown): unknown {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  return trimmed.length === 0 ? null : trimmed;
}

const optionalTrimmed = z.preprocess(
  normalizeOptionalString,
  z.string().max(500).optional()
);

const optionalLongText = z.preprocess(
  normalizeOptionalString,
  z.string().max(15000).optional()
);

const nullableTrimmed = z.preprocess(
  normalizeNullableString,
  z.string().max(500).nullable().optional()
);

const nullableLongText = z.preprocess(
  normalizeNullableString,
  z.string().max(15000).nullable().optional()
);

const optionalEmail = z.preprocess(
  normalizeOptionalString,
  z.string().email("Formato de email inválido").max(200).optional()
);

const nullableEmail = z.preprocess(
  normalizeNullableString,
  z.union([z.string().email("Formato de email inválido").max(200), z.null()]).optional()
);

export const clientPlanOptionSchema = z.object({
  name: z.string().trim().min(1, "Nombre del plan obligatorio").max(120),
  priceEur: z.coerce.number().min(0).max(100000),
  billingCycle: z.enum(["MONTHLY", "ONE_TIME"]).optional().default("MONTHLY"),
  recommended: z.boolean().optional().default(false),
  features: z.array(z.string().trim().min(1).max(240)).max(20).default([]),
});

export const createClientSchema = z.object({
  name: z.string().trim().min(1, "El nombre del cliente es obligatorio").max(160),
  businessType: optionalTrimmed,
  status: clientStatusSchema.optional().default("PROSPECT"),
  contactName: optionalTrimmed,
  contactRole: optionalTrimmed,
  whatsapp: optionalTrimmed,
  email: optionalEmail,
  instagramUrl: optionalTrimmed,
  websiteDemoUrl: optionalTrimmed,
  websiteProdUrl: optionalTrimmed,
  googleMapsUrl: optionalTrimmed,
  monthlyFeeEur: z.coerce.number().min(0).max(100000).optional().default(0),
  currency: optionalTrimmed,
  nextBillingDate: optionalTrimmed,
  trialEndsAt: optionalTrimmed,
  generalSummary: optionalLongText,
  accessNotes: optionalLongText,
});

export const updateClientSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  businessType: nullableTrimmed,
  status: clientStatusSchema.optional(),
  contactName: nullableTrimmed,
  contactRole: nullableTrimmed,
  whatsapp: nullableTrimmed,
  email: nullableEmail,
  instagramUrl: nullableTrimmed,
  websiteDemoUrl: nullableTrimmed,
  websiteProdUrl: nullableTrimmed,
  googleMapsUrl: nullableTrimmed,
  monthlyFeeEur: z.coerce.number().min(0).max(100000).optional(),
  currency: optionalTrimmed,
  nextBillingDate: nullableTrimmed,
  trialEndsAt: nullableTrimmed,
  generalSummary: nullableLongText,
  accessNotes: nullableLongText,
});

export const createClientProposalSchema = z.object({
  title: z.string().trim().min(1, "El título de la propuesta es obligatorio").max(220),
  status: proposalStatusSchema.optional().default("DRAFT"),
  trialSummary: nullableLongText,
  webSetupSummary: nullableLongText,
  plans: z.array(clientPlanOptionSchema).max(6).optional(),
  plansJson: z.string().max(15000).optional(),
  whatsappMessage: nullableLongText,
  notes: nullableLongText,
  pdfConfigJson: z.preprocess(
    normalizeNullableString,
    z.string().max(220000).nullable().optional()
  ),
  pdfConfig: z.record(z.string(), z.unknown()).nullable().optional(),
  validUntil: nullableTrimmed,
});

export const updateClientProposalSchema = z.object({
  id: z.string().trim().min(1, "ID de propuesta obligatorio"),
  title: z.string().trim().min(1).max(220).optional(),
  status: proposalStatusSchema.optional(),
  trialSummary: nullableLongText,
  webSetupSummary: nullableLongText,
  plans: z.array(clientPlanOptionSchema).max(6).optional(),
  plansJson: z.string().max(15000).optional(),
  whatsappMessage: nullableLongText,
  notes: nullableLongText,
  pdfConfigJson: z.preprocess(
    normalizeNullableString,
    z.string().max(220000).nullable().optional()
  ),
  pdfConfig: z.record(z.string(), z.unknown()).nullable().optional(),
  validUntil: nullableTrimmed,
});

export const createDeliverableSchema = z.object({
  title: z.string().trim().min(1, "El título del entregable es obligatorio").max(220),
  category: deliverableCategorySchema.optional().default("OTHER"),
  status: deliverableStatusSchema.optional().default("TODO"),
  dueDate: nullableTrimmed,
  notes: nullableLongText,
  assetUrl: nullableTrimmed,
});

export const updateDeliverableSchema = z.object({
  id: z.string().trim().min(1, "ID de entregable obligatorio"),
  title: z.string().trim().min(1).max(220).optional(),
  category: deliverableCategorySchema.optional(),
  status: deliverableStatusSchema.optional(),
  dueDate: nullableTrimmed,
  notes: nullableLongText,
  assetUrl: nullableTrimmed,
});

export const createPaymentSchema = z.object({
  concept: z.string().trim().min(1, "El concepto de cobro es obligatorio").max(220),
  amountEur: z.coerce.number().min(0).max(100000),
  status: paymentStatusSchema.optional().default("PENDING"),
  dueDate: nullableTrimmed,
  paidAt: nullableTrimmed,
  method: nullableTrimmed,
  notes: nullableLongText,
});

export const updatePaymentSchema = z.object({
  id: z.string().trim().min(1, "ID de pago obligatorio"),
  concept: z.string().trim().min(1).max(220).optional(),
  amountEur: z.coerce.number().min(0).max(100000).optional(),
  status: paymentStatusSchema.optional(),
  dueDate: nullableTrimmed,
  paidAt: nullableTrimmed,
  method: nullableTrimmed,
  notes: nullableLongText,
});

export const createClientTimelineNodeSchema = z.object({
  parentId: nullableTrimmed,
  occurredAt: optionalTrimmed,
  nodeType: contextNodeTypeSchema.optional().default("NOTE"),
  title: z.string().trim().min(1, "El título del hito es obligatorio").max(200),
  description: z.string().trim().min(1, "La descripción es obligatoria").max(12000),
  source: z.enum(["USER", "AI", "SYSTEM"]).optional().default("USER"),
});

export const updateClientTimelineNodeSchema = z.object({
  id: z.string().trim().min(1, "ID de nodo requerido"),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().min(1).max(12000).optional(),
  nodeType: contextNodeTypeSchema.optional(),
  occurredAt: optionalTrimmed,
  parentId: nullableTrimmed,
});

export function parseOptionalClientDate(
  value: string | null | undefined
): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }
  return parsed;
}
