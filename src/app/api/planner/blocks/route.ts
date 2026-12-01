import { NextResponse, connection } from "next/server";
import { ZodError } from "zod";
import { requireAuth } from "@/lib/auth/requireAuth";
import { formatLocalTodayIso } from "@/components/chron0v4/dateUtils";
import {
  confirmDraftTimeBlocks,
  createTimeBlock,
  deleteTimeBlock,
  discardDraftTimeBlocks,
  getWeeklySchedule,
  updateTimeBlock,
} from "@/lib/planner/plannerService";

export async function GET(req: Request) {
  await connection();
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const weekStart = searchParams.get("weekStart") ?? formatLocalTodayIso();
    const schedule = await getWeeklySchedule(weekStart, user.id);
    return NextResponse.json({ success: true, schedule });
  } catch (error) {
    console.error("Error fetching weekly schedule:", error);
    return NextResponse.json(
      { success: false, error: "Error al cargar la planificación semanal" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = (await req.json()) as Record<string, unknown>;

    if (body.action === "confirm_drafts") {
      const count = await confirmDraftTimeBlocks({
        date: typeof body.date === "string" ? body.date : undefined,
        weekStart:
          typeof body.weekStart === "string" ? body.weekStart : undefined,
      });
      return NextResponse.json({ success: true, confirmedCount: count });
    }

    if (body.action === "discard_drafts") {
      const count = await discardDraftTimeBlocks({
        date: typeof body.date === "string" ? body.date : undefined,
        weekStart:
          typeof body.weekStart === "string" ? body.weekStart : undefined,
      });
      return NextResponse.json({ success: true, discardedCount: count });
    }

    const block = await createTimeBlock(body, user.id);
    return NextResponse.json({ success: true, block }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos para el bloque",
        },
        { status: 400 }
      );
    }
    console.error("Error creating time block:", error);
    return NextResponse.json(
      { success: false, error: "Error al crear bloque de tiempo" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body: unknown = await req.json();
    const block = await updateTimeBlock(body);
    return NextResponse.json({ success: true, block });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos para actualizar",
        },
        { status: 400 }
      );
    }
    console.error("Error updating time block:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Error al actualizar el bloque",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Falta el id del bloque" },
        { status: 400 }
      );
    }

    await deleteTimeBlock(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting time block:", error);
    return NextResponse.json(
      { success: false, error: "Error al eliminar el bloque" },
      { status: 500 }
    );
  }
}
