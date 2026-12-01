import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

function ensureEnvLoaded() {
  if (process.env.DATABASE_URL) return;
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

ensureEnvLoaded();

const prisma = new PrismaClient();

const AUDITED_PROJECT_TASKS = [
  {
    seedKey: "audit-gemini-api-key",
    priority: "HIGH",
    category: "CONFIG",
    title: "Configurar GEMINI_API_KEY en .env",
    description:
      "GEMINI_API_KEY configurada en .env y verificada con el Copiloto Global y Live Voice.",
    defaultStatus: "DONE",
  },
  {
    seedKey: "audit-gmail-oauth-test-user",
    priority: "HIGH",
    category: "NETWORKING",
    title: "Completar autorización OAuth de Gmail como usuario de prueba",
    description:
      "Añadir yodiermurillo@gmail.com como usuario de prueba en Google Auth Platform (Público) y autorizar en Networking → CONECTAR GMAIL. El manejo de la cookie state (invalid_state) ya quedó corregido.",
  },
  {
    seedKey: "audit-chat-readonly-gmail",
    priority: "HIGH",
    category: "NETWORKING",
    title: "Confirmar bloqueo total de envío de correos desde el Chat IA",
    description:
      "sendLeadEmail eliminada de las tools del chatbot; el chat quedó estrictamente en solo lectura/sincronización de Gmail (syncGmailFollowUps) y redacción de borradores.",
    defaultStatus: "DONE",
  },
  {
    seedKey: "audit-inproinnova-leads",
    priority: "HIGH",
    category: "NETWORKING",
    title: "Cargar contactos de InproInnova 2026 y ejecutar seguimiento 24-48h",
    description:
      "Solo está cargado el contacto base de Diputación de Sevilla / INPRO. Falta añadir el resto de empresas Tier 1, Tier 2 y Tier 3 recogidas en la feria, redactar borradores y hacer seguimiento.",
  },
  {
    seedKey: "audit-multimodal-chatbot",
    priority: "MEDIUM",
    category: "IA",
    title: "Añadir subida de imágenes al Chatbot para extraer leads con Gemini Vision",
    description:
      "Permitir adjuntar fotos de tarjetas de visita o folletos de empresas en NetworkingChatPanel para que Gemini extraiga contacto, email y stack automáticamente y cree tarjetas en el Kanban.",
  },
  {
    seedKey: "audit-eslint-cleanup",
    priority: "MEDIUM",
    category: "CALIDAD",
    title: "Corregir los 28 errores y 31 warnings de ESLint en el proyecto base",
    description:
      "Limpiar tipos any en Operations2View.tsx, OverviewView.tsx y DropMindView.tsx, resolver react-hooks/set-state-in-effect en page.tsx, Navbar.tsx, Sidebar.tsx y Operations2View.tsx, y eliminar imports sin usar.",
  },
  {
    seedKey: "audit-git-and-dead-code",
    priority: "MEDIUM",
    category: "CALIDAD",
    title: "Inicializar repositorio Git y limpiar componentes en desuso",
    description:
      "La carpeta del proyecto aún no tiene .git inicializado. Inicializar Git verificando .gitignore sobre .env y revisar archivos huérfanos como LeadCard.tsx (reemplazado por KanbanBoard.tsx) y Navbar.tsx.",
  },
  {
    seedKey: "audit-tests-and-build",
    priority: "LOW",
    category: "CALIDAD",
    title: "Añadir tests automatizados y validar build de producción",
    description:
      "No existen pruebas unitarias/integración configuradas en package.json. Incorporar verificación automatizada y validar npm run build sin errores.",
  },
  {
    seedKey: "audit-dynamic-daily-quests",
    priority: "LOW",
    category: "UX",
    title: "Conectar Misiones y Objetivos (Operaciones 2.0) a progreso real",
    description:
      "El gadget daily-quests actualmente muestra 2 misiones estáticas; vincularlo a hábitos completados, Drop Mind y tareas completadas del día para calcular XP dinámico.",
  },
  {
    seedKey: "audit-update-readme",
    priority: "LOW",
    category: "UX",
    title: "Actualizar README.md con arquitectura y guía de ChroN0V4",
    description:
      "README.md mantiene la plantilla inicial de create-next-app; documentar módulos, variables de entorno (.env), Prisma y comandos locales.",
  },
];

async function main() {
  for (const task of AUDITED_PROJECT_TASKS) {
    await prisma.projectTask.upsert({
      where: { seedKey: task.seedKey },
      update: {},
      create: {
        seedKey: task.seedKey,
        title: task.title,
        description: task.description,
        priority: task.priority,
        category: task.category,
        status: task.defaultStatus ?? "TODO",
        completedAt: task.defaultStatus === "DONE" ? new Date() : null,
      },
    });
  }

  const totalCount = await prisma.projectTask.count();
  console.log(`Seeded audited project tasks successfully. Total tasks in DB: ${totalCount}`);
}

main()
  .catch((err) => {
    console.error("Failed to seed project tasks:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
