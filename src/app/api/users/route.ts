import { NextResponse, connection, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin, requireAuth } from "@/lib/auth/requireAuth";
import {
  createManagedUser,
  listSafeUsers,
  updateManagedUser,
} from "@/lib/auth/authService";

const createUserSchema = z.object({
  name: z.string().trim().min(1, "Nombre obligatorio").max(80),
  email: z.string().trim().email("Correo electrónico inválido"),
  password: z.string().min(6, "Contraseña mínima de 6 caracteres").max(128),
  role: z.enum(["ADMIN", "USER", "VIEWER"]).optional().default("USER"),
});

const updateUserSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1).max(80).optional(),
  role: z.enum(["ADMIN", "USER", "VIEWER"]).optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(6).max(128).optional(),
});

export async function GET(req: NextRequest) {
  await connection();
  try {
    const me = await requireAuth(req);
    const users = await listSafeUsers();
    const visible =
      me.role === "ADMIN"
        ? users
        : users
            .filter((u) => u.isActive && u.id !== me.id)
            .map((u) => ({
              id: u.id,
              name: u.name,
              email: u.email,
              role: u.role,
              isActive: u.isActive,
              createdAt: u.createdAt,
            }));
    return NextResponse.json({ success: true, users: visible });
  } catch (err) {
    if (err instanceof NextResponse) return err;
    return NextResponse.json(
      { success: false, error: "Error cargando usuarios" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin(req);
    const body = await req.json();
    const parsed = createUserSchema.parse(body);
    const created = await createManagedUser(parsed);
    return NextResponse.json({ success: true, user: created }, { status: 201 });
  } catch (err) {
    if (err instanceof NextResponse) return err;
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: err.issues[0]?.message ?? "Datos inválidos" },
        { status: 400 }
      );
    }
    const msg = err instanceof Error ? err.message : "No se pudo crear el usuario";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const body = await req.json();
    const parsed = updateUserSchema.parse(body);
    const updated = await updateManagedUser(admin.id, parsed);
    return NextResponse.json({ success: true, user: updated });
  } catch (err) {
    if (err instanceof NextResponse) return err;
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: err.issues[0]?.message ?? "Datos inválidos" },
        { status: 400 }
      );
    }
    const msg = err instanceof Error ? err.message : "No se pudo actualizar el usuario";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
