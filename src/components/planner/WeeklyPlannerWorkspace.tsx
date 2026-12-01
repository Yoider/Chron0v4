"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgentId,
  ChatMessage,
  ChatSession,
  CopilotMutationFlags,
  DailyCloseoutDigest,
  Habit,
  ProjectTask,
  ToolActionLog,
  TimeBlockCategory,
  TimeBlockStatus,
  WeeklyScheduleBundle,
} from "@/types";
import {
  addDaysIso,
  formatDurationLabel,
  formatLocalTodayIso,
  getWeekStartIso,
  isExtendedNightShiftWindow,
} from "@/components/chron0v4/dateUtils";
import { AgentBadge } from "@/components/agents/AgentBadge";
import { WeeklyTimeBlockTable } from "./WeeklyTimeBlockTable";
import { PlannerRightToolbar } from "./PlannerRightToolbar";
import { sound } from "@/lib/audio";
import {
  CalendarRange,
  Columns,
  Menu,
  MessageSquare,
  PanelLeft,
  PanelRight,
  Plus,
  Send,
  Sparkles,
  Table2,
  Zap,
} from "lucide-react";

interface WeeklyPlannerWorkspaceProps {
  todayStr: string;
  habits: Habit[];
  tasks: ProjectTask[];
  isSidebarCollapsedDesktop: boolean;
  externalMutationRevision: number;
  onOpenSidebarMobile: () => void;
  onExpandSidebarDesktop: () => void;
  onToggleHabit: (habitId: string, date: string) => Promise<void>;
  onToggleTaskDone: (task: ProjectTask) => Promise<void>;
  onPlannerDataMutated: (flags: CopilotMutationFlags) => void;
  onOpenAgentProfile?: (agentId: AgentId) => void;
}

type CenterLayoutMode = "split" | "table" | "chat";

function parseToolActions(raw: string | null): ToolActionLog[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ToolActionLog[]) : [];
  } catch {
    return [];
  }
}

export const WeeklyPlannerWorkspace: React.FC<WeeklyPlannerWorkspaceProps> = ({
  todayStr,
  habits,
  tasks,
  isSidebarCollapsedDesktop,
  externalMutationRevision,
  onOpenSidebarMobile,
  onExpandSidebarDesktop,
  onToggleHabit,
  onToggleTaskDone,
  onPlannerDataMutated,
  onOpenAgentProfile,
}) => {
  const effectiveToday = todayStr || formatLocalTodayIso();
  const [weekStart, setWeekStart] = useState<string>(() =>
    getWeekStartIso(effectiveToday)
  );
  const [selectedDate, setSelectedDate] = useState<string>(effectiveToday);
  const [schedule, setSchedule] = useState<WeeklyScheduleBundle | null>(null);
  const [digest, setDigest] = useState<DailyCloseoutDigest | null>(null);
  const [loadingSchedule, setLoadingSchedule] = useState<boolean>(true);
  const [loadingDigest, setLoadingDigest] = useState<boolean>(false);
  const [isMutating, setIsMutating] = useState<boolean>(false);

  const [layoutMode, setLayoutMode] = useState<CenterLayoutMode>("split");
  const [isRightToolbarOpen, setIsRightToolbarOpen] = useState<boolean>(true);
  const [isNightWindow, setIsNightWindow] = useState<boolean>(false);
  const [prefillTask, setPrefillTask] = useState<ProjectTask | null>(null);

  // Embedded CHRON-PRIME planner chat state
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>("");
  const [isSending, setIsSending] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setIsNightWindow(isExtendedNightShiftWindow());
      if (todayStr) {
        setSelectedDate((prev) => prev || todayStr);
        setWeekStart((prev) => prev || getWeekStartIso(todayStr));
      }
      if (typeof window !== "undefined") {
        setIsRightToolbarOpen(window.innerWidth >= 1024);
      }
    });
    const timer = window.setInterval(() => {
      if (!active) return;
      setIsNightWindow(isExtendedNightShiftWindow());
    }, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [todayStr]);

  const fetchSchedule = useCallback(async (targetWeekStart: string) => {
    setLoadingSchedule(true);
    try {
      const res = await fetch(
        `/api/planner/blocks?weekStart=${encodeURIComponent(targetWeekStart)}`
      );
      const data = (await res.json()) as {
        success?: boolean;
        schedule?: WeeklyScheduleBundle;
      };
      if (res.ok && data.success && data.schedule) {
        setSchedule(data.schedule);
      }
    } catch (err) {
      console.error("Error loading weekly schedule:", err);
    } finally {
      setLoadingSchedule(false);
    }
  }, []);

  const fetchDigest = useCallback(async (targetDate: string) => {
    if (!targetDate) return;
    setLoadingDigest(true);
    try {
      const res = await fetch(
        `/api/planner/closeout?date=${encodeURIComponent(targetDate)}`
      );
      const data = (await res.json()) as {
        success?: boolean;
        digest?: DailyCloseoutDigest;
      };
      if (res.ok && data.success && data.digest) {
        setDigest(data.digest);
      }
    } catch (err) {
      console.error("Error loading daily closeout digest:", err);
    } finally {
      setLoadingDigest(false);
    }
  }, []);

  const loadMessages = useCallback(async (sessionId: string) => {
    const res = await fetch(
      `/api/networking/chat/messages?sessionId=${encodeURIComponent(sessionId)}`
    );
    const data = (await res.json()) as {
      success?: boolean;
      messages?: ChatMessage[];
    };
    if (res.ok && data.success && data.messages) {
      setMessages(data.messages);
    }
  }, []);

  const loadPlannerSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/networking/chat/sessions");
      const data = (await res.json()) as {
        success?: boolean;
        sessions?: ChatSession[];
      };
      if (!res.ok || !data.success || !data.sessions) return;
      const plannerSessions = data.sessions.filter(
        (s) => s.contextTag === "WEEKLY_PLANNER"
      );
      setSessions(plannerSessions);
      if (plannerSessions.length > 0) {
        const latest = plannerSessions[0];
        setActiveSessionId(latest.id);
        await loadMessages(latest.id);
      }
    } catch (err) {
      console.error("Error loading planner chat sessions:", err);
    }
  }, [loadMessages]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      void fetchSchedule(weekStart);
    });
    return () => {
      active = false;
    };
  }, [weekStart, externalMutationRevision, fetchSchedule]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      void fetchDigest(selectedDate);
    });
    return () => {
      active = false;
    };
  }, [selectedDate, externalMutationRevision, fetchDigest]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      void loadPlannerSessions();
    });
    return () => {
      active = false;
    };
  }, [loadPlannerSessions]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const refreshPlannerData = useCallback(async () => {
    await Promise.all([fetchSchedule(weekStart), fetchDigest(selectedDate)]);
  }, [weekStart, selectedDate, fetchSchedule, fetchDigest]);

  const ensurePlannerSession = useCallback(async (): Promise<string | null> => {
    if (activeSessionId) return activeSessionId;
    const res = await fetch("/api/networking/chat/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `Planificación · ${selectedDate || effectiveToday}`,
        contextTag: "WEEKLY_PLANNER",
        skipWelcomeMessage: true,
      }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      session?: ChatSession;
    };
    if (res.ok && data.success && data.session) {
      setSessions((prev) => [data.session!, ...prev]);
      setActiveSessionId(data.session.id);
      return data.session.id;
    }
    return null;
  }, [activeSessionId, selectedDate, effectiveToday]);

  const handleNewPlannerThread = async () => {
    sound.playClick();
    const res = await fetch("/api/networking/chat/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `Semana #${sessions.length + 1} · ${selectedDate || effectiveToday}`,
        contextTag: "WEEKLY_PLANNER",
        skipWelcomeMessage: true,
      }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      session?: ChatSession;
    };
    if (res.ok && data.success && data.session) {
      setSessions((prev) => [data.session!, ...prev]);
      setActiveSessionId(data.session.id);
      setMessages([]);
    }
  };

  const handleSendPlannerMessage = useCallback(
    async (textToSend: string) => {
      const clean = textToSend.trim();
      if (!clean || isSending) return;

      setChatError(null);
      setIsSending(true);
      sound.playClick();
      if (layoutMode === "table") {
        setLayoutMode("split");
      }

      const sessionId = await ensurePlannerSession();
      if (!sessionId) {
        setChatError("No se pudo iniciar la conversación de Semana.");
        setIsSending(false);
        return;
      }

      const optimistic: ChatMessage = {
        id: `temp-planner-${Date.now()}`,
        sessionId,
        role: "USER",
        content: clean,
        toolCallsJson: null,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimistic]);
      setInputText("");

      try {
        const res = await fetch("/api/networking/chat/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            content: clean,
            activeTab: "calendar",
          }),
        });
        const data = (await res.json()) as {
          success?: boolean;
          error?: string;
          userMessage?: ChatMessage;
          assistantMessage?: ChatMessage;
          tasksMutated?: boolean;
          habitsMutated?: boolean;
          eventsMutated?: boolean;
          dropsMutated?: boolean;
          plannerMutated?: boolean;
          clientsMutated?: boolean;
          companiesMutated?: boolean;
        };

        if (!res.ok || !data.success) {
          setChatError(data.error || "Error consultando a CHRON-PRIME.");
          setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
          return;
        }

        setMessages((prev) => {
          const cleanPrev = prev.filter((m) => m.id !== optimistic.id);
          const next = [...cleanPrev];
          if (data.userMessage) next.push(data.userMessage);
          if (data.assistantMessage) next.push(data.assistantMessage);
          return next;
        });

        if (
          data.plannerMutated ||
          data.tasksMutated ||
          data.habitsMutated ||
          data.eventsMutated
        ) {
          await refreshPlannerData();
        }

        onPlannerDataMutated({
          tasksMutated: data.tasksMutated,
          habitsMutated: data.habitsMutated,
          eventsMutated: data.eventsMutated,
          dropsMutated: data.dropsMutated,
          plannerMutated: data.plannerMutated,
          clientsMutated: data.clientsMutated,
          companiesMutated: data.companiesMutated,
        });
      } catch (err) {
        console.error("Planner chat error:", err);
        setChatError("Error de red comunicando con CHRON-PRIME.");
        setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      } finally {
        setIsSending(false);
      }
    },
    [
      isSending,
      layoutMode,
      ensurePlannerSession,
      refreshPlannerData,
      onPlannerDataMutated,
    ]
  );

  const handleCreateBlock = async (payload: {
    date: string;
    startTime: string;
    endTime: string;
    title: string;
    category: TimeBlockCategory;
    status: TimeBlockStatus;
    projectLabel?: string;
    taskId?: string | null;
  }): Promise<boolean> => {
    setIsMutating(true);
    try {
      const res = await fetch("/api/planner/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return false;
      const targetWeek = getWeekStartIso(payload.date);
      if (targetWeek !== weekStart) {
        setWeekStart(targetWeek);
      }
      setSelectedDate(payload.date);
      await fetchSchedule(targetWeek);
      await fetchDigest(payload.date);
      onPlannerDataMutated({ plannerMutated: true });
      return true;
    } finally {
      setIsMutating(false);
    }
  };

  const handleUpdateBlockStatus = async (
    blockId: string,
    status: TimeBlockStatus
  ) => {
    setIsMutating(true);
    try {
      const res = await fetch("/api/planner/blocks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: blockId, status }),
      });
      if (res.ok) {
        await refreshPlannerData();
        onPlannerDataMutated({ plannerMutated: true });
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeleteBlock = async (blockId: string) => {
    setIsMutating(true);
    try {
      const res = await fetch(
        `/api/planner/blocks?id=${encodeURIComponent(blockId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        await refreshPlannerData();
        onPlannerDataMutated({ plannerMutated: true });
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleConfirmDrafts = async (date?: string) => {
    setIsMutating(true);
    try {
      const res = await fetch("/api/planner/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm_drafts",
          ...(date ? { date } : { weekStart }),
        }),
      });
      if (res.ok) {
        await refreshPlannerData();
        onPlannerDataMutated({ plannerMutated: true });
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleDiscardDrafts = async (date?: string) => {
    setIsMutating(true);
    try {
      const res = await fetch("/api/planner/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "discard_drafts",
          ...(date ? { date } : { weekStart }),
        }),
      });
      if (res.ok) {
        await refreshPlannerData();
        onPlannerDataMutated({ plannerMutated: true });
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleSelectDate = (iso: string) => {
    setSelectedDate(iso);
    const nextWeek = getWeekStartIso(iso);
    if (nextWeek !== weekStart) {
      setWeekStart(nextWeek);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || isSending) return;
    void handleSendPlannerMessage(inputText);
  };

  const metrics = schedule?.metrics;

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[#0c0c12]">
      {/* Top Header */}
      <header className="min-h-14 py-1.5 border-b border-[#211e33] bg-[#0e0d16]/95 px-3 sm:px-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onOpenSidebarMobile();
            }}
            className="md:hidden p-1.5 rounded-sm text-purple-300 hover:text-white hover:bg-[#1a172c] flex-shrink-0"
            aria-label="Abrir barra lateral"
          >
            <Menu className="w-4 h-4" />
          </button>

          {isSidebarCollapsedDesktop && (
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onExpandSidebarDesktop();
              }}
              className="hidden md:inline-flex p-1.5 rounded-sm text-purple-300 hover:text-white hover:bg-[#1a172c] flex-shrink-0 cursor-pointer"
              aria-label="Mostrar barra lateral"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}

          <CalendarRange className="w-4 h-4 text-purple-400 flex-shrink-0" />
          <h1 className="font-silk text-xs sm:text-sm text-white tracking-wider truncate">
            SEMANA & TIME BLOCKING
          </h1>
          <AgentBadge
            agentId="CHRON-PRIME"
            onClick={onOpenAgentProfile}
            pulse={isSending}
            size="xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 flex-shrink-0">
          {isNightWindow && (
            <span className="hidden md:inline-flex pixel-tag border-indigo-400/60 bg-indigo-950/60 text-indigo-200 text-[9px] font-mono whitespace-nowrap flex-shrink-0">
              🌙 Nocturno · Hoy {effectiveToday} (&lt;05:00)
            </span>
          )}
          {metrics && (
            <div className="hidden 2xl:flex items-center gap-1 text-[10px] font-mono">
              <span className="pixel-tag border-purple-500/50 bg-[#171329] text-purple-200">
                Plan: {formatDurationLabel(metrics.totalPlannedMinutes)}
              </span>
              <span className="pixel-tag border-emerald-500/50 bg-[#12211d] text-emerald-200">
                Hecho: {formatDurationLabel(metrics.completedMinutes)}
              </span>
              {metrics.draftCount > 0 && (
                <span className="pixel-tag border-amber-400/75 bg-amber-950/60 text-amber-200">
                  DRAFT: {metrics.draftCount}
                </span>
              )}
            </div>
          )}

          {/* Layout Switcher */}
          <div className="inline-flex bg-[#12101d] border border-[#2b2644] p-0.5 rounded-sm">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setLayoutMode("split");
              }}
              className={`px-2 py-1 text-[9px] font-silk flex items-center gap-1 cursor-pointer ${
                layoutMode === "split"
                  ? "bg-purple-700 text-white"
                  : "text-purple-300/75 hover:text-white"
              }`}
              title="Tabla + Chat"
            >
              <Columns className="w-3 h-3" />
              <span className="hidden sm:inline">Dividido</span>
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setLayoutMode("table");
              }}
              className={`px-2 py-1 text-[9px] font-silk flex items-center gap-1 cursor-pointer ${
                layoutMode === "table"
                  ? "bg-purple-700 text-white"
                  : "text-purple-300/75 hover:text-white"
              }`}
              title="Solo tabla horaria"
            >
              <Table2 className="w-3 h-3" />
              <span className="hidden sm:inline">Tabla</span>
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setLayoutMode("chat");
              }}
              className={`px-2 py-1 text-[9px] font-silk flex items-center gap-1 cursor-pointer ${
                layoutMode === "chat"
                  ? "bg-purple-700 text-white"
                  : "text-purple-300/75 hover:text-white"
              }`}
              title="Solo chat con CHRON-PRIME"
            >
              <MessageSquare className="w-3 h-3" />
              <span className="hidden sm:inline">Chat</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setIsRightToolbarOpen((v) => !v);
            }}
            className={`cyber-btn text-[10px] py-1 px-2 gap-1 ${
              isRightToolbarOpen
                ? "border-amber-400/75 bg-amber-950/40 text-amber-100"
                : "border-[#363052] text-purple-200"
            }`}
            title="Mostrar/ocultar barra de herramientas derecha"
          >
            <PanelRight className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Herramientas</span>
          </button>
        </div>
      </header>

      {/* Main Split Area: Center (Table + Chat) + Right Interactive Toolbar */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-4">
          {layoutMode !== "chat" && (
            <div>
              {loadingSchedule && !schedule ? (
                <div className="notion-box p-6 text-center text-xs font-mono text-purple-300/70">
                  Cargando planificación semanal...
                </div>
              ) : (
                <WeeklyTimeBlockTable
                  schedule={schedule}
                  selectedDate={selectedDate}
                  todayStr={effectiveToday}
                  isMutating={isMutating}
                  onSelectDate={handleSelectDate}
                  onPrevWeek={() => {
                    const prev = addDaysIso(weekStart, -7);
                    setWeekStart(prev);
                    setSelectedDate(prev);
                  }}
                  onNextWeek={() => {
                    const next = addDaysIso(weekStart, 7);
                    setWeekStart(next);
                    setSelectedDate(next);
                  }}
                  onJumpToday={() => handleSelectDate(effectiveToday)}
                  onJumpTomorrow={() =>
                    handleSelectDate(addDaysIso(effectiveToday, 1))
                  }
                  onConfirmDrafts={handleConfirmDrafts}
                  onDiscardDrafts={handleDiscardDrafts}
                  onUpdateBlockStatus={handleUpdateBlockStatus}
                  onDeleteBlock={handleDeleteBlock}
                />
              )}
            </div>
          )}

          {/* Embedded CHRON-PRIME Planner Chat */}
          {layoutMode !== "table" && (
            <section
              className={`notion-box flex flex-col bg-[#100f1b] border border-[#28243e] ${
                layoutMode === "chat"
                  ? "flex-1 min-h-[420px]"
                  : "min-h-[340px] max-h-[480px]"
              }`}
            >
              <div className="px-3.5 py-2 border-b border-[#242038] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                  <span className="font-silk text-[10px] text-white truncate">
                    COPILOTO DE SEMANA · CHRON-PRIME
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {sessions.length > 1 && (
                    <select
                      aria-label="Hilo de planificación"
                      value={activeSessionId || ""}
                      onChange={(e) => {
                        const id = e.target.value;
                        setActiveSessionId(id);
                        void loadMessages(id);
                      }}
                      className="bg-[#0b0a13] border border-[#2f2b48] px-2 py-1 text-[10px] font-mono text-purple-200 outline-none max-w-[160px]"
                    >
                      {sessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleNewPlannerThread()}
                    className="cyber-btn text-[10px] py-1 px-2 gap-1"
                    title="Nuevo hilo semanal"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Hilo</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {messages.length === 0 ? (
                  <div className="py-4 px-2 text-center space-y-2">
                    <p className="font-chat text-xs text-purple-200/80 max-w-xl mx-auto">
                      Cuéntale a <strong>CHRON-PRIME</strong> cómo fue tu día o
                      qué horario tienes mañana (ej.{" "}
                      <em>
                        &quot;hoy cierro el día, y mañana trabajo de 19:30 a 01:00
                        am y quiero avanzar en Chron_0V4&quot;
                      </em>
                      ). Consultará tus hábitos, tareas y calendario y te
                      pintará el borrador visual en la tabla.
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isUser = msg.role === "USER";
                    const tools = parseToolActions(msg.toolCallsJson);
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isUser ? "items-end" : "items-start"
                        }`}
                      >
                        <div
                          className={`rounded-sm p-2.5 font-chat text-xs max-w-[92%] border ${
                            isUser
                              ? "bg-[#22183f] border-[#6d28d9]/80 text-white"
                              : "bg-[#151324] border-[#292442] text-purple-100"
                          }`}
                        >
                          <div className="text-[9px] font-silk mb-1 text-purple-300/75">
                            {isUser ? "YOIDER" : "CHRON-PRIME"}
                          </div>
                          <div className="whitespace-pre-wrap leading-relaxed">
                            {msg.content}
                          </div>
                          {tools.length > 0 && (
                            <div className="mt-2 pt-1.5 border-t border-white/10 flex flex-wrap gap-1">
                              {tools.map((tool, i) => (
                                <span
                                  key={`${msg.id}-pt-${i}`}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-mono border ${
                                    tool.ok
                                      ? "bg-emerald-950/60 border-emerald-500/45 text-emerald-200"
                                      : "bg-rose-950/60 border-rose-500/45 text-rose-200"
                                  }`}
                                >
                                  <Zap className="w-2.5 h-2.5" />
                                  <span>{tool.summary}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}

                {isSending && (
                  <div className="flex items-start">
                    <div className="rounded-sm p-2.5 bg-[#151324] border border-[#3a2f63] text-purple-200 text-xs font-chat flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-purple-400 animate-spin" />
                      <span>
                        CHRON-PRIME está revisando hábitos, tareas, calendario y
                        bloques...
                      </span>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              <form
                onSubmit={handleFormSubmit}
                className="p-2.5 border-t border-[#242038] bg-[#0e0d16] space-y-1.5"
              >
                {chatError && (
                  <div className="px-2.5 py-1.5 bg-rose-950/70 border border-rose-500/60 text-[11px] font-chat text-rose-200">
                    {chatError}
                  </div>
                )}
                <div className="flex items-end gap-2">
                  <textarea
                    rows={2}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (inputText.trim() && !isSending) {
                          void handleSendPlannerMessage(inputText);
                        }
                      }
                    }}
                    placeholder="Ej. Cerramos hoy con resumen de hábitos y mañana tengo turno de 19:30 a 01:00 am..."
                    className="flex-1 bg-[#141222] border border-[#2f2b48] focus:border-purple-500 px-3 py-2 text-xs font-chat text-white outline-none resize-none"
                  />
                  <button
                    type="submit"
                    disabled={isSending || !inputText.trim()}
                    className="cyber-btn cyber-btn-accent px-3 py-2 text-[11px] gap-1 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Enviar</span>
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>

        {/* Right Interactive Toolbar */}
        {isRightToolbarOpen && (
          <div className="hidden lg:flex h-full flex-shrink-0">
            <PlannerRightToolbar
              selectedDate={selectedDate}
              todayStr={effectiveToday}
              isNightWindow={isNightWindow}
              habits={habits}
              tasks={tasks}
              digest={digest}
              loadingDigest={loadingDigest}
              prefillTask={prefillTask}
              onClearPrefill={() => setPrefillTask(null)}
              onPrefillFromTask={(t) => setPrefillTask(t)}
              onCreateBlock={handleCreateBlock}
              onToggleHabit={onToggleHabit}
              onToggleTaskDone={onToggleTaskDone}
              onDispatchPrompt={(p) => {
                void handleSendPlannerMessage(p);
              }}
              onOpenAgentProfile={onOpenAgentProfile}
            />
          </div>
        )}

        {/* Mobile / Tablet Drawer for Right Toolbar */}
        {isRightToolbarOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex justify-end">
            <div
              onClick={() => setIsRightToolbarOpen(false)}
              className="flex-1 bg-black/55 backdrop-blur-[1px]"
              aria-hidden="true"
            />
            <div className="h-full flex-shrink-0 shadow-2xl">
              <PlannerRightToolbar
                selectedDate={selectedDate}
                todayStr={effectiveToday}
                isNightWindow={isNightWindow}
                habits={habits}
                tasks={tasks}
                digest={digest}
                loadingDigest={loadingDigest}
                prefillTask={prefillTask}
                onClearPrefill={() => setPrefillTask(null)}
                onPrefillFromTask={(t) => setPrefillTask(t)}
                onCreateBlock={handleCreateBlock}
                onToggleHabit={onToggleHabit}
                onToggleTaskDone={onToggleTaskDone}
                onDispatchPrompt={(p) => {
                  setIsRightToolbarOpen(false);
                  void handleSendPlannerMessage(p);
                }}
                onOpenAgentProfile={onOpenAgentProfile}
                onCloseMobile={() => setIsRightToolbarOpen(false)}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
