import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ensureMemorySeeded } from "@/lib/ai/memorySeed";
import {
  createLead,
  deleteLead,
  getLeadsSummary,
  listLeads,
  updateLead,
} from "@/lib/networking/leadService";
import {
  createLeadSchema,
  leadStatusSchema,
  leadTierSchema,
  updateLeadSchema,
} from "@/lib/networking/validation";

export async function GET(req: Request) {
  try {
    await ensureMemorySeeded();
    const { searchParams } = new URL(req.url);
    const tierParam = searchParams.get("tier");
    const statusParam = searchParams.get("status");
    const q = searchParams.get("q") || undefined;

    const tierResult = tierParam ? leadTierSchema.safeParse(tierParam) : null;
    const statusResult = statusParam
      ? leadStatusSchema.safeParse(statusParam)
      : null;

    if (tierResult && !tierResult.success) {
      return NextResponse.json(
        { success: false, error: "Parámetro tier inválido" },
        { status: 400 }
      );
    }
    if (statusResult && !statusResult.success) {
      return NextResponse.json(
        { success: false, error: "Parámetro status inválido" },
        { status: 400 }
      );
    }

    const [leads, summary] = await Promise.all([
      listLeads({
        tier: tierResult?.data,
        status: statusResult?.data,
        q,
      }),
      getLeadsSummary(),
    ]);

    return NextResponse.json({ success: true, leads, summary });
  } catch (error) {
    console.error("GET /api/networking/leads error:", error);
    return NextResponse.json(
      { success: false, error: "Error al obtener contactos de networking" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    await ensureMemorySeeded();
    const body: unknown = await req.json();
    const parsed = createLeadSchema.parse(body);
    const lead = await createLead(parsed);
    const summary = await getLeadsSummary();
    return NextResponse.json({ success: true, lead, summary }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos al crear contacto",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/networking/leads error:", error);
    return NextResponse.json(
      { success: false, error: "Error al crear contacto" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body: unknown = await req.json();
    const parsed = updateLeadSchema.parse(body);
    const lead = await updateLead(parsed);
    const summary = await getLeadsSummary();
    return NextResponse.json({ success: true, lead, summary });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos al actualizar contacto",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/networking/leads error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Error al actualizar contacto",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Falta el ID del contacto" },
        { status: 400 }
      );
    }

    await deleteLead(id);
    const summary = await getLeadsSummary();
    return NextResponse.json({ success: true, summary });
  } catch (error) {
    console.error("DELETE /api/networking/leads error:", error);
    return NextResponse.json(
      { success: false, error: "Error al eliminar contacto" },
      { status: 500 }
    );
  }
}
