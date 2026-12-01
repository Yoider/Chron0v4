import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  deleteCompany,
  getCompanyDetail,
  updateCompany,
} from "@/lib/companies/companyService";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_req: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const company = await getCompanyDetail(id);
    if (!company) {
      return NextResponse.json(
        { success: false, error: "Empresa no encontrada" },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true, company });
  } catch (error) {
    console.error("GET /api/companies/[id] error:", error);
    return NextResponse.json(
      { success: false, error: "Error cargando detalle de empresa" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body: unknown = await req.json();
    await updateCompany(id, body as Parameters<typeof updateCompany>[1]);
    const company = await getCompanyDetail(id);

    return NextResponse.json({ success: true, company });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos al actualizar",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/companies/[id] error:", error);
    return NextResponse.json(
      { success: false, error: "Error actualizando empresa" },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    await deleteCompany(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/companies/[id] error:", error);
    return NextResponse.json(
      { success: false, error: "Error eliminando empresa" },
      { status: 500 }
    );
  }
}
