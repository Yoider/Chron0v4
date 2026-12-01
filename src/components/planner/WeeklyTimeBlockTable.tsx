"use client";

import React, { useState } from "react";
import type {
  CalendarEvent,
  TimeBlockCategory,
  TimeBlockDisplayItem,
  TimeBlockStatus,
  WeeklyScheduleBundle,
} from "@/types";
import {
  addDaysIso,
  formatDurationLabel,
  formatShortWeekdayEs,
} from "@/components/chron0v4/dateUtils";
import { sound } from "@/lib/audio";
import {
  Calendar,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns,
  List,
  Moon,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

interface WeeklyTimeBlockTableProps {
  schedule: WeeklyScheduleBundle | null;
  selectedDate: string;
  todayStr: string;
  isMutating: boolean;
  onSelectDate: (iso: string) => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onJumpToday: () => void;
  onJumpTomorrow: () => void;
  onConfirmDrafts: (date?: string) => Promise<void>;
  onDiscardDrafts: (date?: string) => Promise<void>;
  onUpdateBlockStatus: (
    blockId: string,
    status: TimeBlockStatus
  ) => Promise<void>;
  onDeleteBlock: (blockId: string) => Promise<void>;
}

const CATEGORY_LABELS: Record<TimeBlockCategory, string> = {
  WORK: "Trabajo",
  PROJECT: "Proyecto",
  CLIENT: "Cliente",
  CAREER: "Empleo",
  HABIT: "Hábito",
  REST: "Descanso",
  PERSONAL: "Personal",
};

const STATUS_LABELS: Record<TimeBlockStatus, string> = {
  DRAFT: "Borrador IA",
  PLANNED: "Planificado",
  IN_PROGRESS: "En curso",
  COMPLETED: "Hecho",
  SKIPPED: "Omitido",
};

const STATUS_BADGE_CLASSES: Record<TimeBlockStatus, string> = {
  DRAFT: "border-amber-400/75 bg-amber-950/60 text-amber-200",
  PLANNED: "border-purple-400/60 bg-purple-950/60 text-purple-200",
  IN_PROGRESS: "border-cyan-400/75 bg-cyan-950/60 text-cyan-200",
  COMPLETED: "border-emerald-400/75 bg-emerald-950/60 text-emerald-200",
  SKIPPED: "border-slate-500/50 bg-slate-900/60 text-slate-300",
};

function getNextCycleStatus(current: TimeBlockStatus): TimeBlockStatus {
  switch (current) {
    case "DRAFT":
      return "PLANNED";
    case "PLANNED":
      return "IN_PROGRESS";
    case "IN_PROGRESS":
      return "COMPLETED";
    case "COMPLETED":
      return "PLANNED";
    case "SKIPPED":
    default:
      return "PLANNED";
  }
}

type DayTimelineEntry =
  | {
      kind: "block";
      sortTime: string;
      item: TimeBlockDisplayItem;
    }
  | {
      kind: "event";
      sortTime: string;
      event: CalendarEvent;
    };

function buildEntriesForDay(
  dayIso: string,
  displayItems: TimeBlockDisplayItem[],
  events: CalendarEvent[]
): DayTimelineEntry[] {
  const entries: DayTimelineEntry[] = [];

  for (const item of displayItems) {
    if (item.displayDate === dayIso) {
      entries.push({
        kind: "block",
        sortTime: item.displayStartTime,
        item,
      });
    }
  }

  for (const ev of events) {
    if (ev.date === dayIso) {
      entries.push({
        kind: "event",
        sortTime: ev.startTime || "00:00",
        event: ev,
      });
    }
  }

  entries.sort((a, b) => a.sortTime.localeCompare(b.sortTime));
  return entries;
}

export const WeeklyTimeBlockTable: React.FC<WeeklyTimeBlockTableProps> = ({
  schedule,
  selectedDate,
  todayStr,
  isMutating,
  onSelectDate,
  onPrevWeek,
  onNextWeek,
  onJumpToday,
  onJumpTomorrow,
  onConfirmDrafts,
  onDiscardDrafts,
  onUpdateBlockStatus,
  onDeleteBlock,
}) => {
  const [tableMode, setTableMode] = useState<"week" | "day">("week");
  const tomorrowStr = todayStr ? addDaysIso(todayStr, 1) : "";

  const weekDates = schedule?.weekDates ?? [];
  const displayItems = schedule?.displayItems ?? [];
  const events = schedule?.events ?? [];
  const reviewsByDate = new Map(
    (schedule?.reviews ?? []).map((r) => [r.date, r])
  );

  const draftBlocksTotal = schedule?.metrics.draftCount ?? 0;
  const draftBlocksOnSelectedDay =
    schedule?.blocks.filter(
      (b) => b.date === selectedDate && b.status === "DRAFT"
    ).length ?? 0;

  const selectedDayEntries = buildEntriesForDay(
    selectedDate,
    displayItems,
    events
  );

  const selectedDayMeta = formatShortWeekdayEs(selectedDate);

  return (
    <div className="space-y-3">
      {/* Top Controls Bar */}
      <div className="notion-box p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex bg-[#0c0b14] border border-[#2c2646] p-0.5 rounded-sm">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setTableMode("week");
              }}
              className={`px-2.5 py-1 text-[10px] font-silk flex items-center gap-1 cursor-pointer transition-colors ${
                tableMode === "week"
                  ? "bg-purple-700 text-white"
                  : "text-purple-300/75 hover:text-white"
              }`}
            >
              <Columns className="w-3 h-3" />
              <span>Semana</span>
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setTableMode("day");
              }}
              className={`px-2.5 py-1 text-[10px] font-silk flex items-center gap-1 cursor-pointer transition-colors ${
                tableMode === "day"
                  ? "bg-purple-700 text-white"
                  : "text-purple-300/75 hover:text-white"
              }`}
            >
              <List className="w-3 h-3" />
              <span>
                Día ({selectedDayMeta.weekday} {selectedDayMeta.dayNum})
              </span>
            </button>
          </div>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onPrevWeek();
              }}
              className="cyber-btn px-2 py-1 text-[10px]"
              title="Semana anterior"
              aria-label="Semana anterior"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onJumpToday();
              }}
              className={`cyber-btn px-2 py-1 text-[10px] ${
                selectedDate === todayStr
                  ? "border-purple-400 bg-purple-950/60 text-white"
                  : ""
              }`}
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onJumpTomorrow();
              }}
              className={`cyber-btn px-2 py-1 text-[10px] ${
                selectedDate === tomorrowStr
                  ? "border-cyan-400 bg-cyan-950/60 text-cyan-100"
                  : ""
              }`}
            >
              Mañana
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onNextWeek();
              }}
              className="cyber-btn px-2 py-1 text-[10px]"
              title="Semana siguiente"
              aria-label="Semana siguiente"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {schedule && (
          <div className="text-[10px] font-mono text-purple-300/75 flex items-center gap-2">
            <span>
              {schedule.weekStart} → {schedule.weekEnd}
            </span>
          </div>
        )}
      </div>

      {/* Draft Review Banner */}
      {draftBlocksTotal > 0 && (
        <div className="px-3.5 py-2.5 rounded-sm border border-dashed border-amber-400/80 bg-amber-950/30 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs font-chat text-amber-100 min-w-0">
            <Sparkles className="w-4 h-4 text-amber-300 flex-shrink-0" />
            <span>
              <strong>Borrador visual IA:</strong> {draftBlocksTotal} bloque(s)
              propuestos por CHRON-PRIME
              {draftBlocksOnSelectedDay > 0
                ? ` (${draftBlocksOnSelectedDay} el ${selectedDate})`
                : ""}
              . Revísalos o pide cambios en el chat.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              disabled={isMutating}
              onClick={() => {
                sound.playHabitComplete();
                void onConfirmDrafts(
                  draftBlocksOnSelectedDay > 0 ? selectedDate : undefined
                );
              }}
              className="cyber-btn text-[10px] py-1 px-2.5 border-emerald-400/80 bg-emerald-950/75 text-emerald-100 hover:bg-emerald-900/75 gap-1"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Confirmar plan</span>
            </button>
            <button
              type="button"
              disabled={isMutating}
              onClick={() => {
                sound.playClick();
                void onDiscardDrafts(
                  draftBlocksOnSelectedDay > 0 ? selectedDate : undefined
                );
              }}
              className="cyber-btn text-[10px] py-1 px-2.5 border-rose-500/65 bg-rose-950/60 text-rose-200 hover:bg-rose-900/60 gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Descartar borrador</span>
            </button>
          </div>
        </div>
      )}

      {/* Day Pills Selector */}
      {weekDates.length > 0 && (
        <div className="grid grid-cols-7 gap-1">
          {weekDates.map((iso) => {
            const meta = formatShortWeekdayEs(iso);
            const isSelected = iso === selectedDate;
            const isToday = iso === todayStr;
            const isTomorrow = iso === tomorrowStr;
            const count = displayItems.filter((i) => i.displayDate === iso).length;
            const hasReview = reviewsByDate.has(iso);

            return (
              <button
                key={iso}
                type="button"
                onClick={() => {
                  sound.playClick();
                  onSelectDate(iso);
                }}
                className={`px-1.5 py-1.5 rounded-sm border text-center transition-colors cursor-pointer min-w-0 ${
                  isSelected
                    ? "bg-[#23193f] border-purple-400 text-white"
                    : isToday
                    ? "bg-[#151829] border-cyan-500/55 text-cyan-100 hover:border-cyan-400"
                    : "bg-[#11101d] border-[#26223e] text-purple-200/80 hover:border-purple-500/50"
                }`}
              >
                <div className="text-[9px] font-silk flex items-center justify-center gap-1">
                  <span>{meta.weekday}</span>
                  {isToday && (
                    <span className="text-[7px] px-1 bg-purple-600/80 text-white">
                      HOY
                    </span>
                  )}
                  {isTomorrow && (
                    <span className="text-[7px] px-1 bg-cyan-700/80 text-white">
                      MAÑ
                    </span>
                  )}
                </div>
                <div className="text-xs font-mono font-bold mt-0.5 flex items-center justify-center gap-1">
                  <span>{meta.dayNum}</span>
                  {count > 0 && (
                    <span className="text-[9px] text-emerald-300 font-normal">
                      ·{count}
                    </span>
                  )}
                  {hasReview && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-pink-400"
                      title="Cierre diario guardado"
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Weekly 7-Day Table OR Daily Detailed Table */}
      {tableMode === "week" ? (
        <div className="notion-box overflow-x-auto">
          <div className="min-w-[840px] grid grid-cols-7 divide-x divide-[#24203b]">
            {weekDates.map((iso) => {
              const meta = formatShortWeekdayEs(iso);
              const isSelected = iso === selectedDate;
              const isToday = iso === todayStr;
              const entries = buildEntriesForDay(iso, displayItems, events);
              const review = reviewsByDate.get(iso);

              return (
                <div
                  key={iso}
                  className={`flex flex-col min-h-[260px] ${
                    isSelected ? "bg-[#151225]/70" : "bg-[#0f0e19]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      onSelectDate(iso);
                    }}
                    className={`w-full px-2 py-2 border-b text-left flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                      isSelected
                        ? "border-purple-400/70 bg-[#21183c]"
                        : isToday
                        ? "border-cyan-500/45 bg-[#121c29]"
                        : "border-[#24203b] bg-[#131120] hover:bg-[#19162b]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-silk text-white truncate">
                        {meta.weekday} {meta.dayNum} {meta.monthLabel}
                      </div>
                      <div className="text-[9px] font-mono text-purple-300/65">
                        {entries.length} item(s)
                      </div>
                    </div>
                    {review && (
                      <span
                        className="px-1 py-0.5 text-[8px] font-mono bg-pink-950/75 border border-pink-400/60 text-pink-200 flex-shrink-0"
                        title="Cierre del día guardado"
                      >
                        Cierre ✓
                      </span>
                    )}
                  </button>

                  <div className="p-1.5 space-y-1.5 flex-1">
                    {entries.length === 0 ? (
                      <div className="py-6 px-1 text-center text-[10px] font-chat text-purple-300/40">
                        Sin bloques
                      </div>
                    ) : (
                      entries.map((entry) => {
                        if (entry.kind === "event") {
                          const ev = entry.event;
                          return (
                            <div
                              key={`ev-${ev.id}`}
                              className="p-1.5 rounded-sm border border-sky-500/40 bg-sky-950/25 text-[10px] space-y-0.5"
                            >
                              <div className="flex items-center justify-between gap-1 text-[9px] font-mono text-sky-300">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-2.5 h-2.5" />
                                  {ev.startTime || "Todo el día"}
                                  {ev.endTime ? `–${ev.endTime}` : ""}
                                </span>
                              </div>
                              <div className="font-chat text-[11px] text-sky-100 leading-tight font-medium">
                                {ev.title}
                              </div>
                            </div>
                          );
                        }

                        const b = entry.item;
                        const isDraft = b.status === "DRAFT";
                        const isDone = b.status === "COMPLETED";
                        const isSkipped = b.status === "SKIPPED";

                        return (
                          <div
                            key={`${b.id}-${b.isContinuation ? "cont" : "main"}`}
                            className={`p-1.5 rounded-sm border text-[10px] space-y-1 transition-colors ${
                              isDraft
                                ? "border-dashed border-amber-400/80 bg-amber-950/25"
                                : isDone
                                ? "border-emerald-500/45 bg-emerald-950/20 opacity-85"
                                : isSkipped
                                ? "border-slate-600/50 bg-slate-900/35 opacity-60"
                                : "border-[#2f294d] bg-[#161426]"
                            }`}
                            style={{
                              borderLeftWidth: "3px",
                              borderLeftColor: b.color || "#8b5cf6",
                            }}
                          >
                            <div className="flex items-center justify-between gap-1 text-[9px] font-mono">
                              <span className="text-purple-200 font-semibold truncate">
                                {b.displayStartTime}–{b.displayEndTime}
                              </span>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                {b.isContinuation ? (
                                  <span className="px-1 py-0 bg-cyan-950/80 border border-cyan-400/60 text-cyan-200 text-[8px]">
                                    ↪ Nocturno
                                  </span>
                                ) : b.spansMidnight ? (
                                  <span className="px-1 py-0 bg-cyan-950/80 border border-cyan-400/60 text-cyan-200 text-[8px]">
                                    ↪ +1d
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            <div
                              className={`font-chat text-[11px] leading-tight font-medium text-white ${
                                isDone ? "line-through text-emerald-100/80" : ""
                              }`}
                            >
                              {b.title}
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              <span className="px-1 py-0 bg-[#0d0c16] border border-[#2b2544] text-[8px] font-mono text-purple-300">
                                {CATEGORY_LABELS[b.category]}
                              </span>
                              {b.projectLabel && (
                                <span className="px-1 py-0 bg-purple-950/70 border border-purple-500/45 text-[8px] font-mono text-purple-200 truncate max-w-[90px]">
                                  {b.projectLabel}
                                </span>
                              )}
                              {isDraft && (
                                <span className="px-1 py-0 bg-amber-950/80 border border-amber-400/60 text-[8px] font-mono text-amber-200">
                                  DRAFT
                                </span>
                              )}
                            </div>

                            {!b.isContinuation && (
                              <div className="flex items-center justify-between gap-1 pt-0.5 border-t border-white/5">
                                <button
                                  type="button"
                                  disabled={isMutating}
                                  onClick={() => {
                                    sound.playClick();
                                    void onUpdateBlockStatus(
                                      b.id,
                                      getNextCycleStatus(b.status)
                                    );
                                  }}
                                  className="text-[8px] font-mono text-cyan-300 hover:text-white cursor-pointer"
                                  title="Cambiar estado del bloque"
                                >
                                  {STATUS_LABELS[b.status]} ↻
                                </button>
                                <button
                                  type="button"
                                  disabled={isMutating}
                                  onClick={() => {
                                    sound.playClick();
                                    void onDeleteBlock(b.id);
                                  }}
                                  className="text-rose-300/70 hover:text-rose-200 cursor-pointer"
                                  title="Eliminar bloque"
                                  aria-label={`Eliminar ${b.title}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Daily Detailed Table View */
        <div className="notion-box overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[620px]">
            <thead>
              <tr className="border-b border-[#25213c] bg-[#131120] text-[10px] font-silk text-purple-300/80 uppercase">
                <th className="py-2.5 px-3">Horario</th>
                <th className="py-2.5 px-3">Bloque & Proyecto</th>
                <th className="py-2.5 px-3">Categoría</th>
                <th className="py-2.5 px-3">Estado</th>
                <th className="py-2.5 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f1c33] text-xs font-chat">
              {selectedDayEntries.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 px-4 text-center text-xs font-mono text-purple-300/60"
                  >
                    No hay bloques ni eventos para {selectedDate}. Pídele a
                    CHRON-PRIME que organice este día o crea un bloque desde la
                    barra derecha.
                  </td>
                </tr>
              ) : (
                selectedDayEntries.map((entry) => {
                  if (entry.kind === "event") {
                    const ev = entry.event;
                    return (
                      <tr key={`row-ev-${ev.id}`} className="bg-sky-950/15">
                        <td className="py-2.5 px-3 font-mono text-[11px] text-sky-300 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            {ev.startTime || "Día completo"}
                            {ev.endTime ? `–${ev.endTime}` : ""}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-sky-100 font-medium">
                          {ev.title}
                          {ev.description && (
                            <p className="text-[10px] text-sky-200/70 font-normal mt-0.5">
                              {ev.description}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[10px] text-sky-300">
                          EVENTO FIJO ({ev.category})
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="pixel-tag text-[9px] border-sky-400/60 bg-sky-950/60 text-sky-200">
                            Agenda
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right text-[10px] font-mono text-purple-300/50">
                          Mi Día
                        </td>
                      </tr>
                    );
                  }

                  const b = entry.item;
                  return (
                    <tr
                      key={`row-${b.id}-${b.isContinuation ? "cont" : "main"}`}
                      className={
                        b.status === "DRAFT"
                          ? "bg-amber-950/15"
                          : b.status === "COMPLETED"
                          ? "bg-emerald-950/10"
                          : "hover:bg-[#151326]"
                      }
                    >
                      <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-white">
                          <Clock className="w-3 h-3 text-purple-400" />
                          <span>
                            {b.displayStartTime} → {b.displayEndTime}
                          </span>
                        </div>
                        <div className="text-[9px] text-purple-300/65 mt-0.5 flex items-center gap-1">
                          <span>{formatDurationLabel(b.durationMinutes)}</span>
                          {(b.spansMidnight || b.isContinuation) && (
                            <span className="inline-flex items-center gap-0.5 text-cyan-300">
                              <Moon className="w-2.5 h-2.5" />
                              {b.isContinuation
                                ? `Viene de ${b.date}`
                                : "+1d medianoche"}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2 h-2 rounded-full flex-shrink-0"
                            style={{ backgroundColor: b.color }}
                          />
                          <span
                            className={`font-semibold ${
                              b.status === "COMPLETED"
                                ? "line-through text-emerald-200/80"
                                : "text-white"
                            }`}
                          >
                            {b.title}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {b.projectLabel && (
                            <span className="pixel-tag text-[8px] border-purple-500/50 bg-purple-950/60 text-purple-200">
                              Proyecto: {b.projectLabel}
                            </span>
                          )}
                          {b.task && (
                            <span className="pixel-tag text-[8px] border-cyan-500/50 bg-cyan-950/60 text-cyan-200">
                              Tarea: {b.task.title}
                            </span>
                          )}
                          {b.source === "AI" && (
                            <span className="pixel-tag text-[8px] border-amber-500/50 bg-amber-950/50 text-amber-200">
                              IA
                            </span>
                          )}
                        </div>
                        {b.notes && (
                          <p className="text-[11px] text-purple-200/70 mt-1">
                            {b.notes}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[10px] text-purple-200">
                        {CATEGORY_LABELS[b.category]}
                      </td>
                      <td className="py-2.5 px-3">
                        {b.isContinuation ? (
                          <span
                            className={`pixel-tag text-[9px] ${STATUS_BADGE_CLASSES[b.status]}`}
                          >
                            {STATUS_LABELS[b.status]}
                          </span>
                        ) : (
                          <select
                            aria-label={`Estado de ${b.title}`}
                            value={b.status}
                            disabled={isMutating}
                            onChange={(e) => {
                              sound.playClick();
                              void onUpdateBlockStatus(
                                b.id,
                                e.target.value as TimeBlockStatus
                              );
                            }}
                            className={`px-2 py-1 rounded-sm border text-[10px] font-mono outline-none cursor-pointer ${STATUS_BADGE_CLASSES[b.status]}`}
                          >
                            {Object.entries(STATUS_LABELS).map(([k, label]) => (
                              <option
                                key={k}
                                value={k}
                                className="bg-[#12101d] text-white"
                              >
                                {label}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {!b.isContinuation && (
                          <div className="inline-flex items-center gap-1">
                            {b.status === "DRAFT" ? (
                              <button
                                type="button"
                                disabled={isMutating}
                                onClick={() => {
                                  sound.playHabitComplete();
                                  void onUpdateBlockStatus(b.id, "PLANNED");
                                }}
                                className="cyber-btn text-[9px] py-1 px-2 border-emerald-500/70 text-emerald-200"
                                title="Confirmar bloque individual"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isMutating}
                                onClick={() => {
                                  sound.playHabitComplete();
                                  void onUpdateBlockStatus(
                                    b.id,
                                    b.status === "COMPLETED"
                                      ? "PLANNED"
                                      : "COMPLETED"
                                  );
                                }}
                                className="cyber-btn text-[9px] py-1 px-2 border-emerald-500/60 text-emerald-200"
                                title="Marcar hecho / deshacer"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isMutating}
                              onClick={() => {
                                sound.playClick();
                                void onDeleteBlock(b.id);
                              }}
                              className="cyber-btn text-[9px] py-1 px-2 border-rose-500/60 text-rose-200"
                              title="Eliminar bloque"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
