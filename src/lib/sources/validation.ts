import { z } from "zod";

export const sourceRelationTypeSchema = z.enum([
  "RELATED",
  "SUPPORTS",
  "EXTENDS",
  "CONTRADICTS",
  "COMPETITOR",
  "REFERENCE",
]);

function normalizeOptionalString(val: unknown): unknown {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

const optionalTrimmed = z.preprocess(
  normalizeOptionalString,
  z.string().max(400).optional()
);

const optionalLongText = z.preprocess(
  normalizeOptionalString,
  z.string().max(12000).optional()
);

export function normalizeWebSourceUrl(rawUrl: string): {
  url: string;
  domain: string;
} {
  const trimmed = rawUrl.trim();
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  const parsed = new URL(withProtocol);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Solo se admiten URLs con protocolo http o https.");
  }
  const domain = parsed.hostname.replace(/^www\./i, "").toLowerCase();
  return { url: parsed.toString(), domain };
}

export const upsertWebSourceSchema = z.object({
  url: z
    .string()
    .trim()
    .min(4, "La URL es obligatoria")
    .max(2000),
  title: optionalTrimmed,
  summary: optionalLongText,
  excerpt: optionalLongText,
  tags: optionalTrimmed,
  sourceQuery: optionalTrimmed,
  createdBy: z.enum(["USER", "AI", "SYSTEM"]).optional().default("USER"),
  companyId: z.preprocess(normalizeOptionalString, z.string().nullable().optional()),
  clientId: z.preprocess(normalizeOptionalString, z.string().nullable().optional()),
  sessionId: z.preprocess(normalizeOptionalString, z.string().nullable().optional()),
  contextNodeId: z.preprocess(normalizeOptionalString, z.string().nullable().optional()),
});

export const createSourceRelationSchema = z
  .object({
    fromSourceId: z.string().trim().min(1, "fromSourceId obligatorio"),
    toSourceId: z.string().trim().min(1, "toSourceId obligatorio"),
    relationType: sourceRelationTypeSchema.optional().default("RELATED"),
    note: optionalLongText,
  })
  .refine((data) => data.fromSourceId !== data.toSourceId, {
    message: "No puedes relacionar una fuente consigo misma.",
  });
