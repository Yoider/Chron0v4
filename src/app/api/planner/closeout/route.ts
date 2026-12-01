import { NextResponse, connection } from "next/server";
import { requireAuth } from "@/lib/auth/requireAuth";
import { formatLocalTodayIso } from "@/components/chron0v4/dateUtils";
import { buildDailyCloseoutDigest } from "@/lib/planner/plannerService";

export async function GET(req: Request) {
  await connection();
  try {
    await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const date = searchParams.get("date") ?? formatLocalTodayIso();
    const digest = await buildDailyCloseoutDigest(date);
    return NextResponse.json({ success: true, digest });
  } catch (error) {
    console.error("Error building daily closeout digest:", error);
    return NextResponse.json(
      { success: false, error: "Error al recopilar el cierre del día" },
      { status: 500 }
    );
  }
}
