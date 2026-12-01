import { NextResponse } from "next/server";
import { GoogleGenAI, Modality } from "@google/genai";
import { z } from "zod";
import { buildGlobalCopilotSystemPrompt } from "@/lib/ai/chatService";
import { NETWORKING_FUNCTION_DECLARATIONS } from "@/lib/ai/geminiTools";

const liveTokenRequestSchema = z.object({
  activeTab: z
    .enum([
      "overview",
      "operations-2",
      "habits",
      "calendar",
      "drop-mind",
      "networking",
    ])
    .optional()
    .default("overview"),
});

export async function POST(req: Request) {
  try {
    const rawBody: unknown = await req.json().catch(() => ({}));
    const parsed = liveTokenRequestSchema.parse(rawBody);
    const apiKey = process.env.GEMINI_API_KEY?.trim();

    if (!apiKey) {
      return NextResponse.json({
        success: true,
        mode: "browser_voice" as const,
        hasGeminiKey: false,
        reason:
          "GEMINI_API_KEY no está configurada en .env; modo de voz local del navegador disponible como respaldo.",
      });
    }

    const liveModel =
      process.env.GEMINI_LIVE_MODEL?.trim() ||
      "gemini-2.5-flash-native-audio-preview-12-2025";

    const systemInstruction = await buildGlobalCopilotSystemPrompt(
      parsed.activeTab,
      true
    );

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { apiVersion: "v1alpha" },
      });

      const expireTime = new Date(Date.now() + 25 * 60_000).toISOString();
      const newSessionExpireTime = new Date(Date.now() + 90_000).toISOString();

      const token = await ai.authTokens.create({
        config: {
          uses: 1,
          expireTime,
          newSessionExpireTime,
          liveConnectConstraints: {
            model: liveModel,
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction,
              tools: [{ functionDeclarations: NETWORKING_FUNCTION_DECLARATIONS }],
            },
          },
        },
      });

      if (!token.name) {
        throw new Error("Token efímero vacío devuelto por Gemini.");
      }

      return NextResponse.json({
        success: true,
        mode: "gemini_live" as const,
        hasGeminiKey: true,
        token: token.name,
        model: liveModel,
      });
    } catch (tokenErr) {
      const msg =
        tokenErr instanceof Error
          ? tokenErr.message
          : "No se pudo emitir token efímero de Gemini Live.";
      return NextResponse.json({
        success: true,
        mode: "browser_voice" as const,
        hasGeminiKey: true,
        reason: `Voz nativa Gemini Live no disponible (${msg}); usando voz del navegador.`,
      });
    }
  } catch (error) {
    console.error("POST /api/copilot/live-token error:", error);
    return NextResponse.json(
      { success: false, error: "Error preparando sesión de voz" },
      { status: 500 }
    );
  }
}
