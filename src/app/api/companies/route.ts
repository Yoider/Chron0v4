import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import {
  createCompanyWithInitialData,
  getCompanyDetail,
  listCompanies,
} from "@/lib/companies/companyService";
import type { LeadStatus, LeadTier } from "@/types";

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const tier = (searchParams.get("tier") as LeadTier | null) || undefined;
    const status = (searchParams.get("status") as LeadStatus | null) || undefined;
    const q = searchParams.get("q") || undefined;

    const companies = await listCompanies({ tier, status, q, userId: user.id });
    return NextResponse.json({ success: true, companies });
  } catch (error) {
    console.error("GET /api/companies error:", error);
    return NextResponse.json(
      { success: false, error: "Error cargando empresas" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body: unknown = await req.json();
    const created = await createCompanyWithInitialData(
      body as Parameters<typeof createCompanyWithInitialData>[0]
    );
    const company = await getCompanyDetail(created.id);

    return NextResponse.json({ success: true, company }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos al crear empresa",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/companies error:", error);
    return NextResponse.json(
      { success: false, error: "Error creando empresa" },
      { status: 500 }
    );
  }
}
