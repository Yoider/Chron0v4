import { NextRequest, NextResponse, connection } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { resolveStudioAccess } from "@/lib/studio/studioAccess";

interface RouteContext {
  params: Promise<{ blockId: string }>;
}

export interface StudioPersistedMessageMeta {
  operations?: Array<{ id: string; label: string; clipIds: string[] }>;
  cullingProposal?: unknown;
  trashProposal?: unknown;
  trendBrief?: unknown;
  grillProposal?: unknown;
  resolvedActionLabel?: string;
}

export interface StudioChatMessageDto {
  id: string;
  threadId: string;
  role: "user" | "assistant";
  text: string;
  meta: StudioPersistedMessageMeta;
  createdAt: string;
}

export interface StudioChatThreadDto {
  id: string;
  contentBlockId: string;
  videoProjectId: string | null;
  title: string;
  isDefault: boolean;
  createdBy: string;
  messages: StudioChatMessageDto[];
  createdAt: string;
  updatedAt: string;
}

const createThreadSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  projectId: z.string().optional(),
});

const patchThreadSchema = z.union([
  z.object({
    threadId: z.string().min(1),
    action: z.literal("clear"),
  }),
  z.object({
    threadId: z.string().min(1),
    title: z.string().trim().min(1).max(80),
  }),
  z.object({
    messageId: z.string().min(1),
    resolvedActionLabel: z.string().trim().min(1).max(240),
  }),
]);

function parseMeta(raw: string | null): StudioPersistedMessageMeta {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as StudioPersistedMessageMeta;
    }
  } catch {
    // ignore malformed json
  }
  return {};
}

function serializeThread(row: {
  id: string;
  contentBlockId: string;
  videoProjectId: string | null;
  title: string;
  isDefault: boolean;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  messages: Array<{
    id: string;
    threadId: string;
    role: string;
    text: string;
    metaJson: string | null;
    createdAt: Date;
  }>;
}): StudioChatThreadDto {
  return {
    id: row.id,
    contentBlockId: row.contentBlockId,
    videoProjectId: row.videoProjectId,
    title: row.title,
    isDefault: row.isDefault,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    messages: row.messages.map((m) => ({
      id: m.id,
      threadId: m.threadId,
      role: m.role === "user" ? "user" : "assistant",
      text: m.text,
      meta: parseMeta(m.metaJson),
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    await connection();
    const { blockId } = await context.params;
    const projectId = req.nextUrl.searchParams.get("projectId")?.trim() || null;

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      select: { id: true, clientId: true },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Bloque de contenido no encontrado" },
        { status: 404 }
      );
    }

    const access = await resolveStudioAccess(req, block.clientId, "READ");

    let threads = await prisma.studioChatThread.findMany({
      where: {
        contentBlockId: block.id,
        ...(projectId ? { videoProjectId: projectId } : {}),
      },
      include: {
        messages: { orderBy: { createdAt: "asc" } },
      },
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    });

    if (threads.length === 0) {
      const created = await prisma.studioChatThread.create({
        data: {
          contentBlockId: block.id,
          videoProjectId: projectId,
          title: "Principal",
          isDefault: true,
          createdBy: access.actorName || "Yoider",
        },
        include: {
          messages: { orderBy: { createdAt: "asc" } },
        },
      });
      threads = [created];
    }

    return NextResponse.json({
      success: true,
      data: threads.map(serializeThread),
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "Error cargando hilos de chat";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { blockId } = await context.params;
    const body = createThreadSchema.parse(await req.json().catch(() => ({})));

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      select: { id: true, clientId: true },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Bloque de contenido no encontrado" },
        { status: 404 }
      );
    }

    const access = await resolveStudioAccess(req, block.clientId, "WRITE");

    const existingCount = await prisma.studioChatThread.count({
      where: {
        contentBlockId: block.id,
        ...(body.projectId ? { videoProjectId: body.projectId } : {}),
      },
    });

    const isFirst = existingCount === 0;
    const title = body.title?.trim() || (isFirst ? "Principal" : "Micro-chat");

    const created = await prisma.studioChatThread.create({
      data: {
        contentBlockId: block.id,
        videoProjectId: body.projectId || null,
        title,
        isDefault: isFirst,
        createdBy: access.actorName || "Yoider",
      },
      include: {
        messages: { orderBy: { createdAt: "asc" } },
      },
    });

    return NextResponse.json({
      success: true,
      data: serializeThread(created),
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "No se pudo crear el micro-chat";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const { blockId } = await context.params;
    const body = patchThreadSchema.parse(await req.json());

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      select: { id: true, clientId: true },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Bloque de contenido no encontrado" },
        { status: 404 }
      );
    }

    await resolveStudioAccess(req, block.clientId, "WRITE");

    if ("threadId" in body) {
      const thread = await prisma.studioChatThread.findFirst({
        where: { id: body.threadId, contentBlockId: block.id },
      });
      if (!thread) {
        return NextResponse.json(
          { success: false, error: "Hilo de chat no encontrado" },
          { status: 404 }
        );
      }

      if ("action" in body && body.action === "clear") {
        await prisma.studioChatMessage.deleteMany({
          where: { threadId: thread.id },
        });
        const cleared = await prisma.studioChatThread.update({
          where: { id: thread.id },
          data: { updatedAt: new Date() },
          include: { messages: { orderBy: { createdAt: "asc" } } },
        });
        return NextResponse.json({
          success: true,
          data: serializeThread(cleared),
        });
      }

      const updated = await prisma.studioChatThread.update({
        where: { id: thread.id },
        data: { title: "title" in body ? body.title : thread.title },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      });

      return NextResponse.json({
        success: true,
        data: serializeThread(updated),
      });
    }

    const msg = await prisma.studioChatMessage.findFirst({
      where: {
        id: body.messageId,
        thread: { contentBlockId: block.id },
      },
    });
    if (!msg) {
      return NextResponse.json(
        { success: false, error: "Mensaje no encontrado" },
        { status: 404 }
      );
    }

    const currentMeta = parseMeta(msg.metaJson);
    const nextMeta: StudioPersistedMessageMeta = {
      ...currentMeta,
      resolvedActionLabel: body.resolvedActionLabel,
    };

    const updatedMsg = await prisma.studioChatMessage.update({
      where: { id: msg.id },
      data: { metaJson: JSON.stringify(nextMeta) },
    });

    return NextResponse.json({
      success: true,
      data: {
        id: updatedMsg.id,
        resolvedActionLabel: body.resolvedActionLabel,
      },
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "No se pudo actualizar el chat";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const { blockId } = await context.params;
    const threadId = req.nextUrl.searchParams.get("threadId")?.trim();
    if (!threadId) {
      return NextResponse.json(
        { success: false, error: "Falta threadId" },
        { status: 400 }
      );
    }

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      select: { id: true, clientId: true },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Bloque de contenido no encontrado" },
        { status: 404 }
      );
    }

    await resolveStudioAccess(req, block.clientId, "WRITE");

    const thread = await prisma.studioChatThread.findFirst({
      where: { id: threadId, contentBlockId: block.id },
    });
    if (!thread) {
      return NextResponse.json(
        { success: false, error: "Hilo de chat no encontrado" },
        { status: 404 }
      );
    }
    if (thread.isDefault) {
      return NextResponse.json(
        {
          success: false,
          error: "No puedes eliminar el chat Principal del proyecto.",
        },
        { status: 400 }
      );
    }

    await prisma.studioChatThread.delete({ where: { id: thread.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "No se pudo eliminar el micro-chat";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
