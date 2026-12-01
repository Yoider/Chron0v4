import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth/requireAuth";

// GET /api/events
export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const month = searchParams.get("month"); // optional YYYY-MM

    const where = month
      ? { userId: user.id, date: { startsWith: month } }
      : { userId: user.id };

    const events = await prisma.calendarEvent.findMany({
      where,
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });

    return NextResponse.json({ success: true, events });
  } catch (error) {
    console.error("Error fetching events:", error);
    return NextResponse.json(
      { success: false, error: "Error al obtener eventos" },
      { status: 500 }
    );
  }
}

// POST /api/events
export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = await req.json();
    const { title, description, date, startTime, endTime, category, color } = body;

    if (!title || !date) {
      return NextResponse.json(
        { success: false, error: "Título y fecha son obligatorios" },
        { status: 400 }
      );
    }

    const event = await prisma.calendarEvent.create({
      data: {
        userId: user.id,
        title: title.trim(),
        description: description?.trim() || null,
        date,
        startTime: startTime || null,
        endTime: endTime || null,
        category: category || "PERSONAL",
        color: color || "#a855f7",
      },
    });

    return NextResponse.json({ success: true, event });
  } catch (error) {
    console.error("Error creating event:", error);
    return NextResponse.json(
      { success: false, error: "Error al crear evento" },
      { status: 500 }
    );
  }
}

// PUT /api/events: update event
export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const { id, title, description, date, startTime, endTime, category, color } = body;

    if (!id || !title || !date) {
      return NextResponse.json(
        { success: false, error: "ID, título y fecha son obligatorios" },
        { status: 400 }
      );
    }

    const updated = await prisma.calendarEvent.update({
      where: { id },
      data: {
        title: title.trim(),
        description: description?.trim() || null,
        date,
        startTime: startTime || null,
        endTime: endTime || null,
        category: category || "PERSONAL",
        color: color || "#a855f7",
      },
    });

    return NextResponse.json({ success: true, event: updated });
  } catch (error) {
    console.error("Error updating event:", error);
    return NextResponse.json(
      { success: false, error: "Error al actualizar evento" },
      { status: 500 }
    );
  }
}

// DELETE /api/events?id=...
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { success: false, error: "Falta el ID del evento" },
        { status: 400 }
      );
    }

    await prisma.calendarEvent.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: "Evento eliminado" });
  } catch (error) {
    console.error("Error deleting event:", error);
    return NextResponse.json(
      { success: false, error: "Error al eliminar evento" },
      { status: 500 }
    );
  }
}
