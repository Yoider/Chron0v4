"use client";

import React, { useEffect, useState } from "react";
import type {
  AgentId,
  DailyCloseoutDigest,
  Habit,
  ProjectTask,
  TimeBlockCategory,
  TimeBlockStatus,
} from "@/types";
import {
  addDaysIso,
  detectSpansMidnight,
} from "@/components/chron0v4/dateUtils";
import { AgentBadge } from "@/components/agents/AgentBadge";
import { DailyCloseoutCard } from "./DailyCloseoutCard";
import { sound } from "@/lib/audio";
import {
  CalendarPlus,
  Check,
  CheckSquare,
  Moon,
  Plus,
  Sparkles,
  Target,
  X,
} from "lucide-react";

interface PlannerRightToolbarProps {
  selectedDate: string;
  todayStr: string;
  isNightWindow?: boolean;
  habits: Habit[];
  tasks: ProjectTask[];
  digest: DailyCloseoutDigest | null;
  loadingDigest: boolean;
  prefillTask: ProjectTask | null;
  onClearPrefill: () => void;
  onPrefillFromTask: (task: ProjectTask) => void;
  onCreateBlock: (payload: {
    date: string;
    startTime: string;
    endTime: string;
    title: string;
    category: TimeBlockCategory;
    status: TimeBlockStatus;
    projectLabel?: string;
    taskId?: string | null;
  }) => Promise<boolean>;
  onToggleHabit: (habitId: string, date: string) => Promise<void>;
  onToggleTaskDone: (task: ProjectTask) => Promise<void>;
  onDispatchPrompt: (prompt: string) => void;
  onOpenAgentProfile?: (agentId: AgentId) => void;
  onCloseMobile?: () => void;
}

const CATEGORY_OPTIONS: Array<{ value: TimeBlockCategory; label: string }> = [
  { value: "WORK", label: "Trabajo / Turno" },
  { value: "PROJECT", label: "Proyecto propio" },
  { value: "CLIENT", label: "Cliente" },
  { value: "CAREER", label: "Empleo / RRHH" },
  { value: "HABIT", label: "Hábito" },
  { value: "REST", label: "Descanso / Sueño" },
  { value: "PERSONAL", label: "Personal" },
];

export const PlannerRightToolbar: React.FC<PlannerRightToolbarProps> = ({
  selectedDate,
  todayStr,
  isNightWindow = false,
  habits,
  tasks,
  digest,
  loadingDigest,
  prefillTask,
  onClearPrefill,
  onPrefillFromTask,
  onCreateBlock,
  onToggleHabit,
  onToggleTaskDone,
  onDispatchPrompt,
  onOpenAgentProfile,
  onCloseMobile,
}) => {
  const [date, setDate] = useState(selectedDate || todayStr);
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("12:00");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<TimeBlockCategory>("PROJECT");
  const [projectLabel, setProjectLabel] = useState("");
  const [status, setStatus] = useState<TimeBlockStatus>("PLANNED");
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [trayTab, setTrayTab] = useState<"tasks" | "habits">("tasks");

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      if (selectedDate) setDate(selectedDate);
    });
    return () => {
      active = false;
    };
  }, [selectedDate]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active || !prefillTask) return;
      setTitle(prefillTask.title);
      setLinkedTaskId(prefillTask.id);
      setCategory("PROJECT");
    });
    return () => {
      active = false;
    };
  }, [prefillTask]);

  const spansMidnight = detectSpansMidnight(startTime, endTime);
  const tomorrowIso = todayStr ? addDaysIso(todayStr, 1) : selectedDate;
  const pendingTasks = tasks.filter((t) => t.status !== "DONE");
  const habitsDoneToday = habits.filter(
    (h) => todayStr && h.logs.some((l) => l.date === todayStr && l.completed)
  ).length;

  const handleSubmitBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date || saving) return;
    setSaving(true);
    try {
      const ok = await onCreateBlock({
        date,
        startTime,
        endTime,
        title: title.trim(),
        category,
        status,
        projectLabel: projectLabel.trim() || undefined,
        taskId: linkedTaskId,
      });
      if (ok) {
        sound.playHabitComplete();
        setTitle("");
        setProjectLabel("");
        setLinkedTaskId(null);
        onClearPrefill();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside className="w-80 xl:w-[340px] h-full bg-[#100f1b] border-l border-[#252239] flex flex-col flex-shrink-0">
      {/* Toolbar Header */}
      <div className="px-3.5 py-2.5 border-b border-[#211e33] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <AgentBadge
            agentId="CHRON-OPS"
            onClick={onOpenAgentProfile}
            size="xs"
          />
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1 text-purple-300/75 hover:text-white cursor-pointer"
            title="Ocultar barra derecha"
            aria-label="Ocultar barra derecha"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Scrollable Interactive Tools */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
        {/* Quick AI Actions */}
        <section className="space-y-1.5">
          <div className="text-[10px] font-silk text-purple-300/75 uppercase">
            Rituales CHRON-PRIME
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onDispatchPrompt(
                  `Para cerrar el día (${todayStr || selectedDate}), recopila mis hábitos chuleados hoy, las tareas terminadas/pendientes, mis bloques y el resumen de lo que hemos hablado hoy, dime qué hice y qué es lo próximo, y guarda el cierre en DailyReview.`
                );
              }}
              className="cyber-btn text-[10px] py-1.5 px-2.5 justify-start gap-1.5 border-pink-500/55 bg-pink-950/30 text-pink-100 hover:bg-pink-950/60"
            >
              <Moon className="w-3.5 h-3.5 text-pink-300 flex-shrink-0" />
              <span className="truncate">Cerrar mi día (Resumen)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onDispatchPrompt(
                  `Quiero organizar mañana (${tomorrowIso}) por bloques de tiempo (Time Blocking). Revisa primero mi calendario, hábitos, tareas pendientes y entregables de clientes con getWeeklySchedule, pregúntame si tengo turnos fijos o prioridades y créame un borrador visual (DRAFT) en la tabla para ajustarlo juntos.`
                );
              }}
              className="cyber-btn text-[10px] py-1.5 px-2.5 justify-start gap-1.5 border-cyan-500/55 bg-cyan-950/30 text-cyan-100 hover:bg-cyan-950/60"
            >
              <CalendarPlus className="w-3.5 h-3.5 text-cyan-300 flex-shrink-0" />
              <span className="truncate">Planificar mañana (Borrador)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onDispatchPrompt(
                  `Analiza mi semana completa desde ${selectedDate} usando getWeeklySchedule: detecta huecos libres reales y propón en borrador (DRAFT) dónde encajar mis tareas pendientes y entregables de clientes sin saturarme.`
                );
              }}
              className="cyber-btn text-[10px] py-1.5 px-2.5 justify-start gap-1.5 border-purple-500/55 bg-purple-950/30 text-purple-100 hover:bg-purple-950/60"
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-300 flex-shrink-0" />
              <span className="truncate">Rebalancear semana</span>
            </button>
          </div>
        </section>

        {/* Quick Add TimeBlock Form */}
        <form
          onSubmit={handleSubmitBlock}
          className="notion-box p-3 space-y-2 border-t border-[#211e33]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-silk text-purple-200 uppercase">
              + Nuevo bloque horario
            </span>
            {linkedTaskId && (
              <button
                type="button"
                onClick={() => {
                  setLinkedTaskId(null);
                  onClearPrefill();
                }}
                className="text-[9px] font-mono text-cyan-300 hover:text-white cursor-pointer"
              >
                Desvincular tarea
              </button>
            )}
          </div>

          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Turno trabajo / Proyecto Chron_0V4"
            className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
          />

          <div className="grid grid-cols-3 gap-1.5">
            <div className="col-span-3 sm:col-span-1">
              <label className="block text-[9px] font-mono text-purple-300/70 mb-0.5">
                Fecha
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] px-1.5 py-1 text-[11px] font-mono text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-[9px] font-mono text-purple-300/70 mb-0.5">
                Inicio
              </label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] px-1.5 py-1 text-[11px] font-mono text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-[9px] font-mono text-purple-300/70 mb-0.5">
                Fin
              </label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] px-1.5 py-1 text-[11px] font-mono text-white outline-none"
              />
            </div>
          </div>

          {spansMidnight && (
            <div className="px-2 py-1 rounded-sm bg-cyan-950/60 border border-cyan-400/60 text-[10px] font-mono text-cyan-200 flex items-center gap-1.5">
              <Moon className="w-3 h-3 text-cyan-300 flex-shrink-0" />
              <span>Cruza medianoche (continúa hasta {endTime} del día +1)</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label="Categoría del bloque"
              value={category}
              onChange={(e) => setCategory(e.target.value as TimeBlockCategory)}
              className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2 py-1 text-[11px] font-mono text-white outline-none"
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Estado inicial del bloque"
              value={status}
              onChange={(e) => setStatus(e.target.value as TimeBlockStatus)}
              className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2 py-1 text-[11px] font-mono text-white outline-none"
            >
              <option value="PLANNED">Confirmado</option>
              <option value="DRAFT">Borrador (DRAFT)</option>
            </select>
          </div>

          <input
            type="text"
            value={projectLabel}
            onChange={(e) => setProjectLabel(e.target.value)}
            placeholder="Proyecto opcional (ej. Chron_0V4, Alipapa)"
            className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2.5 py-1 text-[11px] font-chat text-white outline-none"
          />

          <button
            type="submit"
            disabled={saving}
            className="w-full cyber-btn cyber-btn-accent text-[11px] py-1.5 justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? "Guardando..." : "Añadir bloque"}</span>
          </button>
        </form>

        {/* Interactive Daily Tray (Tasks & Habits) */}
        <section className="space-y-2 pt-1 border-t border-[#211e33]">
          <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#0b0a13] border border-[#25213c]">
            <button
              type="button"
              onClick={() => setTrayTab("tasks")}
              className={`py-1 px-2 text-[9px] font-silk flex items-center justify-center gap-1 cursor-pointer ${
                trayTab === "tasks"
                  ? "bg-[#23193d] text-white border border-purple-500/60"
                  : "text-purple-300/70 hover:text-white"
              }`}
            >
              <CheckSquare className="w-3 h-3" />
              <span>Tareas ({pendingTasks.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTrayTab("habits")}
              className={`py-1 px-2 text-[9px] font-silk flex items-center justify-center gap-1 cursor-pointer ${
                trayTab === "habits"
                  ? "bg-[#23193d] text-white border border-purple-500/60"
                  : "text-purple-300/70 hover:text-white"
              }`}
            >
              <Target className="w-3 h-3" />
              <span>
                Hábitos ({habitsDoneToday}/{habits.length})
              </span>
            </button>
          </div>

          {trayTab === "tasks" ? (
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
              {pendingTasks.length === 0 ? (
                <div className="p-2 bg-[#141222] border border-[#25213c] text-[11px] font-chat text-emerald-300/80">
                  Sin tareas pendientes.
                </div>
              ) : (
                pendingTasks.slice(0, 10).map((task) => (
                  <div
                    key={task.id}
                    className="p-2 rounded-sm bg-[#141222] border border-[#26223e] flex items-start justify-between gap-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        sound.playHabitComplete();
                        void onToggleTaskDone(task);
                      }}
                      title="Marcar tarea completada"
                      className="mt-0.5 w-3.5 h-3.5 rounded-sm border border-purple-400/55 bg-[#0d0c16] hover:border-emerald-400 flex-shrink-0 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-chat text-[11px] text-purple-50 leading-snug truncate">
                        {task.title}
                      </div>
                      <div className="text-[9px] font-mono text-purple-300/60">
                        {task.priority} · {task.category}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        onPrefillFromTask(task);
                      }}
                      className="px-1.5 py-0.5 border border-cyan-500/50 bg-cyan-950/50 text-cyan-200 hover:text-white text-[9px] font-mono flex-shrink-0 cursor-pointer"
                      title="Asignar a un bloque de tiempo"
                    >
                      + Bloque
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
              {habits.length === 0 ? (
                <div className="p-2 bg-[#141222] border border-[#25213c] text-[11px] font-chat text-purple-300/70">
                  Sin hábitos registrados.
                </div>
              ) : (
                habits.map((h) => {
                  const isDone = Boolean(
                    todayStr &&
                      h.logs.some((l) => l.date === todayStr && l.completed)
                  );
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        if (!todayStr) return;
                        if (isDone) sound.playClick();
                        else sound.playHabitComplete();
                        void onToggleHabit(h.id, todayStr);
                      }}
                      className={`w-full text-left px-2 py-1.5 rounded-sm border flex items-center justify-between gap-2 cursor-pointer ${
                        isDone
                          ? "bg-emerald-950/30 border-emerald-500/40 text-emerald-100"
                          : "bg-[#141222] border-[#26223e] text-purple-100"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center flex-shrink-0 ${
                            isDone
                              ? "bg-emerald-500 border-emerald-400 text-[#0c0c12]"
                              : "border-purple-400/50"
                          }`}
                        >
                          {isDone && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </span>
                        <span className="text-xs flex-shrink-0">{h.icon}</span>
                        <span
                          className={`text-[11px] font-chat truncate ${
                            isDone ? "line-through opacity-75" : ""
                          }`}
                        >
                          {h.title}
                        </span>
                      </div>
                      <span className="text-[9px] font-mono text-purple-300/70">
                        +{h.xpReward}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </section>

        {/* Daily Closeout Summary */}
        <DailyCloseoutCard
          digest={digest}
          loading={loadingDigest}
          selectedDate={selectedDate}
          isNightWindow={isNightWindow}
          onTriggerCloseoutPrompt={() =>
            onDispatchPrompt(
              `Recopila el Cierre del Día de ${selectedDate || todayStr}: consulta getDailyCloseoutDigest(date="${
                selectedDate || todayStr
              }"), resume qué hábitos chuleamos hoy, tareas cerradas/pendientes, bloques y charlas de hoy, guarda el DailyReview y dime qué es lo próximo.`
            )
          }
        />
      </div>
    </aside>
  );
};
