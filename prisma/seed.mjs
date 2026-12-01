import { PrismaClient } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const prisma = new PrismaClient();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  const existingHabits = await prisma.habit.count();
  if (existingHabits === 0) {
    const today = new Date().toISOString().split("T")[0];

    await prisma.habit.create({
      data: {
        title: "Desarrollar en ChroN0V4",
        description: "Construir features y mejorar la vida digital",
        category: "CÓDIGO",
        icon: "💻",
        xpReward: 25,
        color: "#8b5cf6",
        logs: {
          create: {
            date: today,
            completed: true,
          },
        },
      },
    });

    await prisma.habit.create({
      data: {
        title: "Actividad Física / Ejercicio",
        description: "30 minutos de entrenamiento de fuerza o cardio",
        category: "SALUD",
        icon: "🏃",
        xpReward: 20,
        color: "#10b981",
        logs: {
          create: {
            date: today,
            completed: true,
          },
        },
      },
    });

    await prisma.habit.create({
      data: {
        title: "Lectura de Crecimiento",
        description: "Leer 15 páginas de un buen libro",
        category: "MENTE",
        icon: "📚",
        xpReward: 15,
        color: "#f59e0b",
      },
    });

    await prisma.habit.create({
      data: {
        title: "Mindfulness / Meditación",
        description: "10 minutos de enfoque y respiración",
        category: "MENTE",
        icon: "🧠",
        xpReward: 15,
        color: "#ec4899",
      },
    });

    console.log("Habits seeded successfully!");
  }

  const existingEvents = await prisma.calendarEvent.count();
  if (existingEvents === 0) {
    const today = new Date().toISOString().split("T")[0];
    await prisma.calendarEvent.create({
      data: {
        title: "Lanzamiento ChroN0V4 v1.0",
        description: "Primera versión del sistema operativo personal retro",
        date: today,
        startTime: "18:00",
        endTime: "19:00",
        category: "HITOS",
        color: "#f59e0b",
      },
    });
    console.log("Calendar event seeded successfully!");
  }

  const existingDrops = await prisma.mindDrop.count();
  if (existingDrops === 0) {
    await prisma.mindDrop.create({
      data: {
        rawInput: "Quiero crear un emulador retro de 8-bit para entender cómo funcionan los procesadores por dentro",
        structured: JSON.stringify({
          refinedTitle: "Desarrollo de Emulador CHIP-8",
          enhancedSummary: "Proyecto técnico de aprendizaje profundo para construir un emulador retro de 8-bit, dominando registros de CPU, ciclo fetch-decode-execute y memoria.",
          actionSteps: [
            "Estudiar la especificación técnica del set de 35 opcodes de CHIP-8.",
            "Implementar el bucle principal de CPU (ciclo de reloj a 60Hz).",
            "Conectar el renderizado de gráficos 64x32 píxeles con WebGL o Canvas.",
            "Cargar y probar las ROMs de Pong y Space Invaders."
          ],
          suggestedType: "PROJECT",
          category: "Código",
          reflectionPrompt: "¿Qué lenguaje de programación te dará el equilibrio perfecto entre velocidad y control de bajo nivel para este emulador?"
        }),
        category: "Código",
        status: "INBOX",
      },
    });
    console.log("Drop Mind seed added successfully!");
  }

  // Seed Networking + AI Memory from shared prisma/networking-seed.json
  const seedJsonPath = path.join(__dirname, "networking-seed.json");
  const networkingSeed = JSON.parse(fs.readFileSync(seedJsonPath, "utf8"));

  for (const fact of networkingSeed.memoryFacts) {
    await prisma.memoryFact.upsert({
      where: { key: fact.key },
      update: {},
      create: {
        key: fact.key,
        category: fact.category,
        title: fact.title,
        content: fact.content,
        importance: fact.importance,
        isActive: true,
        source: "SEED",
      },
    });
  }

  const existingLeads = await prisma.companyLead.count();
  if (existingLeads === 0) {
    await prisma.companyLead.create({
      data: networkingSeed.initialLead,
    });
    console.log("Initial networking lead seeded successfully!");
  }

  const existingSessions = await prisma.chatSession.count();
  if (existingSessions === 0) {
    await prisma.chatSession.create({
      data: {
        title: networkingSeed.initialSession.title,
        contextTag: networkingSeed.initialSession.contextTag,
        isPinned: networkingSeed.initialSession.isPinned,
        messages: {
          create: {
            role: "MODEL",
            content: networkingSeed.initialSession.welcomeMessage,
          },
        },
      },
    });
    console.log("Initial networking chat session seeded successfully!");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
