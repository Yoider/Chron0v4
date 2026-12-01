import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { GoogleGenAI } from "@google/genai";

interface StructuredResult {
  refinedTitle: string;
  enhancedSummary: string;
  actionSteps: string[];
  suggestedType: "HABIT" | "PROJECT" | "TASK" | "NOTE";
  category: string;
  reflectionPrompt: string;
}

// Fallback analyzer if GEMINI_API_KEY is not set or network fails
function fallbackAnalyzer(rawText: string): StructuredResult {
  const trimmed = rawText.trim();
  const words = trimmed.split(/\s+/);
  const firstFew = words.slice(0, 5).join(" ");
  const isHabit = /h[aá]bito|todos los d[ií]as|diario|rutina|siempre/i.test(trimmed);
  const isProject = /proyecto|crear|construir|app|desarrollar|lanzar/i.test(trimmed);

  let type: "HABIT" | "PROJECT" | "TASK" | "NOTE" = "NOTE";
  if (isHabit) type = "HABIT";
  else if (isProject) type = "PROJECT";
  else if (/recordar|hacer|llamar|comprar|enviar/i.test(trimmed)) type = "TASK";

  return {
    refinedTitle: firstFew.charAt(0).toUpperCase() + firstFew.slice(1) + (words.length > 5 ? "..." : ""),
    enhancedSummary: `💡 **Idea Optimizada:** ${trimmed}\n\nEstructurada con éxito para tu sistema ChroN0V4.`,
    actionSteps: [
      "Definir el objetivo claro y resultado esperado.",
      "Bloquear 25 minutos hoy para el primer avance.",
      "Integrar a tu rutina diaria o lista de proyectos activos.",
    ],
    suggestedType: type,
    category: type === "HABIT" ? "Hábito Diario" : type === "PROJECT" ? "Proyecto" : "Personal",
    reflectionPrompt: "¿Cuál es el obstáculo principal que podría retrasar esta idea?",
  };
}

// GET /api/drop-mind: list saved mind drops
export async function GET() {
  try {
    const drops = await prisma.mindDrop.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return NextResponse.json({ success: true, drops });
  } catch (error) {
    console.error("Error fetching mind drops:", error);
    return NextResponse.json(
      { success: false, error: "Error al obtener ideas" },
      { status: 500 }
    );
  }
}

// POST /api/drop-mind: process new idea
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { message } = body;

    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json(
        { success: false, error: "El mensaje o idea es obligatorio" },
        { status: 400 }
      );
    }

    const rawInput = message.trim();
    let structuredResult: StructuredResult;

    const apiKey = process.env.GEMINI_API_KEY;

    if (apiKey && apiKey.trim().length > 5) {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const prompt = `Eres el asistente retro 'Drop Mind' dentro del sistema ChroN0V4.
El usuario te ha dicho o dictado esta idea o pensamiento en bruto:
"${rawInput}"

Tu tarea es:
1. Mejorar y pulir la idea haciéndola clara, potente y estructurada.
2. Dividirla en pasos accionables directos.
3. Clasificarla entre: "HABIT" (si es algo recurrente/rutina), "PROJECT" (si es una meta que requiere varios pasos), "TASK" (si es una tarea puntual) o "NOTE" (pensamiento/reflexión).
4. Asignarle una categoría corta (ej. "Código", "Salud", "Productividad", "Personal").

RESPONDE EXCLUSIVAMENTE CON UN OBJETO JSON VÁLIDO (sin markdown tags de código, o solo con JSON estándar) con esta estructura exacta:
{
  "refinedTitle": "Título conciso y motivador (máx 6 palabras)",
  "enhancedSummary": "Resumen claro y enriquecido de la idea (2-3 oraciones en español)",
  "actionSteps": ["Paso 1 accionable", "Paso 2 accionable", "Paso 3 accionable"],
  "suggestedType": "HABIT" | "PROJECT" | "TASK" | "NOTE",
  "category": "Nombre de categoría",
  "reflectionPrompt": "Una pregunta clave para que el usuario reflexione"
}`;

        const response = await ai.models.generateContent({
          model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash",
          contents: prompt,
        });

        const textResponse = response.text || "";
        const cleanJson = textResponse
          .replace(/```json/gi, "")
          .replace(/```/g, "")
          .trim();

        try {
          structuredResult = JSON.parse(cleanJson);
        } catch {
          structuredResult = fallbackAnalyzer(rawInput);
        }
      } catch (geminiError) {
        console.warn("Gemini API call failed, falling back to local analyzer:", geminiError);
        structuredResult = fallbackAnalyzer(rawInput);
      }
    } else {
      // Fallback if no API key provided
      structuredResult = fallbackAnalyzer(rawInput);
    }

    // Save to database
    const drop = await prisma.mindDrop.create({
      data: {
        rawInput,
        structured: JSON.stringify(structuredResult),
        category: structuredResult.category,
        status: "INBOX",
      },
    });

    return NextResponse.json({
      success: true,
      drop,
      structured: structuredResult,
    });
  } catch (error) {
    console.error("Error processing mind drop:", error);
    return NextResponse.json(
      { success: false, error: "Error al procesar la idea con Drop Mind" },
      { status: 500 }
    );
  }
}

// DELETE /api/drop-mind?id=...
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { success: false, error: "Falta el ID" },
        { status: 400 }
      );
    }

    await prisma.mindDrop.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: "Idea eliminada" });
  } catch (error) {
    console.error("Error deleting mind drop:", error);
    return NextResponse.json(
      { success: false, error: "Error al eliminar la idea" },
      { status: 500 }
    );
  }
}
