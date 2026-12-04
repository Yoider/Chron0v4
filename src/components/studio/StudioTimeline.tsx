"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  roundSec,
  type StudioClip,
  type StudioComposition,
  type StudioScriptRole,
  type StudioTrackId,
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
  onAddScriptBlock?: () => void;
  onDuplicateClip?: (clipId: string) => void;
  onToggleTrackMute: (trackId: StudioTrackId) => void;
  onUpdateClipTiming: (
    clipId: string,
    patch: { startSec?: number; durationSec?: number; trimStartSec?: number }
  ) => void;
  onDeleteClip: (clipId: string) => void;
  onDropAssetAtTime?: (
    assetId: string,
    trackId: "V1" | "O1" | "A1",
    startSec: number
  ) => void;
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
  S1: {
    clipCls: "bg-[#22190c] border-[#d1c5b6]/55 text-[#f3e7d6]",
    badgeCls: "text-[#d1c5b6]",
    icon: "description",
  },
};

const SCRIPT_ROLE_BADGE: Record<StudioScriptRole, string> = {
  hook: "HOOK",
  problem: "DOLOR",
  showcase: "PLANO",
  proof: "PRUEBA",
  cta: "CTA",
  transition: "TRANS",
};

interface DragPreviewState {
  clipId: string;
  mode: "move" | "trim-left" | "trim-right";
  startSec: number;
  durationSec: number;
  trimStartSec: number;
}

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
  onAddScriptBlock,
  onDuplicateClip,
  onToggleTrackMute,
  onUpdateClipTiming,
  onDeleteClip,
  onDropAssetAtTime,
}) => {
  const [pxPerSec, setPxPerSec] = useState(52);
  const [dragPreview, setDragPreview] = useState<DragPreviewState | null>(null);
  const [snapGuideSec, setSnapGuideSec] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    trackId: "V1" | "O1" | "A1";
    sec: number;
  } | null>(null);
  const trackAreaRef = useRef<HTMLDivElement | null>(null);

  const timelineWidth = Math.max(680, Math.ceil((totalDuration + 4) * pxPerSec));

  const ticks = useMemo(() => {
    const count = Math.ceil(totalDuration + 4);
    return Array.from({ length: count + 1 }, (_, i) => i);
  }, [totalDuration]);

  const computeTimeAtClientX = (clientX: number): number => {
    const el = trackAreaRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft;
    return Math.max(0, Math.min(totalDuration + 2, x / pxPerSec));
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    onSeek(Math.round(computeTimeAtClientX(e.clientX) * 20) / 20);

    const onMove = (ev: PointerEvent) => {
      onSeek(Math.round(computeTimeAtClientX(ev.clientX) * 20) / 20);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const collectSnapTargets = (excludeClipId: string): number[] => {
    const targets = new Set<number>([0, roundSec(currentTime)]);
    for (const tr of composition.tracks) {
      for (const c of tr.clips) {
        if (c.id === excludeClipId) continue;
        targets.add(roundSec(c.startSec));
        targets.add(roundSec(c.startSec + c.durationSec));
      }
    }
    return Array.from(targets);
  };

  const findSnap = (
    valueSec: number,
    targets: number[],
    disabled: boolean
  ): { snappedSec: number; guide: number | null } => {
    if (disabled) return { snappedSec: roundSec(valueSec), guide: null };
    const thresholdSec = 8 / pxPerSec;
    let bestDiff = thresholdSec;
    let bestTarget: number | null = null;
    for (const t of targets) {
      const diff = Math.abs(valueSec - t);
      if (diff <= bestDiff) {
        bestDiff = diff;
        bestTarget = t;
      }
    }
    if (bestTarget !== null) {
      return { snappedSec: bestTarget, guide: bestTarget };
    }
    return { snappedSec: roundSec(valueSec), guide: null };
  };

  const startClipDrag = (
    e: React.PointerEvent,
    clip: StudioClip,
    mode: "move" | "trim-left" | "trim-right"
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectClip(clip.id);

    const startClientX = e.clientX;
    const origStart = clip.startSec;
    const origDur = clip.durationSec;
    const origTrim = clip.trimStartSec ?? 0;
    const origEnd = origStart + origDur;
    const targets = collectSnapTargets(clip.id);

    let latest: DragPreviewState = {
      clipId: clip.id,
      mode,
      startSec: origStart,
      durationSec: origDur,
      trimStartSec: origTrim,
    };
    setDragPreview(latest);

    const onMove = (ev: PointerEvent) => {
      const dxSec = (ev.clientX - startClientX) / pxPerSec;
      const snapOff = ev.altKey;

      if (mode === "move") {
        const rawStart = Math.max(0, origStart + dxSec);
        const startSnap = findSnap(rawStart, targets, snapOff);
        const endSnap = findSnap(rawStart + origDur, targets, snapOff);
        let nextStart = roundSec(rawStart);
        let guide: number | null = null;

        if (startSnap.guide !== null) {
          nextStart = startSnap.snappedSec;
          guide = startSnap.guide;
        } else if (endSnap.guide !== null) {
          nextStart = Math.max(0, roundSec(endSnap.snappedSec - origDur));
          guide = endSnap.guide;
        }

        latest = {
          clipId: clip.id,
          mode,
          startSec: nextStart,
          durationSec: origDur,
          trimStartSec: origTrim,
        };
        setSnapGuideSec(guide);
        setDragPreview(latest);
      } else if (mode === "trim-left") {
        const minTrimStartAllowed = origStart - origTrim / Math.max(0.5, clip.speed || 1);
        const minStart = Math.max(0, clip.kind === "video" ? minTrimStartAllowed : 0);
        const maxStart = origEnd - 0.25;
        const clampedRaw = Math.max(minStart, Math.min(maxStart, origStart + dxSec));
        const snapped = findSnap(clampedRaw, targets, snapOff);
        const nextStart = Math.max(minStart, Math.min(maxStart, snapped.snappedSec));
        const delta = nextStart - origStart;
        const nextDur = Math.max(0.25, roundSec(origEnd - nextStart));
        const nextTrim =
          clip.kind === "video"
            ? Math.max(0, roundSec(origTrim + delta * (clip.speed || 1)))
            : origTrim;

        latest = {
          clipId: clip.id,
          mode,
          startSec: roundSec(nextStart),
          durationSec: nextDur,
          trimStartSec: nextTrim,
        };
        setSnapGuideSec(snapped.guide);
        setDragPreview(latest);
      } else {
        const rawEnd = Math.max(origStart + 0.25, origEnd + dxSec);
        const snapped = findSnap(rawEnd, targets, snapOff);
        const nextEnd = Math.max(origStart + 0.25, snapped.snappedSec);
        const nextDur = roundSec(nextEnd - origStart);

        latest = {
          clipId: clip.id,
          mode,
          startSec: origStart,
          durationSec: nextDur,
          trimStartSec: origTrim,
        };
        setSnapGuideSec(snapped.guide);
        setDragPreview(latest);
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setDragPreview(null);
      setSnapGuideSec(null);

      if (
        latest.startSec !== origStart ||
        latest.durationSec !== origDur ||
        latest.trimStartSec !== origTrim
      ) {
        onUpdateClipTiming(clip.id, {
          startSec: latest.startSec,
          durationSec: latest.durationSec,
          trimStartSec: latest.trimStartSec,
        });
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  return (
    <section className="h-[210px] lg:h-[var(--studio-timeline-h)] shrink-0 bg-[#120d1d] flex flex-col select-none">
      {/* Timeline Toolbar */}
      <div className="px-3 py-1.5 bg-[#1d1a23] border-b border-[#4a454d] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={onSplitAtPlayhead}
            title="Dividir clip seleccionado en el playhead (tecla S)"
            className="flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] text-[#d7bdec] stitch-label-micro uppercase cursor-pointer"
          >
            <span className="material-symbols-outlined text-[14px]">
              content_cut
            </span>
            <span>Dividir (S)</span>
          </button>

          <button
            type="button"
            onClick={onAddTextClip}
            className="flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#161109] hover:bg-[#2c2832] border border-[#71685c] text-[#d1c5b6] stitch-label-micro uppercase cursor-pointer"
          >
            <span className="material-symbols-outlined text-[14px]">title</span>
            <span>+ Texto</span>
          </button>

          {onAddScriptBlock && (
            <button
              type="button"
              onClick={onAddScriptBlock}
              title="Añadir bloque manual en pista S1 Guión (IA)"
              className="flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#22190c] hover:bg-[#322411] border border-[#d1c5b6]/50 text-[#f3e7d6] stitch-label-micro uppercase cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">
                description
              </span>
              <span>+ Guión</span>
            </button>
          )}

          {selectedClipId && onDuplicateClip && (
            <button
              type="button"
              onClick={() => onDuplicateClip(selectedClipId)}
              title="Duplicar clip (Ctrl+D)"
              className="flex items-center gap-1 px-2 py-1 rounded-[5px] bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] text-[#d2c1d6] stitch-label-micro uppercase cursor-pointer"
            >
              <span className="material-symbols-outlined text-[13px]">
                content_copy
              </span>
              <span>Duplicar</span>
            </button>
          )}

          {selectedClipId && (
            <button
              type="button"
              onClick={() => onDeleteClip(selectedClipId)}
              title="Eliminar clip (Supr)"
              className="flex items-center gap-1 px-2 py-1 rounded-[5px] bg-[#93000a]/30 hover:bg-[#93000a]/50 border border-[#ffb4ab]/40 text-[#ffb4ab] stitch-label-micro uppercase cursor-pointer"
            >
              <span className="material-symbols-outlined text-[13px]">
                delete
              </span>
              <span>Quitar</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden xl:inline stitch-label-micro text-[#9c8bb8]">
            Arrastra bordes · Alt sin imán
          </span>
          <span className="material-symbols-outlined text-[15px] text-[#ccc4ce]">
            zoom_out
          </span>
          <input
            type="range"
            aria-label="Zoom del timeline"
            min={24}
            max={140}
            value={pxPerSec}
            onChange={(e) => setPxPerSec(Number(e.target.value))}
            className="w-20 accent-[#d7bdec] cursor-pointer"
          />
          <span className="material-symbols-outlined text-[15px] text-[#ccc4ce]">
            zoom_in
          </span>
        </div>
      </div>

      {/* Vertically Scrollable Synchronized Tracks + Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex">
        {/* Left Track Headers */}
        <div className="w-32 sm:w-40 shrink-0 bg-[#15121a] border-r border-[#4a454d] flex flex-col">
          <div className="h-6 border-b border-[#4a454d] px-2.5 flex items-center stitch-label-micro text-[#ccc4ce] shrink-0">
            PISTAS
          </div>
          {composition.tracks.map((tr) => {
            const st = TRACK_STYLES[tr.id] ?? TRACK_STYLES.V1;
            return (
              <div
                key={tr.id}
                className="flex-1 min-h-[30px] px-2.5 border-b border-[#4a454d]/50 flex items-center justify-between gap-1 bg-[#1d1a23]/60"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`material-symbols-outlined text-[14px] shrink-0 ${st.badgeCls}`}
                  >
                    {st.icon}
                  </span>
                  <span className="stitch-data-mono text-[#e7e0ec] truncate">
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
                  <span className="material-symbols-outlined text-[13px] block">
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
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              setPxPerSec((p) =>
                Math.max(24, Math.min(140, p + (e.deltaY < 0 ? 8 : -8)))
              );
            }
          }}
          className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden bg-[#100d15] relative"
        >
          <div
            style={{ width: `${timelineWidth}px` }}
            className="min-h-full flex flex-col relative"
          >
            {/* Seconds Ruler (continuous scrub on drag) */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="h-6 border-b border-[#4a454d] bg-[#15121a] relative cursor-ew-resize shrink-0"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${sec * pxPerSec}px` }}
                  className="absolute top-0 bottom-0 border-l border-[#4a454d]/60 pl-1 flex items-center stitch-label-micro text-[#ccc4ce]/80 pointer-events-none"
                >
                  {sec}s
                </div>
              ))}
            </div>

            {/* Track Lanes */}
            {composition.tracks.map((tr) => {
              const st = TRACK_STYLES[tr.id] ?? TRACK_STYLES.V1;
              const acceptsDrop =
                tr.id === "V1" || tr.id === "O1" || tr.id === "A1";
              const isDropLane = dropTarget?.trackId === tr.id;
              return (
                <div
                  key={tr.id}
                  onPointerDown={handleRulerPointerDown}
                  onDragOver={(e) => {
                    if (
                      !acceptsDrop ||
                      !e.dataTransfer.types.includes("text/chron0v4-asset")
                    ) {
                      return;
                    }
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "copy";
                    const rect = e.currentTarget.getBoundingClientRect();
                    const rawSec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
                    const snapped = findSnap(
                      rawSec,
                      collectSnapTargets("__drop__"),
                      e.altKey
                    );
                    setDropTarget({
                      trackId: tr.id as "V1" | "O1" | "A1",
                      sec: snapped.snappedSec,
                    });
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      if (dropTarget?.trackId === tr.id) setDropTarget(null);
                    }
                  }}
                  onDrop={(e) => {
                    if (!acceptsDrop) return;
                    const assetId = e.dataTransfer.getData("text/chron0v4-asset");
                    if (!assetId) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const rawSec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
                    const snapped = findSnap(
                      rawSec,
                      collectSnapTargets("__drop__"),
                      e.altKey
                    );
                    setDropTarget(null);
                    onDropAssetAtTime?.(
                      assetId,
                      tr.id as "V1" | "O1" | "A1",
                      snapped.snappedSec
                    );
                  }}
                  className={`flex-1 min-h-[30px] border-b border-[#4a454d]/40 relative transition-colors ${
                    tr.muted ? "opacity-45" : ""
                  } ${
                    isDropLane
                      ? "bg-[#1b082d]/65 ring-1 ring-inset ring-[#d7bdec]/65"
                      : ""
                  }`}
                >
                  {isDropLane && dropTarget && (
                    <div
                      style={{ left: `${dropTarget.sec * pxPerSec}px` }}
                      className="absolute top-0 bottom-0 w-0.5 bg-[#d7bdec] pointer-events-none z-30 shadow-[0_0_8px_#d7bdec]"
                    >
                      <span className="absolute -top-0.5 left-1 px-1 py-0 rounded bg-[#d7bdec] text-[#3b284e] text-[9px] font-mono font-bold whitespace-nowrap">
                        +{dropTarget.sec.toFixed(1)}s
                      </span>
                    </div>
                  )}
                  {tr.clips.map((clip: StudioClip) => {
                    const activePreview =
                      dragPreview && dragPreview.clipId === clip.id
                        ? dragPreview
                        : null;
                    const startSec = activePreview
                      ? activePreview.startSec
                      : clip.startSec;
                    const durationSec = activePreview
                      ? activePreview.durationSec
                      : clip.durationSec;

                    const leftPx = startSec * pxPerSec;
                    const widthPx = Math.max(24, durationSec * pxPerSec);
                    const isSelected = selectedClipId === clip.id;
                    const isAiHighlighted = highlightedClipIds.includes(clip.id);
                    const roleBadge =
                      clip.kind === "script" && clip.scriptRole
                        ? SCRIPT_ROLE_BADGE[clip.scriptRole]
                        : null;

                    return (
                      <div
                        key={clip.id}
                        onPointerDown={(e) => startClipDrag(e, clip, "move")}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id);
                        }}
                        style={{
                          left: `${leftPx}px`,
                          width: `${widthPx}px`,
                        }}
                        title="Arrastra para mover · Arrastra bordes para recortar duración"
                        className={`group absolute top-0.5 bottom-0.5 rounded-[5px] border px-2 flex items-center justify-between gap-1 cursor-grab active:cursor-grabbing overflow-hidden ${
                          st.clipCls
                        } ${
                          isSelected
                            ? "ring-2 ring-[#d7bdec] shadow-[2px_2px_0px_#07050c] z-10"
                            : "hover:brightness-110"
                        } ${isAiHighlighted ? "animate-pulse ring-2 ring-[#d1c5b6]" : ""}`}
                      >
                        {/* Left Trim Handle */}
                        <div
                          role="separator"
                          aria-label="Recortar inicio del clip"
                          onPointerDown={(e) =>
                            startClipDrag(e, clip, "trim-left")
                          }
                          onClick={(e) => e.stopPropagation()}
                          className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#d7bdec]/55 transition-colors z-20 flex items-center justify-center"
                        >
                          <span className="w-0.5 h-3 bg-white/40 opacity-0 group-hover:opacity-100 rounded-full" />
                        </div>

                        <div className="flex items-center gap-1 min-w-0 flex-1 pl-0.5 pr-0.5">
                          {roleBadge && (
                            <span className="px-1 rounded-[2px] bg-[#1b082d] border border-[#d7bdec]/45 text-[8px] font-mono text-[#d7bdec] shrink-0">
                              {roleBadge}
                            </span>
                          )}
                          <span className="stitch-data-mono truncate">
                            {clip.kind === "text"
                              ? clip.textContent || clip.label
                              : clip.kind === "script"
                                ? clip.label
                                : clip.label}
                          </span>
                        </div>

                        <span className="stitch-label-micro opacity-75 shrink-0">
                          {durationSec.toFixed(1)}s
                        </span>

                        {/* Right Trim Handle */}
                        <div
                          role="separator"
                          aria-label="Recortar final del clip"
                          onPointerDown={(e) =>
                            startClipDrag(e, clip, "trim-right")
                          }
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#d7bdec]/55 transition-colors z-20 flex items-center justify-center"
                        >
                          <span className="w-0.5 h-3 bg-white/40 opacity-0 group-hover:opacity-100 rounded-full" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Smart Magnetic Snap Guide Line */}
            {snapGuideSec !== null && (
              <div
                style={{ left: `${snapGuideSec * pxPerSec}px` }}
                className="absolute top-0 bottom-0 w-0.5 bg-[#f0dbff] shadow-[0_0_8px_#d7bdec] z-20 pointer-events-none"
              />
            )}

            {/* Playhead Needle (#d7bdec muted lilac) */}
            <div
              onPointerDown={handleRulerPointerDown}
              style={{ left: `${currentTime * pxPerSec}px` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#d7bdec] z-30 cursor-ew-resize"
            >
              <div className="w-3 h-3 -ml-[5px] bg-[#d7bdec] rotate-45 -mt-1 shadow-[1px_1px_0px_#07050c]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
