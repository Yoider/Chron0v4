import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import { requireClientAccess } from "@/lib/clients/clientAccess";
import {
  createClientTimelineNode,
  deleteClientTimelineNode,
  updateClientTimelineNode,
} from "@/lib/clients/clientService";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id: clientId } = await context.params;
    await requireClientAccess(user, clientId, "WRITE");

    const body: unknown = await req.json();
    const node = await createClientTimelineNode(
      clientId,
      body as Parameters<typeof createClientTimelineNode>[1]
    );
    return NextResponse.json({ success: true, node }, { status: 201 });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos del hito",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/clients/[id]/context error:", error);
    return NextResponse.json(
      { success: false, error: "Error creando nodo en árbol temporal" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id: clientId } = await context.params;
    await requireClientAccess(user, clientId, "WRITE");

    const body: unknown = await req.json();
    const node = await updateClientTimelineNode(
      clientId,
      body as Parameters<typeof updateClientTimelineNode>[1]
    );
    return NextResponse.json({ success: true, node });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos del hito",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/clients/[id]/context error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Error actualizando hito",
      },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id: clientId } = await context.params;
    await requireClientAccess(user, clientId, "WRITE");

    const { searchParams } = new URL(req.url);
    const nodeId = searchParams.get("nodeId");
    if (!nodeId) {
      return NextResponse.json(
        { success: false, error: "Falta nodeId" },
        { status: 400 }
      );
    }
    await deleteClientTimelineNode(clientId, nodeId);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error("DELETE /api/clients/[id]/context error:", error);
    return NextResponse.json(
      { success: false, error: "Error eliminando hito" },
      { status: 500 }
    );
  }
}
