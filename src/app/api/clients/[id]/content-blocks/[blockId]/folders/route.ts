import { NextRequest, NextResponse, connection } from "next/server";
import { requireAuth } from "@/lib/auth/requireAuth";
import { requireClientAccess } from "@/lib/clients/clientAccess";
import {
  createContentFolder,
  deleteContentFolder,
  listFoldersForBlock,
  updateContentFolder,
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

    const folders = await listFoldersForBlock(id, blockId);
    return NextResponse.json({ success: true, data: folders });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const message =
      error instanceof Error ? error.message : "No se pudieron cargar las subcarpetas";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id, blockId } = await context.params;
    await requireClientAccess(user, id, "WRITE");

    const body = await req.json();
    const created = await createContentFolder({
      clientId: id,
      blockId,
      rawInput: body,
      actorName: user.name,
    });
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const message =
      error instanceof Error ? error.message : "No se pudo crear la subcarpeta";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id, blockId } = await context.params;
    await requireClientAccess(user, id, "WRITE");

    const body = await req.json();
    const updated = await updateContentFolder({
      clientId: id,
      blockId,
      rawInput: body,
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const message =
      error instanceof Error ? error.message : "No se pudo actualizar la subcarpeta";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id, blockId } = await context.params;
    await requireClientAccess(user, id, "WRITE");

    const folderId = req.nextUrl.searchParams.get("folderId");
    if (!folderId) {
      return NextResponse.json(
        { success: false, error: "Falta el parámetro folderId" },
        { status: 400 }
      );
    }

    await deleteContentFolder(id, blockId, folderId);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const message =
      error instanceof Error ? error.message : "No se pudo eliminar la subcarpeta";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
