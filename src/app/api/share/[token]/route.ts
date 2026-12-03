import { NextRequest, NextResponse, connection } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildSharedClientBundle,
  createContentBlock,
  createContentFolder,
  deleteContentAsset,
  deleteContentBlock,
  deleteContentFolder,
  getShareCookieName,
  moveContentAssetToFolder,
  resolveShareAccessByToken,
  signShareSessionCookie,
  updateContentBlock,
  updateContentFolder,
  uploadAssetsToBlock,
  verifySharePin,
  verifyShareSessionCookie,
} from "@/lib/clients/contentService";

interface RouteContext {
  params: Promise<{ token: string }>;
}

async function resolveAuthorizedShare(req: NextRequest, token: string, requireEditor = false) {
  const record = await resolveShareAccessByToken(token);
  if (!record) {
    return { error: NextResponse.json({ success: false, error: "Enlace compartido no válido" }, { status: 404 }) };
  }
  if (!record.isActive) {
    return {
      error: NextResponse.json(
        { success: false, error: "Este acceso compartido está pausado o revocado" },
        { status: 403 }
      ),
    };
  }
  if (record.pinHash) {
    const cookieVal = req.cookies.get(getShareCookieName(token))?.value;
    if (!verifyShareSessionCookie(cookieVal, record.id, token)) {
      return {
        pinRequired: record,
      };
    }
  }
  if (requireEditor && record.role !== "EDITOR") {
    return {
      error: NextResponse.json(
        { success: false, error: "Este enlace solo tiene permisos de lectura" },
        { status: 403 }
      ),
    };
  }
  return { record };
}

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    await connection();
    const { token } = await context.params;
    const auth = await resolveAuthorizedShare(req, token, false);
    if (auth.error) return auth.error;

    if (auth.pinRequired) {
      return NextResponse.json({
        success: true,
        requiresPin: true,
        collaboratorName: auth.pinRequired.collaboratorName,
        clientName: auth.pinRequired.client.name,
      });
    }

    const record = auth.record!;
    await prisma.clientShareAccess.update({
      where: { id: record.id },
      data: { lastAccessedAt: new Date() },
    });

    return NextResponse.json({
      success: true,
      requiresPin: false,
      data: buildSharedClientBundle(record),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo cargar el portal compartido";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { token } = await context.params;
    const contentType = req.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const auth = await resolveAuthorizedShare(req, token, true);
      if (auth.error) return auth.error;
      if (auth.pinRequired || !auth.record) {
        return NextResponse.json({ success: false, error: "PIN requerido" }, { status: 401 });
      }

      const formData = await req.formData();
      const blockId = formData.get("blockId");
      if (typeof blockId !== "string" || !blockId.trim()) {
        return NextResponse.json({ success: false, error: "Falta blockId" }, { status: 400 });
      }

      const rawFiles = formData
        .getAll("files")
        .filter((entry): entry is File => entry instanceof File && entry.size > 0);
      if (rawFiles.length === 0) {
        return NextResponse.json(
          { success: false, error: "No se recibieron archivos válidos" },
          { status: 400 }
        );
      }

      const captionRaw = formData.get("caption");
      const caption =
        typeof captionRaw === "string" && captionRaw.trim()
          ? captionRaw.trim().slice(0, 300)
          : null;
      const folderIdRaw = formData.get("folderId");
      const folderId =
        typeof folderIdRaw === "string" && folderIdRaw.trim()
          ? folderIdRaw.trim()
          : null;

      const prepared = await Promise.all(
        rawFiles.map(async (file) => ({
          name: file.name,
          type: file.type,
          buffer: Buffer.from(await file.arrayBuffer()),
        }))
      );

      const uploaded = await uploadAssetsToBlock({
        clientId: auth.record.clientId,
        blockId: blockId.trim(),
        uploadedBy: auth.record.collaboratorName,
        files: prepared,
        caption,
        folderId,
      });

      return NextResponse.json({ success: true, data: uploaded }, { status: 201 });
    }

    const body = await req.json();
    if (body?.action === "verify_pin") {
      const record = await resolveShareAccessByToken(token);
      if (!record) {
        return NextResponse.json({ success: false, error: "Enlace compartido no válido" }, { status: 404 });
      }
      if (!record.isActive) {
        return NextResponse.json(
          { success: false, error: "Este enlace compartido está pausado o revocado" },
          { status: 403 }
        );
      }

      const pin = typeof body.pin === "string" ? body.pin.trim() : "";
      if (record.pinHash && !verifySharePin(pin, record.pinHash)) {
        return NextResponse.json({ success: false, error: "PIN incorrecto" }, { status: 401 });
      }

      await prisma.clientShareAccess.update({
        where: { id: record.id },
        data: { lastAccessedAt: new Date() },
      });

      const res = NextResponse.json({
        success: true,
        data: buildSharedClientBundle(record),
      });
      res.cookies.set(
        getShareCookieName(token),
        signShareSessionCookie(record.id, token),
        {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: 60 * 60 * 24 * 14,
        }
      );
      return res;
    }

    const auth = await resolveAuthorizedShare(req, token, true);
    if (auth.error) return auth.error;
    if (auth.pinRequired || !auth.record) {
      return NextResponse.json({ success: false, error: "PIN requerido" }, { status: 401 });
    }

    if (body?.action === "create_block") {
      const created = await createContentBlock(auth.record.clientId, {
        ...body,
        createdBy: auth.record.collaboratorName,
      });
      return NextResponse.json({ success: true, data: created }, { status: 201 });
    }

    if (body?.action === "create_folder") {
      if (typeof body.blockId !== "string" || !body.blockId.trim()) {
        return NextResponse.json({ success: false, error: "Falta blockId" }, { status: 400 });
      }
      const created = await createContentFolder({
        clientId: auth.record.clientId,
        blockId: body.blockId.trim(),
        rawInput: { name: body.name, parentId: body.parentId ?? null },
        actorName: auth.record.collaboratorName,
      });
      return NextResponse.json({ success: true, data: created }, { status: 201 });
    }

    return NextResponse.json({ success: false, error: "Acción no soportada" }, { status: 400 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message ?? "Datos inválidos" },
        { status: 400 }
      );
    }
    const message = error instanceof Error ? error.message : "Error en la operación colaborativa";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const { token } = await context.params;
    const auth = await resolveAuthorizedShare(req, token, true);
    if (auth.error) return auth.error;
    if (auth.pinRequired || !auth.record) {
      return NextResponse.json({ success: false, error: "PIN requerido" }, { status: 401 });
    }

    const body = await req.json();
    if (body?.action === "rename_folder") {
      if (typeof body.blockId !== "string" || !body.blockId.trim()) {
        return NextResponse.json({ success: false, error: "Falta blockId" }, { status: 400 });
      }
      const updated = await updateContentFolder({
        clientId: auth.record.clientId,
        blockId: body.blockId.trim(),
        rawInput: { id: body.id, name: body.name },
      });
      return NextResponse.json({ success: true, data: updated });
    }
    if (body?.action === "move_asset") {
      if (typeof body.blockId !== "string" || !body.blockId.trim()) {
        return NextResponse.json({ success: false, error: "Falta blockId" }, { status: 400 });
      }
      const updated = await moveContentAssetToFolder({
        clientId: auth.record.clientId,
        blockId: body.blockId.trim(),
        rawInput: { assetId: body.assetId, folderId: body.folderId ?? null },
      });
      return NextResponse.json({ success: true, data: updated });
    }

    const updated = await updateContentBlock(auth.record.clientId, body);
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message ?? "Datos inválidos" },
        { status: 400 }
      );
    }
    const message = error instanceof Error ? error.message : "No se pudo actualizar el bloque";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const { token } = await context.params;
    const auth = await resolveAuthorizedShare(req, token, true);
    if (auth.error) return auth.error;
    if (auth.pinRequired || !auth.record) {
      return NextResponse.json({ success: false, error: "PIN requerido" }, { status: 401 });
    }

    const assetId = req.nextUrl.searchParams.get("assetId");
    const blockId = req.nextUrl.searchParams.get("blockId");
    const folderId = req.nextUrl.searchParams.get("folderId");

    if (assetId) {
      await deleteContentAsset(auth.record.clientId, assetId);
      return NextResponse.json({ success: true });
    }
    if (folderId && blockId) {
      await deleteContentFolder(auth.record.clientId, blockId, folderId);
      return NextResponse.json({ success: true });
    }
    if (blockId) {
      await deleteContentBlock(auth.record.clientId, blockId);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { success: false, error: "Falta assetId o blockId" },
      { status: 400 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo eliminar el elemento";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
