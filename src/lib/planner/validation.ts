import { z } from "zod";
import type { TimeBlockCategory } from "@/types";

export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const HHMM_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const timeBlockCategorySchema = z.enum([
  "WORK",
  "PROJECT",
  "CLIENT",
  "CAREER",
  "HABIT",
  "REST",
  "PERSONAL",
]);

export const timeBlockStatusSchema = z.enum([
  "DRAFT",
  "PLANNED",
  "IN_PROGRESS",
  "COMPLETED",
  "SKIPPED",
]);

export const contextSourceSchema = z.enum(["USER", "AI", "SYSTEM"]);

export const CATEGORY_DEFAULT_COLORS: Record<TimeBlockCategory, string> = {
  WORK: "#f43f5e",
  PROJECT: "#8b5cf6",
  CLIENT: "#10b981",
  CAREER: "#06b6d4",
  HABIT: "#f59e0b",
  REST: "#64748b",
  PERSONAL: "#a855f7",
};

export const createTimeBlockSchema = z.object({
  date: z.string().regex(ISO_DATE_REGEX, "Fecha inválida (usa YYYY-MM-DD)"),
  startTime: z
    .string()
    .regex(HHMM_TIME_REGEX, "Hora de inicio inválida (usa HH:mm 24h)"),
  endTime: z
    .string()
    .regex(HHMM_TIME_REGEX, "Hora de fin inválida (usa HH:mm 24h)"),
  title: z.string().trim().min(1, "El título del bloque es obligatorio").max(160),
  notes: z.string().trim().max(2000).optional().nullable(),
  category: timeBlockCategorySchema.default("PROJECT"),
  status: timeBlockStatusSchema.default("PLANNED"),
  color: z.string().trim().max(32).optional().nullable(),
  projectLabel: z.string().trim().max(80).optional().nullable(),
  source: contextSourceSchema.default("USER"),
  taskId: z.string().uuid().optional().nullable(),
  habitId: z.string().uuid().optional().nullable(),
  clientId: z.string().uuid().optional().nullable(),
  companyId: z.string().uuid().optional().nullable(),
});

export const updateTimeBlockSchema = z.object({
  id: z.string().uuid("ID de bloque inválido"),
  date: z.string().regex(ISO_DATE_REGEX).optional(),
  startTime: z.string().regex(HHMM_TIME_REGEX).optional(),
  endTime: z.string().regex(HHMM_TIME_REGEX).optional(),
  title: z.string().trim().min(1).max(160).optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
  category: timeBlockCategorySchema.optional(),
  status: timeBlockStatusSchema.optional(),
  color: z.string().trim().max(32).optional().nullable(),
  projectLabel: z.string().trim().max(80).optional().nullable(),
  taskId: z.string().uuid().optional().nullable(),
  habitId: z.string().uuid().optional().nullable(),
  clientId: z.string().uuid().optional().nullable(),
  companyId: z.string().uuid().optional().nullable(),
});

export const proposeDayBlocksSchema = z.object({
  date: z.string().regex(ISO_DATE_REGEX, "Fecha inválida (usa YYYY-MM-DD)"),
  replaceExistingDrafts: z.boolean().default(true),
  blocks: z
    .array(
      z.object({
        startTime: z.string().regex(HHMM_TIME_REGEX),
        endTime: z.string().regex(HHMM_TIME_REGEX),
        title: z.string().trim().min(1).max(160),
        notes: z.string().trim().max(2000).optional().nullable(),
        category: timeBlockCategorySchema.default("PROJECT"),
        projectLabel: z.string().trim().max(80).optional().nullable(),
        color: z.string().trim().max(32).optional().nullable(),
        taskId: z.string().uuid().optional().nullable(),
        habitId: z.string().uuid().optional().nullable(),
        clientId: z.string().uuid().optional().nullable(),
        companyId: z.string().uuid().optional().nullable(),
      })
    )
    .min(1, "Debes proponer al menos 1 bloque")
    .max(20),
});

export const dailyReviewInputSchema = z.object({
  date: z.string().regex(ISO_DATE_REGEX, "Fecha inválida (usa YYYY-MM-DD)"),
  summary: z.string().trim().min(1, "El resumen del día es obligatorio").max(4000),
  wins: z.array(z.string().trim().min(1).max(300)).max(25).optional(),
  pending: z.array(z.string().trim().min(1).max(300)).max(25).optional(),
  nextFocus: z.string().trim().max(1500).optional().nullable(),
  energyScore: z.number().int().min(1).max(5).optional().nullable(),
  conversationDigest: z.string().trim().max(2500).optional().nullable(),
});
