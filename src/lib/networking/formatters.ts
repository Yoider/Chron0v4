import type { CompanyLead, LeadStatus, LeadTier, MemoryCategory } from "@/types";

export interface TierMeta {
  value: LeadTier;
  shortLabel: string;
  label: string;
  description: string;
  badgeClass: string;
  borderClass: string;
}

export interface StatusMeta {
  value: LeadStatus;
  label: string;
  badgeClass: string;
  isDone: boolean;
}

export const TIER_META: Record<LeadTier, TierMeta> = {
  TIER_1: {
    value: "TIER_1",
    shortLabel: "TIER 1",
    label: "Tier 1 · Contacto Directo",
    description: "Líderes técnicos, directivos o RRHH con nombre propio",
    badgeClass: "bg-amber-950/90 border-amber-400 text-amber-200",
    borderClass: "border-l-2 border-l-amber-400",
  },
  TIER_2: {
    value: "TIER_2",
    shortLabel: "TIER 2",
    label: "Tier 2 · Stand / Reclutamiento",
    description: "Conversación en stand o correo directo de selección",
    badgeClass: "bg-purple-950/90 border-purple-400 text-purple-200",
    borderClass: "border-l-2 border-l-purple-500",
  },
  TIER_3: {
    value: "TIER_3",
    shortLabel: "TIER 3",
    label: "Tier 3 · Portal / Folleto",
    description: "Registro mediante QR, folleto o portal de empleo",
    badgeClass: "bg-cyan-950/90 border-cyan-400 text-cyan-200",
    borderClass: "border-l-2 border-l-cyan-500",
  },
};

export const STATUS_META: Record<LeadStatus, StatusMeta> = {
  PENDING: {
    value: "PENDING",
    label: "Pendiente",
    badgeClass: "bg-zinc-900 border-zinc-500 text-zinc-200",
    isDone: false,
  },
  DRAFT_READY: {
    value: "DRAFT_READY",
    label: "Borrador listo",
    badgeClass: "bg-indigo-950/90 border-indigo-400 text-indigo-200",
    isDone: false,
  },
  SENT: {
    value: "SENT",
    label: "Enviado",
    badgeClass: "bg-emerald-950/90 border-emerald-400 text-emerald-200",
    isDone: true,
  },
  FOLLOW_UP: {
    value: "FOLLOW_UP",
    label: "Requiere mi respuesta",
    badgeClass: "bg-amber-950/90 border-amber-400 text-amber-200",
    isDone: false,
  },
  INTERVIEW: {
    value: "INTERVIEW",
    label: "Entrevista",
    badgeClass: "bg-fuchsia-950/90 border-fuchsia-400 text-fuchsia-200",
    isDone: true,
  },
  ARCHIVED: {
    value: "ARCHIVED",
    label: "Archivado",
    badgeClass: "bg-zinc-950 border-zinc-700 text-zinc-400",
    isDone: true,
  },
};

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  PROFILE: "Perfil",
  PROJECT: "Proyecto",
  CONTACT: "Contacto Clave",
  EVENT: "Evento",
  PREFERENCE: "Preferencia",
  GOAL: "Objetivo",
  STRATEGY: "Estrategia",
};

export const ALL_TIERS: LeadTier[] = ["TIER_1", "TIER_2", "TIER_3"];
export const ALL_STATUSES: LeadStatus[] = [
  "PENDING",
  "DRAFT_READY",
  "SENT",
  "FOLLOW_UP",
  "INTERVIEW",
  "ARCHIVED",
];

export function buildMailtoHref(lead: Pick<
  CompanyLead,
  "email" | "emailSubject" | "emailDraft" | "companyName" | "contactName" | "sourceEvent"
>): string | null {
  if (!lead.email) return null;
  const subject =
    lead.emailSubject?.trim() ||
    `Seguimiento ${lead.sourceEvent || "InproInnova 2026"} — Yoider Murillo (Desarrollador Full Stack)`;
  const greeting = lead.contactName ? `Hola ${lead.contactName},\n\n` : "Hola,\n\n";
  const body =
    lead.emailDraft?.trim() ||
    `${greeting}Encantado de coincidir en ${lead.sourceEvent || "InproInnova 2026"} (${lead.companyName}). Te comparto mi perfil y CV web: https://cvyoi.n0v4.es\n\nUn saludo,\nYoider Murillo Salazar`;

  const params = new URLSearchParams({
    subject,
    body,
  });
  return `mailto:${lead.email}?${params.toString().replace(/\+/g, "%20")}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== "undefined") {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }
  return false;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatTimeShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  });
}
