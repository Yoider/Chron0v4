import { z } from "zod";
import type { ContentAsset } from "@/types";

export const studioAspectRatioSchema = z.enum(["9:16", "16:9", "1:1"]);
export type StudioAspectRatio = z.infer<typeof studioAspectRatioSchema>;

export const studioTrackIdSchema = z.enum(["V1", "O1", "T1", "A1", "S1"]);
export type StudioTrackId = z.infer<typeof studioTrackIdSchema>;

export const studioClipKindSchema = z.enum([
  "video",
  "image",
  "text",
  "audio",
  "script",
]);
export type StudioClipKind = z.infer<typeof studioClipKindSchema>;

export const scriptRoleSchema = z.enum([
  "hook",
  "problem",
  "showcase",
  "proof",
  "cta",
  "transition",
]);
export type StudioScriptRole = z.infer<typeof scriptRoleSchema>;

export const studioFilterSchema = z.enum([
  "none",
  "dark-fantasy",
  "cinematic-warm",
  "nocturno",
  "bw",
]);
export type StudioFilterPreset = z.infer<typeof studioFilterSchema>;

export const studioTransitionSchema = z.enum(["none", "fade", "zoom", "slide"]);
export type StudioTransition = z.infer<typeof studioTransitionSchema>;

export const studioTemplateIdSchema = z.enum([
  "gastro-fast",
  "hormozi-punch",
  "editorial-clean",
  "dark-fantasy",
]);
export type StudioTemplateId = z.infer<typeof studioTemplateIdSchema>;

export const captionPresetSchema = z.enum([
  "reels-bone",
  "dark-fantasy-lilac",
  "minimal-clean",
  "outline-white",
]);
export type CaptionPreset = z.infer<typeof captionPresetSchema>;

export const studioClipSchema = z.object({
  id: z.string().min(1),
  trackId: studioTrackIdSchema,
  kind: studioClipKindSchema,
  label: z.string().min(1).max(160),
  assetId: z.string().nullable().optional(),
  startSec: z.number().min(0),
  durationSec: z.number().min(0.2).max(600),
  trimStartSec: z.number().min(0).default(0),
  speed: z.number().min(0.5).max(2.5).default(1),
  volume: z.number().min(0).max(1).default(1),
  filter: studioFilterSchema.default("none"),
  brightness: z.number().min(0.5).max(1.5).default(1),
  contrast: z.number().min(0.5).max(1.6).default(1),
  saturation: z.number().min(0).max(2).default(1),
  transitionIn: studioTransitionSchema.default("none"),
  transitionOut: studioTransitionSchema.default("none"),
  textContent: z.string().max(400).optional(),
  fontSize: z.number().min(14).max(120).optional(),
  textColor: z.string().optional(),
  textBg: z.string().optional(),
  textStrokeColor: z.string().optional(),
  textStrokeWidth: z.number().min(0).max(12).optional(),
  xPercent: z.number().min(-50).max(150).optional(),
  yPercent: z.number().min(-50).max(150).optional(),
  scale: z.number().min(0.15).max(3.5).optional(),
  rotationDeg: z.number().min(-180).max(180).optional(),
  opacity: z.number().min(0).max(1).optional(),
  scriptRole: scriptRoleSchema.optional(),
  scriptNotes: z.string().max(1200).optional(),
  visualDirection: z.string().max(600).optional(),
  referenceTag: z.string().max(160).optional(),
  trendSource: z.string().max(240).optional(),
});

export type StudioClip = z.infer<typeof studioClipSchema>;

export const studioTrackSchema = z.object({
  id: studioTrackIdSchema,
  name: z.string(),
  muted: z.boolean().default(false),
  locked: z.boolean().default(false),
  clips: z.array(studioClipSchema),
});

export type StudioTrack = z.infer<typeof studioTrackSchema>;

export const studioBrandStyleSchema = z.object({
  primaryColor: z.string().default("#1b082d"),
  accentColor: z.string().default("#d7bdec"),
  tertiaryColor: z.string().default("#d1c5b6"),
  fontFamily: z.string().default("Silkscreen"),
  captionPreset: captionPresetSchema.default("dark-fantasy-lilac"),
  defaultFilter: studioFilterSchema.default("none"),
  brightness: z.number().min(0.5).max(1.5).default(1),
  contrast: z.number().min(0.5).max(1.6).default(1.06),
  saturation: z.number().min(0).max(2).default(0.95),
});

export type StudioBrandStyle = z.infer<typeof studioBrandStyleSchema>;

export const studioCompositionSchema = z.object({
  meta: z.object({
    title: z.string().min(1).max(160),
    aspectRatio: studioAspectRatioSchema.default("9:16"),
    width: z.number().int().positive().default(1080),
    height: z.number().int().positive().default(1920),
    fps: z.number().int().min(15).max(60).default(30),
    background: z.string().default("#07050c"),
    templateId: studioTemplateIdSchema.optional(),
  }),
  brandStyle: studioBrandStyleSchema,
  tracks: z.array(studioTrackSchema).min(4).max(5),
});

export type StudioComposition = z.infer<typeof studioCompositionSchema>;

export interface StudioBrandboardDto {
  id?: string;
  clientId: string;
  primaryColor: string;
  accentColor: string;
  tertiaryColor: string;
  fontFamily: string;
  captionStyleJson: string;
  defaultFilter: string;
  pacingPreset: string;
  watermarkAssetId: string | null;
  stylePrompt: string | null;
}

export interface StudioOperationResult {
  composition: StudioComposition;
  appliedLabels: string[];
  affectedClipIds: string[];
}

export function getAspectDimensions(ratio: StudioAspectRatio): {
  width: number;
  height: number;
} {
  switch (ratio) {
    case "16:9":
      return { width: 1920, height: 1080 };
    case "1:1":
      return { width: 1080, height: 1080 };
    default:
      return { width: 1080, height: 1920 };
  }
}

export function roundSec(value: number): number {
  return Math.max(0, Math.round(value * 100) / 100);
}

export function makeClipId(prefix = "clip"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

export function parseCaptionPresetFromBrandboard(
  captionStyleJson?: string | null
): CaptionPreset {
  if (!captionStyleJson) return "dark-fantasy-lilac";
  try {
    const parsed = JSON.parse(captionStyleJson) as { preset?: string };
    const safe = captionPresetSchema.safeParse(parsed?.preset);
    if (safe.success) return safe.data;
  } catch {
    // ignore malformed json
  }
  return "dark-fantasy-lilac";
}

export function createDefaultComposition(
  title: string,
  assets: ContentAsset[],
  brandboard?: Partial<StudioBrandboardDto> | null
): StudioComposition {
  const defaultFilterSafe = studioFilterSchema.safeParse(
    brandboard?.defaultFilter ?? "none"
  );
  const captionPreset = parseCaptionPresetFromBrandboard(
    brandboard?.captionStyleJson
  );

  const primaryClips: StudioClip[] = [];
  let cursor = 0;
  const mediaAssets = assets.slice(0, 4);

  for (const a of mediaAssets) {
    const dur = a.mediaKind === "VIDEO" ? 4.5 : 3;
    primaryClips.push({
      id: makeClipId("v"),
      trackId: "V1",
      kind: a.mediaKind === "VIDEO" ? "video" : "image",
      label: a.fileName,
      assetId: a.id,
      startSec: roundSec(cursor),
      durationSec: dur,
      trimStartSec: 0,
      speed: 1,
      volume: 1,
      filter: defaultFilterSafe.success ? defaultFilterSafe.data : "none",
      brightness: 1,
      contrast: 1.04,
      saturation: 0.96,
      transitionIn: cursor === 0 ? "fade" : "none",
      transitionOut: "none",
    });
    cursor += dur;
  }

  return {
    meta: {
      title: title || "Nuevo Proyecto Studio",
      aspectRatio: "9:16",
      width: 1080,
      height: 1920,
      fps: 30,
      background: "#07050c",
      templateId: "gastro-fast",
    },
    brandStyle: {
      primaryColor: brandboard?.primaryColor ?? "#1b082d",
      accentColor: brandboard?.accentColor ?? "#d7bdec",
      tertiaryColor: brandboard?.tertiaryColor ?? "#d1c5b6",
      fontFamily: brandboard?.fontFamily ?? "Silkscreen",
      captionPreset,
      defaultFilter: defaultFilterSafe.success
        ? defaultFilterSafe.data
        : "none",
      brightness: 1,
      contrast: 1.06,
      saturation: 0.95,
    },
    tracks: [
      { id: "V1", name: "V1 Vídeo", muted: false, locked: false, clips: primaryClips },
      { id: "O1", name: "O1 Capas/Fotos", muted: false, locked: false, clips: [] },
      { id: "T1", name: "T1 Subtítulos", muted: false, locked: false, clips: [] },
      { id: "A1", name: "A1 Audio", muted: false, locked: false, clips: [] },
      { id: "S1", name: "S1 Guión (IA)", muted: false, locked: false, clips: [] },
    ],
  };
}

export function normalizeStudioComposition(
  input: StudioComposition
): StudioComposition {
  const hasS1 = input.tracks.some((tr) => tr.id === "S1");
  if (hasS1) return input;
  return {
    ...input,
    tracks: [
      ...input.tracks,
      { id: "S1", name: "S1 Guión (IA)", muted: false, locked: false, clips: [] },
    ],
  };
}

export function getCompositionDuration(comp: StudioComposition): number {
  let maxEnd = 0;
  for (const t of comp.tracks) {
    for (const c of t.clips) {
      const end = c.startSec + c.durationSec;
      if (end > maxEnd) maxEnd = end;
    }
  }
  return Math.max(5, roundSec(maxEnd));
}

export function getCssFilterForClip(clip: StudioClip): string {
  const parts: string[] = [];
  let b = clip.brightness ?? 1;
  let c = clip.contrast ?? 1;
  let s = clip.saturation ?? 1;

  switch (clip.filter) {
    case "dark-fantasy":
      b *= 0.94;
      c *= 1.14;
      s *= 0.88;
      parts.push("sepia(0.08)");
      break;
    case "cinematic-warm":
      c *= 1.1;
      s *= 1.12;
      parts.push("sepia(0.18)");
      break;
    case "nocturno":
      b *= 0.88;
      c *= 1.24;
      s *= 0.78;
      break;
    case "bw":
      s = 0;
      c *= 1.18;
      break;
    default:
      break;
  }

  parts.unshift(
    `brightness(${b.toFixed(2)})`,
    `contrast(${c.toFixed(2)})`,
    `saturate(${s.toFixed(2)})`
  );
  return parts.join(" ");
}

export type StudioOperation =
  | {
      type: "add_clip_to_track";
      assetId: string;
      label: string;
      kind: "video" | "image" | "audio";
      trackId?: StudioTrackId;
      startSec?: number;
      trimStartSec?: number;
      durationSec?: number;
    }
  | {
      type: "set_template";
      templateId: StudioTemplateId;
    }
  | {
      type: "build_viral_reel";
      templateId?: StudioTemplateId;
      scenes: Array<{
        assetId: string;
        label: string;
        kind: "video" | "image";
        trimStartSec?: number;
        durationSec: number;
        transitionIn?: StudioTransition;
        captionText?: string;
        role?: StudioScriptRole;
        scale?: number;
      }>;
    }
  | {
      type: "trim_clip";
      clipId: string;
      trimStartSec?: number;
      durationSec?: number;
      startSec?: number;
    }
  | {
      type: "split_clip";
      clipId: string;
      atSec: number;
    }
  | {
      type: "set_clip_effects";
      clipId?: string;
      applyToAll?: boolean;
      trackId?: StudioTrackId;
      filter?: StudioFilterPreset;
      speed?: number;
      volume?: number;
      brightness?: number;
      contrast?: number;
      saturation?: number;
      transitionIn?: StudioTransition;
      transitionOut?: StudioTransition;
    }
  | {
      type: "update_text_style";
      clipId?: string;
      applyToAll?: boolean;
      textContent?: string;
      fontSize?: number;
      textColor?: string;
      textBg?: string;
      textStrokeColor?: string;
      textStrokeWidth?: number;
      yPercent?: number;
      stylePreset?: CaptionPreset;
    }
  | {
      type: "add_text_overlay";
      text: string;
      startSec?: number;
      durationSec?: number;
      yPercent?: number;
      fontSize?: number;
      stylePreset?: CaptionPreset;
      textColor?: string;
      textBg?: string;
      textStrokeColor?: string;
      textStrokeWidth?: number;
    }
  | {
      type: "apply_brandboard_style";
      brandStyle?: Partial<StudioBrandStyle>;
    }
  | {
      type: "set_aspect_ratio";
      aspectRatio: StudioAspectRatio;
    }
  | {
      type: "remove_clip";
      clipId: string;
    }
  | {
      type: "transform_clip";
      clipId: string;
      xPercent?: number;
      yPercent?: number;
      scale?: number;
      rotationDeg?: number;
      opacity?: number;
    }
  | {
      type: "duplicate_clip";
      clipId: string;
    }
  | {
      type: "add_script_block";
      label: string;
      scriptRole?: StudioScriptRole;
      scriptNotes: string;
      visualDirection?: string;
      referenceTag?: string;
      trendSource?: string;
      startSec?: number;
      durationSec?: number;
    }
  | {
      type: "update_script_block";
      clipId: string;
      label?: string;
      scriptRole?: StudioScriptRole;
      scriptNotes?: string;
      visualDirection?: string;
      referenceTag?: string;
      trendSource?: string;
      startSec?: number;
      durationSec?: number;
    }
  | {
      type: "auto_montage";
      targetDurationSec?: number;
      assets: ContentAsset[];
    };

export function cloneComposition(comp: StudioComposition): StudioComposition {
  return JSON.parse(JSON.stringify(comp)) as StudioComposition;
}

export function getPresetTextColors(
  preset: CaptionPreset,
  brand: StudioBrandStyle
): {
  textColor: string;
  textBg: string;
  textStrokeColor?: string;
  textStrokeWidth?: number;
} {
  if (preset === "outline-white") {
    return {
      textColor: "#ffffff",
      textBg: "transparent",
      textStrokeColor: "#000000",
      textStrokeWidth: 3,
    };
  }
  if (preset === "reels-bone") {
    return {
      textColor: "#161109",
      textBg: brand.tertiaryColor || "#d1c5b6",
      textStrokeWidth: 0,
    };
  }
  if (preset === "minimal-clean") {
    return {
      textColor: "#e7e0ec",
      textBg: "rgba(7, 5, 12, 0.72)",
      textStrokeWidth: 0,
    };
  }
  return {
    textColor: brand.accentColor || "#d7bdec",
    textBg: brand.primaryColor || "#1b082d",
    textStrokeWidth: 0,
  };
}

export function applyStudioOperation(
  inputComp: StudioComposition,
  op: StudioOperation
): StudioOperationResult {
  const comp = normalizeStudioComposition(cloneComposition(inputComp));
  const appliedLabels: string[] = [];
  const affectedClipIds: string[] = [];

  const findTrackEnd = (trackId: StudioTrackId): number => {
    const t = comp.tracks.find((tr) => tr.id === trackId);
    if (!t || t.clips.length === 0) return 0;
    return roundSec(
      Math.max(...t.clips.map((c) => c.startSec + c.durationSec))
    );
  };

  switch (op.type) {
    case "set_aspect_ratio": {
      const dims = getAspectDimensions(op.aspectRatio);
      comp.meta.aspectRatio = op.aspectRatio;
      comp.meta.width = dims.width;
      comp.meta.height = dims.height;
      appliedLabels.push(`Formato cambiado a ${op.aspectRatio}`);
      break;
    }

    case "set_template": {
      comp.meta.templateId = op.templateId;
      appliedLabels.push(`Plantilla visual cambiada a ${op.templateId}`);
      break;
    }

    case "build_viral_reel": {
      if (op.templateId) {
        comp.meta.templateId = op.templateId;
      }
      const vTrack = comp.tracks.find((tr) => tr.id === "V1");
      const tTrack = comp.tracks.find((tr) => tr.id === "T1");
      let sTrack = comp.tracks.find((tr) => tr.id === "S1");
      if (!sTrack) {
        sTrack = { id: "S1", name: "S1 Guión (IA)", muted: false, locked: false, clips: [] };
        comp.tracks.push(sTrack);
      }

      if (vTrack && tTrack && op.scenes.length > 0) {
        const nextV: StudioClip[] = [];
        const nextT: StudioClip[] = [];
        const nextS: StudioClip[] = [];
        let cursor = 0;

        op.scenes.forEach((sc, idx) => {
          const dur = roundSec(Math.max(0.8, Math.min(12, sc.durationSec || 2.5)));
          const trimStart = roundSec(Math.max(0, sc.trimStartSec ?? 0));
          const vId = makeClipId("v");
          const defaultTrans: StudioTransition =
            idx === 0 ? "fade" : idx % 2 === 0 ? "zoom" : "slide";

          nextV.push({
            id: vId,
            trackId: "V1",
            kind: sc.kind,
            label: sc.label,
            assetId: sc.assetId,
            startSec: roundSec(cursor),
            durationSec: dur,
            trimStartSec: trimStart,
            speed: 1,
            volume: 1,
            filter: comp.brandStyle.defaultFilter,
            brightness: comp.brandStyle.brightness,
            contrast: comp.brandStyle.contrast,
            saturation: comp.brandStyle.saturation,
            transitionIn: sc.transitionIn ?? defaultTrans,
            transitionOut: idx === op.scenes.length - 1 ? "fade" : "none",
            scale: sc.scale ?? 1,
          });
          affectedClipIds.push(vId);

          const caption = (sc.captionText ?? "").trim();
          if (caption) {
            const tId = makeClipId("txt");
            nextT.push({
              id: tId,
              trackId: "T1",
              kind: "text",
              label: caption.slice(0, 28),
              assetId: null,
              startSec: roundSec(cursor),
              durationSec: dur,
              trimStartSec: 0,
              speed: 1,
              volume: 1,
              filter: "none",
              brightness: 1,
              contrast: 1,
              saturation: 1,
              transitionIn: "fade",
              transitionOut: "fade",
              textContent: caption,
              fontSize: 44,
              textColor: "#ffffff",
              textBg: "transparent",
              textStrokeColor: "#000000",
              textStrokeWidth: 3.5,
              yPercent: idx === 0 ? 46 : 74,
            });
            affectedClipIds.push(tId);
          }

          const sId = makeClipId("sc");
          nextS.push({
            id: sId,
            trackId: "S1",
            kind: "script",
            label: `Escena ${idx + 1}: ${(sc.role ?? "showcase").toUpperCase()}`,
            assetId: null,
            startSec: roundSec(cursor),
            durationSec: dur,
            trimStartSec: 0,
            speed: 1,
            volume: 1,
            filter: "none",
            brightness: 1,
            contrast: 1,
            saturation: 1,
            transitionIn: "none",
            transitionOut: "none",
            scriptRole: sc.role ?? (idx === 0 ? "hook" : idx === op.scenes.length - 1 ? "cta" : "showcase"),
            scriptNotes: caption || sc.label,
            visualDirection: `${sc.label} (desde ${trimStart}s · ${dur}s)`,
          });
          cursor += dur;
        });

        vTrack.clips = nextV;
        tTrack.clips = nextT;
        sTrack.clips = nextS;
        appliedLabels.push(
          `Reel viral montado (${nextV.length} escenas · ${roundSec(cursor)}s · ${comp.meta.templateId ?? "gastro-fast"})`
        );
      }
      break;
    }

    case "add_clip_to_track": {
      const targetTrackId: StudioTrackId =
        op.trackId ??
        (op.kind === "audio" ? "A1" : op.kind === "image" ? "V1" : "V1");
      const track = comp.tracks.find((tr) => tr.id === targetTrackId);
      if (track) {
        const start =
          op.startSec !== undefined
            ? roundSec(op.startSec)
            : findTrackEnd(targetTrackId);
        const clip: StudioClip = {
          id: makeClipId(targetTrackId.toLowerCase()),
          trackId: targetTrackId,
          kind: op.kind,
          label: op.label,
          assetId: op.assetId,
          startSec: start,
          durationSec: roundSec(Math.max(0.5, op.durationSec ?? 4)),
          trimStartSec: roundSec(Math.max(0, op.trimStartSec ?? 0)),
          speed: 1,
          volume: 1,
          filter: comp.brandStyle.defaultFilter,
          brightness: comp.brandStyle.brightness,
          contrast: comp.brandStyle.contrast,
          saturation: comp.brandStyle.saturation,
          transitionIn: "none",
          transitionOut: "none",
        };
        track.clips.push(clip);
        affectedClipIds.push(clip.id);
        appliedLabels.push(`Añadido "${op.label}" a ${targetTrackId}`);
      }
      break;
    }

    case "trim_clip": {
      for (const tr of comp.tracks) {
        const clip = tr.clips.find((c) => c.id === op.clipId);
        if (clip) {
          if (op.trimStartSec !== undefined) {
            clip.trimStartSec = roundSec(op.trimStartSec);
          }
          if (op.durationSec !== undefined) {
            clip.durationSec = roundSec(Math.max(0.3, op.durationSec));
          }
          if (op.startSec !== undefined) {
            clip.startSec = roundSec(op.startSec);
          }
          affectedClipIds.push(clip.id);
          appliedLabels.push(
            `Recortado "${clip.label}" (${clip.durationSec}s)`
          );
          break;
        }
      }
      break;
    }

    case "split_clip": {
      for (const tr of comp.tracks) {
        const idx = tr.clips.findIndex((c) => c.id === op.clipId);
        if (idx !== -1) {
          const orig = tr.clips[idx];
          const offset = roundSec(op.atSec - orig.startSec);
          if (offset >= 0.25 && offset <= orig.durationSec - 0.25) {
            const firstDur = offset;
            const secondDur = roundSec(orig.durationSec - offset);
            const secondClip: StudioClip = {
              ...orig,
              id: makeClipId(tr.id.toLowerCase()),
              startSec: roundSec(op.atSec),
              durationSec: secondDur,
              trimStartSec: roundSec(orig.trimStartSec + offset * orig.speed),
            };
            orig.durationSec = firstDur;
            tr.clips.splice(idx + 1, 0, secondClip);
            affectedClipIds.push(orig.id, secondClip.id);
            appliedLabels.push(
              `Dividido "${orig.label}" en ${roundSec(op.atSec)}s`
            );
          }
          break;
        }
      }
      break;
    }

    case "set_clip_effects": {
      const targetTracks = op.trackId
        ? comp.tracks.filter((tr) => tr.id === op.trackId)
        : op.applyToAll
          ? comp.tracks.filter((tr) => tr.id === "V1" || tr.id === "O1")
          : comp.tracks;
      const shouldUpdateAll = Boolean(op.applyToAll || !op.clipId);
      let updatedCount = 0;

      for (const tr of targetTracks) {
        for (const clip of tr.clips) {
          if (!shouldUpdateAll && clip.id !== op.clipId) continue;
          if (shouldUpdateAll && clip.kind !== "video" && clip.kind !== "image") {
            continue;
          }
          if (op.filter !== undefined) clip.filter = op.filter;
          if (op.speed !== undefined) clip.speed = Math.min(2.5, Math.max(0.5, op.speed));
          if (op.volume !== undefined) clip.volume = Math.min(1, Math.max(0, op.volume));
          if (op.brightness !== undefined) clip.brightness = op.brightness;
          if (op.contrast !== undefined) clip.contrast = op.contrast;
          if (op.saturation !== undefined) clip.saturation = op.saturation;
          if (op.transitionIn !== undefined) clip.transitionIn = op.transitionIn;
          if (op.transitionOut !== undefined) clip.transitionOut = op.transitionOut;
          affectedClipIds.push(clip.id);
          updatedCount += 1;
          if (!shouldUpdateAll) break;
        }
        if (!shouldUpdateAll && updatedCount > 0) break;
      }

      if (updatedCount > 0) {
        appliedLabels.push(
          shouldUpdateAll
            ? `Efectos/transiciones aplicados a ${updatedCount} clip(s)`
            : `Actualizados efectos en 1 clip`
        );
      }
      break;
    }

    case "update_text_style": {
      const tTrack = comp.tracks.find((tr) => tr.id === "T1");
      if (tTrack) {
        const presetColors = op.stylePreset
          ? getPresetTextColors(op.stylePreset, comp.brandStyle)
          : null;
        if (op.stylePreset) {
          comp.brandStyle.captionPreset = op.stylePreset;
        }
        const shouldUpdateAll = Boolean(op.applyToAll || !op.clipId);
        let updatedCount = 0;

        for (const clip of tTrack.clips) {
          if (!shouldUpdateAll && clip.id !== op.clipId) continue;
          if (presetColors) {
            clip.textColor = presetColors.textColor;
            clip.textBg = presetColors.textBg;
            clip.textStrokeColor = presetColors.textStrokeColor;
            clip.textStrokeWidth = presetColors.textStrokeWidth;
          }
          if (op.textContent !== undefined) {
            clip.textContent = op.textContent;
            clip.label = op.textContent.slice(0, 28) || clip.label;
          }
          if (op.fontSize !== undefined) {
            clip.fontSize = Math.min(120, Math.max(14, Math.round(op.fontSize)));
          }
          if (op.textColor !== undefined) clip.textColor = op.textColor;
          if (op.textBg !== undefined) clip.textBg = op.textBg;
          if (op.textStrokeColor !== undefined) {
            clip.textStrokeColor = op.textStrokeColor;
          }
          if (op.textStrokeWidth !== undefined) {
            clip.textStrokeWidth = Math.min(12, Math.max(0, op.textStrokeWidth));
          }
          if (op.yPercent !== undefined) {
            clip.yPercent = Math.min(150, Math.max(-50, op.yPercent));
          }
          affectedClipIds.push(clip.id);
          updatedCount += 1;
          if (!shouldUpdateAll) break;
        }

        if (updatedCount > 0) {
          appliedLabels.push(
            `Estilo de subtítulos actualizado (${updatedCount} clip${updatedCount === 1 ? "" : "s"})`
          );
        }
      }
      break;
    }

    case "add_text_overlay": {
      const tTrack = comp.tracks.find((tr) => tr.id === "T1");
      if (tTrack) {
        const preset = op.stylePreset ?? comp.brandStyle.captionPreset;
        const colors = getPresetTextColors(preset, comp.brandStyle);
        const start =
          op.startSec !== undefined
            ? roundSec(op.startSec)
            : findTrackEnd("T1");
        const clip: StudioClip = {
          id: makeClipId("txt"),
          trackId: "T1",
          kind: "text",
          label: op.text.slice(0, 28),
          assetId: null,
          startSec: start,
          durationSec: roundSec(Math.max(0.5, op.durationSec ?? 3.5)),
          trimStartSec: 0,
          speed: 1,
          volume: 1,
          filter: "none",
          brightness: 1,
          contrast: 1,
          saturation: 1,
          transitionIn: "fade",
          transitionOut: "fade",
          textContent: op.text,
          fontSize: op.fontSize ?? 34,
          textColor: op.textColor ?? colors.textColor,
          textBg: op.textBg ?? colors.textBg,
          textStrokeColor: op.textStrokeColor ?? colors.textStrokeColor,
          textStrokeWidth: op.textStrokeWidth ?? colors.textStrokeWidth,
          yPercent: op.yPercent ?? 76,
        };
        tTrack.clips.push(clip);
        affectedClipIds.push(clip.id);
        appliedLabels.push(`Subtítulo añadido: "${op.text.slice(0, 32)}"`);
      }
      break;
    }

    case "apply_brandboard_style": {
      if (op.brandStyle) {
        comp.brandStyle = { ...comp.brandStyle, ...op.brandStyle };
      }
      const colors = getPresetTextColors(
        comp.brandStyle.captionPreset,
        comp.brandStyle
      );
      for (const tr of comp.tracks) {
        for (const clip of tr.clips) {
          if (clip.kind === "video" || clip.kind === "image") {
            clip.filter = comp.brandStyle.defaultFilter;
            clip.brightness = comp.brandStyle.brightness;
            clip.contrast = comp.brandStyle.contrast;
            clip.saturation = comp.brandStyle.saturation;
            affectedClipIds.push(clip.id);
          } else if (clip.kind === "text") {
            clip.textColor = colors.textColor;
            clip.textBg = colors.textBg;
            clip.textStrokeColor = colors.textStrokeColor;
            clip.textStrokeWidth = colors.textStrokeWidth;
            affectedClipIds.push(clip.id);
          }
        }
      }
      appliedLabels.push(
        `Aplicado Brandboard (${comp.brandStyle.defaultFilter})`
      );
      break;
    }

    case "remove_clip": {
      for (const tr of comp.tracks) {
        const before = tr.clips.length;
        tr.clips = tr.clips.filter((c) => c.id !== op.clipId);
        if (tr.clips.length !== before) {
          affectedClipIds.push(op.clipId);
          appliedLabels.push(`Eliminado clip ${op.clipId}`);
          break;
        }
      }
      break;
    }

    case "transform_clip": {
      for (const tr of comp.tracks) {
        const clip = tr.clips.find((c) => c.id === op.clipId);
        if (clip) {
          if (op.xPercent !== undefined) {
            clip.xPercent = Math.min(150, Math.max(-50, Math.round(op.xPercent * 10) / 10));
          }
          if (op.yPercent !== undefined) {
            clip.yPercent = Math.min(150, Math.max(-50, Math.round(op.yPercent * 10) / 10));
          }
          if (op.scale !== undefined) {
            clip.scale = Math.min(3.5, Math.max(0.15, Math.round(op.scale * 100) / 100));
          }
          if (op.rotationDeg !== undefined) {
            clip.rotationDeg = Math.min(180, Math.max(-180, Math.round(op.rotationDeg)));
          }
          if (op.opacity !== undefined) {
            clip.opacity = Math.min(1, Math.max(0, Math.round(op.opacity * 100) / 100));
          }
          affectedClipIds.push(clip.id);
          appliedLabels.push(`Transformado "${clip.label}"`);
          break;
        }
      }
      break;
    }

    case "duplicate_clip": {
      for (const tr of comp.tracks) {
        const orig = tr.clips.find((c) => c.id === op.clipId);
        if (orig) {
          const clone: StudioClip = {
            ...orig,
            id: makeClipId(tr.id.toLowerCase()),
            startSec: roundSec(orig.startSec + orig.durationSec),
          };
          tr.clips.push(clone);
          affectedClipIds.push(clone.id);
          appliedLabels.push(`Duplicado "${orig.label}"`);
          break;
        }
      }
      break;
    }

    case "add_script_block": {
      let sTrack = comp.tracks.find((tr) => tr.id === "S1");
      if (!sTrack) {
        sTrack = { id: "S1", name: "S1 Guión (IA)", muted: false, locked: false, clips: [] };
        comp.tracks.push(sTrack);
      }
      const start =
        op.startSec !== undefined ? roundSec(op.startSec) : findTrackEnd("S1");
      const clip: StudioClip = {
        id: makeClipId("sc"),
        trackId: "S1",
        kind: "script",
        label: op.label.slice(0, 60) || "Escena",
        assetId: null,
        startSec: start,
        durationSec: roundSec(Math.max(0.5, op.durationSec ?? 3)),
        trimStartSec: 0,
        speed: 1,
        volume: 1,
        filter: "none",
        brightness: 1,
        contrast: 1,
        saturation: 1,
        transitionIn: "none",
        transitionOut: "none",
        scriptRole: op.scriptRole ?? "showcase",
        scriptNotes: op.scriptNotes,
        visualDirection: op.visualDirection,
        referenceTag: op.referenceTag,
        trendSource: op.trendSource,
      };
      sTrack.clips.push(clip);
      affectedClipIds.push(clip.id);
      appliedLabels.push(`Guión S1 añadido: "${clip.label}"`);
      break;
    }

    case "update_script_block": {
      const sTrack = comp.tracks.find((tr) => tr.id === "S1");
      const clip = sTrack?.clips.find((c) => c.id === op.clipId);
      if (clip) {
        if (op.label !== undefined) clip.label = op.label.slice(0, 60) || clip.label;
        if (op.scriptRole !== undefined) clip.scriptRole = op.scriptRole;
        if (op.scriptNotes !== undefined) clip.scriptNotes = op.scriptNotes;
        if (op.visualDirection !== undefined) clip.visualDirection = op.visualDirection;
        if (op.referenceTag !== undefined) clip.referenceTag = op.referenceTag;
        if (op.trendSource !== undefined) clip.trendSource = op.trendSource;
        if (op.startSec !== undefined) clip.startSec = roundSec(op.startSec);
        if (op.durationSec !== undefined) {
          clip.durationSec = roundSec(Math.max(0.3, op.durationSec));
        }
        affectedClipIds.push(clip.id);
        appliedLabels.push(`Actualizado bloque S1 "${clip.label}"`);
      }
      break;
    }

    case "auto_montage": {
      const targetDur = Math.max(4, Math.min(60, op.targetDurationSec ?? 15));
      const usable = op.assets.filter(
        (a) => a.mediaKind === "VIDEO" || a.mediaKind === "PHOTO"
      );
      const vTrack = comp.tracks.find((tr) => tr.id === "V1");
      if (vTrack && usable.length > 0) {
        const perClip = roundSec(
          Math.max(1.2, Math.min(4.5, targetDur / usable.length))
        );
        let cursor = 0;
        const newClips: StudioClip[] = [];
        for (const asset of usable) {
          if (cursor >= targetDur) break;
          const dur = Math.min(perClip, roundSec(targetDur - cursor));
          if (dur < 0.6) break;
          const clip: StudioClip = {
            id: makeClipId("v"),
            trackId: "V1",
            kind: asset.mediaKind === "VIDEO" ? "video" : "image",
            label: asset.fileName,
            assetId: asset.id,
            startSec: roundSec(cursor),
            durationSec: roundSec(dur),
            trimStartSec: 0,
            speed: 1,
            volume: 1,
            filter: comp.brandStyle.defaultFilter,
            brightness: comp.brandStyle.brightness,
            contrast: comp.brandStyle.contrast,
            saturation: comp.brandStyle.saturation,
            transitionIn: cursor === 0 ? "fade" : "none",
            transitionOut: "none",
          };
          newClips.push(clip);
          affectedClipIds.push(clip.id);
          cursor += dur;
        }
        vTrack.clips = newClips;
        appliedLabels.push(
          `Montaje automático (${newClips.length} clips · ${roundSec(cursor)}s)`
        );
      }
      break;
    }
  }

  return { composition: comp, appliedLabels, affectedClipIds };
}
