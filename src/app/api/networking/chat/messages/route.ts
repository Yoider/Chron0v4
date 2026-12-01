import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import {
  GeminiUnavailableError,
  sendChatMessage,
} from "@/lib/ai/chatService";
import { ensureMemorySeeded } from "@/lib/ai/memorySeed";
import { sendMessageSchema } from "@/lib/networking/validation";

export async function GET(req: Request) {
  try {
    await ensureMemorySeeded();
    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get("sessionId");

    if (!sessionId) {
      return NextResponse.json(
        { success: false, error: "Falta el parámetro sessionId" },
        { status: 400 }
      );
    }

    const messages = await prisma.chatMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({ success: true, messages });
  } catch (error) {
    console.error("GET /api/networking/chat/messages error:", error);
    return NextResponse.json(
      { success: false, error: "Error al cargar mensajes" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body: unknown = await req.json();
    const parsed = sendMessageSchema.parse(body);
    const result = await sendChatMessage(parsed);

    return NextResponse.json({
      success: true,
      userMessage: result.userMessage,
      assistantMessage: result.assistantMessage,
      toolActions: result.toolActions,
      leadsMutated: result.leadsMutated,
      companiesMutated: result.companiesMutated,
      clientsMutated: result.clientsMutated,
      sourcesMutated: result.sourcesMutated,
      memoryMutated: result.memoryMutated,
      tasksMutated: result.tasksMutated,
      habitsMutated: result.habitsMutated,
      eventsMutated: result.eventsMutated,
      dropsMutated: result.dropsMutated,
      plannerMutated: result.plannerMutated,
      operatedByAgent: result.operatedByAgent,
      delegatedAgents: result.delegatedAgents,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Mensaje inválido",
        },
        { status: 400 }
      );
    }
    if (error instanceof GeminiUnavailableError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("POST /api/networking/chat/messages error:", error);
    return NextResponse.json(
      { success: false, error: "Error procesando mensaje con el copiloto IA" },
      { status: 500 }
    );
  }
}
