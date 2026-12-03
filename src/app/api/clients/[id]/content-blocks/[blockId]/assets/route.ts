import { NextRequest, NextResponse, connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth/requireAuth";
import { requireClientAccess } from "@/lib/clients/clientAccess";
import {
  uploadAssetsToBlock,
  deleteContentAsset,
  moveContentAssetToFolder,
  serializeBlock,
} from "@/lib/clients/contentService";

interface RouteContext {
  params: Promise<{ id: string; blockId: string }>;
}

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    await connection();
    const user = await requireAuth(req);
    const { id, blockId } = await context.params;
    await requireClientAccess(user, id, "READ");

    const block = await prisma.contentBlock.findFirst({
      where: { id: blockId, clientId: id },
      include: {
        folders: { orderBy: [{ name: "asc" }, { createdAt: "asc" }] },
        assets: { orderBy: { createdAt: "desc" } },
        _count: { select: { assets: true, deliverables: true } },
      },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Bloque de contenido no encontrado" },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true, data: serializeBlock(block) });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const message =
      error instanceof Error ? error.message : "No se pudieron cargar los archivos";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id, blockId } = await context.params;
    await requireClientAccess(user, id, "WRITE");

    const formData = await req.formData();
    const rawFiles = formData
      .getAll("files")
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);

    if (rawFiles.length === 0) {
      return NextResponse.json(
        { success: false, error: "No se recibieron archivos válidos" },
        { status: 400 }
      );
    }

    const captionRaw = formData.get("caption");
    const caption =
      typeof captionRaw === "string" && captionRaw.trim()
        ? captionRaw.trim().slice(0, 300)
        : null;

    const folderIdRaw = formData.get("folderId");
    const folderId =
      typeof folderIdRaw === "string" && folderIdRaw.trim()
        ? folderIdRaw.trim()
        : null;

    const prepared = await Promise.all(
      rawFiles.map(async (file) => ({
        name: file.name,
        type: file.type,
        buffer: Buffer.from(await file.arrayBuffer()),
      }))
    );

    const created = await uploadAssetsToBlock({
      clientId: id,
      blockId,
      uploadedBy: user.name,
      files: prepared,
      caption,
      folderId,
    });

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const message =
      error instanceof Error ? error.message : "No se pudieron subir los archivos";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id, blockId } = await context.params;
    await requireClientAccess(user, id, "WRITE");

    const body = await req.json();
    const updated = await moveContentAssetToFolder({
      clientId: id,
      blockId,
      rawInput: body,
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const message =
      error instanceof Error ? error.message : "No se pudo mover el archivo";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "WRITE");

    const assetId = req.nextUrl.searchParams.get("assetId");
    if (!assetId) {
      return NextResponse.json(
        { success: false, error: "Falta el parámetro assetId" },
        { status: 400 }
      );
    }
    await deleteContentAsset(id, assetId);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const message =
      error instanceof Error ? error.message : "No se pudo eliminar el archivo";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
