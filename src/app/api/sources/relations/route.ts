import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { linkWebSources, unlinkWebSources } from "@/lib/sources/sourceService";

export async function POST(req: Request) {
  try {
    const body: unknown = await req.json();
    const relation = await linkWebSources(
      body as Parameters<typeof linkWebSources>[0]
    );
    return NextResponse.json({ success: true, relation }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos al enlazar fuentes",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/sources/relations error:", error);
    return NextResponse.json(
      { success: false, error: "Error creando relación entre fuentes" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Falta el parámetro id" },
        { status: 400 }
      );
    }
    await unlinkWebSources(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/sources/relations error:", error);
    return NextResponse.json(
      { success: false, error: "Error eliminando relación" },
      { status: 500 }
    );
  }
}
