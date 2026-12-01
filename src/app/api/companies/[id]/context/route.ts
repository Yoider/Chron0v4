import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  createContextNode,
  deleteContextNode,
  updateContextNode,
} from "@/lib/companies/companyService";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const { id: companyId } = await context.params;
    const body: unknown = await req.json();
    const node = await createContextNode(
      companyId,
      body as Parameters<typeof createContextNode>[1]
    );
    return NextResponse.json({ success: true, node }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos del nodo temporal",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/companies/[id]/context error:", error);
    return NextResponse.json(
      { success: false, error: "Error creando nodo en el árbol temporal" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const { id: companyId } = await context.params;
    const body: unknown = await req.json();
    const node = await updateContextNode(
      companyId,
      body as Parameters<typeof updateContextNode>[1]
    );
    return NextResponse.json({ success: true, node });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos al actualizar nodo",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/companies/[id]/context error:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Error actualizando nodo temporal",
      },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  try {
    const { id: companyId } = await context.params;
    const { searchParams } = new URL(req.url);
    const nodeId = searchParams.get("nodeId");
    if (!nodeId) {
      return NextResponse.json(
        { success: false, error: "Falta el parámetro nodeId" },
        { status: 400 }
      );
    }
    await deleteContextNode(companyId, nodeId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/companies/[id]/context error:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Error eliminando nodo temporal",
      },
      { status: 400 }
    );
  }
}
