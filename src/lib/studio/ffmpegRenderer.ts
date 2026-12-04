import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { prisma } from "@/lib/prisma";
import {
  resolveSafeMediaPath,
  resolveStorageRoot,
} from "@/lib/clients/mediaStorage";
import type { ContentAsset } from "@/types";
import type {
  StudioClip,
  StudioComposition,
  StudioFilterPreset,
} from "./compositionTypes";

const execFileAsync = promisify(execFile);

export interface FfmpegRenderResult {
  ok: boolean;
  missingBinary?: boolean;
  error?: string;
  asset?: ContentAsset;
  folderId?: string | null;
}

export async function checkFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/%/g, "\\%");
}

function buildColorFilterExpr(
  preset: StudioFilterPreset,
  brightness = 1,
  contrast = 1,
  saturation = 1
): string {
  let b = brightness - 1;
  let c = contrast;
  let s = saturation;

  switch (preset) {
    case "dark-fantasy":
      b -= 0.04;
      c *= 1.15;
      s *= 0.85;
      return `eq=brightness=${b.toFixed(2)}:contrast=${c.toFixed(2)}:saturation=${s.toFixed(2)},colorbalance=bs=0.08:rs=0.04`;
    case "cinematic-warm":
      c *= 1.1;
      s *= 1.12;
      return `eq=brightness=${b.toFixed(2)}:contrast=${c.toFixed(2)}:saturation=${s.toFixed(2)},colorbalance=rs=0.08:bs=-0.06`;
    case "nocturno":
      b -= 0.1;
      c *= 1.24;
      s *= 0.78;
      return `eq=brightness=${b.toFixed(2)}:contrast=${c.toFixed(2)}:saturation=${s.toFixed(2)}`;
    case "bw":
      return `eq=brightness=${b.toFixed(2)}:contrast=${(c * 1.18).toFixed(2)}:saturation=0`;
    default:
      return `eq=brightness=${b.toFixed(2)}:contrast=${c.toFixed(2)}:saturation=${s.toFixed(2)}`;
  }
}

export async function renderCompositionWithFfmpeg(params: {
  clientId: string;
  blockId: string;
  projectId: string;
  actorName: string;
  composition: StudioComposition;
}): Promise<FfmpegRenderResult> {
  const available = await checkFfmpegAvailable();
  if (!available) {
    return {
      ok: false,
      missingBinary: true,
      error:
        "FFmpeg no está instalado en este equipo local. La edición, vista previa y código en vivo funcionan aquí, y el render MP4 final se ejecuta automáticamente en el contenedor Docker de producción.",
    };
  }

  const v1Track = params.composition.tracks.find((t) => t.id === "V1");
  const o1Track = params.composition.tracks.find((t) => t.id === "O1");
  const t1Track = params.composition.tracks.find((t) => t.id === "T1");
  const vClips: StudioClip[] = [...(v1Track?.clips ?? [])].sort(
    (a, b) => a.startSec - b.startSec
  );
  const oClips: StudioClip[] = o1Track?.muted
    ? []
    : [...(o1Track?.clips ?? [])].sort((a, b) => a.startSec - b.startSec);

  if (vClips.length === 0) {
    return {
      ok: false,
      error: "Añade al menos 1 clip de vídeo o imagen en la pista V1 antes de exportar.",
    };
  }

  const assetIds = Array.from(
    new Set(
      [...vClips, ...oClips]
        .map((c) => c.assetId)
        .filter((id): id is string => Boolean(id))
    )
  );

  const dbAssets = await prisma.contentAsset.findMany({
    where: {
      id: { in: assetIds },
      contentBlockId: params.blockId,
      clientId: params.clientId,
    },
  });
  const assetById = new Map(dbAssets.map((a) => [a.id, a]));

  const args: string[] = ["-y"];
  const validClips: Array<{ clip: StudioClip; absPath: string }> = [];
  const validOverlays: Array<{ clip: StudioClip; absPath: string }> = [];

  for (const clip of vClips) {
    if (!clip.assetId) continue;
    const dbAsset = assetById.get(clip.assetId);
    if (!dbAsset) continue;
    const absPath = resolveSafeMediaPath(dbAsset.storagePath);
    if (!fs.existsSync(absPath)) {
      return {
        ok: false,
        error: `El archivo "${dbAsset.fileName}" no se encuentra en el almacenamiento físico de este servidor.`,
      };
    }
    validClips.push({ clip, absPath });
  }

  for (const clip of oClips) {
    if (!clip.assetId) continue;
    const dbAsset = assetById.get(clip.assetId);
    if (!dbAsset || dbAsset.mediaKind === "VIDEO") continue;
    const absPath = resolveSafeMediaPath(dbAsset.storagePath);
    if (!fs.existsSync(absPath)) continue;
    validOverlays.push({ clip, absPath });
  }

  if (validClips.length === 0) {
    return {
      ok: false,
      error: "No hay archivos físicos válidos en la pista V1 para renderizar.",
    };
  }

  const { width, height, fps } = params.composition.meta;
  const filterParts: string[] = [];
  const concatInputs: string[] = [];

  validClips.forEach(({ clip, absPath }, index) => {
    if (clip.kind === "image") {
      args.push("-loop", "1", "-t", String(clip.durationSec), "-i", absPath);
    } else {
      const sourceReadDuration = Math.max(0.2, clip.durationSec * clip.speed);
      args.push(
        "-ss",
        String(clip.trimStartSec),
        "-t",
        String(sourceReadDuration),
        "-i",
        absPath
      );
    }

    const speedFactor = clip.kind === "video" && clip.speed !== 1 ? 1 / clip.speed : 1;
    const colorExpr = buildColorFilterExpr(
      clip.filter,
      clip.brightness,
      clip.contrast,
      clip.saturation
    );

    const scale = Math.max(0.15, Math.min(3.5, clip.scale ?? 1));
    const xPct = Math.max(0, Math.min(1, (clip.xPercent ?? 50) / 100));
    const yPct = Math.max(0, Math.min(1, (clip.yPercent ?? 50) / 100));
    const rotDeg = clip.rotationDeg ?? 0;
    const opacity = Math.max(0.05, Math.min(1, clip.opacity ?? 1));

    let spatialExpr = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`;
    if (scale >= 1.01) {
      const scaledW = Math.max(width, Math.round((width * scale) / 2) * 2);
      const scaledH = Math.max(height, Math.round((height * scale) / 2) * 2);
      spatialExpr = `scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase,crop=${width}:${height}:(iw-${width})*${xPct.toFixed(
        3
      )}:(ih-${height})*${yPct.toFixed(3)}`;
    } else if (scale < 0.99) {
      const scaledW = Math.max(16, Math.round((width * scale) / 2) * 2);
      const scaledH = Math.max(16, Math.round((height * scale) / 2) * 2);
      spatialExpr = `scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase,crop=${scaledW}:${scaledH},pad=${width}:${height}:(${width}-${scaledW})*${xPct.toFixed(
        3
      )}:(${height}-${scaledH})*${yPct.toFixed(3)}:color=0x07050c`;
    }

    const extraFilters: string[] = [spatialExpr, "setsar=1", `fps=${fps}`, `setpts=${speedFactor.toFixed(3)}*(PTS-STARTPTS)`, colorExpr];
    if (Math.abs(rotDeg) >= 1) {
      const rad = ((rotDeg * Math.PI) / 180).toFixed(4);
      extraFilters.push(`rotate=${rad}:c=0x07050c:ow=${width}:oh=${height}`);
    }
    if (opacity < 0.99) {
      extraFilters.push(
        `format=rgb24,lutrgb=r='val*${opacity.toFixed(
          2
        )}':g='val*${opacity.toFixed(2)}':b='val*${opacity.toFixed(2)}'`
      );
    }
    const transDur = Math.min(0.4, Math.max(0.15, clip.durationSec / 3));
    if (clip.transitionIn && clip.transitionIn !== "none") {
      extraFilters.push(`fade=t=in:st=0:d=${transDur.toFixed(2)}`);
    }
    if (clip.transitionOut && clip.transitionOut !== "none") {
      const fadeOutStart = Math.max(0, clip.durationSec - transDur);
      extraFilters.push(
        `fade=t=out:st=${fadeOutStart.toFixed(2)}:d=${transDur.toFixed(2)}`
      );
    }
    extraFilters.push("format=yuv420p");

    filterParts.push(`[${index}:v]${extraFilters.join(",")}[v${index}]`);
    concatInputs.push(`[v${index}]`);
  });

  let currentLabel = "vbase";
  filterParts.push(
    `${concatInputs.join("")}concat=n=${validClips.length}:v=1:a=0[${currentLabel}]`
  );

  // Composite O1 overlay image layers
  validOverlays.forEach(({ clip, absPath }, idx) => {
    const inputIdx = validClips.length + idx;
    const endSec = clip.startSec + clip.durationSec;
    args.push("-loop", "1", "-t", endSec.toFixed(2), "-i", absPath);

    const scale = Math.max(0.15, Math.min(3.5, clip.scale ?? 0.55));
    const targetW = Math.max(24, Math.round((width * scale) / 2) * 2);
    const xPct = ((clip.xPercent ?? 50) / 100).toFixed(3);
    const yPct = ((clip.yPercent ?? 50) / 100).toFixed(3);
    const rotDeg = clip.rotationDeg ?? 0;
    const opacity = Math.max(0.05, Math.min(1, clip.opacity ?? 1));

    const ovChain: string[] = [`scale=${targetW}:-2`, "format=rgba"];
    if (opacity < 0.99) {
      ovChain.push(`colorchannelmixer=aa=${opacity.toFixed(2)}`);
    }
    if (Math.abs(rotDeg) >= 1) {
      const rad = ((rotDeg * Math.PI) / 180).toFixed(4);
      ovChain.push(`rotate=${rad}:c=black@0:ow=rotw(${rad}):oh=roth(${rad})`);
    }
    filterParts.push(`[${inputIdx}:v]${ovChain.join(",")}[ov${idx}]`);

    const nextLabel = `vov${idx}`;
    const start = clip.startSec.toFixed(2);
    const end = endSec.toFixed(2);
    filterParts.push(
      `[${currentLabel}][ov${idx}]overlay=x='W*${xPct}-w/2':y='H*${yPct}-h/2':eof_action=pass:enable='between(t,${start},${end})'[${nextLabel}]`
    );
    currentLabel = nextLabel;
  });

  const textClips = t1Track?.muted ? [] : [...(t1Track?.clips ?? [])];
  textClips.forEach((txt, idx) => {
    const content = (txt.textContent ?? txt.label).trim();
    if (!content) return;
    const nextLabel = `vtxt${idx}`;
    const scale = Math.max(0.3, Math.min(3.0, txt.scale ?? 1));
    const xExpr = `w*${((txt.xPercent ?? 50) / 100).toFixed(3)}-text_w/2`;
    const yExpr = `h*${((txt.yPercent ?? 76) / 100).toFixed(3)}-th/2`;
    const fontColor = (txt.textColor || "#d7bdec").replace("#", "0x");
    const fontSize = Math.max(
      14,
      Math.min(160, Math.round((txt.fontSize ?? 38) * scale))
    );
    const alpha = Math.max(0.05, Math.min(1, txt.opacity ?? 1)).toFixed(2);
    const start = txt.startSec.toFixed(2);
    const end = (txt.startSec + txt.durationSec).toFixed(2);

    const bgRaw = (txt.textBg ?? "#1b082d").trim().toLowerCase();
    const isTransparentBg =
      bgRaw === "transparent" || bgRaw === "none" || bgRaw === "";
    const boxExpr = isTransparentBg
      ? "box=0"
      : `box=1:boxcolor=${
          bgRaw.startsWith("#") ? `${bgRaw.replace("#", "0x")}@0.78` : "0x07050c@0.72"
        }:boxborderw=14`;

    const strokeW = txt.textStrokeWidth ?? 0;
    const strokeHex = (txt.textStrokeColor || "#000000").replace("#", "0x");
    const borderExpr =
      strokeW > 0
        ? `:borderw=${Math.max(2, Math.round(strokeW * 2.2))}:bordercolor=${strokeHex}`
        : "";

    filterParts.push(
      `[${currentLabel}]drawtext=text='${escapeDrawtext(
        content
      )}':fontcolor=${fontColor}:fontsize=${fontSize}:alpha=${alpha}:x=${xExpr}:y=${yExpr}:${boxExpr}${borderExpr}:enable='between(t,${start},${end})'[${nextLabel}]`
    );
    currentLabel = nextLabel;
  });

  // Ensure Exports subfolder exists for this block
  let exportsFolder = await prisma.contentFolder.findFirst({
    where: {
      clientId: params.clientId,
      contentBlockId: params.blockId,
      name: "Exports",
    },
  });
  if (!exportsFolder) {
    exportsFolder = await prisma.contentFolder.create({
      data: {
        clientId: params.clientId,
        contentBlockId: params.blockId,
        parentId: null,
        name: "Exports",
        color: "#d2c1d6",
        createdBy: params.actorName || "Studio",
      },
    });
  }

  const cleanTitle = (params.composition.meta.title || "render")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .slice(0, 40);
  const fileName = `${cleanTitle || "studio_export"}_${Date.now()}.mp4`;
  const relativePath = path.posix.join(
    params.clientId,
    params.blockId,
    `${crypto.randomBytes(6).toString("hex")}_${fileName}`
  );
  const outAbsPath = path.resolve(resolveStorageRoot(), relativePath);
  await fsp.mkdir(path.dirname(outAbsPath), { recursive: true });

  args.push(
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    `[${currentLabel}]`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "21",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    outAbsPath
  );

  try {
    await execFileAsync("ffmpeg", args, { timeout: 180_000 });
    const stat = await fsp.stat(outAbsPath);

    const createdAsset = await prisma.contentAsset.create({
      data: {
        contentBlockId: params.blockId,
        clientId: params.clientId,
        folderId: exportsFolder.id,
        fileName,
        mimeType: "video/mp4",
        mediaKind: "VIDEO",
        sizeBytes: stat.size,
        storagePath: relativePath,
        uploadedBy: params.actorName || "Chron_0V4 Studio",
        caption: `Render ${params.composition.meta.aspectRatio} · ${params.composition.meta.title}`,
      },
    });

    await prisma.videoProject.update({
      where: { id: params.projectId },
      data: { lastExportAssetId: createdAsset.id },
    });

    return {
      ok: true,
      folderId: exportsFolder.id,
      asset: {
        id: createdAsset.id,
        contentBlockId: createdAsset.contentBlockId,
        clientId: createdAsset.clientId,
        folderId: createdAsset.folderId,
        fileName: createdAsset.fileName,
        mimeType: createdAsset.mimeType,
        mediaKind: "VIDEO",
        sizeBytes: createdAsset.sizeBytes,
        storagePath: createdAsset.storagePath,
        uploadedBy: createdAsset.uploadedBy,
        caption: createdAsset.caption,
        createdAt: createdAsset.createdAt.toISOString(),
      },
    };
  } catch (err) {
    await fsp.rm(outAbsPath, { force: true }).catch(() => {});
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: `Error al renderizar con FFmpeg: ${msg.slice(0, 260)}`,
    };
  }
}
