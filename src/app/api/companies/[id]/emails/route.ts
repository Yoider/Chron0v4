import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import { saveCompanyEmailDraft } from "@/lib/companies/companyService";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_req: Request, context: RouteContext) {
  try {
    const { id: companyId } = await context.params;
    const emails = await prisma.companyEmail.findMany({
      where: { companyId },
      include: {
        contact: {
          select: { id: true, name: true, role: true, email: true },
        },
      },
      orderBy: [{ sentAt: "asc" }, { createdAt: "asc" }],
    });
    return NextResponse.json({ success: true, emails });
  } catch (error) {
    console.error("GET /api/companies/[id]/emails error:", error);
    return NextResponse.json(
      { success: false, error: "Error cargando historial de correos" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const { id: companyId } = await context.params;
    const body: unknown = await req.json();
    const email = await saveCompanyEmailDraft(
      companyId,
      body as Parameters<typeof saveCompanyEmailDraft>[1]
    );
    return NextResponse.json({ success: true, email }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos de borrador",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/companies/[id]/emails error:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Error guardando borrador",
      },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const { id: companyId } = await context.params;
    const body: unknown = await req.json();
    const email = await saveCompanyEmailDraft(
      companyId,
      body as Parameters<typeof saveCompanyEmailDraft>[1]
    );
    return NextResponse.json({ success: true, email });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos de borrador",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/companies/[id]/emails error:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Error actualizando borrador",
      },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  try {
    const { id: companyId } = await context.params;
    const { searchParams } = new URL(req.url);
    const emailId = searchParams.get("emailId");
    if (!emailId) {
      return NextResponse.json(
        { success: false, error: "Falta emailId" },
        { status: 400 }
      );
    }

    const existing = await prisma.companyEmail.findFirst({
      where: { id: emailId, companyId, direction: "DRAFT" },
    });
    if (!existing) {
      return NextResponse.json(
        {
          success: false,
          error: "Solo se pueden descartar borradores existentes de esta empresa.",
        },
        { status: 404 }
      );
    }

    await prisma.companyEmail.delete({ where: { id: existing.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/companies/[id]/emails error:", error);
    return NextResponse.json(
      { success: false, error: "Error eliminando borrador" },
      { status: 500 }
    );
  }
}
