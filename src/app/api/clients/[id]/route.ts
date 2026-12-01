import { NextResponse, connection } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import { requireClientAccess } from "@/lib/clients/clientAccess";
import {
  deleteClient,
  getClientDetail,
  updateClient,
} from "@/lib/clients/clientService";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(req: Request, context: RouteContext) {
  await connection();
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "READ");

    const client = await getClientDetail(id, user);
    if (!client) {
      return NextResponse.json(
        { success: false, error: "Cliente no encontrado" },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true, client });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error("GET /api/clients/[id] error:", error);
    return NextResponse.json(
      { success: false, error: "Error cargando ficha del cliente" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "WRITE");

    const body: unknown = await req.json();
    await updateClient(id, body as Parameters<typeof updateClient>[1]);
    const client = await getClientDetail(id, user);
    return NextResponse.json({ success: true, client });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos al actualizar cliente",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/clients/[id] error:", error);
    return NextResponse.json(
      { success: false, error: "Error actualizando cliente" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "OWNER");

    await deleteClient(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error("DELETE /api/clients/[id] error:", error);
    return NextResponse.json(
      { success: false, error: "Error eliminando cliente" },
      { status: 500 }
    );
  }
}
