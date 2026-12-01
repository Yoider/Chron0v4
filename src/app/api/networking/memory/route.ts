import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth/requireAuth";
import { ensureMemorySeeded } from "@/lib/ai/memorySeed";
import {
  slugifyMemoryKey,
  upsertMemoryFactSchema,
} from "@/lib/networking/validation";

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    await ensureMemorySeeded();
    const facts = await prisma.memoryFact.findMany({
      where: { isActive: true, userId: user.id },
      orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
    });
    return NextResponse.json({ success: true, facts });
  } catch (error) {
    console.error("GET /api/networking/memory error:", error);
    return NextResponse.json(
      { success: false, error: "Error al obtener memoria persistente" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    await ensureMemorySeeded();
    const body: unknown = await req.json();
    const parsed = upsertMemoryFactSchema.parse(body);
    const resolvedKey =
      parsed.key ?? slugifyMemoryKey(parsed.title, parsed.category);

    const fact = await prisma.memoryFact.upsert({
      where: { key: resolvedKey },
      update: {
        category: parsed.category,
        title: parsed.title,
        content: parsed.content,
        importance: parsed.importance,
        isActive: true,
        source: "MANUAL",
      },
      create: {
        userId: user.id,
        key: resolvedKey,
        category: parsed.category,
        title: parsed.title,
        content: parsed.content,
        importance: parsed.importance,
        isActive: true,
        source: "MANUAL",
      },
    });

    return NextResponse.json({ success: true, fact }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos para memoria",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/networking/memory error:", error);
    return NextResponse.json(
      { success: false, error: "Error al guardar recuerdo en memoria" },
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
        { success: false, error: "Falta el ID del recuerdo" },
        { status: 400 }
      );
    }

    await prisma.memoryFact.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/networking/memory error:", error);
    return NextResponse.json(
      { success: false, error: "Error al eliminar recuerdo" },
      { status: 500 }
    );
  }
}
