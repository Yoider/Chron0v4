import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { GoogleGenAI, type Part } from "@google/genai";
import { prisma } from "@/lib/prisma";
import { getOrCreateThumbnail } from "@/lib/clients/thumbnailService";
import { resolveSafeMediaPath } from "@/lib/clients/mediaStorage";
import type { MediaKind } from "@/types";

const execFileAsync = promisify(execFile);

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

export interface AssetVideoMoment {
  startSec: number;
  endSec: number;
  desc: string;
}

export interface AssetVisualMeta {
  shotType: AssetShotType;
  suggestedRole: AssetSuggestedRole;
  visualScore: number;
  tags: string[];
  durationSec?: number;
  bestStartSec?: number;
  bestDurationSec?: number;
  moments?: AssetVideoMoment[];
}

async function probeVideoDurationSec(absPath: string): Promise<number | undefined> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        absPath,
      ],
      { timeout: 4000 }
    );
    const val = Number.parseFloat(stdout.trim());
    if (Number.isFinite(val) && val > 0.2) {
      return Math.round(val * 10) / 10;
    }
  } catch {
    // ffprobe unavailable or unreadable
  }
  return undefined;
}

async function buildVideoContactSheet(
  storagePath: string
): Promise<{ b64: string; durationSec?: number; isContactSheet: boolean } | null> {
  try {
    const absPath = resolveSafeMediaPath(storagePath);
    await fsp.access(absPath);
    const durationSec = await probeVideoDurationSec(absPath);
    const safeDur = Math.max(1.5, durationSec ?? 6);
    const sampleRate = (6 / safeDur).toFixed(4);
    const tmpFile = path.join(
      os.tmpdir(),
      `chron0v4_cs_${crypto.randomBytes(6).toString("hex")}.webp`
    );

    try {
      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-i",
          absPath,
          "-vf",
          `fps=${sampleRate},scale=240:-2:force_original_aspect_ratio=decrease,drawtext=text='%{pts\\:flt}s':x=6:y=6:fontsize=16:fontcolor=white:box=1:boxcolor=black@0.75,tile=3x2`,
          "-frames:v",
          "1",
          "-c:v",
          "libwebp",
          "-quality",
          "68",
          tmpFile,
        ],
        { timeout: 12_000 }
      );
      const buf = await fsp.readFile(tmpFile);
      if (buf.byteLength > 0) {
        return {
          b64: buf.toString("base64"),
          durationSec,
          isContactSheet: true,
        };
      }
    } finally {
      await fsp.unlink(tmpFile).catch(() => {});
    }
  } catch {
    // Fall back to standard thumbnail
  }
  return null;
}

export interface IndexRootAssetsResult {
  indexedNow: number;
  totalRoot: number;
  alreadyIndexed: number;
}

export interface VisualSearchMatch {
  id: string;
  fileName: string;
  mediaKind: string;
  folderId: string | null;
  aiSummary: string;
  shotType: AssetShotType;
  suggestedRole: AssetSuggestedRole;
  visualScore: number;
  tags: string[];
  durationSec?: number;
  bestStartSec?: number;
  bestDurationSec?: number;
  moments?: AssetVideoMoment[];
  matchedTerms: string[];
  matchScore: number;
}

export interface VisualMediaSearchResult {
  query: string;
  keywords: string[];
  matches: VisualSearchMatch[];
  topIndexedFallback: VisualSearchMatch[];
  indexedNow: number;
  totalIndexed: number;
  totalAssets: number;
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
      ? parsed.tags.map(String).filter(Boolean).slice(0, 8)
      : [];
    const durationSec = Number.isFinite(Number(parsed.durationSec))
      ? Math.max(0.5, Math.round(Number(parsed.durationSec) * 10) / 10)
      : undefined;
    const bestStartSec = Number.isFinite(Number(parsed.bestStartSec))
      ? Math.max(0, Math.round(Number(parsed.bestStartSec) * 10) / 10)
      : undefined;
    const bestDurationSec = Number.isFinite(Number(parsed.bestDurationSec))
      ? Math.max(0.8, Math.min(12, Math.round(Number(parsed.bestDurationSec) * 10) / 10))
      : undefined;
    const moments = Array.isArray(parsed.moments)
      ? parsed.moments
          .map((m): AssetVideoMoment | null => {
            if (!m || typeof m !== "object") return null;
            const obj = m as Record<string, unknown>;
            const startSec = Number(obj.startSec ?? 0);
            const endSec = Number(obj.endSec ?? startSec + 2);
            const desc = String(obj.desc ?? "").trim().slice(0, 90);
            if (!desc || !Number.isFinite(startSec)) return null;
            return {
              startSec: Math.max(0, Math.round(startSec * 10) / 10),
              endSec: Math.max(startSec + 0.5, Math.round(endSec * 10) / 10),
              desc,
            };
          })
          .filter((x): x is AssetVideoMoment => x !== null)
          .slice(0, 4)
      : undefined;

    return {
      shotType: normalizeShotType(parsed.shotType),
      suggestedRole: normalizeRole(parsed.suggestedRole),
      visualScore,
      tags,
      ...(durationSec !== undefined ? { durationSec } : {}),
      ...(bestStartSec !== undefined ? { bestStartSec } : {}),
      ...(bestDurationSec !== undefined ? { bestDurationSec } : {}),
      ...(moments && moments.length > 0 ? { moments } : {}),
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
  includeSubfolders?: boolean;
}): Promise<IndexRootAssetsResult> {
  const maxAssets = Math.max(4, Math.min(48, params.maxAssets ?? 24));

  const rootAssets = await prisma.contentAsset.findMany({
    where: {
      contentBlockId: params.blockId,
      clientId: params.clientId,
      ...(params.includeSubfolders ? {} : { folderId: null }),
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
  type PreparedThumb = {
    asset: (typeof candidates)[number];
    b64: string;
    durationSec?: number;
    isContactSheet: boolean;
  };
  const thumbResults = await Promise.all(
    candidates.map(async (asset): Promise<PreparedThumb | null> => {
      try {
        if (asset.mediaKind === "VIDEO") {
          const sheet = await buildVideoContactSheet(asset.storagePath);
          if (sheet) {
            return {
              asset,
              b64: sheet.b64,
              durationSec: sheet.durationSec,
              isContactSheet: true,
            };
          }
        }
        const thumbPath = await getOrCreateThumbnail({
          assetId: asset.id,
          storagePath: asset.storagePath,
          mediaKind: asset.mediaKind as MediaKind,
          variant: "sm",
        });
        if (!thumbPath) return null;
        const buf = await fsp.readFile(thumbPath);
        if (buf.byteLength === 0) return null;
        return {
          asset,
          b64: buf.toString("base64"),
          isContactSheet: false,
        };
      } catch {
        return null;
      }
    })
  );
  const withThumbs = thumbResults.filter((x): x is PreparedThumb => x !== null);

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
  const batches: Array<typeof withThumbs> = [];
  for (let offset = 0; offset < withThumbs.length; offset += BATCH_SIZE) {
    batches.push(withThumbs.slice(offset, offset + BATCH_SIZE));
  }

  const processBatch = async (batch: typeof withThumbs): Promise<number> => {
    const parts: Part[] = [
      {
        text: `Analiza literalmente estas ${batch.length} muestras reales de un proyecto de vídeo.
REGLA CRÍTICA DE PRECISIÓN VISUAL: describe ÚNICAMENTE lo que se ve de verdad. NUNCA asumas ni confundas platos o formas:
- Distingue claramente entre: arepa (redonda/plana en parrilla o rellena), empanada (media luna dorada/frita), tequeño/dedito, patacón, plato completo, bebida/jugo, salsa/ají, preparación en cocina, fachada/local, equipo/clientes o toma oscura/borrosa.
- Cuando una muestra esté marcada como "hoja_6_frames=true", es una cuadrícula 3x2 de 6 fotogramas del MISMO VÍDEO con el segundo exacto impreso arriba a la izquierda de cada celda (ej. 1.2s, 3.5s...). Lee los segundos reales y devuelve:
  * "bestStartSec": segundo exacto donde empieza la mejor acción nítida (evita frames negros, suelo o cámara movida).
  * "bestDurationSec": duración ideal de ese tramo útil (entre 1.5 y 4.5 segundos).
  * "moments": hasta 3 momentos clave [{ "startSec": 1.2, "endSec": 3.2, "desc": "Mano partiendo empanada crujiente" }].
- Incluye en "tags" el sustantivo exacto de lo que aparece.

Devuelve ÚNICAMENTE un JSON array válido con este formato estricto para CADA muestra ("idx" del 1 al ${batch.length}):
[
  {
    "idx": 1,
    "summary": "Descripción visual literal y concreta en español (máx 120 caracteres)",
    "shotType": "macro | detalle | plano_medio | general | ambiente",
    "suggestedRole": "hook | showcase | proof | cta | transition",
    "visualScore": 8,
    "tags": ["empanada", "dorada", "aji"],
    "bestStartSec": 1.5,
    "bestDurationSec": 2.4,
    "moments": [{ "startSec": 1.5, "endSec": 3.9, "desc": "Empanada abierta mostrando relleno" }]
  }
]`,
      },
    ];

    batch.forEach(({ asset, b64, durationSec, isContactSheet }, i) => {
      parts.push({
        text: `Muestra idx=${i + 1} nombre="${asset.fileName}" tipo="${asset.mediaKind}"${
          isContactSheet
            ? ` hoja_6_frames=true duracion_total=${durationSec ?? "?"}s`
            : ""
        }`,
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
      const matchedItem = batch.find((b) => b.asset.id === assetId);
      const durationSec = matchedItem?.durationSec;
      const rawBestStart = Number(row.bestStartSec);
      const bestStartSec =
        Number.isFinite(rawBestStart) && rawBestStart >= 0
          ? Math.round(
              Math.min(
                durationSec ? Math.max(0, durationSec - 1) : 60,
                rawBestStart
              ) * 10
            ) / 10
          : undefined;
      const rawBestDur = Number(row.bestDurationSec);
      const bestDurationSec =
        Number.isFinite(rawBestDur) && rawBestDur >= 0.8
          ? Math.round(Math.min(10, rawBestDur) * 10) / 10
          : undefined;
      const moments = Array.isArray(row.moments)
        ? row.moments
            .map((m): AssetVideoMoment | null => {
              if (!m || typeof m !== "object") return null;
              const obj = m as Record<string, unknown>;
              const st = Number(obj.startSec ?? 0);
              const en = Number(obj.endSec ?? st + 2);
              const desc = String(obj.desc ?? "").trim().slice(0, 90);
              if (!desc || !Number.isFinite(st)) return null;
              return {
                startSec: Math.max(0, Math.round(st * 10) / 10),
                endSec: Math.max(st + 0.5, Math.round(en * 10) / 10),
                desc,
              };
            })
            .filter((x): x is AssetVideoMoment => x !== null)
            .slice(0, 4)
        : undefined;

      const meta: AssetVisualMeta = {
        shotType: normalizeShotType(row.shotType),
        suggestedRole: normalizeRole(row.suggestedRole),
        visualScore: Number.isFinite(Number(row.visualScore))
          ? Math.max(1, Math.min(10, Math.round(Number(row.visualScore))))
          : 6,
        tags: Array.isArray(row.tags)
          ? row.tags.map(String).filter(Boolean).slice(0, 8)
          : [],
        ...(durationSec !== undefined ? { durationSec } : {}),
        ...(bestStartSec !== undefined ? { bestStartSec } : {}),
        ...(bestDurationSec !== undefined ? { bestDurationSec } : {}),
        ...(moments && moments.length > 0 ? { moments } : {}),
      };

      await prisma.contentAsset.update({
        where: { id: assetId },
        data: {
          aiSummary: summary,
          aiMetaJson: JSON.stringify(meta),
        },
      });
      batchMatched += 1;
    }

    if (rows.length > 0 && batchMatched === 0) {
      console.warn("[mediaVisualIndexer] rows returned but 0 matched", {
        batchSize: batch.length,
        rowsCount: rows.length,
        sample: JSON.stringify(rows[0]).slice(0, 240),
      });
    }

    return batchMatched;
  };

  // Run up to 3 Vision batches concurrently for fast ~3s scans of 24-48 thumbnails
  const CONCURRENCY = 3;
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    const slice = batches.slice(i, i + CONCURRENCY);
    const counts = await Promise.all(slice.map((b) => processBatch(b)));
    indexedNow += counts.reduce((sum, n) => sum + n, 0);
  }

  return {
    indexedNow,
    totalRoot,
    alreadyIndexed: alreadyIndexed + indexedNow,
  };
}

const QUERY_STOPWORDS = new Set([
  "para",
  "como",
  "este",
  "esta",
  "estos",
  "estas",
  "unos",
  "unas",
  "con",
  "sin",
  "por",
  "del",
  "las",
  "los",
  "una",
  "uno",
  "que",
  "sobre",
  "sobre",
  "hacia",
  "donde",
  "desde",
  "pero",
  "todo",
  "toda",
  "todos",
  "todas",
  "hacer",
  "quiero",
  "crea",
  "crear",
  "video",
  "videos",
  "reel",
  "reels",
  "tiktok",
  "shorts",
  "viral",
  "virales",
  "escena",
  "escenas",
  "guion",
  "hook",
  "gancho",
  "plano",
  "planos",
  "toma",
  "tomas",
  "clip",
  "clips",
  "modo",
  "director",
  "grill",
  "activa",
  "primero",
  "investiga",
  "tendencias",
  "internet",
  "cliente",
  "concepto",
  "inspecciona",
  "catalogo",
  "visual",
  "real",
  "reales",
  "raiz",
  "bloque",
  "rasgos",
  "activos",
  "referencia",
  "propon",
  "basada",
  "archivos",
  "validar",
  "validarla",
  "montaje",
  "editar",
  "edicion",
  "mejores",
  "mejor",
  "nuevo",
  "nuevos",
  "indexa",
  "indexar",
  "medios",
  "carpeta",
  "subtitulos",
]);

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function extractVisualQueryKeywords(rawQuery: string): string[] {
  const norm = normalizeText(rawQuery);
  const words = norm.match(/[a-z0-9]{3,}/g) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const w of words) {
    if (QUERY_STOPWORDS.has(w)) continue;
    // Basic Spanish plural stem (empanadas -> empanada, arepas -> arepa, jugos -> jugo)
    const stem =
      w.length > 5 && w.endsWith("es") && !w.endsWith("tes")
        ? w.slice(0, -2)
        : w.length > 4 && w.endsWith("s")
          ? w.slice(0, -1)
          : w;
    if (QUERY_STOPWORDS.has(stem)) continue;
    if (!seen.has(stem)) {
      seen.add(stem);
      out.push(stem);
    }
    if (out.length >= 6) break;
  }
  return out;
}

export async function searchVisualMediaForQuery(params: {
  blockId: string;
  clientId: string;
  apiKey: string;
  query: string;
  mediaKind?: "ALL" | "VIDEO" | "PHOTO";
  maxScan?: number;
  minMatches?: number;
}): Promise<VisualMediaSearchResult> {
  const keywords = extractVisualQueryKeywords(params.query);
  const minMatches = Math.max(1, Math.min(12, params.minMatches ?? 4));
  const maxScan = Math.max(8, Math.min(48, params.maxScan ?? 32));
  const kindFilter: MediaKind[] =
    params.mediaKind === "VIDEO"
      ? ["VIDEO"]
      : params.mediaKind === "PHOTO"
        ? ["PHOTO"]
        : ["PHOTO", "VIDEO"];

  const loadAndRank = async () => {
    const rows = await prisma.contentAsset.findMany({
      where: {
        contentBlockId: params.blockId,
        clientId: params.clientId,
        trashedAt: null,
        mediaKind: { in: kindFilter },
      },
      select: {
        id: true,
        fileName: true,
        mediaKind: true,
        folderId: true,
        aiSummary: true,
        aiMetaJson: true,
        caption: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const totalAssets = rows.length;
    const indexedRows = rows.filter(
      (r) => typeof r.aiSummary === "string" && r.aiSummary.trim().length > 0
    );

    const scored: VisualSearchMatch[] = indexedRows.map((r) => {
      const meta = parseAssetVisualMeta(r.aiMetaJson);
      const tags = meta?.tags ?? [];
      const searchable = normalizeText(
        `${r.aiSummary ?? ""} ${tags.join(" ")} ${r.caption ?? ""} ${r.fileName}`
      );
      const matchedTerms: string[] = [];
      let matchScore = 0;

      for (const kw of keywords) {
        if (searchable.includes(kw)) {
          matchedTerms.push(kw);
          // Boost tag/summary exact hits heavily
          const inTags = normalizeText(tags.join(" ")).includes(kw);
          const inSummary = normalizeText(r.aiSummary ?? "").includes(kw);
          matchScore += (inTags ? 4 : 0) + (inSummary ? 3 : 1);
        }
      }

      const visualScore = meta?.visualScore ?? 6;
      const rootBonus = r.folderId === null ? 0.5 : 0;

      return {
        id: r.id,
        fileName: r.fileName,
        mediaKind: r.mediaKind,
        folderId: r.folderId,
        aiSummary: r.aiSummary!.trim(),
        shotType: meta?.shotType ?? "general",
        suggestedRole: meta?.suggestedRole ?? "showcase",
        visualScore,
        tags,
        durationSec: meta?.durationSec,
        bestStartSec: meta?.bestStartSec,
        bestDurationSec: meta?.bestDurationSec,
        moments: meta?.moments,
        matchedTerms,
        matchScore: matchScore > 0 ? matchScore * 10 + visualScore + rootBonus : 0,
      };
    });

    const matches = scored
      .filter((s) => s.matchScore > 0)
      .sort((a, b) => b.matchScore - a.matchScore);

    const topIndexedFallback = [...scored]
      .sort((a, b) => b.visualScore - a.visualScore)
      .slice(0, 12);

    return {
      totalAssets,
      totalIndexed: indexedRows.length,
      unindexedRootCount: rows.filter(
        (r) => r.folderId === null && (!r.aiSummary || !r.aiSummary.trim())
      ).length,
      matches,
      topIndexedFallback,
    };
  };

  let state = await loadAndRank();
  let indexedNow = 0;

  if (
    (keywords.length > 0 && state.matches.length < minMatches) ||
    state.totalIndexed < Math.min(12, state.totalAssets)
  ) {
    if (state.unindexedRootCount > 0) {
      const scanRes = await indexRootBlockAssetsWithGemini({
        blockId: params.blockId,
        clientId: params.clientId,
        apiKey: params.apiKey,
        maxAssets: maxScan,
      });
      indexedNow += scanRes.indexedNow;
      state = await loadAndRank();
    } else if (state.totalIndexed < state.totalAssets && state.matches.length < minMatches) {
      const scanRes = await indexRootBlockAssetsWithGemini({
        blockId: params.blockId,
        clientId: params.clientId,
        apiKey: params.apiKey,
        maxAssets: Math.min(24, maxScan),
        includeSubfolders: true,
      });
      indexedNow += scanRes.indexedNow;
      state = await loadAndRank();
    }
  }

  return {
    query: params.query,
    keywords,
    matches: state.matches.slice(0, 18),
    topIndexedFallback: state.topIndexedFallback,
    indexedNow,
    totalIndexed: state.totalIndexed,
    totalAssets: state.totalAssets,
  };
}
