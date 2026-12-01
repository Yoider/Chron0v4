import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth/requireAuth";

// GET /api/habits: returns habits and their completion logs
export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const habits = await prisma.habit.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        logs: {
          orderBy: { date: "desc" },
          take: 60, // last 60 days of logs for streaks
        },
      },
    });

    return NextResponse.json({ success: true, habits });
  } catch (error) {
    console.error("Error fetching habits:", error);
    return NextResponse.json(
      { success: false, error: "Error al obtener hábitos" },
      { status: 500 }
    );
  }
}

// POST /api/habits: create a new habit
export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = await req.json();
    const { title, description, category, icon, xpReward, color } = body;

    if (!title || typeof title !== "string" || !title.trim()) {
      return NextResponse.json(
        { success: false, error: "El título es obligatorio" },
        { status: 400 }
      );
    }

    const habit = await prisma.habit.create({
      data: {
        userId: user.id,
        title: title.trim(),
        description: description?.trim() || null,
        category: category || "GENERAL",
        icon: icon || "⭐",
        xpReward: Number(xpReward) || 15,
        color: color || "#8b5cf6",
      },
    });

    return NextResponse.json({ success: true, habit });
  } catch (error) {
    console.error("Error creating habit:", error);
    return NextResponse.json(
      { success: false, error: "Error al crear el hábito" },
      { status: 500 }
    );
  }
}

// DELETE /api/habits?id=...
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { success: false, error: "Falta el ID del hábito" },
        { status: 400 }
      );
    }

    await prisma.habit.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: "Hábito eliminado" });
  } catch (error) {
    console.error("Error deleting habit:", error);
    return NextResponse.json(
      { success: false, error: "Error al eliminar el hábito" },
      { status: 500 }
    );
  }
}
