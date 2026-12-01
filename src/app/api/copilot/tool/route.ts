import { NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { executeNetworkingTool } from "@/lib/ai/geminiTools";

const executeToolRequestSchema = z.object({
  name: z.string().trim().min(1, "Falta el nombre de la herramienta"),
  args: z.record(z.string(), z.unknown()).optional().default({}),
});

export async function POST(req: Request) {
  try {
    const body: unknown = await req.json();
    const parsed = executeToolRequestSchema.parse(body);
    const result = await executeNetworkingTool(parsed.name, parsed.args);

    return NextResponse.json({
      success: result.ok,
      ...result,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          ok: false,
          error: error.issues[0]?.message || "Argumentos inválidos",
        },
        { status: 400 }
      );
    }
    console.error("POST /api/copilot/tool error:", error);
    return NextResponse.json(
      {
        success: false,
        ok: false,
        error: "Error ejecutando herramienta en el servidor",
      },
      { status: 500 }
    );
  }
}
