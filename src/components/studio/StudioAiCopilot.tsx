"use client";

import React, { useEffect, useRef, useState } from "react";
import type { ContentAsset, ContentFolder } from "@/types";
import type {
  StudioBrandboardDto,
  StudioComposition,
} from "@/lib/studio/compositionTypes";
import type { CullingProposal } from "@/lib/studio/burstCulling";
import type {
  ClientReferenceVideoDto,
  ReferenceTraitCategory,
  ViralTrendBrief,
} from "@/lib/studio/referenceVideoAnalyzer";
import type { GrillSceneProposal } from "@/app/api/studio/[blockId]/ai/route";
import type { StudioChatThreadDto } from "@/app/api/studio/[blockId]/threads/route";

const WELCOME_MSG_BASE =
  "Soy tu Copiloto IA de Chron_0V4 Studio. Sube vídeos de referencia arriba para extraer sus recortes, tipografías y zooms, analiza tendencias virales o inicia Director IA (Grill-me) para crear tu guión en S1 escena por escena.";

export interface CopilotOperationBadge {
  id: string;
  label: string;
  clipIds: string[];
}

export interface TrashProposal {
  assetIds: string[];
  reason: string;
}

export interface MediaStatePayload {
  folders: ContentFolder[];
  assets: ContentAsset[];
  trashedAssets: ContentAsset[];
}

export interface StudioChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  operations?: CopilotOperationBadge[];
  cullingProposal?: CullingProposal | null;
  trashProposal?: TrashProposal | null;
  trendBrief?: ViralTrendBrief | null;
  grillProposal?: GrillSceneProposal | null;
  resolvedActionLabel?: string;
}

const TRAIT_CAT_LABEL: Record<ReferenceTraitCategory, string> = {
  cuts: "Cortes",
  typography: "Tipografía",
  zoom: "Zoom",
  hook: "Hook",
  color: "Color",
  audio: "Audio",
  pacing: "Ritmo",
};

function TrendBriefCard({ brief }: { brief: ViralTrendBrief }) {
  return (
    <div className="rounded-[6px] bg-[#100d15] border border-[#38bdf8]/40 p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="stitch-label-micro uppercase text-[#7dd3fc] flex items-center gap-1">
          <span className="material-symbols-outlined text-[13px]">trending_up</span>
          Tendencias · {brief.platform}
        </span>
        <span className="stitch-data-mono text-[#d1c5b6] truncate max-w-[160px]">
          {brief.concept}
        </span>
      </div>

      {brief.algorithmInsights.length > 0 && (
        <div className="space-y-1">
          <span className="stitch-label-micro uppercase text-[#9c8bb8]">
            Claves del algoritmo
          </span>
          <ul className="space-y-0.5 pl-3 list-disc">
            {brief.algorithmInsights.slice(0, 4).map((ins, i) => (
              <li key={i} className="stitch-body-sm text-[#e7e0ec] leading-snug">
                {ins}
              </li>
            ))}
          </ul>
        </div>
      )}

      {brief.viralFormats.length > 0 && (
        <div className="space-y-1.5">
          <span className="stitch-label-micro uppercase text-[#9c8bb8]">
            Formatos ganadores
          </span>
          {brief.viralFormats.slice(0, 3).map((fmt, i) => (
            <div
              key={i}
              className="p-1.5 rounded-[5px] bg-[#1d1a23] border border-[#4a454d]/80 space-y-0.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="stitch-data-mono text-[#d7bdec] font-semibold truncate">
                  {fmt.name}
                </span>
                <span className="stitch-label-micro text-[#7dd3fc] shrink-0">
                  {fmt.avgCutSec}
                </span>
              </div>
              <p className="stitch-body-sm text-[#ccc4ce] leading-snug">
                <strong className="text-[#e7e0ec]">Hook:</strong> {fmt.hookFormula}
              </p>
              <p className="stitch-label-micro text-[#9c8bb8] leading-snug">
                {fmt.whyItWorks}
              </p>
            </div>
          ))}
        </div>
      )}

      {brief.sources.length > 0 && (
        <div className="pt-1 border-t border-[#4a454d]/50 flex flex-wrap gap-1.5">
          {brief.sources.map((src, idx) => (
            <a
              key={idx}
              href={src.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-1.5 py-0.5 rounded bg-[#142029] border border-[#38bdf8]/35 text-[#7dd3fc] hover:text-white stitch-label-micro truncate max-w-[180px]"
              title={src.url}
            >
              ↗ {src.title}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function GrillSceneCard({
  proposal,
  assets,
  thumbUrl,
  loading,
  resolvedLabel,
  onApprove,
}: {
  proposal: GrillSceneProposal;
  assets: ContentAsset[];
  thumbUrl: (assetId: string) => string;
  loading: boolean;
  resolvedLabel?: string;
  onApprove: (edited: {
    script: string;
    visual: string;
    chosenOption?: string;
    selectedAssetId?: string;
  }) => void;
}) {
  const [scriptDraft, setScriptDraft] = useState(proposal.proposedScript);
  const [visualDraft, setVisualDraft] = useState(proposal.proposedVisual);
  const [chosenOption, setChosenOption] = useState<string | undefined>(undefined);
  const [selectedAssetId, setSelectedAssetId] = useState<string | undefined>(
    proposal.optionItems?.find((o) => o.assetId)?.assetId ??
      proposal.suggestedAssetIds[0]
  );
  const [showAssetPicker, setShowAssetPicker] = useState(false);
  const [assetFilter, setAssetFilter] = useState("");

  const pickedAsset = selectedAssetId
    ? assets.find((a) => a.id === selectedAssetId)
    : undefined;

  const filteredPickerAssets = showAssetPicker
    ? assets
        .filter((a) => {
          if (a.mediaKind !== "PHOTO" && a.mediaKind !== "VIDEO") return false;
          const q = assetFilter.trim().toLowerCase();
          if (!q) return true;
          return (
            a.fileName.toLowerCase().includes(q) ||
            (a.aiSummary ?? "").toLowerCase().includes(q) ||
            (a.caption ?? "").toLowerCase().includes(q)
          );
        })
        .slice(0, 24)
    : [];

  return (
    <div className="rounded-[6px] bg-[#100d15] border border-[#38bdf8]/50 p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="px-1.5 py-0.5 rounded bg-[#142029] border border-[#38bdf8]/45 stitch-label-micro uppercase text-[#7dd3fc]">
          Escena {proposal.sceneIndex}/{proposal.totalScenes} ·{" "}
          {proposal.role.toUpperCase()} · {proposal.durationSec}s
        </span>
        {proposal.referenceTag && (
          <span className="stitch-label-micro text-[#d7bdec] truncate max-w-[140px]">
            Ref: {proposal.referenceTag}
          </span>
        )}
      </div>

      <p className="stitch-data-mono text-[#e7e0ec] font-semibold">
        {proposal.title}
      </p>
      <p className="stitch-body-sm text-[#7dd3fc] leading-snug">
        {proposal.question}
      </p>

      {!resolvedLabel &&
      proposal.optionItems &&
      proposal.optionItems.length > 0 ? (
        <div className="space-y-1.5">
          {proposal.optionItems.map((item, idx) => {
            const active =
              chosenOption === item.label ||
              (item.assetId !== undefined && selectedAssetId === item.assetId);
            const verifiedText =
              item.verifiedSummary ||
              (item.assetId
                ? assets.find((a) => a.id === item.assetId)?.aiSummary ?? undefined
                : undefined);
            return (
              <button
                key={`${item.label}_${idx}`}
                type="button"
                disabled={loading}
                onClick={() => {
                  setChosenOption(item.label);
                  if (item.assetId) setSelectedAssetId(item.assetId);
                  if (item.visualNote) {
                    setVisualDraft(item.visualNote);
                  } else {
                    setVisualDraft((prev) =>
                      prev.includes(item.label)
                        ? prev
                        : `${item.label} — ${prev}`.slice(0, 500)
                    );
                  }
                }}
                className={`w-full p-1.5 rounded-[5px] border flex items-center gap-2 text-left transition-colors cursor-pointer ${
                  active
                    ? "bg-[#142029] border-[#38bdf8] ring-1 ring-[#38bdf8]/50"
                    : "bg-[#1d1a23] border-[#4a454d] hover:border-[#38bdf8]/60"
                }`}
              >
                {item.assetId && (
                  <div className="w-14 h-14 rounded-[4px] overflow-hidden border border-[#4a454d] shrink-0 bg-[#07050c]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={thumbUrl(item.assetId)}
                      alt={item.label}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p
                    className={`stitch-label-micro leading-snug ${
                      active ? "text-[#7dd3fc]" : "text-[#e7e0ec]"
                    }`}
                  >
                    {item.label}
                  </p>
                  {item.visualNote && (
                    <p className="stitch-body-sm text-[#ccc4ce] leading-tight line-clamp-2">
                      {item.visualNote}
                    </p>
                  )}
                  {verifiedText && (
                    <p className="stitch-label-micro text-[#9c8bb8] leading-tight line-clamp-1">
                      👁 {verifiedText}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        proposal.options.length > 0 &&
        !resolvedLabel && (
          <div className="flex flex-wrap gap-1">
            {proposal.options.map((opt) => {
              const active = chosenOption === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setChosenOption(opt);
                    setVisualDraft((prev) =>
                      prev.includes(opt) ? prev : `${opt} — ${prev}`.slice(0, 500)
                    );
                  }}
                  className={`px-2 py-1 rounded-[4px] border stitch-label-micro text-left transition-colors cursor-pointer ${
                    active
                      ? "bg-[#142029] border-[#38bdf8] text-[#7dd3fc]"
                      : "bg-[#1d1a23] border-[#4a454d] text-[#ccc4ce] hover:border-[#38bdf8]/60"
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        )
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-1.5 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="stitch-label-micro text-[#9c8bb8]">
              Tomas reales:
            </span>
            {proposal.suggestedAssetIds.slice(0, 5).map((id) => {
              const isPicked = selectedAssetId === id;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={Boolean(resolvedLabel) || loading}
                  onClick={() => setSelectedAssetId(id)}
                  title="Seleccionar esta toma real para V1"
                  className={`w-10 h-10 rounded-[4px] overflow-hidden border transition-all cursor-pointer ${
                    isPicked
                      ? "border-[#38bdf8] ring-2 ring-[#38bdf8]/60 scale-105"
                      : "border-[#4a454d] opacity-80 hover:opacity-100"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={thumbUrl(id)}
                    alt="Toma real"
                    className="w-full h-full object-cover"
                  />
                </button>
              );
            })}
          </div>

          {!resolvedLabel && assets.length > 0 && (
            <button
              type="button"
              disabled={loading}
              onClick={() => setShowAssetPicker((v) => !v)}
              className="px-2 py-0.5 rounded-[4px] bg-[#1b082d] hover:bg-[#2c1545] border border-[#d7bdec]/50 stitch-label-micro uppercase text-[#d7bdec] cursor-pointer"
            >
              {showAssetPicker ? "Cerrar" : "Cambiar toma"}
            </button>
          )}
        </div>

        {pickedAsset && (
          <p className="stitch-label-micro text-[#7dd3fc] truncate">
            Seleccionada: {pickedAsset.fileName}
            {pickedAsset.aiSummary ? ` · ${pickedAsset.aiSummary}` : ""}
          </p>
        )}

        {showAssetPicker && !resolvedLabel && (
          <div className="p-2 rounded-[5px] bg-[#161220] border border-[#4a454d] space-y-1.5">
            <input
              type="text"
              value={assetFilter}
              onChange={(e) => setAssetFilter(e.target.value)}
              placeholder="Filtrar por nombre o qué se ve (ej. empanada, VID...)"
              className="w-full bg-[#100d15] border border-[#4a454d] focus:border-[#d7bdec] rounded-[4px] px-2 py-1 stitch-body-sm text-[#e7e0ec] placeholder-[#9c8bb8] outline-none"
            />
            <div className="grid grid-cols-4 gap-1 max-h-36 overflow-y-auto">
              {filteredPickerAssets.map((a) => {
                const isPicked = selectedAssetId === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    title={`${a.fileName}${a.aiSummary ? ` — ${a.aiSummary}` : ""}`}
                    onClick={() => {
                      setSelectedAssetId(a.id);
                      setChosenOption(`Toma manual: ${a.fileName}`);
                      setShowAssetPicker(false);
                    }}
                    className={`relative aspect-square rounded-[4px] overflow-hidden border cursor-pointer ${
                      isPicked
                        ? "border-[#38bdf8] ring-2 ring-[#38bdf8]/60"
                        : "border-[#4a454d] hover:border-[#d7bdec]"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={thumbUrl(a.id)}
                      alt={a.fileName}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-0 inset-x-0 bg-[#07050c]/80 text-[8px] font-mono text-[#e7e0ec] truncate px-0.5">
                      {a.fileName}
                    </span>
                  </button>
                );
              })}
              {filteredPickerAssets.length === 0 && (
                <p className="col-span-4 stitch-label-micro text-[#9c8bb8] py-2 text-center">
                  Sin coincidencias.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {resolvedLabel ? (
        <p className="stitch-data-mono text-[#7dd3fc] bg-[#142029] px-2 py-1 rounded-[4px] border border-[#38bdf8]/40">
          ✓ {resolvedLabel}
        </p>
      ) : (
        <div className="space-y-1.5">
          <label className="block">
            <span className="stitch-label-micro uppercase text-[#9c8bb8]">
              Guión / Copy (editable)
            </span>
            <textarea
              rows={2}
              value={scriptDraft}
              onChange={(e) => setScriptDraft(e.target.value)}
              className="w-full mt-0.5 bg-[#1d1a23] border border-[#4a454d] focus:border-[#38bdf8] rounded-[5px] p-1.5 stitch-body-sm text-[#e7e0ec] outline-none"
            />
          </label>
          <label className="block">
            <span className="stitch-label-micro uppercase text-[#9c8bb8]">
              Dirección visual / Recorte (editable)
            </span>
            <textarea
              rows={2}
              value={visualDraft}
              onChange={(e) => setVisualDraft(e.target.value)}
              className="w-full mt-0.5 bg-[#1d1a23] border border-[#4a454d] focus:border-[#38bdf8] rounded-[5px] p-1.5 stitch-body-sm text-[#e7e0ec] outline-none"
            />
          </label>
          <button
            type="button"
            disabled={loading}
            onClick={() =>
              onApprove({
                script: scriptDraft.trim() || proposal.proposedScript,
                visual: visualDraft.trim() || proposal.proposedVisual,
                chosenOption,
                selectedAssetId,
              })
            }
            className="w-full py-1.5 px-2.5 rounded-[5px] bg-[#38bdf8] text-[#082032] font-semibold stitch-label-micro uppercase cursor-pointer hover:brightness-110 disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[14px]">
              playlist_add_check
            </span>
            <span>
              Aprobar escena → S1{" "}
              {proposal.sceneIndex >= proposal.totalScenes
                ? "y montar vídeo"
                : `(siguiente ${proposal.sceneIndex + 1}/${proposal.totalScenes})`}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

interface StudioAiCopilotProps {
  blockId: string;
  projectId: string;
  shareToken?: string | null;
  composition: StudioComposition;
  folders: ContentFolder[];
  assets?: ContentAsset[];
  canUndo: boolean;
  onUndo: () => void;
  onAiCompositionApplied: (
    nextComp: StudioComposition,
    affectedClipIds: string[]
  ) => void;
  onFocusClip?: (clipId: string) => void;
  onBrandboardUpdated?: (nextBrandboard: StudioBrandboardDto) => void;
  onMediaLibraryUpdated?: (nextState: MediaStatePayload) => void;
  onTrashAssets: (assetIds: string[]) => Promise<void>;
  onMoveAssets: (assetIds: string[], folderId: string | null) => Promise<void>;
}

interface CopilotActionItem {
  cmd: string;
  label: string;
  description: string;
  icon: string;
  accent: "cyan" | "purple" | "neutral";
  action?: "clean";
  prompt?: string;
}

const COPILOT_ACTIONS: CopilotActionItem[] = [
  {
    cmd: "/grill",
    label: "Director IA (Grill-me)",
    description: "Diseña el guión S1 escena a escena con tomas reales",
    icon: "movie_edit",
    accent: "cyan",
    prompt:
      "Activa el modo Director IA (/grill-me): primero investiga tendencias en internet para este cliente/concepto con research_viral_trends, inspecciona el catálogo visual real de Raíz del bloque y los rasgos activos de mis vídeos de referencia, y propón la escena 1 basada en archivos reales para validarla hacia S1.",
  },
  {
    cmd: "/indexar",
    label: "Indexar Medios",
    description: "Analiza visualmente tomas nuevas de Raíz del bloque",
    icon: "image_search",
    accent: "cyan",
    prompt:
      "Ejecuta index_root_media para analizar visualmente hasta 16 archivos nuevos de Raíz del bloque y dime qué tomas reales tenemos disponibles.",
  },
  {
    cmd: "/tendencias",
    label: "Tendencias",
    description: "Busca formatos y hooks virales actuales",
    icon: "trending_up",
    accent: "cyan",
    prompt:
      "Investiga con research_viral_trends qué formatos, ganchos y ritmo del algoritmo están funcionando hoy para el concepto de este cliente.",
  },
  {
    cmd: "/limpiar",
    label: "Limpiar ráfagas",
    description: "Conserva Top 3 fotos por escena y sugiere descartes",
    icon: "cleaning_services",
    accent: "purple",
    action: "clean",
  },
  {
    cmd: "/montaje",
    label: "Montaje 15s",
    description: "Arma un montaje dinámico automático de 15 segundos",
    icon: "auto_fix_high",
    accent: "neutral",
    prompt:
      "Crea un montaje dinámico de 15 segundos usando los archivos de la carpeta.",
  },
  {
    cmd: "/subtitulos",
    label: "Añadir subtítulos",
    description: "Inserta título gancho inicial y CTA final en T1",
    icon: "subtitles",
    accent: "neutral",
    prompt:
      "Añade un título llamativo al principio del vídeo y un subtítulo de llamada a la acción al final.",
  },
  {
    cmd: "/branding",
    label: "Aplicar Brandboard",
    description: "Sincroniza tipografías, colores y look de marca",
    icon: "palette",
    accent: "neutral",
    prompt:
      "Aplica el estilo visual del Brandboard del cliente a todos los clips y textos.",
  },
  {
    cmd: "/look",
    label: "Look Dark-Fantasy",
    description: "Aplica filtro Dark-Fantasy y fade inicial al montaje",
    icon: "contrast",
    accent: "neutral",
    prompt:
      "Aplica el filtro dark-fantasy y transición fade inicial al montaje.",
  },
];

function renderInlineMarkdown(line: string): React.ReactNode[] {
  const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded-[4px] bg-[#100d15] border border-[#4a454d]/80 font-mono text-[11px] text-[#d7bdec]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function RichMessageText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: Array<
    | { kind: "list"; items: string[] }
    | { kind: "line"; value: string }
  > = [];

  for (const rawLine of lines) {
    const bulletMatch = rawLine.match(/^\s*[-*]\s+(.+)$/);
    if (bulletMatch) {
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "list") {
        prev.items.push(bulletMatch[1]);
      } else {
        blocks.push({ kind: "list", items: [bulletMatch[1]] });
      }
    } else {
      blocks.push({ kind: "line", value: rawLine });
    }
  }

  return (
    <div className="stitch-body-sm text-[#e7e0ec] space-y-1 leading-relaxed break-words">
      {blocks.map((block, idx) => {
        if (block.kind === "list") {
          return (
            <ul key={idx} className="list-disc pl-4 space-y-0.5 my-0.5">
              {block.items.map((item, j) => (
                <li key={j} className="leading-relaxed">
                  {renderInlineMarkdown(item)}
                </li>
              ))}
            </ul>
          );
        }
        if (!block.value.trim()) {
          return <div key={idx} className="h-1" />;
        }
        return (
          <p key={idx} className="leading-relaxed">
            {renderInlineMarkdown(block.value)}
          </p>
        );
      })}
    </div>
  );
}

export const StudioAiCopilot: React.FC<StudioAiCopilotProps> = ({
  blockId,
  projectId,
  shareToken = null,
  composition,
  folders,
  assets = [],
  canUndo,
  onUndo,
  onAiCompositionApplied,
  onFocusClip,
  onBrandboardUpdated,
  onMediaLibraryUpdated,
  onTrashAssets,
  onMoveAssets,
}) => {
  const [threads, setThreads] = useState<StudioChatThreadDto[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [renamingThread, setRenamingThread] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmClearThread, setConfirmClearThread] = useState(false);
  const [clearingThread, setClearingThread] = useState(false);
  const [messages, setMessages] = useState<StudioChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: WELCOME_MSG_BASE,
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [showCleanPopup, setShowCleanPopup] = useState(false);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [slashActiveIndex, setSlashActiveIndex] = useState(0);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [attachedAssets, setAttachedAssets] = useState<ContentAsset[]>([]);
  const [composerDragOver, setComposerDragOver] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [confirmingMsgId, setConfirmingMsgId] = useState<string | null>(null);
  const [busyCardMsgId, setBusyCardMsgId] = useState<string | null>(null);
  const [moveFolderByMsg, setMoveFolderByMsg] = useState<Record<string, string>>(
    {}
  );

  // Cerebro de Vídeos de Referencia
  const [references, setReferences] = useState<ClientReferenceVideoDto[]>([]);
  const [showRefDrawer, setShowRefDrawer] = useState(false);
  const [uploadingRef, setUploadingRef] = useState(false);
  const [refNotes, setRefNotes] = useState("");
  const [refUrl, setRefUrl] = useState("");
  const [refError, setRefError] = useState<string | null>(null);
  const refFileInputRef = useRef<HTMLInputElement | null>(null);

  const msgSeqRef = useRef(0);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesContentRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const abortedByUserRef = useRef(false);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = (behavior: ScrollBehavior = "auto") => {
    const el = scrollContainerRef.current;
    if (!el) return;
    isNearBottomRef.current = true;
    setShowScrollDown(false);
    el.scrollTo({ top: el.scrollHeight, behavior });
  };

  useEffect(() => {
    if (!isNearBottomRef.current) return;
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, loading]);

  useEffect(() => {
    const contentEl = messagesContentRef.current;
    if (!contentEl || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (!isNearBottomRef.current) return;
      const el = scrollContainerRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    });
    observer.observe(contentEl);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!showActionsMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (
        actionsMenuRef.current &&
        !actionsMenuRef.current.contains(e.target as Node)
      ) {
        setShowActionsMenu(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [showActionsMenu]);

  const studioQuery = shareToken
    ? `?shareToken=${encodeURIComponent(shareToken)}`
    : "";

  const mapThreadMessages = (
    thread: StudioChatThreadDto
  ): StudioChatMessage[] => {
    if (!thread.messages || thread.messages.length === 0) {
      return [
        {
          id: "welcome",
          role: "assistant",
          text: thread.isDefault
            ? WELCOME_MSG_BASE
            : `Micro-chat "${thread.title}". El contexto del timeline, carpetas y Cerebro de Referencias sigue compartido con tu proyecto.`,
        },
      ];
    }
    return thread.messages.map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text,
      operations: m.meta?.operations,
      cullingProposal: (m.meta?.cullingProposal as CullingProposal | null) ?? null,
      trashProposal: (m.meta?.trashProposal as TrashProposal | null) ?? null,
      trendBrief: (m.meta?.trendBrief as ViralTrendBrief | null) ?? null,
      grillProposal: (m.meta?.grillProposal as GrillSceneProposal | null) ?? null,
      resolvedActionLabel: m.meta?.resolvedActionLabel,
    }));
  };

  useEffect(() => {
    let cancelled = false;
    const loadThreads = async () => {
      setLoadingThreads(true);
      try {
        const qs = new URLSearchParams();
        if (projectId) qs.set("projectId", projectId);
        if (shareToken) qs.set("shareToken", shareToken);
        const res = await fetch(
          `/api/studio/${blockId}/threads?${qs.toString()}`
        );
        const json = (await res.json()) as {
          success?: boolean;
          data?: StudioChatThreadDto[];
        };
        if (!cancelled && res.ok && json.success && Array.isArray(json.data)) {
          setThreads(json.data);
          const initial =
            json.data.find((t) => t.isDefault) ?? json.data[0] ?? null;
          if (initial) {
            setActiveThreadId(initial.id);
            setMessages(mapThreadMessages(initial));
          }
        }
      } catch {
        // fallback silently to in-memory welcome
      } finally {
        if (!cancelled) setLoadingThreads(false);
      }
    };
    void loadThreads();
    return () => {
      cancelled = true;
    };
  }, [blockId, projectId, shareToken]);

  const handleSelectThread = (threadId: string) => {
    const found = threads.find((t) => t.id === threadId);
    if (!found) return;
    setActiveThreadId(found.id);
    setMessages(mapThreadMessages(found));
    setConfirmingMsgId(null);
    setRenamingThread(false);
    setConfirmClearThread(false);
    isNearBottomRef.current = true;
    setShowScrollDown(false);
    requestAnimationFrame(() => scrollToBottom("auto"));
  };

  const handleClearCurrentThread = async () => {
    if (!activeThreadId || clearingThread || loading) return;
    setClearingThread(true);
    try {
      const res = await fetch(`/api/studio/${blockId}/threads${studioQuery}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId: activeThreadId, action: "clear" }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        data?: StudioChatThreadDto;
      };
      if (res.ok && json.success && json.data) {
        setThreads((prev) =>
          prev.map((t) => (t.id === activeThreadId ? json.data! : t))
        );
        setMessages(mapThreadMessages(json.data));
        setConfirmingMsgId(null);
        setConfirmClearThread(false);
        isNearBottomRef.current = true;
        setShowScrollDown(false);
        requestAnimationFrame(() => scrollToBottom("auto"));
      }
    } finally {
      setClearingThread(false);
    }
  };

  const handleCreateMicroChat = async () => {
    if (loading || loadingThreads) return;
    try {
      const res = await fetch(`/api/studio/${blockId}/threads${studioQuery}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        data?: StudioChatThreadDto;
      };
      if (res.ok && json.success && json.data) {
        setThreads((prev) => [json.data!, ...prev]);
        setActiveThreadId(json.data.id);
        setMessages(mapThreadMessages(json.data));
        setRenamingThread(false);
      }
    } catch {
      // ignore
    }
  };

  const handleRenameThread = async () => {
    const cleanTitle = renameDraft.trim();
    if (!activeThreadId || !cleanTitle) {
      setRenamingThread(false);
      return;
    }
    try {
      const res = await fetch(`/api/studio/${blockId}/threads${studioQuery}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId: activeThreadId, title: cleanTitle }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        data?: StudioChatThreadDto;
      };
      if (res.ok && json.success && json.data) {
        setThreads((prev) =>
          prev.map((t) => (t.id === activeThreadId ? json.data! : t))
        );
      }
    } finally {
      setRenamingThread(false);
    }
  };

  const handleDeleteMicroChat = async (threadId: string) => {
    const target = threads.find((t) => t.id === threadId);
    if (!target || target.isDefault) return;
    try {
      const qs = new URLSearchParams({ threadId });
      if (shareToken) qs.set("shareToken", shareToken);
      const res = await fetch(
        `/api/studio/${blockId}/threads?${qs.toString()}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        const remaining = threads.filter((t) => t.id !== threadId);
        setThreads(remaining);
        if (activeThreadId === threadId) {
          const fallback =
            remaining.find((t) => t.isDefault) ?? remaining[0] ?? null;
          if (fallback) {
            setActiveThreadId(fallback.id);
            setMessages(mapThreadMessages(fallback));
          }
        }
      }
    } catch {
      // ignore
    }
  };

  const persistMessageResolution = async (
    messageId: string,
    resolvedActionLabel: string
  ) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId ? { ...m, resolvedActionLabel } : m
      )
    );
    setThreads((prev) =>
      prev.map((t) => ({
        ...t,
        messages: t.messages.map((m) =>
          m.id === messageId
            ? { ...m, meta: { ...m.meta, resolvedActionLabel } }
            : m
        ),
      }))
    );
    if (
      messageId === "welcome" ||
      messageId.startsWith("u_") ||
      messageId.startsWith("a_")
    ) {
      return;
    }
    try {
      await fetch(`/api/studio/${blockId}/threads${studioQuery}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId, resolvedActionLabel }),
      });
    } catch {
      // non-blocking persistence sync
    }
  };

  useEffect(() => {
    let cancelled = false;
    const loadRefs = async () => {
      try {
        const res = await fetch(
          `/api/studio/${blockId}/references${studioQuery}`
        );
        const json = (await res.json()) as {
          success?: boolean;
          data?: ClientReferenceVideoDto[];
        };
        if (!cancelled && res.ok && json.success && Array.isArray(json.data)) {
          setReferences(json.data);
        }
      } catch {
        // non-blocking initial load
      }
    };
    void loadRefs();
    return () => {
      cancelled = true;
    };
  }, [blockId, studioQuery]);

  const handleUploadRefFile = async (file: File) => {
    if (uploadingRef) return;
    setUploadingRef(true);
    setRefError(null);
    setShowRefDrawer(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", file.name.replace(/\.[^.]+$/, ""));
      if (refNotes.trim()) fd.append("userNotes", refNotes.trim());
      if (refUrl.trim()) fd.append("sourceUrl", refUrl.trim());

      const res = await fetch(
        `/api/studio/${blockId}/references${studioQuery}`,
        {
          method: "POST",
          body: fd,
        }
      );
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: ClientReferenceVideoDto;
      };
      if (!res.ok || !json.success || !json.data) {
        setRefError(json.error || "No se pudo analizar el vídeo de referencia.");
        return;
      }
      setReferences((prev) => [json.data!, ...prev]);
      setRefNotes("");
      setRefUrl("");
    } catch {
      setRefError("Error de red subiendo la referencia.");
    } finally {
      setUploadingRef(false);
    }
  };

  const handleCreateNoteRef = async () => {
    if (uploadingRef || (!refNotes.trim() && !refUrl.trim())) return;
    setUploadingRef(true);
    setRefError(null);
    try {
      const res = await fetch(
        `/api/studio/${blockId}/references${studioQuery}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title:
              refNotes.trim().slice(0, 56) || "Referencia por URL / notas",
            sourceUrl: refUrl.trim() || undefined,
            userNotes: refNotes.trim() || undefined,
          }),
        }
      );
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: ClientReferenceVideoDto;
      };
      if (!res.ok || !json.success || !json.data) {
        setRefError(json.error || "No se pudo guardar la referencia.");
        return;
      }
      setReferences((prev) => [json.data!, ...prev]);
      setRefNotes("");
      setRefUrl("");
    } catch {
      setRefError("Error de red guardando la referencia.");
    } finally {
      setUploadingRef(false);
    }
  };

  const handleToggleRefActive = async (refItem: ClientReferenceVideoDto) => {
    try {
      const res = await fetch(
        `/api/studio/${blockId}/references${studioQuery}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            referenceId: refItem.id,
            isActive: !refItem.isActive,
          }),
        }
      );
      const json = (await res.json()) as {
        success?: boolean;
        data?: ClientReferenceVideoDto;
      };
      if (res.ok && json.success && json.data) {
        setReferences((prev) =>
          prev.map((r) => (r.id === refItem.id ? json.data! : r))
        );
      }
    } catch {
      // ignore transient error
    }
  };

  const handleToggleTrait = async (
    refItem: ClientReferenceVideoDto,
    traitId: string
  ) => {
    const nextSelected = refItem.analysis.traits
      .map((t) =>
        t.id === traitId ? { ...t, selected: !t.selected } : t
      )
      .filter((t) => t.selected)
      .map((t) => t.id);

    try {
      const res = await fetch(
        `/api/studio/${blockId}/references${studioQuery}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            referenceId: refItem.id,
            selectedTraitIds: nextSelected,
          }),
        }
      );
      const json = (await res.json()) as {
        success?: boolean;
        data?: ClientReferenceVideoDto;
      };
      if (res.ok && json.success && json.data) {
        setReferences((prev) =>
          prev.map((r) => (r.id === refItem.id ? json.data! : r))
        );
      }
    } catch {
      // ignore transient error
    }
  };

  const handleDeleteRef = async (referenceId: string) => {
    try {
      const qs = new URLSearchParams({ referenceId });
      if (shareToken) qs.set("shareToken", shareToken);
      const res = await fetch(
        `/api/studio/${blockId}/references?${qs.toString()}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setReferences((prev) => prev.filter((r) => r.id !== referenceId));
      }
    } catch {
      // ignore
    }
  };

  const nextMsgId = (prefix: string) => {
    msgSeqRef.current += 1;
    return `${prefix}_${msgSeqRef.current}`;
  };

  const thumbUrl = (assetId: string) => {
    const params = new URLSearchParams({ thumb: "sm" });
    if (shareToken) params.set("shareToken", shareToken);
    return `/api/media/${assetId}?${params.toString()}`;
  };

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;

    const tempUserId = nextMsgId("u");
    const userMsg: StudioChatMessage = {
      id: tempUserId,
      role: "user",
      text: clean,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSlashActiveIndex(0);
    setShowActionsMenu(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    isNearBottomRef.current = true;
    setShowScrollDown(false);
    requestAnimationFrame(() => scrollToBottom("smooth"));
    setLoading(true);

    const controller = new AbortController();
    activeAbortRef.current = controller;
    abortedByUserRef.current = false;
    const timeoutId = setTimeout(() => controller.abort(), 55_000);

    try {
      const res = await fetch(`/api/studio/${blockId}/ai${studioQuery}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: clean,
          projectId,
          threadId: activeThreadId ?? undefined,
          composition,
          history: nextHistory
            .filter((m) => m.id !== "welcome")
            .slice(-8)
            .map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: {
          threadId?: string;
          threadTitle?: string;
          userMessageId?: string;
          assistantMessageId?: string;
          reply: string;
          composition: StudioComposition;
          operations: CopilotOperationBadge[];
          cullingProposal?: CullingProposal | null;
          trashProposal?: TrashProposal | null;
          trendBrief?: ViralTrendBrief | null;
          grillProposal?: GrillSceneProposal | null;
          brandboard?: StudioBrandboardDto | null;
          mediaState?: MediaStatePayload;
        };
      };

      if (!res.ok || !json.success || !json.data) {
        setMessages((prev) => [
          ...prev,
          {
            id: nextMsgId("err"),
            role: "assistant",
            text: json.error || "No pude completar la edición solicitada.",
          },
        ]);
        return;
      }

      const payload = json.data;
      const realUserId = payload.userMessageId || tempUserId;
      const realAssistantId = payload.assistantMessageId || nextMsgId("a");
      const resolvedTid = payload.threadId || activeThreadId || "";

      const affectedIds = payload.operations.flatMap((op) => op.clipIds);
      onAiCompositionApplied(payload.composition, affectedIds);
      if (payload.brandboard && onBrandboardUpdated) {
        onBrandboardUpdated(payload.brandboard);
      }
      if (payload.mediaState && onMediaLibraryUpdated) {
        onMediaLibraryUpdated(payload.mediaState);
      }

      const assistantMsg: StudioChatMessage = {
        id: realAssistantId,
        role: "assistant",
        text: payload.reply,
        operations: payload.operations,
        cullingProposal: payload.cullingProposal ?? null,
        trashProposal: payload.trashProposal ?? null,
        trendBrief: payload.trendBrief ?? null,
        grillProposal: payload.grillProposal ?? null,
      };

      setMessages((prev) => [
        ...prev.map((m) => (m.id === tempUserId ? { ...m, id: realUserId } : m)),
        assistantMsg,
      ]);

      if (resolvedTid) {
        setActiveThreadId(resolvedTid);
        const nowIso = new Date().toISOString();
        setThreads((prev) => {
          const exists = prev.some((t) => t.id === resolvedTid);
          const appendedMsgs = [
            {
              id: realUserId,
              threadId: resolvedTid,
              role: "user" as const,
              text: clean,
              meta: {},
              createdAt: nowIso,
            },
            {
              id: realAssistantId,
              threadId: resolvedTid,
              role: "assistant" as const,
              text: payload.reply,
              meta: {
                operations: payload.operations,
                cullingProposal: payload.cullingProposal ?? null,
                trashProposal: payload.trashProposal ?? null,
                trendBrief: payload.trendBrief ?? null,
                grillProposal: payload.grillProposal ?? null,
              },
              createdAt: nowIso,
            },
          ];
          if (!exists) {
            return [
              {
                id: resolvedTid,
                contentBlockId: blockId,
                videoProjectId: projectId || null,
                title: payload.threadTitle || "Principal",
                isDefault: true,
                createdBy: "Yoider",
                messages: appendedMsgs,
                createdAt: nowIso,
                updatedAt: nowIso,
              },
              ...prev,
            ];
          }
          return prev.map((t) =>
            t.id === resolvedTid
              ? {
                  ...t,
                  title: payload.threadTitle || t.title,
                  updatedAt: nowIso,
                  messages: [...t.messages, ...appendedMsgs],
                }
              : t
          );
        });
      }
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === "AbortError";
      const wasManualStop = isAbort && abortedByUserRef.current;
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId("err"),
          role: "assistant",
          text: wasManualStop
            ? "Generación detenida por el usuario."
            : isAbort
              ? "La consulta superó el tiempo límite (55 s). Reintenta o prueba una instrucción más corta."
              : "Error de red al contactar con el Copiloto IA.",
        },
      ]);
    } finally {
      clearTimeout(timeoutId);
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      abortedByUserRef.current = false;
      setLoading(false);
    }
  };

  const handleStopGeneration = () => {
    if (!loading || !activeAbortRef.current) return;
    abortedByUserRef.current = true;
    activeAbortRef.current.abort();
  };

  const handleCopyMessage = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      setTimeout(() => {
        setCopiedMsgId((cur) => (cur === msgId ? null : cur));
      }, 1500);
    } catch {
      // clipboard unavailable
    }
  };

  const handleRunAction = (item: CopilotActionItem) => {
    setShowActionsMenu(false);
    setInput("");
    setSlashActiveIndex(0);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    if (item.action === "clean") {
      setShowCleanPopup(true);
      return;
    }
    if (item.prompt) {
      void sendPrompt(item.prompt);
    }
  };

  const handleComposerSubmit = () => {
    if (loading) return;
    const clean = input.trim();
    if (!clean && attachedAssets.length === 0) return;

    if (attachedAssets.length > 0) {
      const base = clean || "Analiza y usa estos archivos adjuntos:";
      const attachmentText = attachedAssets
        .map((a) => `@${a.fileName} (assetId:${a.id})`)
        .join(", ");
      setAttachedAssets([]);
      void sendPrompt(`${base}\n[Adjuntos: ${attachmentText}]`);
      return;
    }

    void sendPrompt(clean);
  };

  const isSlashMode =
    !loading &&
    input.startsWith("/") &&
    !input.includes(" ") &&
    !input.includes("\n");
  const slashMatches = isSlashMode
    ? COPILOT_ACTIONS.filter(
        (a) =>
          a.cmd.toLowerCase().includes(input.toLowerCase()) ||
          a.label.toLowerCase().includes(input.slice(1).toLowerCase())
      )
    : [];
  const safeSlashIndex =
    slashMatches.length > 0
      ? Math.min(slashActiveIndex, slashMatches.length - 1)
      : 0;

  const handleApproveGrillScene = async (
    msgId: string,
    proposal: GrillSceneProposal,
    edited: {
      script: string;
      visual: string;
      chosenOption?: string;
      selectedAssetId?: string;
    }
  ) => {
    void persistMessageResolution(
      msgId,
      `Escena ${proposal.sceneIndex}/${proposal.totalScenes} aprobada hacia pista S1.`
    );

    const chosenId = edited.selectedAssetId || proposal.suggestedAssetIds[0];
    const isLast = proposal.sceneIndex >= proposal.totalScenes;
    const prompt = `APRUEBO Escena ${proposal.sceneIndex}/${proposal.totalScenes} ("${
      proposal.title
    }", rol: ${proposal.role}, duración: ${proposal.durationSec}s):
- Guión / Copy final: "${edited.script}"
- Dirección visual / recorte final: "${edited.visual}"${
      edited.chosenOption ? `\n- Opción elegida: ${edited.chosenOption}` : ""
    }${
      chosenId
        ? `\n- Archivo elegido obligatorio para V1: ${chosenId}`
        : proposal.suggestedAssetIds.length > 0
          ? `\n- Archivos sugeridos: ${proposal.suggestedAssetIds.join(", ")}`
          : ""
    }

Ejecuta add_script_block en S1 con estos datos exactos${
      chosenId
        ? `, añade el clip ${chosenId} a la pista V1 con duración ${proposal.durationSec}s (y subtítulo T1 si hay copy)`
        : ""
    } y ${
      isLast
        ? "monta/sincroniza los clips finales en V1 y T1 según el guión S1 completo."
        : `propón ahora la Escena ${proposal.sceneIndex + 1}/${proposal.totalScenes} llamando a propose_grill_scene usando tomas reales de Raíz del bloque.`
    }`;

    await sendPrompt(prompt);
  };

  const handleConfirmTrash = async (msgId: string, assetIds: string[]) => {
    if (busyCardMsgId || assetIds.length === 0) return;
    setBusyCardMsgId(msgId);
    try {
      await onTrashAssets(assetIds);
      setConfirmingMsgId(null);
      await persistMessageResolution(
        msgId,
        `${assetIds.length} foto(s) enviadas a la Papelera (recuperables 7 días).`
      );
    } finally {
      setBusyCardMsgId(null);
    }
  };

  const handleMoveDiscards = async (msgId: string, assetIds: string[]) => {
    const targetId = moveFolderByMsg[msgId];
    if (busyCardMsgId || !targetId || assetIds.length === 0) return;
    setBusyCardMsgId(msgId);
    try {
      await onMoveAssets(assetIds, targetId);
      const targetName =
        folders.find((f) => f.id === targetId)?.name ?? "subcarpeta";
      setConfirmingMsgId(null);
      await persistMessageResolution(
        msgId,
        `${assetIds.length} foto(s) movidas a "${targetName}".`
      );
    } finally {
      setBusyCardMsgId(null);
    }
  };

  return (
    <aside className="flex-1 w-full bg-[#120d1d] flex flex-col min-h-0 overflow-hidden relative">
      {/* Header */}
      <div className="px-3 py-2 bg-[#1d1a23] border-b border-[#4a454d] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="material-symbols-outlined text-[16px] text-[#d7bdec] ms-fill">
            auto_awesome
          </span>
          <span className="stitch-headline-sm text-[#e7e0ec] uppercase truncate">
            Copiloto IA de Edición
          </span>
        </div>
        {canUndo && (
          <button
            type="button"
            onClick={onUndo}
            className="px-2 py-0.5 rounded-[4px] bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] stitch-label-micro text-[#d2c1d6] cursor-pointer shrink-0"
          >
            Deshacer
          </button>
        )}
      </div>

      {/* Persistent Project Thread + Micro-chats Bar */}
      <div className="px-2.5 py-1.5 bg-[#161220] border-b border-[#4a454d]/70 flex items-center gap-1.5 shrink-0">
        {renamingThread ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRenameThread();
            }}
            className="flex-1 min-w-0 flex items-center gap-1"
          >
            <input
              type="text"
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => void handleRenameThread()}
              className="flex-1 min-w-0 bg-[#100d15] border border-[#d7bdec] rounded-[4px] px-1.5 py-0.5 stitch-data-mono text-[11px] text-[#e7e0ec] outline-none"
            />
          </form>
        ) : (
          <select
            aria-label="Hilo o micro-chat activo"
            disabled={loadingThreads || loading}
            value={activeThreadId ?? ""}
            onChange={(e) => handleSelectThread(e.target.value)}
            className="flex-1 min-w-0 bg-[#100d15] border border-[#4a454d] focus:border-[#d7bdec] rounded-[4px] px-2 py-1 stitch-data-mono text-[11px] text-[#e7e0ec] outline-none cursor-pointer"
          >
            {threads.length === 0 ? (
              <option value="">Principal (cargando...)</option>
            ) : (
              threads.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.isDefault ? `★ ${t.title}` : `↳ ${t.title}`} (
                  {t.messages.length})
                </option>
              ))
            )}
          </select>
        )}

        <button
          type="button"
          disabled={loading || loadingThreads}
          onClick={() => void handleCreateMicroChat()}
          title="Nuevo micro-chat para una tarea específica"
          className="px-2 py-1 rounded-[4px] bg-[#1b082d] hover:bg-[#2c1545] border border-[#d7bdec]/55 text-[#d7bdec] stitch-label-micro uppercase inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-45 shrink-0"
        >
          <span className="material-symbols-outlined text-[13px]">add</span>
          <span>Micro</span>
        </button>

        {activeThreadId && !renamingThread && (
          <button
            type="button"
            onClick={() => {
              const cur = threads.find((t) => t.id === activeThreadId);
              if (cur) {
                setRenameDraft(cur.title);
                setRenamingThread(true);
                setConfirmClearThread(false);
              }
            }}
            title="Renombrar hilo"
            className="p-1 rounded-[4px] bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] text-[#ccc4ce] hover:text-[#d7bdec] cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[13px] block">
              edit
            </span>
          </button>
        )}

        {activeThreadId && (
          <button
            type="button"
            disabled={
              loading ||
              clearingThread ||
              (threads.find((t) => t.id === activeThreadId)?.messages.length ??
                0) === 0
            }
            onClick={() => setConfirmClearThread((v) => !v)}
            title="Vaciar mensajes de este chat (conserva tus medios, timeline y referencias)"
            className="p-1 rounded-[4px] bg-[#211e27] hover:bg-[#93000a]/30 border border-[#4a454d] text-[#ccc4ce] hover:text-[#ffb4ab] cursor-pointer disabled:opacity-35 shrink-0"
          >
            <span className="material-symbols-outlined text-[13px] block">
              delete_sweep
            </span>
          </button>
        )}

        {activeThreadId &&
          threads.find((t) => t.id === activeThreadId && !t.isDefault) && (
            <button
              type="button"
              disabled={loading || clearingThread}
              onClick={() => void handleDeleteMicroChat(activeThreadId)}
              title="Eliminar este micro-chat"
              className="p-1 rounded-[4px] bg-[#211e27] hover:bg-[#93000a]/40 border border-[#4a454d] text-[#ccc4ce] hover:text-[#ffb4ab] cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[13px] block">
                delete
              </span>
            </button>
          )}
      </div>

      {confirmClearThread && (
        <div className="px-2.5 py-2 bg-[#231018] border-b border-[#ffb4ab]/45 flex items-center justify-between gap-2 shrink-0">
          <p className="stitch-body-sm text-[#ffb4ab] leading-snug flex-1 min-w-0">
            ¿Vaciar mensajes de este chat? Tus archivos, referencias y timeline
            no se tocarán.
          </p>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={clearingThread}
              onClick={() => void handleClearCurrentThread()}
              className="px-2 py-1 rounded-[4px] bg-[#ffb4ab] text-[#3b0b0c] stitch-label-micro uppercase cursor-pointer disabled:opacity-50"
            >
              {clearingThread ? "..." : "Vaciar"}
            </button>
            <button
              type="button"
              disabled={clearingThread}
              onClick={() => setConfirmClearThread(false)}
              className="px-2 py-1 rounded-[4px] bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] stitch-label-micro uppercase cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Cerebro de Referencias */}
      <div className="border-b border-[#4a454d]/70 bg-[#14101c] shrink-0">
        <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowRefDrawer((v) => !v)}
            className="flex items-center gap-1.5 stitch-label-micro uppercase text-[#d7bdec] hover:text-white cursor-pointer min-w-0"
          >
            <span className="material-symbols-outlined text-[14px]">
              psychology
            </span>
            <span className="truncate">
              Cerebro de Referencias (
              {references.filter((r) => r.isActive).length}/{references.length})
            </span>
            <span className="material-symbols-outlined text-[14px]">
              {showRefDrawer ? "expand_less" : "expand_more"}
            </span>
          </button>

          <button
            type="button"
            disabled={uploadingRef}
            onClick={() => refFileInputRef.current?.click()}
            className="px-2 py-0.5 rounded-[4px] bg-[#1b082d] hover:bg-[#2c1545] border border-[#d7bdec]/55 stitch-label-micro uppercase text-[#d7bdec] cursor-pointer disabled:opacity-50 shrink-0"
          >
            {uploadingRef ? "Analizando..." : "+ Vídeo Ref"}
          </button>

          <input
            ref={refFileInputRef}
            type="file"
            accept="video/*,.mp4,.mov,.webm,.m4v"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void handleUploadRefFile(f);
            }}
          />
        </div>

        {showRefDrawer && (
          <div className="px-2.5 pb-2.5 space-y-2 border-t border-[#4a454d]/50 pt-2 max-h-64 overflow-y-auto">
            <div className="space-y-1.5">
              <input
                type="text"
                value={refNotes}
                onChange={(e) => setRefNotes(e.target.value)}
                placeholder="Qué te gusta: recortes 0.8s, zoom, tipografía..."
                className="w-full bg-[#100d15] border border-[#4a454d] focus:border-[#d7bdec] rounded-[5px] px-2 py-1 stitch-body-sm text-[#e7e0ec] placeholder-[#9c8bb8] outline-none"
              />
              <div className="flex items-center gap-1">
                <input
                  type="url"
                  value={refUrl}
                  onChange={(e) => setRefUrl(e.target.value)}
                  placeholder="URL Reel / TikTok opcional..."
                  className="flex-1 min-w-0 bg-[#100d15] border border-[#4a454d] focus:border-[#d7bdec] rounded-[5px] px-2 py-1 stitch-body-sm text-[#e7e0ec] placeholder-[#9c8bb8] outline-none"
                />
                <button
                  type="button"
                  disabled={uploadingRef || (!refNotes.trim() && !refUrl.trim())}
                  onClick={() => void handleCreateNoteRef()}
                  className="px-2 py-1 rounded-[5px] bg-[#211e27] border border-[#4a454d] hover:border-[#d7bdec] stitch-label-micro uppercase text-[#d2c1d6] cursor-pointer disabled:opacity-40 shrink-0"
                >
                  + Nota
                </button>
              </div>
              {refError && (
                <p className="stitch-label-micro text-[#ffb4ab]">{refError}</p>
              )}
            </div>

            {references.length === 0 ? (
              <p className="stitch-body-sm text-[#9c8bb8]">
                Sube un vídeo de ejemplo (+ Vídeo Ref) para extraer sus
                recortes, tipografía y zooms como chips activables.
              </p>
            ) : (
              <div className="space-y-2">
                {references.map((refItem) => (
                  <div
                    key={refItem.id}
                    className={`p-2 rounded-[6px] border space-y-1.5 ${
                      refItem.isActive
                        ? "bg-[#1d1a23] border-[#d7bdec]/45"
                        : "bg-[#120f18] border-[#4a454d]/60 opacity-65"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="stitch-data-mono text-[#e7e0ec] truncate font-semibold">
                        {refItem.title}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleRefActive(refItem)}
                          className={`px-1.5 py-0.5 rounded-[4px] border stitch-label-micro uppercase cursor-pointer ${
                            refItem.isActive
                              ? "bg-[#1b082d] border-[#d7bdec] text-[#d7bdec]"
                              : "bg-[#211e27] border-[#4a454d] text-[#9c8bb8]"
                          }`}
                        >
                          {refItem.isActive ? "Activo" : "Pausado"}
                        </button>
                        <button
                          type="button"
                          aria-label="Eliminar referencia"
                          onClick={() => void handleDeleteRef(refItem.id)}
                          className="p-0.5 rounded text-[#9c8bb8] hover:text-[#ffb4ab] cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]">
                            delete
                          </span>
                        </button>
                      </div>
                    </div>

                    <p className="stitch-label-micro text-[#ccc4ce] leading-snug">
                      {refItem.analysis.summary}
                    </p>

                    <div className="flex flex-wrap gap-1">
                      {refItem.analysis.traits.map((tr) => (
                        <button
                          key={tr.id}
                          type="button"
                          title={tr.detail}
                          onClick={() => void handleToggleTrait(refItem, tr.id)}
                          className={`px-1.5 py-0.5 rounded-[4px] border stitch-label-micro text-left transition-colors cursor-pointer ${
                            tr.selected
                              ? "bg-[#1b082d] border-[#d7bdec]/70 text-[#d7bdec]"
                              : "bg-[#100d15] border-[#4a454d] text-[#9c8bb8] line-through"
                          }`}
                        >
                          [{TRAIT_CAT_LABEL[tr.category]}] {tr.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Messages + Live Operations Feed (Sticky Auto-Scroll Container) */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={scrollContainerRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const near =
              el.scrollHeight - el.scrollTop - el.clientHeight < 96;
            isNearBottomRef.current = near;
            setShowScrollDown(!near);
          }}
          className="flex-1 min-h-0 overflow-y-auto p-2.5"
        >
          <div ref={messagesContentRef} className="space-y-2.5">
            {messages.map((msg, msgIdx) => {
              const prevUserMsg =
                msg.role === "assistant" && msg.id !== "welcome"
                  ? [...messages.slice(0, msgIdx)]
                      .reverse()
                      .find((m) => m.role === "user")
                  : undefined;

              return (
                <div
                  key={msg.id}
                  className={`group rounded-[7px] p-2.5 border space-y-2 ${
                    msg.role === "user"
                      ? "bg-[#1b082d] border-[#4a454d] ml-3"
                      : "bg-[#211e27] border-[#4a454d] mr-1"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="stitch-label-micro uppercase text-[#d1c5b6]">
                      {msg.role === "user" ? "Tú" : "Chron_0V4 Studio IA"}
                    </span>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(msg.id, msg.text)}
                        title="Copiar mensaje"
                        className="p-0.5 rounded bg-[#100d15]/80 border border-[#4a454d]/70 text-[#ccc4ce] hover:text-[#d7bdec] hover:border-[#d7bdec]/60 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[12px] block">
                          {copiedMsgId === msg.id ? "check" : "content_copy"}
                        </span>
                      </button>
                      {prevUserMsg && !loading && (
                        <button
                          type="button"
                          onClick={() => void sendPrompt(prevUserMsg.text)}
                          title="Reintentar esta respuesta"
                          className="p-0.5 rounded bg-[#100d15]/80 border border-[#4a454d]/70 text-[#ccc4ce] hover:text-[#7dd3fc] hover:border-[#38bdf8]/60 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[12px] block">
                            refresh
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  <RichMessageText text={msg.text} />

                  {msg.operations && msg.operations.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-[#4a454d]/50">
                      {msg.operations.map((op) => {
                        const focusId =
                          op.clipIds && op.clipIds.length > 0 && onFocusClip
                            ? op.clipIds[0]
                            : null;
                        if (focusId) {
                          return (
                            <button
                              key={op.id}
                              type="button"
                              onClick={() => onFocusClip?.(focusId)}
                              title="Ir al clip en el timeline"
                              className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-[5px] bg-[#100d15] border border-[#4a454d] hover:border-[#d7bdec] transition-colors cursor-pointer text-left"
                            >
                              <span className="flex items-center gap-1.5 stitch-data-mono text-[#d7bdec] min-w-0">
                                <span className="material-symbols-outlined text-[13px] text-[#d1c5b6] shrink-0">
                                  check_circle
                                </span>
                                <span className="truncate">{op.label}</span>
                              </span>
                              <span className="material-symbols-outlined text-[13px] text-[#7dd3fc] shrink-0">
                                my_location
                              </span>
                            </button>
                          );
                        }
                        return (
                          <div
                            key={op.id}
                            className="flex items-center justify-between gap-2 px-2 py-1 rounded-[5px] bg-[#100d15] border border-[#4a454d]"
                          >
                            <span className="flex items-center gap-1.5 stitch-data-mono text-[#d7bdec] min-w-0">
                              <span className="material-symbols-outlined text-[13px] text-[#d1c5b6] shrink-0">
                                check_circle
                              </span>
                              <span className="truncate">{op.label}</span>
                            </span>
                          </div>
                        );
                      })}
              </div>
            )}

            {/* Culling Proposal Interactive Card */}
            {msg.cullingProposal && (
              <div className="rounded-[6px] bg-[#100d15] border border-[#4a454d] p-2 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="stitch-label-micro uppercase text-[#d7bdec]">
                    {msg.cullingProposal.repeatedGroupsCount} ráfaga(s) repetida(s)
                  </span>
                  <span className="stitch-data-mono text-[#d1c5b6]">
                    {msg.cullingProposal.totalKeep} Top ·{" "}
                    {msg.cullingProposal.totalDiscard} sobrantes
                  </span>
                </div>

                {msg.cullingProposal.groups.slice(0, 6).map((grp) => (
                  <div
                    key={grp.groupIndex}
                    className="p-1.5 rounded-[5px] bg-[#1d1a23] border border-[#4a454d]/70 space-y-1.5"
                  >
                    <p className="stitch-data-mono text-[#e7e0ec] truncate">
                      {grp.label}
                    </p>
                    <p className="stitch-body-sm text-[#ccc4ce] leading-snug">
                      {grp.reason}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {grp.keepIds.map((id) => (
                        <div
                          key={id}
                          className="relative w-8 h-8 rounded-[4px] overflow-hidden border border-[#d7bdec]"
                          title="Conservada (Top 3)"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={thumbUrl(id)}
                            alt="Top 3"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-0 inset-x-0 bg-[#1b082d]/90 text-[7px] font-mono text-center text-[#d7bdec]">
                            TOP
                          </span>
                        </div>
                      ))}
                      {grp.discardIds.slice(0, 6).map((id) => (
                        <div
                          key={id}
                          className="relative w-8 h-8 rounded-[4px] overflow-hidden border border-[#4a454d] opacity-45"
                          title="Redundante propuesta para Papelera"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={thumbUrl(id)}
                            alt="Redundante"
                            className="w-full h-full object-cover grayscale"
                          />
                        </div>
                      ))}
                      {grp.discardIds.length > 6 && (
                        <span className="px-1.5 flex items-center stitch-label-micro text-[#ccc4ce]">
                          +{grp.discardIds.length - 6}
                        </span>
                      )}
                    </div>
                  </div>
                ))}

                {msg.resolvedActionLabel ? (
                  <p className="stitch-data-mono text-[#d7bdec] bg-[#1b082d] px-2 py-1 rounded-[4px] border border-[#d7bdec]/40">
                    ✓ {msg.resolvedActionLabel}
                  </p>
                ) : msg.cullingProposal.totalDiscard > 0 ? (
                  confirmingMsgId === msg.id ? (
                    <div className="p-2 rounded-[5px] bg-[#93000a]/20 border border-[#ffb4ab]/50 space-y-1.5">
                      <p className="stitch-body-sm text-[#ffb4ab]">
                        ¿Confirmas mover{" "}
                        <strong>{msg.cullingProposal.totalDiscard}</strong>{" "}
                        foto(s) a la Papelera? Podrás recuperarlas durante 7
                        días.
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyCardMsgId === msg.id}
                          onClick={() =>
                            void handleConfirmTrash(
                              msg.id,
                              msg.cullingProposal!.discardIds
                            )
                          }
                          className="flex-1 py-1 px-2 rounded-[4px] bg-[#ffb4ab] text-[#3b0b0c] stitch-label-micro uppercase cursor-pointer disabled:opacity-50"
                        >
                          Sí, enviar {msg.cullingProposal.totalDiscard} fotos
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingMsgId(null)}
                          className="py-1 px-2 rounded-[4px] bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] stitch-label-micro uppercase cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmingMsgId(msg.id)}
                        className="w-full py-1.5 px-2.5 rounded-[5px] bg-[#1b082d] hover:bg-[#2c1545] border border-[#d7bdec]/50 text-[#d7bdec] stitch-label-micro uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[14px]">
                          delete_sweep
                        </span>
                        <span>
                          Mover {msg.cullingProposal.totalDiscard} a Papelera
                          (7d)
                        </span>
                      </button>

                      {folders.length > 0 && (
                        <div className="flex items-center gap-1">
                          <select
                            aria-label="Subcarpeta destino"
                            value={moveFolderByMsg[msg.id] ?? ""}
                            onChange={(e) =>
                              setMoveFolderByMsg((prev) => ({
                                ...prev,
                                [msg.id]: e.target.value,
                              }))
                            }
                            className="flex-1 min-w-0 bg-[#1d1a23] border border-[#4a454d] rounded-[4px] px-2 py-1 stitch-body-sm text-[#ccc4ce]"
                          >
                            <option value="">O mover sobrantes a...</option>
                            {folders.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={
                              !moveFolderByMsg[msg.id] ||
                              busyCardMsgId === msg.id
                            }
                            onClick={() =>
                              void handleMoveDiscards(
                                msg.id,
                                msg.cullingProposal!.discardIds
                              )
                            }
                            className="px-2 py-1 rounded-[4px] bg-[#211e27] border border-[#4a454d] text-[#d2c1d6] stitch-label-micro uppercase cursor-pointer disabled:opacity-40"
                          >
                            Mover
                          </button>
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  <p className="stitch-body-sm text-[#d2c1d6]">
                    No hay duplicados que superen las 3 mejores fotos por
                    escena.
                  </p>
                )}
              </div>
            )}

            {/* Explicit Trash Proposal Card (from AI tool) */}
            {msg.trashProposal && msg.trashProposal.assetIds.length > 0 && (
              <div className="rounded-[6px] bg-[#93000a]/15 border border-[#ffb4ab]/45 p-2 space-y-1.5">
                {msg.resolvedActionLabel ? (
                  <p className="stitch-data-mono text-[#d7bdec]">
                    ✓ {msg.resolvedActionLabel}
                  </p>
                ) : (
                  <>
                    <p className="stitch-body-sm text-[#ffb4ab]">
                      Confirmar Papelera:{" "}
                      <strong>{msg.trashProposal.assetIds.length}</strong>{" "}
                      archivo(s) (recuperables 7 días).{" "}
                      <span className="text-[#ccc4ce]">
                        {msg.trashProposal.reason}
                      </span>
                    </p>
                    <button
                      type="button"
                      disabled={busyCardMsgId === msg.id}
                      onClick={() =>
                        void handleConfirmTrash(
                          msg.id,
                          msg.trashProposal!.assetIds
                        )
                      }
                      className="w-full py-1.5 px-2.5 rounded-[5px] bg-[#ffb4ab] text-[#3b0b0c] stitch-label-micro uppercase cursor-pointer disabled:opacity-50"
                    >
                      Confirmar envío ({msg.trashProposal.assetIds.length}{" "}
                      archivos)
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Viral Trend Insights Card */}
            {msg.trendBrief && <TrendBriefCard brief={msg.trendBrief} />}

            {/* Director IA /grill-me Scene-by-Scene Interactive Card */}
            {msg.grillProposal && (
              <GrillSceneCard
                proposal={msg.grillProposal}
                assets={assets}
                thumbUrl={thumbUrl}
                loading={loading}
                resolvedLabel={msg.resolvedActionLabel}
                onApprove={(edited) =>
                  void handleApproveGrillScene(
                    msg.id,
                    msg.grillProposal!,
                    edited
                  )
                }
              />
            )}
          </div>
              );
            })}

            {/* Zero-State Quick Actions Grid */}
            {messages.length <= 1 && !loading && (
              <div className="pt-1 space-y-1.5">
                <p className="stitch-label-micro uppercase text-[#9c8bb8] px-0.5">
                  Acciones rápidas (o escribe <span className="text-[#d7bdec]">/</span>)
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {COPILOT_ACTIONS.map((item) => (
                    <button
                      key={item.cmd}
                      type="button"
                      disabled={loading}
                      onClick={() => handleRunAction(item)}
                      className={`p-2 rounded-[6px] border text-left transition-colors cursor-pointer space-y-0.5 ${
                        item.accent === "cyan"
                          ? "bg-[#142029]/80 hover:bg-[#1a2c38] border-[#38bdf8]/40 text-[#7dd3fc]"
                          : item.accent === "purple"
                            ? "bg-[#1b082d]/80 hover:bg-[#2c1545] border-[#d7bdec]/45 text-[#d7bdec]"
                            : "bg-[#1b1822] hover:bg-[#241f30] border-[#4a454d] text-[#d2c1d6]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="material-symbols-outlined text-[14px] shrink-0">
                          {item.icon}
                        </span>
                        <span className="stitch-data-mono text-[10px] opacity-75">
                          {item.cmd}
                        </span>
                      </div>
                      <p className="stitch-data-mono text-[11px] font-semibold truncate">
                        {item.label}
                      </p>
                      <p className="stitch-label-micro text-[#9c8bb8] line-clamp-1">
                        {item.description}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {loading && (
              <div className="rounded-[7px] p-2.5 bg-[#211e27] border border-[#4a454d] flex items-center gap-2 stitch-data-mono text-[#d7bdec]">
                <span className="material-symbols-outlined text-[15px] animate-spin">
                  autorenew
                </span>
                <span>Analizando y editando...</span>
              </div>
            )}
          </div>
        </div>

        {/* Floating Scroll-to-Bottom Pill */}
        {showScrollDown && (
          <button
            type="button"
            onClick={() => scrollToBottom("smooth")}
            className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 px-2.5 py-1 rounded-full bg-[#1b082d]/95 hover:bg-[#2c1545] border border-[#d7bdec]/70 text-[#d7bdec] stitch-label-micro uppercase shadow-[0_4px_12px_rgba(0,0,0,0.6)] flex items-center gap-1 cursor-pointer backdrop-blur-sm"
          >
            <span className="material-symbols-outlined text-[13px]">
              arrow_downward
            </span>
            <span>Ir al final</span>
          </button>
        )}
      </div>

      {/* IDE-Style Composer + Popovers + Drag & Drop Assets */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleComposerSubmit();
        }}
        onDragOver={(e) => {
          if (
            Array.from(e.dataTransfer.types).includes("text/chron0v4-asset")
          ) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            if (!composerDragOver) setComposerDragOver(true);
          }
        }}
        onDragLeave={() => {
          if (composerDragOver) setComposerDragOver(false);
        }}
        onDrop={(e) => {
          setComposerDragOver(false);
          const assetId = e.dataTransfer.getData("text/chron0v4-asset");
          if (!assetId) return;
          e.preventDefault();
          const found = assets.find((a) => a.id === assetId);
          if (!found) return;
          setAttachedAssets((prev) => {
            if (prev.some((a) => a.id === found.id) || prev.length >= 6) {
              return prev;
            }
            return [...prev, found];
          });
          textareaRef.current?.focus();
        }}
        className={`relative p-2 bg-[#1d1a23] border-t space-y-1.5 shrink-0 transition-colors ${
          composerDragOver
            ? "border-[#d7bdec] bg-[#1b082d]/70 ring-1 ring-inset ring-[#d7bdec]/60"
            : "border-[#4a454d]"
        }`}
      >
        {/* Slash Command Autocomplete Popover */}
        {isSlashMode && slashMatches.length > 0 && (
          <div
            role="listbox"
            aria-label="Comandos rápidos del Copiloto IA"
            className="absolute bottom-full left-2 right-2 mb-1.5 z-30 rounded-[7px] bg-[#14101c] border border-[#d7bdec]/55 shadow-[0_8px_24px_rgba(0,0,0,0.75)] py-1 max-h-56 overflow-y-auto"
          >
            {slashMatches.map((item, idx) => {
              const active = idx === safeSlashIndex;
              return (
                <button
                  key={item.cmd}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleRunAction(item);
                  }}
                  className={`w-full px-2.5 py-1.5 flex items-center gap-2 text-left transition-colors cursor-pointer ${
                    active
                      ? "bg-[#1b082d] text-[#d7bdec]"
                      : "text-[#ccc4ce] hover:bg-[#211e27]"
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px] shrink-0">
                    {item.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="stitch-data-mono text-[11px] font-semibold">
                        {item.cmd}
                      </span>
                      <span className="stitch-label-micro text-[#9c8bb8] truncate">
                        {item.label}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Actions Popover (from ⚡ button) */}
        {showActionsMenu && !isSlashMode && (
          <div
            ref={actionsMenuRef}
            className="absolute bottom-full left-2 right-2 mb-1.5 z-30 rounded-[7px] bg-[#14101c] border border-[#4a454d] shadow-[0_8px_24px_rgba(0,0,0,0.75)] p-1.5 space-y-0.5 max-h-64 overflow-y-auto"
          >
            <p className="px-2 py-0.5 stitch-label-micro uppercase text-[#9c8bb8]">
              Acciones de Studio IA
            </p>
            {COPILOT_ACTIONS.map((item) => (
              <button
                key={item.cmd}
                type="button"
                disabled={loading}
                onClick={() => handleRunAction(item)}
                className="w-full px-2 py-1.5 rounded-[5px] flex items-center gap-2 text-left hover:bg-[#1b082d] text-[#e7e0ec] hover:text-[#d7bdec] transition-colors cursor-pointer disabled:opacity-45"
              >
                <span
                  className={`material-symbols-outlined text-[15px] shrink-0 ${
                    item.accent === "cyan"
                      ? "text-[#7dd3fc]"
                      : item.accent === "purple"
                        ? "text-[#d7bdec]"
                        : "text-[#ccc4ce]"
                  }`}
                >
                  {item.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="stitch-data-mono text-[11px] truncate">
                      {item.label}
                    </span>
                    <span className="stitch-label-micro text-[#9c8bb8] shrink-0">
                      {item.cmd}
                    </span>
                  </div>
                  <p className="stitch-label-micro text-[#9c8bb8] truncate">
                    {item.description}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Attached @Asset Pills (dropped from MEDIOS) */}
        {attachedAssets.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {attachedAssets.map((asset) => (
              <span
                key={asset.id}
                className="inline-flex items-center gap-1 pl-1 pr-1.5 py-0.5 rounded-[4px] bg-[#1b082d] border border-[#d7bdec]/50 stitch-label-micro text-[#d7bdec] max-w-[160px]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={thumbUrl(asset.id)}
                  alt={asset.fileName}
                  className="w-3.5 h-3.5 rounded-[2px] object-cover shrink-0 bg-[#07050c]"
                />
                <span className="truncate">@{asset.fileName}</span>
                <button
                  type="button"
                  onClick={() =>
                    setAttachedAssets((prev) =>
                      prev.filter((a) => a.id !== asset.id)
                    )
                  }
                  aria-label={`Quitar ${asset.fileName}`}
                  className="text-[#9c8bb8] hover:text-white cursor-pointer leading-none ml-0.5"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-end gap-1.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => setShowActionsMenu((v) => !v)}
            title="Acciones rápidas y comandos /"
            aria-label="Abrir acciones rápidas del Copiloto IA"
            className={`p-1.5 rounded-[6px] border cursor-pointer flex items-center justify-center shrink-0 transition-colors disabled:opacity-45 ${
              showActionsMenu
                ? "bg-[#1b082d] border-[#d7bdec] text-[#d7bdec]"
                : "bg-[#100d15] border-[#4a454d] text-[#ccc4ce] hover:border-[#d7bdec] hover:text-[#d7bdec]"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">bolt</span>
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            disabled={loading}
            onChange={(e) => {
              const val = e.target.value;
              setInput(val);
              setSlashActiveIndex(0);
              const el = e.currentTarget;
              el.style.height = "auto";
              el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
            }}
            onKeyDown={(e) => {
              if (isSlashMode && slashMatches.length > 0) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSlashActiveIndex((safeSlashIndex + 1) % slashMatches.length);
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSlashActiveIndex(
                    (safeSlashIndex - 1 + slashMatches.length) %
                      slashMatches.length
                  );
                  return;
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleRunAction(slashMatches[safeSlashIndex]);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setInput("");
                  setSlashActiveIndex(0);
                  return;
                }
              } else if (e.key === "Escape" && showActionsMenu) {
                e.preventDefault();
                setShowActionsMenu(false);
                return;
              }

              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleComposerSubmit();
              }
            }}
            placeholder={
              composerDragOver
                ? "Suelta para adjuntar al Copiloto..."
                : "Escribe una instrucción o /comando..."
            }
            className="flex-1 min-w-0 resize-none bg-[#100d15] border border-[#4a454d] focus:border-[#d7bdec] rounded-[6px] px-2.5 py-1.5 stitch-body-sm text-[#e7e0ec] placeholder-[#9c8bb8] outline-none leading-snug max-h-28 overflow-y-auto"
          />

          {loading ? (
            <button
              type="button"
              onClick={handleStopGeneration}
              title="Detener respuesta actual"
              aria-label="Detener respuesta del Copiloto IA"
              className="px-2.5 py-1.5 rounded-[6px] bg-[#ffb4ab] text-[#3b0b0c] hover:brightness-110 cursor-pointer flex items-center justify-center shadow-[2px_2px_0px_#07050c] shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">
                stop
              </span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim() && attachedAssets.length === 0}
              aria-label="Enviar instrucción al Copiloto IA"
              className="px-2.5 py-1.5 rounded-[6px] bg-[#d7bdec] text-[#3b284e] hover:brightness-110 disabled:opacity-50 cursor-pointer flex items-center justify-center shadow-[2px_2px_0px_#07050c] shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">
                send
              </span>
            </button>
          )}
        </div>
      </form>

      {/* "Limpiar" Broom Confirmation Popup (<= 50 words) */}
      {showCleanPopup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar limpieza inteligente de fotos"
          className="fixed inset-0 z-[75] bg-[#07050c]/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCleanPopup(false);
          }}
        >
          <div className="w-full max-w-sm bg-[#1d1a23] border border-[#d7bdec]/50 rounded-[10px] shadow-[6px_6px_0px_#040208] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px] text-[#d7bdec]">
                cleaning_services
              </span>
              <h3 className="stitch-headline-sm text-[#e7e0ec] uppercase">
                Limpiar ráfagas repetidas
              </h3>
            </div>
            <p className="stitch-body-sm text-[#ccc4ce] leading-relaxed">
              Agrupa automáticamente tus fotos repetidas o en ráfaga, conserva
              las 3 mejores de cada escena y te propone enviar las sobrantes a
              la Papelera (recuperables 7 días). No borra nada ni crea
              subcarpetas sin tu confirmación.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCleanPopup(false)}
                className="px-3 py-1.5 rounded-[6px] bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] stitch-label-micro uppercase cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCleanPopup(false);
                  void sendPrompt(
                    "Ejecuta analyze_duplicate_bursts sobre todas las fotos activas para agrupar ráfagas repetidas, conservar las 3 mejores de cada grupo repetido y proponerme qué hacer con las sobrantes sin crear subcarpetas ni borrar nada."
                  );
                }}
                className="px-3 py-1.5 rounded-[6px] bg-[#d7bdec] text-[#3b284e] stitch-label-micro uppercase cursor-pointer shadow-[2px_2px_0px_#07050c] hover:brightness-110"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
