import { NextRequest, NextResponse } from "next/server";
import {
  GoogleGenAI,
  Type,
  createPartFromFunctionResponse,
  type Content,
  type FunctionDeclaration,
  type Part,
} from "@google/genai";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth/requireAuth";
import { requireClientAccess } from "@/lib/clients/clientAccess";
import { serializeBlock } from "@/lib/clients/contentService";
import {
  applyStudioOperation,
  studioCompositionSchema,
  type CaptionPreset,
  type StudioAspectRatio,
  type StudioComposition,
  type StudioFilterPreset,
  type StudioTrackId,
  type StudioTransition,
} from "@/lib/studio/compositionTypes";

interface RouteContext {
  params: Promise<{ blockId: string }>;
}

const requestSchema = z.object({
  prompt: z.string().trim().min(1).max(2000),
  projectId: z.string().optional(),
  composition: studioCompositionSchema,
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string(),
      })
    )
    .max(12)
    .optional(),
});

const STUDIO_MODELS = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
  "gemini-flash-lite-latest",
];

const STUDIO_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "add_clip_to_track",
    description:
      "Añade una foto, vídeo o audio de la carpeta a una pista del timeline (V1 vídeo/diapositiva, O1 capa/imagen, A1 audio).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        assetId: { type: Type.STRING, description: "ID del ContentAsset disponible" },
        trackId: {
          type: Type.STRING,
          description: "Pista destino: V1, O1 o A1",
        },
        startSec: {
          type: Type.NUMBER,
          description: "Segundo de inicio opcional; si se omite se añade al final de la pista",
        },
        durationSec: { type: Type.NUMBER, description: "Duración en segundos" },
      },
      required: ["assetId"],
    },
  },
  {
    name: "trim_clip",
    description:
      "Recorta un clip existente cambiando su segundo inicial en el timeline, su punto de entrada o su duración.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        clipId: { type: Type.STRING },
        startSec: { type: Type.NUMBER },
        trimStartSec: { type: Type.NUMBER },
        durationSec: { type: Type.NUMBER },
      },
      required: ["clipId"],
    },
  },
  {
    name: "split_clip",
    description:
      "Divide un clip existente en dos partes en el segundo exacto `atSec` del timeline.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        clipId: { type: Type.STRING },
        atSec: { type: Type.NUMBER },
      },
      required: ["clipId", "atSec"],
    },
  },
  {
    name: "set_clip_effects",
    description:
      "Aplica filtro visual, velocidad, volumen o transiciones a un clip del timeline.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        clipId: { type: Type.STRING },
        filter: {
          type: Type.STRING,
          description: "none | dark-fantasy | cinematic-warm | nocturno | bw",
        },
        speed: { type: Type.NUMBER, description: "Entre 0.5 y 2.5" },
        volume: { type: Type.NUMBER, description: "Entre 0 y 1" },
        transitionIn: {
          type: Type.STRING,
          description: "none | fade | zoom | slide",
        },
        transitionOut: {
          type: Type.STRING,
          description: "none | fade | zoom | slide",
        },
      },
      required: ["clipId"],
    },
  },
  {
    name: "add_text_overlay",
    description:
      "Añade un subtítulo o título en la pista T1 del vídeo.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING },
        startSec: { type: Type.NUMBER },
        durationSec: { type: Type.NUMBER },
        yPercent: {
          type: Type.NUMBER,
          description: "Posición vertical en % (ej. 20 arriba, 50 centro, 78 subtítulos)",
        },
        fontSize: { type: Type.NUMBER },
        stylePreset: {
          type: Type.STRING,
          description: "reels-bone | dark-fantasy-lilac | minimal-clean",
        },
      },
      required: ["text"],
    },
  },
  {
    name: "apply_brandboard_style",
    description:
      "Aplica el estilo visual del Brandboard del cliente (colores, filtro por defecto y estilo de subtítulos) a los clips del proyecto.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        filter: {
          type: Type.STRING,
          description: "none | dark-fantasy | cinematic-warm | nocturno | bw",
        },
        captionPreset: {
          type: Type.STRING,
          description: "reels-bone | dark-fantasy-lilac | minimal-clean",
        },
      },
    },
  },
  {
    name: "set_aspect_ratio",
    description: "Cambia la relación de aspecto del lienzo (9:16, 16:9 o 1:1).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        aspectRatio: { type: Type.STRING, description: "9:16 | 16:9 | 1:1" },
      },
      required: ["aspectRatio"],
    },
  },
  {
    name: "auto_montage",
    description:
      "Genera automáticamente un montaje rítmico secuencial en V1 usando los archivos de la carpeta hasta alcanzar `targetDurationSec` segundos.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetDurationSec: { type: Type.NUMBER },
      },
    },
  },
  {
    name: "remove_clip",
    description: "Elimina un clip del timeline por su clipId.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        clipId: { type: Type.STRING },
      },
      required: ["clipId"],
    },
  },
];

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { blockId } = await context.params;
    const body = requestSchema.parse(await req.json());

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      include: {
        client: { select: { id: true, name: true, businessType: true } },
        folders: true,
        assets: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Bloque de contenido no encontrado" },
        { status: 404 }
      );
    }

    await requireClientAccess(user, block.clientId, "WRITE");

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          success: false,
          error: "Falta GEMINI_API_KEY en el servidor para usar el Copiloto IA.",
        },
        { status: 500 }
      );
    }

    const serializedBlock = serializeBlock(block);
    const brandboard = await prisma.clientBrandboard.findUnique({
      where: { clientId: block.clientId },
    });

    let workingComp: StudioComposition = body.composition;
    const assetById = new Map(serializedBlock.assets.map((a) => [a.id, a]));
    const executedOps: Array<{ id: string; label: string; clipIds: string[] }> = [];

    const systemInstruction = `Eres **Chron_0V4 Studio Copilot**, un editor de vídeo experto que trabaja directamente sobre la composición declarativa JSON del proyecto "${workingComp.meta.title}" para el cliente "${block.client.name}".
Reglas estrictas:
- Habla siempre en español, claro y directo.
- Cuando el usuario pida un cambio (recortar, dividir, añadir textos/subtítulos, aplicar filtros, montar un Reel, cambiar formato, aplicar Brandboard), EJECUTA directamente las herramientas disponibles sin pedir permiso innecesario.
- Usa ÚNICAMENTE \`assetId\` reales de la carpeta listada abajo y \`clipId\` reales presentes en la composición actual.
- Composición actual:
${JSON.stringify(workingComp)}
- Archivos disponibles en esta carpeta:
${serializedBlock.assets
  .map(
    (a) =>
      `* [${a.id}] ${a.fileName} (${a.mediaKind}, ${Math.round(
        a.sizeBytes / 1024
      )} KB${a.caption ? `, nota: ${a.caption}` : ""})`
  )
  .join("\n")}
- Brandboard del cliente: ${
      brandboard
        ? `filtro=${brandboard.defaultFilter}, pacing=${brandboard.pacingPreset}, estilo=${brandboard.stylePrompt ?? ""}`
        : "Estándar Dark-Fantasy"
    }`;

    const contents: Content[] = (body.history ?? []).map((h) => ({
      role: h.role === "assistant" ? "model" : "user",
      parts: [{ text: h.text }],
    }));
    contents.push({ role: "user", parts: [{ text: body.prompt }] });

    const ai = new GoogleGenAI({ apiKey });
    let finalText = "";

    const callModelWithFallback = async (conv: Content[]) => {
      let lastErr: unknown = null;
      for (const model of STUDIO_MODELS) {
        try {
          return await ai.models.generateContent({
            model,
            contents: conv,
            config: {
              systemInstruction,
              tools: [{ functionDeclarations: STUDIO_TOOL_DECLARATIONS }],
            },
          });
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          if (!/(404|NOT_FOUND|503|UNAVAILABLE|429|RESOURCE_EXHAUSTED)/i.test(msg)) {
            throw err;
          }
        }
      }
      throw lastErr ?? new Error("No se pudo conectar con Gemini.");
    };

    for (let round = 0; round < 4; round++) {
      const response = await callModelWithFallback(contents);
      const calls = response.functionCalls ?? [];
      const textPart = response.text?.trim();

      if (calls.length === 0) {
        finalText = textPart || "Cambios aplicados en el estudio.";
        break;
      }

      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      }

      const responseParts: Part[] = [];
      for (const fc of calls) {
        const name = fc.name ?? "";
        const args = (fc.args ?? {}) as Record<string, unknown>;
        let resultMsg = "Operación ejecutada";

        if (name === "add_clip_to_track") {
          const asset = assetById.get(String(args.assetId ?? ""));
          if (!asset) {
            resultMsg = "assetId no encontrado en esta carpeta";
          } else {
            const res = applyStudioOperation(workingComp, {
              type: "add_clip_to_track",
              assetId: asset.id,
              label: asset.fileName,
              kind: asset.mediaKind === "VIDEO" ? "video" : "image",
              trackId: (args.trackId as StudioTrackId | undefined) ?? "V1",
              startSec:
                typeof args.startSec === "number" ? args.startSec : undefined,
              durationSec:
                typeof args.durationSec === "number"
                  ? args.durationSec
                  : asset.mediaKind === "VIDEO"
                    ? 4.5
                    : 3,
            });
            workingComp = res.composition;
            res.appliedLabels.forEach((label, idx) =>
              executedOps.push({
                id: `${Date.now()}_${executedOps.length}_${idx}`,
                label,
                clipIds: res.affectedClipIds,
              })
            );
            resultMsg = res.appliedLabels.join("; ") || "Clip añadido";
          }
        } else if (name === "trim_clip") {
          const res = applyStudioOperation(workingComp, {
            type: "trim_clip",
            clipId: String(args.clipId ?? ""),
            startSec:
              typeof args.startSec === "number" ? args.startSec : undefined,
            trimStartSec:
              typeof args.trimStartSec === "number"
                ? args.trimStartSec
                : undefined,
            durationSec:
              typeof args.durationSec === "number"
                ? args.durationSec
                : undefined,
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Clip recortado";
        } else if (name === "split_clip") {
          const res = applyStudioOperation(workingComp, {
            type: "split_clip",
            clipId: String(args.clipId ?? ""),
            atSec: Number(args.atSec ?? 0),
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Clip dividido";
        } else if (name === "set_clip_effects") {
          const res = applyStudioOperation(workingComp, {
            type: "set_clip_effects",
            clipId: String(args.clipId ?? ""),
            filter: args.filter as StudioFilterPreset | undefined,
            speed: typeof args.speed === "number" ? args.speed : undefined,
            volume: typeof args.volume === "number" ? args.volume : undefined,
            transitionIn: args.transitionIn as StudioTransition | undefined,
            transitionOut: args.transitionOut as StudioTransition | undefined,
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Efectos actualizados";
        } else if (name === "add_text_overlay") {
          const res = applyStudioOperation(workingComp, {
            type: "add_text_overlay",
            text: String(args.text ?? "Nuevo título"),
            startSec:
              typeof args.startSec === "number" ? args.startSec : undefined,
            durationSec:
              typeof args.durationSec === "number"
                ? args.durationSec
                : undefined,
            yPercent:
              typeof args.yPercent === "number" ? args.yPercent : undefined,
            fontSize:
              typeof args.fontSize === "number" ? args.fontSize : undefined,
            stylePreset: args.stylePreset as CaptionPreset | undefined,
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Subtítulo añadido";
        } else if (name === "apply_brandboard_style") {
          const res = applyStudioOperation(workingComp, {
            type: "apply_brandboard_style",
            brandStyle: {
              ...(args.filter
                ? { defaultFilter: args.filter as StudioFilterPreset }
                : brandboard?.defaultFilter
                  ? {
                      defaultFilter:
                        brandboard.defaultFilter as StudioFilterPreset,
                    }
                  : {}),
              ...(args.captionPreset
                ? { captionPreset: args.captionPreset as CaptionPreset }
                : {}),
              ...(brandboard
                ? {
                    primaryColor: brandboard.primaryColor,
                    accentColor: brandboard.accentColor,
                    tertiaryColor: brandboard.tertiaryColor,
                    fontFamily: brandboard.fontFamily,
                  }
                : {}),
            },
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Brandboard aplicado";
        } else if (name === "set_aspect_ratio") {
          const res = applyStudioOperation(workingComp, {
            type: "set_aspect_ratio",
            aspectRatio: (args.aspectRatio as StudioAspectRatio) || "9:16",
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Formato actualizado";
        } else if (name === "auto_montage") {
          const res = applyStudioOperation(workingComp, {
            type: "auto_montage",
            targetDurationSec:
              typeof args.targetDurationSec === "number"
                ? args.targetDurationSec
                : 15,
            assets: serializedBlock.assets,
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Montaje generado";
        } else if (name === "remove_clip") {
          const res = applyStudioOperation(workingComp, {
            type: "remove_clip",
            clipId: String(args.clipId ?? ""),
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Clip eliminado";
        }

        responseParts.push(
          createPartFromFunctionResponse(fc.id ?? name, name, {
            ok: true,
            message: resultMsg,
          })
        );
      }

      contents.push({ role: "user", parts: responseParts });
    }

    if (!finalText) {
      finalText =
        executedOps.length > 0
          ? `Listo: ${executedOps.map((o) => o.label).join(" · ")}.`
          : "No se realizaron modificaciones.";
    }

    // Persist updated composition to VideoProject if one exists
    const existingProject = body.projectId
      ? await prisma.videoProject.findFirst({
          where: { id: body.projectId, contentBlockId: block.id },
        })
      : await prisma.videoProject.findFirst({
          where: { contentBlockId: block.id },
          orderBy: { updatedAt: "desc" },
        });
    if (existingProject) {
      await prisma.videoProject.update({
        where: { id: existingProject.id },
        data: {
          aspectRatio: workingComp.meta.aspectRatio,
          compositionJson: JSON.stringify(workingComp),
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        reply: finalText,
        composition: workingComp,
        operations: executedOps,
      },
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "Error en el Copiloto IA";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
