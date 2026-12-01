import { prisma } from "@/lib/prisma";
import type { MemoryCategory } from "@/types";
import seedData from "../../../prisma/networking-seed.json";

export interface SeedMemoryFactItem {
  key: string;
  category: MemoryCategory;
  title: string;
  content: string;
  importance: number;
}

export const SEED_MEMORY_FACTS: SeedMemoryFactItem[] =
  seedData.memoryFacts as SeedMemoryFactItem[];

let seedingPromise: Promise<void> | null = null;

/**
 * Ensures initial memory facts, reference contact, and opening chat session
 * are seeded idempotently once per server lifecycle without overwriting edits.
 */
export async function ensureMemorySeeded(): Promise<void> {
  if (seedingPromise) {
    return seedingPromise;
  }

  seedingPromise = (async () => {
    const existingSeedIdentity = await prisma.memoryFact.findUnique({
      where: { key: "profile.identity" },
      select: { id: true },
    });

    // Always upsert missing seed facts cleanly without overwriting user edits
    for (const fact of SEED_MEMORY_FACTS) {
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

    // Only create initial sample lead & session if this workspace has never been seeded
    if (!existingSeedIdentity) {
      const leadCount = await prisma.companyLead.count();
      if (leadCount === 0) {
        const initLead = seedData.initialLead;
        await prisma.companyLead.create({
          data: {
            companyName: initLead.companyName,
            contactName: initLead.contactName,
            contactRole: initLead.contactRole,
            email: initLead.email,
            phone: initLead.phone,
            websiteUrl: initLead.websiteUrl,
            sourceEvent: initLead.sourceEvent,
            tier: initLead.tier as "TIER_1" | "TIER_2" | "TIER_3",
            status: initLead.status as
              | "PENDING"
              | "DRAFT_READY"
              | "SENT"
              | "FOLLOW_UP"
              | "INTERVIEW"
              | "ARCHIVED",
            techStack: initLead.techStack,
            conversationNotes: initLead.conversationNotes,
            emailSubject: initLead.emailSubject,
            emailDraft: initLead.emailDraft,
          },
        });
      }

      const sessionCount = await prisma.chatSession.count();
      if (sessionCount === 0) {
        const initSession = seedData.initialSession;
        await prisma.chatSession.create({
          data: {
            title: initSession.title,
            contextTag: initSession.contextTag,
            isPinned: initSession.isPinned,
            messages: {
              create: {
                role: "MODEL",
                content: initSession.welcomeMessage,
              },
            },
          },
        });
      }
    }
  })().catch((err) => {
    seedingPromise = null;
    throw err;
  });

  return seedingPromise;
}

export async function getActiveMemoryFacts() {
  return prisma.memoryFact.findMany({
    where: { isActive: true },
    orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
  });
}
