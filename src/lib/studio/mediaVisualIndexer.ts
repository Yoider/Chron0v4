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

const INDEXER_MODELS = [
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

  const filterObjects = (arr: unknown[]): Array<Record<string, unknown>> =>
    arr.filter(
      (x): x is Record<string, unknown> => Boolean(x && typeof x === "object")
    );

  const unwrapContainer = (parsed: unknown): Array<Record<string, unknown>> | null => {
    if (Array.isArray(parsed)) return filterObjects(parsed);
    if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      for (const key of ["items", "results", "assets", "files", "data"]) {
        if (Array.isArray(obj[key])) {
          return filterObjects(obj[key] as unknown[]);
        }
      }
    }
    return null;
  };

  try {
    const parsed = JSON.parse(cleaned) as unknown;
    const unwrapped = unwrapContainer(parsed);
    if (unwrapped) return unwrapped;
  } catch {
    // Fallback slice
  }

  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
      if (Array.isArray(parsed)) return filterObjects(parsed);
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
    console.warn("[mediaVisualIndexer] No thumbnails generated for candidates", {
      blockId: params.blockId,
      candidates: candidates.length,
    });
    return { indexedNow: 0, totalRoot, alreadyIndexed };
  }

  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  let indexedNow = 0;

  const BATCH_SIZE = 8;
  for (let offset = 0; offset < withThumbs.length; offset += BATCH_SIZE) {
    const batch = withThumbs.slice(offset, offset + BATCH_SIZE);
    const parts: Part[] = [
      {
        text: `Analiza estas ${batch.length} miniaturas reales de la carpeta "Raíz del bloque" de un proyecto de vídeo.
Para CADA imagen (identificada por su índice numérico "idx" del 1 al ${batch.length}), describe qué se ve realmente (producto/comida/plato, acción, encuadre, iluminación y potencial viral) para que un Director IA pueda proponer escenas reales sin inventar tomas.

Devuelve ÚNICAMENTE un JSON array válido con este formato estricto:
[
  {
    "idx": 1,
    "summary": "Descripción visual concreta en español (máx 120 caracteres)",
    "shotType": "macro | detalle | plano_medio | general | ambiente",
    "suggestedRole": "hook | showcase | proof | cta | transition",
    "visualScore": 8,
    "tags": ["empanada", "aji", "crujiente"]
  }
]`,
      },
    ];

    batch.forEach(({ asset, b64 }, i) => {
      parts.push({
        text: `Imagen idx=${i + 1} nombre="${asset.fileName}" tipo="${asset.mediaKind}"`,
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
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: [{ role: "user", parts }],
            config: {
              responseMimeType: "application/json",
              ...(supportsZeroThinkingBudget(model)
                ? { thinkingConfig: { thinkingBudget: 0 } }
                : {}),
            },
          }),
          25_000,
          `VisualIndexer (${model})`
        );
        const rawText = response.text?.trim() ?? "";
        const parsed = extractJsonArray(rawText);
        if (parsed.length > 0) {
          rows = parsed;
          break;
        }
        console.warn("[mediaVisualIndexer] empty parsed rows", {
          model,
          preview: rawText.slice(0, 220),
        });
      } catch (err) {
        console.warn("[mediaVisualIndexer] model failed or empty", {
          model,
          err: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const validIds = new Set(batch.map((b) => b.asset.id));
    const processedIds = new Set<string>();
    let batchMatched = 0;

    for (const row of rows) {
      let assetId = "";
      const idxRaw = Number(row.idx ?? row.index);
      if (Number.isInteger(idxRaw) && idxRaw >= 1 && idxRaw <= batch.length) {
        assetId = batch[idxRaw - 1].asset.id;
      } else {
        const rawId = String(row.assetId ?? "").trim();
        if (validIds.has(rawId)) {
          assetId = rawId;
        } else {
          const rawName = String(row.fileName ?? "").trim().toLowerCase();
          if (rawName) {
            const matchByName = batch.find(
              (b) => b.asset.fileName.trim().toLowerCase() === rawName
            );
            if (matchByName) assetId = matchByName.asset.id;
          }
        }
      }

      if (!assetId || processedIds.has(assetId)) continue;
      const summary = String(row.summary ?? "").trim().slice(0, 220);
      if (!summary) continue;

      processedIds.add(assetId);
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
      batchMatched += 1;
    }

    if (rows.length > 0 && batchMatched === 0) {
      console.warn("[mediaVisualIndexer] rows returned but 0 matched", {
        batchSize: batch.length,
        rowsCount: rows.length,
        sample: JSON.stringify(rows[0]).slice(0, 240),
      });
    }
  }

  return {
    indexedNow,
    totalRoot,
    alreadyIndexed: alreadyIndexed + indexedNow,
  };
}
