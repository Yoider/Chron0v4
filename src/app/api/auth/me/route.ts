import { NextResponse, connection, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import { toSafeUser, updateOwnProfile } from "@/lib/auth/authService";

const updateMeSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().email("Correo inválido").optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().optional(),
});

export async function GET(req: NextRequest) {
  await connection();
  try {
    const user = await requireAuth(req);
    return NextResponse.json({ success: true, user: toSafeUser(user) });
  } catch (err) {
    if (err instanceof NextResponse) return err;
    return NextResponse.json(
      { success: false, error: "No autenticado" },
      { status: 401 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const body = await req.json();
    const parsed = updateMeSchema.parse(body);
    const updated = await updateOwnProfile(user.id, parsed);
    return NextResponse.json({ success: true, user: updated });
  } catch (err) {
    if (err instanceof NextResponse) return err;
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: err.issues[0]?.message ?? "Datos inválidos" },
        { status: 400 }
      );
    }
    const msg = err instanceof Error ? err.message : "No se pudo actualizar el perfil";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
