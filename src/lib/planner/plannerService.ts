import { prisma } from "@/lib/prisma";
import {
  addDaysIso,
  computeBlockDurationMinutes,
  detectSpansMidnight,
  formatLocalTodayIso,
  getOperationalDayWindow,
  getWeekDatesIso,
  getWeekStartIso,
  timeToMinutes,
} from "@/components/chron0v4/dateUtils";
import type {
  ChatRole,
  DailyCloseoutDigest,
  DailyReview,
  DeliverableStatus,
  TimeBlock,
  TimeBlockCategory,
  TimeBlockDisplayItem,
  TimeBlockStatus,
  WeeklyScheduleBundle,
} from "@/types";
import {
  CATEGORY_DEFAULT_COLORS,
  createTimeBlockSchema,
  dailyReviewInputSchema,
  proposeDayBlocksSchema,
  updateTimeBlockSchema,
} from "./validation";

function parseStringArrayJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.map((item) => String(item)).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function serializeTimeBlock(row: {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  spansMidnight: boolean;
  title: string;
  notes: string | null;
  category: string;
  status: string;
  color: string;
  projectLabel: string | null;
  source: string;
  taskId: string | null;
  habitId: string | null;
  clientId: string | null;
  companyId: string | null;
  createdAt: Date;
  updatedAt: Date;
  task?: { id: string; title: string; status: string } | null;
  habit?: { id: string; title: string; icon: string } | null;
  client?: { id: string; name: string } | null;
  company?: { id: string; name: string } | null;
}): TimeBlock {
  return {
    id: row.id,
    date: row.date,
    startTime: row.startTime,
    endTime: row.endTime,
    spansMidnight: row.spansMidnight,
    title: row.title,
    notes: row.notes,
    category: row.category as TimeBlockCategory,
    status: row.status as TimeBlockStatus,
    color: row.color,
    projectLabel: row.projectLabel,
    source: row.source as TimeBlock["source"],
    taskId: row.taskId,
    habitId: row.habitId,
    clientId: row.clientId,
    companyId: row.companyId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    task: row.task ?? null,
    habit: row.habit ?? null,
    client: row.client ?? null,
    company: row.company ?? null,
  };
}

function serializeDailyReview(row: {
  id: string;
  date: string;
  summary: string;
  winsJson: string | null;
  pendingJson: string | null;
  nextFocus: string | null;
  habitsCompleted: number;
  habitsTotal: number;
  tasksCompleted: number;
  blocksCompleted: number;
  blocksPlanned: number;
  energyScore: number | null;
  conversationDigest: string | null;
  createdAt: Date;
  updatedAt: Date;
}): DailyReview {
  return {
    id: row.id,
    date: row.date,
    summary: row.summary,
    winsJson: row.winsJson,
    pendingJson: row.pendingJson,
    wins: parseStringArrayJson(row.winsJson),
    pending: parseStringArrayJson(row.pendingJson),
    nextFocus: row.nextFocus,
    habitsCompleted: row.habitsCompleted,
    habitsTotal: row.habitsTotal,
    tasksCompleted: row.tasksCompleted,
    blocksCompleted: row.blocksCompleted,
    blocksPlanned: row.blocksPlanned,
    energyScore: row.energyScore,
    conversationDigest: row.conversationDigest,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const BLOCK_INCLUDE = {
  task: { select: { id: true, title: true, status: true } },
  habit: { select: { id: true, title: true, icon: true } },
  client: { select: { id: true, name: true } },
  company: { select: { id: true, name: true } },
} as const;

export async function getWeeklySchedule(
  rawWeekStart?: string | null,
  userId?: string | null
): Promise<WeeklyScheduleBundle> {
  const base = rawWeekStart?.trim() || formatLocalTodayIso();
  const weekStart = getWeekStartIso(base);
  const weekDates = getWeekDatesIso(weekStart);
  const weekEnd = weekDates[6];
  const prevDayIso = addDaysIso(weekStart, -1);
  const weekSet = new Set(weekDates);
  const userFilter = userId ? { userId } : {};

  const [rawBlocks, rawEvents, rawReviews] = await Promise.all([
    prisma.timeBlock.findMany({
      where: {
        ...userFilter,
        date: { in: [prevDayIso, ...weekDates] },
      },
      include: BLOCK_INCLUDE,
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    }),
    prisma.calendarEvent.findMany({
      where: { ...userFilter, date: { in: weekDates } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    }),
    prisma.dailyReview.findMany({
      where: { ...userFilter, date: { in: weekDates } },
      orderBy: { date: "desc" },
    }),
  ]);

  const blocks = rawBlocks
    .filter((b) => weekSet.has(b.date))
    .map(serializeTimeBlock);

  const displayItems: TimeBlockDisplayItem[] = [];

  for (const row of rawBlocks) {
    const serialized = serializeTimeBlock(row);
    const fullDuration = computeBlockDurationMinutes(
      serialized.startTime,
      serialized.endTime,
      serialized.spansMidnight
    );

    if (weekSet.has(serialized.date)) {
      displayItems.push({
        ...serialized,
        displayDate: serialized.date,
        displayStartTime: serialized.startTime,
        displayEndTime: serialized.endTime,
        durationMinutes: fullDuration,
        isContinuation: false,
      });
    }

    if (serialized.spansMidnight) {
      const nextDate = addDaysIso(serialized.date, 1);
      const spilloverMin = timeToMinutes(serialized.endTime);
      if (weekSet.has(nextDate) && spilloverMin > 0) {
        displayItems.push({
          ...serialized,
          displayDate: nextDate,
          displayStartTime: "00:00",
          displayEndTime: serialized.endTime,
          durationMinutes: spilloverMin,
          isContinuation: true,
        });
      }
    }
  }

  displayItems.sort((a, b) => {
    const dateDiff = a.displayDate.localeCompare(b.displayDate);
    if (dateDiff !== 0) return dateDiff;
    return timeToMinutes(a.displayStartTime) - timeToMinutes(b.displayStartTime);
  });

  const events = rawEvents.map((e) => ({
    ...e,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  }));

  const reviews = rawReviews.map(serializeDailyReview);

  let totalPlannedMinutes = 0;
  let completedMinutes = 0;
  let draftCount = 0;
  let completedCount = 0;

  for (const b of blocks) {
    const mins = computeBlockDurationMinutes(
      b.startTime,
      b.endTime,
      b.spansMidnight
    );
    if (b.status === "DRAFT") {
      draftCount += 1;
    } else if (b.status !== "SKIPPED") {
      totalPlannedMinutes += mins;
    }
    if (b.status === "COMPLETED") {
      completedCount += 1;
      completedMinutes += mins;
    }
  }

  return {
    weekStart,
    weekEnd,
    weekDates,
    blocks,
    displayItems,
    events,
    reviews,
    metrics: {
      totalPlannedMinutes,
      completedMinutes,
      blocksCount: blocks.length,
      draftCount,
      completedCount,
      eventsCount: events.length,
      reviewsCount: reviews.length,
    },
  };
}

export async function createTimeBlock(
  rawInput: unknown,
  userId?: string | null
): Promise<TimeBlock> {
  const parsed = createTimeBlockSchema.parse(rawInput);
  const spansMidnight = detectSpansMidnight(parsed.startTime, parsed.endTime);
  const color =
    parsed.color?.trim() || CATEGORY_DEFAULT_COLORS[parsed.category];

  const created = await prisma.timeBlock.create({
    data: {
      ...(userId ? { userId } : {}),
      date: parsed.date,
      startTime: parsed.startTime,
      endTime: parsed.endTime,
      spansMidnight,
      title: parsed.title,
      notes: parsed.notes ?? null,
      category: parsed.category,
      status: parsed.status,
      color,
      projectLabel: parsed.projectLabel ?? null,
      source: parsed.source,
      taskId: parsed.taskId ?? null,
      habitId: parsed.habitId ?? null,
      clientId: parsed.clientId ?? null,
      companyId: parsed.companyId ?? null,
    },
    include: BLOCK_INCLUDE,
  });

  return serializeTimeBlock(created);
}

export async function updateTimeBlock(rawInput: unknown): Promise<TimeBlock> {
  const parsed = updateTimeBlockSchema.parse(rawInput);
  const existing = await prisma.timeBlock.findUnique({
    where: { id: parsed.id },
  });
  if (!existing) {
    throw new Error("Bloque de tiempo no encontrado");
  }

  const nextStart = parsed.startTime ?? existing.startTime;
  const nextEnd = parsed.endTime ?? existing.endTime;
  const spansMidnight = detectSpansMidnight(nextStart, nextEnd);
  const nextColor =
    parsed.color !== undefined
      ? parsed.color || CATEGORY_DEFAULT_COLORS[parsed.category ?? (existing.category as TimeBlockCategory)]
      : parsed.category !== undefined && existing.color === CATEGORY_DEFAULT_COLORS[existing.category as TimeBlockCategory]
      ? CATEGORY_DEFAULT_COLORS[parsed.category]
      : undefined;

  const updated = await prisma.timeBlock.update({
    where: { id: parsed.id },
    data: {
      ...(parsed.date !== undefined ? { date: parsed.date } : {}),
      ...(parsed.startTime !== undefined ? { startTime: parsed.startTime } : {}),
      ...(parsed.endTime !== undefined ? { endTime: parsed.endTime } : {}),
      spansMidnight,
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
      ...(parsed.category !== undefined ? { category: parsed.category } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(nextColor !== undefined ? { color: nextColor } : {}),
      ...(parsed.projectLabel !== undefined
        ? { projectLabel: parsed.projectLabel }
        : {}),
      ...(parsed.taskId !== undefined ? { taskId: parsed.taskId } : {}),
      ...(parsed.habitId !== undefined ? { habitId: parsed.habitId } : {}),
      ...(parsed.clientId !== undefined ? { clientId: parsed.clientId } : {}),
      ...(parsed.companyId !== undefined
        ? { companyId: parsed.companyId }
        : {}),
    },
    include: BLOCK_INCLUDE,
  });

  return serializeTimeBlock(updated);
}

export async function deleteTimeBlock(id: string): Promise<void> {
  await prisma.timeBlock.delete({ where: { id } });
}

interface IntervalSlice {
  label: string;
  startMin: number;
  endMin: number;
}

function rangesOverlap(a: IntervalSlice, b: IntervalSlice): boolean {
  return a.startMin < b.endMin && b.startMin < a.endMin;
}

export async function proposeDayTimeBlocks(rawInput: unknown): Promise<{
  date: string;
  created: TimeBlock[];
  conflicts: string[];
}> {
  const parsed = proposeDayBlocksSchema.parse(rawInput);

  if (parsed.replaceExistingDrafts) {
    await prisma.timeBlock.deleteMany({
      where: { date: parsed.date, status: "DRAFT" },
    });
  }

  const prevDate = addDaysIso(parsed.date, -1);
  const [existingFixedBlocks, prevMidnightBlocks, eventsToday] =
    await Promise.all([
      prisma.timeBlock.findMany({
        where: { date: parsed.date, status: { not: "DRAFT" } },
      }),
      prisma.timeBlock.findMany({
        where: { date: prevDate, spansMidnight: true, status: { not: "SKIPPED" } },
      }),
      prisma.calendarEvent.findMany({
        where: { date: parsed.date },
      }),
    ]);

  const occupiedSlices: IntervalSlice[] = [];

  for (const b of existingFixedBlocks) {
    const startMin = timeToMinutes(b.startTime);
    const endMin = b.spansMidnight ? 24 * 60 : timeToMinutes(b.endTime);
    occupiedSlices.push({
      label: `Bloque "${b.title}" (${b.startTime}-${b.endTime})`,
      startMin,
      endMin,
    });
  }

  for (const prev of prevMidnightBlocks) {
    const endMin = timeToMinutes(prev.endTime);
    if (endMin > 0) {
      occupiedSlices.push({
        label: `Turno nocturno previo "${prev.title}" (00:00-${prev.endTime})`,
        startMin: 0,
        endMin,
      });
    }
  }

  for (const ev of eventsToday) {
    if (ev.startTime && ev.endTime) {
      const startMin = timeToMinutes(ev.startTime);
      const endMin = Math.max(startMin + 30, timeToMinutes(ev.endTime));
      occupiedSlices.push({
        label: `Evento calendario "${ev.title}" (${ev.startTime}-${ev.endTime})`,
        startMin,
        endMin,
      });
    }
  }

  const conflicts: string[] = [];
  const created: TimeBlock[] = [];

  for (const candidate of parsed.blocks) {
    const spansMidnight = detectSpansMidnight(
      candidate.startTime,
      candidate.endTime
    );
    const startMin = timeToMinutes(candidate.startTime);
    const endMin = spansMidnight ? 24 * 60 : timeToMinutes(candidate.endTime);
    const slice: IntervalSlice = {
      label: candidate.title,
      startMin,
      endMin,
    };

    for (const occ of occupiedSlices) {
      if (rangesOverlap(slice, occ)) {
        conflicts.push(
          `"${candidate.title}" (${candidate.startTime}-${candidate.endTime}) se solapa con ${occ.label}`
        );
      }
    }

    occupiedSlices.push({
      label: `Borrador "${candidate.title}" (${candidate.startTime}-${candidate.endTime})`,
      startMin,
      endMin,
    });

    const color =
      candidate.color?.trim() || CATEGORY_DEFAULT_COLORS[candidate.category];

    const row = await prisma.timeBlock.create({
      data: {
        date: parsed.date,
        startTime: candidate.startTime,
        endTime: candidate.endTime,
        spansMidnight,
        title: candidate.title,
        notes: candidate.notes ?? null,
        category: candidate.category,
        status: "DRAFT",
        color,
        projectLabel: candidate.projectLabel ?? null,
        source: "AI",
        taskId: candidate.taskId ?? null,
        habitId: candidate.habitId ?? null,
        clientId: candidate.clientId ?? null,
        companyId: candidate.companyId ?? null,
      },
      include: BLOCK_INCLUDE,
    });
    created.push(serializeTimeBlock(row));
  }

  return {
    date: parsed.date,
    created,
    conflicts,
  };
}

export async function confirmDraftTimeBlocks(options: {
  date?: string;
  weekStart?: string;
}): Promise<number> {
  if (options.date) {
    const res = await prisma.timeBlock.updateMany({
      where: { date: options.date, status: "DRAFT" },
      data: { status: "PLANNED" },
    });
    return res.count;
  }

  if (options.weekStart) {
    const weekDates = getWeekDatesIso(getWeekStartIso(options.weekStart));
    const res = await prisma.timeBlock.updateMany({
      where: { date: { in: weekDates }, status: "DRAFT" },
      data: { status: "PLANNED" },
    });
    return res.count;
  }

  const res = await prisma.timeBlock.updateMany({
    where: { status: "DRAFT" },
    data: { status: "PLANNED" },
  });
  return res.count;
}

export async function discardDraftTimeBlocks(options: {
  date?: string;
  weekStart?: string;
}): Promise<number> {
  if (options.date) {
    const res = await prisma.timeBlock.deleteMany({
      where: { date: options.date, status: "DRAFT" },
    });
    return res.count;
  }

  if (options.weekStart) {
    const weekDates = getWeekDatesIso(getWeekStartIso(options.weekStart));
    const res = await prisma.timeBlock.deleteMany({
      where: { date: { in: weekDates }, status: "DRAFT" },
    });
    return res.count;
  }

  const res = await prisma.timeBlock.deleteMany({
    where: { status: "DRAFT" },
  });
  return res.count;
}

function summarizeToolCallsSnippet(toolCallsJson: string | null): string {
  if (!toolCallsJson) return "";
  try {
    const parsed = JSON.parse(toolCallsJson) as Array<{
      name?: string;
      summary?: string;
    }>;
    if (!Array.isArray(parsed) || parsed.length === 0) return "";
    const labels = parsed
      .slice(0, 3)
      .map((item) => item.summary || item.name)
      .filter(Boolean);
    return labels.length > 0 ? ` [Acciones: ${labels.join("; ")}]` : "";
  } catch {
    return "";
  }
}

export async function buildDailyCloseoutDigest(
  rawDate?: string | null
): Promise<DailyCloseoutDigest> {
  const date = rawDate?.trim() || formatLocalTodayIso();
  const { start: dayStart, end: dayEnd } = getOperationalDayWindow(date);

  const [
    habitsRaw,
    allTasks,
    blocksRaw,
    eventsRaw,
    deliverablesRaw,
    messagesRaw,
    reviewRaw,
  ] = await Promise.all([
    prisma.habit.findMany({
      include: { logs: { where: { date } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.projectTask.findMany({
      orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
    }),
    prisma.timeBlock.findMany({
      where: { date },
      include: BLOCK_INCLUDE,
      orderBy: { startTime: "asc" },
    }),
    prisma.calendarEvent.findMany({
      where: { date },
      orderBy: { startTime: "asc" },
    }),
    prisma.clientDeliverable.findMany({
      where: { status: { not: "DELIVERED" } },
      include: { client: { select: { id: true, name: true } } },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      take: 8,
    }),
    prisma.chatMessage.findMany({
      where: {
        createdAt: { gte: dayStart, lt: dayEnd },
      },
      include: { session: { select: { title: true } } },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    prisma.dailyReview.findUnique({ where: { date } }),
  ]);

  const completedHabits: DailyCloseoutDigest["habits"]["completed"] = [];
  const pendingHabits: DailyCloseoutDigest["habits"]["pending"] = [];
  let xpEarnedToday = 0;

  for (const h of habitsRaw) {
    const done = h.logs.some((l) => l.completed);
    const entry = {
      id: h.id,
      title: h.title,
      icon: h.icon,
      xpReward: h.xpReward,
    };
    if (done) {
      completedHabits.push(entry);
      xpEarnedToday += h.xpReward;
    } else {
      pendingHabits.push(entry);
    }
  }

  const completedToday: DailyCloseoutDigest["tasks"]["completedToday"] = [];
  const inProgress: DailyCloseoutDigest["tasks"]["inProgress"] = [];
  const highPriorityTodo: DailyCloseoutDigest["tasks"]["highPriorityTodo"] = [];
  let pendingCount = 0;

  for (const t of allTasks) {
    if (
      t.status === "DONE" &&
      t.completedAt &&
      t.completedAt >= dayStart &&
      t.completedAt < dayEnd
    ) {
      completedToday.push({
        id: t.id,
        title: t.title,
        priority: t.priority,
        category: t.category,
      });
    } else if (t.status !== "DONE") {
      pendingCount += 1;
      if (t.status === "IN_PROGRESS") {
        inProgress.push({
          id: t.id,
          title: t.title,
          priority: t.priority,
          dueDate: t.dueDate,
        });
      } else if (t.priority === "HIGH") {
        highPriorityTodo.push({
          id: t.id,
          title: t.title,
          priority: t.priority,
          dueDate: t.dueDate,
        });
      }
    }
  }

  const blocks = blocksRaw.map(serializeTimeBlock);
  const completedBlocksCount = blocks.filter(
    (b) => b.status === "COMPLETED"
  ).length;
  const plannedBlocksCount = blocks.filter(
    (b) => b.status === "PLANNED" || b.status === "IN_PROGRESS" || b.status === "COMPLETED"
  ).length;
  const draftBlocksCount = blocks.filter((b) => b.status === "DRAFT").length;

  const seenSnippets = new Set<string>();
  const conversationHighlights: DailyCloseoutDigest["conversationHighlights"] = [];

  for (const msg of [...messagesRaw].reverse()) {
    const toolsNote = summarizeToolCallsSnippet(msg.toolCallsJson);
    const baseText = msg.content.replace(/\s+/g, " ").trim();
    if (!baseText && !toolsNote) continue;
    if (msg.role !== "USER" && !toolsNote) continue;

    const snippet = `${baseText.slice(0, 170)}${baseText.length > 170 ? "..." : ""}${toolsNote}`;
    const dedupKey = `${msg.role}:${snippet.slice(0, 80)}`;
    if (seenSnippets.has(dedupKey)) continue;
    seenSnippets.add(dedupKey);

    conversationHighlights.push({
      sessionTitle: msg.session.title,
      role: msg.role as ChatRole,
      snippet,
      createdAt: msg.createdAt.toISOString(),
    });
    if (conversationHighlights.length >= 16) break;
  }

  return {
    date,
    habits: {
      completedCount: completedHabits.length,
      totalCount: habitsRaw.length,
      xpEarnedToday,
      completed: completedHabits,
      pending: pendingHabits,
    },
    tasks: {
      completedTodayCount: completedToday.length,
      pendingCount,
      completedToday,
      inProgress,
      highPriorityTodo: highPriorityTodo.slice(0, 8),
    },
    blocks: {
      completedCount: completedBlocksCount,
      plannedCount: plannedBlocksCount,
      draftCount: draftBlocksCount,
      items: blocks,
    },
    eventsToday: eventsRaw.map((ev) => ({
      id: ev.id,
      title: ev.title,
      startTime: ev.startTime,
      endTime: ev.endTime,
      category: ev.category,
    })),
    upcomingDeliverables: deliverablesRaw.map((d) => ({
      id: d.id,
      clientId: d.clientId,
      clientName: d.client.name,
      title: d.title,
      status: d.status as DeliverableStatus,
      dueDate: d.dueDate ? d.dueDate.toISOString() : null,
    })),
    conversationHighlights,
    existingReview: reviewRaw ? serializeDailyReview(reviewRaw) : null,
  };
}

export async function listDailyReviews(
  weekStartRaw?: string | null,
  userId?: string | null
): Promise<DailyReview[]> {
  const userFilter = userId ? { userId } : {};
  if (weekStartRaw?.trim()) {
    const dates = getWeekDatesIso(getWeekStartIso(weekStartRaw.trim()));
    const rows = await prisma.dailyReview.findMany({
      where: { ...userFilter, date: { in: dates } },
      orderBy: { date: "desc" },
    });
    return rows.map(serializeDailyReview);
  }

  const rows = await prisma.dailyReview.findMany({
    where: userFilter,
    orderBy: { date: "desc" },
    take: 14,
  });
  return rows.map(serializeDailyReview);
}

export async function upsertDailyReview(
  rawInput: unknown,
  userId?: string | null
): Promise<DailyReview> {
  const parsed = dailyReviewInputSchema.parse(rawInput);
  const digest = await buildDailyCloseoutDigest(parsed.date);

  const winsJson = parsed.wins ? JSON.stringify(parsed.wins) : null;
  const pendingJson = parsed.pending ? JSON.stringify(parsed.pending) : null;
  const autoDigest =
    parsed.conversationDigest ??
    (digest.conversationHighlights.length > 0
      ? digest.conversationHighlights
          .slice(0, 8)
          .map((c) => `[${c.sessionTitle}] ${c.snippet}`)
          .join(" | ")
          .slice(0, 2400)
      : null);

  const saved = await prisma.dailyReview.upsert({
    where: { date: parsed.date },
    update: {
      summary: parsed.summary,
      ...(parsed.wins !== undefined ? { winsJson } : {}),
      ...(parsed.pending !== undefined ? { pendingJson } : {}),
      ...(parsed.nextFocus !== undefined ? { nextFocus: parsed.nextFocus } : {}),
      ...(parsed.energyScore !== undefined
        ? { energyScore: parsed.energyScore }
        : {}),
      ...(autoDigest !== null ? { conversationDigest: autoDigest } : {}),
      habitsCompleted: digest.habits.completedCount,
      habitsTotal: digest.habits.totalCount,
      tasksCompleted: digest.tasks.completedTodayCount,
      blocksCompleted: digest.blocks.completedCount,
      blocksPlanned: digest.blocks.plannedCount,
    },
    create: {
      date: parsed.date,
      summary: parsed.summary,
      winsJson,
      pendingJson,
      nextFocus: parsed.nextFocus ?? null,
      energyScore: parsed.energyScore ?? null,
      conversationDigest: autoDigest,
      habitsCompleted: digest.habits.completedCount,
      habitsTotal: digest.habits.totalCount,
      tasksCompleted: digest.tasks.completedTodayCount,
      blocksCompleted: digest.blocks.completedCount,
      blocksPlanned: digest.blocks.plannedCount,
    },
  });

  return serializeDailyReview(saved);
}
