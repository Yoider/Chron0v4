import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { resolveStudioAccess } from "@/lib/studio/studioAccess";
import { studioCompositionSchema } from "@/lib/studio/compositionTypes";
import { renderCompositionWithFfmpeg } from "@/lib/studio/ffmpegRenderer";
import { renderCompositionWithRemotion } from "@/lib/studio/remotionRenderer";

interface RouteContext {
  params: Promise<{ blockId: string }>;
}

const exportSchema = z.object({
  projectId: z.string().min(1),
  composition: studioCompositionSchema,
});

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { blockId } = await context.params;
    const body = exportSchema.parse(await req.json());

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      select: { id: true, clientId: true },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Carpeta no encontrada" },
        { status: 404 }
      );
    }

    const access = await resolveStudioAccess(req, block.clientId, "WRITE");

    // Save latest composition first
    await prisma.videoProject.updateMany({
      where: { id: body.projectId, contentBlockId: block.id },
      data: {
        title: body.composition.meta.title,
        aspectRatio: body.composition.meta.aspectRatio,
        compositionJson: JSON.stringify(body.composition),
      },
    });

    const brandboard = await prisma.clientBrandboard.findUnique({
      where: { clientId: block.clientId },
      select: { watermarkAssetId: true },
    });

    let result = await renderCompositionWithRemotion({
      clientId: block.clientId,
      blockId: block.id,
      projectId: body.projectId,
      actorName: access.actorName,
      composition: body.composition,
      watermarkAssetId: brandboard?.watermarkAssetId ?? null,
    });

    if (!result.ok) {
      const fallback = await renderCompositionWithFfmpeg({
        clientId: block.clientId,
        blockId: block.id,
        projectId: body.projectId,
        actorName: access.actorName,
        composition: body.composition,
      });
      if (fallback.ok) {
        result = fallback;
      }
    }

    if (!result.ok) {
      return NextResponse.json(
        {
          success: false,
          missingBinary: result.missingBinary ?? false,
          error: result.error || "No se pudo exportar el vídeo",
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        asset: result.asset,
        folderId: result.folderId,
      },
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "Error exportando MP4";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
