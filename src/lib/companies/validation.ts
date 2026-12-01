import { z } from "zod";
import {
  leadStatusSchema,
  leadTierSchema,
  parseOptionalDateInput,
} from "@/lib/networking/validation";

export const emailDirectionSchema = z.enum(["DRAFT", "OUTBOUND", "INBOUND"]);

export const contextNodeTypeSchema = z.enum([
  "OVERVIEW",
  "NOTE",
  "EMAIL_SENT",
  "EMAIL_REPLY",
  "CALL",
  "MEETING",
  "MILESTONE",
  "AI_SUMMARY",
]);

export const contextNodeSourceSchema = z.enum(["USER", "AI", "SYSTEM"]);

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

const nullableTrimmed = z.preprocess(
  normalizeNullableString,
  z.string().max(500).nullable().optional()
);

const optionalLongText = z.preprocess(
  normalizeOptionalString,
  z.string().max(15000).optional()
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
  z
    .union([z.string().email("Formato de email inválido").max(200), z.null()])
    .optional()
);

export const createCompanySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "El nombre de la empresa es obligatorio")
    .max(160),
  sector: optionalTrimmed,
  websiteUrl: optionalTrimmed,
  portalUrl: optionalTrimmed,
  sourceEvent: optionalTrimmed,
  tier: leadTierSchema.optional().default("TIER_2"),
  status: leadStatusSchema.optional().default("PENDING"),
  techStack: optionalTrimmed,
  generalSummary: optionalLongText,
  nextFollowUpAt: optionalTrimmed,
  initialContact: z
    .object({
      name: z.string().trim().min(1, "Nombre de contacto requerido").max(160),
      role: optionalTrimmed,
      email: optionalEmail,
      phone: optionalTrimmed,
      linkedinUrl: optionalTrimmed,
      notes: optionalLongText,
    })
    .optional(),
});

export const updateCompanySchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  sector: nullableTrimmed,
  websiteUrl: nullableTrimmed,
  portalUrl: nullableTrimmed,
  sourceEvent: optionalTrimmed,
  tier: leadTierSchema.optional(),
  status: leadStatusSchema.optional(),
  techStack: nullableTrimmed,
  generalSummary: nullableLongText,
  nextFollowUpAt: nullableTrimmed,
});

export const createContactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "El nombre del contacto es obligatorio")
    .max(160),
  role: optionalTrimmed,
  email: optionalEmail,
  phone: optionalTrimmed,
  linkedinUrl: optionalTrimmed,
  isPrimary: z.boolean().optional().default(false),
  notes: optionalLongText,
});

export const updateContactSchema = z.object({
  id: z.string().trim().min(1, "contactId obligatorio"),
  name: z.string().trim().min(1).max(160).optional(),
  role: nullableTrimmed,
  email: nullableEmail,
  phone: nullableTrimmed,
  linkedinUrl: nullableTrimmed,
  isPrimary: z.boolean().optional(),
  notes: nullableLongText,
});

export const createContextNodeSchema = z.object({
  parentId: nullableTrimmed,
  relatedEmailId: nullableTrimmed,
  occurredAt: optionalTrimmed,
  nodeType: contextNodeTypeSchema.optional().default("NOTE"),
  title: z.string().trim().min(1, "Título del nodo obligatorio").max(200),
  description: z.string().trim().min(1, "Descripción obligatoria").max(12000),
  source: contextNodeSourceSchema.optional().default("USER"),
});

export const updateContextNodeSchema = z.object({
  id: z.string().trim().min(1, "nodeId obligatorio"),
  parentId: nullableTrimmed,
  occurredAt: optionalTrimmed,
  nodeType: contextNodeTypeSchema.optional(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().min(1).max(12000).optional(),
});

export const saveCompanyEmailDraftSchema = z.object({
  id: optionalTrimmed,
  contactId: nullableTrimmed,
  toEmail: nullableEmail,
  subject: z.string().trim().min(1, "El asunto es obligatorio").max(300),
  body: z.string().trim().min(1, "El cuerpo del correo es obligatorio").max(20000),
});

export const sendCompanyEmailSchema = z.object({
  emailId: optionalTrimmed,
  contactId: nullableTrimmed,
  toEmail: optionalEmail,
  subject: optionalTrimmed,
  body: optionalLongText,
  threadId: optionalTrimmed,
  inReplyTo: optionalTrimmed,
});

export { parseOptionalDateInput };
