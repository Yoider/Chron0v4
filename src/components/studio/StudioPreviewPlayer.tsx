"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Player, type PlayerRef } from "@remotion/player";
import {
  getCssFilterForClip,
  normalizeStudioComposition,
  studioCompositionSchema,
  type StudioClip,
  type StudioComposition,
  type StudioTemplateId,
} from "@/lib/studio/compositionTypes";
import {
  ReelComposition,
  STUDIO_TEMPLATES,
} from "@/remotion/ReelComposition";

interface TransformPatch {
  xPercent?: number;
  yPercent?: number;
  scale?: number;
  rotationDeg?: number;
  opacity?: number;
}

interface StudioPreviewPlayerProps {
  composition: StudioComposition;
  currentTime: number;
  isPlaying: boolean;
  totalDuration: number;
  viewMode: "preview" | "code";
  watermarkAssetId?: string | null;
  shareToken?: string | null;
  selectedClipId: string | null;
  onSelectClip: (clipId: string | null) => void;
  onTransformClip: (clipId: string, patch: TransformPatch) => void;
  onUpdateTextContent: (clipId: string, text: string) => void;
  onDuplicateClip?: (clipId: string) => void;
  onDeleteClip?: (clipId: string) => void;
  onDropAssetToStage?: (assetId: string, asOverlay: boolean) => void;
  onChangeTemplate?: (templateId: StudioTemplateId) => void;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onApplyCodeComposition: (next: StudioComposition) => void;
}

interface LiveTransformState {
  clipId: string;
  xPercent: number;
  yPercent: number;
  scale: number;
  rotationDeg: number;
}

function formatTimecode(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = clamped - mins * 60;
  const whole = Math.floor(rem);
  const centis = Math.floor((rem - whole) * 100);
  return `${String(mins).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(
    centis
  ).padStart(2, "0")}`;
}

function getDefaultCoords(clip: StudioClip): { x: number; y: number } {
  if (clip.trackId === "O1") {
    return { x: clip.xPercent ?? 78, y: clip.yPercent ?? 72 };
  }
  if (clip.trackId === "T1") {
    return { x: clip.xPercent ?? 50, y: clip.yPercent ?? 76 };
  }
  return { x: clip.xPercent ?? 50, y: clip.yPercent ?? 50 };
}

export const StudioPreviewPlayer: React.FC<StudioPreviewPlayerProps> = ({
  composition,
  currentTime,
  isPlaying,
  totalDuration,
  viewMode,
  watermarkAssetId,
  shareToken = null,
  selectedClipId,
  onSelectClip,
  onTransformClip,
  onUpdateTextContent,
  onDuplicateClip,
  onDeleteClip,
  onDropAssetToStage,
  onChangeTemplate,
  onTogglePlay,
  onSeek,
  onApplyCodeComposition,
}) => {
  const [previewEngine, setPreviewEngine] = useState<"remotion" | "canvas">(
    "remotion"
  );
  const remotionPlayerRef = useRef<PlayerRef | null>(null);
  const fps = composition.meta.fps || 30;
  const remotionDurationInFrames = Math.max(
    30,
    Math.round(Math.max(2, totalDuration) * fps)
  );
  const remotionInputProps = useMemo(
    () => ({
      composition,
      mediaBaseUrl: "",
      shareToken,
      watermarkAssetId: watermarkAssetId ?? null,
      isServerRender: false,
    }),
    [composition, shareToken, watermarkAssetId]
  );

  useEffect(() => {
    if (previewEngine !== "remotion") return;
    const player = remotionPlayerRef.current;
    if (!player) return;
    if (isPlaying) {
      player.play();
    } else {
      player.pause();
    }
  }, [isPlaying, previewEngine]);

  useEffect(() => {
    if (previewEngine !== "remotion") return;
    const player = remotionPlayerRef.current;
    if (!player) return;
    const targetFrame = Math.min(
      remotionDurationInFrames - 1,
      Math.max(0, Math.round(currentTime * fps))
    );
    const curFrame = player.getCurrentFrame();
    if (!isPlaying || Math.abs(curFrame - targetFrame) > 8) {
      player.seekTo(targetFrame);
    }
  }, [currentTime, fps, isPlaying, previewEngine, remotionDurationInFrames]);
  const mediaSrc = useCallback(
    (assetId: string, variant?: "lg") => {
      const params = new URLSearchParams();
      if (variant) params.set("thumb", variant);
      if (shareToken) params.set("shareToken", shareToken);
      const qs = params.toString();
      return qs ? `/api/media/${assetId}?${qs}` : `/api/media/${assetId}`;
    },
    [shareToken]
  );

  const videoElsRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const [codeText, setCodeText] = useState("");
  const [codeDirty, setCodeDirty] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [liveTransform, setLiveTransform] = useState<LiveTransformState | null>(
    null
  );
  const [snapCenterX, setSnapCenterX] = useState(false);
  const [snapCenterY, setSnapCenterY] = useState(false);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [inlineTextDraft, setInlineTextDraft] = useState("");
  const [stageDragActive, setStageDragActive] = useState(false);

  const v1Track = composition.tracks.find((t) => t.id === "V1");
  const o1Track = composition.tracks.find((t) => t.id === "O1");
  const t1Track = composition.tracks.find((t) => t.id === "T1");

  const sortedV1Clips: StudioClip[] = useMemo(() => {
    if (!v1Track || v1Track.muted) return [];
    return [...v1Track.clips]
      .filter((c) => Boolean(c.assetId))
      .sort((a, b) => a.startSec - b.startSec);
  }, [v1Track]);

  const activeBaseClip: StudioClip | null = useMemo(() => {
    return (
      sortedV1Clips.find(
        (c) =>
          currentTime >= c.startSec &&
          currentTime < c.startSec + c.durationSec
      ) ?? null
    );
  }, [sortedV1Clips, currentTime]);

  // Double/multi-buffer pool: active clip + next 2 upcoming clips + immediate previous clip (max 4)
  const bufferedV1Clips: StudioClip[] = useMemo(() => {
    if (sortedV1Clips.length === 0) return [];
    const pool = new Map<string, StudioClip>();

    if (activeBaseClip) {
      pool.set(activeBaseClip.id, activeBaseClip);
      const activeIdx = sortedV1Clips.findIndex(
        (c) => c.id === activeBaseClip.id
      );
      if (activeIdx > 0) {
        const prev = sortedV1Clips[activeIdx - 1];
        pool.set(prev.id, prev);
      }
      for (
        let i = activeIdx + 1;
        i < sortedV1Clips.length && pool.size < 4;
        i++
      ) {
        const upcoming = sortedV1Clips[i];
        pool.set(upcoming.id, upcoming);
      }
    } else {
      const nextUpcoming = sortedV1Clips.filter(
        (c) => c.startSec >= currentTime - 0.1
      );
      for (const c of nextUpcoming.slice(0, 3)) {
        pool.set(c.id, c);
      }
      if (pool.size === 0 && sortedV1Clips.length > 0) {
        const last = sortedV1Clips[sortedV1Clips.length - 1];
        pool.set(last.id, last);
      }
    }

    return Array.from(pool.values());
  }, [sortedV1Clips, activeBaseClip, currentTime]);

  const activeOverlays: StudioClip[] = useMemo(() => {
    if (!o1Track || o1Track.muted) return [];
    return o1Track.clips.filter(
      (c) =>
        currentTime >= c.startSec && currentTime < c.startSec + c.durationSec
    );
  }, [o1Track, currentTime]);

  const activeTexts: StudioClip[] = useMemo(() => {
    if (!t1Track || t1Track.muted) return [];
    return t1Track.clips.filter(
      (c) =>
        currentTime >= c.startSec && currentTime < c.startSec + c.durationSec
    );
  }, [t1Track, currentTime]);

  const selectedStageClip: StudioClip | null = useMemo(() => {
    if (!selectedClipId) return null;
    if (activeBaseClip?.id === selectedClipId) return activeBaseClip;
    const ov = activeOverlays.find((c) => c.id === selectedClipId);
    if (ov) return ov;
    const txt = activeTexts.find((c) => c.id === selectedClipId);
    if (txt) return txt;
    return null;
  }, [selectedClipId, activeBaseClip, activeOverlays, activeTexts]);

  // Pre-decode upcoming lg image thumbnails in browser cache to prevent cut flicker
  useEffect(() => {
    const upcomingV1Images = sortedV1Clips
      .filter(
        (c) =>
          c.kind === "image" &&
          c.assetId &&
          c.startSec + c.durationSec >= currentTime
      )
      .slice(0, 3);
    const upcomingO1Images = (o1Track?.muted ? [] : o1Track?.clips ?? [])
      .filter(
        (c) =>
          c.kind === "image" &&
          c.assetId &&
          c.startSec + c.durationSec >= currentTime
      )
      .slice(0, 2);

    for (const c of [...upcomingV1Images, ...upcomingO1Images]) {
      if (!c.assetId) continue;
      const pre = new window.Image();
      pre.src = mediaSrc(c.assetId, "lg");
    }
  }, [sortedV1Clips, o1Track, currentTime, mediaSrc]);

  // Sync active + preloaded <video> elements with Anti-Seek-Loop protection
  useEffect(() => {
    const activeId = activeBaseClip?.id ?? null;

    for (const clip of bufferedV1Clips) {
      if (clip.kind !== "video") continue;
      const vid = videoElsRef.current.get(clip.id);
      if (!vid) continue;

      if (clip.id !== activeId) {
        if (!vid.paused) vid.pause();
        vid.muted = true;
        const preTarget = Math.max(0, clip.trimStartSec);
        if (
          vid.readyState >= 1 &&
          !vid.seeking &&
          Math.abs(vid.currentTime - preTarget) > 0.15
        ) {
          try {
            vid.currentTime = preTarget;
          } catch {
            // ignore seek before metadata
          }
        }
        continue;
      }

      const targetClipSec = Math.max(
        0,
        clip.trimStartSec + (currentTime - clip.startSec) * clip.speed
      );

      vid.playbackRate = clip.speed;
      vid.volume = clip.volume;
      vid.muted = Boolean(v1Track?.muted) || clip.volume === 0;

      const seekTolerance = isPlaying ? 0.6 : 0.06;
      if (
        vid.readyState >= 2 &&
        !vid.seeking &&
        Math.abs(vid.currentTime - targetClipSec) > seekTolerance
      ) {
        try {
          vid.currentTime = targetClipSec;
        } catch {
          // ignore seek before ready
        }
      }

      if (isPlaying && vid.paused && vid.readyState >= 2) {
        void vid.play().catch(() => {});
      } else if (!isPlaying && !vid.paused) {
        vid.pause();
      }
    }
  }, [bufferedV1Clips, activeBaseClip, v1Track?.muted, currentTime, isPlaying]);

  const formattedComposition = useMemo(
    () => JSON.stringify(composition, null, 2),
    [composition]
  );

  const displayedCode = codeDirty ? codeText : formattedComposition;

  const handleApplyCode = () => {
    try {
      const parsed = JSON.parse(displayedCode);
      const result = studioCompositionSchema.safeParse(parsed);
      if (!result.success) {
        setCodeError(
          result.error.issues[0]?.message ?? "Estructura JSON inválida"
        );
        return;
      }
      setCodeError(null);
      setCodeDirty(false);
      onApplyCodeComposition(normalizeStudioComposition(result.data));
    } catch (err) {
      setCodeError(
        err instanceof Error ? err.message : "Error de sintaxis JSON"
      );
    }
  };

  const getEffectiveTransform = (clip: StudioClip) => {
    if (liveTransform && liveTransform.clipId === clip.id) {
      return {
        xPercent: liveTransform.xPercent,
        yPercent: liveTransform.yPercent,
        scale: liveTransform.scale,
        rotationDeg: liveTransform.rotationDeg,
      };
    }
    const defs = getDefaultCoords(clip);
    return {
      xPercent: defs.x,
      yPercent: defs.y,
      scale: clip.scale ?? 1,
      rotationDeg: clip.rotationDeg ?? 0,
    };
  };

  const startStageTransform = (
    e: React.PointerEvent,
    clip: StudioClip,
    mode: "move" | "scale" | "rotate"
  ) => {
    if (e.button !== 0 || editingTextId === clip.id) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectClip(clip.id);

    const stage = e.currentTarget.closest("[data-studio-stage]") as HTMLElement | null;
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    const initial = getEffectiveTransform(clip);
    const startX = e.clientX;
    const startY = e.clientY;
    const elemCenterX = stageRect.left + (initial.xPercent / 100) * stageRect.width;
    const elemCenterY = stageRect.top + (initial.yPercent / 100) * stageRect.height;
    const startDist = Math.max(
      14,
      Math.hypot(startX - elemCenterX, startY - elemCenterY)
    );

    let latest: LiveTransformState = {
      clipId: clip.id,
      ...initial,
    };
    setLiveTransform(latest);

    const onMove = (ev: PointerEvent) => {
      if (mode === "move") {
        const dxPct = ((ev.clientX - startX) / stageRect.width) * 100;
        const dyPct = ((ev.clientY - startY) / stageRect.height) * 100;
        let nextX = Math.min(150, Math.max(-50, initial.xPercent + dxPct));
        let nextY = Math.min(150, Math.max(-50, initial.yPercent + dyPct));

        let hitX = false;
        let hitY = false;
        if (!ev.altKey) {
          if (Math.abs(nextX - 50) <= 2.4) {
            nextX = 50;
            hitX = true;
          }
          if (Math.abs(nextY - 50) <= 2.4) {
            nextY = 50;
            hitY = true;
          }
        }
        setSnapCenterX(hitX);
        setSnapCenterY(hitY);

        latest = {
          clipId: clip.id,
          xPercent: Math.round(nextX * 10) / 10,
          yPercent: Math.round(nextY * 10) / 10,
          scale: initial.scale,
          rotationDeg: initial.rotationDeg,
        };
        setLiveTransform(latest);
      } else if (mode === "scale") {
        const curDist = Math.max(
          8,
          Math.hypot(ev.clientX - elemCenterX, ev.clientY - elemCenterY)
        );
        const ratio = curDist / startDist;
        const nextScale = Math.min(
          3.5,
          Math.max(0.15, Math.round(initial.scale * ratio * 100) / 100)
        );
        latest = {
          clipId: clip.id,
          xPercent: initial.xPercent,
          yPercent: initial.yPercent,
          scale: nextScale,
          rotationDeg: initial.rotationDeg,
        };
        setLiveTransform(latest);
      } else {
        const rad = Math.atan2(
          ev.clientY - elemCenterY,
          ev.clientX - elemCenterX
        );
        let deg = Math.round((rad * 180) / Math.PI + 90);
        if (deg > 180) deg -= 360;
        if (deg < -180) deg += 360;
        if (!ev.altKey) {
          for (const snapAngle of [0, 90, -90, 180, -180]) {
            if (Math.abs(deg - snapAngle) <= 4) {
              deg = snapAngle;
              break;
            }
          }
        }
        latest = {
          clipId: clip.id,
          xPercent: initial.xPercent,
          yPercent: initial.yPercent,
          scale: initial.scale,
          rotationDeg: deg,
        };
        setLiveTransform(latest);
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setLiveTransform(null);
      setSnapCenterX(false);
      setSnapCenterY(false);

      if (
        latest.xPercent !== initial.xPercent ||
        latest.yPercent !== initial.yPercent ||
        latest.scale !== initial.scale ||
        latest.rotationDeg !== initial.rotationDeg
      ) {
        onTransformClip(clip.id, {
          xPercent: latest.xPercent,
          yPercent: latest.yPercent,
          scale: latest.scale,
          rotationDeg: latest.rotationDeg,
        });
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const renderSelectionChrome = (clip: StudioClip, compactHandles = false) => {
    const cornerSize = compactHandles ? "w-2.5 h-2.5" : "w-3 h-3";
    return (
      <>
        <div
          onPointerDown={(e) => startStageTransform(e, clip, "scale")}
          className={`absolute -top-1.5 -left-1.5 ${cornerSize} bg-[#f0dbff] border border-[#1b082d] rounded-[2px] cursor-nwse-resize z-30`}
        />
        <div
          onPointerDown={(e) => startStageTransform(e, clip, "scale")}
          className={`absolute -top-1.5 -right-1.5 ${cornerSize} bg-[#f0dbff] border border-[#1b082d] rounded-[2px] cursor-nesw-resize z-30`}
        />
        <div
          onPointerDown={(e) => startStageTransform(e, clip, "scale")}
          className={`absolute -bottom-1.5 -left-1.5 ${cornerSize} bg-[#f0dbff] border border-[#1b082d] rounded-[2px] cursor-nesw-resize z-30`}
        />
        <div
          onPointerDown={(e) => startStageTransform(e, clip, "scale")}
          className={`absolute -bottom-1.5 -right-1.5 ${cornerSize} bg-[#f0dbff] border border-[#1b082d] rounded-[2px] cursor-nwse-resize z-30`}
        />
        {/* Rotation stem handle */}
        <div
          title="Girar elemento"
          onPointerDown={(e) => startStageTransform(e, clip, "rotate")}
          className="absolute -top-6 left-1/2 -translate-x-1/2 flex flex-col items-center cursor-grab active:cursor-grabbing z-30"
        >
          <span className="w-3 h-3 rounded-full bg-[#d7bdec] border border-[#1b082d] shadow flex items-center justify-center">
            <span className="w-1 h-1 rounded-full bg-[#1b082d]" />
          </span>
          <span className="w-0.5 h-2.5 bg-[#d7bdec]" />
        </div>
      </>
    );
  };

  const aspectBoxClass =
    composition.meta.aspectRatio === "16:9"
      ? "aspect-video w-full max-w-[540px]"
      : composition.meta.aspectRatio === "1:1"
        ? "aspect-square h-[300px] sm:h-[340px]"
        : "aspect-[9/16] h-[320px] sm:h-[360px]";

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#07050c] overflow-hidden">
      {viewMode === "code" ? (
        <div className="flex-1 min-h-0 flex flex-col p-3 gap-2.5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1d1a23] border border-[#4a454d] rounded-[8px] px-3 py-1.5">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] text-[#d7bdec]">
                code
              </span>
              <span className="stitch-headline-sm text-[#e7e0ec] uppercase">
                Composición Declarativa (JSON en vivo)
              </span>
              {codeDirty && (
                <span className="px-2 py-0.5 rounded-[4px] bg-[#161109] border border-[#71685c] stitch-label-micro text-[#d1c5b6]">
                  SIN APLICAR
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCodeText(formattedComposition);
                  setCodeDirty(false);
                  setCodeError(null);
                }}
                className="px-2.5 py-1 rounded-[5px] bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] hover:text-[#e7e0ec] stitch-data-mono cursor-pointer"
              >
                Restaurar
              </button>
              <button
                type="button"
                onClick={handleApplyCode}
                className="px-3 py-1 rounded-[5px] bg-[#d7bdec] text-[#3b284e] stitch-headline-sm uppercase shadow-[2px_2px_0px_#07050c] hover:brightness-110 cursor-pointer"
              >
                Aplicar código
              </button>
            </div>
          </div>

          {codeError && (
            <div className="px-3 py-1.5 rounded-[6px] bg-[#93000a]/30 border border-[#ffb4ab]/50 text-[#ffb4ab] stitch-data-mono">
              {codeError}
            </div>
          )}

          <textarea
            value={displayedCode}
            onChange={(e) => {
              setCodeText(e.target.value);
              setCodeDirty(true);
            }}
            spellCheck={false}
            className="flex-1 min-h-0 w-full bg-[#100d15] text-[#e7e0ec] stitch-data-mono leading-relaxed p-3 rounded-[8px] border border-[#4a454d] focus:border-[#d7bdec] outline-none resize-none"
          />
        </div>
      ) : (
        <div
          onClick={() => onSelectClip(null)}
          className="flex-1 min-h-0 flex flex-col items-center justify-center p-2.5 gap-2 overflow-hidden relative"
        >
          {/* Viral Template Bar + Remotion/Canvas Engine Switcher */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-center gap-1.5 flex-wrap z-20 max-w-full"
          >
            <div className="flex items-center gap-1 bg-[#1d1a23] border border-[#4a454d] rounded-[6px] p-0.5">
              {STUDIO_TEMPLATES.map((tpl) => {
                const active =
                  (composition.meta.templateId ?? "gastro-fast") === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    title={tpl.shortDesc}
                    onClick={() => onChangeTemplate?.(tpl.id)}
                    className={`px-2 py-0.5 rounded-[4px] stitch-label-micro uppercase transition-colors cursor-pointer flex items-center gap-1 ${
                      active
                        ? "bg-[#1b082d] text-[#d7bdec] border border-[#d7bdec]/55"
                        : "text-[#ccc4ce] hover:text-[#e7e0ec]"
                    }`}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: tpl.accent }}
                    />
                    <span>{tpl.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center bg-[#1d1a23] border border-[#4a454d] rounded-[6px] p-0.5">
              <button
                type="button"
                onClick={() => setPreviewEngine("remotion")}
                title="Motor Remotion: transiciones, Ken Burns y subtítulos animados 100% idénticos al MP4 final"
                className={`px-2 py-0.5 rounded-[4px] stitch-label-micro uppercase cursor-pointer ${
                  previewEngine === "remotion"
                    ? "bg-[#142029] text-[#7dd3fc] border border-[#38bdf8]/50"
                    : "text-[#9c8bb8] hover:text-[#e7e0ec]"
                }`}
              >
                Remotion HD
              </button>
              <button
                type="button"
                onClick={() => setPreviewEngine("canvas")}
                title="Editor interactivo para arrastrar, rotar o escalar capas manualmente"
                className={`px-2 py-0.5 rounded-[4px] stitch-label-micro uppercase cursor-pointer ${
                  previewEngine === "canvas"
                    ? "bg-[#1b082d] text-[#d7bdec] border border-[#d7bdec]/50"
                    : "text-[#9c8bb8] hover:text-[#e7e0ec]"
                }`}
              >
                Canvas
              </button>
            </div>
          </div>

          {/* Floating Canvas Quick Transform Bar when an element is selected in Canvas mode */}
          {previewEngine === "canvas" && selectedStageClip && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[#1d1a23] border border-[#d7bdec]/45 shadow-lg z-20 flex-wrap justify-center"
            >
              <span className="stitch-label-micro uppercase text-[#d7bdec] max-w-[120px] truncate">
                {selectedStageClip.label}
              </span>
              <span className="stitch-label-micro text-[#9c8bb8]">
                {Math.round((getEffectiveTransform(selectedStageClip).scale ?? 1) * 100)}% ·{" "}
                {getEffectiveTransform(selectedStageClip).rotationDeg}°
              </span>
              <button
                type="button"
                onClick={() =>
                  onTransformClip(selectedStageClip.id, {
                    xPercent: 50,
                    yPercent: 50,
                  })
                }
                className="px-1.5 py-0.5 rounded bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] stitch-label-micro text-[#e7e0ec] cursor-pointer"
              >
                Centrar
              </button>
              <button
                type="button"
                onClick={() =>
                  onTransformClip(selectedStageClip.id, {
                    xPercent: 50,
                    yPercent:
                      selectedStageClip.trackId === "T1"
                        ? 76
                        : selectedStageClip.trackId === "O1"
                          ? 72
                          : 50,
                    scale: 1,
                    rotationDeg: 0,
                    opacity: 1,
                  })
                }
                className="px-1.5 py-0.5 rounded bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] stitch-label-micro text-[#ccc4ce] cursor-pointer"
              >
                Reset
              </button>
              {onDuplicateClip && (
                <button
                  type="button"
                  onClick={() => onDuplicateClip(selectedStageClip.id)}
                  className="px-1.5 py-0.5 rounded bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] stitch-label-micro text-[#d2c1d6] cursor-pointer"
                >
                  Duplicar
                </button>
              )}
              {onDeleteClip && (
                <button
                  type="button"
                  onClick={() => onDeleteClip(selectedStageClip.id)}
                  className="px-1.5 py-0.5 rounded bg-[#93000a]/30 hover:bg-[#93000a]/50 border border-[#ffb4ab]/40 stitch-label-micro text-[#ffb4ab] cursor-pointer"
                >
                  Borrar
                </button>
              )}
            </div>
          )}

          {/* Aspect Ratio Interactive Canvas Stage */}
          <div
            data-studio-stage="true"
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes("text/chron0v4-asset")) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              setStageDragActive(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setStageDragActive(false);
              }
            }}
            onDrop={(e) => {
              const assetId = e.dataTransfer.getData("text/chron0v4-asset");
              if (!assetId) return;
              e.preventDefault();
              e.stopPropagation();
              setStageDragActive(false);
              onDropAssetToStage?.(assetId, e.shiftKey);
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectClip(activeBaseClip?.id ?? null);
            }}
            className={`${aspectBoxClass} relative rounded-[10px] bg-[#100d15] border shadow-[0_0_40px_rgba(27,8,45,0.45)] overflow-hidden flex items-center justify-center transition-colors ${
              stageDragActive
                ? "border-[#d7bdec] ring-2 ring-[#d7bdec]/65"
                : "border-[#4a454d]"
            }`}
          >
            {stageDragActive && (
              <div className="absolute inset-0 z-50 bg-[#1b082d]/80 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5 pointer-events-none p-4 text-center">
                <span className="material-symbols-outlined text-[28px] text-[#d7bdec]">
                  add_to_queue
                </span>
                <span className="stitch-label-micro uppercase text-[#e7e0ec]">
                  Soltar para añadir a V1 (Shift = Capa O1)
                </span>
              </div>
            )}
            {/* Remotion HD Frame-Accurate Preview (100% identical to MP4 export) */}
            {previewEngine === "remotion" ? (
              <div className="w-full h-full relative">
                <Player
                  ref={remotionPlayerRef}
                  component={ReelComposition}
                  inputProps={remotionInputProps}
                  durationInFrames={remotionDurationInFrames}
                  fps={fps}
                  compositionWidth={composition.meta.width || 1080}
                  compositionHeight={composition.meta.height || 1920}
                  style={{ width: "100%", height: "100%" }}
                  loop={false}
                  controls={false}
                  acknowledgeRemotionLicense
                />
              </div>
            ) : (
              <>
            {/* Base Clips V1 Pool (Active + Preloaded Next/Prev Double Buffer) */}
            {bufferedV1Clips.map((clip) => {
              if (!clip.assetId) return null;
              const isActive = activeBaseClip?.id === clip.id;
              const tr = getEffectiveTransform(clip);
              const isSelected = isActive && selectedClipId === clip.id;

              let effOpacity = isActive ? (clip.opacity ?? 1) : 0;
              let effScale = tr.scale;
              let txPct = 0;

              if (isActive) {
                const transDur = Math.min(0.45, clip.durationSec / 2.5);
                const elapsed = Math.max(0, currentTime - clip.startSec);
                const remaining = Math.max(
                  0,
                  clip.startSec + clip.durationSec - currentTime
                );

                if (clip.transitionIn !== "none" && elapsed < transDur) {
                  const p = Math.max(0, Math.min(1, elapsed / transDur));
                  if (clip.transitionIn === "fade") {
                    effOpacity *= p;
                  } else if (clip.transitionIn === "zoom") {
                    effOpacity *= 0.35 + 0.65 * p;
                    effScale *= 1 + (1 - p) * 0.16;
                  } else if (clip.transitionIn === "slide") {
                    effOpacity *= 0.4 + 0.6 * p;
                    txPct += (1 - p) * 14;
                  }
                }

                if (clip.transitionOut !== "none" && remaining < transDur) {
                  const p = Math.max(0, Math.min(1, remaining / transDur));
                  if (clip.transitionOut === "fade") {
                    effOpacity *= p;
                  } else if (clip.transitionOut === "zoom") {
                    effOpacity *= 0.35 + 0.65 * p;
                    effScale *= 1 + (1 - p) * 0.12;
                  } else if (clip.transitionOut === "slide") {
                    effOpacity *= 0.4 + 0.6 * p;
                    txPct -= (1 - p) * 14;
                  }
                }
              }

              return (
                <div
                  key={clip.id}
                  aria-hidden={!isActive}
                  onPointerDown={
                    isActive
                      ? (e) => startStageTransform(e, clip, "move")
                      : undefined
                  }
                  onClick={
                    isActive
                      ? (e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id);
                        }
                      : undefined
                  }
                  style={{
                    left: `${tr.xPercent}%`,
                    top: `${tr.yPercent}%`,
                    transform: `translate(calc(-50% + ${txPct.toFixed(1)}%), -50%) scale(${effScale.toFixed(3)}) rotate(${tr.rotationDeg}deg)`,
                    opacity: effOpacity,
                    zIndex: isActive ? 2 : 1,
                  }}
                  className={`absolute w-full h-full ${
                    isActive ? "cursor-move" : "pointer-events-none"
                  } ${isSelected ? "ring-2 ring-inset ring-[#d7bdec]/80" : ""}`}
                >
                  {clip.kind === "video" ? (
                    <video
                      ref={(el) => {
                        if (el) videoElsRef.current.set(clip.id, el);
                        else videoElsRef.current.delete(clip.id);
                      }}
                      src={mediaSrc(clip.assetId)}
                      poster={mediaSrc(clip.assetId, "lg")}
                      preload="auto"
                      playsInline
                      muted={
                        !isActive ||
                        Boolean(v1Track?.muted) ||
                        clip.volume === 0
                      }
                      onLoadedMetadata={(e) => {
                        const vid = e.currentTarget;
                        const targetSec = isActive
                          ? Math.max(
                              0,
                              clip.trimStartSec +
                                (currentTime - clip.startSec) * clip.speed
                            )
                          : Math.max(0, clip.trimStartSec);
                        if (Math.abs(vid.currentTime - targetSec) > 0.1) {
                          try {
                            vid.currentTime = targetSec;
                          } catch {
                            // ignore
                          }
                        }
                      }}
                      onCanPlay={(e) => {
                        if (!isActive || !isPlaying) return;
                        const vid = e.currentTarget;
                        if (vid.paused) {
                          void vid.play().catch(() => {});
                        }
                      }}
                      style={{ filter: getCssFilterForClip(clip) }}
                      className="w-full h-full object-cover pointer-events-none"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mediaSrc(clip.assetId, "lg")}
                      alt={clip.label}
                      draggable={false}
                      loading="eager"
                      decoding="sync"
                      style={{ filter: getCssFilterForClip(clip) }}
                      className="w-full h-full object-cover pointer-events-none"
                    />
                  )}
                  {isSelected && (
                    <div className="absolute inset-2 pointer-events-auto border border-dashed border-[#d7bdec]/70">
                      {renderSelectionChrome(clip, true)}
                    </div>
                  )}
                </div>
              );
            })}

            {(!activeBaseClip || !activeBaseClip.assetId) && (
              <div className="relative z-10 flex flex-col items-center gap-2 text-center px-4">
                <span className="material-symbols-outlined text-[32px] text-[#d2c1d6]/60">
                  movie
                </span>
                <span className="stitch-data-mono text-[#ccc4ce]">
                  {v1Track?.clips.length
                    ? "Playhead fuera de clips en V1"
                    : "Añade fotos o vídeos desde Medios →"}
                </span>
              </div>
            )}

            {/* Overlay Image Layers (O1) — Draggable / Scalable / Rotatable */}
            {activeOverlays.map((ov) => {
              if (!ov.assetId) return null;
              const tr = getEffectiveTransform(ov);
              const isSelected = selectedClipId === ov.id;
              return (
                <div
                  key={ov.id}
                  onPointerDown={(e) => startStageTransform(e, ov, "move")}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectClip(ov.id);
                  }}
                  style={{
                    left: `${tr.xPercent}%`,
                    top: `${tr.yPercent}%`,
                    transform: `translate(-50%, -50%) scale(${tr.scale}) rotate(${tr.rotationDeg}deg)`,
                    opacity: ov.opacity ?? 1,
                  }}
                  className={`absolute w-24 h-24 cursor-move z-10 ${
                    isSelected
                      ? "ring-2 ring-[#f0dbff] shadow-[0_0_16px_rgba(215,189,236,0.45)]"
                      : ""
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={mediaSrc(ov.assetId, "lg")}
                    alt={ov.label}
                    draggable={false}
                    style={{ filter: getCssFilterForClip(ov) }}
                    className="w-full h-full object-cover rounded-[6px] border border-[#d7bdec]/50 shadow-lg pointer-events-none"
                  />
                  {isSelected && renderSelectionChrome(ov)}
                </div>
              );
            })}

            {/* Watermark if configured */}
            {watermarkAssetId && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={mediaSrc(watermarkAssetId, "lg")}
                alt="Watermark"
                className="absolute top-3 right-3 w-10 h-10 object-contain opacity-75 pointer-events-none z-10"
              />
            )}

            {/* Subtitle / Text Overlays (T1) — Draggable / Scalable / Rotatable / Double-click Inline Edit */}
            {activeTexts.map((txt) => {
              const tr = getEffectiveTransform(txt);
              const isSelected = selectedClipId === txt.id;
              const isEditing = editingTextId === txt.id;
              const bgRaw = (txt.textBg ?? "#1b082d").trim().toLowerCase();
              const isTransparentBg =
                bgRaw === "transparent" || bgRaw === "none" || bgRaw === "";
              const strokeW = txt.textStrokeWidth ?? 0;
              const strokeC = txt.textStrokeColor || "#000000";
              const previewFontPx = Math.max(
                12,
                Math.min(34, Math.round((txt.fontSize ?? 34) * 0.48))
              );
              const outlineShadow =
                strokeW > 0
                  ? [
                      `${strokeW}px 0 0 ${strokeC}`,
                      `-${strokeW}px 0 0 ${strokeC}`,
                      `0 ${strokeW}px 0 ${strokeC}`,
                      `0 -${strokeW}px 0 ${strokeC}`,
                      `${strokeW}px ${strokeW}px 0 ${strokeC}`,
                      `-${strokeW}px -${strokeW}px 0 ${strokeC}`,
                      `${strokeW}px -${strokeW}px 0 ${strokeC}`,
                      `-${strokeW}px ${strokeW}px 0 ${strokeC}`,
                      `0 2px 6px rgba(0,0,0,0.85)`,
                    ].join(", ")
                  : isTransparentBg
                    ? "0 2px 6px rgba(0,0,0,0.9)"
                    : undefined;

              return (
                <div
                  key={txt.id}
                  onPointerDown={(e) => startStageTransform(e, txt, "move")}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectClip(txt.id);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingTextId(txt.id);
                    setInlineTextDraft(txt.textContent || txt.label);
                  }}
                  style={{
                    left: `${tr.xPercent}%`,
                    top: `${tr.yPercent}%`,
                    transform: `translate(-50%, -50%) scale(${tr.scale}) rotate(${tr.rotationDeg}deg)`,
                    backgroundColor: isTransparentBg
                      ? "transparent"
                      : txt.textBg || "#1b082d",
                    color: txt.textColor || "#d7bdec",
                    fontFamily: composition.brandStyle.fontFamily,
                    fontSize: `${previewFontPx}px`,
                    opacity: txt.opacity ?? 1,
                    ...(strokeW > 0
                      ? {
                          WebkitTextStroke: `${Math.max(1, strokeW * 0.65)}px ${strokeC}`,
                          paintOrder: "stroke fill",
                        }
                      : {}),
                    ...(outlineShadow ? { textShadow: outlineShadow } : {}),
                  }}
                  title="Arrastra para mover · Doble clic para editar texto"
                  className={`absolute max-w-[88%] px-3 py-1.5 rounded-[6px] text-center font-bold leading-snug cursor-move z-20 ${
                    isTransparentBg
                      ? isSelected
                        ? "border border-dashed border-[#f0dbff] ring-1 ring-[#d7bdec]"
                        : "border border-transparent"
                      : isSelected
                        ? "border border-[#f0dbff] ring-2 ring-[#d7bdec] shadow-[2px_2px_0px_#07050c]"
                        : "border border-[#d7bdec]/40 shadow-[2px_2px_0px_#07050c]"
                  }`}
                >
                  {isEditing ? (
                    <input
                      autoFocus
                      type="text"
                      value={inlineTextDraft}
                      onChange={(e) => setInlineTextDraft(e.target.value)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          setEditingTextId(null);
                          if (inlineTextDraft.trim()) {
                            onUpdateTextContent(txt.id, inlineTextDraft);
                          }
                        } else if (e.key === "Escape") {
                          setEditingTextId(null);
                        }
                      }}
                      onBlur={() => {
                        setEditingTextId(null);
                        if (inlineTextDraft.trim()) {
                          onUpdateTextContent(txt.id, inlineTextDraft);
                        }
                      }}
                      className="bg-[#07050c]/80 text-white px-2 py-0.5 rounded border border-[#d7bdec] outline-none text-center min-w-[120px]"
                    />
                  ) : (
                    <span>{txt.textContent || txt.label}</span>
                  )}
                  {isSelected && !isEditing && renderSelectionChrome(txt, true)}
                </div>
              );
            })}
              </>
            )}

            {/* Magnetic Center Alignment Guides */}
            {snapCenterX && (
              <div className="absolute inset-y-0 left-1/2 w-px bg-[#f0dbff]/80 shadow-[0_0_6px_#d7bdec] pointer-events-none z-30" />
            )}
            {snapCenterY && (
              <div className="absolute inset-x-0 top-1/2 h-px bg-[#f0dbff]/80 shadow-[0_0_6px_#d7bdec] pointer-events-none z-30" />
            )}

            <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-[4px] bg-[#07050c]/80 border border-[#4a454d] stitch-data-mono text-[10px] text-[#d2c1d6] pointer-events-none z-20">
              {composition.meta.aspectRatio} · {composition.meta.fps}FPS
            </span>
          </div>

          {/* Transport Bar */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-2.5 px-3 py-1.5 rounded-[8px] bg-[#1d1a23] border border-[#4a454d] shadow-[2px_2px_0px_#040208]"
          >
            <button
              type="button"
              onClick={() => onSeek(0)}
              title="Ir al inicio"
              className="p-1 rounded-[4px] bg-[#211e27] hover:bg-[#2c2832] text-[#ccc4ce] hover:text-[#e7e0ec] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">
                skip_previous
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSeek(Math.max(0, currentTime - 0.5))}
              title="-0.5s"
              className="p-1 rounded-[4px] bg-[#211e27] hover:bg-[#2c2832] text-[#ccc4ce] hover:text-[#e7e0ec] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">
                fast_rewind
              </span>
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? "Pausar" : "Reproducir"}
              className="w-8 h-8 rounded-[6px] bg-[#d7bdec] text-[#3b284e] hover:brightness-110 flex items-center justify-center shadow-[2px_2px_0px_#07050c] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px] ms-fill">
                {isPlaying ? "pause" : "play_arrow"}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onSeek(Math.min(totalDuration, currentTime + 0.5))
              }
              title="+0.5s"
              className="p-1 rounded-[4px] bg-[#211e27] hover:bg-[#2c2832] text-[#ccc4ce] hover:text-[#e7e0ec] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">
                fast_forward
              </span>
            </button>

            <span className="stitch-data-mono text-[#e7e0ec] px-1.5 tabular-nums">
              {formatTimecode(currentTime)}{" "}
              <span className="text-[#9c8bb8]">
                / {formatTimecode(totalDuration)}
              </span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
