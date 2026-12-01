import { NextResponse, connection } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import {
  listDailyReviews,
  upsertDailyReview,
} from "@/lib/planner/plannerService";

export async function GET(req: Request) {
  await connection();
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const weekStart = searchParams.get("weekStart");
    const reviews = await listDailyReviews(weekStart, user.id);
    return NextResponse.json({ success: true, reviews });
  } catch (error) {
    console.error("Error fetching daily reviews:", error);
    return NextResponse.json(
      { success: false, error: "Error al obtener cierres diarios" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body: unknown = await req.json();
    const review = await upsertDailyReview(body, user.id);
    return NextResponse.json({ success: true, review }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos para cierre diario",
        },
        { status: 400 }
      );
    }
    console.error("Error saving daily review:", error);
    return NextResponse.json(
      { success: false, error: "Error al guardar el cierre del día" },
      { status: 500 }
    );
  }
}
