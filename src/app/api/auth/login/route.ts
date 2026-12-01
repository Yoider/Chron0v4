import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  createSession,
  getUserByEmail,
  toSafeUser,
  verifyPassword,
} from "@/lib/auth/authService";
import { SESSION_COOKIE, SESSION_TTL_DAYS } from "@/lib/auth/sessionCookie";

const loginSchema = z.object({
  email: z.string().trim().email("Correo electrónico inválido"),
  password: z.string().min(1, "Introduce tu contraseña"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message ?? "Credenciales inválidas",
        },
        { status: 400 }
      );
    }

    const user = await getUserByEmail(parsed.data.email);
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return NextResponse.json(
        { success: false, error: "Correo o contraseña incorrectos" },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        { success: false, error: "Esta cuenta está desactivada" },
        { status: 403 }
      );
    }

    const { cookieValue } = await createSession(user.id, {
      userAgent: req.headers.get("user-agent"),
      ipAddress:
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    });

    const res = NextResponse.json({
      success: true,
      user: toSafeUser(user),
    });

    res.cookies.set(SESSION_COOKIE, cookieValue, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
    });

    return res;
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json(
      { success: false, error: "No se pudo iniciar sesión" },
      { status: 500 }
    );
  }
}
