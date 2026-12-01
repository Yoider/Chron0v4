import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// POST /api/habits/toggle: toggle completion for habit on a specific date
export async function POST(req: Request) {
  try {
    const { habitId, date } = await req.json();

    if (!habitId || !date) {
      return NextResponse.json(
        { success: false, error: "habitId y date son obligatorios" },
        { status: 400 }
      );
    }

    const existingLog = await prisma.habitLog.findUnique({
      where: {
        habitId_date: {
          habitId,
          date,
        },
      },
    });

    if (existingLog) {
      if (existingLog.completed) {
        // Toggle to not completed (or remove)
        await prisma.habitLog.delete({
          where: { id: existingLog.id },
        });
        return NextResponse.json({ success: true, completed: false });
      } else {
        await prisma.habitLog.update({
          where: { id: existingLog.id },
          data: { completed: true },
        });
        return NextResponse.json({ success: true, completed: true });
      }
    } else {
      await prisma.habitLog.create({
        data: {
          habitId,
          date,
          completed: true,
        },
      });
      return NextResponse.json({ success: true, completed: true });
    }
  } catch (error) {
    console.error("Error toggling habit:", error);
    return NextResponse.json(
      { success: false, error: "Error al actualizar el estado del hábito" },
      { status: 500 }
    );
  }
}
