import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import type { MediaKind } from "@/types";
import { resolveSafeMediaPath, resolveStorageRoot } from "./mediaStorage";

const execFileAsync = promisify(execFile);

export type ThumbVariant = "sm" | "md" | "lg";

const VARIANT_CONFIG: Record<ThumbVariant, { maxWidth: number; quality: number }> = {
  sm: { maxWidth: 160, quality: 75 },
  md: { maxWidth: 480, quality: 80 },
  lg: { maxWidth: 1080, quality: 84 },
};

const MAX_CONCURRENT_JOBS = 3;
let activeJobs = 0;
const waitQueue: Array<() => void> = [];
const inFlightJobs = new Map<string, Promise<string | null>>();

function acquireSlot(): Promise<() => void> {
  if (activeJobs < MAX_CONCURRENT_JOBS) {
    activeJobs += 1;
    return Promise.resolve(() => {
      activeJobs = Math.max(0, activeJobs - 1);
      const next = waitQueue.shift();
      if (next) next();
    });
  }

  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeJobs += 1;
      resolve(() => {
        activeJobs = Math.max(0, activeJobs - 1);
        const next = waitQueue.shift();
        if (next) next();
      });
    });
  });
}

function resolveThumbDir(): string {
  return path.join(resolveStorageRoot(), ".thumbs");
}

function getThumbPath(assetId: string, variant: ThumbVariant): string {
  const safeId = assetId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) {
    throw new Error("Identificador de miniatura inválido");
  }
  return path.join(resolveThumbDir(), `${safeId}_${variant}.webp`);
}

async function fileExistsNonEmpty(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.promises.stat(filePath);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

async function generateVideoPoster(
  sourceFullPath: string,
  tmpPath: string,
  cfg: { maxWidth: number; quality: number }
): Promise<boolean> {
  const runAt = async (offset: string): Promise<boolean> => {
    try {
      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-ss",
          offset,
          "-i",
          sourceFullPath,
          "-vframes",
          "1",
          "-vf",
          `scale='min(${cfg.maxWidth},iw)':-2`,
          "-c:v",
          "libwebp",
          "-quality",
          String(cfg.quality),
          "-f",
          "webp",
          tmpPath,
        ],
        { timeout: 15000 }
      );
      return await fileExistsNonEmpty(tmpPath);
    } catch {
      return false;
    }
  };

  if (await runAt("00:00:00.5")) return true;
  return await runAt("0");
}

/**
 * Returns the disk path to a cached WebP thumbnail for the given asset and variant,
 * generating it atomically on demand with bounded concurrency.
 */
export async function getOrCreateThumbnail(params: {
  assetId: string;
  storagePath: string;
  mediaKind: MediaKind;
  variant: ThumbVariant;
}): Promise<string | null> {
  if (params.mediaKind !== "PHOTO" && params.mediaKind !== "VIDEO") {
    return null;
  }

  let finalPath: string;
  try {
    finalPath = getThumbPath(params.assetId, params.variant);
  } catch {
    return null;
  }

  if (await fileExistsNonEmpty(finalPath)) {
    return finalPath;
  }

  const jobKey = `${params.assetId}:${params.variant}`;
  const existingJob = inFlightJobs.get(jobKey);
  if (existingJob) {
    return existingJob;
  }

  const jobPromise = (async (): Promise<string | null> => {
    const release = await acquireSlot();
    const tmpPath = `${finalPath}.${process.pid}.${Date.now()}.${Math.random()
      .toString(36)
      .slice(2, 7)}.tmp`;

    try {
      if (await fileExistsNonEmpty(finalPath)) {
        return finalPath;
      }

      const sourceFullPath = resolveSafeMediaPath(params.storagePath);
      if (!(await fileExistsNonEmpty(sourceFullPath))) {
        return null;
      }

      await fs.promises.mkdir(resolveThumbDir(), { recursive: true });
      const cfg = VARIANT_CONFIG[params.variant];

      if (params.mediaKind === "PHOTO") {
        await sharp(sourceFullPath)
          .rotate()
          .resize({ width: cfg.maxWidth, withoutEnlargement: true })
          .webp({ quality: cfg.quality })
          .toFile(tmpPath);
      } else {
        const ok = await generateVideoPoster(sourceFullPath, tmpPath, cfg);
        if (!ok) {
          await fs.promises.unlink(tmpPath).catch(() => {});
          return null;
        }
      }

      if (!(await fileExistsNonEmpty(tmpPath))) {
        await fs.promises.unlink(tmpPath).catch(() => {});
        return null;
      }

      await fs.promises.rename(tmpPath, finalPath);
      return finalPath;
    } catch {
      await fs.promises.unlink(tmpPath).catch(() => {});
      return null;
    } finally {
      release();
    }
  })().finally(() => {
    inFlightJobs.delete(jobKey);
  });

  inFlightJobs.set(jobKey, jobPromise);
  return jobPromise;
}

/**
 * Pre-warms sm & md WebP thumbnails in background after upload without blocking the HTTP response.
 */
export function warmAssetThumbnails(params: {
  id: string;
  storagePath: string;
  mediaKind: MediaKind;
}): void {
  if (params.mediaKind !== "PHOTO" && params.mediaKind !== "VIDEO") return;

  for (const variant of ["sm", "md"] as const) {
    void getOrCreateThumbnail({
      assetId: params.id,
      storagePath: params.storagePath,
      mediaKind: params.mediaKind,
      variant,
    }).catch(() => {});
  }
}

export async function deleteAssetThumbnails(assetId: string): Promise<void> {
  const variants: ThumbVariant[] = ["sm", "md", "lg"];
  await Promise.all(
    variants.map(async (variant) => {
      try {
        const p = getThumbPath(assetId, variant);
        await fs.promises.unlink(p);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code !== "ENOENT") {
          console.error("Failed deleting thumbnail:", err);
        }
      }
    })
  );
}
