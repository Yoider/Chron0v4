"use client";

import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  Video,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  TransitionSeries,
  linearTiming,
  springTiming,
  type TransitionPresentation,
} from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import {
  getCssFilterForClip,
  type StudioClip,
  type StudioComposition,
  type StudioTemplateId,
} from "@/lib/studio/compositionTypes";

export interface ReelCompositionProps {
  composition: StudioComposition;
  mediaBaseUrl?: string;
  shareToken?: string | null;
  watermarkAssetId?: string | null;
  isServerRender?: boolean;
}

export const STUDIO_TEMPLATES: Array<{
  id: StudioTemplateId;
  label: string;
  shortDesc: string;
  accent: string;
}> = [
  {
    id: "gastro-fast",
    label: "Gastro Viral",
    shortDesc: "Cortes dinámicos, Ken Burns y subtítulos karaoke",
    accent: "#fde047",
  },
  {
    id: "hormozi-punch",
    label: "Hormozi Punch",
    shortDesc: "Hook explosivo y palabra activa resaltada",
    accent: "#facc15",
  },
  {
    id: "editorial-clean",
    label: "Editorial Pro",
    shortDesc: "Zoom suave, crossfades limpios y look cine",
    accent: "#f5f5f4",
  },
  {
    id: "dark-fantasy",
    label: "Dark Fantasy",
    shortDesc: "Estética Chron_0V4 con acento lila",
    accent: "#d7bdec",
  },
];

function buildMediaUrl(
  assetId: string,
  mediaBaseUrl?: string,
  shareToken?: string | null,
  thumb?: "lg"
): string {
  const qs = new URLSearchParams();
  if (thumb) qs.set("thumb", thumb);
  if (shareToken) qs.set("shareToken", shareToken);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  const prefix = mediaBaseUrl ? mediaBaseUrl.replace(/\/$/, "") : "";
  return `${prefix}/api/media/${assetId}${query}`;
}

function getTransitionPresentation(
  clip: StudioClip,
  templateId: StudioTemplateId,
  index: number
): TransitionPresentation<Record<string, unknown>> | null {
  const t = clip.transitionIn;
  if (t === "slide") {
    return slide({
      direction: index % 2 === 0 ? "from-right" : "from-left",
    }) as unknown as TransitionPresentation<Record<string, unknown>>;
  }
  if (t === "zoom") {
    return wipe({
      direction: "from-bottom-left",
    }) as unknown as TransitionPresentation<Record<string, unknown>>;
  }
  if (t === "fade") {
    return fade() as unknown as TransitionPresentation<Record<string, unknown>>;
  }
  if (templateId === "gastro-fast" || templateId === "hormozi-punch") {
    return (
      index % 2 === 0 ? slide({ direction: "from-right" }) : fade()
    ) as unknown as TransitionPresentation<Record<string, unknown>>;
  }
  if (templateId === "editorial-clean" || templateId === "dark-fantasy") {
    return fade() as unknown as TransitionPresentation<Record<string, unknown>>;
  }
  return null;
}

const BaseVisualScene: React.FC<{
  clip: StudioClip;
  templateId: StudioTemplateId;
  durationInFrames: number;
  mediaBaseUrl?: string;
  shareToken?: string | null;
  muted: boolean;
  isServerRender: boolean;
}> = ({
  clip,
  templateId,
  durationInFrames,
  mediaBaseUrl,
  shareToken,
  muted,
  isServerRender,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const baseScale = clip.scale ?? 1;
  const xPct = clip.xPercent ?? 50;
  const yPct = clip.yPercent ?? 50;
  const rotDeg = clip.rotationDeg ?? 0;
  const opacity = clip.opacity ?? 1;

  // Kinetic motion curve per template
  let kineticScale = 1;
  if (templateId === "gastro-fast") {
    kineticScale = interpolate(frame, [0, Math.max(1, durationInFrames)], [1.0, 1.09], {
      extrapolateRight: "clamp",
    });
  } else if (templateId === "hormozi-punch") {
    const punch = spring({
      fps,
      frame,
      config: { damping: 16, stiffness: 180 },
    });
    const settle = interpolate(punch, [0, 1], [1.1, 1.02]);
    const drift = interpolate(frame, [0, Math.max(1, durationInFrames)], [0, 0.04], {
      extrapolateRight: "clamp",
    });
    kineticScale = settle + drift;
  } else if (templateId === "editorial-clean") {
    kineticScale = interpolate(frame, [0, Math.max(1, durationInFrames)], [1.0, 1.05], {
      extrapolateRight: "clamp",
    });
  } else {
    kineticScale = interpolate(frame, [0, Math.max(1, durationInFrames)], [1.0, 1.07], {
      extrapolateRight: "clamp",
    });
  }

  const finalScale = baseScale * kineticScale;
  const filterCss = getCssFilterForClip(clip);

  if (!clip.assetId) {
    return <AbsoluteFill style={{ backgroundColor: "#07050c" }} />;
  }

  const src = buildMediaUrl(
    clip.assetId,
    mediaBaseUrl,
    shareToken,
    clip.kind === "image" ? "lg" : undefined
  );
  const startFromFrame = Math.max(0, Math.round((clip.trimStartSec ?? 0) * fps));
  const VideoComp = isServerRender ? OffthreadVideo : Video;

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#07050c" }}>
      <div
        style={{
          position: "absolute",
          left: `${xPct}%`,
          top: `${yPct}%`,
          width: "100%",
          height: "100%",
          transform: `translate(-50%, -50%) scale(${finalScale.toFixed(4)}) rotate(${rotDeg}deg)`,
          opacity,
        }}
      >
        {clip.kind === "video" ? (
          <VideoComp
            src={src}
            startFrom={startFromFrame}
            playbackRate={clip.speed ?? 1}
            volume={muted ? 0 : (clip.volume ?? 1)}
            muted={muted || clip.volume === 0}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: filterCss,
            }}
          />
        ) : (
          <Img
            src={src}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: filterCss,
            }}
          />
        )}
      </div>
    </AbsoluteFill>
  );
};

const KineticCaptionLayer: React.FC<{
  clip: StudioClip;
  templateId: StudioTemplateId;
  brandAccent: string;
  fontFamily: string;
  durationInFrames: number;
}> = ({ clip, templateId, brandAccent, fontFamily, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();

  const text = (clip.textContent ?? clip.label).trim();
  if (!text) return null;

  const words = text.split(/\s+/).filter(Boolean);
  const progress = durationInFrames > 1 ? frame / durationInFrames : 0;
  const activeWordIdx = Math.min(
    words.length - 1,
    Math.max(0, Math.floor(progress * words.length))
  );

  const entrance = spring({
    fps,
    frame,
    config: { damping: 14, stiffness: 220, mass: 0.7 },
  });
  const exitFrames = Math.min(8, Math.floor(durationInFrames / 4));
  const exitOpacity = interpolate(
    frame,
    [Math.max(0, durationInFrames - exitFrames), durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const popScale = interpolate(entrance, [0, 1], [0.84, 1]);
  const translateY = interpolate(entrance, [0, 1], [18, 0]);

  const bgRaw = (clip.textBg ?? "transparent").trim().toLowerCase();
  const isTransparentBg =
    bgRaw === "transparent" ||
    bgRaw === "none" ||
    bgRaw === "" ||
    templateId === "gastro-fast" ||
    templateId === "hormozi-punch";

  const baseFontPx = Math.round(
    ((clip.fontSize ?? 44) / 1080) * width * 1.15
  );
  const strokeW =
    clip.textStrokeWidth !== undefined
      ? clip.textStrokeWidth
      : isTransparentBg
        ? 3.5
        : 0;
  const strokeC = clip.textStrokeColor || "#000000";
  const baseTextColor = clip.textColor || "#ffffff";

  const highlightColor =
    templateId === "hormozi-punch"
      ? "#facc15"
      : templateId === "gastro-fast"
        ? "#fde047"
        : templateId === "dark-fantasy"
          ? brandAccent || "#d7bdec"
          : "#ffffff";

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
          `0 6px 18px rgba(0,0,0,0.85)`,
        ].join(", ")
      : "0 4px 16px rgba(0,0,0,0.85)";

  const xPct = clip.xPercent ?? 50;
  const yPct = clip.yPercent ?? 74;
  const userScale = clip.scale ?? 1;
  const rotDeg = clip.rotationDeg ?? 0;
  const opacity = (clip.opacity ?? 1) * exitOpacity;

  return (
    <div
      style={{
        position: "absolute",
        left: `${xPct}%`,
        top: `${yPct}%`,
        maxWidth: "88%",
        transform: `translate(-50%, -50%) translateY(${translateY.toFixed(1)}px) scale(${(
          popScale * userScale
        ).toFixed(3)}) rotate(${rotDeg}deg)`,
        opacity,
        textAlign: "center",
        fontFamily:
          templateId === "editorial-clean"
            ? "Inter, system-ui, sans-serif"
            : `${fontFamily || "Inter"}, Impact, system-ui, sans-serif`,
        fontSize: `${Math.max(26, baseFontPx)}px`,
        fontWeight: 900,
        lineHeight: 1.15,
        letterSpacing: templateId === "editorial-clean" ? "0.02em" : "-0.01em",
        textTransform:
          templateId === "hormozi-punch" || templateId === "gastro-fast"
            ? "uppercase"
            : "none",
        padding: isTransparentBg ? "8px 16px" : "14px 24px",
        borderRadius: "14px",
        backgroundColor: isTransparentBg
          ? "transparent"
          : clip.textBg || "rgba(7,5,12,0.72)",
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        gap: "0.26em",
        pointerEvents: "none",
      }}
    >
      {words.map((word, idx) => {
        const isCurrent = idx === activeWordIdx;
        const isHormoziPill = templateId === "hormozi-punch" && isCurrent;

        return (
          <span
            key={`${word}_${idx}`}
            style={{
              display: "inline-block",
              padding: isHormoziPill ? "2px 10px" : "0 2px",
              borderRadius: isHormoziPill ? "10px" : undefined,
              backgroundColor: isHormoziPill ? highlightColor : "transparent",
              color: isHormoziPill
                ? "#09070e"
                : isCurrent && templateId !== "editorial-clean"
                  ? highlightColor
                  : baseTextColor,
              transform:
                isCurrent && templateId !== "editorial-clean"
                  ? "scale(1.1)"
                  : "scale(1)",
              WebkitTextStroke:
                !isHormoziPill && strokeW > 0
                  ? `${Math.max(1.5, strokeW * 0.7)}px ${strokeC}`
                  : undefined,
              paintOrder: "stroke fill",
              textShadow: isHormoziPill ? "none" : outlineShadow,
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
};

export const ReelComposition: React.FC<ReelCompositionProps> = ({
  composition,
  mediaBaseUrl,
  shareToken = null,
  watermarkAssetId = null,
  isServerRender = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const templateId: StudioTemplateId =
    composition.meta.templateId ?? "gastro-fast";
  const v1Track = composition.tracks.find((t) => t.id === "V1");
  const o1Track = composition.tracks.find((t) => t.id === "O1");
  const t1Track = composition.tracks.find((t) => t.id === "T1");
  const a1Track = composition.tracks.find((t) => t.id === "A1");

  const v1Clips = [...(v1Track?.clips ?? [])].sort(
    (a, b) => a.startSec - b.startSec
  );
  const o1Clips = o1Track?.muted
    ? []
    : [...(o1Track?.clips ?? [])].sort((a, b) => a.startSec - b.startSec);
  const t1Clips = t1Track?.muted
    ? []
    : [...(t1Track?.clips ?? [])].sort((a, b) => a.startSec - b.startSec);
  const a1Clips = a1Track?.muted
    ? []
    : [...(a1Track?.clips ?? [])].sort((a, b) => a.startSec - b.startSec);

  const transitionFrames =
    templateId === "editorial-clean" ? 14 : templateId === "gastro-fast" ? 9 : 10;

  const progressPct =
    durationInFrames > 1 ? Math.min(100, (frame / durationInFrames) * 100) : 0;
  const barColor =
    STUDIO_TEMPLATES.find((t) => t.id === templateId)?.accent ??
    composition.brandStyle.accentColor;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: composition.meta.background || "#07050c",
        overflow: "hidden",
      }}
    >
      {/* V1 Base Track with Real Remotion Transitions */}
      {v1Clips.length > 0 ? (
        <TransitionSeries>
          {v1Clips.map((clip, idx) => {
            const rawFrames = Math.max(12, Math.round(clip.durationSec * fps));
            const nextClip = v1Clips[idx + 1];
            const nextPres = nextClip
              ? getTransitionPresentation(nextClip, templateId, idx + 1)
              : null;
            // Add overlap frames so total timeline duration stays aligned with T1/S1
            const extraOverlap =
              nextPres && rawFrames > transitionFrames + 4 ? transitionFrames : 0;
            const seqFrames = rawFrames + extraOverlap;

            return (
              <React.Fragment key={clip.id}>
                <TransitionSeries.Sequence durationInFrames={seqFrames}>
                  <BaseVisualScene
                    clip={clip}
                    templateId={templateId}
                    durationInFrames={seqFrames}
                    mediaBaseUrl={mediaBaseUrl}
                    shareToken={shareToken}
                    muted={Boolean(v1Track?.muted)}
                    isServerRender={isServerRender}
                  />
                </TransitionSeries.Sequence>
                {nextPres && extraOverlap > 0 && (
                  <TransitionSeries.Transition
                    presentation={nextPres}
                    timing={
                      templateId === "hormozi-punch"
                        ? springTiming({
                            config: { damping: 18, stiffness: 200 },
                            durationInFrames: transitionFrames,
                          })
                        : linearTiming({ durationInFrames: transitionFrames })
                    }
                  />
                )}
              </React.Fragment>
            );
          })}
        </TransitionSeries>
      ) : (
        <AbsoluteFill
          style={{
            justifyContent: "center",
            alignItems: "center",
            color: "#9c8bb8",
            fontFamily: "monospace",
            fontSize: 28,
          }}
        >
          Añade clips a V1 o pídele un Reel al Copiloto IA
        </AbsoluteFill>
      )}

      {/* Subtle Bottom Vignette for Caption Contrast */}
      <AbsoluteFill
        style={{
          background:
            templateId === "dark-fantasy"
              ? "linear-gradient(to top, rgba(16,8,28,0.72) 0%, rgba(16,8,28,0.08) 40%, rgba(7,5,12,0.35) 100%)"
              : "linear-gradient(to top, rgba(0,0,0,0.58) 0%, rgba(0,0,0,0) 36%)",
          pointerEvents: "none",
        }}
      />

      {/* O1 Overlay Images */}
      {o1Clips.map((ov) => {
        if (!ov.assetId) return null;
        const from = Math.max(0, Math.round(ov.startSec * fps));
        const dur = Math.max(10, Math.round(ov.durationSec * fps));
        return (
          <Sequence key={ov.id} from={from} durationInFrames={dur}>
            <div
              style={{
                position: "absolute",
                left: `${ov.xPercent ?? 50}%`,
                top: `${ov.yPercent ?? 50}%`,
                width: "28%",
                transform: `translate(-50%, -50%) scale(${ov.scale ?? 0.6}) rotate(${ov.rotationDeg ?? 0}deg)`,
                opacity: ov.opacity ?? 1,
              }}
            >
              <Img
                src={buildMediaUrl(ov.assetId, mediaBaseUrl, shareToken, "lg")}
                style={{
                  width: "100%",
                  height: "auto",
                  borderRadius: 16,
                  boxShadow: "0 12px 32px rgba(0,0,0,0.55)",
                  filter: getCssFilterForClip(ov),
                }}
              />
            </div>
          </Sequence>
        );
      })}

      {/* Watermark */}
      {watermarkAssetId && (
        <Img
          src={buildMediaUrl(watermarkAssetId, mediaBaseUrl, shareToken, "lg")}
          style={{
            position: "absolute",
            top: 36,
            right: 36,
            width: 84,
            height: 84,
            objectFit: "contain",
            opacity: 0.78,
            pointerEvents: "none",
          }}
        />
      )}

      {/* T1 Kinetic Word-by-Word Subtitles */}
      {t1Clips.map((txt) => {
        const from = Math.max(0, Math.round(txt.startSec * fps));
        const dur = Math.max(10, Math.round(txt.durationSec * fps));
        return (
          <Sequence key={txt.id} from={from} durationInFrames={dur}>
            <KineticCaptionLayer
              clip={txt}
              templateId={templateId}
              brandAccent={composition.brandStyle.accentColor}
              fontFamily={composition.brandStyle.fontFamily}
              durationInFrames={dur}
            />
          </Sequence>
        );
      })}

      {/* A1 Audio Clips */}
      {a1Clips.map((au) => {
        if (!au.assetId) return null;
        const from = Math.max(0, Math.round(au.startSec * fps));
        const dur = Math.max(10, Math.round(au.durationSec * fps));
        return (
          <Sequence key={au.id} from={from} durationInFrames={dur}>
            <Audio
              src={buildMediaUrl(au.assetId, mediaBaseUrl, shareToken)}
              startFrom={Math.max(0, Math.round((au.trimStartSec ?? 0) * fps))}
              volume={au.volume ?? 0.85}
            />
          </Sequence>
        );
      })}

      {/* Bottom Progress Bar */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 6,
          backgroundColor: "rgba(255,255,255,0.16)",
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            width: `${progressPct.toFixed(2)}%`,
            height: "100%",
            backgroundColor: barColor,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
