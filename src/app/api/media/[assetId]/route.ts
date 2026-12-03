import fs from "node:fs";
import { Readable } from "node:stream";
import { NextRequest, NextResponse, connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth/requireAuth";
import { requireClientAccess } from "@/lib/clients/clientAccess";
import {
  getShareCookieName,
  verifyShareSessionCookie,
} from "@/lib/clients/contentService";
import { openMediaStream } from "@/lib/clients/mediaStorage";
import {
  getOrCreateThumbnail,
  type ThumbVariant,
} from "@/lib/clients/thumbnailService";
import type { MediaKind } from "@/types";

interface RouteContext {
  params: Promise<{ assetId: string }>;
}

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    await connection();
    const { assetId } = await context.params;

    const asset = await prisma.contentAsset.findUnique({
      where: { id: assetId },
    });
    if (!asset) {
      return NextResponse.json({ success: false, error: "Archivo no encontrado" }, { status: 404 });
    }

    const shareToken = req.nextUrl.searchParams.get("shareToken");
    if (shareToken) {
      const share = await prisma.clientShareAccess.findUnique({
        where: { shareToken },
      });
      if (!share || !share.isActive || share.clientId !== asset.clientId) {
        return NextResponse.json({ success: false, error: "Acceso denegado" }, { status: 403 });
      }
      if (share.pinHash) {
        const cookieVal = req.cookies.get(getShareCookieName(shareToken))?.value;
        if (!verifyShareSessionCookie(cookieVal, share.id, shareToken)) {
          return NextResponse.json({ success: false, error: "PIN requerido" }, { status: 401 });
        }
      }
    } else {
      const user = await requireAuth(req);
      await requireClientAccess(user, asset.clientId, "READ");
    }

    const download = req.nextUrl.searchParams.get("download") === "1";
    const rawThumb = req.nextUrl.searchParams.get("thumb");
    const thumbVariant: ThumbVariant | null =
      !download && (rawThumb === "sm" || rawThumb === "md" || rawThumb === "lg")
        ? rawThumb
        : null;

    if (
      thumbVariant &&
      (asset.mediaKind === "PHOTO" || asset.mediaKind === "VIDEO")
    ) {
      const thumbPath = await getOrCreateThumbnail({
        assetId: asset.id,
        storagePath: asset.storagePath,
        mediaKind: asset.mediaKind as MediaKind,
        variant: thumbVariant,
      });

      if (thumbPath) {
        const thumbStat = await fs.promises.stat(thumbPath);
        const thumbWebStream = Readable.toWeb(
          fs.createReadStream(thumbPath)
        ) as ReadableStream;
        return new Response(thumbWebStream, {
          status: 200,
          headers: {
            "Content-Type": "image/webp",
            "Content-Length": String(thumbStat.size),
            "Cache-Control": "private, max-age=31536000, immutable",
          },
        });
      }

      if (asset.mediaKind === "VIDEO") {
        return NextResponse.json(
          { success: false, error: "Miniatura no disponible" },
          { status: 404 }
        );
      }
    }

    const stream = await openMediaStream(asset.storagePath, req.headers.get("range"));
    const webStream = Readable.toWeb(stream.nodeStream) as ReadableStream;

    const headers = new Headers();
    headers.set("Content-Type", asset.mimeType || "application/octet-stream");
    headers.set("Accept-Ranges", "bytes");
    headers.set(
      "Cache-Control",
      download ? "private, max-age=300" : "private, max-age=31536000, immutable"
    );
    headers.set("Content-Length", String(stream.end - stream.start + 1));

    if (stream.isPartial) {
      headers.set("Content-Range", `bytes ${stream.start}-${stream.end}/${stream.size}`);
    }

    if (download) {
      const safeName = asset.fileName.replace(/["\r\n]/g, "_");
      headers.set("Content-Disposition", `attachment; filename="${safeName}"`);
    }

    return new Response(webStream, {
      status: stream.isPartial ? 206 : 200,
      headers,
    });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    const message = error instanceof Error ? error.message : "No se pudo leer el archivo";
    return NextResponse.json({ success: false, error: message }, { status: 404 });
  }
}
