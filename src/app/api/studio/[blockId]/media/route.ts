import { NextRequest, NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import { resolveStudioAccess } from "@/lib/studio/studioAccess";
import {
  createContentFolder,
  deleteContentFolder,
  moveContentAssetsBatch,
  permanentlyDeleteAssets,
  purgeExpiredTrashedAssets,
  restoreContentAssets,
  serializeAsset,
  serializeBlock,
  trashContentAssets,
  updateContentFolder,
} from "@/lib/clients/contentService";

interface RouteContext {
  params: Promise<{ blockId: string }>;
}

const mediaActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_folder"),
    name: z.string().trim().min(1).max(80),
    parentId: z.string().nullable().optional(),
  }),
  z.object({
    action: z.literal("rename_folder"),
    folderId: z.string().min(1),
    name: z.string().trim().min(1).max(80),
  }),
  z.object({
    action: z.literal("delete_folder"),
    folderId: z.string().min(1),
  }),
  z.object({
    action: z.literal("move_assets"),
    assetIds: z.array(z.string().min(1)).min(1),
    folderId: z.string().nullable(),
  }),
  z.object({
    action: z.literal("trash_assets"),
    assetIds: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    action: z.literal("restore_assets"),
    assetIds: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    action: z.literal("empty_trash"),
    assetIds: z.array(z.string().min(1)).optional(),
  }),
]);

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { blockId } = await context.params;
    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      select: { id: true, clientId: true },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Carpeta de contenido no encontrada" },
        { status: 404 }
      );
    }

    const access = await resolveStudioAccess(req, block.clientId, "WRITE");
    const body = mediaActionSchema.parse(await req.json());

    let affectedCount = 0;
    let message = "Operación completada";

    switch (body.action) {
      case "create_folder": {
        const created = await createContentFolder({
          clientId: block.clientId,
          blockId: block.id,
          rawInput: {
            name: body.name,
            parentId: body.parentId ?? null,
          },
          actorName: access.actorName,
        });
        affectedCount = 1;
        message = `Subcarpeta "${created.name}" creada.`;
        break;
      }
      case "rename_folder": {
        const updated = await updateContentFolder({
          clientId: block.clientId,
          blockId: block.id,
          rawInput: {
            id: body.folderId,
            name: body.name,
          },
        });
        affectedCount = 1;
        message = `Subcarpeta renombrada a "${updated.name}".`;
        break;
      }
      case "delete_folder": {
        await deleteContentFolder(block.clientId, block.id, body.folderId);
        affectedCount = 1;
        message = "Subcarpeta eliminada (sus archivos subieron a la carpeta superior).";
        break;
      }
      case "move_assets": {
        affectedCount = await moveContentAssetsBatch(
          block.clientId,
          block.id,
          body.assetIds,
          body.folderId
        );
        message = `${affectedCount} archivo(s) movido(s).`;
        break;
      }
      case "trash_assets": {
        affectedCount = await trashContentAssets(
          block.clientId,
          block.id,
          body.assetIds
        );
        message = `${affectedCount} archivo(s) movido(s) a la Papelera (recuperables 7 días).`;
        break;
      }
      case "restore_assets": {
        affectedCount = await restoreContentAssets(
          block.clientId,
          block.id,
          body.assetIds
        );
        message = `${affectedCount} archivo(s) restaurado(s).`;
        break;
      }
      case "empty_trash": {
        affectedCount = await permanentlyDeleteAssets(
          block.clientId,
          block.id,
          body.assetIds
        );
        message = `${affectedCount} archivo(s) eliminado(s) permanentemente.`;
        break;
      }
    }

    try {
      await purgeExpiredTrashedAssets(block.clientId, block.id);
    } catch {
      // ignore non-fatal auto-purge errors
    }

    const refreshed = await prisma.contentBlock.findUniqueOrThrow({
      where: { id: block.id },
      include: {
        folders: { orderBy: [{ name: "asc" }, { createdAt: "asc" }] },
        assets: { orderBy: { createdAt: "desc" } },
      },
    });

    const serialized = serializeBlock(refreshed);
    const trashedAssets = refreshed.assets
      .filter((a) => Boolean(a.trashedAt))
      .map(serializeAsset);

    return NextResponse.json({
      success: true,
      data: {
        message,
        affectedCount,
        folders: serialized.folders ?? [],
        assets: serialized.assets,
        trashedAssets,
      },
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message ?? "Datos inválidos" },
        { status: 400 }
      );
    }
    const msg =
      error instanceof Error ? error.message : "Error gestionando archivos";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
