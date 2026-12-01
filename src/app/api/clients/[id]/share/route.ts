import { NextRequest, NextResponse, connection } from "next/server";
import { ZodError, z } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import {
  listClientUserAccesses,
  requireClientAccess,
  revokeClientUserAccess,
  shareClientWithUser,
  updateClientUserAccessRole,
} from "@/lib/clients/clientAccess";
import {
  listShareAccesses,
  createShareAccess,
  updateShareAccess,
  deleteShareAccess,
} from "@/lib/clients/contentService";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const shareUserCreateSchema = z.object({
  kind: z.literal("user"),
  userIdOrEmail: z.string().trim().min(1, "Selecciona o escribe un usuario"),
  role: z.enum(["EDITOR", "VIEWER"]).optional().default("EDITOR"),
});

const shareUserUpdateSchema = z.object({
  kind: z.literal("user"),
  accessId: z.string().trim().min(1),
  role: z.enum(["EDITOR", "VIEWER"]),
});

function handleError(error: unknown, fallback: string) {
  if (error instanceof NextResponse) return error;
  if (error instanceof ZodError) {
    return NextResponse.json(
      { success: false, error: error.issues[0]?.message ?? "Datos inválidos" },
      { status: 400 }
    );
  }
  const message = error instanceof Error ? error.message : fallback;
  return NextResponse.json({ success: false, error: message }, { status: 400 });
}

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    await connection();
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "READ");

    const [accesses, userTeam] = await Promise.all([
      listShareAccesses(id),
      listClientUserAccesses(id),
    ]);
    return NextResponse.json({
      success: true,
      data: accesses,
      owner: userTeam.owner,
      userAccesses: userTeam.sharedUsers,
    });
  } catch (error) {
    return handleError(error, "No se pudieron cargar los accesos compartidos");
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "OWNER");

    const body = (await req.json()) as Record<string, unknown>;
    if (body?.kind === "user") {
      const parsed = shareUserCreateSchema.parse(body);
      const created = await shareClientWithUser({
        clientId: id,
        userIdOrEmail: parsed.userIdOrEmail,
        role: parsed.role,
      });
      return NextResponse.json({ success: true, userAccess: created }, { status: 201 });
    }

    const created = await createShareAccess(id, body);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    return handleError(error, "No se pudo crear el acceso compartido");
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "OWNER");

    const body = (await req.json()) as Record<string, unknown>;
    if (body?.kind === "user") {
      const parsed = shareUserUpdateSchema.parse(body);
      const updated = await updateClientUserAccessRole({
        clientId: id,
        accessId: parsed.accessId,
        role: parsed.role,
      });
      return NextResponse.json({ success: true, userAccess: updated });
    }

    const updated = await updateShareAccess(id, body);
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return handleError(error, "No se pudo actualizar el acceso compartido");
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    await requireClientAccess(user, id, "OWNER");

    const userAccessId = req.nextUrl.searchParams.get("userAccessId");
    if (userAccessId) {
      await revokeClientUserAccess({ clientId: id, accessId: userAccessId });
      return NextResponse.json({ success: true });
    }

    const shareId = req.nextUrl.searchParams.get("shareId");
    if (!shareId) {
      return NextResponse.json(
        { success: false, error: "Falta el parámetro shareId o userAccessId" },
        { status: 400 }
      );
    }
    await deleteShareAccess(id, shareId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleError(error, "No se pudo revocar el acceso compartido");
  }
}
