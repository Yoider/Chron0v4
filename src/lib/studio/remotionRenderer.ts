import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import { prisma } from "@/lib/prisma";
import {
  resolveSafeMediaPath,
  resolveStorageRoot,
} from "@/lib/clients/mediaStorage";
import { getOrCreateThumbnail } from "@/lib/clients/thumbnailService";
import type { ContentAsset, MediaKind } from "@/types";
import type { StudioComposition } from "./compositionTypes";
import type { FfmpegRenderResult } from "./ffmpegRenderer";

let cachedBundleLocation: string | null = null;

async function resolveRemotionBundle(): Promise<string> {
  const prebundled = path.join(process.cwd(), ".remotion-bundle");
  if (fs.existsSync(path.join(prebundled, "index.html"))) {
    return prebundled;
  }
  if (cachedBundleLocation && fs.existsSync(cachedBundleLocation)) {
    return cachedBundleLocation;
  }

  const { bundle } = await import("@remotion/bundler");
  const entryPoint = path.join(process.cwd(), "src", "remotion", "index.ts");
  cachedBundleLocation = await bundle({
    entryPoint,
    webpackOverride: (config) => ({
      ...config,
      resolve: {
        ...config.resolve,
        alias: {
          ...(config.resolve?.alias ?? {}),
          "@": path.join(process.cwd(), "src"),
        },
      },
    }),
  });
  return cachedBundleLocation;
}

interface LocalAssetEntry {
  id: string;
  absPath: string;
  storagePath: string;
  mimeType: string;
  mediaKind: MediaKind;
}

function startEphemeralMediaServer(
  assetMap: Map<string, LocalAssetEntry>
): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url || "/", "http://127.0.0.1");
        const match = url.pathname.match(/^\/api\/media\/([^/]+)$/);
        if (!match) {
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        const assetId = decodeURIComponent(match[1]);
        const entry = assetMap.get(assetId);
        if (!entry) {
          res.writeHead(404);
          res.end("Asset not found");
          return;
        }

        let targetPath = entry.absPath;
        let contentType = entry.mimeType || "application/octet-stream";

        if (url.searchParams.get("thumb") === "lg" && entry.mediaKind === "PHOTO") {
          try {
            const thumbPath = await getOrCreateThumbnail({
              assetId: entry.id,
              storagePath: entry.storagePath,
              mediaKind: entry.mediaKind,
              variant: "lg",
            });
            if (thumbPath && fs.existsSync(thumbPath)) {
              targetPath = thumbPath;
              contentType = "image/webp";
            }
          } catch {
            // Serve original file if thumb fails
          }
        }

        const stat = await fsp.stat(targetPath);
        const total = stat.size;
        const range = req.headers.range;

        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Access-Control-Allow-Origin", "*");

        if (range) {
          const parts = range.replace(/bytes=/, "").split("-");
          const start = Number.parseInt(parts[0], 10);
          const end = parts[1] ? Number.parseInt(parts[1], 10) : total - 1;
          if (!Number.isFinite(start) || start >= total) {
            res.writeHead(416, { "Content-Range": `bytes */${total}` });
            res.end();
            return;
          }
          const safeEnd = Math.min(total - 1, Number.isFinite(end) ? end : total - 1);
          const chunkSize = safeEnd - start + 1;
          res.writeHead(206, {
            "Content-Range": `bytes ${start}-${safeEnd}/${total}`,
            "Content-Length": chunkSize,
            "Content-Type": contentType,
          });
          fs.createReadStream(targetPath, { start, end: safeEnd }).pipe(res);
          return;
        }

        res.writeHead(200, {
          "Content-Length": total,
          "Content-Type": contentType,
        });
        fs.createReadStream(targetPath).pipe(res);
      } catch {
        if (!res.headersSent) {
          res.writeHead(500);
        }
        res.end();
      }
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

export async function renderCompositionWithRemotion(params: {
  clientId: string;
  blockId: string;
  projectId: string;
  actorName: string;
  composition: StudioComposition;
  watermarkAssetId?: string | null;
}): Promise<FfmpegRenderResult> {
  const v1Track = params.composition.tracks.find((t) => t.id === "V1");
  const o1Track = params.composition.tracks.find((t) => t.id === "O1");
  const a1Track = params.composition.tracks.find((t) => t.id === "A1");

  const vClips = v1Track?.clips ?? [];
  if (vClips.length === 0) {
    return {
      ok: false,
      error: "Añade al menos 1 clip de vídeo o imagen en la pista V1 antes de exportar.",
    };
  }

  const assetIds = Array.from(
    new Set(
      [
        ...vClips,
        ...(o1Track?.clips ?? []),
        ...(a1Track?.clips ?? []),
      ]
        .map((c) => c.assetId)
        .filter((id): id is string => Boolean(id))
        .concat(params.watermarkAssetId ? [params.watermarkAssetId] : [])
    )
  );

  const dbAssets = await prisma.contentAsset.findMany({
    where: {
      id: { in: assetIds },
      contentBlockId: params.blockId,
      clientId: params.clientId,
    },
  });

  const localAssets = new Map<string, LocalAssetEntry>();
  for (const a of dbAssets) {
    const absPath = resolveSafeMediaPath(a.storagePath);
    if (!fs.existsSync(absPath)) {
      return {
        ok: false,
        error: `El archivo "${a.fileName}" no se encuentra en el almacenamiento físico de este servidor.`,
      };
    }
    localAssets.set(a.id, {
      id: a.id,
      absPath,
      storagePath: a.storagePath,
      mimeType: a.mimeType,
      mediaKind: a.mediaKind as MediaKind,
    });
  }

  if (localAssets.size === 0) {
    return {
      ok: false,
      error: "No hay archivos físicos válidos en la pista V1 para renderizar.",
    };
  }

  // Ensure Exports subfolder exists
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
        name: "Exports",
        color: "#d1c5b6",
        createdBy: params.actorName,
      },
    });
  }

  const safeTitle = params.composition.meta.title
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .slice(0, 48);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outFileName = `${safeTitle || "Chron0v4_Reel"}_${stamp}.mp4`;
  const uniqueDiskName = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}-${outFileName}`;
  const relStoragePath = path
    .join(params.clientId, params.blockId, uniqueDiskName)
    .replace(/\\/g, "/");
  const absOutPath = path.join(resolveStorageRoot(), relStoragePath);
  await fsp.mkdir(path.dirname(absOutPath), { recursive: true });

  const { server, baseUrl } = await startEphemeralMediaServer(localAssets);

  try {
    const serveUrl = await resolveRemotionBundle();
    const { selectComposition, renderMedia } = await import("@remotion/renderer");

    const browserExecutable =
      process.env.REMOTION_CHROME_EXECUTABLE?.trim() || undefined;
    const inputProps = {
      composition: params.composition,
      mediaBaseUrl: baseUrl,
      shareToken: null,
      watermarkAssetId: params.watermarkAssetId ?? null,
      isServerRender: true,
    };

    const composition = await selectComposition({
      serveUrl,
      id: "Chron0v4Reel",
      inputProps,
      browserExecutable,
      chromiumOptions: {
        disableWebSecurity: true,
        gl: "swangle",
      },
    });

    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      outputLocation: absOutPath,
      inputProps,
      concurrency: 2,
      browserExecutable,
      chromiumOptions: {
        disableWebSecurity: true,
        gl: "swangle",
      },
    });

    const stat = await fsp.stat(absOutPath);
    const created = await prisma.contentAsset.create({
      data: {
        contentBlockId: params.blockId,
        clientId: params.clientId,
        folderId: exportsFolder.id,
        fileName: outFileName,
        mimeType: "video/mp4",
        mediaKind: "VIDEO",
        sizeBytes: stat.size,
        storagePath: relStoragePath,
        uploadedBy: params.actorName,
        caption: `Exportado con Remotion (${params.composition.meta.templateId ?? "gastro-fast"} · ${params.composition.meta.aspectRatio})`,
      },
    });

    const asset: ContentAsset = {
      id: created.id,
      contentBlockId: created.contentBlockId,
      clientId: created.clientId,
      folderId: created.folderId,
      fileName: created.fileName,
      mimeType: created.mimeType,
      mediaKind: "VIDEO",
      sizeBytes: created.sizeBytes,
      storagePath: created.storagePath,
      uploadedBy: created.uploadedBy,
      caption: created.caption,
      trashedAt: null,
      createdAt: created.createdAt.toISOString(),
    };

    return { ok: true, asset, folderId: exportsFolder.id };
  } catch (err) {
    await fsp.unlink(absOutPath).catch(() => {});
    const msg = err instanceof Error ? err.message : String(err);
    console.warn("[remotionRenderer] render failed:", msg);
    return {
      ok: false,
      error: `Error renderizando con Remotion: ${msg.slice(0, 260)}`,
    };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
