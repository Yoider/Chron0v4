import { z } from "zod";

export const leadTierSchema = z.enum(["TIER_1", "TIER_2", "TIER_3"]);

export const leadStatusSchema = z.enum([
  "PENDING",
  "DRAFT_READY",
  "SENT",
  "FOLLOW_UP",
  "INTERVIEW",
  "ARCHIVED",
]);

export const memoryCategorySchema = z.enum([
  "PROFILE",
  "PROJECT",
  "CONTACT",
  "EVENT",
  "PREFERENCE",
  "GOAL",
  "STRATEGY",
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
  z.string().max(12000).optional()
);

const nullableTrimmed = z.preprocess(
  normalizeNullableString,
  z.string().max(500).nullable().optional()
);

const nullableLongText = z.preprocess(
  normalizeNullableString,
  z.string().max(12000).nullable().optional()
);

const optionalEmail = z.preprocess(
  normalizeOptionalString,
  z.string().email("Formato de email inválido").max(200).optional()
);

const nullableEmail = z.preprocess(
  normalizeNullableString,
  z.union([z.string().email("Formato de email inválido").max(200), z.null()]).optional()
);

export const createLeadSchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(1, "El nombre de la empresa es obligatorio")
    .max(160),
  contactName: optionalTrimmed,
  contactRole: optionalTrimmed,
  email: optionalEmail,
  phone: optionalTrimmed,
  websiteUrl: optionalTrimmed,
  portalUrl: optionalTrimmed,
  sourceEvent: optionalTrimmed,
  tier: leadTierSchema.optional().default("TIER_2"),
  status: leadStatusSchema.optional().default("PENDING"),
  techStack: optionalTrimmed,
  conversationNotes: optionalLongText,
  emailSubject: optionalTrimmed,
  emailDraft: optionalLongText,
  nextFollowUpAt: optionalTrimmed,
  sentAt: optionalTrimmed,
});

export const updateLeadSchema = z.object({
  id: z.string().trim().min(1, "ID requerido"),
  companyName: z.string().trim().min(1).max(160).optional(),
  contactName: nullableTrimmed,
  contactRole: nullableTrimmed,
  email: nullableEmail,
  phone: nullableTrimmed,
  websiteUrl: nullableTrimmed,
  portalUrl: nullableTrimmed,
  sourceEvent: optionalTrimmed,
  tier: leadTierSchema.optional(),
  status: leadStatusSchema.optional(),
  techStack: nullableTrimmed,
  conversationNotes: nullableLongText,
  emailSubject: nullableTrimmed,
  emailDraft: nullableLongText,
  nextFollowUpAt: nullableTrimmed,
  sentAt: nullableTrimmed,
  externalThreadId: nullableTrimmed,
});

export const upsertLeadToolSchema = z.object({
  leadId: optionalTrimmed,
  companyName: z
    .string()
    .trim()
    .min(1, "El nombre de la empresa es obligatorio")
    .max(160),
  contactName: optionalTrimmed,
  contactRole: optionalTrimmed,
  email: optionalTrimmed,
  phone: optionalTrimmed,
  websiteUrl: optionalTrimmed,
  portalUrl: optionalTrimmed,
  sourceEvent: optionalTrimmed,
  tier: leadTierSchema.optional(),
  status: leadStatusSchema.optional(),
  techStack: optionalTrimmed,
  conversationNotes: optionalLongText,
  emailSubject: optionalTrimmed,
  emailDraft: optionalLongText,
  nextFollowUpAt: optionalTrimmed,
});

export const updateLeadStatusToolSchema = z
  .object({
    leadId: optionalTrimmed,
    companyName: optionalTrimmed,
    status: leadStatusSchema,
    emailSubject: optionalTrimmed,
    emailDraft: optionalLongText,
    conversationNotes: optionalLongText,
    nextFollowUpAt: optionalTrimmed,
  })
  .refine((data) => Boolean(data.leadId || data.companyName), {
    message: "Debes proporcionar leadId o companyName para localizar el registro",
  });

export const createSessionSchema = z.object({
  companyId: optionalTrimmed,
  clientId: optionalTrimmed,
  title: z
    .preprocess(normalizeOptionalString, z.string().max(140).optional())
    .transform((v) => v ?? "Nueva conversación"),
  contextTag: z
    .preprocess(normalizeOptionalString, z.string().max(60).optional())
    .transform((v) => v ?? "NETWORKING"),
  webSearchEnabled: z.boolean().optional().default(false),
  skipWelcomeMessage: z.boolean().optional().default(false),
});

export const updateSessionSchema = z.object({
  id: z.string().trim().min(1, "ID de sesión requerido"),
  webSearchEnabled: z.boolean().optional(),
  title: z.string().trim().min(1).max(140).optional(),
  isPinned: z.boolean().optional(),
});

export const sendMessageSchema = z.object({
  sessionId: z.string().trim().min(1, "sessionId es obligatorio"),
  content: z
    .string()
    .trim()
    .min(1, "El mensaje no puede estar vacío")
    .max(15000, "El mensaje excede el límite permitido"),
  webSearchEnabled: z.boolean().optional(),
  activeTab: z
    .enum([
      "overview",
      "operations-2",
      "habits",
      "calendar",
      "drop-mind",
      "networking",
    ])
    .optional(),
});

export const upsertMemoryFactSchema = z.object({
  key: z.preprocess(
    normalizeOptionalString,
    z.string().min(2).max(120).optional()
  ),
  category: memoryCategorySchema.optional().default("PROFILE"),
  title: z.string().trim().min(2, "Título requerido").max(160),
  content: z.string().trim().min(2, "Contenido requerido").max(4000),
  importance: z.coerce.number().int().min(1).max(10).optional().default(7),
});

export const sendGmailLeadSchema = z.object({
  leadId: z.string().trim().min(1, "leadId es obligatorio"),
  emailSubject: optionalTrimmed,
  emailDraft: optionalLongText,
});

export const syncGmailSchema = z.object({
  leadId: optionalTrimmed,
});

export const syncGmailToolSchema = z.object({
  leadId: optionalTrimmed,
  companyName: optionalTrimmed,
});

export const manageProjectTaskToolSchema = z.object({
  action: z.enum(["list", "create", "update"]).default("list"),
  taskId: optionalTrimmed,
  title: optionalTrimmed,
  description: optionalLongText,
  priority: z.enum(["HIGH", "MEDIUM", "LOW"]).optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE"]).optional(),
  category: z
    .enum(["CONFIG", "NETWORKING", "IA", "CALIDAD", "UX", "GENERAL"])
    .optional(),
  dueDate: optionalTrimmed,
});

export const createHabitToolSchema = z.object({
  title: z.string().trim().min(1, "El título del hábito es obligatorio").max(160),
  description: optionalLongText,
  category: optionalTrimmed,
  icon: optionalTrimmed,
  xpReward: z.coerce.number().int().min(1).max(500).optional(),
});

export const createCalendarEventToolSchema = z.object({
  title: z.string().trim().min(1, "El título del evento es obligatorio").max(200),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha requerido: YYYY-MM-DD"),
  startTime: optionalTrimmed,
  endTime: optionalTrimmed,
  category: optionalTrimmed,
  description: optionalLongText,
});

export const saveMindDropToolSchema = z.object({
  rawInput: z.string().trim().min(1, "El contenido es obligatorio").max(4000),
  refinedTitle: optionalTrimmed,
  category: optionalTrimmed,
  suggestedType: z.enum(["HABIT", "PROJECT", "TASK", "NOTE"]).optional(),
  actionSteps: z.array(z.string().trim().min(1)).max(8).optional(),
});

export function parseOptionalDateInput(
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

export function slugifyMemoryKey(title: string, category: string): string {
  const normalized = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);
  const prefix = category.toLowerCase();
  return `${prefix}.${normalized || Date.now().toString(36)}`;
}
