import fs from "node:fs";
import sharp from "sharp";
import { GoogleGenAI, Type, type Part } from "@google/genai";
import type { MediaKind } from "@/types";
import { resolveSafeMediaPath } from "@/lib/clients/mediaStorage";
import { getOrCreateThumbnail } from "@/lib/clients/thumbnailService";

export interface CullingGroup {
  groupIndex: number;
  label: string;
  keepIds: string[];
  discardIds: string[];
  reason: string;
}

export interface CullingProposal {
  totalScanned: number;
  repeatedGroupsCount: number;
  totalKeep: number;
  totalDiscard: number;
  groups: CullingGroup[];
  discardIds: string[];
}

interface AnalyzedPhoto {
  id: string;
  fileName: string;
  hash: bigint;
  sharpnessScore: number;
  thumbPath: string;
}

const VISION_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
];

function hammingDistance(a: bigint, b: bigint): number {
  let xor = a ^ b;
  let dist = 0;
  while (xor > BigInt(0)) {
    dist += Number(xor & BigInt(1));
    xor >>= BigInt(1);
  }
  return dist;
}

async function computePhotoMetrics(asset: {
  id: string;
  fileName: string;
  storagePath: string;
  mediaKind: MediaKind;
}): Promise<AnalyzedPhoto | null> {
  try {
    const thumbPath =
      (await getOrCreateThumbnail({
        assetId: asset.id,
        storagePath: asset.storagePath,
        mediaKind: asset.mediaKind,
        variant: "sm",
      })) ?? resolveSafeMediaPath(asset.storagePath);

    // 1. 64-bit horizontal difference hash (dHash) on 9x8 grayscale
    const { data: dhashBuf } = await sharp(thumbPath)
      .rotate()
      .resize(9, 8, { fit: "fill" })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    let hash = BigInt(0);
    let bit = BigInt(0);
    for (let y = 0; y < 8; y++) {
      const rowOffset = y * 9;
      for (let x = 0; x < 8; x++) {
        if (dhashBuf[rowOffset + x] > dhashBuf[rowOffset + x + 1]) {
          hash |= BigInt(1) << bit;
        }
        bit += BigInt(1);
      }
    }

    // 2. Sharpness (Laplacian edge energy) + exposure balance score
    const { data: lapBuf, info } = await sharp(thumbPath)
      .rotate()
      .resize(160, 160, { fit: "inside" })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const w = info.width;
    const h = info.height;
    let edgeSum = 0;
    let lumaSum = 0;
    let sampleCount = 0;

    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        const center = lapBuf[idx];
        lumaSum += center;
        const lap = Math.abs(
          4 * center -
            lapBuf[idx - 1] -
            lapBuf[idx + 1] -
            lapBuf[idx - w] -
            lapBuf[idx + w]
        );
        edgeSum += lap;
        sampleCount += 1;
      }
    }

    const meanEdge = sampleCount > 0 ? edgeSum / sampleCount : 0;
    const meanLuma = sampleCount > 0 ? lumaSum / sampleCount : 128;
    // Penalize severe under-exposure (<35) or blown highlights (>225)
    const exposurePenalty =
      meanLuma < 35 ? (35 - meanLuma) * 0.4 : meanLuma > 225 ? (meanLuma - 225) * 0.4 : 0;
    const sharpnessScore = Math.max(0, meanEdge - exposurePenalty);

    return {
      id: asset.id,
      fileName: asset.fileName,
      hash,
      sharpnessScore,
      thumbPath,
    };
  } catch {
    return null;
  }
}

async function runBounded<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => next()
  );
  await Promise.all(workers);
  return results;
}

async function refineWithGeminiVision(
  repeatedClusters: AnalyzedPhoto[][],
  maxKeepPerGroup: number,
  apiKey: string
): Promise<Map<number, { keepIds: string[]; label: string; reason: string }> | null> {
  if (repeatedClusters.length === 0 || repeatedClusters.length > 6) {
    return null;
  }

  // Send compact sm thumbnails (capped at 24 total photos) to keep Vision fast & cheap
  const candidateGroups = repeatedClusters.map((cluster, idx) => ({
    groupIndex: idx + 1,
    photos: cluster.slice(0, Math.min(cluster.length, 8)),
  }));
  const totalImages = candidateGroups.reduce((s, g) => s + g.photos.length, 0);
  if (totalImages > 28) return null;

  const ai = new GoogleGenAI({ apiKey });
  const parts: Part[] = [
    {
      text: `Eres director de fotografía editorial. Analiza estas ráfagas de fotos repetidas y elige las ${maxKeepPerGroup} mejores fotos DE CADA GRUPO por nitidez, encuadre, iluminación y atractivo gastronómico/visual. Devuelve JSON exacto.`,
    },
  ];

  for (const g of candidateGroups) {
    parts.push({ text: `\n--- GRUPO ${g.groupIndex} (${g.photos.length} candidatas) ---` });
    for (const p of g.photos) {
      try {
        const bytes = await fs.promises.readFile(p.thumbPath);
        parts.push({ text: `ID=${p.id} (${p.fileName}):` });
        parts.push({
          inlineData: {
            mimeType: "image/webp",
            data: bytes.toString("base64"),
          },
        });
      } catch {
        // skip unreadable thumb
      }
    }
  }

  for (const model of VISION_MODELS) {
    try {
      const resp = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              groups: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    groupIndex: { type: Type.INTEGER },
                    label: { type: Type.STRING },
                    keepIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                    reason: { type: Type.STRING },
                  },
                  required: ["groupIndex", "label", "keepIds", "reason"],
                },
              },
            },
            required: ["groups"],
          },
        },
      });

      const rawText = resp.text?.trim();
      if (!rawText) continue;
      const parsed = JSON.parse(rawText) as {
        groups?: Array<{
          groupIndex: number;
          label: string;
          keepIds: string[];
          reason: string;
        }>;
      };
      if (!Array.isArray(parsed.groups)) continue;

      const resultMap = new Map<
        number,
        { keepIds: string[]; label: string; reason: string }
      >();
      for (const item of parsed.groups) {
        resultMap.set(item.groupIndex, {
          keepIds: item.keepIds,
          label: item.label,
          reason: item.reason,
        });
      }
      return resultMap;
    } catch {
      // try fallback vision model
    }
  }
  return null;
}

/**
 * Scans active photos in a block (or specific subfolder), clusters near-duplicate bursts via 64-bit dHash,
 * keeps the Top N best photos per repeated group, and returns a read-only CullingProposal.
 * Never deletes or moves files or creates subfolders.
 */
export async function analyzeDuplicateBursts(params: {
  assets: Array<{
    id: string;
    fileName: string;
    storagePath: string;
    mediaKind: MediaKind;
    folderId?: string | null;
  }>;
  folderId?: string | null;
  maxKeepPerGroup?: number;
  apiKey?: string;
}): Promise<CullingProposal> {
  const maxKeep = Math.max(1, Math.min(5, params.maxKeepPerGroup ?? 3));
  const photos = params.assets.filter(
    (a) =>
      a.mediaKind === "PHOTO" &&
      (params.folderId === undefined ||
        params.folderId === null ||
        a.folderId === params.folderId)
  );

  if (photos.length === 0) {
    return {
      totalScanned: 0,
      repeatedGroupsCount: 0,
      totalKeep: 0,
      totalDiscard: 0,
      groups: [],
      discardIds: [],
    };
  }

  const metricsRaw = await runBounded(photos, 4, computePhotoMetrics);
  const analyzed = metricsRaw.filter((m): m is AnalyzedPhoto => m !== null);

  // Leader clustering using perceptual dHash Hamming distance <= 10
  const clusters: AnalyzedPhoto[][] = [];
  for (const photo of analyzed) {
    let matchedCluster: AnalyzedPhoto[] | null = null;
    for (const cluster of clusters) {
      if (cluster.some((member) => hammingDistance(member.hash, photo.hash) <= 10)) {
        matchedCluster = cluster;
        break;
      }
    }
    if (matchedCluster) {
      matchedCluster.push(photo);
    } else {
      clusters.push([photo]);
    }
  }

  // Deterministic pre-sort by sharpness & exposure score
  for (const c of clusters) {
    c.sort((a, b) => b.sharpnessScore - a.sharpnessScore);
  }

  const repeatedClusters = clusters.filter((c) => c.length > maxKeep);
  const uniqueOrSmallCount = clusters
    .filter((c) => c.length <= maxKeep)
    .reduce((acc, c) => acc + c.length, 0);

  let visionRefinement: Map<
    number,
    { keepIds: string[]; label: string; reason: string }
  > | null = null;

  if (params.apiKey && repeatedClusters.length > 0) {
    visionRefinement = await refineWithGeminiVision(
      repeatedClusters,
      maxKeep,
      params.apiKey
    );
  }

  const groups: CullingGroup[] = [];
  const allDiscardIds: string[] = [];
  let totalKeepInRepeated = 0;

  repeatedClusters.forEach((cluster, idx) => {
    const groupIndex = idx + 1;
    const validIds = new Set(cluster.map((p) => p.id));
    const visionPick = visionRefinement?.get(groupIndex);

    let keepIds: string[] = [];
    if (visionPick && visionPick.keepIds.length > 0) {
      const filtered = visionPick.keepIds.filter((id) => validIds.has(id));
      keepIds = Array.from(new Set(filtered)).slice(0, maxKeep);
    }

    // Pad with top sharpness rankings if Vision returned fewer than maxKeep
    for (const candidate of cluster) {
      if (keepIds.length >= maxKeep) break;
      if (!keepIds.includes(candidate.id)) {
        keepIds.push(candidate.id);
      }
    }

    const keepSet = new Set(keepIds);
    const discardIds = cluster.filter((p) => !keepSet.has(p.id)).map((p) => p.id);

    totalKeepInRepeated += keepIds.length;
    allDiscardIds.push(...discardIds);

    groups.push({
      groupIndex,
      label: visionPick?.label || `Ráfaga ${groupIndex} (${cluster.length} fotos)`,
      keepIds,
      discardIds,
      reason:
        visionPick?.reason ||
        `Top ${maxKeep} seleccionadas por mayor nitidez de enfoque y equilibrio de luz.`,
    });
  });

  return {
    totalScanned: analyzed.length,
    repeatedGroupsCount: groups.length,
    totalKeep: uniqueOrSmallCount + totalKeepInRepeated,
    totalDiscard: allDiscardIds.length,
    groups,
    discardIds: allDiscardIds,
  };
}
