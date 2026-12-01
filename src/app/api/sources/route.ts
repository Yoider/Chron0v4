import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import {
  deleteWebSource,
  listWebSources,
  upsertWebSource,
} from "@/lib/sources/sourceService";

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q") || undefined;
    const companyId = searchParams.get("companyId") || undefined;
    const clientId = searchParams.get("clientId") || undefined;
    const sessionId = searchParams.get("sessionId") || undefined;
    const tag = searchParams.get("tag") || undefined;

    const sources = await listWebSources({
      q,
      companyId,
      clientId,
      sessionId,
      tag,
      userId: user.id,
    });
    return NextResponse.json({ success: true, sources });
  } catch (error) {
    console.error("GET /api/sources error:", error);
    return NextResponse.json(
      { success: false, error: "Error cargando fuentes web" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body: unknown = await req.json();
    const source = await upsertWebSource(
      body as Parameters<typeof upsertWebSource>[0]
    );
    return NextResponse.json({ success: true, source }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos de fuente web",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/sources error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Error guardando fuente web",
      },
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
    await deleteWebSource(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/sources error:", error);
    return NextResponse.json(
      { success: false, error: "Error eliminando fuente web" },
      { status: 500 }
    );
  }
}
