"use client";

import React from "react";
import type { DailyCloseoutDigest } from "@/types";
import { sound } from "@/lib/audio";
import { BookCheck, MessageSquareText, Moon, Sparkles } from "lucide-react";

interface DailyCloseoutCardProps {
  digest: DailyCloseoutDigest | null;
  loading: boolean;
  selectedDate: string;
  isNightWindow?: boolean;
  onTriggerCloseoutPrompt: () => void;
}

export const DailyCloseoutCard: React.FC<DailyCloseoutCardProps> = ({
  digest,
  loading,
  selectedDate,
  isNightWindow = false,
  onTriggerCloseoutPrompt,
}) => {
  const review = digest?.existingReview ?? null;

  return (
    <section className="notion-box p-3 space-y-2.5 bg-[#12101f]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-silk text-pink-300">
          <Moon className="w-3.5 h-3.5 text-pink-400" />
          <span>CIERRE DEL DÍA</span>
        </div>
        <span className="text-[10px] font-mono text-purple-300/75">
          {selectedDate}
        </span>
      </div>

      {isNightWindow && (
        <div className="px-2 py-1 rounded-sm bg-indigo-950/60 border border-indigo-400/45 text-[10px] font-mono text-indigo-200 leading-tight">
          Jornada nocturna activa · corte del día a las 05:00 AM
        </div>
      )}

      {loading && !digest ? (
        <div className="text-[11px] font-mono text-purple-300/65 py-2">
          Recopilando datos del día...
        </div>
      ) : digest ? (
        <>
          <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
            <div className="p-1.5 bg-[#0d0c16] border border-[#2a2444]">
              <div className="text-emerald-300 font-bold">
                {digest.habits.completedCount}/{digest.habits.totalCount}
              </div>
              <div className="text-[8px] text-purple-300/70">Hábitos</div>
            </div>
            <div className="p-1.5 bg-[#0d0c16] border border-[#2a2444]">
              <div className="text-cyan-300 font-bold">
                {digest.tasks.completedTodayCount}
              </div>
              <div className="text-[8px] text-purple-300/70">Tareas hoy</div>
            </div>
            <div className="p-1.5 bg-[#0d0c16] border border-[#2a2444]">
              <div className="text-purple-200 font-bold">
                {digest.blocks.completedCount}/{digest.blocks.plannedCount}
              </div>
              <div className="text-[8px] text-purple-300/70">Bloques</div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-purple-300/75">
            <span className="inline-flex items-center gap-1">
              <MessageSquareText className="w-3 h-3 text-cyan-400" />
              <span>
                {digest.conversationHighlights.length} registros de charla hoy
              </span>
            </span>
            <span>+{digest.habits.xpEarnedToday} XP</span>
          </div>

          {review ? (
            <div className="p-2.5 rounded-sm bg-[#161327] border border-pink-500/40 space-y-1.5 text-[11px] font-chat">
              <div className="flex items-center gap-1 text-[10px] font-silk text-pink-200">
                <BookCheck className="w-3.5 h-3.5 text-pink-400" />
                <span>RESUMEN GUARDADO</span>
              </div>
              <p className="text-purple-100 leading-snug">{review.summary}</p>
              {review.wins && review.wins.length > 0 && (
                <div className="text-[10px] text-emerald-200">
                  <strong>Logros:</strong> {review.wins.slice(0, 3).join(" · ")}
                </div>
              )}
              {review.nextFocus && (
                <div className="text-[10px] text-cyan-200">
                  <strong>Próximo:</strong> {review.nextFocus}
                </div>
              )}
            </div>
          ) : (
            <p className="text-[11px] font-chat text-purple-200/75 leading-snug">
              Aún no guardaste el cierre oficial de {selectedDate}. Pídele a
              CHRON-PRIME recopilar tus hábitos chuleados, tareas cerradas y
              charlas.
            </p>
          )}
        </>
      ) : null}

      <button
        type="button"
        onClick={() => {
          sound.playClick();
          onTriggerCloseoutPrompt();
        }}
        className="w-full cyber-btn text-[10px] py-1.5 justify-center gap-1.5 border-pink-400/70 bg-pink-950/45 text-pink-100 hover:bg-pink-900/55"
      >
        <Sparkles className="w-3.5 h-3.5 text-pink-300" />
        <span>
          {review ? "Actualizar cierre con CHRON-PRIME" : "Cerrar mi día con CHRON-PRIME"}
        </span>
      </button>
    </section>
  );
};
