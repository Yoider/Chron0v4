import { prisma } from "@/lib/prisma";
import type {
  AgentExecutionRun,
  AgentId,
  AgentNodeLiveState,
  AgentRunStatus,
  AgentTopologyEdge,
  AgentTopologySnapshot,
} from "@/types";
import { AGENT_LIST } from "./agentRegistry";

interface ActiveRunMem {
  runId: string;
  agentId: AgentId;
  delegatedFrom: AgentId | null;
  triggerSummary: string;
  lastToolUsed: string | null;
  startedAtMs: number;
}

interface TelemetryStore {
  activeRuns: Map<string, ActiveRunMem>;
  recentEdgePulses: Map<string, { label: string; expiresAtMs: number }>;
  lastToolsByAgent: Map<AgentId, string>;
}

const globalForTelemetry = globalThis as unknown as {
  __chronAgentTelemetry?: TelemetryStore;
};

const store: TelemetryStore = globalForTelemetry.__chronAgentTelemetry ?? {
  activeRuns: new Map(),
  recentEdgePulses: new Map(),
  lastToolsByAgent: new Map(),
};

if (!globalForTelemetry.__chronAgentTelemetry) {
  globalForTelemetry.__chronAgentTelemetry = store;
}

const OPS_TOOL_NAMES = new Set([
  "manageProjectTask",
  "createHabit",
  "createCalendarEvent",
  "saveMindDrop",
  "getDailyCloseoutDigest",
  "saveDailyReview",
  "getWeeklySchedule",
  "proposeDayTimeBlocks",
  "manageTimeBlock",
]);

const INTEL_TOOL_NAMES = new Set([
  "searchWeb",
  "saveWebSource",
  "linkWebSources",
  "searchSavedSources",
]);

const PULSE_TTL_MS = 6_000;

function pulseEdge(edgeId: string, label: string, ttlMs = PULSE_TTL_MS) {
  store.recentEdgePulses.set(edgeId, {
    label,
    expiresAtMs: Date.now() + ttlMs,
  });
}

function pruneExpiredPulses() {
  const now = Date.now();
  for (const [edgeId, info] of store.recentEdgePulses.entries()) {
    if (info.expiresAtMs <= now) {
      store.recentEdgePulses.delete(edgeId);
    }
  }
}

export async function startAgentRun(params: {
  sessionId?: string | null;
  parentRunId?: string | null;
  agentId: AgentId;
  delegatedFrom?: AgentId | null;
  targetDepartment?: string | null;
  triggerSummary: string;
}): Promise<string> {
  const created = await prisma.agentExecutionLog.create({
    data: {
      sessionId: params.sessionId ?? null,
      parentRunId: params.parentRunId ?? null,
      agentId: params.agentId,
      delegatedFrom: params.delegatedFrom ?? null,
      targetDepartment: params.targetDepartment ?? null,
      status: "RUNNING",
      triggerSummary: params.triggerSummary.slice(0, 400),
    },
  });

  store.activeRuns.set(created.id, {
    runId: created.id,
    agentId: params.agentId,
    delegatedFrom: params.delegatedFrom ?? null,
    triggerSummary: params.triggerSummary.slice(0, 120),
    lastToolUsed: null,
    startedAtMs: Date.now(),
  });

  if (params.delegatedFrom === "CHRON-PRIME") {
    if (params.agentId === "CHRON-CAREER") {
      pulseEdge("prime-career", "Delegando Empleo", 12_000);
    } else if (params.agentId === "CHRON-BIZ") {
      pulseEdge("prime-biz", "Delegando Clientes", 12_000);
    }
  } else {
    if (params.agentId === "CHRON-PRIME") {
      pulseEdge("user-prime", "Prompt activo", 12_000);
    } else if (params.agentId === "CHRON-CAREER") {
      pulseEdge("user-career", "Chat Empresas", 12_000);
    } else if (params.agentId === "CHRON-BIZ") {
      pulseEdge("user-biz", "Chat Clientes", 12_000);
    }
  }

  return created.id;
}

export function recordAgentToolCall(
  runId: string,
  toolName: string,
  _summary?: string
) {
  const entry = store.activeRuns.get(runId);
  const agentId: AgentId = entry?.agentId ?? "CHRON-PRIME";
  if (entry) {
    entry.lastToolUsed = toolName;
  }
  store.lastToolsByAgent.set(agentId, toolName);

  if (OPS_TOOL_NAMES.has(toolName)) {
    pulseEdge("prime-ops", toolName, 8_000);
    pulseEdge("ops-db", toolName, 8_000);
    store.lastToolsByAgent.set("CHRON-OPS", toolName);
    return;
  }

  if (INTEL_TOOL_NAMES.has(toolName)) {
    if (agentId === "CHRON-PRIME") pulseEdge("prime-intel", toolName, 8_000);
    if (agentId === "CHRON-CAREER") pulseEdge("career-intel", toolName, 8_000);
    if (agentId === "CHRON-BIZ") pulseEdge("biz-intel", toolName, 8_000);
    pulseEdge("intel-db", toolName, 8_000);
    store.lastToolsByAgent.set("CHRON-INTEL", toolName);
    return;
  }

  if (toolName === "delegateToDepartment") {
    return;
  }

  if (agentId === "CHRON-CAREER") {
    pulseEdge("career-db", toolName, 8_000);
  } else if (agentId === "CHRON-BIZ") {
    pulseEdge("biz-db", toolName, 8_000);
  } else if (agentId === "CHRON-PRIME") {
    pulseEdge("prime-db", toolName, 8_000);
  }
}

export async function finishAgentRun(
  runId: string,
  outcome: {
    status: "COMPLETED" | "ERROR";
    toolsUsed: string[];
    errorMessage?: string | null;
  }
) {
  const entry = store.activeRuns.get(runId);
  const durationMs = entry ? Math.max(1, Date.now() - entry.startedAtMs) : null;

  if (entry) {
    if (outcome.toolsUsed.some((t) => !OPS_TOOL_NAMES.has(t) && !INTEL_TOOL_NAMES.has(t) && t !== "delegateToDepartment")) {
      if (entry.agentId === "CHRON-CAREER") pulseEdge("career-db", "Guardado PostgreSQL", 5_000);
      if (entry.agentId === "CHRON-BIZ") pulseEdge("biz-db", "Guardado PostgreSQL", 5_000);
      if (entry.agentId === "CHRON-PRIME") pulseEdge("prime-db", "Memoria / BD", 5_000);
    }
    store.activeRuns.delete(runId);
  }

  try {
    await prisma.agentExecutionLog.update({
      where: { id: runId },
      data: {
        status: outcome.status,
        toolsUsedJson:
          outcome.toolsUsed.length > 0 ? JSON.stringify(outcome.toolsUsed) : null,
        errorMessage: outcome.errorMessage ?? null,
        durationMs,
        finishedAt: new Date(),
      },
    });
  } catch (err) {
    console.error("finishAgentRun persistence error:", err);
  }
}

function parseToolsUsed(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

const STATIC_TOPOLOGY_EDGES: Array<Omit<AgentTopologyEdge, "isActive" | "activeLabel">> = [
  { id: "user-prime", from: "USER", to: "CHRON-PRIME", label: "Chat / Voz", kind: "USER_INPUT" },
  { id: "user-career", from: "USER", to: "CHRON-CAREER", label: "Pestaña Empresas", kind: "USER_INPUT" },
  { id: "user-biz", from: "USER", to: "CHRON-BIZ", label: "Pestaña Clientes", kind: "USER_INPUT" },
  { id: "user-ops", from: "USER", to: "CHRON-OPS", label: "Mi Día", kind: "USER_INPUT" },
  { id: "user-intel", from: "USER", to: "CHRON-INTEL", label: "Fuentes Web", kind: "USER_INPUT" },
  { id: "user-schema3d", from: "USER", to: "SCHEMA-3D", label: "Solo lectura 3D", kind: "READ_ONLY" },
  { id: "prime-career", from: "CHRON-PRIME", to: "CHRON-CAREER", label: "delegateToDepartment(CAREER)", kind: "DELEGATION" },
  { id: "prime-biz", from: "CHRON-PRIME", to: "CHRON-BIZ", label: "delegateToDepartment(CLIENTS)", kind: "DELEGATION" },
  { id: "prime-ops", from: "CHRON-PRIME", to: "CHRON-OPS", label: "Acción directa baja latencia", kind: "DIRECT_ACTION" },
  { id: "prime-intel", from: "CHRON-PRIME", to: "CHRON-INTEL", label: "Web ON / Fuentes", kind: "RESEARCH" },
  { id: "career-intel", from: "CHRON-CAREER", to: "CHRON-INTEL", label: "Web ON / Fuentes", kind: "RESEARCH" },
  { id: "biz-intel", from: "CHRON-BIZ", to: "CHRON-INTEL", label: "Web ON / Fuentes", kind: "RESEARCH" },
  { id: "prime-db", from: "CHRON-PRIME", to: "POSTGRESQL", label: "MemoryFact", kind: "DATABASE" },
  { id: "career-db", from: "CHRON-CAREER", to: "POSTGRESQL", label: "Company / Email / Tree", kind: "DATABASE" },
  { id: "biz-db", from: "CHRON-BIZ", to: "POSTGRESQL", label: "Client / Proposal / Pay", kind: "DATABASE" },
  { id: "ops-db", from: "CHRON-OPS", to: "POSTGRESQL", label: "Tasks / Habits / Events", kind: "DATABASE" },
  { id: "intel-db", from: "CHRON-INTEL", to: "POSTGRESQL", label: "WebSource + Links", kind: "DATABASE" },
];

/** Builds live snapshot merging in-memory active runs/edges with 24h PostgreSQL AgentExecutionLog metrics. */
export async function getLiveTopologySnapshot(): Promise<AgentTopologySnapshot> {
  pruneExpiredPulses();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [recentRows, runs24h] = await Promise.all([
    prisma.agentExecutionLog.findMany({
      take: 25,
      orderBy: { startedAt: "desc" },
    }),
    prisma.agentExecutionLog.findMany({
      where: { startedAt: { gte: since24h } },
      select: {
        agentId: true,
        status: true,
        durationMs: true,
        startedAt: true,
        toolsUsedJson: true,
      },
      orderBy: { startedAt: "desc" },
    }),
  ]);

  const activeByAgent = new Map<AgentId, ActiveRunMem>();
  for (const run of store.activeRuns.values()) {
    activeByAgent.set(run.agentId, run);
  }

  const nodesState = {} as Record<AgentId, AgentNodeLiveState>;
  for (const profile of AGENT_LIST) {
    const id = profile.id;
    const matchingRuns = runs24h.filter((r) => r.agentId === id);
    const durations = matchingRuns
      .map((r) => r.durationMs)
      .filter((d): d is number => typeof d === "number" && d > 0);
    const avgDurationMs =
      durations.length > 0
        ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
        : null;

    // Also count CHRON-OPS / CHRON-INTEL direct tool invocations inside CHRON-PRIME/other runs
    let extraToolCount = 0;
    let latestToolAt: Date | null = matchingRuns[0]?.startedAt ?? null;
    if (id === "CHRON-OPS" || id === "CHRON-INTEL") {
      const targetSet = id === "CHRON-OPS" ? OPS_TOOL_NAMES : INTEL_TOOL_NAMES;
      for (const r of runs24h) {
        const tools = parseToolsUsed(r.toolsUsedJson);
        if (tools.some((t) => targetSet.has(t))) {
          extraToolCount += 1;
          if (!latestToolAt || r.startedAt > latestToolAt) {
            latestToolAt = r.startedAt;
          }
        }
      }
    }

    const active = activeByAgent.get(id) ?? null;
    const latestRow = matchingRuns[0] ?? null;
    const activePulseOps =
      id === "CHRON-OPS" && store.recentEdgePulses.has("prime-ops");
    const activePulseIntel =
      id === "CHRON-INTEL" &&
      (store.recentEdgePulses.has("prime-intel") ||
        store.recentEdgePulses.has("career-intel") ||
        store.recentEdgePulses.has("biz-intel"));

    const status: AgentNodeLiveState["status"] = active
      ? "RUNNING"
      : activePulseOps || activePulseIntel
      ? "RUNNING"
      : latestRow?.status === "ERROR"
      ? "ERROR"
      : "IDLE";

    nodesState[id] = {
      agentId: id,
      status,
      activeRunId: active?.runId ?? null,
      currentTaskSummary: active?.triggerSummary ?? null,
      lastToolUsed:
        active?.lastToolUsed ??
        store.lastToolsByAgent.get(id) ??
        parseToolsUsed(latestRow?.toolsUsedJson ?? null)[0] ??
        null,
      runsLast24h: matchingRuns.length + extraToolCount,
      avgDurationMs,
      lastRunAt: latestToolAt ? latestToolAt.toISOString() : null,
    };
  }

  const activeEdges: AgentTopologyEdge[] = STATIC_TOPOLOGY_EDGES.map((edge) => {
    const pulse = store.recentEdgePulses.get(edge.id);
    return {
      ...edge,
      isActive: Boolean(pulse),
      activeLabel: pulse?.label ?? null,
    };
  });

  const recentRuns: AgentExecutionRun[] = recentRows.map((row) => ({
    id: row.id,
    sessionId: row.sessionId,
    parentRunId: row.parentRunId,
    agentId: row.agentId,
    delegatedFrom: row.delegatedFrom,
    targetDepartment: row.targetDepartment,
    status: row.status as AgentRunStatus,
    triggerSummary: row.triggerSummary,
    toolsUsed: parseToolsUsed(row.toolsUsedJson),
    errorMessage: row.errorMessage,
    durationMs: row.durationMs,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  }));

  return {
    generatedAt: new Date().toISOString(),
    agents: AGENT_LIST,
    nodesState,
    activeEdges,
    recentRuns,
  };
}
