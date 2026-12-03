import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/requireAuth";
import { requireClientAccess } from "@/lib/clients/clientAccess";
import {
  getShareCookieName,
  resolveShareAccessByToken,
  verifyShareSessionCookie,
} from "@/lib/clients/contentService";

export interface StudioAccessResult {
  actorName: string;
  isShare: boolean;
}

/**
 * Resolves Studio access for either a logged-in Chron_0V4 user or an external
 * collaborator authenticating via ?shareToken=... (and optional PIN cookie).
 */
export async function resolveStudioAccess(
  req: NextRequest,
  clientId: string,
  mode: "READ" | "WRITE"
): Promise<StudioAccessResult> {
  const shareToken = req.nextUrl.searchParams.get("shareToken")?.trim();

  if (shareToken) {
    const record = await resolveShareAccessByToken(shareToken);
    if (!record) {
      throw NextResponse.json(
        { success: false, error: "Enlace compartido no válido" },
        { status: 404 }
      );
    }
    if (!record.isActive) {
      throw NextResponse.json(
        { success: false, error: "Este acceso compartido está pausado o revocado" },
        { status: 403 }
      );
    }
    if (record.clientId !== clientId) {
      throw NextResponse.json(
        { success: false, error: "Este enlace no tiene acceso a esta carpeta" },
        { status: 403 }
      );
    }
    if (record.pinHash) {
      const cookieVal = req.cookies.get(getShareCookieName(shareToken))?.value;
      if (!verifyShareSessionCookie(cookieVal, record.id, shareToken)) {
        throw NextResponse.json(
          { success: false, error: "PIN requerido" },
          { status: 401 }
        );
      }
    }
    if (mode === "WRITE" && record.role !== "EDITOR") {
      throw NextResponse.json(
        { success: false, error: "Este enlace solo tiene permisos de lectura" },
        { status: 403 }
      );
    }

    return {
      actorName: record.collaboratorName,
      isShare: true,
    };
  }

  const user = await requireAuth(req);
  await requireClientAccess(user, clientId, mode);

  return {
    actorName: user.name,
    isShare: false,
  };
}
