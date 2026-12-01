import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type {
  ClientDeliverable,
  ClientShareAccess,
  ClientStatus,
  CollaboratorRole,
  ContentAsset,
  ContentBlock,
  ContentBlockStatus,
  DeliverableCategory,
  DeliverableStatus,
  MediaKind,
  SharedClientBundle,
} from "@/types";
import {
  deleteBlockStorageDir,
  deleteMediaFile,
  saveMediaBuffer,
} from "./mediaStorage";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH_RE = /^\d{4}-\d{2}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const contentBlockStatusSchema = z.enum([
  "PLANNED",
  "SHOOTING",
  "EDITING",
  "READY",
  "PUBLISHED",
]);

export const collaboratorRoleSchema = z.enum(["EDITOR", "VIEWER"]);

export const createContentBlockSchema = z.object({
  title: z.string().trim().min(1, "Título obligatorio").max(160),
  startDate: z.string().regex(ISO_DATE_RE, "Fecha inicio inválida (YYYY-MM-DD)"),
  endDate: z.string().regex(ISO_DATE_RE, "Fecha fin inválida (YYYY-MM-DD)"),
  color: z.string().regex(HEX_COLOR_RE).optional().default("#8b5cf6"),
  status: contentBlockStatusSchema.optional().default("PLANNED"),
  notes: z.string().trim().max(4000).nullable().optional(),
  createdBy: z.string().trim().min(1).max(80).optional().default("Yoider"),
});

export const updateContentBlockSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1).max(160).optional(),
  startDate: z.string().regex(ISO_DATE_RE).optional(),
  endDate: z.string().regex(ISO_DATE_RE).optional(),
  color: z.string().regex(HEX_COLOR_RE).optional(),
  status: contentBlockStatusSchema.optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
});

export const createShareAccessSchema = z.object({
  collaboratorName: z.string().trim().min(1, "Nombre de colaboradora obligatorio").max(80),
  role: collaboratorRoleSchema.optional().default("EDITOR"),
  pin: z.string().trim().max(12).optional(),
  showPricing: z.boolean().optional().default(false),
});

export const updateShareAccessSchema = z.object({
  id: z.string().trim().min(1),
  collaboratorName: z.string().trim().min(1).max(80).optional(),
  role: collaboratorRoleSchema.optional(),
  pin: z.string().trim().max(12).nullable().optional(),
  showPricing: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

function normalizeDateRange(startDate: string, endDate: string) {
  return startDate <= endDate
    ? { startDate, endDate }
    : { startDate: endDate, endDate: startDate };
}

function getCookieSecret(): string {
  return (
    process.env.SHARE_COOKIE_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    "chron0v4-local-share-cookie-secret"
  );
}

export function hashSharePin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

export function verifySharePin(pin: string, pinHash: string): boolean {
  const parts = pinHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, storedHex] = parts;
  const derived = crypto.scryptSync(pin, salt, 32);
  const stored = Buffer.from(storedHex, "hex");
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function getShareCookieName(token: string): string {
  const digest = crypto
    .createHash("sha256")
    .update(token)
    .digest("hex")
    .slice(0, 12);
  return `c0v4_share_${digest}`;
}

export function signShareSessionCookie(shareId: string, token: string): string {
  return crypto
    .createHmac("sha256", getCookieSecret())
    .update(`${shareId}:${token}`)
    .digest("hex");
}

export function verifyShareSessionCookie(
  cookieValue: string | undefined,
  shareId: string,
  token: string
): boolean {
  if (!cookieValue) return false;
  const expected = signShareSessionCookie(shareId, token);
  const actualBuf = Buffer.from(cookieValue);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function serializeAsset(row: {
  id: string;
  contentBlockId: string;
  clientId: string;
  fileName: string;
  mimeType: string;
  mediaKind: string;
  sizeBytes: number;
  storagePath: string;
  uploadedBy: string;
  caption: string | null;
  createdAt: Date;
}): ContentAsset {
  return {
    id: row.id,
    contentBlockId: row.contentBlockId,
    clientId: row.clientId,
    fileName: row.fileName,
    mimeType: row.mimeType,
    mediaKind: row.mediaKind as MediaKind,
    sizeBytes: row.sizeBytes,
    storagePath: row.storagePath,
    uploadedBy: row.uploadedBy,
    caption: row.caption,
    createdAt: row.createdAt.toISOString(),
  };
}

export function serializeBlock(row: {
  id: string;
  clientId: string;
  title: string;
  startDate: string;
  endDate: string;
  color: string;
  status: string;
  notes: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  assets: Array<Parameters<typeof serializeAsset>[0]>;
  _count?: { assets: number; deliverables: number };
}): ContentBlock {
  return {
    id: row.id,
    clientId: row.clientId,
    title: row.title,
    startDate: row.startDate,
    endDate: row.endDate,
    color: row.color,
    status: row.status as ContentBlockStatus,
    notes: row.notes,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    assets: row.assets.map(serializeAsset),
    _count: row._count,
  };
}

export function serializeShareAccess(row: {
  id: string;
  clientId: string;
  shareToken: string;
  collaboratorName: string;
  role: string;
  pinHash: string | null;
  showPricing: boolean;
  isActive: boolean;
  lastAccessedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): ClientShareAccess {
  return {
    id: row.id,
    clientId: row.clientId,
    shareToken: row.shareToken,
    collaboratorName: row.collaboratorName,
    role: row.role as CollaboratorRole,
    hasPin: Boolean(row.pinHash),
    showPricing: row.showPricing,
    isActive: row.isActive,
    lastAccessedAt: row.lastAccessedAt ? row.lastAccessedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listContentBlocks(
  clientId: string,
  month?: string | null
): Promise<ContentBlock[]> {
  let rangeFilter: { startDate?: { lte: string }; endDate?: { gte: string } } = {};
  if (month && ISO_MONTH_RE.test(month.trim())) {
    const cleanMonth = month.trim();
    const [y, m] = cleanMonth.split("-").map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    const monthStart = `${cleanMonth}-01`;
    const monthEnd = `${cleanMonth}-${String(lastDay).padStart(2, "0")}`;
    rangeFilter = {
      startDate: { lte: monthEnd },
      endDate: { gte: monthStart },
    };
  }

  const rows = await prisma.contentBlock.findMany({
    where: {
      clientId,
      ...rangeFilter,
    },
    include: {
      assets: { orderBy: { createdAt: "desc" } },
      _count: { select: { assets: true, deliverables: true } },
    },
    orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
  });

  return rows.map(serializeBlock);
}

export async function createContentBlock(
  clientId: string,
  rawInput: unknown
): Promise<ContentBlock> {
  const parsed = createContentBlockSchema.parse(rawInput);
  const range = normalizeDateRange(parsed.startDate, parsed.endDate);

  const created = await prisma.contentBlock.create({
    data: {
      clientId,
      title: parsed.title,
      startDate: range.startDate,
      endDate: range.endDate,
      color: parsed.color,
      status: parsed.status,
      notes: parsed.notes ?? null,
      createdBy: parsed.createdBy,
    },
    include: {
      assets: { orderBy: { createdAt: "desc" } },
      _count: { select: { assets: true, deliverables: true } },
    },
  });

  return serializeBlock(created);
}

export async function updateContentBlock(
  clientId: string,
  rawInput: unknown
): Promise<ContentBlock> {
  const parsed = updateContentBlockSchema.parse(rawInput);
  const existing = await prisma.contentBlock.findFirst({
    where: { id: parsed.id, clientId },
  });
  if (!existing) {
    throw new Error("Bloque de contenido no encontrado para este cliente");
  }

  const nextStart = parsed.startDate ?? existing.startDate;
  const nextEnd = parsed.endDate ?? existing.endDate;
  const range = normalizeDateRange(nextStart, nextEnd);

  const updated = await prisma.contentBlock.update({
    where: { id: existing.id },
    data: {
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      startDate: range.startDate,
      endDate: range.endDate,
      ...(parsed.color !== undefined ? { color: parsed.color } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
    },
    include: {
      assets: { orderBy: { createdAt: "desc" } },
      _count: { select: { assets: true, deliverables: true } },
    },
  });

  return serializeBlock(updated);
}

export async function deleteContentBlock(
  clientId: string,
  blockId: string
): Promise<void> {
  const existing = await prisma.contentBlock.findFirst({
    where: { id: blockId, clientId },
    select: { id: true },
  });
  if (!existing) {
    throw new Error("Bloque de contenido no encontrado");
  }

  await prisma.contentBlock.delete({ where: { id: blockId } });
  await deleteBlockStorageDir(clientId, blockId);
}

export async function uploadAssetsToBlock(params: {
  clientId: string;
  blockId: string;
  uploadedBy: string;
  files: Array<{ name: string; type: string; buffer: Buffer }>;
  caption?: string | null;
}): Promise<ContentAsset[]> {
  const block = await prisma.contentBlock.findFirst({
    where: { id: params.blockId, clientId: params.clientId },
    select: { id: true },
  });
  if (!block) {
    throw new Error("La carpeta de bloque no existe para este cliente");
  }

  const createdAssets: ContentAsset[] = [];
  for (const f of params.files) {
    const savedFile = await saveMediaBuffer({
      clientId: params.clientId,
      blockId: params.blockId,
      originalName: f.name,
      mimeType: f.type,
      buffer: f.buffer,
    });

    try {
      const row = await prisma.contentAsset.create({
        data: {
          contentBlockId: params.blockId,
          clientId: params.clientId,
          fileName: savedFile.fileName,
          mimeType: savedFile.mimeType,
          mediaKind: savedFile.mediaKind,
          sizeBytes: savedFile.sizeBytes,
          storagePath: savedFile.storagePath,
          uploadedBy: params.uploadedBy,
          caption: params.caption?.trim() || null,
        },
      });
      createdAssets.push(serializeAsset(row));
    } catch (dbErr) {
      await deleteMediaFile(savedFile.storagePath);
      throw dbErr;
    }
  }

  return createdAssets;
}

export async function deleteContentAsset(
  clientId: string,
  assetId: string
): Promise<void> {
  const existing = await prisma.contentAsset.findFirst({
    where: { id: assetId, clientId },
    select: { id: true, storagePath: true },
  });
  if (!existing) {
    throw new Error("Archivo multimedia no encontrado");
  }

  await prisma.contentAsset.delete({ where: { id: existing.id } });
  await deleteMediaFile(existing.storagePath);
}

export async function listShareAccesses(
  clientId: string
): Promise<ClientShareAccess[]> {
  const rows = await prisma.clientShareAccess.findMany({
    where: { clientId },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(serializeShareAccess);
}

export async function createShareAccess(
  clientId: string,
  rawInput: unknown
): Promise<ClientShareAccess> {
  const parsed = createShareAccessSchema.parse(rawInput);
  const shareToken = crypto.randomBytes(24).toString("base64url");
  const cleanPin = parsed.pin?.trim();

  const row = await prisma.clientShareAccess.create({
    data: {
      clientId,
      shareToken,
      collaboratorName: parsed.collaboratorName,
      role: parsed.role,
      pinHash: cleanPin ? hashSharePin(cleanPin) : null,
      showPricing: parsed.showPricing,
    },
  });

  return serializeShareAccess(row);
}

export async function updateShareAccess(
  clientId: string,
  rawInput: unknown
): Promise<ClientShareAccess> {
  const parsed = updateShareAccessSchema.parse(rawInput);
  const existing = await prisma.clientShareAccess.findFirst({
    where: { id: parsed.id, clientId },
  });
  if (!existing) {
    throw new Error("Enlace compartido no encontrado");
  }

  let nextPinHash: string | null | undefined;
  if (parsed.pin === null || parsed.pin === "") {
    nextPinHash = null;
  } else if (typeof parsed.pin === "string" && parsed.pin.trim().length > 0) {
    nextPinHash = hashSharePin(parsed.pin.trim());
  }

  const updated = await prisma.clientShareAccess.update({
    where: { id: existing.id },
    data: {
      ...(parsed.collaboratorName !== undefined
        ? { collaboratorName: parsed.collaboratorName }
        : {}),
      ...(parsed.role !== undefined ? { role: parsed.role } : {}),
      ...(nextPinHash !== undefined ? { pinHash: nextPinHash } : {}),
      ...(parsed.showPricing !== undefined
        ? { showPricing: parsed.showPricing }
        : {}),
      ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
    },
  });

  return serializeShareAccess(updated);
}

export async function deleteShareAccess(
  clientId: string,
  shareId: string
): Promise<void> {
  await prisma.clientShareAccess.deleteMany({
    where: { id: shareId, clientId },
  });
}

export async function resolveShareAccessByToken(token: string) {
  if (!token || token.length < 16) return null;
  return prisma.clientShareAccess.findUnique({
    where: { shareToken: token },
    include: {
      client: {
        include: {
          contentBlocks: {
            include: {
              assets: { orderBy: { createdAt: "desc" } },
              _count: { select: { assets: true, deliverables: true } },
            },
            orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
          },
          deliverables: {
            orderBy: [{ status: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
          },
        },
      },
    },
  });
}

export function buildSharedClientBundle(
  record: NonNullable<Awaited<ReturnType<typeof resolveShareAccessByToken>>>
): SharedClientBundle {
  const deliverables: ClientDeliverable[] = record.client.deliverables.map((d) => ({
    id: d.id,
    clientId: d.clientId,
    contentBlockId: d.contentBlockId,
    title: d.title,
    category: d.category as DeliverableCategory,
    status: d.status as DeliverableStatus,
    dueDate: d.dueDate ? d.dueDate.toISOString() : null,
    notes: d.notes,
    assetUrl: d.assetUrl,
    completedAt: d.completedAt ? d.completedAt.toISOString() : null,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  }));

  return {
    share: {
      id: record.id,
      collaboratorName: record.collaboratorName,
      role: record.role as CollaboratorRole,
      showPricing: record.showPricing,
    },
    client: {
      id: record.client.id,
      name: record.client.name,
      businessType: record.client.businessType,
      status: record.client.status as ClientStatus,
      contactName: record.client.contactName,
      contactRole: record.client.contactRole,
      whatsapp: record.client.whatsapp,
      instagramUrl: record.client.instagramUrl,
      googleMapsUrl: record.client.googleMapsUrl,
      websiteDemoUrl: record.client.websiteDemoUrl,
      websiteProdUrl: record.client.websiteProdUrl,
      generalSummary: record.client.generalSummary,
      ...(record.showPricing ? { monthlyFeeEur: record.client.monthlyFeeEur } : {}),
    },
    contentBlocks: record.client.contentBlocks.map(serializeBlock),
    deliverables,
  };
}
