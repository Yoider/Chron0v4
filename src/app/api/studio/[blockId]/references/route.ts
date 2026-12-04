import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { NextRequest, NextResponse, connection } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { resolveStudioAccess } from "@/lib/studio/studioAccess";
import {
  resolveSafeMediaPath,
  resolveStorageRoot,
} from "@/lib/clients/mediaStorage";
import {
  analyzeReferenceVideoWithGemini,
  serializeReferenceVideoRecord,
} from "@/lib/studio/referenceVideoAnalyzer";

interface RouteContext {
  params: Promise<{ blockId: string }>;
}

const MAX_REF_VIDEO_BYTES = 80 * 1024 * 1024; // 80 MB
const ALLOWED_VIDEO_EXTS = new Set([".mp4", ".mov", ".webm", ".m4v"]);

const jsonCreateSchema = z.object({
  title: z.string().trim().min(1).max(160),
  sourceUrl: z.string().trim().max(500).optional(),
  userNotes: z.string().trim().max(2000).optional(),
});

const patchSchema = z.object({
  referenceId: z.string().min(1),
  isActive: z.boolean().optional(),
  selectedTraitIds: z.array(z.string()).max(30).optional(),
  userNotes: z.string().max(2000).nullable().optional(),
});

function sanitizeFileName(raw: string): string {
  const base = path.basename(raw || "reference.mp4").replace(/[^a-zA-Z0-9._-]+/g, "_");
  return base.slice(0, 90) || "reference.mp4";
}

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    await connection();
    const { blockId } = await context.params;
    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      select: { id: true, clientId: true },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Bloque de contenido no encontrado" },
        { status: 404 }
      );
    }

    await resolveStudioAccess(req, block.clientId, "READ");

    const rows = await prisma.clientReferenceVideo.findMany({
      where: { clientId: block.clientId },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      success: true,
      data: rows.map(serializeReferenceVideoRecord),
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "Error cargando referencias";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  let savedAbsPath: string | null = null;
  try {
    const { blockId } = await context.params;
    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      select: { id: true, clientId: true },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Bloque de contenido no encontrado" },
        { status: 404 }
      );
    }

    const access = await resolveStudioAccess(req, block.clientId, "WRITE");
    const contentType = (req.headers.get("content-type") || "").toLowerCase();

    let title = "";
    let fileName = "referencia.mp4";
    let mimeType = "video/mp4";
    let sizeBytes = 0;
    let storagePath: string | null = null;
    let sourceUrl: string | null = null;
    let userNotes: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const fileEntry = formData.get("file");
      const rawTitle = String(formData.get("title") ?? "").trim();
      const rawNotes = String(formData.get("userNotes") ?? "").trim();
      const rawSourceUrl = String(formData.get("sourceUrl") ?? "").trim();

      if (!(fileEntry instanceof File)) {
        return NextResponse.json(
          { success: false, error: "Adjunta un vídeo de referencia válido." },
          { status: 400 }
        );
      }

      const safeName = sanitizeFileName(fileEntry.name);
      const ext = path.extname(safeName).toLowerCase();
      const rawMime = (fileEntry.type || "").toLowerCase().split(";")[0].trim();
      if (!rawMime.startsWith("video/") && !ALLOWED_VIDEO_EXTS.has(ext)) {
        return NextResponse.json(
          {
            success: false,
            error: "Formato no válido. Usa vídeos .mp4, .mov, .webm o .m4v.",
          },
          { status: 400 }
        );
      }

      const buf = Buffer.from(await fileEntry.arrayBuffer());
      if (buf.byteLength === 0) {
        return NextResponse.json(
          { success: false, error: "El vídeo está vacío." },
          { status: 400 }
        );
      }
      if (buf.byteLength > MAX_REF_VIDEO_BYTES) {
        return NextResponse.json(
          {
            success: false,
            error: "El vídeo de referencia supera el máximo de 80 MB.",
          },
          { status: 400 }
        );
      }

      fileName = safeName;
      mimeType = rawMime.startsWith("video/") ? rawMime : "video/mp4";
      sizeBytes = buf.byteLength;
      title = rawTitle || safeName.replace(/\.[^.]+$/, "");
      userNotes = rawNotes || null;
      sourceUrl = rawSourceUrl || null;

      const cleanClient = block.clientId.replace(/[^a-zA-Z0-9_-]/g, "");
      const rel = path.posix.join(
        cleanClient,
        "references",
        `${crypto.randomBytes(6).toString("hex")}_${safeName}`
      );
      const abs = resolveSafeMediaPath(rel);
      const rootDir = resolveStorageRoot();
      if (!abs.startsWith(rootDir)) {
        throw new Error("Ruta de almacenamiento inválida");
      }
      await fsp.mkdir(path.dirname(abs), { recursive: true });
      await fsp.writeFile(abs, buf);
      savedAbsPath = abs;
      storagePath = rel;
    } else {
      const body = jsonCreateSchema.parse(await req.json());
      title = body.title;
      sourceUrl = body.sourceUrl || null;
      userNotes = body.userNotes || null;
      fileName = "brief-referencia.txt";
      mimeType = "text/plain";
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
    const analysis = apiKey
      ? await analyzeReferenceVideoWithGemini({
          absPath: savedAbsPath,
          mimeType,
          title,
          userNotes,
          sourceUrl,
          apiKey,
        })
      : {
          summary: `Referencia "${title}" guardada (${userNotes || "lista para guiar ritmo y estilo"}).`,
          pacingSummary: "Cortes dinámicos estilo Reels con hook inicial.",
          aspectRatio: "9:16",
          traits: [
            {
              id: "trait_cuts_1",
              category: "cuts" as const,
              label: "Cortes rápidos cada 1.0s",
              detail: "Secuencia ágil al ritmo de la música.",
              selected: true,
            },
            {
              id: "trait_typo_1",
              category: "typography" as const,
              label: "Titulares breves centrados",
              detail: "Subtítulos cortos en zona legible.",
              selected: true,
            },
            {
              id: "trait_zoom_1",
              category: "zoom" as const,
              label: "Micro zoom-in dinámico",
              detail: "Acercamiento progresivo en planos clave.",
              selected: true,
            },
          ],
          sceneStructure: [
            { startSec: 0, endSec: 2, role: "hook", note: "Apertura visual directa" },
            { startSec: 2, endSec: 7, role: "showcase", note: "Planos detalle" },
          ],
        };

    const selectedIds = analysis.traits.map((t) => t.id);

    const created = await prisma.clientReferenceVideo.create({
      data: {
        clientId: block.clientId,
        contentBlockId: block.id,
        title,
        fileName,
        mimeType,
        sizeBytes,
        storagePath,
        sourceUrl,
        userNotes,
        analysisJson: JSON.stringify(analysis),
        selectedTraitsJson: JSON.stringify(selectedIds),
        isActive: true,
        uploadedBy: access.actorName || "Studio",
      },
    });

    return NextResponse.json({
      success: true,
      data: serializeReferenceVideoRecord(created),
    });
  } catch (error) {
    if (savedAbsPath) {
      await fsp.rm(savedAbsPath, { force: true }).catch(() => {});
    }
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "No se pudo guardar la referencia";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const { blockId } = await context.params;
    const body = patchSchema.parse(await req.json());

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      select: { id: true, clientId: true },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Bloque de contenido no encontrado" },
        { status: 404 }
      );
    }

    await resolveStudioAccess(req, block.clientId, "WRITE");

    const existing = await prisma.clientReferenceVideo.findFirst({
      where: { id: body.referenceId, clientId: block.clientId },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Vídeo de referencia no encontrado" },
        { status: 404 }
      );
    }

    const updated = await prisma.clientReferenceVideo.update({
      where: { id: existing.id },
      data: {
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.selectedTraitIds !== undefined
          ? { selectedTraitsJson: JSON.stringify(body.selectedTraitIds) }
          : {}),
        ...(body.userNotes !== undefined ? { userNotes: body.userNotes } : {}),
      },
    });

    return NextResponse.json({
      success: true,
      data: serializeReferenceVideoRecord(updated),
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "No se pudo actualizar la referencia";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const { blockId } = await context.params;
    const referenceId = req.nextUrl.searchParams.get("referenceId")?.trim();
    if (!referenceId) {
      return NextResponse.json(
        { success: false, error: "Falta referenceId" },
        { status: 400 }
      );
    }

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      select: { id: true, clientId: true },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Bloque de contenido no encontrado" },
        { status: 404 }
      );
    }

    await resolveStudioAccess(req, block.clientId, "WRITE");

    const existing = await prisma.clientReferenceVideo.findFirst({
      where: { id: referenceId, clientId: block.clientId },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Referencia no encontrada" },
        { status: 404 }
      );
    }

    await prisma.clientReferenceVideo.delete({
      where: { id: existing.id },
    });

    if (existing.storagePath) {
      const abs = resolveSafeMediaPath(existing.storagePath);
      await fsp.rm(abs, { force: true }).catch(() => {});
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "No se pudo eliminar la referencia";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
