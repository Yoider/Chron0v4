import { NextRequest, NextResponse, connection } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { resolveStudioAccess } from "@/lib/studio/studioAccess";
import {
  purgeExpiredTrashedAssets,
  serializeAsset,
  serializeBlock,
} from "@/lib/clients/contentService";
import {
  createDefaultComposition,
  normalizeStudioComposition,
  studioCompositionSchema,
  type StudioBrandboardDto,
} from "@/lib/studio/compositionTypes";
import { checkFfmpegAvailable } from "@/lib/studio/ffmpegRenderer";

interface RouteContext {
  params: Promise<{ blockId: string }>;
}

const patchStudioSchema = z.object({
  projectId: z.string().optional(),
  title: z.string().trim().min(1).max(160).optional(),
  aspectRatio: z.enum(["9:16", "16:9", "1:1"]).optional(),
  composition: studioCompositionSchema.optional(),
  brandboard: z
    .object({
      primaryColor: z.string().optional(),
      accentColor: z.string().optional(),
      tertiaryColor: z.string().optional(),
      fontFamily: z.string().optional(),
      captionStyleJson: z.string().optional(),
      defaultFilter: z.string().optional(),
      pacingPreset: z.string().optional(),
      watermarkAssetId: z.string().nullable().optional(),
      stylePrompt: z.string().nullable().optional(),
    })
    .optional(),
});

function defaultBrandboardForClient(clientId: string): StudioBrandboardDto {
  return {
    clientId,
    primaryColor: "#1b082d",
    accentColor: "#d7bdec",
    tertiaryColor: "#d1c5b6",
    fontFamily: "Silkscreen",
    captionStyleJson: JSON.stringify({ preset: "dark-fantasy-lilac" }),
    defaultFilter: "dark-fantasy",
    pacingPreset: "reels-fast",
    watermarkAssetId: null,
    stylePrompt:
      "Edición ágil estilo Reels con tonos Dark-Fantasy sobrios, cortes dinámicos y subtítulos legibles.",
  };
}

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    await connection();
    const { blockId } = await context.params;

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      include: {
        client: { select: { id: true, name: true, businessType: true } },
        folders: { orderBy: [{ name: "asc" }, { createdAt: "asc" }] },
        assets: { orderBy: { createdAt: "desc" } },
        _count: { select: { assets: true, deliverables: true } },
      },
    });

    if (!block) {
      return NextResponse.json(
        { success: false, error: "Carpeta de contenido no encontrada" },
        { status: 404 }
      );
    }

    const access = await resolveStudioAccess(req, block.clientId, "READ");

    let refreshedBlock = block;
    try {
      const purged = await purgeExpiredTrashedAssets(block.clientId, block.id);
      if (purged > 0) {
        const reloaded = await prisma.contentBlock.findUnique({
          where: { id: blockId },
          include: {
            client: { select: { id: true, name: true, businessType: true } },
            folders: { orderBy: [{ name: "asc" }, { createdAt: "asc" }] },
            assets: { orderBy: { createdAt: "desc" } },
            _count: { select: { assets: true, deliverables: true } },
          },
        });
        if (reloaded) refreshedBlock = reloaded;
      }
    } catch {
      // ignore non-fatal purge check
    }

    const dbBrandboard = await prisma.clientBrandboard.findUnique({
      where: { clientId: refreshedBlock.clientId },
    });
    const brandboard: StudioBrandboardDto = dbBrandboard
      ? {
          id: dbBrandboard.id,
          clientId: dbBrandboard.clientId,
          primaryColor: dbBrandboard.primaryColor,
          accentColor: dbBrandboard.accentColor,
          tertiaryColor: dbBrandboard.tertiaryColor,
          fontFamily: dbBrandboard.fontFamily,
          captionStyleJson: dbBrandboard.captionStyleJson,
          defaultFilter: dbBrandboard.defaultFilter,
          pacingPreset: dbBrandboard.pacingPreset,
          watermarkAssetId: dbBrandboard.watermarkAssetId,
          stylePrompt: dbBrandboard.stylePrompt,
        }
      : defaultBrandboardForClient(refreshedBlock.clientId);

    const serializedBlock = serializeBlock(refreshedBlock);
    const trashedAssets = refreshedBlock.assets
      .filter((a) => Boolean(a.trashedAt))
      .map(serializeAsset);

    let project = await prisma.videoProject.findFirst({
      where: { contentBlockId: block.id, clientId: block.clientId },
      orderBy: { updatedAt: "desc" },
    });

    if (!project) {
      const initialComp = createDefaultComposition(
        `${block.title} · ${block.client.name}`,
        serializedBlock.assets,
        brandboard
      );
      project = await prisma.videoProject.create({
        data: {
          contentBlockId: block.id,
          clientId: block.clientId,
          title: initialComp.meta.title,
          aspectRatio: initialComp.meta.aspectRatio,
          fps: initialComp.meta.fps,
          compositionJson: JSON.stringify(initialComp),
          createdBy: access.actorName,
        },
      });
    }

    let parsedComposition = normalizeStudioComposition(
      createDefaultComposition(
        project.title,
        serializedBlock.assets,
        brandboard
      )
    );
    try {
      const candidate = studioCompositionSchema.safeParse(
        JSON.parse(project.compositionJson)
      );
      if (candidate.success) {
        parsedComposition = normalizeStudioComposition(candidate.data);
      }
    } catch {
      // fallback to default composition
    }

    const exportsFolder = block.folders.find((f) => f.name === "Exports");
    const exportedAssets = serializedBlock.assets.filter(
      (a) =>
        a.mediaKind === "VIDEO" &&
        (exportsFolder ? a.folderId === exportsFolder.id : false)
    );

    const ffmpegAvailable = await checkFfmpegAvailable();

    return NextResponse.json({
      success: true,
      data: {
        client: block.client,
        block: serializedBlock,
        project: {
          id: project.id,
          title: project.title,
          aspectRatio: project.aspectRatio,
          fps: project.fps,
          lastExportAssetId: project.lastExportAssetId,
          updatedAt: project.updatedAt.toISOString(),
        },
        composition: parsedComposition,
        brandboard,
        exportedAssets,
        trashedAssets,
        ffmpegAvailable,
      },
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "No se pudo abrir el Studio";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const { blockId } = await context.params;

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      select: { id: true, clientId: true, title: true },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Carpeta no encontrada" },
        { status: 404 }
      );
    }

    await resolveStudioAccess(req, block.clientId, "WRITE");
    const body = patchStudioSchema.parse(await req.json());

    let updatedProject = null;
    if (body.composition || body.title || body.aspectRatio) {
      const existing = body.projectId
        ? await prisma.videoProject.findFirst({
            where: { id: body.projectId, contentBlockId: block.id },
          })
        : await prisma.videoProject.findFirst({
            where: { contentBlockId: block.id },
            orderBy: { updatedAt: "desc" },
          });

      if (existing) {
        updatedProject = await prisma.videoProject.update({
          where: { id: existing.id },
          data: {
            ...(body.title !== undefined
              ? { title: body.title }
              : body.composition?.meta.title
                ? { title: body.composition.meta.title }
                : {}),
            ...(body.aspectRatio !== undefined
              ? { aspectRatio: body.aspectRatio }
              : body.composition?.meta.aspectRatio
                ? { aspectRatio: body.composition.meta.aspectRatio }
                : {}),
            ...(body.composition !== undefined
              ? { compositionJson: JSON.stringify(body.composition) }
              : {}),
          },
        });
      }
    }

    let updatedBrandboard = null;
    if (body.brandboard) {
      const b = body.brandboard;
      updatedBrandboard = await prisma.clientBrandboard.upsert({
        where: { clientId: block.clientId },
        create: {
          clientId: block.clientId,
          primaryColor: b.primaryColor ?? "#1b082d",
          accentColor: b.accentColor ?? "#d7bdec",
          tertiaryColor: b.tertiaryColor ?? "#d1c5b6",
          fontFamily: b.fontFamily ?? "Silkscreen",
          captionStyleJson:
            b.captionStyleJson ?? JSON.stringify({ preset: "dark-fantasy-lilac" }),
          defaultFilter: b.defaultFilter ?? "dark-fantasy",
          pacingPreset: b.pacingPreset ?? "reels-fast",
          watermarkAssetId: b.watermarkAssetId ?? null,
          stylePrompt: b.stylePrompt ?? null,
        },
        update: {
          ...(b.primaryColor !== undefined ? { primaryColor: b.primaryColor } : {}),
          ...(b.accentColor !== undefined ? { accentColor: b.accentColor } : {}),
          ...(b.tertiaryColor !== undefined ? { tertiaryColor: b.tertiaryColor } : {}),
          ...(b.fontFamily !== undefined ? { fontFamily: b.fontFamily } : {}),
          ...(b.captionStyleJson !== undefined
            ? { captionStyleJson: b.captionStyleJson }
            : {}),
          ...(b.defaultFilter !== undefined ? { defaultFilter: b.defaultFilter } : {}),
          ...(b.pacingPreset !== undefined ? { pacingPreset: b.pacingPreset } : {}),
          ...(b.watermarkAssetId !== undefined
            ? { watermarkAssetId: b.watermarkAssetId }
            : {}),
          ...(b.stylePrompt !== undefined ? { stylePrompt: b.stylePrompt } : {}),
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        project: updatedProject
          ? {
              id: updatedProject.id,
              title: updatedProject.title,
              aspectRatio: updatedProject.aspectRatio,
              updatedAt: updatedProject.updatedAt.toISOString(),
            }
          : null,
        brandboard: updatedBrandboard,
      },
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "Error al guardar el Studio";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
