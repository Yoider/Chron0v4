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
import { resolveStudioAccess } from "@/lib/studio/studioAccess";
import {
  createContentFolder,
  moveContentAssetsBatch,
  serializeAsset,
  serializeBlock,
  updateContentFolder,
} from "@/lib/clients/contentService";
import {
  analyzeDuplicateBursts,
  type CullingProposal,
} from "@/lib/studio/burstCulling";
import {
  applyStudioOperation,
  normalizeStudioComposition,
  studioCompositionSchema,
  type CaptionPreset,
  type StudioAspectRatio,
  type StudioBrandboardDto,
  type StudioComposition,
  type StudioFilterPreset,
  type StudioScriptRole,
  type StudioTemplateId,
  type StudioTrackId,
  type StudioTransition,
} from "@/lib/studio/compositionTypes";
import {
  researchViralTrendsWithGemini,
  serializeReferenceVideoRecord,
  type ViralTrendBrief,
} from "@/lib/studio/referenceVideoAnalyzer";
import {
  extractVisualQueryKeywords,
  indexRootBlockAssetsWithGemini,
  parseAssetVisualMeta,
  searchVisualMediaForQuery,
} from "@/lib/studio/mediaVisualIndexer";

export interface GrillSceneOptionItem {
  label: string;
  assetId?: string;
  fileName?: string;
  visualNote?: string;
  verifiedSummary?: string;
}

export interface GrillSceneProposal {
  sceneIndex: number;
  totalScenes: number;
  role: StudioScriptRole;
  title: string;
  durationSec: number;
  proposedScript: string;
  proposedVisual: string;
  suggestedAssetIds: string[];
  options: string[];
  optionItems?: GrillSceneOptionItem[];
  question: string;
  referenceTag?: string;
  trendSource?: string;
}

const VALID_SCRIPT_ROLES = new Set<StudioScriptRole>([
  "hook",
  "problem",
  "showcase",
  "proof",
  "cta",
  "transition",
]);

function sanitizeScriptRole(raw: unknown): StudioScriptRole {
  const val = String(raw ?? "").toLowerCase().trim() as StudioScriptRole;
  return VALID_SCRIPT_ROLES.has(val) ? val : "showcase";
}

interface RouteContext {
  params: Promise<{ blockId: string }>;
}

const requestSchema = z.object({
  prompt: z.string().trim().min(1).max(2000),
  projectId: z.string().optional(),
  threadId: z.string().optional(),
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
  "gemini-flash-lite-latest",
  "gemini-3.8-flash",
  "gemini-flash-latest",
];

function supportsZeroThinkingBudget(model: string): boolean {
  return model === "gemini-3.5-flash";
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timeout (${ms}ms) en ${label}`)),
      ms
    );
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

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
        trimStartSec: {
          type: Type.NUMBER,
          description: "Segundo interno donde empieza la mejor acción del vídeo (usa bestStartSec del índice multi-frame)",
        },
        durationSec: { type: Type.NUMBER, description: "Duración en segundos" },
      },
      required: ["assetId"],
    },
  },
  {
    name: "set_template",
    description:
      "Cambia la plantilla visual Remotion del Reel (transiciones reales, Ken Burns y subtítulos animados palabra por palabra).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        templateId: {
          type: Type.STRING,
          description: "gastro-fast | hormozi-punch | editorial-clean | dark-fantasy",
        },
      },
      required: ["templateId"],
    },
  },
  {
    name: "build_viral_reel",
    description:
      "Monta un Reel completo profesional en 1 sola operación sincronizando V1 (con cortes exactos trimStartSec + transiciones), T1 (subtítulos cinéticos cortos sin fondo negro) y S1 (guión) bajo una plantilla Remotion.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        templateId: {
          type: Type.STRING,
          description: "gastro-fast | hormozi-punch | editorial-clean | dark-fantasy",
        },
        scenes: {
          type: Type.ARRAY,
          description: "Lista ordenada de 3 a 7 escenas reales con assetId verificado",
          items: {
            type: Type.OBJECT,
            properties: {
              assetId: { type: Type.STRING, description: "ID real verificado" },
              trimStartSec: {
                type: Type.NUMBER,
                description: "Segundo interno del vídeo donde empieza la acción nítida (de tramo_recomendado)",
              },
              durationSec: {
                type: Type.NUMBER,
                description: "Duración ágil de la escena (ej. 1.6 a 3.2s)",
              },
              transitionIn: {
                type: Type.STRING,
                description: "fade | zoom | slide | none",
              },
              captionText: {
                type: Type.STRING,
                description: "Subtítulo corto y natural (máx 4-6 palabras, SIN clichés)",
              },
              role: {
                type: Type.STRING,
                description: "hook | problem | showcase | proof | cta | transition",
              },
              scale: { type: Type.NUMBER },
            },
            required: ["assetId", "durationSec"],
          },
        },
      },
      required: ["scenes"],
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
      "Aplica filtro visual, velocidad, volumen o transiciones (fade, zoom, slide) a un clip concreto o a TODOS los clips de vídeo/imagen en una sola llamada usando applyToAll=true.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        clipId: {
          type: Type.STRING,
          description: "ID del clip concreto; omitir o usar applyToAll=true para aplicar a todos los clips de V1",
        },
        applyToAll: {
          type: Type.BOOLEAN,
          description: "Si es true, aplica las transiciones/filtros a todos los clips de vídeo/imagen del proyecto en una sola operación.",
        },
        trackId: {
          type: Type.STRING,
          description: "Pista opcional cuando applyToAll=true (V1 u O1).",
        },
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
    },
  },
  {
    name: "update_text_style",
    description:
      "Modifica el diseño, colores, fondo (incluyendo quitar el fondo con 'transparent'), contorno/borde de las letras, tamaño o posición de un subtítulo o de TODOS los subtítulos existentes en T1.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        clipId: {
          type: Type.STRING,
          description: "ID del subtítulo en T1; omitir o usar applyToAll=true para actualizar todos los subtítulos a la vez.",
        },
        applyToAll: {
          type: Type.BOOLEAN,
          description: "Si es true, aplica el estilo a todos los subtítulos de la pista T1.",
        },
        textContent: { type: Type.STRING, description: "Nuevo texto opcional" },
        textColor: {
          type: Type.STRING,
          description: "Color de relleno de las letras en hex (ej. '#ffffff' para blanco)",
        },
        textBg: {
          type: Type.STRING,
          description: "Color de fondo o 'transparent' para quitar la caja/fondo negro",
        },
        textStrokeColor: {
          type: Type.STRING,
          description: "Color del contorno/borde exterior de las letras (ej. '#000000' para negro)",
        },
        textStrokeWidth: {
          type: Type.NUMBER,
          description: "Grosor del contorno en px (0 sin contorno, 3 contorno marcado estilo Reels/TikTok)",
        },
        fontSize: { type: Type.NUMBER },
        yPercent: { type: Type.NUMBER },
        stylePreset: {
          type: Type.STRING,
          description: "outline-white (sin fondo, blanco con borde negro) | reels-bone | dark-fantasy-lilac | minimal-clean",
        },
      },
    },
  },
  {
    name: "add_text_overlay",
    description:
      "Añade un subtítulo o título nuevo en la pista T1 del vídeo.",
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
        textColor: { type: Type.STRING },
        textBg: { type: Type.STRING, description: "Color hex o 'transparent'" },
        textStrokeColor: { type: Type.STRING },
        textStrokeWidth: { type: Type.NUMBER },
        stylePreset: {
          type: Type.STRING,
          description: "outline-white | reels-bone | dark-fantasy-lilac | minimal-clean",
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
          description: "outline-white | reels-bone | dark-fantasy-lilac | minimal-clean",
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
  {
    name: "analyze_duplicate_bursts",
    description:
      "Escanea las fotos activas (o de una subcarpeta) agrupando ráfagas repetidas/similares y eligiendo las 3 mejores de cada grupo repetido. Devuelve una propuesta interactiva sin borrar archivos ni crear subcarpetas.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        folderId: {
          type: Type.STRING,
          description: "ID opcional de subcarpeta a escanear; omitir para escanear toda la carpeta.",
        },
      },
    },
  },
  {
    name: "create_media_folder",
    description:
      "Crea una subcarpeta nueva dentro del explorador de medios (en raíz o dentro de parentId).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: "Nombre de la subcarpeta" },
        parentId: {
          type: Type.STRING,
          description: "ID opcional de la carpeta padre",
        },
      },
      required: ["name"],
    },
  },
  {
    name: "rename_media_folder",
    description: "Renombra una subcarpeta existente por su folderId.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        folderId: { type: Type.STRING },
        name: { type: Type.STRING },
      },
      required: ["folderId", "name"],
    },
  },
  {
    name: "move_media_assets",
    description:
      "Mueve uno o varios archivos (assetIds) a una subcarpeta existente (targetFolderId) o a la raíz del bloque si se omite targetFolderId.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        assetIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Lista de IDs de archivos a mover",
        },
        targetFolderId: {
          type: Type.STRING,
          description: "ID de subcarpeta destino o cadena vacía / omitido para mover a raíz",
        },
      },
      required: ["assetIds"],
    },
  },
  {
    name: "propose_trash_assets",
    description:
      "Propone enviar archivos específicos a la Papelera de 7 días mostrando confirmación previa obligatoria con el número exacto de archivos. NUNCA mueve ni borra archivos directamente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        assetIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "IDs exactos de archivos a proponer para la Papelera",
        },
        reason: {
          type: Type.STRING,
          description: "Breve explicación de por qué enviarlos a Papelera",
        },
      },
      required: ["assetIds"],
    },
  },
  {
    name: "update_brandboard",
    description:
      "Actualiza la identidad y branding del cliente (colores hexadecimales, tipografía, estilo de subtítulos, filtro por defecto, pacing, watermark y prompt de marca) guardándolo en base de datos y aplicándolo al timeline en vivo.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        primaryColor: { type: Type.STRING, description: "Hex #RRGGBB primario" },
        accentColor: { type: Type.STRING, description: "Hex #RRGGBB acento/lila" },
        tertiaryColor: { type: Type.STRING, description: "Hex #RRGGBB terciario" },
        fontFamily: {
          type: Type.STRING,
          description: "Silkscreen | Inter | JetBrains Mono",
        },
        captionPreset: {
          type: Type.STRING,
          description: "dark-fantasy-lilac | parchment | obsidian-clean",
        },
        defaultFilter: {
          type: Type.STRING,
          description: "none | dark-fantasy | cinematic-warm | nocturno | bw",
        },
        pacingPreset: {
          type: Type.STRING,
          description: "reels-fast | storytelling | calm-editorial",
        },
        watermarkAssetId: {
          type: Type.STRING,
          description: "assetId de logo para marca de agua (o cadena vacía para quitar)",
        },
        stylePrompt: {
          type: Type.STRING,
          description: "Guía de estilo para futuros montajes",
        },
        applyToTimeline: {
          type: Type.BOOLEAN,
          description: "Si es true (por defecto), aplica también el estilo al timeline actual",
        },
      },
    },
  },
  {
    name: "research_viral_trends",
    description:
      "Busca con Google Search tendencias reales, hooks, ritmo de cortes y comportamiento actual del algoritmo (Reels/TikTok/Shorts) para el concepto o negocio del cliente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        concept: {
          type: Type.STRING,
          description: "Concepto o campaña (ej. bar colombiano en Sevilla, coctelería nocturna...)",
        },
        platform: {
          type: Type.STRING,
          description: "Instagram Reels | TikTok | YouTube Shorts",
        },
        cityOrNiche: {
          type: Type.STRING,
          description: "Ciudad, audiencia o nicho local",
        },
      },
      required: ["concept"],
    },
  },
  {
    name: "add_script_block",
    description:
      "Añade un bloque de guión narrativo en la 5ª pista S1 Guión (IA) del timeline.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        label: { type: Type.STRING, description: "Título corto de la escena" },
        scriptRole: {
          type: Type.STRING,
          description: "hook | problem | showcase | proof | cta | transition",
        },
        scriptNotes: {
          type: Type.STRING,
          description: "Guión de locución o texto en pantalla para esta escena",
        },
        visualDirection: {
          type: Type.STRING,
          description: "Indicaciones visuales (zoom, recorte, ritmo, plano)",
        },
        referenceTag: {
          type: Type.STRING,
          description: "Rasgo de vídeo de referencia aplicado",
        },
        trendSource: {
          type: Type.STRING,
          description: "Formato o tendencia viral que respalda este bloque",
        },
        startSec: { type: Type.NUMBER },
        durationSec: { type: Type.NUMBER },
      },
      required: ["label", "scriptRole", "scriptNotes"],
    },
  },
  {
    name: "update_script_block",
    description:
      "Actualiza un bloque existente en la pista S1 Guión (IA) por su clipId.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        clipId: { type: Type.STRING },
        label: { type: Type.STRING },
        scriptRole: {
          type: Type.STRING,
          description: "hook | problem | showcase | proof | cta | transition",
        },
        scriptNotes: { type: Type.STRING },
        visualDirection: { type: Type.STRING },
        referenceTag: { type: Type.STRING },
        trendSource: { type: Type.STRING },
        startSec: { type: Type.NUMBER },
        durationSec: { type: Type.NUMBER },
      },
      required: ["clipId"],
    },
  },
  {
    name: "propose_grill_scene",
    description:
      "Modo Director IA (/grill-me): presenta al usuario una sola escena/recorte por vez con opciones, guión editable y pregunta de aprobación antes de pasar a la siguiente escena.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        sceneIndex: { type: Type.NUMBER, description: "Número actual de escena (1, 2, 3...)" },
        totalScenes: { type: Type.NUMBER, description: "Total estimado de escenas" },
        role: {
          type: Type.STRING,
          description: "hook | problem | showcase | proof | cta | transition",
        },
        title: { type: Type.STRING, description: "Título corto de la escena" },
        durationSec: { type: Type.NUMBER, description: "Duración sugerida en segundos" },
        proposedScript: {
          type: Type.STRING,
          description: "Guión / copy sugerido para esta escena",
        },
        proposedVisual: {
          type: Type.STRING,
          description: "Planos, zoom, transición y ritmo sugerido",
        },
        suggestedAssetIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "IDs reales de archivos sugeridos para esta escena",
        },
        options: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "2-3 enfoques alternativos rápidos para que el usuario elija con 1 clic",
        },
        optionItems: {
          type: Type.ARRAY,
          description:
            "Opciones visuales vinculadas a archivos reales (assetId) de Raíz del bloque para mostrar miniaturas seleccionables.",
          items: {
            type: Type.OBJECT,
            properties: {
              label: {
                type: Type.STRING,
                description: "Nombre corto de la opción (ej. Opción A: Macro empanada dorada)",
              },
              assetId: {
                type: Type.STRING,
                description: "ID real del ContentAsset de Raíz del bloque",
              },
              visualNote: {
                type: Type.STRING,
                description: "Qué aporta exactamente esa toma o archivo a la escena",
              },
            },
            required: ["label"],
          },
        },
        question: {
          type: Type.STRING,
          description: "Pregunta concreta de grill-me al usuario sobre esta escena",
        },
        referenceTag: { type: Type.STRING },
        trendSource: { type: Type.STRING },
      },
      required: [
        "sceneIndex",
        "totalScenes",
        "role",
        "title",
        "durationSec",
        "proposedScript",
        "proposedVisual",
        "options",
        "question",
      ],
    },
  },
  {
    name: "search_visual_media",
    description:
      "Busca tomas REALES y verificadas visualmente que coincidan con un producto, plato o acción concreta (ej. 'empanada', 'aji', 'local', 'arepa'). Si aún hay pocas coincidencias indexadas, escanea automáticamente un nuevo lote de miniaturas con visión IA y devuelve solo resultados reales con su descripción visual literal.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Qué buscas ver realmente en el fotograma (ej. 'empanada dorada', 'aji', 'fachada local')",
        },
        mediaKind: {
          type: Type.STRING,
          description: "ALL | VIDEO | PHOTO (por defecto ALL)",
        },
        maxScan: {
          type: Type.NUMBER,
          description: "Máximo de archivos nuevos a escanear si faltan coincidencias (por defecto 32, máx 48)",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "index_root_media",
    description:
      "Escanea e indexa visualmente (qué plato/producto, tipo de plano, rol ideal y puntuación) los archivos activos en Raíz del bloque para elegir tomas reales con precisión.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        maxAssets: {
          type: Type.NUMBER,
          description: "Máximo de archivos nuevos a analizar en este lote (default 16)",
        },
      },
    },
  },
  {
    name: "transform_clip",
    description:
      "Ajusta posición X/Y (%), escala/zoom (0.15-3.5), rotación (°) u opacidad (0-1) de un clip en V1, O1 o T1.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        clipId: { type: Type.STRING },
        xPercent: { type: Type.NUMBER },
        yPercent: { type: Type.NUMBER },
        scale: { type: Type.NUMBER },
        rotationDeg: { type: Type.NUMBER },
        opacity: { type: Type.NUMBER },
      },
      required: ["clipId"],
    },
  },
  {
    name: "duplicate_clip",
    description: "Duplica un clip existente en el timeline justo después del original.",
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
    const { blockId } = await context.params;
    const body = requestSchema.parse(await req.json());

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId },
      include: {
        client: { select: { id: true, name: true, businessType: true } },
        folders: { orderBy: [{ name: "asc" }, { createdAt: "asc" }] },
        assets: {
          where: { trashedAt: null },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!block) {
      return NextResponse.json(
        { success: false, error: "Bloque de contenido no encontrado" },
        { status: 404 }
      );
    }

    const access = await resolveStudioAccess(req, block.clientId, "WRITE");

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

    // Resolve or create persistent StudioChatThread for this block/project
    let activeThread = body.threadId
      ? await prisma.studioChatThread.findFirst({
          where: { id: body.threadId, contentBlockId: block.id },
        })
      : null;

    if (!activeThread) {
      activeThread = await prisma.studioChatThread.findFirst({
        where: {
          contentBlockId: block.id,
          ...(body.projectId ? { videoProjectId: body.projectId } : {}),
        },
        orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
      });
    }

    if (!activeThread) {
      activeThread = await prisma.studioChatThread.create({
        data: {
          contentBlockId: block.id,
          videoProjectId: body.projectId || null,
          title: "Principal",
          isDefault: true,
          createdBy: access.actorName || "Yoider",
        },
      });
    }

    let resolvedThreadTitle = activeThread.title;
    if (!activeThread.isDefault && activeThread.title === "Micro-chat") {
      const compactTitle = body.prompt
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 42);
      if (compactTitle) {
        resolvedThreadTitle = compactTitle;
        await prisma.studioChatThread.update({
          where: { id: activeThread.id },
          data: { title: resolvedThreadTitle },
        });
      }
    }

    const persistedUserMsg = await prisma.studioChatMessage.create({
      data: {
        threadId: activeThread.id,
        role: "user",
        text: body.prompt,
      },
    });

    const serializedBlock = serializeBlock(block);
    const brandboard = await prisma.clientBrandboard.findUnique({
      where: { clientId: block.clientId },
    });

    let workingComp: StudioComposition = normalizeStudioComposition(body.composition);
    const assetById = new Map(serializedBlock.assets.map((a) => [a.id, a]));
    const executedOps: Array<{ id: string; label: string; clipIds: string[] }> = [];
    let mediaMutated = false;
    let updatedBrandboardDto: StudioBrandboardDto | null = null;
    let cullingProposal: CullingProposal | null = null;
    let trashProposal: { assetIds: string[]; reason: string } | null = null;
    let trendBrief: ViralTrendBrief | null = null;
    let grillProposal: GrillSceneProposal | null = null;

    // Auto-index & topic-match Raíz del bloque thumbnails when planning scenes / grill-me
    const wantsVisualContext =
      /(grill-me|director|escena|empanad|arep|plato|comida|reel|montaje|indexa|busca.*(toma|foto|video|clip)|analiza.*(archivo|foto|video|raiz|medios))/i.test(
        body.prompt
      );
    let lastIndexInfo = "";
    const promptKeywords = extractVisualQueryKeywords(body.prompt);
    if (wantsVisualContext) {
      try {
        if (promptKeywords.length > 0) {
          const searchRes = await searchVisualMediaForQuery({
            blockId: block.id,
            clientId: block.clientId,
            apiKey,
            query: body.prompt,
            maxScan: 32,
            minMatches: 4,
          });
          if (searchRes.indexedNow > 0) {
            mediaMutated = true;
          }
          lastIndexInfo = `Búsqueda visual para "${promptKeywords.join(", ")}": ${searchRes.matches.length} coincidencias verificadas (indexados ahora ${searchRes.indexedNow}, total ${searchRes.totalIndexed}/${searchRes.totalAssets}).`;
        } else {
          const idxStats = await indexRootBlockAssetsWithGemini({
            blockId: block.id,
            clientId: block.clientId,
            apiKey,
            maxAssets: 24,
          });
          if (idxStats.indexedNow > 0) {
            mediaMutated = true;
            lastIndexInfo = `Indexados ahora ${idxStats.indexedNow} archivos nuevos de Raíz del bloque (${idxStats.alreadyIndexed}/${idxStats.totalRoot} con índice visual).`;
          }
        }
      } catch {
        // Non-fatal fallback
      }
    }

    const loadRootVisualCatalog = async (topicQuery?: string): Promise<string> => {
      const rootRows = await prisma.contentAsset.findMany({
        where: {
          contentBlockId: block.id,
          clientId: block.clientId,
          folderId: null,
          trashedAt: null,
          mediaKind: { in: ["PHOTO", "VIDEO"] },
        },
        select: {
          id: true,
          fileName: true,
          mediaKind: true,
          aiSummary: true,
          aiMetaJson: true,
          caption: true,
          sizeBytes: true,
        },
        orderBy: { createdAt: "desc" },
      });

      const keywords = extractVisualQueryKeywords(topicQuery ?? body.prompt);
      const norm = (s: string) =>
        s
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase();

      const indexedRows = rootRows.filter(
        (a) => typeof a.aiSummary === "string" && a.aiSummary.trim().length > 0
      );
      const unindexedCount = rootRows.length - indexedRows.length;

      const enriched = indexedRows.map((a) => {
        const meta = parseAssetVisualMeta(a.aiMetaJson);
        const tags = meta?.tags ?? [];
        const hay = norm(`${a.aiSummary ?? ""} ${tags.join(" ")} ${a.caption ?? ""} ${a.fileName}`);
        const hits = keywords.filter((k) => hay.includes(k));
        return {
          a,
          meta,
          tags,
          hits,
          score: meta?.visualScore ?? 6,
        };
      });

      const topicMatches = enriched
        .filter((x) => x.hits.length > 0)
        .sort((x, y) => {
          if (y.hits.length !== x.hits.length) return y.hits.length - x.hits.length;
          return y.score - x.score;
        });
      const topicMatchIds = new Set(topicMatches.map((x) => x.a.id));

      const others = enriched
        .filter((x) => !topicMatchIds.has(x.a.id))
        .sort((x, y) => y.score - x.score);

      const formatLine = ({ a, meta, tags }: (typeof enriched)[number]) => {
        const trimHint =
          meta?.bestStartSec !== undefined
            ? ` | tramo_recomendado=${meta.bestStartSec}s+${meta.bestDurationSec ?? 2.4}s`
            : "";
        const momentsHint =
          meta?.moments && meta.moments.length > 0
            ? ` | momentos=[${meta.moments
                .map((m) => `${m.startSec}-${m.endSec}s:${m.desc}`)
                .join("; ")}]`
            : "";
        return `* [${a.id}] ${a.fileName} (${a.mediaKind}${
          meta?.durationSec ? `, ${meta.durationSec}s` : ""
        }) -> VERIFICADO: "${a.aiSummary}" | tags=[${tags.join(", ")}] | plano=${meta?.shotType ?? "general"} | rol=${meta?.suggestedRole ?? "showcase"} | score=${meta?.visualScore ?? 6}/10${trimHint}${momentsHint}`;
      };

      const sections: string[] = [];
      if (keywords.length > 0) {
        if (topicMatches.length > 0) {
          sections.push(
            `🎯 COINCIDENCIAS VISUALES VERIFICADAS PARA (${keywords.join(", ")}):\n${topicMatches
              .slice(0, 25)
              .map(formatLine)
              .join("\n")}`
          );
        } else {
          sections.push(
            `⚠️ Aún hay 0 coincidencias verificadas para (${keywords.join(", ")}) entre los ${indexedRows.length} archivos analizados. Llama a \`search_visual_media\` con ese tema para escanear más lotes antes de proponer escenas.`
          );
        }
      }

      if (others.length > 0) {
        sections.push(
          `✅ OTRAS TOMAS VERIFICADAS VISUALMENTE EN RAÍZ (${indexedRows.length}/${rootRows.length} indexados):\n${others
            .slice(0, 40)
            .map(formatLine)
            .join("\n")}`
        );
      }

      if (unindexedCount > 0) {
        sections.push(
          `⏳ Quedan ${unindexedCount} archivos en Raíz aún SIN análisis visual (NO los propongas a ciegas en grill-me; llama a \`search_visual_media\` o \`index_root_media\` para analizarlos primero).`
        );
      }

      return sections.join("\n\n");
    };

    const rootVisualCatalog = await loadRootVisualCatalog();
    const subfolderAssets = serializedBlock.assets
      .filter((a) => a.folderId !== null)
      .slice(0, 35);

    const activeReferences = (
      await prisma.clientReferenceVideo.findMany({
        where: { clientId: block.clientId, isActive: true },
        orderBy: { createdAt: "desc" },
        take: 6,
      })
    ).map(serializeReferenceVideoRecord);

    const referencesSummary =
      activeReferences.length > 0
        ? activeReferences
            .map((ref) => {
              const selectedTraits = ref.analysis.traits
                .filter((t) => t.selected)
                .map((t) => `[${t.category}] ${t.label}: ${t.detail}`)
                .join(" | ");
              return `* Referencia "${ref.title}" (${ref.fileName}): ${ref.analysis.summary} Ritmo: ${ref.analysis.pacingSummary}. Rasgos ACTIVOS seleccionados por el usuario -> ${
                selectedTraits || "(Ningún rasgo seleccionado)"
              }`;
            })
            .join("\n")
        : "(Sin vídeos de referencia activos en el cerebro todavía)";

    const foldersSummary =
      block.folders.length > 0
        ? block.folders
            .map(
              (f) =>
                `* [${f.id}] ${f.name}${f.parentId ? ` (padre: ${f.parentId})` : " (en raíz)"}`
            )
            .join("\n")
        : "(Sin subcarpetas; todo está en raíz)";

    const systemInstruction = `Eres **Chron_0V4 Studio Copilot**, director de edición, gestor de archivos/carpetas, investigador de tendencias y especialista en Branding dentro del Studio para el proyecto "${workingComp.meta.title}" del cliente "${block.client.name}"${
      block.client.businessType ? ` (sector: ${block.client.businessType})` : ""
    }.
Reglas estrictas:
- Habla siempre en español, claro y directo.
- Para timeline (recortar, dividir, añadir textos, aplicar filtros, transformar/zoom, duplicar, montar Reel, formato): EJECUTA directamente las herramientas del timeline.
- Para organizar carpetas y archivos (crear subcarpetas, renombrar subcarpetas, mover archivos): EJECUTA directamente \`create_media_folder\`, \`rename_media_folder\` o \`move_media_assets\`.
- Para limpiar fotos repetidas / ráfagas / elegir Top 3 ("limpiar", "top 3", "repetidas"): ejecuta \`analyze_duplicate_bursts\`. Conserva las 3 mejores de cada ráfaga repetida sin crear subcarpetas salvo que el usuario lo pida expresamente, y nunca borres archivos por tu cuenta.
- Para eliminar o enviar a Papelera: NUNCA borres directamente; llama siempre a \`propose_trash_assets\` indicando los IDs exactos y confirmando al usuario cuántas fotos son (la papelera guarda los archivos 7 días).
- Para Branding / Personalización (colores, tipografía, filtro, pacing, marca de agua): ejecuta \`update_brandboard\` directamente.

MODO DIRECTOR IA (/grill-me) + CEREBRO DE REFERENCIAS + CATÁLOGO VISUAL REAL:
1. Cuando el usuario pida crear un vídeo viral, analizar tendencias o iniciar un grill-me por escenas:
   - Primero ejecuta \`research_viral_trends\` para investigar el algoritmo y formatos ganadores reales de ese concepto/nicho.
   - Si el Catálogo Visual Real de Raíz del bloque todavía tiene muchos archivos sin índice visual o el usuario pide escanear más tomas, llama a \`index_root_media\`.
   - Respeta EXCLUSIVAMENTE los rasgos marcados como ACTIVOS en el Cerebro de Vídeos de Referencia de abajo.
   - **REGLA OBLIGATORIA DE PRECISIÓN VISUAL (PROHIBIDO INVENTAR O CONFUNDIR PLATOS):**
     1. Antes de llamar a \`propose_grill_scene\`, si necesitas tomas de un tema/producto concreto (ej. "empanada", "ají", "bebida", "local") y no hay al menos 3 coincidencias verificadas en la sección 🎯 de abajo, DEBES llamar primero a \`search_visual_media(query="...")\` para escanear nuevos lotes de miniaturas hasta encontrar tomas reales de ese producto.
     2. **NUNCA** asignes un \`assetId\` cuya descripción \`VERIFICADO\` muestre otra cosa (por ejemplo, NUNCA propongas una foto de **arepa** diciendo que es una **empanada**). El \`label\` y \`visualNote\` de cada opción deben coincidir fielmente con lo que realmente se ve en su campo \`VERIFICADO\`.
     3. **NUNCA** elijas un archivo sin índice visual (\`VERIFICADO\`) para \`propose_grill_scene\`. Si tras llamar a \`search_visual_media\` siguen sin aparecer tomas reales del producto pedido, indícalo con total honestidad al usuario (mostrando qué sí apareció en los archivos escaneados y ofreciendo seguir escaneando más lotes o que el usuario cambie la toma desde el selector de la tarjeta).
     4. En cada \`optionItems[i]\`, incluye su \`assetId\` real verificado, un \`label\` descriptivo fiel a la imagen y su \`visualNote\`, además de listar esos mismos \`assetId\` en \`suggestedAssetIds\`.
   - **REGLA ANTI-CLICHÉ Y MOTOR REMOTION:**
     - PROHIBIDO escribir copys genéricos de IA como "¿Buscas las mejores...?", "Crujientes por fuera y jugosas por dentro" o frases largas de anuncio tradicional. Usa subtítulos **cortos (3 a 6 palabras)**, naturales, con gancho sensorial, POV o curiosidad real (ej. "El sonido de esta empanada", "Recién salidas, con ají casero", "Imposible comerse solo una").
     - Cuando el usuario pida montar un Reel completo o terminar el montaje, usa \`build_viral_reel\` con la plantilla Remotion adecuada (\`gastro-fast\`, \`hormozi-punch\`, \`editorial-clean\` o \`dark-fantasy\`) y pasa siempre \`trimStartSec\` tomado de \`tramo_recomendado\` para cortar directo a la mejor acción del vídeo.
   - Avanza **escena por escena (1 recorte por turno)** llamando a \`propose_grill_scene\` para que el usuario elija qué toma real usar, modifique el guión/descripción o apruebe antes de pasar a la siguiente escena.
2. Cuando el usuario apruebe o edite una escena del grill-me:
   - Llama INMEDIATAMENTE a \`add_script_block\` para guardar ese bloque confirmado en la pista **S1 Guión (IA)** y, usando el \`assetId\` elegido por el usuario (o el de \`suggestedAssetIds\`), añade también su clip visual en \`V1\` y subtítulo en \`T1\` (aplicando zoom/encuadre con \`transform_clip\` si los rasgos activos lo indican).
   - Luego, si aún faltan escenas según \`totalScenes\` y no era la última, llama a \`propose_grill_scene\` con la siguiente escena (sceneIndex + 1). Si ya es la última escena o el usuario pide terminar y montar el vídeo completo, sincroniza toda la pista \`V1\` + \`O1\` + \`T1\` según los bloques de \`S1\` confirmados.

${lastIndexInfo ? `- Estado de indexación visual: ${lastIndexInfo}\n` : ""}- Cerebro de Vídeos de Referencia activos:
${referencesSummary}
- Usa ÚNICAMENTE \`assetId\`, \`folderId\` y \`clipId\` reales listados abajo.
- Composición actual:
${JSON.stringify(workingComp)}
- Subcarpetas existentes:
${foldersSummary}
- CATÁLOGO VISUAL REAL DE RAÍZ DEL BLOQUE (priorizado por puntuación e índice visual):
${rootVisualCatalog || "(Sin archivos en Raíz del bloque)"}
${
  subfolderAssets.length > 0
    ? `- Archivos en subcarpetas:\n${subfolderAssets
        .map(
          (a) =>
            `* [${a.id}] ${a.fileName} (${a.mediaKind}, carpeta=${a.folderId})`
        )
        .join("\n")}`
    : ""
}
- Brandboard actual del cliente: ${
      brandboard
        ? `primary=${brandboard.primaryColor}, accent=${brandboard.accentColor}, tertiary=${brandboard.tertiaryColor}, font=${brandboard.fontFamily}, filtro=${brandboard.defaultFilter}, pacing=${brandboard.pacingPreset}, estilo=${brandboard.stylePrompt ?? ""}`
        : "primary=#1b082d, accent=#d7bdec, tertiary=#d1c5b6, font=Silkscreen, filtro=none, pacing=reels-fast"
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
          return await withTimeout(
            ai.models.generateContent({
              model,
              contents: conv,
              config: {
                systemInstruction,
                tools: [{ functionDeclarations: STUDIO_TOOL_DECLARATIONS }],
                ...(supportsZeroThinkingBudget(model)
                  ? { thinkingConfig: { thinkingBudget: 0 } }
                  : {}),
              },
            }),
            30_000,
            `Copilot (${model})`
          );
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          console.warn("[studio/ai] model fallback", {
            model,
            err: msg.slice(0, 180),
          });
          if (
            !/(404|NOT_FOUND|503|UNAVAILABLE|429|RESOURCE_EXHAUSTED|Timeout)/i.test(
              msg
            )
          ) {
            throw err;
          }
        }
      }
      throw lastErr ?? new Error("No se pudo conectar con Gemini.");
    };

    for (let round = 0; round < 6; round++) {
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
            const dbMetaRow = await prisma.contentAsset.findUnique({
              where: { id: asset.id },
              select: { aiMetaJson: true },
            });
            const parsedMeta = parseAssetVisualMeta(dbMetaRow?.aiMetaJson);
            const resolvedTrimStart =
              typeof args.trimStartSec === "number"
                ? args.trimStartSec
                : parsedMeta?.bestStartSec ?? 0;
            const resolvedDuration =
              typeof args.durationSec === "number"
                ? args.durationSec
                : parsedMeta?.bestDurationSec ??
                  (asset.mediaKind === "VIDEO" ? 3.0 : 2.5);
            const res = applyStudioOperation(workingComp, {
              type: "add_clip_to_track",
              assetId: asset.id,
              label: asset.fileName,
              kind: asset.mediaKind === "VIDEO" ? "video" : "image",
              trackId: (args.trackId as StudioTrackId | undefined) ?? "V1",
              startSec:
                typeof args.startSec === "number" ? args.startSec : undefined,
              trimStartSec: resolvedTrimStart,
              durationSec: resolvedDuration,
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
        } else if (name === "set_template") {
          const tpl = String(args.templateId ?? "gastro-fast") as StudioTemplateId;
          const validTpls: StudioTemplateId[] = [
            "gastro-fast",
            "hormozi-punch",
            "editorial-clean",
            "dark-fantasy",
          ];
          const safeTpl = validTpls.includes(tpl) ? tpl : "gastro-fast";
          const res = applyStudioOperation(workingComp, {
            type: "set_template",
            templateId: safeTpl,
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Plantilla aplicada";
        } else if (name === "build_viral_reel") {
          const rawScenes = Array.isArray(args.scenes) ? args.scenes : [];
          const requestedIds = rawScenes
            .map((s) =>
              s && typeof s === "object"
                ? String((s as Record<string, unknown>).assetId ?? "").trim()
                : ""
            )
            .filter((id) => id && assetById.has(id));
          const dbMetaRows =
            requestedIds.length > 0
              ? await prisma.contentAsset.findMany({
                  where: { id: { in: requestedIds } },
                  select: { id: true, aiMetaJson: true },
                })
              : [];
          const metaById = new Map(
            dbMetaRows.map((r) => [r.id, parseAssetVisualMeta(r.aiMetaJson)])
          );

          const validScenes = rawScenes
            .map((raw) => {
              if (!raw || typeof raw !== "object") return null;
              const obj = raw as Record<string, unknown>;
              const id = String(obj.assetId ?? "").trim();
              const asset = assetById.get(id);
              if (!asset) return null;
              const meta = metaById.get(id);
              return {
                assetId: asset.id,
                label: asset.fileName,
                kind: (asset.mediaKind === "VIDEO" ? "video" : "image") as
                  | "video"
                  | "image",
                trimStartSec:
                  typeof obj.trimStartSec === "number"
                    ? obj.trimStartSec
                    : meta?.bestStartSec ?? 0,
                durationSec:
                  typeof obj.durationSec === "number"
                    ? obj.durationSec
                    : meta?.bestDurationSec ?? 2.4,
                transitionIn: obj.transitionIn as StudioTransition | undefined,
                captionText:
                  typeof obj.captionText === "string"
                    ? obj.captionText
                    : undefined,
                role:
                  typeof obj.role === "string"
                    ? sanitizeScriptRole(obj.role)
                    : undefined,
                scale: typeof obj.scale === "number" ? obj.scale : undefined,
              };
            })
            .filter((x): x is NonNullable<typeof x> => x !== null)
            .slice(0, 10);

          if (validScenes.length === 0) {
            resultMsg = "Ningún assetId válido encontrado para montar el Reel.";
          } else {
            const tplRaw = String(args.templateId ?? "gastro-fast") as StudioTemplateId;
            const validTpls: StudioTemplateId[] = [
              "gastro-fast",
              "hormozi-punch",
              "editorial-clean",
              "dark-fantasy",
            ];
            const res = applyStudioOperation(workingComp, {
              type: "build_viral_reel",
              templateId: validTpls.includes(tplRaw) ? tplRaw : "gastro-fast",
              scenes: validScenes,
            });
            workingComp = res.composition;
            res.appliedLabels.forEach((label, idx) =>
              executedOps.push({
                id: `${Date.now()}_${executedOps.length}_${idx}`,
                label,
                clipIds: res.affectedClipIds,
              })
            );
            resultMsg = res.appliedLabels.join("; ") || "Reel viral montado";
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
            clipId: typeof args.clipId === "string" && args.clipId.trim() ? args.clipId.trim() : undefined,
            applyToAll: typeof args.applyToAll === "boolean" ? args.applyToAll : undefined,
            trackId: args.trackId as StudioTrackId | undefined,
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
        } else if (name === "update_text_style") {
          const res = applyStudioOperation(workingComp, {
            type: "update_text_style",
            clipId: typeof args.clipId === "string" && args.clipId.trim() ? args.clipId.trim() : undefined,
            applyToAll: typeof args.applyToAll === "boolean" ? args.applyToAll : undefined,
            textContent: typeof args.textContent === "string" ? args.textContent : undefined,
            textColor: typeof args.textColor === "string" ? args.textColor : undefined,
            textBg: typeof args.textBg === "string" ? args.textBg : undefined,
            textStrokeColor:
              typeof args.textStrokeColor === "string" ? args.textStrokeColor : undefined,
            textStrokeWidth:
              typeof args.textStrokeWidth === "number" ? args.textStrokeWidth : undefined,
            fontSize: typeof args.fontSize === "number" ? args.fontSize : undefined,
            yPercent: typeof args.yPercent === "number" ? args.yPercent : undefined,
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
          resultMsg = res.appliedLabels.join("; ") || "Subtítulos actualizados";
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
            textColor: typeof args.textColor === "string" ? args.textColor : undefined,
            textBg: typeof args.textBg === "string" ? args.textBg : undefined,
            textStrokeColor:
              typeof args.textStrokeColor === "string" ? args.textStrokeColor : undefined,
            textStrokeWidth:
              typeof args.textStrokeWidth === "number" ? args.textStrokeWidth : undefined,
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
        } else if (name === "analyze_duplicate_bursts") {
          const folderFilter =
            typeof args.folderId === "string" && args.folderId.trim()
              ? args.folderId.trim()
              : null;
          cullingProposal = await analyzeDuplicateBursts({
            assets: block.assets.map((a) => ({
              id: a.id,
              fileName: a.fileName,
              storagePath: a.storagePath,
              mediaKind: a.mediaKind,
              folderId: a.folderId,
            })),
            folderId: folderFilter,
            maxKeepPerGroup: 3,
            apiKey,
          });
          executedOps.push({
            id: `${Date.now()}_${executedOps.length}_cull`,
            label: `Escaneadas ${cullingProposal.totalScanned} fotos · ${cullingProposal.repeatedGroupsCount} ráfagas`,
            clipIds: [],
          });
          resultMsg = JSON.stringify({
            totalScanned: cullingProposal.totalScanned,
            repeatedGroupsCount: cullingProposal.repeatedGroupsCount,
            totalKeep: cullingProposal.totalKeep,
            totalDiscard: cullingProposal.totalDiscard,
            groups: cullingProposal.groups.map((g) => ({
              label: g.label,
              keepCount: g.keepIds.length,
              discardCount: g.discardIds.length,
              reason: g.reason,
            })),
          });
        } else if (name === "create_media_folder") {
          const folderName = String(args.name ?? "").trim();
          const parentId =
            typeof args.parentId === "string" && args.parentId.trim()
              ? args.parentId.trim()
              : null;
          if (!folderName) {
            resultMsg = "Nombre de carpeta vacío";
          } else {
            const created = await createContentFolder({
              clientId: block.clientId,
              blockId: block.id,
              rawInput: { name: folderName, parentId },
              actorName: access.actorName,
            });
            mediaMutated = true;
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_mkdir`,
              label: `Subcarpeta "${created.name}" creada`,
              clipIds: [],
            });
            resultMsg = `Subcarpeta creada con id="${created.id}" y nombre="${created.name}"`;
          }
        } else if (name === "rename_media_folder") {
          const folderId = String(args.folderId ?? "").trim();
          const folderName = String(args.name ?? "").trim();
          if (!folderId || !folderName) {
            resultMsg = "Faltan folderId o name";
          } else {
            const updated = await updateContentFolder({
              clientId: block.clientId,
              blockId: block.id,
              rawInput: { id: folderId, name: folderName },
            });
            mediaMutated = true;
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_ren`,
              label: `Carpeta renombrada a "${updated.name}"`,
              clipIds: [],
            });
            resultMsg = `Carpeta renombrada a "${updated.name}"`;
          }
        } else if (name === "move_media_assets") {
          const rawIds = Array.isArray(args.assetIds)
            ? args.assetIds.map((id) => String(id))
            : [];
          const targetFolderId =
            typeof args.targetFolderId === "string" &&
            args.targetFolderId.trim()
              ? args.targetFolderId.trim()
              : null;
          const movedCount = await moveContentAssetsBatch(
            block.clientId,
            block.id,
            rawIds,
            targetFolderId
          );
          mediaMutated = movedCount > 0 || mediaMutated;
          executedOps.push({
            id: `${Date.now()}_${executedOps.length}_mv`,
            label: `${movedCount} archivo(s) movido(s)`,
            clipIds: [],
          });
          resultMsg = `${movedCount} archivo(s) movido(s) correctamente`;
        } else if (name === "propose_trash_assets") {
          const requestedIds = Array.isArray(args.assetIds)
            ? args.assetIds.map((id) => String(id))
            : [];
          const validIds = Array.from(
            new Set(requestedIds.filter((id) => assetById.has(id)))
          );
          if (validIds.length === 0) {
            resultMsg = "Ninguno de los assetIds propuestos está activo en la carpeta.";
          } else {
            trashProposal = {
              assetIds: validIds,
              reason:
                typeof args.reason === "string" && args.reason.trim()
                  ? args.reason.trim()
                  : "Limpieza solicitada por el usuario",
            };
            resultMsg = `Propuesta creada para confirmar el envío de ${validIds.length} archivo(s) a la Papelera (7 días). No borres nada todavía; espera confirmación del botón.`;
          }
        } else if (name === "update_brandboard") {
          const bInput = {
            primaryColor:
              typeof args.primaryColor === "string" ? args.primaryColor : undefined,
            accentColor:
              typeof args.accentColor === "string" ? args.accentColor : undefined,
            tertiaryColor:
              typeof args.tertiaryColor === "string" ? args.tertiaryColor : undefined,
            fontFamily:
              typeof args.fontFamily === "string" ? args.fontFamily : undefined,
            captionPreset:
              typeof args.captionPreset === "string"
                ? (args.captionPreset as CaptionPreset)
                : undefined,
            defaultFilter:
              typeof args.defaultFilter === "string" ? args.defaultFilter : undefined,
            pacingPreset:
              typeof args.pacingPreset === "string" ? args.pacingPreset : undefined,
            watermarkAssetId:
              typeof args.watermarkAssetId === "string"
                ? args.watermarkAssetId.trim() || null
                : undefined,
            stylePrompt:
              typeof args.stylePrompt === "string" ? args.stylePrompt : undefined,
          };

          const upserted = await prisma.clientBrandboard.upsert({
            where: { clientId: block.clientId },
            create: {
              clientId: block.clientId,
              primaryColor: bInput.primaryColor ?? "#1b082d",
              accentColor: bInput.accentColor ?? "#d7bdec",
              tertiaryColor: bInput.tertiaryColor ?? "#d1c5b6",
              fontFamily: bInput.fontFamily ?? "Silkscreen",
              captionStyleJson: JSON.stringify({
                preset: bInput.captionPreset ?? "dark-fantasy-lilac",
              }),
              defaultFilter: bInput.defaultFilter ?? "dark-fantasy",
              pacingPreset: bInput.pacingPreset ?? "reels-fast",
              watermarkAssetId: bInput.watermarkAssetId ?? null,
              stylePrompt: bInput.stylePrompt ?? null,
            },
            update: {
              ...(bInput.primaryColor !== undefined
                ? { primaryColor: bInput.primaryColor }
                : {}),
              ...(bInput.accentColor !== undefined
                ? { accentColor: bInput.accentColor }
                : {}),
              ...(bInput.tertiaryColor !== undefined
                ? { tertiaryColor: bInput.tertiaryColor }
                : {}),
              ...(bInput.fontFamily !== undefined
                ? { fontFamily: bInput.fontFamily }
                : {}),
              ...(bInput.captionPreset !== undefined
                ? {
                    captionStyleJson: JSON.stringify({
                      preset: bInput.captionPreset,
                    }),
                  }
                : {}),
              ...(bInput.defaultFilter !== undefined
                ? { defaultFilter: bInput.defaultFilter }
                : {}),
              ...(bInput.pacingPreset !== undefined
                ? { pacingPreset: bInput.pacingPreset }
                : {}),
              ...(bInput.watermarkAssetId !== undefined
                ? { watermarkAssetId: bInput.watermarkAssetId }
                : {}),
              ...(bInput.stylePrompt !== undefined
                ? { stylePrompt: bInput.stylePrompt }
                : {}),
            },
          });

          updatedBrandboardDto = {
            id: upserted.id,
            clientId: upserted.clientId,
            primaryColor: upserted.primaryColor,
            accentColor: upserted.accentColor,
            tertiaryColor: upserted.tertiaryColor,
            fontFamily: upserted.fontFamily,
            captionStyleJson: upserted.captionStyleJson,
            defaultFilter: upserted.defaultFilter,
            pacingPreset: upserted.pacingPreset,
            watermarkAssetId: upserted.watermarkAssetId,
            stylePrompt: upserted.stylePrompt,
          };

          if (args.applyToTimeline !== false) {
            const styled = applyStudioOperation(workingComp, {
              type: "apply_brandboard_style",
              brandStyle: {
                primaryColor: upserted.primaryColor,
                accentColor: upserted.accentColor,
                tertiaryColor: upserted.tertiaryColor,
                fontFamily: upserted.fontFamily,
                defaultFilter: upserted.defaultFilter as StudioFilterPreset,
                ...(bInput.captionPreset
                  ? { captionPreset: bInput.captionPreset }
                  : {}),
              },
            });
            workingComp = styled.composition;
          }

          executedOps.push({
            id: `${Date.now()}_${executedOps.length}_brand`,
            label: "Branding de marca actualizado",
            clipIds: [],
          });
          resultMsg = "Branding del cliente actualizado y aplicado en vivo.";
        } else if (name === "research_viral_trends") {
          const concept =
            typeof args.concept === "string" && args.concept.trim()
              ? args.concept.trim()
              : block.client.businessType || block.client.name;
          trendBrief = await researchViralTrendsWithGemini({
            concept,
            platform:
              typeof args.platform === "string" ? args.platform : undefined,
            cityOrNiche:
              typeof args.cityOrNiche === "string"
                ? args.cityOrNiche
                : undefined,
            apiKey,
          });
          executedOps.push({
            id: `${Date.now()}_${executedOps.length}_trends`,
            label: `Tendencias analizadas (${trendBrief.concept})`,
            clipIds: [],
          });
          resultMsg = `Investigación completada: ${JSON.stringify(trendBrief)}`;
        } else if (name === "add_script_block") {
          const res = applyStudioOperation(workingComp, {
            type: "add_script_block",
            label: String(args.label ?? "Escena S1").slice(0, 140),
            scriptRole: sanitizeScriptRole(args.scriptRole),
            scriptNotes: String(args.scriptNotes ?? ""),
            visualDirection:
              typeof args.visualDirection === "string"
                ? args.visualDirection
                : undefined,
            referenceTag:
              typeof args.referenceTag === "string"
                ? args.referenceTag
                : undefined,
            trendSource:
              typeof args.trendSource === "string" ? args.trendSource : undefined,
            startSec:
              typeof args.startSec === "number" ? args.startSec : undefined,
            durationSec:
              typeof args.durationSec === "number" ? args.durationSec : undefined,
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Bloque añadido en S1";
        } else if (name === "update_script_block") {
          const res = applyStudioOperation(workingComp, {
            type: "update_script_block",
            clipId: String(args.clipId ?? ""),
            label: typeof args.label === "string" ? args.label : undefined,
            scriptRole:
              typeof args.scriptRole === "string"
                ? sanitizeScriptRole(args.scriptRole)
                : undefined,
            scriptNotes:
              typeof args.scriptNotes === "string"
                ? args.scriptNotes
                : undefined,
            visualDirection:
              typeof args.visualDirection === "string"
                ? args.visualDirection
                : undefined,
            referenceTag:
              typeof args.referenceTag === "string"
                ? args.referenceTag
                : undefined,
            trendSource:
              typeof args.trendSource === "string" ? args.trendSource : undefined,
            startSec:
              typeof args.startSec === "number" ? args.startSec : undefined,
            durationSec:
              typeof args.durationSec === "number" ? args.durationSec : undefined,
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Bloque S1 actualizado";
        } else if (name === "search_visual_media") {
          const queryStr = String(args.query ?? "").trim() || body.prompt;
          const mediaKindArg =
            args.mediaKind === "VIDEO" || args.mediaKind === "PHOTO"
              ? args.mediaKind
              : "ALL";
          const maxScanArg =
            typeof args.maxScan === "number" ? args.maxScan : 32;
          const searchRes = await searchVisualMediaForQuery({
            blockId: block.id,
            clientId: block.clientId,
            apiKey,
            query: queryStr,
            mediaKind: mediaKindArg,
            maxScan: maxScanArg,
            minMatches: 4,
          });
          if (searchRes.indexedNow > 0) {
            mediaMutated = true;
          }
          executedOps.push({
            id: `${Date.now()}_${executedOps.length}_vsearch`,
            label: `Búsqueda visual "${queryStr.slice(0, 26)}": ${searchRes.matches.length} coincidencia(s) (${searchRes.totalIndexed}/${searchRes.totalAssets})`,
            clipIds: [],
          });
          if (searchRes.matches.length > 0) {
            const lines = searchRes.matches
              .slice(0, 14)
              .map(
                (m) =>
                  `* [${m.id}] ${m.fileName} (${m.mediaKind}) -> VERIFICADO: "${m.aiSummary}" | tags=[${m.tags.join(", ")}] | plano=${m.shotType} | rol=${m.suggestedRole} | score=${m.visualScore}/10`
              )
              .join("\n");
            resultMsg = `Encontradas ${searchRes.matches.length} tomas REALES verificadas para "${queryStr}" (indexados ahora ${searchRes.indexedNow}, total ${searchRes.totalIndexed}/${searchRes.totalAssets}):\n${lines}`;
          } else {
            const fallbackLines = searchRes.topIndexedFallback
              .slice(0, 8)
              .map(
                (m) =>
                  `* [${m.id}] ${m.fileName} (${m.mediaKind}) -> VERIFICADO: "${m.aiSummary}" | tags=[${m.tags.join(", ")}]`
              )
              .join("\n");
            const remaining = Math.max(0, searchRes.totalAssets - searchRes.totalIndexed);
            resultMsg = `No se encontraron coincidencias literales para "${queryStr}" en los ${searchRes.totalIndexed}/${searchRes.totalAssets} archivos analizados (quedan ${remaining} sin escanear). Lo que SÍ apareció en los archivos verificados:\n${fallbackLines || "(ninguno)"}\nNO etiquetes ninguno de estos archivos como "${queryStr}" si no corresponde; puedes llamar a search_visual_media de nuevo para escanear otro lote o avisar al usuario honestamente.`;
          }
        } else if (name === "index_root_media") {
          const stats = await indexRootBlockAssetsWithGemini({
            blockId: block.id,
            clientId: block.clientId,
            apiKey,
            maxAssets:
              typeof args.maxAssets === "number" ? args.maxAssets : 24,
          });
          if (stats.indexedNow > 0) {
            mediaMutated = true;
          }
          const refreshedCatalog = await loadRootVisualCatalog();
          executedOps.push({
            id: `${Date.now()}_${executedOps.length}_idx`,
            label: `Medios indexados (${stats.alreadyIndexed}/${stats.totalRoot})`,
            clipIds: [],
          });
          resultMsg = `Indexados ${stats.indexedNow} archivos nuevos (${stats.alreadyIndexed}/${stats.totalRoot} con índice visual). Catálogo actualizado de Raíz del bloque:\n${refreshedCatalog}`;
        } else if (name === "propose_grill_scene") {
          const rawOptionItems = Array.isArray(args.optionItems)
            ? args.optionItems
            : [];
          const candidateIds = new Set<string>();
          for (const raw of rawOptionItems) {
            if (raw && typeof raw === "object") {
              const id = String((raw as Record<string, unknown>).assetId ?? "").trim();
              if (id && assetById.has(id)) candidateIds.add(id);
            }
          }
          if (Array.isArray(args.suggestedAssetIds)) {
            for (const rawId of args.suggestedAssetIds) {
              const id = String(rawId ?? "").trim();
              if (id && assetById.has(id)) candidateIds.add(id);
            }
          }

          const freshDbAssets =
            candidateIds.size > 0
              ? await prisma.contentAsset.findMany({
                  where: { id: { in: Array.from(candidateIds) } },
                  select: { id: true, fileName: true, aiSummary: true },
                })
              : [];
          const freshById = new Map(freshDbAssets.map((a) => [a.id, a]));

          const optionItems: GrillSceneOptionItem[] = rawOptionItems
            .map((raw): GrillSceneOptionItem | null => {
              if (!raw || typeof raw !== "object") return null;
              const obj = raw as Record<string, unknown>;
              const label = String(obj.label ?? "").trim();
              if (!label) return null;
              const rawId =
                typeof obj.assetId === "string" ? obj.assetId.trim() : "";
              const assetId = rawId && assetById.has(rawId) ? rawId : undefined;
              const dbAsset = assetId ? freshById.get(assetId) : undefined;
              const visualNote =
                typeof obj.visualNote === "string" && obj.visualNote.trim()
                  ? obj.visualNote.trim().slice(0, 220)
                  : undefined;
              return {
                label: label.slice(0, 140),
                assetId,
                fileName: dbAsset?.fileName ?? (assetId ? assetById.get(assetId)?.fileName : undefined),
                visualNote,
                verifiedSummary: dbAsset?.aiSummary?.trim() || undefined,
              };
            })
            .filter((x): x is GrillSceneOptionItem => x !== null)
            .slice(0, 4);

          const rawSuggested = Array.isArray(args.suggestedAssetIds)
            ? args.suggestedAssetIds.map(String)
            : [];
          const combinedSuggested = new Set<string>(
            rawSuggested.filter((id) => assetById.has(id))
          );
          for (const opt of optionItems) {
            if (opt.assetId) combinedSuggested.add(opt.assetId);
          }

          const rawOptions = Array.isArray(args.options)
            ? args.options.map(String).filter(Boolean).slice(0, 4)
            : optionItems.map((o) => o.label);

          grillProposal = {
            sceneIndex: Math.max(1, Number(args.sceneIndex ?? 1)),
            totalScenes: Math.max(1, Number(args.totalScenes ?? 4)),
            role: sanitizeScriptRole(args.role),
            title: String(args.title ?? "Escena propuesta").slice(0, 120),
            durationSec: Math.max(
              0.8,
              Math.min(30, Number(args.durationSec ?? 2.5))
            ),
            proposedScript: String(args.proposedScript ?? ""),
            proposedVisual: String(args.proposedVisual ?? ""),
            suggestedAssetIds: Array.from(combinedSuggested),
            options: rawOptions,
            optionItems: optionItems.length > 0 ? optionItems : undefined,
            question: String(
              args.question ?? "¿Apruebas esta escena o quieres ajustar el texto/ritmo?"
            ),
            referenceTag:
              typeof args.referenceTag === "string"
                ? args.referenceTag
                : undefined,
            trendSource:
              typeof args.trendSource === "string"
                ? args.trendSource
                : undefined,
          };
          executedOps.push({
            id: `${Date.now()}_${executedOps.length}_grill`,
            label: `Escena ${grillProposal.sceneIndex}/${grillProposal.totalScenes} lista para validar`,
            clipIds: [],
          });
          resultMsg =
            "Tarjeta interactiva de grill-me mostrada al usuario. NO llames más herramientas en este turno; responde brevemente invitando al usuario a elegir una toma real, editar el guión si quiere y pulsar Aprobar escena -> S1.";
        } else if (name === "transform_clip") {
          const res = applyStudioOperation(workingComp, {
            type: "transform_clip",
            clipId: String(args.clipId ?? ""),
            xPercent:
              typeof args.xPercent === "number" ? args.xPercent : undefined,
            yPercent:
              typeof args.yPercent === "number" ? args.yPercent : undefined,
            scale: typeof args.scale === "number" ? args.scale : undefined,
            rotationDeg:
              typeof args.rotationDeg === "number"
                ? args.rotationDeg
                : undefined,
            opacity: typeof args.opacity === "number" ? args.opacity : undefined,
          });
          workingComp = res.composition;
          res.appliedLabels.forEach((label, idx) =>
            executedOps.push({
              id: `${Date.now()}_${executedOps.length}_${idx}`,
              label,
              clipIds: res.affectedClipIds,
            })
          );
          resultMsg = res.appliedLabels.join("; ") || "Transformación aplicada";
        } else if (name === "duplicate_clip") {
          const res = applyStudioOperation(workingComp, {
            type: "duplicate_clip",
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
          resultMsg = res.appliedLabels.join("; ") || "Clip duplicado";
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

    workingComp = normalizeStudioComposition(workingComp);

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

    let mediaState: {
      folders: NonNullable<ReturnType<typeof serializeBlock>["folders"]>;
      assets: ReturnType<typeof serializeBlock>["assets"];
      trashedAssets: ReturnType<typeof serializeBlock>["assets"];
    } | undefined;
    if (mediaMutated) {
      const latestBlock = await prisma.contentBlock.findUnique({
        where: { id: block.id },
        include: {
          folders: { orderBy: [{ name: "asc" }, { createdAt: "asc" }] },
          assets: { orderBy: { createdAt: "desc" } },
        },
      });
      if (latestBlock) {
        const ser = serializeBlock(latestBlock);
        mediaState = {
          folders: ser.folders ?? [],
          assets: ser.assets,
          trashedAssets: latestBlock.assets
            .filter((a) => Boolean(a.trashedAt))
            .map(serializeAsset),
        };
      }
    }

    const assistantMeta = {
      operations: executedOps,
      ...(cullingProposal ? { cullingProposal } : {}),
      ...(trashProposal ? { trashProposal } : {}),
      ...(trendBrief ? { trendBrief } : {}),
      ...(grillProposal ? { grillProposal } : {}),
    };

    const persistedAssistantMsg = await prisma.studioChatMessage.create({
      data: {
        threadId: activeThread.id,
        role: "assistant",
        text: finalText,
        metaJson: JSON.stringify(assistantMeta),
      },
    });

    await prisma.studioChatThread.update({
      where: { id: activeThread.id },
      data: { updatedAt: new Date() },
    });

    return NextResponse.json({
      success: true,
      data: {
        threadId: activeThread.id,
        threadTitle: resolvedThreadTitle,
        userMessageId: persistedUserMsg.id,
        assistantMessageId: persistedAssistantMsg.id,
        reply: finalText,
        composition: workingComp,
        operations: executedOps,
        cullingProposal,
        trashProposal,
        trendBrief,
        grillProposal,
        brandboard: updatedBrandboardDto,
        mediaState,
      },
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const msg =
      error instanceof Error ? error.message : "Error en el Copiloto IA";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
