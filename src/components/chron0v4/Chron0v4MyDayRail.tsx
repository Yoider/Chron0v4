"use client";

import React from "react";
import type {
  AgentId,
  CalendarEvent,
  ClientsSummaryMetrics,
  Habit,
  ProjectTask,
} from "@/types";
import { AgentBadge } from "@/components/agents/AgentBadge";
import { sound } from "@/lib/audio";
import { addDaysIso } from "./dateUtils";
import {
  Briefcase,
  CalendarDays,
  CalendarRange,
  Check,
  CheckSquare,
  Sparkles,
  Target,
  X,
} from "lucide-react";

interface Chron0v4MyDayRailProps {
  isOpen: boolean;
  habits: Habit[];
  events: CalendarEvent[];
  tasks: ProjectTask[];
  clientsSummary?: ClientsSummaryMetrics | null;
  todayStr: string;
  totalXp: number;
  onClose: () => void;
  onToggleHabit: (habitId: string, date: string) => Promise<void>;
  onToggleTaskDone: (task: ProjectTask) => Promise<void>;
  onAskChronPrompt: (prompt: string) => void;
  onOpenClient?: (clientId: string) => void;
  onOpenClientsTab?: () => void;
  onOpenPlannerTab?: () => void;
  onOpenAgentProfile?: (agentId: AgentId) => void;
}

const PRIORITY_RANK: Record<string, number> = {
  HIGH: 0,
  MEDIUM: 1,
  LOW: 2,
};

const PRIORITY_BADGE: Record<string, string> = {
  HIGH: "bg-rose-950/75 border-rose-500/50 text-rose-200",
  MEDIUM: "bg-amber-950/75 border-amber-500/50 text-amber-200",
  LOW: "bg-slate-900/80 border-slate-600/60 text-slate-300",
};

const PRIORITY_LABEL: Record<string, string> = {
  HIGH: "ALTA",
  MEDIUM: "MEDIA",
  LOW: "BAJA",
};

function formatEventDayLabel(dateIso: string, todayStr: string): string {
  if (dateIso === todayStr) return "HOY";
  const parsed = new Date(`${dateIso}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateIso;
  return parsed
    .toLocaleDateString("es-ES", {
      weekday: "short",
      day: "numeric",
      month: "short",
    })
    .toUpperCase();
}

export const Chron0v4MyDayRail: React.FC<Chron0v4MyDayRailProps> = ({
  isOpen,
  habits,
  events,
  tasks,
  clientsSummary,
  todayStr,
  totalXp,
  onClose,
  onToggleHabit,
  onToggleTaskDone,
  onAskChronPrompt,
  onOpenClient,
  onOpenClientsTab,
  onOpenPlannerTab,
  onOpenAgentProfile,
}) => {
  if (!isOpen) return null;

  const level = Math.floor(totalXp / 100) + 1;
  const habitsDoneCount = habits.filter(
    (h) => todayStr && h.logs.some((l) => l.date === todayStr && l.completed)
  ).length;
  const habitPct =
    habits.length > 0 ? Math.round((habitsDoneCount / habits.length) * 100) : 0;

  const weekLimitIso = addDaysIso(todayStr, 7);
  const weekEvents = [...events]
    .filter((ev) => !todayStr || (ev.date >= todayStr && ev.date <= weekLimitIso))
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return (a.startTime || "").localeCompare(b.startTime || "");
    })
    .slice(0, 6);

  const pendingTasks = tasks
    .filter((t) => t.status !== "DONE")
    .sort((a, b) => {
      if (a.status === "IN_PROGRESS" && b.status !== "IN_PROGRESS") return -1;
      if (b.status === "IN_PROGRESS" && a.status !== "IN_PROGRESS") return 1;
      return (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
    })
    .slice(0, 6);

  const totalPendingTasks = tasks.filter((t) => t.status !== "DONE").length;

  const railBody = (
    <aside
      aria-label="Panel lateral Mi Día"
      className="w-80 md:w-72 xl:w-80 h-full bg-[#100f1b] border-l border-[#252239] flex flex-col"
    >
      {/* Rail Header */}
      <div className="px-4 py-3 border-b border-[#211e33] flex items-center justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-silk text-xs font-bold text-white tracking-wider">
              MI DÍA
            </h2>
            <span className="pixel-tag text-[8px] py-0 px-1.5 bg-[#1c1733] border-[#6d28d9] text-purple-200">
              NV {level} · {totalXp} XP
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-[10px] font-mono text-purple-300/60">
              {todayStr || "Sincronizando..."}
            </p>
            <AgentBadge
              agentId="CHRON-OPS"
              onClick={onOpenAgentProfile}
              size="xs"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            sound.playClick();
            onClose();
          }}
          className="p-1.5 rounded-sm text-purple-300/75 hover:text-white hover:bg-[#1c192d] transition-colors cursor-pointer"
          title="Ocultar panel Mi Día"
          aria-label="Ocultar panel Mi Día"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Rail Sections */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
        {/* 1. Habits of Today */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-silk text-emerald-300">
              <Target className="w-3.5 h-3.5" />
              <span>HÁBITOS ({habitsDoneCount}/{habits.length})</span>
            </div>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onAskChronPrompt(
                  "Revisa mis hábitos de hoy y dime cómo completar los que me faltan sin agobiarme."
                );
              }}
              className="text-[10px] font-chat text-purple-300/80 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-purple-400" />
              <span>Plan</span>
            </button>
          </div>

          <div className="w-full h-1.5 bg-[#1a172c] rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-purple-500 transition-all duration-300"
              style={{ width: `${habitPct}%` }}
            />
          </div>

          {habits.length === 0 ? (
            <div className="p-2.5 rounded-sm bg-[#151324] border border-[#24203b] text-[11px] font-chat text-purple-300/65">
              Sin hábitos todavía. Pídele a Chron_0V4 crear uno nuevo.
            </div>
          ) : (
            <div className="space-y-1.5">
              {habits.map((habit) => {
                const isDone = Boolean(
                  todayStr &&
                    habit.logs.some((l) => l.date === todayStr && l.completed)
                );

                return (
                  <button
                    key={habit.id}
                    type="button"
                    onClick={() => {
                      if (!todayStr) return;
                      if (isDone) {
                        sound.playClick();
                      } else {
                        sound.playHabitComplete();
                      }
                      void onToggleHabit(habit.id, todayStr);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-sm border flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isDone
                        ? "bg-emerald-950/25 border-emerald-500/35 text-emerald-100"
                        : "bg-[#151324] hover:bg-[#1b1830] border-[#26223e] text-purple-100"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-4 h-4 rounded-sm border flex items-center justify-center flex-shrink-0 ${
                          isDone
                            ? "bg-emerald-500 border-emerald-400 text-[#0c0c12]"
                            : "border-purple-400/50 bg-[#0e0d18]"
                        }`}
                      >
                        {isDone && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <span className="text-xs flex-shrink-0">{habit.icon}</span>
                      <span
                        className={`font-chat text-[12px] truncate ${
                          isDone ? "line-through opacity-75" : ""
                        }`}
                      >
                        {habit.title}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-purple-300/70 flex-shrink-0">
                      +{habit.xpReward} XP
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Upcoming 7 Days Agenda & Time Blocking */}
        <section className="space-y-2.5 pt-1 border-t border-[#211e33]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-silk text-cyan-300">
              <CalendarDays className="w-3.5 h-3.5" />
              <span>SEMANA (7 DÍAS)</span>
            </div>
            <div className="flex items-center gap-2">
              {onOpenPlannerTab && (
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onOpenPlannerTab();
                  }}
                  className="text-[10px] font-mono text-amber-300 hover:text-white flex items-center gap-1 cursor-pointer"
                  title="Abrir tablero de Time Blocking semanal"
                >
                  <CalendarRange className="w-3 h-3" />
                  <span>Bloques →</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onAskChronPrompt(
                    "Organiza mi semana con base en mis próximos eventos y objetivos."
                  );
                }}
                className="text-[10px] font-chat text-purple-300/80 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3 text-cyan-400" />
                <span>Ordenar</span>
              </button>
            </div>
          </div>

          {weekEvents.length === 0 ? (
            <div className="p-2.5 rounded-sm bg-[#151324] border border-[#24203b] text-[11px] font-chat text-purple-300/65">
              Sin eventos en los próximos 7 días. Puedes agendar bloques desde el chat.
            </div>
          ) : (
            <div className="space-y-1.5">
              {weekEvents.map((ev) => {
                const isToday = ev.date === todayStr;
                return (
                  <div
                    key={ev.id}
                    className={`px-2.5 py-2 rounded-sm border ${
                      isToday
                        ? "bg-cyan-950/25 border-cyan-500/45"
                        : "bg-[#151324] border-[#26223e]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[9px] font-silk ${
                          isToday ? "text-cyan-300" : "text-purple-300/70"
                        }`}
                      >
                        {formatEventDayLabel(ev.date, todayStr)}
                        {ev.startTime ? ` · ${ev.startTime}` : ""}
                      </span>
                      <span className="text-[9px] font-mono text-purple-300/60">
                        {ev.category}
                      </span>
                    </div>
                    <div className="font-chat text-[12px] text-white/95 font-medium mt-0.5 leading-snug">
                      {ev.title}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Priority Tasks */}
        <section className="space-y-2.5 pt-1 border-t border-[#211e33]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-silk text-purple-200">
              <CheckSquare className="w-3.5 h-3.5 text-purple-400" />
              <span>TAREAS ({totalPendingTasks})</span>
            </div>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onAskChronPrompt(
                  "¿Qué 2 o 3 tareas pendientes me recomiendas atacar hoy primero?"
                );
              }}
              className="text-[10px] font-chat text-purple-300/80 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-purple-400" />
              <span>Priorizar</span>
            </button>
          </div>

          {pendingTasks.length === 0 ? (
            <div className="p-2.5 rounded-sm bg-[#151324] border border-[#24203b] text-[11px] font-chat text-emerald-300/85">
              Todas tus tareas están completadas.
            </div>
          ) : (
            <div className="space-y-1.5">
              {pendingTasks.map((task) => (
                <div
                  key={task.id}
                  className="px-2.5 py-2 rounded-sm bg-[#151324] border border-[#26223e] hover:border-[#3d3563] transition-colors flex items-start gap-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      sound.playHabitComplete();
                      void onToggleTaskDone(task);
                    }}
                    title={`Marcar "${task.title}" como hecha`}
                    aria-label={`Completar tarea ${task.title}`}
                    className="mt-0.5 w-4 h-4 rounded-sm border border-purple-400/55 bg-[#0e0d18] hover:border-emerald-400 flex items-center justify-center flex-shrink-0 cursor-pointer"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-chat text-[12px] text-purple-50 leading-snug">
                      {task.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span
                        className={`pixel-tag text-[7px] py-0 px-1.5 ${
                          PRIORITY_BADGE[task.priority] ?? PRIORITY_BADGE.MEDIUM
                        }`}
                      >
                        {PRIORITY_LABEL[task.priority] ?? task.priority}
                      </span>
                      <span className="text-[9px] font-mono text-purple-300/60">
                        {task.category}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 4. Clients & Deliverables Summary */}
        {clientsSummary && (
          <section className="space-y-2.5 pt-2 border-t border-[#211e33]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-silk text-emerald-300">
                <Briefcase className="w-3.5 h-3.5 text-emerald-400" />
                <span>CLIENTES ({clientsSummary.totalClients})</span>
              </div>
              {onOpenClientsTab && (
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onOpenClientsTab();
                  }}
                  className="text-[10px] font-mono text-emerald-300/85 hover:text-white cursor-pointer"
                >
                  Abrir →
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
              <div className="px-2 py-1.5 bg-[#121f1c] border border-emerald-500/40 text-emerald-200">
                MRR: <strong>{clientsSummary.mrrEur} €</strong>
              </div>
              <div className="px-2 py-1.5 bg-[#191627] border border-[#2f294d] text-cyan-200">
                Prueba: <strong>{clientsSummary.freeTrialCount}</strong> · Pend:{" "}
                <strong>{clientsSummary.pendingPaymentsEur} €</strong>
              </div>
            </div>

            {clientsSummary.upcomingDeliverables.length > 0 && (
              <div className="space-y-1">
                {clientsSummary.upcomingDeliverables.slice(0, 3).map((deliv) => (
                  <button
                    key={deliv.id}
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      onOpenClient?.(deliv.clientId);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-sm bg-[#141720] border border-[#25323d] hover:border-emerald-400/70 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1 text-[9px] font-mono text-emerald-300">
                      <span className="truncate">{deliv.clientName}</span>
                      <span>
                        {deliv.dueDate
                          ? deliv.dueDate.slice(5, 10)
                          : deliv.category}
                      </span>
                    </div>
                    <div className="font-chat text-[11px] text-purple-100 truncate">
                      {deliv.title}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden md:flex h-full flex-shrink-0">{railBody}</div>
      <div className="fixed inset-0 z-40 md:hidden flex justify-end animate-fade-in">
        <div
          onClick={onClose}
          className="flex-1 bg-black/55 backdrop-blur-[1px]"
          aria-hidden="true"
        />
        <div className="h-full flex-shrink-0 shadow-2xl">{railBody}</div>
      </div>
    </>
  );
};
