import { NextRequest, NextResponse, connection } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import { requireClientAccess } from "@/lib/clients/clientAccess";
import {
  listContentBlocks,
  createContentBlock,
  updateContentBlock,
  deleteContentBlock,
} from "@/lib/clients/contentService";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function handleError(error: unknown, fallback: string) {
  if (error instanceof NextResponse) return error;
  if (error instanceof ZodError) {
    return NextResponse.json(
      { success: false, error: error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 }
    );
  }
  const message = error instanceof Error ? error.message : fallback;
  return NextResponse.json({ success: false, error: message }, { status: 500 });
}

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    await connection();
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "READ");
    const month = req.nextUrl.searchParams.get("month");
    const blocks = await listContentBlocks(id, month);
    return NextResponse.json({ success: true, data: blocks });
  } catch (error) {
    return handleError(error, "No se pudieron cargar los bloques de contenido");
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "WRITE");
    const body = (await req.json()) as Record<string, unknown>;
    const block = await createContentBlock(id, {
      ...body,
      createdBy:
        typeof body?.createdBy === "string" && body.createdBy.trim()
          ? body.createdBy
          : user.name,
    });
    return NextResponse.json({ success: true, data: block }, { status: 201 });
  } catch (error) {
    return handleError(error, "No se pudo crear el bloque de contenido");
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "WRITE");
    const body = await req.json();
    const block = await updateContentBlock(id, body);
    return NextResponse.json({ success: true, data: block });
  } catch (error) {
    return handleError(error, "No se pudo actualizar el bloque de contenido");
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "WRITE");
    const blockId = req.nextUrl.searchParams.get("blockId");
    if (!blockId) {
      return NextResponse.json(
        { success: false, error: "Falta el parámetro blockId" },
        { status: 400 }
      );
    }
    await deleteContentBlock(id, blockId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleError(error, "No se pudo eliminar el bloque de contenido");
  }
}
