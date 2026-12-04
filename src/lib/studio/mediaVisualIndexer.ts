import fsp from "node:fs/promises";
import { GoogleGenAI, type Part } from "@google/genai";
import { prisma } from "@/lib/prisma";
import { getOrCreateThumbnail } from "@/lib/clients/thumbnailService";
import type { MediaKind } from "@/types";

export type AssetShotType =
  | "macro"
  | "detalle"
  | "plano_medio"
  | "general"
  | "ambiente";

export type AssetSuggestedRole =
  | "hook"
  | "showcase"
  | "proof"
  | "cta"
  | "transition";

export interface AssetVisualMeta {
  shotType: AssetShotType;
  suggestedRole: AssetSuggestedRole;
  visualScore: number;
  tags: string[];
}

export interface IndexRootAssetsResult {
  indexedNow: number;
  totalRoot: number;
  alreadyIndexed: number;
}

const VALID_SHOT_TYPES = new Set<AssetShotType>([
  "macro",
  "detalle",
  "plano_medio",
  "general",
  "ambiente",
]);

const VALID_ROLES = new Set<AssetSuggestedRole>([
  "hook",
  "showcase",
  "proof",
  "cta",
  "transition",
]);

const INDEXER_MODELS = ["gemini-2.5-flash", "gemini-2.0-flash"];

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
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function normalizeShotType(raw: unknown): AssetShotType {
  const val = String(raw ?? "").toLowerCase().trim();
  if (VALID_SHOT_TYPES.has(val as AssetShotType)) return val as AssetShotType;
  if (val.includes("macro") || val.includes("primer")) return "macro";
  if (val.includes("detall")) return "detalle";
  if (val.includes("medio")) return "plano_medio";
  if (val.includes("ambient") || val.includes("local")) return "ambiente";
  return "general";
}

function normalizeRole(raw: unknown): AssetSuggestedRole {
  const val = String(raw ?? "").toLowerCase().trim();
  if (VALID_ROLES.has(val as AssetSuggestedRole)) {
    return val as AssetSuggestedRole;
  }
  if (val.includes("hook") || val.includes("ganch")) return "hook";
  if (val.includes("proof") || val.includes("prueb")) return "proof";
  if (val.includes("cta") || val.includes("cierre")) return "cta";
  if (val.includes("trans")) return "transition";
  return "showcase";
}

export function parseAssetVisualMeta(
  raw?: string | null
): AssetVisualMeta | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    const scoreRaw = Number(parsed.visualScore ?? 6);
    const visualScore = Number.isFinite(scoreRaw)
      ? Math.max(1, Math.min(10, Math.round(scoreRaw)))
      : 6;
    const tags = Array.isArray(parsed.tags)
      ? parsed.tags.map(String).filter(Boolean).slice(0, 6)
      : [];
    return {
      shotType: normalizeShotType(parsed.shotType),
      suggestedRole: normalizeRole(parsed.suggestedRole),
      visualScore,
      tags,
    };
  } catch {
    return null;
  }
}

function extractJsonArray(rawText: string): Array<Record<string, unknown>> {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (x): x is Record<string, unknown> => Boolean(x && typeof x === "object")
      );
    }
  } catch {
    // Fallback slice
  }

  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (x): x is Record<string, unknown> => Boolean(x && typeof x === "object")
        );
      }
    } catch {
      return [];
    }
  }
  return [];
}

function sampleDistributed<T>(items: T[], maxCount: number): T[] {
  if (maxCount <= 0 || items.length === 0) return [];
  if (items.length <= maxCount) return items;
  const picked: T[] = [];
  const step = items.length / maxCount;
  for (let i = 0; i < maxCount; i++) {
    const idx = Math.min(items.length - 1, Math.floor(i * step));
    picked.push(items[idx]);
  }
  return picked;
}

export async function indexRootBlockAssetsWithGemini(params: {
  blockId: string;
  clientId: string;
  apiKey: string;
  maxAssets?: number;
}): Promise<IndexRootAssetsResult> {
  const maxAssets = Math.max(4, Math.min(24, params.maxAssets ?? 16));

  const rootAssets = await prisma.contentAsset.findMany({
    where: {
      contentBlockId: params.blockId,
      clientId: params.clientId,
      folderId: null,
      trashedAt: null,
      mediaKind: { in: ["PHOTO", "VIDEO"] },
    },
    orderBy: { createdAt: "desc" },
  });

  const totalRoot = rootAssets.length;
  const unindexed = rootAssets.filter(
    (a) => !a.aiSummary || !a.aiSummary.trim()
  );
  const alreadyIndexed = totalRoot - unindexed.length;

  if (unindexed.length === 0) {
    return { indexedNow: 0, totalRoot, alreadyIndexed };
  }

  // Prioritize videos + distribute photos evenly so bursts don't monopolize context
  const unindexedVideos = unindexed.filter((a) => a.mediaKind === "VIDEO");
  const unindexedPhotos = unindexed.filter((a) => a.mediaKind === "PHOTO");

  const videoBudget = Math.min(
    unindexedVideos.length,
    Math.max(4, Math.floor(maxAssets / 2))
  );
  const pickedVideos = sampleDistributed(unindexedVideos, videoBudget);
  const photoBudget = Math.max(0, maxAssets - pickedVideos.length);
  const pickedPhotos = sampleDistributed(unindexedPhotos, photoBudget);

  const candidates = [...pickedVideos, ...pickedPhotos];
  const withThumbs: Array<{
    asset: (typeof candidates)[number];
    b64: string;
  }> = [];

  for (const asset of candidates) {
    try {
      const thumbPath = await getOrCreateThumbnail({
        assetId: asset.id,
        storagePath: asset.storagePath,
        mediaKind: asset.mediaKind as MediaKind,
        variant: "sm",
      });
      if (!thumbPath) continue;
      const buf = await fsp.readFile(thumbPath);
      if (buf.byteLength === 0) continue;
      withThumbs.push({ asset, b64: buf.toString("base64") });
    } catch {
      // Skip if physical source is absent (e.g. remote-only media in local dev)
    }
  }

  if (withThumbs.length === 0) {
    return { indexedNow: 0, totalRoot, alreadyIndexed };
  }

  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  let indexedNow = 0;

  const BATCH_SIZE = 12;
  for (let offset = 0; offset < withThumbs.length; offset += BATCH_SIZE) {
    const batch = withThumbs.slice(offset, offset + BATCH_SIZE);
    const parts: Part[] = [
      {
        text: `Analiza estas ${batch.length} miniaturas reales de la carpeta "Raíz del bloque" de un proyecto de vídeo.
Para CADA imagen (identificada por su assetId exacto), describe qué se ve realmente (producto/comida/plato, acción, encuadre, iluminación y potencial viral) para que un Director IA pueda proponer escenas reales sin inventar tomas.

Devuelve ÚNICAMENTE un JSON array válido con este formato estricto:
[
  {
    "assetId": "ID exacto",
    "summary": "Descripción visual concreta en español (máx 120 caracteres)",
    "shotType": "macro | detalle | plano_medio | general | ambiente",
    "suggestedRole": "hook | showcase | proof | cta | transition",
    "visualScore": 8,
    "tags": ["empanada", "aji", "crujiente"]
  }
]`,
      },
    ];

    batch.forEach(({ asset, b64 }) => {
      parts.push({
        text: `Archivo assetId="${asset.id}" nombre="${asset.fileName}" tipo="${asset.mediaKind}"`,
      });
      parts.push({
        inlineData: {
          mimeType: "image/webp",
          data: b64,
        },
      });
    });

    let rows: Array<Record<string, unknown>> = [];
    for (const model of INDEXER_MODELS) {
      try {
        const is25 = model.startsWith("gemini-2.5");
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: [{ role: "user", parts }],
            config: is25 ? { thinkingConfig: { thinkingBudget: 0 } } : undefined,
          }),
          20_000,
          `VisualIndexer (${model})`
        );
        const parsed = extractJsonArray(response.text?.trim() ?? "");
        if (parsed.length > 0) {
          rows = parsed;
          break;
        }
      } catch {
        // Fallback to next model
      }
    }

    const validIds = new Set(batch.map((b) => b.asset.id));
    for (const row of rows) {
      const assetId = String(row.assetId ?? "").trim();
      if (!validIds.has(assetId)) continue;
      const summary = String(row.summary ?? "").trim().slice(0, 220);
      if (!summary) continue;

      const meta: AssetVisualMeta = {
        shotType: normalizeShotType(row.shotType),
        suggestedRole: normalizeRole(row.suggestedRole),
        visualScore: Number.isFinite(Number(row.visualScore))
          ? Math.max(1, Math.min(10, Math.round(Number(row.visualScore))))
          : 6,
        tags: Array.isArray(row.tags)
          ? row.tags.map(String).filter(Boolean).slice(0, 6)
          : [],
      };

      await prisma.contentAsset.update({
        where: { id: assetId },
        data: {
          aiSummary: summary,
          aiMetaJson: JSON.stringify(meta),
        },
      });
      indexedNow += 1;
    }
  }

  return {
    indexedNow,
    totalRoot,
    alreadyIndexed: alreadyIndexed + indexedNow,
  };
}
