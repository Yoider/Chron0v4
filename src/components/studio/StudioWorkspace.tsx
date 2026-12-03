"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ContentAsset, ContentBlock } from "@/types";
import {
  applyStudioOperation,
  getCompositionDuration,
  type StudioAspectRatio,
  type StudioBrandboardDto,
  type StudioClip,
  type StudioComposition,
  type StudioFilterPreset,
  type StudioTrackId,
  type StudioTransition,
} from "@/lib/studio/compositionTypes";
import { StudioPreviewPlayer } from "./StudioPreviewPlayer";
import { StudioTimeline } from "./StudioTimeline";
import { StudioAiCopilot } from "./StudioAiCopilot";
import { StudioBrandboardDashboard } from "./StudioBrandboardDashboard";

interface StudioWorkspaceProps {
  blockId: string;
  initialAssetId?: string | null;
  shareToken?: string | null;
}

interface StudioLoadPayload {
  client: { id: string; name: string; businessType: string | null };
  block: ContentBlock;
  project: {
    id: string;
    title: string;
    aspectRatio: string;
    fps: number;
    lastExportAssetId: string | null;
    updatedAt: string;
  };
  composition: StudioComposition;
  brandboard: StudioBrandboardDto;
  exportedAssets: ContentAsset[];
  ffmpegAvailable: boolean;
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  blockId,
  initialAssetId,
  shareToken = null,
}) => {
  const router = useRouter();
  const studioQuery = shareToken
    ? `?shareToken=${encodeURIComponent(shareToken)}`
    : "";
  const buildMediaSrc = (assetId: string) =>
    shareToken
      ? `/api/media/${assetId}?shareToken=${encodeURIComponent(shareToken)}`
      : `/api/media/${assetId}`;
  const returnHref = shareToken
    ? `/share/${encodeURIComponent(shareToken)}`
    : "/";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<StudioLoadPayload | null>(null);

  const [composition, setComposition] = useState<StudioComposition | null>(null);
  const [undoStack, setUndoStack] = useState<StudioComposition[]>([]);
  const [redoStack, setRedoStack] = useState<StudioComposition[]>([]);

  const [activeScreen, setActiveScreen] = useState<"editor" | "brandboard">(
    "editor"
  );
  const [viewMode, setViewMode] = useState<"preview" | "code">("preview");
  const [leftTab, setLeftTab] = useState<"media" | "tools">("media");
  const [mobilePanel, setMobilePanel] = useState<"editor" | "media" | "ai">(
    "editor"
  );
  const [mediaQuery, setMediaQuery] = useState("");

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [highlightedClipIds, setHighlightedClipIds] = useState<string[]>([]);
  const [syncState, setSyncState] = useState<"synced" | "saving">("synced");
  const [exportToast, setExportToast] = useState<string | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFrameRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/studio/${blockId}${studioQuery}`)
      .then((r) => r.json())
      .then((json: { success?: boolean; error?: string; data?: StudioLoadPayload }) => {
        if (!active) return;
        if (!json.success || !json.data) {
          setLoadError(json.error || "No se pudo cargar el estudio.");
          return;
        }
        setData(json.data);
        setComposition(json.data.composition);
        const firstV1 =
          json.data.composition.tracks.find((t) => t.id === "V1")?.clips[0]?.id ??
          null;
        if (initialAssetId) {
          const match = json.data.composition.tracks
            .flatMap((t) => t.clips)
            .find((c) => c.assetId === initialAssetId);
          setSelectedClipId(match?.id ?? firstV1);
        } else {
          setSelectedClipId(firstV1);
        }
      })
      .catch(() => {
        if (active) setLoadError("Error de red cargando Chron_0V4 Video Studio.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [blockId, initialAssetId, studioQuery]);

  const totalDuration = useMemo(
    () => (composition ? getCompositionDuration(composition) : 10),
    [composition]
  );

  // Playback loop via requestAnimationFrame
  useEffect(() => {
    if (!isPlaying) {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;
    const tick = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const deltaSec = (now - lastFrameRef.current) / 1000;
      lastFrameRef.current = now;

      setCurrentTime((prev) => {
        const next = prev + deltaSec;
        if (next >= totalDuration) {
          setIsPlaying(false);
          return 0;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, totalDuration]);

  const scheduleAutoSave = useCallback(
    (nextComp: StudioComposition) => {
      if (!data) return;
      setSyncState("saving");
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        void fetch(`/api/studio/${blockId}${studioQuery}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId: data.project.id,
            title: nextComp.meta.title,
            aspectRatio: nextComp.meta.aspectRatio,
            composition: nextComp,
          }),
        }).finally(() => {
          setSyncState("synced");
        });
      }, 650);
    },
    [blockId, data, studioQuery]
  );

  const commitComposition = useCallback(
    (nextComp: StudioComposition, highlightIds: string[] = []) => {
      setComposition((prev) => {
        if (prev) {
          setUndoStack((u) => [...u.slice(-49), prev]);
          setRedoStack([]);
        }
        return nextComp;
      });
      scheduleAutoSave(nextComp);

      if (highlightIds.length > 0) {
        setHighlightedClipIds(highlightIds);
        setSelectedClipId(highlightIds[0]);
        setTimeout(() => {
          setHighlightedClipIds([]);
        }, 1600);
      }
    },
    [scheduleAutoSave]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prevUndo) => {
      if (prevUndo.length === 0 || !composition) return prevUndo;
      const target = prevUndo[prevUndo.length - 1];
      setRedoStack((r) => [...r, composition]);
      setComposition(target);
      scheduleAutoSave(target);
      return prevUndo.slice(0, -1);
    });
  }, [composition, scheduleAutoSave]);

  const handleRedo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0 || !composition) return prevRedo;
      const target = prevRedo[prevRedo.length - 1];
      setUndoStack((u) => [...u, composition]);
      setComposition(target);
      scheduleAutoSave(target);
      return prevRedo.slice(0, -1);
    });
  }, [composition, scheduleAutoSave]);

  const handleSplitAtPlayhead = useCallback(() => {
    if (!composition) return;
    let targetClipId = selectedClipId;
    if (!targetClipId) {
      const candidate = composition.tracks
        .flatMap((t) => t.clips)
        .find(
          (c) => currentTime > c.startSec + 0.25 && currentTime < c.startSec + c.durationSec - 0.25
        );
      targetClipId = candidate?.id ?? null;
    }
    if (!targetClipId) return;
    const res = applyStudioOperation(composition, {
      type: "split_clip",
      clipId: targetClipId,
      atSec: currentTime,
    });
    if (res.affectedClipIds.length > 0) {
      commitComposition(res.composition, res.affectedClipIds);
    }
  }, [composition, selectedClipId, currentTime, commitComposition]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.key.toLowerCase() === "s" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleSplitAtPlayhead();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo, handleSplitAtPlayhead]);

  const selectedClip: StudioClip | null = useMemo(() => {
    if (!composition || !selectedClipId) return null;
    for (const tr of composition.tracks) {
      const found = tr.clips.find((c) => c.id === selectedClipId);
      if (found) return found;
    }
    return null;
  }, [composition, selectedClipId]);

  const filteredAssets = useMemo(() => {
    const list = data?.block.assets ?? [];
    const q = mediaQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((a) => a.fileName.toLowerCase().includes(q));
  }, [data, mediaQuery]);

  const handleUpdateSelectedClip = (patch: Partial<StudioClip>) => {
    if (!composition || !selectedClip) return;
    const next = JSON.parse(JSON.stringify(composition)) as StudioComposition;
    for (const tr of next.tracks) {
      const clip = tr.clips.find((c) => c.id === selectedClip.id);
      if (clip) {
        Object.assign(clip, patch);
        break;
      }
    }
    commitComposition(next);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#07050c] text-[#e7e0ec] flex items-center justify-center gap-3">
        <span className="material-symbols-outlined text-[24px] text-[#d7bdec] animate-spin">
          autorenew
        </span>
        <span className="stitch-headline-sm uppercase">
          Cargando Chron_0V4 Dark-Fantasy Studio...
        </span>
      </div>
    );
  }

  if (loadError || !data || !composition) {
    return (
      <div className="min-h-screen bg-[#07050c] text-[#e7e0ec] flex flex-col items-center justify-center p-6 gap-4">
        <p className="stitch-headline-sm text-[#ffb4ab]">
          {loadError || "Error cargando el estudio"}
        </p>
        <button
          type="button"
          onClick={() => router.push(returnHref)}
          className="px-4 py-2 rounded-[6px] bg-[#d7bdec] text-[#3b284e] stitch-headline-sm uppercase cursor-pointer"
        >
          Volver a Chron_0V4
        </button>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#07050c] text-[#e7e0ec] flex flex-col">
      {/* Top Studio Header (#1d1a23) */}
      <header className="min-h-14 shrink-0 bg-[#1d1a23] border-b border-[#4a454d] px-3 sm:px-4 py-2 lg:py-0 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 sm:gap-3 z-30">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => router.push(returnHref)}
            className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-[6px] bg-[#211e27] border border-[#4a454d] stitch-headline-sm text-[#ccc4ce] hover:bg-[#2c2832] hover:text-[#e7e0ec] transition-colors whitespace-nowrap cursor-pointer"
          >
            <span className="sm:hidden">← Volver</span>
            <span className="hidden sm:inline">← Volver a carpeta</span>
          </button>

          <div className="hidden sm:flex items-center px-3 py-1 rounded-[6px] bg-[#100d15] border border-[#4a454d] min-w-0">
            <input
              aria-label="Título del proyecto"
              type="text"
              value={composition.meta.title}
              onChange={(e) => {
                const next = {
                  ...composition,
                  meta: { ...composition.meta, title: e.target.value },
                };
                commitComposition(next);
              }}
              className="bg-transparent stitch-body-md text-[#e7e0ec] focus:outline-none truncate w-44 lg:w-64"
            />
          </div>

          <div className="hidden xl:flex items-center gap-1 bg-[#211e27] p-1 rounded-[6px] border border-[#4a454d]">
            {(["9:16", "16:9", "1:1"] as StudioAspectRatio[]).map((ratio) => {
              const active = composition.meta.aspectRatio === ratio;
              return (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => {
                    const res = applyStudioOperation(composition, {
                      type: "set_aspect_ratio",
                      aspectRatio: ratio,
                    });
                    commitComposition(res.composition);
                  }}
                  className={`px-2 py-0.5 rounded-[4px] stitch-data-mono text-[11px] cursor-pointer transition-colors ${
                    active
                      ? "bg-[#1b082d] text-[#d7bdec] border border-[#4a454d]"
                      : "text-[#ccc4ce] hover:bg-[#2c2832] hover:text-[#e7e0ec]"
                  }`}
                >
                  {ratio}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              title="Deshacer (Ctrl+Z)"
              className="p-1.5 rounded-[6px] bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] hover:bg-[#2c2832] hover:text-[#e7e0ec] disabled:opacity-40 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px] block">
                undo
              </span>
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              title="Rehacer (Ctrl+Shift+Z)"
              className="p-1.5 rounded-[6px] bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] hover:bg-[#2c2832] hover:text-[#e7e0ec] disabled:opacity-40 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px] block">
                redo
              </span>
            </button>
          </div>
        </div>

        {/* Center View Switchers */}
        <nav className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto max-w-full">
          {activeScreen === "editor" && (
            <div className="flex items-center bg-[#211e27] p-1 rounded-[6px] border border-[#4a454d] gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMobilePanel("editor");
                  setViewMode("preview");
                }}
                className={`px-2.5 sm:px-3 py-1 rounded-[4px] stitch-headline-sm uppercase cursor-pointer ${
                  viewMode === "preview"
                    ? "bg-[#1b082d] text-[#d7bdec] font-bold"
                    : "text-[#ccc4ce] hover:text-[#e7e0ec]"
                }`}
              >
                Preview
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobilePanel("editor");
                  setViewMode("code");
                }}
                className={`px-2.5 sm:px-3 py-1 rounded-[4px] stitch-headline-sm uppercase flex items-center gap-1 cursor-pointer ${
                  viewMode === "code"
                    ? "bg-[#1b082d] text-[#d7bdec] font-bold"
                    : "text-[#ccc4ce] hover:text-[#e7e0ec]"
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  code
                </span>
                <span>Código</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              setActiveScreen((s) => (s === "editor" ? "brandboard" : "editor"))
            }
            className={`px-2.5 sm:px-3 py-1.5 rounded-[6px] border stitch-headline-sm uppercase whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
              activeScreen === "brandboard"
                ? "bg-[#1b082d] border-[#d7bdec] text-[#d7bdec]"
                : "bg-[#211e27] border-[#4a454d] text-[#ccc4ce] hover:bg-[#2c2832] hover:text-[#e7e0ec]"
            }`}
          >
            <span className="sm:hidden">
              {activeScreen === "brandboard" ? "Editor" : "Brandboard"}
            </span>
            <span className="hidden sm:inline">
              Personalización / Brandboard
            </span>
          </button>
        </nav>

        {/* Right Status + Export CTA */}
        <div className="flex items-center gap-2 sm:gap-2.5 ml-auto lg:ml-0">
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-[6px] bg-[#211e27] border border-[#4a454d]">
            <span
              className={`w-2 h-2 rounded-full ${
                syncState === "saving"
                  ? "bg-[#d1c5b6] animate-pulse"
                  : "bg-[#d7bdec]"
              }`}
            />
            <span className="stitch-data-mono text-[11px] text-[#e7e0ec]">
              {syncState === "saving" ? "Guardando..." : "Sincronizado"}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveScreen("brandboard");
              setExportToast(
                data.ffmpegAvailable
                  ? null
                  : "Configura o lanza el render MP4 desde aquí."
              );
            }}
            className="px-3 sm:px-4 py-1.5 rounded-[6px] bg-[#d7bdec] text-[#3b284e] stitch-headline-sm uppercase shadow-[2px_2px_0px_#07050c] hover:brightness-110 transition-all whitespace-nowrap cursor-pointer"
          >
            Exportar MP4
          </button>
        </div>
      </header>

      {/* Mobile / Tablet Panel Switcher (all editor views reachable on small screens) */}
      {activeScreen === "editor" && (
        <div className="flex lg:hidden items-center justify-between gap-2 px-3 py-1.5 bg-[#15121a] border-b border-[#4a454d] shrink-0 overflow-x-auto">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "editor", label: "Editor", icon: "movie" },
                {
                  id: "media",
                  label: `Medios (${data.block.assets.length})`,
                  icon: "perm_media",
                },
                { id: "ai", label: "Copiloto IA", icon: "auto_awesome" },
              ] as const
            ).map((tab) => {
              const active = mobilePanel === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMobilePanel(tab.id)}
                  className={`px-2.5 py-1.5 rounded-[6px] stitch-label-micro uppercase inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? "bg-[#1b082d] border border-[#d7bdec]/60 text-[#d7bdec]"
                      : "bg-[#211e27] border border-[#4a454d] text-[#ccc4ce]"
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    {tab.icon}
                  </span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {(["9:16", "16:9", "1:1"] as StudioAspectRatio[]).map((ratio) => {
              const active = composition.meta.aspectRatio === ratio;
              return (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => {
                    const res = applyStudioOperation(composition, {
                      type: "set_aspect_ratio",
                      aspectRatio: ratio,
                    });
                    commitComposition(res.composition);
                  }}
                  className={`px-2 py-1 rounded-[4px] stitch-data-mono text-[10px] cursor-pointer ${
                    active
                      ? "bg-[#1b082d] text-[#d7bdec] border border-[#4a454d]"
                      : "bg-[#211e27] text-[#ccc4ce] border border-[#4a454d]"
                  }`}
                >
                  {ratio}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {exportToast && (
        <div className="px-4 py-1.5 bg-[#1b082d] border-b border-[#4a454d] stitch-body-sm text-[#d7bdec] flex items-center justify-between">
          <span>{exportToast}</span>
          <button
            type="button"
            onClick={() => setExportToast(null)}
            className="stitch-label-micro cursor-pointer"
          >
            OK
          </button>
        </div>
      )}

      {activeScreen === "brandboard" ? (
        <StudioBrandboardDashboard
          clientName={data.client.name}
          blockId={blockId}
          projectId={data.project.id}
          shareToken={shareToken}
          composition={composition}
          brandboard={data.brandboard}
          assets={data.block.assets}
          exportedAssets={data.exportedAssets}
          ffmpegAvailable={data.ffmpegAvailable}
          onBackToEditor={() => setActiveScreen("editor")}
          onSaveBrandboard={async (nextBoard) => {
            const res = await fetch(`/api/studio/${blockId}${studioQuery}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ brandboard: nextBoard }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
              throw new Error(json.error || "No se pudo guardar el Brandboard");
            }
            setData((prev) => (prev ? { ...prev, brandboard: nextBoard } : prev));
          }}
          onApplyBrandboardToProject={(nextBoard) => {
            const res = applyStudioOperation(composition, {
              type: "apply_brandboard_style",
              brandStyle: {
                primaryColor: nextBoard.primaryColor,
                accentColor: nextBoard.accentColor,
                tertiaryColor: nextBoard.tertiaryColor,
                fontFamily: nextBoard.fontFamily,
                defaultFilter: nextBoard.defaultFilter as StudioFilterPreset,
              },
            });
            commitComposition(res.composition, res.affectedClipIds);
          }}
          onExportCompleted={(newAsset) => {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    exportedAssets: [newAsset, ...prev.exportedAssets],
                    block: {
                      ...prev.block,
                      assets: [newAsset, ...prev.block.assets],
                    },
                  }
                : prev
            );
          }}
        />
      ) : (
        <main className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 overflow-hidden">
          {/* Left Sidebar: Media Library + Clip Inspector */}
          <aside
            className={`${
              mobilePanel === "media" ? "flex flex-1" : "hidden"
            } lg:flex lg:col-span-3 bg-[#1d1a23] lg:border-r border-[#4a454d] flex-col min-h-0 overflow-hidden`}
          >
            <div className="flex items-center px-4 pt-3 gap-4 bg-[#211e27] border-b border-[#4a454d] shrink-0">
              <button
                type="button"
                onClick={() => setLeftTab("media")}
                className={`pb-2.5 stitch-headline-sm cursor-pointer ${
                  leftTab === "media"
                    ? "text-[#e7e0ec] border-b-2 border-[#d7bdec]"
                    : "text-[#ccc4ce] hover:text-[#e7e0ec]"
                }`}
              >
                Medios ({data.block.assets.length})
              </button>
              <button
                type="button"
                onClick={() => setLeftTab("tools")}
                className={`pb-2.5 stitch-headline-sm cursor-pointer ${
                  leftTab === "tools"
                    ? "text-[#e7e0ec] border-b-2 border-[#d7bdec]"
                    : "text-[#ccc4ce] hover:text-[#e7e0ec]"
                }`}
              >
                Herramientas
              </button>
            </div>

            {leftTab === "media" ? (
              <div className="flex-1 min-h-0 flex flex-col p-3 gap-3 overflow-hidden">
                <div className="flex items-center gap-2 px-3 py-2 rounded-[6px] bg-[#100d15] border border-[#4a454d]">
                  <span className="material-symbols-outlined text-[16px] text-[#ccc4ce]">
                    search
                  </span>
                  <input
                    type="text"
                    value={mediaQuery}
                    onChange={(e) => setMediaQuery(e.target.value)}
                    placeholder="Buscar archivos en carpeta..."
                    className="bg-transparent w-full stitch-body-sm text-[#e7e0ec] placeholder-[#9c8bb8] outline-none"
                  />
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
                  {filteredAssets.map((asset) => {
                    const isVideo = asset.mediaKind === "VIDEO";
                    return (
                      <div
                        key={asset.id}
                        className="flex items-center gap-2.5 p-2 rounded-[6px] bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] transition-colors"
                      >
                        <div className="w-11 h-11 rounded-[4px] overflow-hidden bg-[#07050c] shrink-0 flex items-center justify-center">
                          {isVideo ? (
                            <span className="material-symbols-outlined text-[20px] text-[#d7bdec] ms-fill">
                              movie
                            </span>
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={buildMediaSrc(asset.id)}
                              alt={asset.fileName}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="stitch-data-mono text-[11px] text-[#e7e0ec] truncate">
                            {asset.fileName}
                          </p>
                          <div className="flex items-center gap-2 mt-1">
                            <button
                              type="button"
                              onClick={() => {
                                const res = applyStudioOperation(composition, {
                                  type: "add_clip_to_track",
                                  assetId: asset.id,
                                  label: asset.fileName,
                                  kind: isVideo ? "video" : "image",
                                  trackId: "V1",
                                  durationSec: isVideo ? 4.5 : 3,
                                });
                                commitComposition(
                                  res.composition,
                                  res.affectedClipIds
                                );
                              }}
                              className="px-2 py-0.5 rounded-[4px] bg-[#1b082d] border border-[#4a454d] text-[#d7bdec] stitch-label-micro uppercase cursor-pointer hover:brightness-110"
                            >
                              + V1
                            </button>
                            {!isVideo && (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = applyStudioOperation(
                                    composition,
                                    {
                                      type: "add_clip_to_track",
                                      assetId: asset.id,
                                      label: asset.fileName,
                                      kind: "image",
                                      trackId: "O1",
                                      durationSec: 3,
                                    }
                                  );
                                  commitComposition(
                                    res.composition,
                                    res.affectedClipIds
                                  );
                                }}
                                className="px-2 py-0.5 rounded-[4px] bg-[#261c3d] border border-[#4a454d] text-[#d2c1d6] stitch-label-micro uppercase cursor-pointer"
                              >
                                + Capa
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
                {!selectedClip ? (
                  <p className="stitch-body-sm text-[#ccc4ce]">
                    Selecciona un clip en el timeline inferior para editar recortes, velocidad, filtros o texto.
                  </p>
                ) : (
                  <>
                    <div className="p-3 rounded-[8px] bg-[#211e27] border border-[#4a454d]">
                      <span className="stitch-label-micro uppercase text-[#d1c5b6]">
                        Clip seleccionado ({selectedClip.trackId})
                      </span>
                      <p className="stitch-data-mono text-[12px] text-[#e7e0ec] truncate mt-0.5">
                        {selectedClip.label}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                          Inicio (s)
                        </span>
                        <input
                          type="number"
                          step="0.2"
                          min={0}
                          value={selectedClip.startSec}
                          onChange={(e) =>
                            handleUpdateSelectedClip({
                              startSec: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2.5 py-1.5 stitch-data-mono text-[12px] text-[#e7e0ec]"
                        />
                      </label>
                      <label className="block">
                        <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                          Duración (s)
                        </span>
                        <input
                          type="number"
                          step="0.2"
                          min={0.3}
                          value={selectedClip.durationSec}
                          onChange={(e) =>
                            handleUpdateSelectedClip({
                              durationSec: Math.max(0.3, Number(e.target.value)),
                            })
                          }
                          className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2.5 py-1.5 stitch-data-mono text-[12px] text-[#e7e0ec]"
                        />
                      </label>
                    </div>

                    {selectedClip.kind === "text" ? (
                      <div className="space-y-3">
                        <label className="block">
                          <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                            Texto / Subtítulo
                          </span>
                          <textarea
                            rows={3}
                            value={selectedClip.textContent ?? ""}
                            onChange={(e) =>
                              handleUpdateSelectedClip({
                                textContent: e.target.value,
                                label: e.target.value.slice(0, 24) || "Texto",
                              })
                            }
                            className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] p-2.5 stitch-body-sm text-[#e7e0ec]"
                          />
                        </label>
                        <label className="block">
                          <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                            Posición vertical ({selectedClip.yPercent ?? 76}%)
                          </span>
                          <input
                            type="range"
                            min={10}
                            max={90}
                            value={selectedClip.yPercent ?? 76}
                            onChange={(e) =>
                              handleUpdateSelectedClip({
                                yPercent: Number(e.target.value),
                              })
                            }
                            className="w-full mt-1 accent-[#d7bdec]"
                          />
                        </label>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <label className="block">
                          <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                            Filtro de Color
                          </span>
                          <select
                            value={selectedClip.filter}
                            onChange={(e) =>
                              handleUpdateSelectedClip({
                                filter: e.target.value as StudioFilterPreset,
                              })
                            }
                            className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2.5 py-2 stitch-body-sm text-[#e7e0ec]"
                          >
                            <option value="none">Natural</option>
                            <option value="dark-fantasy">Dark-Fantasy</option>
                            <option value="cinematic-warm">Cinematic Warm</option>
                            <option value="nocturno">Nocturno</option>
                            <option value="bw">Blanco y Negro</option>
                          </select>
                        </label>

                        <label className="block">
                          <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                            Velocidad ({selectedClip.speed}x)
                          </span>
                          <input
                            type="range"
                            min={0.5}
                            max={2.5}
                            step={0.1}
                            value={selectedClip.speed}
                            onChange={(e) =>
                              handleUpdateSelectedClip({
                                speed: Number(e.target.value),
                              })
                            }
                            className="w-full mt-1 accent-[#d7bdec]"
                          />
                        </label>

                        <label className="block">
                          <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                            Transición entrada
                          </span>
                          <select
                            value={selectedClip.transitionIn}
                            onChange={(e) =>
                              handleUpdateSelectedClip({
                                transitionIn: e.target.value as StudioTransition,
                              })
                            }
                            className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2.5 py-2 stitch-body-sm text-[#e7e0ec]"
                          >
                            <option value="none">Ninguna</option>
                            <option value="fade">Fade</option>
                            <option value="zoom">Zoom</option>
                            <option value="slide">Slide</option>
                          </select>
                        </label>

                        <label className="block">
                          <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                            Volumen ({Math.round(selectedClip.volume * 100)}%)
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={selectedClip.volume}
                            onChange={(e) =>
                              handleUpdateSelectedClip({
                                volume: Number(e.target.value),
                              })
                            }
                            className="w-full mt-1 accent-[#d7bdec]"
                          />
                        </label>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </aside>

          {/* Center Player / Code + Multi-Track Timeline */}
          <div
            className={`${
              mobilePanel === "editor" ? "flex flex-1" : "hidden"
            } lg:flex lg:col-span-6 flex-col min-h-0 overflow-hidden`}
          >
            <StudioPreviewPlayer
              composition={composition}
              currentTime={currentTime}
              isPlaying={isPlaying}
              totalDuration={totalDuration}
              viewMode={viewMode}
              watermarkAssetId={data.brandboard.watermarkAssetId}
              shareToken={shareToken}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onSeek={(sec) => {
                setIsPlaying(false);
                setCurrentTime(sec);
              }}
              onApplyCodeComposition={(nextComp) =>
                commitComposition(nextComp)
              }
            />

            <StudioTimeline
              composition={composition}
              currentTime={currentTime}
              totalDuration={totalDuration}
              selectedClipId={selectedClipId}
              highlightedClipIds={highlightedClipIds}
              onSeek={(sec) => {
                setIsPlaying(false);
                setCurrentTime(sec);
              }}
              onSelectClip={(id) => {
                setSelectedClipId(id);
                if (id) setLeftTab("tools");
              }}
              onSplitAtPlayhead={handleSplitAtPlayhead}
              onAddTextClip={() => {
                const res = applyStudioOperation(composition, {
                  type: "add_text_overlay",
                  text: "Nuevo título aquí",
                  startSec: currentTime,
                  durationSec: 3,
                });
                commitComposition(res.composition, res.affectedClipIds);
                setLeftTab("tools");
              }}
              onToggleTrackMute={(trackId: StudioTrackId) => {
                const next = JSON.parse(
                  JSON.stringify(composition)
                ) as StudioComposition;
                const tr = next.tracks.find((t) => t.id === trackId);
                if (tr) tr.muted = !tr.muted;
                commitComposition(next);
              }}
              onUpdateClipTiming={(clipId, patch) => {
                const res = applyStudioOperation(composition, {
                  type: "trim_clip",
                  clipId,
                  ...patch,
                });
                commitComposition(res.composition);
              }}
              onDeleteClip={(clipId) => {
                const res = applyStudioOperation(composition, {
                  type: "remove_clip",
                  clipId,
                });
                setSelectedClipId(null);
                commitComposition(res.composition);
              }}
            />
          </div>

          {/* Right Sidebar: AI Video Editing Copilot */}
          <div
            className={`${
              mobilePanel === "ai" ? "flex flex-1" : "hidden"
            } lg:flex lg:col-span-3 min-h-0 overflow-hidden`}
          >
            <StudioAiCopilot
              blockId={blockId}
              projectId={data.project.id}
              shareToken={shareToken}
              composition={composition}
              canUndo={undoStack.length > 0}
              onUndo={handleUndo}
              onAiCompositionApplied={(nextComp, affectedClipIds) =>
                commitComposition(nextComp, affectedClipIds)
              }
            />
          </div>
        </main>
      )}
    </div>
  );
};
