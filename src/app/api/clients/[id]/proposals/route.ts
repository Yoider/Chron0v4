import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import { requireClientAccess } from "@/lib/clients/clientAccess";
import {
  createClientProposal,
  deleteClientProposal,
  updateClientProposal,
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
    const proposal = await createClientProposal(
      clientId,
      body as Parameters<typeof createClientProposal>[1]
    );
    return NextResponse.json({ success: true, proposal }, { status: 201 });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos de propuesta",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/clients/[id]/proposals error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Error creando propuesta",
      },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id: clientId } = await context.params;
    await requireClientAccess(user, clientId, "WRITE");

    const body: unknown = await req.json();
    const proposal = await updateClientProposal(
      clientId,
      body as Parameters<typeof updateClientProposal>[1]
    );
    return NextResponse.json({ success: true, proposal });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos de propuesta",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/clients/[id]/proposals error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Error actualizando propuesta",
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
    const proposalId = searchParams.get("proposalId");
    if (!proposalId) {
      return NextResponse.json(
        { success: false, error: "Falta proposalId" },
        { status: 400 }
      );
    }
    await deleteClientProposal(clientId, proposalId);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error("DELETE /api/clients/[id]/proposals error:", error);
    return NextResponse.json(
      { success: false, error: "Error eliminando propuesta" },
      { status: 500 }
    );
  }
}
