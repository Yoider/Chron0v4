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
  ContentFolder,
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
import {
  deleteAssetThumbnails,
  warmAssetThumbnails,
} from "./thumbnailService";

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

export const createContentFolderSchema = z.object({
  name: z.string().trim().min(1, "Nombre de subcarpeta obligatorio").max(100),
  parentId: z.string().trim().min(1).nullable().optional(),
  color: z.string().regex(HEX_COLOR_RE).optional().default("#d7bdec"),
  createdBy: z.string().trim().min(1).max(80).optional().default("Yoider"),
});

export const updateContentFolderSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1).max(100).optional(),
  parentId: z.string().trim().min(1).nullable().optional(),
  color: z.string().regex(HEX_COLOR_RE).optional(),
});

export const moveAssetSchema = z.object({
  assetId: z.string().trim().min(1),
  folderId: z.string().trim().min(1).nullable(),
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

function serializeFolder(row: {
  id: string;
  contentBlockId: string;
  clientId: string;
  parentId: string | null;
  name: string;
  color: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}): ContentFolder {
  return {
    id: row.id,
    contentBlockId: row.contentBlockId,
    clientId: row.clientId,
    parentId: row.parentId,
    name: row.name,
    color: row.color,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const TRASH_RETENTION_DAYS = 7;

export function serializeAsset(row: {
  id: string;
  contentBlockId: string;
  clientId: string;
  folderId?: string | null;
  fileName: string;
  mimeType: string;
  mediaKind: string;
  sizeBytes: number;
  storagePath: string;
  uploadedBy: string;
  caption: string | null;
  aiSummary?: string | null;
  trashedAt?: Date | null;
  createdAt: Date;
}): ContentAsset {
  return {
    id: row.id,
    contentBlockId: row.contentBlockId,
    clientId: row.clientId,
    folderId: row.folderId ?? null,
    fileName: row.fileName,
    mimeType: row.mimeType,
    mediaKind: row.mediaKind as MediaKind,
    sizeBytes: row.sizeBytes,
    storagePath: row.storagePath,
    uploadedBy: row.uploadedBy,
    caption: row.caption,
    aiSummary: row.aiSummary ?? null,
    trashedAt: row.trashedAt ? row.trashedAt.toISOString() : null,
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
  folders?: Array<Parameters<typeof serializeFolder>[0]>;
  assets: Array<Parameters<typeof serializeAsset>[0]>;
  _count?: { assets: number; deliverables: number };
}): ContentBlock {
  const activeAssets = row.assets.filter((a) => !a.trashedAt).map(serializeAsset);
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
    folders: (row.folders ?? []).map(serializeFolder),
    assets: activeAssets,
    _count: row._count ? { ...row._count, assets: activeAssets.length } : undefined,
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
      folders: { orderBy: [{ name: "asc" }, { createdAt: "asc" }] },
      assets: { where: { trashedAt: null }, orderBy: { createdAt: "desc" } },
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
      folders: { orderBy: [{ name: "asc" }, { createdAt: "asc" }] },
      assets: { where: { trashedAt: null }, orderBy: { createdAt: "desc" } },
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
      folders: { orderBy: [{ name: "asc" }, { createdAt: "asc" }] },
      assets: { where: { trashedAt: null }, orderBy: { createdAt: "desc" } },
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
  folderId?: string | null;
}): Promise<ContentAsset[]> {
  const block = await prisma.contentBlock.findFirst({
    where: { id: params.blockId, clientId: params.clientId },
    select: { id: true },
  });
  if (!block) {
    throw new Error("La carpeta de bloque no existe para este cliente");
  }

  let validatedFolderId: string | null = null;
  if (params.folderId) {
    const folder = await prisma.contentFolder.findFirst({
      where: {
        id: params.folderId,
        contentBlockId: params.blockId,
        clientId: params.clientId,
      },
      select: { id: true },
    });
    if (!folder) {
      throw new Error("La subcarpeta destino no pertenece a este bloque");
    }
    validatedFolderId = folder.id;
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
          folderId: validatedFolderId,
          fileName: savedFile.fileName,
          mimeType: savedFile.mimeType,
          mediaKind: savedFile.mediaKind,
          sizeBytes: savedFile.sizeBytes,
          storagePath: savedFile.storagePath,
          uploadedBy: params.uploadedBy,
          caption: params.caption?.trim() || null,
        },
      });
      warmAssetThumbnails({
        id: row.id,
        storagePath: savedFile.storagePath,
        mediaKind: savedFile.mediaKind,
      });
      createdAssets.push(serializeAsset(row));
    } catch (dbErr) {
      await deleteMediaFile(savedFile.storagePath);
      throw dbErr;
    }
  }

  return createdAssets;
}

export async function listFoldersForBlock(
  clientId: string,
  blockId: string
): Promise<ContentFolder[]> {
  const block = await prisma.contentBlock.findFirst({
    where: { id: blockId, clientId },
    select: { id: true },
  });
  if (!block) {
    throw new Error("Bloque de contenido no encontrado");
  }

  const rows = await prisma.contentFolder.findMany({
    where: { clientId, contentBlockId: blockId },
    orderBy: [{ name: "asc" }, { createdAt: "asc" }],
  });
  return rows.map(serializeFolder);
}

export async function createContentFolder(params: {
  clientId: string;
  blockId: string;
  rawInput: unknown;
  actorName?: string;
}): Promise<ContentFolder> {
  const parsed = createContentFolderSchema.parse(params.rawInput);
  const block = await prisma.contentBlock.findFirst({
    where: { id: params.blockId, clientId: params.clientId },
    select: { id: true },
  });
  if (!block) {
    throw new Error("Bloque de contenido no encontrado");
  }

  let validatedParentId: string | null = null;
  if (parsed.parentId) {
    const parent = await prisma.contentFolder.findFirst({
      where: {
        id: parsed.parentId,
        contentBlockId: params.blockId,
        clientId: params.clientId,
      },
      select: { id: true },
    });
    if (!parent) {
      throw new Error("La carpeta padre no existe en este bloque");
    }
    validatedParentId = parent.id;
  }

  const row = await prisma.contentFolder.create({
    data: {
      clientId: params.clientId,
      contentBlockId: params.blockId,
      parentId: validatedParentId,
      name: parsed.name,
      color: parsed.color,
      createdBy: params.actorName?.trim() || parsed.createdBy,
    },
  });
  return serializeFolder(row);
}

export async function updateContentFolder(params: {
  clientId: string;
  blockId: string;
  rawInput: unknown;
}): Promise<ContentFolder> {
  const parsed = updateContentFolderSchema.parse(params.rawInput);
  const existing = await prisma.contentFolder.findFirst({
    where: {
      id: parsed.id,
      contentBlockId: params.blockId,
      clientId: params.clientId,
    },
  });
  if (!existing) {
    throw new Error("Subcarpeta no encontrada");
  }

  if (parsed.parentId !== undefined && parsed.parentId !== null) {
    if (parsed.parentId === existing.id) {
      throw new Error("Una carpeta no puede ser padre de sí misma");
    }
    const allFolders = await prisma.contentFolder.findMany({
      where: { contentBlockId: params.blockId, clientId: params.clientId },
      select: { id: true, parentId: true },
    });
    const byId = new Map(allFolders.map((f) => [f.id, f.parentId]));
    if (!byId.has(parsed.parentId)) {
      throw new Error("La carpeta destino no existe en este bloque");
    }
    let cursor: string | null | undefined = parsed.parentId;
    while (cursor) {
      if (cursor === existing.id) {
        throw new Error("No se puede mover una carpeta dentro de una subcarpeta hija");
      }
      cursor = byId.get(cursor);
    }
  }

  const updated = await prisma.contentFolder.update({
    where: { id: existing.id },
    data: {
      ...(parsed.name !== undefined ? { name: parsed.name } : {}),
      ...(parsed.parentId !== undefined ? { parentId: parsed.parentId } : {}),
      ...(parsed.color !== undefined ? { color: parsed.color } : {}),
    },
  });
  return serializeFolder(updated);
}

export async function deleteContentFolder(
  clientId: string,
  blockId: string,
  folderId: string
): Promise<void> {
  const existing = await prisma.contentFolder.findFirst({
    where: { id: folderId, contentBlockId: blockId, clientId },
  });
  if (!existing) {
    throw new Error("Subcarpeta no encontrada");
  }

  await prisma.$transaction([
    prisma.contentFolder.updateMany({
      where: { parentId: existing.id, contentBlockId: blockId, clientId },
      data: { parentId: existing.parentId },
    }),
    prisma.contentAsset.updateMany({
      where: { folderId: existing.id, contentBlockId: blockId, clientId },
      data: { folderId: existing.parentId },
    }),
    prisma.contentFolder.delete({
      where: { id: existing.id },
    }),
  ]);
}

export async function moveContentAssetToFolder(params: {
  clientId: string;
  blockId: string;
  rawInput: unknown;
}): Promise<ContentAsset> {
  const parsed = moveAssetSchema.parse(params.rawInput);
  const existing = await prisma.contentAsset.findFirst({
    where: {
      id: parsed.assetId,
      contentBlockId: params.blockId,
      clientId: params.clientId,
    },
  });
  if (!existing) {
    throw new Error("Archivo multimedia no encontrado en este bloque");
  }

  if (parsed.folderId) {
    const targetFolder = await prisma.contentFolder.findFirst({
      where: {
        id: parsed.folderId,
        contentBlockId: params.blockId,
        clientId: params.clientId,
      },
      select: { id: true },
    });
    if (!targetFolder) {
      throw new Error("La subcarpeta destino no existe en este bloque");
    }
  }

  const updated = await prisma.contentAsset.update({
    where: { id: existing.id },
    data: { folderId: parsed.folderId },
  });
  return serializeAsset(updated);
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
  await deleteAssetThumbnails(existing.id);
}

export async function purgeExpiredTrashedAssets(
  clientId: string,
  blockId?: string
): Promise<number> {
  const cutoff = new Date(Date.now() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const expired = await prisma.contentAsset.findMany({
    where: {
      clientId,
      ...(blockId ? { contentBlockId: blockId } : {}),
      trashedAt: { not: null, lte: cutoff },
    },
    select: { id: true, storagePath: true },
  });
  if (expired.length === 0) return 0;

  await prisma.contentAsset.deleteMany({
    where: { id: { in: expired.map((a) => a.id) }, clientId },
  });
  await Promise.all(
    expired.map(async (item) => {
      await deleteMediaFile(item.storagePath);
      await deleteAssetThumbnails(item.id);
    })
  );
  return expired.length;
}

export async function trashContentAssets(
  clientId: string,
  blockId: string,
  assetIds: string[]
): Promise<number> {
  const cleanIds = Array.from(new Set(assetIds.filter((id) => typeof id === "string" && id.trim())));
  if (cleanIds.length === 0) return 0;
  const result = await prisma.contentAsset.updateMany({
    where: {
      id: { in: cleanIds },
      clientId,
      contentBlockId: blockId,
      trashedAt: null,
    },
    data: { trashedAt: new Date() },
  });
  return result.count;
}

export async function restoreContentAssets(
  clientId: string,
  blockId: string,
  assetIds: string[]
): Promise<number> {
  const cleanIds = Array.from(new Set(assetIds.filter((id) => typeof id === "string" && id.trim())));
  if (cleanIds.length === 0) return 0;
  const result = await prisma.contentAsset.updateMany({
    where: {
      id: { in: cleanIds },
      clientId,
      contentBlockId: blockId,
      trashedAt: { not: null },
    },
    data: { trashedAt: null },
  });
  return result.count;
}

export async function permanentlyDeleteAssets(
  clientId: string,
  blockId: string,
  assetIds?: string[]
): Promise<number> {
  const cleanIds = assetIds
    ? Array.from(new Set(assetIds.filter((id) => typeof id === "string" && id.trim())))
    : null;
  if (cleanIds && cleanIds.length === 0) return 0;

  const targets = await prisma.contentAsset.findMany({
    where: {
      clientId,
      contentBlockId: blockId,
      trashedAt: { not: null },
      ...(cleanIds ? { id: { in: cleanIds } } : {}),
    },
    select: { id: true, storagePath: true },
  });
  if (targets.length === 0) return 0;

  await prisma.contentAsset.deleteMany({
    where: { id: { in: targets.map((t) => t.id) }, clientId },
  });
  await Promise.all(
    targets.map(async (item) => {
      await deleteMediaFile(item.storagePath);
      await deleteAssetThumbnails(item.id);
    })
  );
  return targets.length;
}

export async function moveContentAssetsBatch(
  clientId: string,
  blockId: string,
  assetIds: string[],
  folderId: string | null
): Promise<number> {
  const cleanIds = Array.from(new Set(assetIds.filter((id) => typeof id === "string" && id.trim())));
  if (cleanIds.length === 0) return 0;

  if (folderId) {
    const targetFolder = await prisma.contentFolder.findFirst({
      where: {
        id: folderId,
        contentBlockId: blockId,
        clientId,
      },
      select: { id: true },
    });
    if (!targetFolder) {
      throw new Error("La subcarpeta destino no existe en este bloque");
    }
  }

  const result = await prisma.contentAsset.updateMany({
    where: {
      id: { in: cleanIds },
      clientId,
      contentBlockId: blockId,
      trashedAt: null,
    },
    data: { folderId },
  });
  return result.count;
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
              folders: { orderBy: [{ name: "asc" }, { createdAt: "asc" }] },
              assets: { where: { trashedAt: null }, orderBy: { createdAt: "desc" } },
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
