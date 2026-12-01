import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { MediaKind } from "@/types";

const MAX_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_VIDEO_BYTES = 250 * 1024 * 1024; // 250 MB
const MAX_DOC_BYTES = 20 * 1024 * 1024; // 20 MB

const IMAGE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".heic",
  ".heif",
  ".avif",
]);

const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".webm", ".m4v"]);

/**
 * Resolves the root folder for stored client media.
 * On Hostinger KVM 2, set `MEDIA_STORAGE_DIR` in `.env` outside the git repository
 * (e.g. `/var/data/chron0v4-media`) so `git pull` / rebuilds never touch uploaded files.
 */
export function resolveStorageRoot(): string {
  const configured = process.env.MEDIA_STORAGE_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), "storage", "clients");
}

function sanitizeSegment(segment: string): string {
  const clean = segment.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!clean) {
    throw new Error("Identificador de ruta inválido");
  }
  return clean;
}

export function resolveSafeMediaPath(relativeStoragePath: string): string {
  const root = resolveStorageRoot();
  const normalizedRel = relativeStoragePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const fullPath = path.resolve(root, normalizedRel);
  if (fullPath !== root && !fullPath.startsWith(root + path.sep)) {
    throw new Error("Ruta de archivo fuera del directorio autorizado");
  }
  return fullPath;
}

export function classifyUploadedFile(
  rawMimeType: string,
  originalName: string
): { mediaKind: MediaKind; maxBytes: number; safeMime: string; safeExt: string } {
  const mime = (rawMimeType || "").toLowerCase().split(";")[0].trim();
  const rawExt = path.extname(originalName || "").toLowerCase();
  const safeExt = rawExt.replace(/[^.a-z0-9]/g, "") || ".bin";

  if (mime.startsWith("image/") || IMAGE_EXTENSIONS.has(safeExt)) {
    return {
      mediaKind: "PHOTO",
      maxBytes: MAX_IMAGE_BYTES,
      safeMime: mime || "image/jpeg",
      safeExt: safeExt === ".bin" ? ".jpg" : safeExt,
    };
  }

  if (mime.startsWith("video/") || VIDEO_EXTENSIONS.has(safeExt)) {
    return {
      mediaKind: "VIDEO",
      maxBytes: MAX_VIDEO_BYTES,
      safeMime: mime || "video/mp4",
      safeExt: safeExt === ".bin" ? ".mp4" : safeExt,
    };
  }

  if (mime === "application/pdf" || safeExt === ".pdf") {
    return {
      mediaKind: "DOCUMENT",
      maxBytes: MAX_DOC_BYTES,
      safeMime: "application/pdf",
      safeExt: ".pdf",
    };
  }

  throw new Error(
    `Formato no soportado (${originalName}). Usa imágenes (JPG, PNG, WEBP, HEIC), vídeos (MP4, MOV, WEBM) o PDF.`
  );
}

export async function saveMediaBuffer(params: {
  clientId: string;
  blockId: string;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<{
  storagePath: string;
  mediaKind: MediaKind;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
}> {
  const { mediaKind, maxBytes, safeMime, safeExt } = classifyUploadedFile(
    params.mimeType,
    params.originalName
  );

  if (params.buffer.byteLength === 0) {
    throw new Error(`El archivo "${params.originalName}" está vacío.`);
  }
  if (params.buffer.byteLength > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(
      `"${params.originalName}" supera el límite de ${maxMb} MB para ${mediaKind.toLowerCase()}.`
    );
  }

  const safeClient = sanitizeSegment(params.clientId);
  const safeBlock = sanitizeSegment(params.blockId);
  const fileKey = `${crypto.randomUUID()}${safeExt}`;
  const storagePath = `${safeClient}/${safeBlock}/${fileKey}`;
  const fullPath = resolveSafeMediaPath(storagePath);

  await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.promises.writeFile(fullPath, params.buffer);

  const cleanDisplayName =
    path.basename(params.originalName || fileKey).slice(0, 180) || fileKey;

  return {
    storagePath,
    mediaKind,
    mimeType: safeMime,
    sizeBytes: params.buffer.byteLength,
    fileName: cleanDisplayName,
  };
}

export async function deleteMediaFile(storagePath: string): Promise<void> {
  try {
    const fullPath = resolveSafeMediaPath(storagePath);
    await fs.promises.unlink(fullPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== "ENOENT") {
      console.error("Failed deleting media file:", err);
    }
  }
}

export async function deleteBlockStorageDir(
  clientId: string,
  blockId: string
): Promise<void> {
  try {
    const relDir = `${sanitizeSegment(clientId)}/${sanitizeSegment(blockId)}`;
    const fullDir = resolveSafeMediaPath(relDir);
    await fs.promises.rm(fullDir, { recursive: true, force: true });
  } catch (err) {
    console.error("Failed deleting block media directory:", err);
  }
}

export async function deleteClientStorageDir(clientId: string): Promise<void> {
  try {
    const relDir = sanitizeSegment(clientId);
    const fullDir = resolveSafeMediaPath(relDir);
    await fs.promises.rm(fullDir, { recursive: true, force: true });
  } catch (err) {
    console.error("Failed deleting client media directory:", err);
  }
}

export async function openMediaStream(
  storagePath: string,
  rangeHeader?: string | null
): Promise<{
  size: number;
  start: number;
  end: number;
  isPartial: boolean;
  nodeStream: fs.ReadStream;
}> {
  const fullPath = resolveSafeMediaPath(storagePath);
  const stat = await fs.promises.stat(fullPath);
  const size = stat.size;

  if (rangeHeader && rangeHeader.startsWith("bytes=")) {
    const [rawStart, rawEnd] = rangeHeader.replace("bytes=", "").split("-");
    const parsedStart = rawStart ? Number.parseInt(rawStart, 10) : 0;
    const parsedEnd = rawEnd ? Number.parseInt(rawEnd, 10) : size - 1;
    const start = Number.isFinite(parsedStart)
      ? Math.max(0, Math.min(parsedStart, size - 1))
      : 0;
    const end = Number.isFinite(parsedEnd)
      ? Math.max(start, Math.min(parsedEnd, size - 1))
      : size - 1;

    return {
      size,
      start,
      end,
      isPartial: true,
      nodeStream: fs.createReadStream(fullPath, { start, end }),
    };
  }

  return {
    size,
    start: 0,
    end: Math.max(0, size - 1),
    isPartial: false,
    nodeStream: fs.createReadStream(fullPath),
  };
}
