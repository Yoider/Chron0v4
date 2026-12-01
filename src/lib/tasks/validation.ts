import { z } from "zod";

export const taskPrioritySchema = z.enum(["HIGH", "MEDIUM", "LOW"]);

export const taskStatusSchema = z.enum(["TODO", "IN_PROGRESS", "DONE"]);

export const taskCategorySchema = z.enum([
  "CONFIG",
  "NETWORKING",
  "IA",
  "CALIDAD",
  "UX",
  "GENERAL",
]);

export const createTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "El título es obligatorio")
    .max(200, "Máximo 200 caracteres"),
  description: z
    .string()
    .trim()
    .max(4000, "Máximo 4000 caracteres")
    .optional()
    .nullable(),
  priority: taskPrioritySchema.default("MEDIUM"),
  status: taskStatusSchema.default("TODO"),
  category: taskCategorySchema.default("GENERAL"),
  dueDate: z
    .string()
    .trim()
    .max(40, "Máximo 40 caracteres")
    .optional()
    .nullable(),
});

export const updateTaskSchema = z.object({
  id: z.string().trim().min(1, "Falta el ID de la tarea"),
  title: z
    .string()
    .trim()
    .min(1, "El título no puede estar vacío")
    .max(200, "Máximo 200 caracteres")
    .optional(),
  description: z
    .string()
    .trim()
    .max(4000, "Máximo 4000 caracteres")
    .optional()
    .nullable(),
  priority: taskPrioritySchema.optional(),
  status: taskStatusSchema.optional(),
  category: taskCategorySchema.optional(),
  dueDate: z
    .string()
    .trim()
    .max(40, "Máximo 40 caracteres")
    .optional()
    .nullable(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
