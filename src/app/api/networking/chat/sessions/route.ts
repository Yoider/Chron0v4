import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth/requireAuth";
import { ensureMemorySeeded } from "@/lib/ai/memorySeed";
import {
  createSessionSchema,
  updateSessionSchema,
} from "@/lib/networking/validation";

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    await ensureMemorySeeded();
    const { searchParams } = new URL(req.url);
    const companyId = searchParams.get("companyId");
    const clientId = searchParams.get("clientId");
    const sessions = await prisma.chatSession.findMany({
      where: companyId
        ? { userId: user.id, companyId }
        : clientId
        ? { userId: user.id, clientId }
        : { userId: user.id, companyId: null, clientId: null },
      orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
      include: {
        _count: {
          select: { messages: true },
        },
      },
    });
    return NextResponse.json({ success: true, sessions });
  } catch (error) {
    console.error("GET /api/networking/chat/sessions error:", error);
    return NextResponse.json(
      { success: false, error: "Error al cargar sesiones de chat" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    await ensureMemorySeeded();
    const body: unknown = await req.json();
    const parsed = createSessionSchema.parse(body);

    const welcomeContent = parsed.clientId
      ? "Chat contextual de cliente iniciado con **CHRON-BIZ** (Dept. Clientes). Tengo acceso a sus propuestas, entregables, cobros/MRR y árbol temporal (nunca envío mensajes ni cobros por mi cuenta)."
      : parsed.companyId
      ? "Chat contextual de empresa iniciado con **CHRON-CAREER** (Dept. Empleo). Tengo acceso al resumen, contactos, árbol temporal e historial de correos de esta empresa (solo preparo borradores; tú confirmas cualquier envío)."
      : "Sesión iniciada con **CHRON-PRIME** (Orquestador) y tu memoria persistente activa. ¿Cómo quieres organizar tu día, tus empresas o tus clientes ahora?";

    const session = await prisma.chatSession.create({
      data: {
        userId: user.id,
        companyId: parsed.companyId ?? null,
        clientId: parsed.clientId ?? null,
        title: parsed.title,
        contextTag: parsed.contextTag,
        webSearchEnabled: parsed.webSearchEnabled,
        ...(parsed.skipWelcomeMessage
          ? {}
          : {
              messages: {
                create: {
                  role: "MODEL",
                  content: welcomeContent,
                },
              },
            }),
      },
      include: {
        _count: {
          select: { messages: true },
        },
      },
    });

    return NextResponse.json({ success: true, session }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos al crear sesión",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/networking/chat/sessions error:", error);
    return NextResponse.json(
      { success: false, error: "Error al crear sesión de chat" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body: unknown = await req.json();
    const parsed = updateSessionSchema.parse(body);

    const session = await prisma.chatSession.update({
      where: { id: parsed.id },
      data: {
        ...(parsed.webSearchEnabled !== undefined
          ? { webSearchEnabled: parsed.webSearchEnabled }
          : {}),
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.isPinned !== undefined ? { isPinned: parsed.isPinned } : {}),
      },
      include: {
        _count: {
          select: { messages: true },
        },
      },
    });

    return NextResponse.json({ success: true, session });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos al actualizar sesión",
        },
        { status: 400 }
      );
    }
    console.error("PATCH /api/networking/chat/sessions error:", error);
    return NextResponse.json(
      { success: false, error: "Error actualizando sesión de chat" },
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
        { success: false, error: "Falta el ID de la sesión" },
        { status: 400 }
      );
    }

    await prisma.chatSession.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/networking/chat/sessions error:", error);
    return NextResponse.json(
      { success: false, error: "Error al eliminar sesión" },
      { status: 500 }
    );
  }
}
