import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const existingHabits = await prisma.habit.count();
  if (existingHabits === 0) {
    const today = new Date().toISOString().split("T")[0];

    const h1 = await prisma.habit.create({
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

    const h2 = await prisma.habit.create({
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

    const h3 = await prisma.habit.create({
      data: {
        title: "Lectura de Crecimiento",
        description: "Leer 15 páginas de un buen libro",
        category: "MENTE",
        icon: "📚",
        xpReward: 15,
        color: "#f59e0b",
      },
    });

    const h4 = await prisma.habit.create({
      data: {
        title: "Mindfulness / Meditación",
        description: "10 minutos de enfoque y respiración",
        category: "MENTE",
        icon: "🧠",
        xpReward: 15,
        color: "#ec4899",
      },
    });

    console.log("Habits seeded:", [h1.id, h2.id, h3.id, h4.id]);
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
