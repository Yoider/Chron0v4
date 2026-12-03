"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  getCssFilterForClip,
  studioCompositionSchema,
  type StudioClip,
  type StudioComposition,
} from "@/lib/studio/compositionTypes";

interface StudioPreviewPlayerProps {
  composition: StudioComposition;
  currentTime: number;
  isPlaying: boolean;
  totalDuration: number;
  viewMode: "preview" | "code";
  watermarkAssetId?: string | null;
  shareToken?: string | null;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onApplyCodeComposition: (next: StudioComposition) => void;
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

export const StudioPreviewPlayer: React.FC<StudioPreviewPlayerProps> = ({
  composition,
  currentTime,
  isPlaying,
  totalDuration,
  viewMode,
  watermarkAssetId,
  shareToken = null,
  onTogglePlay,
  onSeek,
  onApplyCodeComposition,
}) => {
  const mediaSrc = (assetId: string, variant?: "lg") => {
    const params = new URLSearchParams();
    if (variant) params.set("thumb", variant);
    if (shareToken) params.set("shareToken", shareToken);
    const qs = params.toString();
    return qs ? `/api/media/${assetId}?${qs}` : `/api/media/${assetId}`;
  };
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [codeText, setCodeText] = useState("");
  const [codeDirty, setCodeDirty] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const v1Track = composition.tracks.find((t) => t.id === "V1");
  const o1Track = composition.tracks.find((t) => t.id === "O1");
  const t1Track = composition.tracks.find((t) => t.id === "T1");

  const activeBaseClip: StudioClip | null = useMemo(() => {
    if (!v1Track || v1Track.muted) return null;
    return (
      v1Track.clips.find(
        (c) =>
          currentTime >= c.startSec &&
          currentTime < c.startSec + c.durationSec
      ) ?? null
    );
  }, [v1Track, currentTime]);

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

  // Keep HTML5 <video> element synchronized with playhead & clip trim/speed
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !activeBaseClip || activeBaseClip.kind !== "video") return;

    const targetClipSec =
      activeBaseClip.trimStartSec +
      (currentTime - activeBaseClip.startSec) * activeBaseClip.speed;

    if (Math.abs(vid.currentTime - targetClipSec) > 0.35) {
      try {
        vid.currentTime = Math.max(0, targetClipSec);
      } catch {
        // ignore seek before metadata loaded
      }
    }
    vid.playbackRate = activeBaseClip.speed;
    vid.volume = activeBaseClip.volume;

    if (isPlaying && vid.paused) {
      void vid.play().catch(() => {});
    } else if (!isPlaying && !vid.paused) {
      vid.pause();
    }
  }, [activeBaseClip, currentTime, isPlaying]);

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
      onApplyCodeComposition(result.data);
    } catch (err) {
      setCodeError(
        err instanceof Error ? err.message : "Error de sintaxis JSON"
      );
    }
  };

  const aspectBoxClass =
    composition.meta.aspectRatio === "16:9"
      ? "aspect-video w-full max-w-[540px]"
      : composition.meta.aspectRatio === "1:1"
        ? "aspect-square h-[320px] sm:h-[360px]"
        : "aspect-[9/16] h-[340px] sm:h-[380px]";

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#07050c] overflow-hidden">
      {viewMode === "code" ? (
        <div className="flex-1 min-h-0 flex flex-col p-4 gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1d1a23] border border-[#4a454d] rounded-[8px] px-4 py-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-[#d7bdec]">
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
                className="px-3 py-1 rounded-[6px] bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] hover:text-[#e7e0ec] stitch-data-mono text-[12px] cursor-pointer"
              >
                Restaurar
              </button>
              <button
                type="button"
                onClick={handleApplyCode}
                className="px-4 py-1.5 rounded-[6px] bg-[#d7bdec] text-[#3b284e] stitch-headline-sm uppercase shadow-[2px_2px_0px_#07050c] hover:brightness-110 cursor-pointer"
              >
                Aplicar código
              </button>
            </div>
          </div>

          {codeError && (
            <div className="px-3 py-2 rounded-[6px] bg-[#93000a]/30 border border-[#ffb4ab]/50 text-[#ffb4ab] stitch-data-mono text-[12px]">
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
            className="flex-1 min-h-0 w-full bg-[#100d15] text-[#e7e0ec] stitch-data-mono text-[12px] leading-relaxed p-4 rounded-[8px] border border-[#4a454d] focus:border-[#d7bdec] outline-none resize-none"
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-4 gap-3 overflow-hidden relative">
          {/* Aspect Ratio Stage */}
          <div
            className={`${aspectBoxClass} relative rounded-[10px] bg-[#100d15] border border-[#4a454d] shadow-[0_0_40px_rgba(27,8,45,0.45)] overflow-hidden flex items-center justify-center`}
          >
            {activeBaseClip && activeBaseClip.assetId ? (
              activeBaseClip.kind === "video" ? (
                <video
                  ref={videoRef}
                  key={activeBaseClip.assetId}
                  src={mediaSrc(activeBaseClip.assetId)}
                  playsInline
                  muted={v1Track?.muted || activeBaseClip.volume === 0}
                  style={{ filter: getCssFilterForClip(activeBaseClip) }}
                  className="w-full h-full object-cover"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={mediaSrc(activeBaseClip.assetId, "lg")}
                  alt={activeBaseClip.label}
                  style={{ filter: getCssFilterForClip(activeBaseClip) }}
                  className="w-full h-full object-cover"
                />
              )
            ) : (
              <div className="flex flex-col items-center gap-2 text-center px-4">
                <span className="material-symbols-outlined text-[34px] text-[#d2c1d6]/60">
                  movie
                </span>
                <span className="stitch-data-mono text-[12px] text-[#ccc4ce]">
                  {v1Track?.clips.length
                    ? "Playhead fuera de clips en V1"
                    : "Añade fotos o vídeos desde Medios →"}
                </span>
              </div>
            )}

            {/* Overlay Image Layers (O1) */}
            {activeOverlays.map((ov) =>
              ov.assetId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={ov.id}
                  src={mediaSrc(ov.assetId, "lg")}
                  alt={ov.label}
                  style={{ filter: getCssFilterForClip(ov) }}
                  className="absolute bottom-20 right-4 w-24 h-24 object-cover rounded-[6px] border border-[#d7bdec]/50 shadow-lg pointer-events-none"
                />
              ) : null
            )}

            {/* Watermark if configured */}
            {watermarkAssetId && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={mediaSrc(watermarkAssetId, "lg")}
                alt="Watermark"
                className="absolute top-3 right-3 w-10 h-10 object-contain opacity-75 pointer-events-none"
              />
            )}

            {/* Subtitle / Text Overlays (T1) */}
            {activeTexts.map((txt) => (
              <div
                key={txt.id}
                style={{
                  top: `${txt.yPercent ?? 76}%`,
                  transform: "translate(-50%, -50%)",
                  backgroundColor: txt.textBg || "#1b082d",
                  color: txt.textColor || "#d7bdec",
                  fontFamily: composition.brandStyle.fontFamily,
                }}
                className="absolute left-1/2 max-w-[88%] px-3 py-1.5 rounded-[6px] border border-[#d7bdec]/40 shadow-[2px_2px_0px_#07050c] text-center font-bold text-sm leading-snug pointer-events-none"
              >
                {txt.textContent || txt.label}
              </div>
            ))}

            <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-[4px] bg-[#07050c]/80 border border-[#4a454d] stitch-data-mono text-[10px] text-[#d2c1d6]">
              {composition.meta.aspectRatio} · {composition.meta.fps}FPS
            </span>
          </div>

          {/* Transport Bar */}
          <div className="flex items-center gap-3 px-4 py-2 rounded-[8px] bg-[#1d1a23] border border-[#4a454d] shadow-[2px_2px_0px_#040208]">
            <button
              type="button"
              onClick={() => onSeek(0)}
              title="Ir al inicio"
              className="p-1.5 rounded-[4px] bg-[#211e27] hover:bg-[#2c2832] text-[#ccc4ce] hover:text-[#e7e0ec] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                skip_previous
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSeek(Math.max(0, currentTime - 0.5))}
              title="-0.5s"
              className="p-1.5 rounded-[4px] bg-[#211e27] hover:bg-[#2c2832] text-[#ccc4ce] hover:text-[#e7e0ec] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                fast_rewind
              </span>
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? "Pausar" : "Reproducir"}
              className="w-9 h-9 rounded-[6px] bg-[#d7bdec] text-[#3b284e] hover:brightness-110 flex items-center justify-center shadow-[2px_2px_0px_#07050c] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[22px] ms-fill">
                {isPlaying ? "pause" : "play_arrow"}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onSeek(Math.min(totalDuration, currentTime + 0.5))
              }
              title="+0.5s"
              className="p-1.5 rounded-[4px] bg-[#211e27] hover:bg-[#2c2832] text-[#ccc4ce] hover:text-[#e7e0ec] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                fast_forward
              </span>
            </button>

            <span className="stitch-data-mono text-[12px] text-[#e7e0ec] px-2 tabular-nums">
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
