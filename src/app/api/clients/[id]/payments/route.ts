import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import { requireClientAccess } from "@/lib/clients/clientAccess";
import {
  createClientPayment,
  deleteClientPayment,
  updateClientPayment,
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
    const payment = await createClientPayment(
      clientId,
      body as Parameters<typeof createClientPayment>[1]
    );
    return NextResponse.json({ success: true, payment }, { status: 201 });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos de cobro",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/clients/[id]/payments error:", error);
    return NextResponse.json(
      { success: false, error: "Error creando cobro" },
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
    const payment = await updateClientPayment(
      clientId,
      body as Parameters<typeof updateClientPayment>[1]
    );
    return NextResponse.json({ success: true, payment });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos de cobro",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/clients/[id]/payments error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Error actualizando cobro",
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
    const paymentId = searchParams.get("paymentId");
    if (!paymentId) {
      return NextResponse.json(
        { success: false, error: "Falta paymentId" },
        { status: 400 }
      );
    }
    await deleteClientPayment(clientId, paymentId);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    console.error("DELETE /api/clients/[id]/payments error:", error);
    return NextResponse.json(
      { success: false, error: "Error eliminando cobro" },
      { status: 500 }
    );
  }
}
