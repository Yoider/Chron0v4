import fsp from "node:fs/promises";
import { GoogleGenAI, type Part } from "@google/genai";

export type ReferenceTraitCategory =
  | "cuts"
  | "typography"
  | "zoom"
  | "hook"
  | "color"
  | "audio"
  | "pacing";

export interface ReferenceStyleTrait {
  id: string;
  category: ReferenceTraitCategory;
  label: string;
  detail: string;
  selected: boolean;
}

export interface ReferenceSceneBeat {
  startSec: number;
  endSec: number;
  role: string;
  note: string;
}

export interface ReferenceVideoAnalysis {
  summary: string;
  pacingSummary: string;
  aspectRatio?: string;
  traits: ReferenceStyleTrait[];
  sceneStructure: ReferenceSceneBeat[];
}

export interface ClientReferenceVideoDto {
  id: string;
  clientId: string;
  contentBlockId: string | null;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sourceUrl: string | null;
  userNotes: string | null;
  analysis: ReferenceVideoAnalysis;
  isActive: boolean;
  uploadedBy: string;
  createdAt: string;
}

export interface ViralTrendBrief {
  concept: string;
  platform: string;
  algorithmInsights: string[];
  viralFormats: Array<{
    name: string;
    hookFormula: string;
    pacing: string;
    avgCutSec: string;
    whyItWorks: string;
  }>;
  recommendedStructure: Array<{
    role: string;
    durationSec: number;
    tip: string;
  }>;
  sources: Array<{
    title: string;
    url: string;
  }>;
}

const VALID_CATEGORIES = new Set<ReferenceTraitCategory>([
  "cuts",
  "typography",
  "zoom",
  "hook",
  "color",
  "audio",
  "pacing",
]);

const GEMINI_MULTIMODAL_MODELS = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.8-flash",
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

function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Try extracting the outermost JSON object
  }

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      const sliced = cleaned.slice(firstBrace, lastBrace + 1);
      const parsed = JSON.parse(sliced) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function normalizeTraitCategory(raw: unknown): ReferenceTraitCategory {
  const val = String(raw ?? "").toLowerCase().trim();
  if (VALID_CATEGORIES.has(val as ReferenceTraitCategory)) {
    return val as ReferenceTraitCategory;
  }
  if (val.includes("tipograf") || val.includes("text") || val.includes("font")) {
    return "typography";
  }
  if (val.includes("cut") || val.includes("recort") || val.includes("corte")) {
    return "cuts";
  }
  if (val.includes("zoom") || val.includes("encuadre") || val.includes("cam")) {
    return "zoom";
  }
  if (val.includes("hook") || val.includes("gancho")) {
    return "hook";
  }
  if (val.includes("color") || val.includes("filtro") || val.includes("luz")) {
    return "color";
  }
  if (val.includes("audio") || val.includes("music") || val.includes("sonido")) {
    return "audio";
  }
  return "pacing";
}

export function normalizeReferenceAnalysis(
  rawAnalysis: unknown,
  selectedTraitIds?: string[] | null,
  fallbackTitle = "Referencia"
): ReferenceVideoAnalysis {
  const obj =
    rawAnalysis && typeof rawAnalysis === "object"
      ? (rawAnalysis as Record<string, unknown>)
      : {};

  const selectedSet =
    Array.isArray(selectedTraitIds) && selectedTraitIds.length > 0
      ? new Set(selectedTraitIds.map(String))
      : null;

  const rawTraits = Array.isArray(obj.traits) ? obj.traits : [];
  const traits: ReferenceStyleTrait[] = rawTraits
    .map((item, idx) => {
      if (!item || typeof item !== "object") return null;
      const t = item as Record<string, unknown>;
      const id =
        typeof t.id === "string" && t.id.trim()
          ? t.id.trim()
          : `trait_${idx + 1}`;
      const label =
        typeof t.label === "string" && t.label.trim()
          ? t.label.trim().slice(0, 72)
          : `Rasgo ${idx + 1}`;
      const detail =
        typeof t.detail === "string" && t.detail.trim()
          ? t.detail.trim().slice(0, 260)
          : label;
      const selected =
        selectedSet !== null
          ? selectedSet.has(id)
          : typeof t.selected === "boolean"
            ? t.selected
            : true;
      return {
        id,
        category: normalizeTraitCategory(t.category),
        label,
        detail,
        selected,
      };
    })
    .filter((t): t is ReferenceStyleTrait => t !== null);

  if (traits.length === 0) {
    const defaultTraits: ReferenceStyleTrait[] = [
      {
        id: "trait_cuts_1",
        category: "cuts",
        label: "Cortes rápidos cada 0.8s–1.4s",
        detail: "Ritmo ágil con microcortes al beat para maximizar retención.",
        selected: selectedSet ? selectedSet.has("trait_cuts_1") : true,
      },
      {
        id: "trait_hook_1",
        category: "hook",
        label: "Hook visual directo en 0.0s",
        detail: "Primer plano en acción antes del segundo 1.2 con titular corto.",
        selected: selectedSet ? selectedSet.has("trait_hook_1") : true,
      },
      {
        id: "trait_typo_1",
        category: "typography",
        label: "Subtítulos breves de alto contraste",
        detail: "Titulares de 3-5 palabras centrados en zona segura.",
        selected: selectedSet ? selectedSet.has("trait_typo_1") : true,
      },
      {
        id: "trait_zoom_1",
        category: "zoom",
        label: "Micro zoom-in progresivo (1.05x–1.18x)",
        detail: "Acercamiento sutil para dar dinamismo a planos estáticos o fotos.",
        selected: selectedSet ? selectedSet.has("trait_zoom_1") : true,
      },
    ];
    traits.push(...defaultTraits);
  }

  const rawScenes = Array.isArray(obj.sceneStructure) ? obj.sceneStructure : [];
  const sceneStructure: ReferenceSceneBeat[] = rawScenes
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const s = item as Record<string, unknown>;
      const startSec = Number.isFinite(Number(s.startSec)) ? Number(s.startSec) : 0;
      const endSec = Number.isFinite(Number(s.endSec))
        ? Math.max(startSec + 0.5, Number(s.endSec))
        : startSec + 2.5;
      return {
        startSec: Math.round(startSec * 10) / 10,
        endSec: Math.round(endSec * 10) / 10,
        role:
          typeof s.role === "string" && s.role.trim()
            ? s.role.trim().toLowerCase()
            : "showcase",
        note:
          typeof s.note === "string" && s.note.trim()
            ? s.note.trim().slice(0, 220)
            : "Escena de muestra",
      };
    })
    .filter((s): s is ReferenceSceneBeat => s !== null);

  return {
    summary:
      typeof obj.summary === "string" && obj.summary.trim()
        ? obj.summary.trim()
        : `Referencia creativa "${fallbackTitle}" lista para guiar cortes, ritmo y estilo.`,
    pacingSummary:
      typeof obj.pacingSummary === "string" && obj.pacingSummary.trim()
        ? obj.pacingSummary.trim()
        : "Ritmo ágil estilo Reels con ganchos visuales tempranos.",
    aspectRatio:
      typeof obj.aspectRatio === "string" && obj.aspectRatio.trim()
        ? obj.aspectRatio.trim()
        : "9:16",
    traits,
    sceneStructure,
  };
}

export function serializeReferenceVideoRecord(record: {
  id: string;
  clientId: string;
  contentBlockId: string | null;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sourceUrl: string | null;
  userNotes: string | null;
  analysisJson: string;
  selectedTraitsJson: string;
  isActive: boolean;
  uploadedBy: string;
  createdAt: Date;
}): ClientReferenceVideoDto {
  let rawAnalysis: unknown = {};
  let selectedTraitIds: string[] | null = null;
  try {
    rawAnalysis = JSON.parse(record.analysisJson);
  } catch {
    rawAnalysis = {};
  }
  try {
    const parsedSelected = JSON.parse(record.selectedTraitsJson);
    if (Array.isArray(parsedSelected)) {
      selectedTraitIds = parsedSelected.map(String);
    }
  } catch {
    selectedTraitIds = null;
  }

  return {
    id: record.id,
    clientId: record.clientId,
    contentBlockId: record.contentBlockId,
    title: record.title,
    fileName: record.fileName,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
    sourceUrl: record.sourceUrl,
    userNotes: record.userNotes,
    analysis: normalizeReferenceAnalysis(rawAnalysis, selectedTraitIds, record.title),
    isActive: record.isActive,
    uploadedBy: record.uploadedBy,
    createdAt: record.createdAt.toISOString(),
  };
}

function buildFallbackAnalysis(
  title: string,
  userNotes?: string | null
): ReferenceVideoAnalysis {
  const noteHint = userNotes?.trim()
    ? ` Enfoque indicado por el usuario: ${userNotes.trim()}.`
    : "";
  return normalizeReferenceAnalysis(
    {
      summary: `Referencia "${title}" incorporada al cerebro de edición.${noteHint}`,
      pacingSummary: "Cortes rápidos 0.8s–1.6s, hook inmediato y texto dinámico.",
      aspectRatio: "9:16",
      sceneStructure: [
        { startSec: 0, endSec: 2, role: "hook", note: "Gancho visual en primer plano" },
        { startSec: 2, endSec: 7, role: "showcase", note: "Planos detalle de producto y ambiente" },
        { startSec: 7, endSec: 12, role: "proof", note: "Reacción / experiencia local" },
        { startSec: 12, endSec: 15, role: "cta", note: "Cierre con ubicación e invitación" },
      ],
    },
    null,
    title
  );
}

export async function analyzeReferenceVideoWithGemini(params: {
  absPath?: string | null;
  mimeType?: string;
  title: string;
  userNotes?: string | null;
  sourceUrl?: string | null;
  apiKey: string;
}): Promise<ReferenceVideoAnalysis> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey });

  const promptText = `Analiza esta referencia creativa de vídeo para redes sociales (Reels / TikTok / Shorts) y responde ÚNICAMENTE con un objeto JSON válido (sin markdown ni texto adicional).
Título: "${params.title}"
${params.sourceUrl ? `URL de referencia: ${params.sourceUrl}` : ""}
${params.userNotes ? `Qué le gusta / busca el editor en esta referencia: "${params.userNotes}"` : ""}

Debes extraer rasgos concretos y accionables que nuestro editor de vídeo pueda activar o desactivar por separado (recortes, tipografía, zooms, hook, color, audio y pacing), y la estructura de escenas con segundos aproximados.

Formato JSON estricto requerido:
{
  "summary": "Resumen en 2 frases en español del estilo de este vídeo.",
  "pacingSummary": "Descripción concreta del ritmo de cortes y transiciones.",
  "aspectRatio": "9:16",
  "traits": [
    {
      "id": "trait_1",
      "category": "cuts | typography | zoom | hook | color | audio | pacing",
      "label": "Nombre corto del rasgo (máx 45 caracteres)",
      "detail": "Cómo aplicarlo al montaje con valores concretos.",
      "selected": true
    }
  ],
  "sceneStructure": [
    {
      "startSec": 0,
      "endSec": 1.8,
      "role": "hook | problem | showcase | proof | cta | transition",
      "note": "Descripción breve de qué pasa visualmente."
    }
  ]
}
Genera entre 6 y 8 traits cubriendo recortes ("cuts"), tipografía ("typography"), zooms ("zoom"), gancho ("hook"), color ("color") y audio ("audio").`;

  let uploadedFileName: string | null = null;

  try {
    let mediaPart: Part | null = null;

    if (params.absPath) {
      const mime = params.mimeType || "video/mp4";
      try {
        const uploaded = await ai.files.upload({
          file: params.absPath,
          config: { mimeType: mime, displayName: params.title.slice(0, 80) },
        });
        uploadedFileName = uploaded.name ?? null;

        // Poll until the uploaded video becomes ACTIVE (max ~25s)
        let currentState = uploaded.state;
        const startedAt = Date.now();
        while (
          uploadedFileName &&
          currentState !== "ACTIVE" &&
          currentState !== "FAILED" &&
          Date.now() - startedAt < 25_000
        ) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          const check = await ai.files.get({ name: uploadedFileName });
          currentState = check.state;
          if (currentState === "ACTIVE" && check.uri) {
            mediaPart = {
              fileData: {
                fileUri: check.uri,
                mimeType: check.mimeType || mime,
              },
            };
          }
        }
        if (!mediaPart && currentState === "ACTIVE" && uploaded.uri) {
          mediaPart = {
            fileData: {
              fileUri: uploaded.uri,
              mimeType: uploaded.mimeType || mime,
            },
          };
        }
      } catch {
        // Fallback to inlineData if file <= 15 MB
        try {
          const stat = await fsp.stat(params.absPath);
          if (stat.size <= 15 * 1024 * 1024) {
            const buf = await fsp.readFile(params.absPath);
            mediaPart = {
              inlineData: {
                data: buf.toString("base64"),
                mimeType: mime,
              },
            };
          }
        } catch {
          mediaPart = null;
        }
      }
    }

    const parts: Part[] = [];
    if (mediaPart) parts.push(mediaPart);
    parts.push({ text: promptText });

    for (const model of GEMINI_MULTIMODAL_MODELS) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: [{ role: "user", parts }],
            config: supportsZeroThinkingBudget(model)
              ? { thinkingConfig: { thinkingBudget: 0 } }
              : undefined,
          }),
          30_000,
          `AnalyzeRef (${model})`
        );
        const raw = response.text?.trim() ?? "";
        const parsed = extractJsonObject(raw);
        if (parsed) {
          return normalizeReferenceAnalysis(parsed, null, params.title);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          !/(404|NOT_FOUND|503|UNAVAILABLE|429|RESOURCE_EXHAUSTED|400|Timeout)/i.test(
            msg
          )
        ) {
          break;
        }
      }
    }

    return buildFallbackAnalysis(params.title, params.userNotes);
  } finally {
    if (uploadedFileName) {
      await ai.files.delete({ name: uploadedFileName }).catch(() => {});
    }
  }
}

export async function researchViralTrendsWithGemini(params: {
  concept: string;
  platform?: string;
  cityOrNiche?: string;
  apiKey: string;
}): Promise<ViralTrendBrief> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  const platform = params.platform?.trim() || "Instagram Reels y TikTok";
  const scope = params.cityOrNiche?.trim()
    ? `${params.concept} (${params.cityOrNiche.trim()})`
    : params.concept;

  const prompt = `Investiga las tendencias actuales de vídeos cortos virales y señales del algoritmo en ${platform} para el concepto: "${scope}".
Analiza qué tipos de hooks visuales, duración de recortes, tipografías, encuadres/zooms y narrativas están funcionando mejor ahora mismo.

Responde ÚNICAMENTE con un JSON válido con esta estructura exacta (todo en español):
{
  "concept": "${params.concept}",
  "platform": "${platform}",
  "algorithmInsights": [
    "Insight concreto sobre retención en los primeros 1.5s, rewatches, guardados o envíos por DM..."
  ],
  "viralFormats": [
    {
      "name": "Nombre del formato ganador",
      "hookFormula": "Fórmula exacta de apertura visual + texto",
      "pacing": "Ritmo y sensación del montaje",
      "avgCutSec": "0.8s - 1.5s",
      "whyItWorks": "Por qué dispara el alcance y guardados en este nicho"
    }
  ],
  "recommendedStructure": [
    {
      "role": "hook | problem | showcase | proof | cta | transition",
      "durationSec": 2.0,
      "tip": "Qué mostrar y decir en este bloque"
    }
  ]
}`;

  let rawText = "";
  const sources: Array<{ title: string; url: string }> = [];

  const tryGenerate = async (useSearchGrounding: boolean) => {
    const models = useSearchGrounding
      ? GEMINI_MULTIMODAL_MODELS.slice(0, 2)
      : GEMINI_MULTIMODAL_MODELS.slice(0, 1);

    for (const model of models) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            config: {
              ...(useSearchGrounding ? { tools: [{ googleSearch: {} }] } : {}),
              ...(supportsZeroThinkingBudget(model)
                ? { thinkingConfig: { thinkingBudget: 0 } }
                : {}),
            },
          }),
          18_000,
          `Trends (${model}${useSearchGrounding ? "+search" : ""})`
        );

        const text = response.text?.trim() ?? "";
        const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(chunks)) {
          for (const ch of chunks) {
            const url = ch.web?.uri?.trim();
            const title = ch.web?.title?.trim() || url || "Fuente web";
            if (url && !sources.some((s) => s.url === url)) {
              sources.push({ title, url });
            }
          }
        }
        if (text) return text;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          !/(404|NOT_FOUND|503|UNAVAILABLE|429|RESOURCE_EXHAUSTED|400|Timeout)/i.test(
            msg
          )
        ) {
          break;
        }
      }
    }
    return "";
  };

  rawText = await tryGenerate(true);
  if (!rawText) {
    rawText = await tryGenerate(false);
  }

  const parsed = rawText ? extractJsonObject(rawText) : null;
  if (parsed) {
    const algorithmInsights = Array.isArray(parsed.algorithmInsights)
      ? parsed.algorithmInsights.map(String).filter(Boolean).slice(0, 6)
      : [];
    const viralFormats = Array.isArray(parsed.viralFormats)
      ? parsed.viralFormats
          .map((item) => {
            if (!item || typeof item !== "object") return null;
            const f = item as Record<string, unknown>;
            return {
              name: String(f.name ?? "Formato dinámico"),
              hookFormula: String(f.hookFormula ?? "Gancho visual directo"),
              pacing: String(f.pacing ?? "Ritmo rápido"),
              avgCutSec: String(f.avgCutSec ?? "1.0s - 1.8s"),
              whyItWorks: String(f.whyItWorks ?? "Retención inicial alta"),
            };
          })
          .filter((x): x is ViralTrendBrief["viralFormats"][number] => x !== null)
          .slice(0, 4)
      : [];
    const recommendedStructure = Array.isArray(parsed.recommendedStructure)
      ? parsed.recommendedStructure
          .map((item) => {
            if (!item || typeof item !== "object") return null;
            const s = item as Record<string, unknown>;
            return {
              role: String(s.role ?? "showcase"),
              durationSec: Number.isFinite(Number(s.durationSec))
                ? Math.max(0.8, Number(s.durationSec))
                : 2.5,
              tip: String(s.tip ?? "Plano detalle atractivo"),
            };
          })
          .filter(
            (x): x is ViralTrendBrief["recommendedStructure"][number] => x !== null
          )
          .slice(0, 8)
      : [];

    return {
      concept: String(parsed.concept ?? params.concept),
      platform: String(parsed.platform ?? platform),
      algorithmInsights:
        algorithmInsights.length > 0
          ? algorithmInsights
          : [
              "Los primeros 1.5 segundos deciden más del 65% de la retención en Reels.",
              "Combinar texto corto legible con microcortes cada 1.0–1.6s aumenta el rewatch y los envíos por DM.",
            ],
      viralFormats:
        viralFormats.length > 0
          ? viralFormats
          : [
              {
                name: "POV Local + Gastro Pull",
                hookFormula: "Primer plano en acción + titular provocador geolocalizado",
                pacing: "Cortes rápidos iniciales y cierre cálido",
                avgCutSec: "0.9s - 1.4s",
                whyItWorks: "Dispara guardados para visitar el sitio y compartir con amigos.",
              },
            ],
      recommendedStructure:
        recommendedStructure.length > 0
          ? recommendedStructure
          : [
              { role: "hook", durationSec: 1.8, tip: "Plano irresistible + titular de nicho" },
              { role: "showcase", durationSec: 4.0, tip: "Secuencia rápida de producto / platos / atmósfera" },
              { role: "proof", durationSec: 3.5, tip: "Ambiente, música y detalle humano" },
              { role: "cta", durationSec: 2.5, tip: "Ubicación clara e invitación directa" },
            ],
      sources: sources.slice(0, 5),
    };
  }

  return {
    concept: params.concept,
    platform,
    algorithmInsights: [
      "El algoritmo prioriza retención en los primeros 1.5 segundos, envíos por DM y guardados.",
      "Textos breves arriba/centro y cambios visuales cada 1.0s–1.6s mantienen alto el Watch Time.",
    ],
    viralFormats: [
      {
        name: "Hook Sensorial + Prueba Local",
        hookFormula: "Plano macro / movimiento desde el frame 0 + frase directa al público local",
        pacing: "Dinámico con micro zoom-in y remate emocional",
        avgCutSec: "0.9s - 1.5s",
        whyItWorks: "Genera curiosidad inmediata y deseo de guardar la recomendación.",
      },
    ],
    recommendedStructure: [
      { role: "hook", durationSec: 1.8, tip: "Gancho visual en acción" },
      { role: "showcase", durationSec: 4.2, tip: "Planos variados al ritmo" },
      { role: "proof", durationSec: 3.0, tip: "Experiencia del lugar / gente" },
      { role: "cta", durationSec: 2.5, tip: "Llamado a guardar o visitar" },
    ],
    sources: sources.slice(0, 5),
  };
}
