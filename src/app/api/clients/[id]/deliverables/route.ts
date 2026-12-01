import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import { requireClientAccess } from "@/lib/clients/clientAccess";
import {
  createClientDeliverable,
  deleteClientDeliverable,
  updateClientDeliverable,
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
    const deliverable = await createClientDeliverable(
      clientId,
      body as Parameters<typeof createClientDeliverable>[1]
    );
    return NextResponse.json({ success: true, deliverable }, { status: 201 });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos de entregable",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/clients/[id]/deliverables error:", error);
    return NextResponse.json(
      { success: false, error: "Error creando entregable" },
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
    const deliverable = await updateClientDeliverable(
      clientId,
      body as Parameters<typeof updateClientDeliverable>[1]
    );
    return NextResponse.json({ success: true, deliverable });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos de entregable",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/clients/[id]/deliverables error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Error actualizando entregable",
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
    const deliverableId = searchParams.get("deliverableId");
    if (!deliverableId) {
      return NextResponse.json(
        { success: false, error: "Falta deliverableId" },
        { status: 400 }
      );
    }
    await deleteClientDeliverable(clientId, deliverableId);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error("DELETE /api/clients/[id]/deliverables error:", error);
    return NextResponse.json(
      { success: false, error: "Error eliminando entregable" },
      { status: 500 }
    );
  }
}
