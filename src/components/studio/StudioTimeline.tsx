"use client";

import React, { useMemo, useRef, useState } from "react";
import type {
  StudioClip,
  StudioComposition,
  StudioTrackId,
} from "@/lib/studio/compositionTypes";

interface StudioTimelineProps {
  composition: StudioComposition;
  currentTime: number;
  totalDuration: number;
  selectedClipId: string | null;
  highlightedClipIds: string[];
  onSeek: (sec: number) => void;
  onSelectClip: (clipId: string | null) => void;
  onSplitAtPlayhead: () => void;
  onAddTextClip: () => void;
  onToggleTrackMute: (trackId: StudioTrackId) => void;
  onUpdateClipTiming: (
    clipId: string,
    patch: { startSec?: number; durationSec?: number }
  ) => void;
  onDeleteClip: (clipId: string) => void;
}

const TRACK_STYLES: Record<
  StudioTrackId,
  { clipCls: string; badgeCls: string; icon: string }
> = {
  V1: {
    clipCls: "bg-[#1b082d] border-[#d7bdec]/45 text-[#e7e0ec]",
    badgeCls: "text-[#d7bdec]",
    icon: "movie",
  },
  O1: {
    clipCls: "bg-[#261c3d] border-[#d2c1d6]/40 text-[#e7e0ec]",
    badgeCls: "text-[#d2c1d6]",
    icon: "layers",
  },
  T1: {
    clipCls: "bg-[#161109] border-[#71685c] text-[#d1c5b6]",
    badgeCls: "text-[#d1c5b6]",
    icon: "subtitles",
  },
  A1: {
    clipCls: "bg-[#110816] border-[#514556] text-[#d2c1d6]",
    badgeCls: "text-[#d2c1d6]",
    icon: "graphic_eq",
  },
};

export const StudioTimeline: React.FC<StudioTimelineProps> = ({
  composition,
  currentTime,
  totalDuration,
  selectedClipId,
  highlightedClipIds,
  onSeek,
  onSelectClip,
  onSplitAtPlayhead,
  onAddTextClip,
  onToggleTrackMute,
  onUpdateClipTiming,
  onDeleteClip,
}) => {
  const [pxPerSec, setPxPerSec] = useState(52);
  const trackAreaRef = useRef<HTMLDivElement | null>(null);

  const timelineWidth = Math.max(680, Math.ceil((totalDuration + 4) * pxPerSec));

  const ticks = useMemo(() => {
    const count = Math.ceil(totalDuration + 4);
    return Array.from({ length: count + 1 }, (_, i) => i);
  }, [totalDuration]);

  const handleRulerPointerDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = trackAreaRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left + el.scrollLeft;
    const nextSec = Math.max(0, Math.min(totalDuration, x / pxPerSec));
    onSeek(Math.round(nextSec * 20) / 20);
  };

  return (
    <section className="h-[210px] lg:h-[var(--studio-timeline-h)] shrink-0 bg-[#120d1d] flex flex-col select-none">
      {/* Timeline Toolbar */}
      <div className="px-3 py-1.5 bg-[#1d1a23] border-b border-[#4a454d] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSplitAtPlayhead}
            title="Dividir clip seleccionado en el playhead (tecla S)"
            className="flex items-center gap-1.5 px-3 py-1 rounded-[6px] bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] text-[#d7bdec] stitch-label-micro uppercase cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px]">
              content_cut
            </span>
            <span>Dividir (S)</span>
          </button>

          <button
            type="button"
            onClick={onAddTextClip}
            className="flex items-center gap-1.5 px-3 py-1 rounded-[6px] bg-[#161109] hover:bg-[#2c2832] border border-[#71685c] text-[#d1c5b6] stitch-label-micro uppercase cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px]">title</span>
            <span>+ Texto</span>
          </button>

          {selectedClipId && (
            <button
              type="button"
              onClick={() => onDeleteClip(selectedClipId)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-[#93000a]/30 hover:bg-[#93000a]/50 border border-[#ffb4ab]/40 text-[#ffb4ab] stitch-label-micro uppercase cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">
                delete
              </span>
              <span>Quitar</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[16px] text-[#ccc4ce]">
            zoom_out
          </span>
          <input
            type="range"
            aria-label="Zoom del timeline"
            min={24}
            max={110}
            value={pxPerSec}
            onChange={(e) => setPxPerSec(Number(e.target.value))}
            className="w-24 accent-[#d7bdec] cursor-pointer"
          />
          <span className="material-symbols-outlined text-[16px] text-[#ccc4ce]">
            zoom_in
          </span>
        </div>
      </div>

      {/* Tracks + Scrollable Grid */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Track Headers */}
        <div className="w-36 sm:w-44 shrink-0 bg-[#15121a] border-r border-[#4a454d] flex flex-col">
          <div className="h-7 border-b border-[#4a454d] px-3 flex items-center stitch-data-mono text-[10px] text-[#ccc4ce]">
            PISTAS
          </div>
          {composition.tracks.map((tr) => {
            const st = TRACK_STYLES[tr.id];
            return (
              <div
                key={tr.id}
                className="flex-1 min-h-[32px] px-3 border-b border-[#4a454d]/50 flex items-center justify-between gap-1 bg-[#1d1a23]/60"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`material-symbols-outlined text-[15px] ${st.badgeCls}`}
                  >
                    {st.icon}
                  </span>
                  <span className="stitch-data-mono text-[11px] text-[#e7e0ec] truncate">
                    {tr.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleTrackMute(tr.id)}
                  title={tr.muted ? "Activar pista" : "Silenciar pista"}
                  className={`p-0.5 rounded cursor-pointer ${
                    tr.muted ? "text-[#ffb4ab]" : "text-[#ccc4ce] hover:text-white"
                  }`}
                >
                  <span className="material-symbols-outlined text-[14px]">
                    {tr.muted ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Scrollable Ruler + Track Lanes */}
        <div
          ref={trackAreaRef}
          className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden bg-[#100d15] relative"
        >
          <div style={{ width: `${timelineWidth}px` }} className="h-full flex flex-col relative">
            {/* Seconds Ruler */}
            <div
              onClick={handleRulerPointerDown}
              className="h-7 border-b border-[#4a454d] bg-[#15121a] relative cursor-pointer"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${sec * pxPerSec}px` }}
                  className="absolute top-0 bottom-0 border-l border-[#4a454d]/60 pl-1 flex items-center stitch-data-mono text-[10px] text-[#ccc4ce]/80 pointer-events-none"
                >
                  {sec}s
                </div>
              ))}
            </div>

            {/* Track Lanes */}
            {composition.tracks.map((tr) => {
              const st = TRACK_STYLES[tr.id];
              return (
                <div
                  key={tr.id}
                  onClick={handleRulerPointerDown}
                  className={`flex-1 min-h-[32px] border-b border-[#4a454d]/40 relative ${
                    tr.muted ? "opacity-45" : ""
                  }`}
                >
                  {tr.clips.map((clip: StudioClip) => {
                    const leftPx = clip.startSec * pxPerSec;
                    const widthPx = Math.max(26, clip.durationSec * pxPerSec);
                    const isSelected = selectedClipId === clip.id;
                    const isAiHighlighted = highlightedClipIds.includes(clip.id);

                    return (
                      <div
                        key={clip.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id);
                        }}
                        style={{
                          left: `${leftPx}px`,
                          width: `${widthPx}px`,
                        }}
                        className={`absolute top-1 bottom-1 rounded-[5px] border px-2 flex items-center justify-between gap-1 cursor-pointer transition-all overflow-hidden ${
                          st.clipCls
                        } ${
                          isSelected
                            ? "ring-2 ring-[#d7bdec] shadow-[2px_2px_0px_#07050c] z-10"
                            : "hover:brightness-110"
                        } ${isAiHighlighted ? "animate-pulse ring-2 ring-[#d1c5b6]" : ""}`}
                      >
                        <span className="stitch-data-mono text-[11px] truncate">
                          {clip.kind === "text"
                            ? clip.textContent || clip.label
                            : clip.label}
                        </span>
                        <span className="stitch-data-mono text-[10px] opacity-75 shrink-0">
                          {clip.durationSec.toFixed(1)}s
                        </span>

                        {isSelected && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateClipTiming(clip.id, {
                                durationSec: Math.max(0.5, clip.durationSec - 0.5),
                              });
                            }}
                            title="Acortar 0.5s"
                            className="hidden sm:inline-flex px-1 rounded bg-[#07050c]/60 text-[10px] hover:text-white"
                          >
                            -
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Playhead Needle (#d7bdec muted lilac) */}
            <div
              style={{ left: `${currentTime * pxPerSec}px` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#d7bdec] z-20 pointer-events-none"
            >
              <div className="w-3 h-3 -ml-[5px] bg-[#d7bdec] rotate-45 -mt-1 shadow-[1px_1px_0px_#07050c]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
