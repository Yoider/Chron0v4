"use client";

import React, { useState } from "react";
import type { ContentAsset } from "@/types";
import {
  parseCaptionPresetFromBrandboard,
  type CaptionPreset,
  type StudioBrandboardDto,
  type StudioComposition,
  type StudioFilterPreset,
} from "@/lib/studio/compositionTypes";

interface StudioBrandboardDashboardProps {
  clientName: string;
  blockId: string;
  projectId: string;
  shareToken?: string | null;
  composition: StudioComposition;
  brandboard: StudioBrandboardDto;
  assets: ContentAsset[];
  exportedAssets: ContentAsset[];
  ffmpegAvailable: boolean;
  onBackToEditor: () => void;
  onSaveBrandboard: (next: StudioBrandboardDto) => Promise<void>;
  onApplyBrandboardToProject: (next: StudioBrandboardDto) => void;
  onExportCompleted: (newAsset: ContentAsset) => void;
}

const FILTER_CARDS: Array<{
  id: StudioFilterPreset;
  name: string;
  desc: string;
}> = [
  { id: "dark-fantasy", name: "Dark-Fantasy Cathedral", desc: "Amatista sombrío + contraste gótico" },
  { id: "cinematic-warm", name: "Cinematic Warm", desc: "Tonos dorados ideales para gastronomía" },
  { id: "nocturno", name: "Nocturno Contraste", desc: "Sombras profundas y foco limpio" },
  { id: "none", name: "Natural", desc: "Color original sin gradación" },
];

export const StudioBrandboardDashboard: React.FC<
  StudioBrandboardDashboardProps
> = ({
  clientName,
  blockId,
  projectId,
  shareToken = null,
  composition,
  brandboard,
  assets,
  exportedAssets,
  ffmpegAvailable,
  onBackToEditor,
  onSaveBrandboard,
  onApplyBrandboardToProject,
  onExportCompleted,
}) => {
  const [draft, setDraft] = useState<StudioBrandboardDto>(brandboard);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const captionPreset = parseCaptionPresetFromBrandboard(
    draft.captionStyleJson
  );

  const setCaptionPreset = (preset: CaptionPreset) => {
    setDraft((prev) => ({
      ...prev,
      captionStyleJson: JSON.stringify({ preset }),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      await onSaveBrandboard(draft);
      setStatusMsg("Brandboard guardado para este cliente.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Error guardando");
    } finally {
      setSaving(false);
    }
  };

  const handleRenderExport = async () => {
    if (exporting) return;
    setExporting(true);
    setStatusMsg(null);
    try {
      const studioQuery = shareToken
        ? `?shareToken=${encodeURIComponent(shareToken)}`
        : "";
      const res = await fetch(`/api/studio/${blockId}/export${studioQuery}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, composition }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: { asset: ContentAsset };
      };
      if (!res.ok || !json.success || !json.data) {
        setStatusMsg(json.error || "No se pudo renderizar el MP4.");
        return;
      }
      onExportCompleted(json.data.asset);
      setStatusMsg(
        `Exportado "${json.data.asset.fileName}" y guardado en /Exports.`
      );
    } catch {
      setStatusMsg("Error de red durante la exportación.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#07050c] p-4 lg:p-6">
      {/* Contextual Top Bar */}
      <div className="bg-[#1d1a23] border border-[#4a454d] rounded-[10px] px-4 py-3 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToEditor}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] stitch-headline-sm text-[#ccc4ce] hover:text-[#e7e0ec] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">
              arrow_back
            </span>
            <span>Volver al Editor</span>
          </button>
          <span className="stitch-data-mono text-[#9c8bb8]">/</span>
          <h2 className="stitch-headline-md text-[#e7e0ec] truncate">
            Brandboard &amp; Export · {clientName}
          </h2>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="px-4 py-2 rounded-[6px] bg-[#d7bdec] text-[#3b284e] stitch-headline-sm uppercase shadow-[2px_2px_0px_#07050c] hover:brightness-110 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <span className="material-symbols-outlined text-[16px]">save</span>
          <span>{saving ? "Guardando..." : "Guardar Brandboard"}</span>
        </button>
      </div>

      {statusMsg && (
        <div className="mb-5 px-4 py-2.5 rounded-[8px] bg-[#1b082d] border border-[#d7bdec]/50 stitch-body-sm text-[#e7e0ec] flex items-center justify-between">
          <span>{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="stitch-label-micro text-[#d7bdec] cursor-pointer"
          >
            OK
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 2/3: Brandboard Configuration */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          {/* 1. Identity & Brand Palette */}
          <article className="bg-[#211e27] border border-[#4a454d] rounded-[10px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#d7bdec] text-[20px]">
                  palette
                </span>
                <h3 className="stitch-headline-md text-[#e7e0ec]">
                  Identidad &amp; Paleta de Marca
                </h3>
              </div>
              <span className="stitch-data-mono text-[11px] text-[#ccc4ce]">
                TOKENS_CLIENTE
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <label className="flex flex-col gap-1.5 p-3 rounded-[8px] bg-[#1d1a23] border border-[#4a454d] cursor-pointer">
                <input
                  type="color"
                  value={draft.primaryColor}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, primaryColor: e.target.value }))
                  }
                  className="w-full h-10 bg-transparent cursor-pointer"
                />
                <span className="stitch-data-mono text-[12px] text-[#e7e0ec] uppercase">
                  {draft.primaryColor}
                </span>
                <span className="stitch-body-sm text-[#ccc4ce]">Base / Fondo</span>
              </label>

              <label className="flex flex-col gap-1.5 p-3 rounded-[8px] bg-[#1d1a23] border border-[#4a454d] cursor-pointer">
                <input
                  type="color"
                  value={draft.accentColor}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, accentColor: e.target.value }))
                  }
                  className="w-full h-10 bg-transparent cursor-pointer"
                />
                <span className="stitch-data-mono text-[12px] text-[#e7e0ec] uppercase">
                  {draft.accentColor}
                </span>
                <span className="stitch-body-sm text-[#ccc4ce]">Acento CTA</span>
              </label>

              <label className="flex flex-col gap-1.5 p-3 rounded-[8px] bg-[#1d1a23] border border-[#4a454d] cursor-pointer">
                <input
                  type="color"
                  value={draft.tertiaryColor}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, tertiaryColor: e.target.value }))
                  }
                  className="w-full h-10 bg-transparent cursor-pointer"
                />
                <span className="stitch-data-mono text-[12px] text-[#e7e0ec] uppercase">
                  {draft.tertiaryColor}
                </span>
                <span className="stitch-body-sm text-[#ccc4ce]">Subtítulos</span>
              </label>

              <div className="flex flex-col justify-between p-3 rounded-[8px] bg-[#1d1a23] border border-[#4a454d]">
                <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                  Tipografía
                </span>
                <select
                  value={draft.fontFamily}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, fontFamily: e.target.value }))
                  }
                  className="bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2.5 py-2 stitch-body-sm text-[#e7e0ec] outline-none"
                >
                  <option value="Silkscreen">Silkscreen</option>
                  <option value="Inter">Inter Modern</option>
                  <option value="JetBrains Mono">JetBrains Mono</option>
                </select>
              </div>
            </div>
          </article>

          {/* 2. Subtitles & Look Presets */}
          <article className="bg-[#211e27] border border-[#4a454d] rounded-[10px] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#d1c5b6] text-[20px]">
                subtitles
              </span>
              <h3 className="stitch-headline-md text-[#e7e0ec]">
                Subtítulos &amp; Color Grading (FFmpeg)
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  { id: "dark-fantasy-lilac", label: "Dark-Fantasy Lila" },
                  { id: "reels-bone", label: "Reels Dinámico Hueso" },
                  { id: "minimal-clean", label: "Minimal Limpio" },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setCaptionPreset(preset.id)}
                  className={`p-3 rounded-[8px] border text-left transition-all cursor-pointer ${
                    captionPreset === preset.id
                      ? "bg-[#1b082d] border-[#d7bdec] text-[#e7e0ec]"
                      : "bg-[#1d1a23] border-[#4a454d] text-[#ccc4ce] hover:bg-[#2c2832]"
                  }`}
                >
                  <span className="stitch-headline-sm block">{preset.label}</span>
                  <span className="stitch-data-mono text-[11px] text-[#9c8bb8]">
                    {preset.id}
                  </span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {FILTER_CARDS.map((f) => {
                const selected = draft.defaultFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, defaultFilter: f.id }))
                    }
                    className={`p-3 rounded-[8px] border text-left transition-all cursor-pointer ${
                      selected
                        ? "bg-[#1b082d] border-[#d7bdec]"
                        : "bg-[#1d1a23] border-[#4a454d] hover:bg-[#2c2832]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="stitch-headline-sm text-[#e7e0ec]">
                        {f.name}
                      </span>
                      {selected && (
                        <span className="material-symbols-outlined text-[16px] text-[#d7bdec] ms-fill">
                          check_circle
                        </span>
                      )}
                    </div>
                    <p className="stitch-body-sm text-[#ccc4ce] mt-1">{f.desc}</p>
                  </button>
                );
              })}
            </div>
          </article>

          {/* 3. AI Pacing, Watermark & Apply */}
          <article className="bg-[#211e27] border border-[#4a454d] rounded-[10px] p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block stitch-label-micro uppercase text-[#ccc4ce] mb-1.5">
                  Ritmo de edición IA
                </label>
                <select
                  value={draft.pacingPreset}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, pacingPreset: e.target.value }))
                  }
                  className="w-full bg-[#100d15] border border-[#4a454d] rounded-[6px] px-3 py-2 stitch-body-sm text-[#e7e0ec] outline-none"
                >
                  <option value="reels-fast">Reels Rápido (1.5s / corte)</option>
                  <option value="storytelling">Storytelling (3s / corte)</option>
                  <option value="youtube-calm">YouTube Pausado (5s+)</option>
                </select>
              </div>

              <div>
                <label className="block stitch-label-micro uppercase text-[#ccc4ce] mb-1.5">
                  Logo / Marca de agua
                </label>
                <select
                  value={draft.watermarkAssetId ?? ""}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      watermarkAssetId: e.target.value || null,
                    }))
                  }
                  className="w-full bg-[#100d15] border border-[#4a454d] rounded-[6px] px-3 py-2 stitch-body-sm text-[#e7e0ec] outline-none"
                >
                  <option value="">Sin marca de agua</option>
                  {assets
                    .filter((a) => a.mediaKind === "PHOTO")
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.fileName}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block stitch-label-micro uppercase text-[#ccc4ce] mb-1.5">
                Prompt base de estilo para el Copiloto IA
              </label>
              <textarea
                rows={3}
                value={draft.stylePrompt ?? ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, stylePrompt: e.target.value }))
                }
                className="w-full bg-[#100d15] border border-[#4a454d] focus:border-[#d7bdec] rounded-[6px] p-3 stitch-body-sm text-[#e7e0ec] outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onApplyBrandboardToProject(draft);
                  setStatusMsg(
                    "Brandboard aplicado al proyecto actual (puedes deshacer con Undo)."
                  );
                }}
                className="px-4 py-2.5 rounded-[8px] bg-[#d7bdec] text-[#3b284e] stitch-headline-sm uppercase shadow-[2px_2px_0px_#07050c] hover:brightness-110 cursor-pointer"
              >
                Aplicar Brandboard al proyecto actual
              </button>
            </div>
          </article>
        </div>

        {/* Right 1/3: FFmpeg MP4 Export Engine */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          <article className="bg-[#211e27] border border-[#4a454d] rounded-[10px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#d7bdec] text-[20px]">
                  movie_creation
                </span>
                <h3 className="stitch-headline-md text-[#e7e0ec]">
                  Exportación MP4
                </h3>
              </div>
              <span
                className={`px-2 py-0.5 rounded-[4px] stitch-label-micro uppercase ${
                  ffmpegAvailable
                    ? "bg-[#1b082d] text-[#d7bdec]"
                    : "bg-[#161109] text-[#d1c5b6]"
                }`}
              >
                {ffmpegAvailable ? "FFmpeg OK" : "Solo Docker"}
              </span>
            </div>

            <div className="space-y-2 bg-[#100d15] border border-[#4a454d] rounded-[8px] p-3 stitch-data-mono text-[12px]">
              <div className="flex justify-between">
                <span className="text-[#9c8bb8]">Formato:</span>
                <span className="text-[#e7e0ec]">MP4 H.264</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9c8bb8]">Resolución:</span>
                <span className="text-[#e7e0ec]">
                  {composition.meta.width}×{composition.meta.height} (
                  {composition.meta.aspectRatio})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9c8bb8]">FPS:</span>
                <span className="text-[#e7e0ec]">{composition.meta.fps} fps</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9c8bb8]">Destino:</span>
                <span className="text-[#d7bdec]">/Exports</span>
              </div>
            </div>

            {!ffmpegAvailable && (
              <p className="stitch-body-sm text-[#d1c5b6] bg-[#161109] border border-[#71685c] rounded-[6px] p-3">
                FFmpeg no detectado en este PC local. Al subir a producción (Docker) el botón exportará MP4 nativamente a `/Exports`.
              </p>
            )}

            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleRenderExport()}
              className="w-full py-3 rounded-[8px] bg-[#d7bdec] text-[#3b284e] stitch-headline-sm uppercase shadow-[2px_2px_0px_#07050c] hover:brightness-110 cursor-pointer disabled:opacity-60"
            >
              {exporting ? "Renderizando MP4..." : "Renderizar y Guardar MP4"}
            </button>
          </article>

          {/* Recent Exported MP4s */}
          <article className="bg-[#211e27] border border-[#4a454d] rounded-[10px] p-5 space-y-3">
            <h4 className="stitch-headline-sm text-[#e7e0ec] uppercase">
              Renders en /Exports ({exportedAssets.length})
            </h4>
            {exportedAssets.length === 0 ? (
              <p className="stitch-body-sm text-[#ccc4ce]">
                Todavía no hay vídeos exportados en esta carpeta.
              </p>
            ) : (
              <div className="space-y-2">
                {exportedAssets.map((exp) => (
                  <div
                    key={exp.id}
                    className="p-2.5 rounded-[6px] bg-[#1d1a23] border border-[#4a454d] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="stitch-data-mono text-[12px] text-[#e7e0ec] truncate">
                        {exp.fileName}
                      </p>
                      <span className="stitch-body-sm text-[#9c8bb8]">
                        {(exp.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                      </span>
                    </div>
                    <a
                      href={
                        shareToken
                          ? `/api/media/${exp.id}?download=1&shareToken=${encodeURIComponent(
                              shareToken
                            )}`
                          : `/api/media/${exp.id}?download=1`
                      }
                      download={exp.fileName}
                      className="px-2.5 py-1 rounded-[4px] bg-[#1b082d] border border-[#4a454d] text-[#d7bdec] stitch-label-micro uppercase shrink-0"
                    >
                      Descargar
                    </a>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      </div>
    </div>
  );
};
