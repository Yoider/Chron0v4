import { NextResponse } from "next/server";
import type { TaskPriority, TaskStatus } from "@prisma/client";
import { ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth/requireAuth";
import { createTaskSchema, updateTaskSchema } from "@/lib/tasks/validation";

const STATUS_ORDER: Record<TaskStatus, number> = {
  IN_PROGRESS: 0,
  TODO: 1,
  DONE: 2,
};

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  HIGH: 0,
  MEDIUM: 1,
  LOW: 2,
};

// GET /api/tasks: list all project tasks ordered by status, priority, and creation time
export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const rawTasks = await prisma.projectTask.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
    });

    const tasks = [...rawTasks].sort((a, b) => {
      const statusDiff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
      if (statusDiff !== 0) return statusDiff;
      const priorityDiff =
        PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      if (priorityDiff !== 0) return priorityDiff;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

    return NextResponse.json({ success: true, tasks });
  } catch (error) {
    console.error("Error fetching project tasks:", error);
    return NextResponse.json(
      { success: false, error: "Error al obtener tareas del proyecto" },
      { status: 500 }
    );
  }
}

// POST /api/tasks: create a new project task
export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body: unknown = await req.json();
    const parsed = createTaskSchema.parse(body);

    const task = await prisma.projectTask.create({
      data: {
        userId: user.id,
        title: parsed.title,
        description: parsed.description ? parsed.description : null,
        priority: parsed.priority,
        status: parsed.status,
        category: parsed.category,
        dueDate: parsed.dueDate ? parsed.dueDate : null,
        completedAt: parsed.status === "DONE" ? new Date() : null,
      },
    });

    return NextResponse.json({ success: true, task }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message || "Datos inválidos al crear tarea",
        },
        { status: 400 }
      );
    }
    console.error("Error creating project task:", error);
    return NextResponse.json(
      { success: false, error: "Error al crear la tarea" },
      { status: 500 }
    );
  }
}

// PATCH /api/tasks: update status, priority, category, or content of a task
export async function PATCH(req: Request) {
  try {
    const body: unknown = await req.json();
    const parsed = updateTaskSchema.parse(body);

    const existing = await prisma.projectTask.findUnique({
      where: { id: parsed.id },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Tarea no encontrada" },
        { status: 404 }
      );
    }

    const nextCompletedAt =
      parsed.status === undefined
        ? undefined
        : parsed.status === "DONE"
        ? existing.completedAt ?? new Date()
        : null;

    const task = await prisma.projectTask.update({
      where: { id: parsed.id },
      data: {
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.description !== undefined
          ? { description: parsed.description ? parsed.description : null }
          : {}),
        ...(parsed.priority !== undefined ? { priority: parsed.priority } : {}),
        ...(parsed.status !== undefined
          ? { status: parsed.status, completedAt: nextCompletedAt }
          : {}),
        ...(parsed.category !== undefined ? { category: parsed.category } : {}),
        ...(parsed.dueDate !== undefined
          ? { dueDate: parsed.dueDate ? parsed.dueDate : null }
          : {}),
      },
    });

    return NextResponse.json({ success: true, task });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error:
            error.issues[0]?.message || "Datos inválidos al actualizar tarea",
        },
        { status: 400 }
      );
    }
    console.error("Error updating project task:", error);
    return NextResponse.json(
      { success: false, error: "Error al actualizar la tarea" },
      { status: 500 }
    );
  }
}

// DELETE /api/tasks?id=...
export async function DELETE(req: Request) {
  try {
    const id = new URL(req.url).searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { success: false, error: "Falta el ID de la tarea" },
        { status: 400 }
      );
    }

    const existing = await prisma.projectTask.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Tarea no encontrada" },
        { status: 404 }
      );
    }

    await prisma.projectTask.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: "Tarea eliminada" });
  } catch (error) {
    console.error("Error deleting project task:", error);
    return NextResponse.json(
      { success: false, error: "Error al eliminar la tarea" },
      { status: 500 }
    );
  }
}
