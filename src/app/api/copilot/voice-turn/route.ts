import { NextResponse } from "next/server";
import { ZodError, z } from "zod";
import {
  GeminiUnavailableError,
  persistVoiceTurn,
} from "@/lib/ai/chatService";

const voiceTurnSchema = z.object({
  sessionId: z.string().trim().min(1),
  userText: z.string().max(15000).default(""),
  assistantText: z.string().max(15000).default(""),
  toolActions: z
    .array(
      z.object({
        name: z.string(),
        args: z.record(z.string(), z.unknown()).default({}),
        ok: z.boolean(),
        summary: z.string(),
        mutatedLeads: z.boolean(),
        mutatedMemory: z.boolean(),
        mutatedTasks: z.boolean().optional(),
        mutatedHabits: z.boolean().optional(),
        mutatedEvents: z.boolean().optional(),
        mutatedDrops: z.boolean().optional(),
      })
    )
    .optional(),
});

export async function POST(req: Request) {
  try {
    const body: unknown = await req.json();
    const parsed = voiceTurnSchema.parse(body);

    const saved = await persistVoiceTurn({
      sessionId: parsed.sessionId,
      userText: parsed.userText,
      assistantText: parsed.assistantText,
      toolActions: parsed.toolActions,
    });

    return NextResponse.json({
      success: true,
      userMessage: saved.userMessage,
      assistantMessage: saved.assistantMessage,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Turno de voz inválido",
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
    console.error("POST /api/copilot/voice-turn error:", error);
    return NextResponse.json(
      { success: false, error: "Error guardando turno de voz" },
      { status: 500 }
    );
  }
}
