import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function hashPassword(raw) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(raw, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

async function main() {
  const email = (process.env.ADMIN_EMAIL || "yoider@chron0v4.local")
    .toLowerCase()
    .trim();
  const password = process.env.ADMIN_PASSWORD || "Chron0v4#2026";
  const name = process.env.ADMIN_NAME || "Yoider";

  let admin = await prisma.user.findUnique({ where: { email } });
  if (!admin) {
    admin = await prisma.user.create({
      data: {
        email,
        passwordHash: hashPassword(password),
        name,
        role: "ADMIN",
        isActive: true,
      },
    });
    console.log(`[bootstrap-admin] Admin creado: ${admin.email} (${admin.id})`);
  } else {
    if (admin.role !== "ADMIN" || !admin.isActive) {
      admin = await prisma.user.update({
        where: { id: admin.id },
        data: { role: "ADMIN", isActive: true },
      });
    }
    console.log(`[bootstrap-admin] Admin existente: ${admin.email} (${admin.id})`);
  }

  // Backfill all existing workspace data where ownerId / userId is null
  const [
    clientsRes,
    companiesRes,
    leadsRes,
    gmailRes,
    habitsRes,
    eventsRes,
    dropsRes,
    sessionsRes,
    sourcesRes,
    memoriesRes,
    tasksRes,
    blocksRes,
    reviewsRes,
  ] = await Promise.all([
    prisma.client.updateMany({ where: { ownerId: null }, data: { ownerId: admin.id } }),
    prisma.company.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
    prisma.companyLead.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
    prisma.gmailAccount.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
    prisma.habit.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
    prisma.calendarEvent.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
    prisma.mindDrop.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
    prisma.chatSession.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
    prisma.webSource.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
    prisma.memoryFact.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
    prisma.projectTask.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
    prisma.timeBlock.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
    prisma.dailyReview.updateMany({ where: { userId: null }, data: { userId: admin.id } }),
  ]);

  console.log("[bootstrap-admin] Backfill completado:", {
    clients: clientsRes.count,
    companies: companiesRes.count,
    companyLeads: leadsRes.count,
    gmailAccounts: gmailRes.count,
    habits: habitsRes.count,
    calendarEvents: eventsRes.count,
    mindDrops: dropsRes.count,
    chatSessions: sessionsRes.count,
    webSources: sourcesRes.count,
    memoryFacts: memoriesRes.count,
    projectTasks: tasksRes.count,
    timeBlocks: blocksRes.count,
    dailyReviews: reviewsRes.count,
  });
}

main()
  .catch((err) => {
    console.error("[bootstrap-admin] Error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
