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
} from "@/lib/studio/compositionTypes";
import { StudioPreviewPlayer } from "./StudioPreviewPlayer";
import { StudioTimeline } from "./StudioTimeline";
import {
  StudioAiCopilot,
  type MediaStatePayload,
} from "./StudioAiCopilot";
import {
  StudioBrandboardDashboard,
  StudioExportModal,
} from "./StudioBrandboardDashboard";
import { StudioMediaSidebar } from "./StudioMediaSidebar";

const LAYOUT_STORAGE_KEY = "chron0v4_studio_layout_v1";
const DEFAULT_LAYOUT = {
  leftWidth: 260,
  rightWidth: 300,
  timelineHeight: 210,
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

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
  trashedAssets: ContentAsset[];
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
  const returnHref = shareToken
    ? `/share/${encodeURIComponent(shareToken)}`
    : "/";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<StudioLoadPayload | null>(null);

  const [composition, setComposition] = useState<StudioComposition | null>(null);
  const [undoStack, setUndoStack] = useState<StudioComposition[]>([]);
  const [redoStack, setRedoStack] = useState<StudioComposition[]>([]);

  const [viewMode, setViewMode] = useState<"preview" | "code" | "branding">(
    "preview"
  );
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [leftTab, setLeftTab] = useState<"media" | "tools">("media");
  const [mobilePanel, setMobilePanel] = useState<"editor" | "media" | "ai">(
    "editor"
  );
  const [layout, setLayout] = useState(DEFAULT_LAYOUT);
  const [draggingEdge, setDraggingEdge] = useState<
    "left" | "right" | "timeline" | null
  >(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [highlightedClipIds, setHighlightedClipIds] = useState<string[]>([]);
  const [syncState, setSyncState] = useState<"synced" | "saving">("synced");

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFrameRef = useRef<number | null>(null);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      try {
        const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<typeof DEFAULT_LAYOUT>;
        setLayout({
          leftWidth:
            typeof parsed.leftWidth === "number"
              ? clamp(parsed.leftWidth, 210, 460)
              : DEFAULT_LAYOUT.leftWidth,
          rightWidth:
            typeof parsed.rightWidth === "number"
              ? clamp(parsed.rightWidth, 240, 480)
              : DEFAULT_LAYOUT.rightWidth,
          timelineHeight:
            typeof parsed.timelineHeight === "number"
              ? clamp(parsed.timelineHeight, 140, 460)
              : DEFAULT_LAYOUT.timelineHeight,
        });
      } catch {
        // ignore invalid saved layout
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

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

  const handleTransformClip = useCallback(
    (
      clipId: string,
      patch: {
        xPercent?: number;
        yPercent?: number;
        scale?: number;
        rotationDeg?: number;
        opacity?: number;
      }
    ) => {
      if (!composition) return;
      const res = applyStudioOperation(composition, {
        type: "transform_clip",
        clipId,
        ...patch,
      });
      commitComposition(res.composition);
    },
    [composition, commitComposition]
  );

  const handleUpdateTextContent = useCallback(
    (clipId: string, textContent: string) => {
      if (!composition) return;
      const next = JSON.parse(JSON.stringify(composition)) as StudioComposition;
      for (const tr of next.tracks) {
        const clip = tr.clips.find((c) => c.id === clipId);
        if (clip) {
          clip.textContent = textContent;
          clip.label = textContent.trim().slice(0, 28) || "Subtítulo";
          break;
        }
      }
      commitComposition(next);
    },
    [composition, commitComposition]
  );

  const handleDuplicateClip = useCallback(
    (clipId: string) => {
      if (!composition) return;
      const res = applyStudioOperation(composition, {
        type: "duplicate_clip",
        clipId,
      });
      if (res.affectedClipIds.length > 0) {
        commitComposition(res.composition, res.affectedClipIds);
        setLeftTab("tools");
      }
    },
    [composition, commitComposition]
  );

  const handleDeleteClip = useCallback(
    (clipId: string) => {
      if (!composition) return;
      const res = applyStudioOperation(composition, {
        type: "remove_clip",
        clipId,
      });
      if (selectedClipId === clipId) {
        setSelectedClipId(null);
      }
      commitComposition(res.composition);
    },
    [composition, selectedClipId, commitComposition]
  );

  const handleAddScriptBlock = useCallback(() => {
    if (!composition) return;
    const res = applyStudioOperation(composition, {
      type: "add_script_block",
      label: "Escena · Nuevo bloque",
      scriptRole: "showcase",
      scriptNotes: "Describe el texto o locución de esta escena.",
      visualDirection: "Plano detalle con movimiento suave",
      startSec: currentTime,
      durationSec: 3,
    });
    commitComposition(res.composition, res.affectedClipIds);
    setLeftTab("tools");
  }, [composition, currentTime, commitComposition]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        if (selectedClipId) {
          e.preventDefault();
          handleDuplicateClip(selectedClipId);
        }
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedClipId
      ) {
        e.preventDefault();
        handleDeleteClip(selectedClipId);
      } else if (e.key.toLowerCase() === "s" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleSplitAtPlayhead();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selectedClipId,
    handleUndo,
    handleRedo,
    handleSplitAtPlayhead,
    handleDuplicateClip,
    handleDeleteClip,
  ]);

  const selectedClip: StudioClip | null = useMemo(() => {
    if (!composition || !selectedClipId) return null;
    for (const tr of composition.tracks) {
      const found = tr.clips.find((c) => c.id === selectedClipId);
      if (found) return found;
    }
    return null;
  }, [composition, selectedClipId]);

  const handleUpdateSelectedClip = useCallback(
    (patch: Partial<StudioClip>) => {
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
    },
    [composition, selectedClip, commitComposition]
  );

  const handleAddAssetToTrack = useCallback(
    (asset: ContentAsset, trackId: "V1" | "O1") => {
      if (!composition) return;
      const isVideo = asset.mediaKind === "VIDEO";
      const res = applyStudioOperation(composition, {
        type: "add_clip_to_track",
        assetId: asset.id,
        label: asset.fileName,
        kind: trackId === "O1" ? "image" : isVideo ? "video" : "image",
        trackId,
        durationSec: isVideo && trackId === "V1" ? 4.5 : 3,
      });
      commitComposition(res.composition, res.affectedClipIds);
    },
    [composition, commitComposition]
  );

  const handleDropAssetAtTime = useCallback(
    (assetId: string, trackId: "V1" | "O1" | "A1", startSec: number) => {
      if (!composition || !data) return;
      const asset = data.block.assets.find((a) => a.id === assetId);
      if (!asset) return;
      const isVideo = asset.mediaKind === "VIDEO";
      const res = applyStudioOperation(composition, {
        type: "add_clip_to_track",
        assetId: asset.id,
        label: asset.fileName,
        kind:
          trackId === "O1"
            ? "image"
            : trackId === "A1"
              ? "audio"
              : isVideo
                ? "video"
                : "image",
        trackId,
        startSec,
        durationSec: isVideo && trackId === "V1" ? 4.5 : 3,
      });
      commitComposition(res.composition, res.affectedClipIds);
      setIsPlaying(false);
      setCurrentTime(startSec);
    },
    [composition, data, commitComposition]
  );

  const handleDropAssetToStage = useCallback(
    (assetId: string, asOverlay: boolean) => {
      if (!data) return;
      const asset = data.block.assets.find((a) => a.id === assetId);
      if (!asset) return;
      handleAddAssetToTrack(asset, asOverlay ? "O1" : "V1");
    },
    [data, handleAddAssetToTrack]
  );

  const handleUploadFilesFromDrop = useCallback(
    async (files: FileList, folderId: string | null) => {
      if (!data) return;
      const list = Array.from(files).filter((f) => f.size > 0);
      if (list.length === 0) return;

      const endpoint = shareToken
        ? `/api/share/${encodeURIComponent(shareToken)}`
        : `/api/clients/${data.block.clientId}/content-blocks/${blockId}/assets`;

      for (const file of list) {
        const fd = new FormData();
        fd.append("files", file);
        if (folderId) fd.append("folderId", folderId);
        if (shareToken) {
          fd.append("blockId", blockId);
        } else {
          fd.append("uploadedBy", "Studio");
        }
        const res = await fetch(endpoint, { method: "POST", body: fd });
        if (!res.ok) {
          throw new Error(`No se pudo subir ${file.name}`);
        }
      }

      const refreshRes = await fetch(`/api/studio/${blockId}${studioQuery}`);
      const refreshJson = (await refreshRes.json()) as {
        success?: boolean;
        data?: StudioLoadPayload;
      };
      if (refreshRes.ok && refreshJson.success && refreshJson.data) {
        setData(refreshJson.data);
      }
    },
    [data, blockId, shareToken, studioQuery]
  );

  const applyMediaState = useCallback((nextState: MediaStatePayload) => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            trashedAssets: nextState.trashedAssets,
            block: {
              ...prev.block,
              folders: nextState.folders,
              assets: nextState.assets,
            },
          }
        : prev
    );
  }, []);

  const callMediaApi = useCallback(
    async (payload: Record<string, unknown>) => {
      const res = await fetch(`/api/studio/${blockId}/media${studioQuery}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: MediaStatePayload;
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "No se pudo actualizar los archivos");
      }
      applyMediaState(json.data);
    },
    [blockId, studioQuery, applyMediaState]
  );

  const handleCreateFolder = useCallback(
    async (name: string, parentId: string | null) => {
      await callMediaApi({ action: "create_folder", name, parentId });
    },
    [callMediaApi]
  );

  const handleRenameFolder = useCallback(
    async (folderId: string, name: string) => {
      await callMediaApi({ action: "rename_folder", folderId, name });
    },
    [callMediaApi]
  );

  const handleDeleteFolder = useCallback(
    async (folderId: string) => {
      await callMediaApi({ action: "delete_folder", folderId });
    },
    [callMediaApi]
  );

  const handleMoveAssets = useCallback(
    async (assetIds: string[], folderId: string | null) => {
      await callMediaApi({ action: "move_assets", assetIds, folderId });
    },
    [callMediaApi]
  );

  const handleTrashAssets = useCallback(
    async (assetIds: string[]) => {
      await callMediaApi({ action: "trash_assets", assetIds });
    },
    [callMediaApi]
  );

  const handleRestoreAssets = useCallback(
    async (assetIds: string[]) => {
      await callMediaApi({ action: "restore_assets", assetIds });
    },
    [callMediaApi]
  );

  const handleEmptyTrash = useCallback(
    async (assetIds?: string[]) => {
      await callMediaApi({ action: "empty_trash", assetIds });
    },
    [callMediaApi]
  );

  const handleBrandboardUpdated = useCallback(
    (nextBrandboard: StudioBrandboardDto) => {
      setData((prev) =>
        prev ? { ...prev, brandboard: nextBrandboard } : prev
      );
    },
    []
  );

  const persistLayout = useCallback((next: typeof DEFAULT_LAYOUT) => {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failure
    }
  }, []);

  const resetLayoutDimension = useCallback(
    (edge: "left" | "right" | "timeline") => {
      setLayout((prev) => {
        const next = {
          ...prev,
          ...(edge === "left"
            ? { leftWidth: DEFAULT_LAYOUT.leftWidth }
            : edge === "right"
              ? { rightWidth: DEFAULT_LAYOUT.rightWidth }
              : { timelineHeight: DEFAULT_LAYOUT.timelineHeight }),
        };
        persistLayout(next);
        return next;
      });
    },
    [persistLayout]
  );

  const startResize = useCallback(
    (edge: "left" | "right" | "timeline", e: React.PointerEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const startLayout = { ...layout };
      let latestLayout = startLayout;

      setDraggingEdge(edge);
      document.body.style.userSelect = "none";
      document.body.style.cursor =
        edge === "timeline" ? "row-resize" : "col-resize";

      const onPointerMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const next = {
          ...startLayout,
          ...(edge === "left"
            ? { leftWidth: clamp(startLayout.leftWidth + dx, 210, 460) }
            : edge === "right"
              ? { rightWidth: clamp(startLayout.rightWidth - dx, 240, 480) }
              : {
                  timelineHeight: clamp(
                    startLayout.timelineHeight - dy,
                    140,
                    460
                  ),
                }),
        };
        latestLayout = next;
        setLayout(next);
      };

      const onPointerUp = () => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
        setDraggingEdge(null);
        persistLayout(latestLayout);
      };

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    },
    [layout, persistLayout]
  );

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
    <div
      className="studio-compact h-screen w-screen overflow-hidden bg-[#07050c] text-[#e7e0ec] flex flex-col"
      style={
        {
          "--studio-left-w": `${layout.leftWidth}px`,
          "--studio-right-w": `${layout.rightWidth}px`,
          "--studio-timeline-h": `${layout.timelineHeight}px`,
        } as React.CSSProperties
      }
    >
      {/* Top Studio Header (#1d1a23) */}
      <header className="min-h-11 lg:h-11 shrink-0 bg-[#1d1a23] border-b border-[#4a454d] px-2.5 sm:px-3 py-1.5 lg:py-0 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={() => router.push(returnHref)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#211e27] border border-[#4a454d] stitch-headline-sm text-[#ccc4ce] hover:bg-[#2c2832] hover:text-[#e7e0ec] transition-colors whitespace-nowrap cursor-pointer"
          >
            <span className="sm:hidden">← Volver</span>
            <span className="hidden sm:inline">← Volver a carpeta</span>
          </button>

          <div className="hidden sm:flex items-center px-2.5 py-0.5 rounded-[5px] bg-[#100d15] border border-[#4a454d] min-w-0">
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
              className="bg-transparent stitch-body-md text-[#e7e0ec] focus:outline-none truncate w-40 lg:w-56"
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

        {/* Center 3-Tab Switcher: Preview | Código | Branding */}
        <nav className="flex items-center gap-1.5 overflow-x-auto max-w-full">
          <div className="flex items-center bg-[#211e27] p-0.5 rounded-[5px] border border-[#4a454d] gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMobilePanel("editor");
                setViewMode("preview");
              }}
              className={`px-2.5 py-1 rounded-[4px] stitch-headline-sm uppercase cursor-pointer ${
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
              className={`px-2.5 py-1 rounded-[4px] stitch-headline-sm uppercase flex items-center gap-1 cursor-pointer ${
                viewMode === "code"
                  ? "bg-[#1b082d] text-[#d7bdec] font-bold"
                  : "text-[#ccc4ce] hover:text-[#e7e0ec]"
              }`}
            >
              <span className="material-symbols-outlined text-[14px]">code</span>
              <span>Código</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobilePanel("editor");
                setViewMode("branding");
              }}
              className={`px-2.5 py-1 rounded-[4px] stitch-headline-sm uppercase flex items-center gap-1 cursor-pointer ${
                viewMode === "branding"
                  ? "bg-[#1b082d] text-[#d7bdec] font-bold"
                  : "text-[#ccc4ce] hover:text-[#e7e0ec]"
              }`}
            >
              <span className="material-symbols-outlined text-[14px]">
                palette
              </span>
              <span>Branding</span>
            </button>
          </div>
        </nav>

        {/* Right Status + Export CTA */}
        <div className="flex items-center gap-2 ml-auto lg:ml-0">
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] bg-[#211e27] border border-[#4a454d]">
            <span
              className={`w-2 h-2 rounded-full ${
                syncState === "saving"
                  ? "bg-[#d1c5b6] animate-pulse"
                  : "bg-[#d7bdec]"
              }`}
            />
            <span className="stitch-data-mono text-[#e7e0ec]">
              {syncState === "saving" ? "Guardando..." : "Sincronizado"}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="px-3 py-1 rounded-[5px] bg-[#d7bdec] text-[#3b284e] stitch-headline-sm uppercase shadow-[2px_2px_0px_#07050c] hover:brightness-110 transition-all whitespace-nowrap cursor-pointer"
          >
            Exportar MP4
          </button>
        </div>
      </header>

      {/* Mobile / Tablet Panel Switcher (all editor views reachable on small screens) */}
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
                className={`px-2.5 py-1 rounded-[5px] stitch-label-micro uppercase inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? "bg-[#1b082d] border border-[#d7bdec]/60 text-[#d7bdec]"
                    : "bg-[#211e27] border border-[#4a454d] text-[#ccc4ce]"
                }`}
              >
                <span className="material-symbols-outlined text-[14px]">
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
                className={`px-2 py-0.5 rounded-[4px] stitch-data-mono cursor-pointer ${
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

      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Sidebar: VS Code IDE Tree + Clip Inspector */}
        <StudioMediaSidebar
          assets={data.block.assets}
          trashedAssets={data.trashedAssets ?? []}
          folders={data.block.folders ?? []}
          leftTab={leftTab}
          selectedClip={selectedClip}
          shareToken={shareToken}
          mobileVisible={mobilePanel === "media"}
          onSelectTab={setLeftTab}
          onAddAssetToTrack={handleAddAssetToTrack}
          onUpdateSelectedClip={handleUpdateSelectedClip}
          onCreateFolder={handleCreateFolder}
          onRenameFolder={handleRenameFolder}
          onDeleteFolder={handleDeleteFolder}
          onMoveAssets={handleMoveAssets}
          onTrashAssets={handleTrashAssets}
          onRestoreAssets={handleRestoreAssets}
          onEmptyTrash={handleEmptyTrash}
          onUploadFiles={handleUploadFilesFromDrop}
        />

        {/* Interactive Left Resize Handle (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar panel de medios"
          title="Arrastra para ajustar ancho · Doble clic para restablecer"
          onPointerDown={(e) => startResize("left", e)}
          onDoubleClick={() => resetLayoutDimension("left")}
          className={`hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center border-x border-[#4a454d]/60 transition-colors group ${
            draggingEdge === "left"
              ? "bg-[#d7bdec]/45 border-[#d7bdec]"
              : "bg-[#15121a] hover:bg-[#d7bdec]/30 hover:border-[#d7bdec]/70"
          }`}
        >
          <span
            className={`w-0.5 h-8 rounded-full transition-colors ${
              draggingEdge === "left"
                ? "bg-[#d7bdec]"
                : "bg-[#4a454d] group-hover:bg-[#d7bdec]"
            }`}
          />
        </div>

        {/* Center Player / Code / Integrated Branding + Resizable Multi-Track Timeline */}
        <div
          className={`${
            mobilePanel === "editor" ? "flex flex-1" : "hidden"
          } lg:flex lg:flex-1 flex-col min-w-0 min-h-0 overflow-hidden`}
        >
          {viewMode === "branding" ? (
            <StudioBrandboardDashboard
              key={JSON.stringify(data.brandboard)}
              clientName={data.client.name}
              brandboard={data.brandboard}
              assets={data.block.assets}
              onSaveBrandboard={async (nextBoard) => {
                const res = await fetch(`/api/studio/${blockId}${studioQuery}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ brandboard: nextBoard }),
                });
                const json = await res.json();
                if (!res.ok || !json.success) {
                  throw new Error(
                    json.error || "No se pudo guardar el Brandboard"
                  );
                }
                setData((prev) =>
                  prev ? { ...prev, brandboard: nextBoard } : prev
                );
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
            />
          ) : (
            <StudioPreviewPlayer
              composition={composition}
              currentTime={currentTime}
              isPlaying={isPlaying}
              totalDuration={totalDuration}
              viewMode={viewMode}
              selectedClipId={selectedClipId}
              watermarkAssetId={data.brandboard.watermarkAssetId}
              shareToken={shareToken}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onSeek={(sec) => {
                setIsPlaying(false);
                setCurrentTime(sec);
              }}
              onSelectClip={(id) => {
                setSelectedClipId(id);
                if (id) setLeftTab("tools");
              }}
              onTransformClip={handleTransformClip}
              onUpdateTextContent={handleUpdateTextContent}
              onDuplicateClip={handleDuplicateClip}
              onDeleteClip={handleDeleteClip}
              onDropAssetToStage={handleDropAssetToStage}
              onChangeTemplate={(templateId) => {
                const res = applyStudioOperation(composition, {
                  type: "set_template",
                  templateId,
                });
                commitComposition(res.composition);
              }}
              onApplyCodeComposition={(nextComp) =>
                commitComposition(nextComp)
              }
            />
          )}

            {/* Interactive Horizontal Resize Handle (Timeline Height) */}
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Redimensionar altura del timeline"
              title="Arrastra para ajustar altura del timeline · Doble clic para restablecer"
              onPointerDown={(e) => startResize("timeline", e)}
              onDoubleClick={() => resetLayoutDimension("timeline")}
              className={`hidden lg:flex h-1.5 shrink-0 cursor-row-resize items-center justify-center border-y border-[#4a454d]/60 transition-colors group ${
                draggingEdge === "timeline"
                  ? "bg-[#d7bdec]/45 border-[#d7bdec]"
                  : "bg-[#15121a] hover:bg-[#d7bdec]/30 hover:border-[#d7bdec]/70"
              }`}
            >
              <span
                className={`h-0.5 w-10 rounded-full transition-colors ${
                  draggingEdge === "timeline"
                    ? "bg-[#d7bdec]"
                    : "bg-[#4a454d] group-hover:bg-[#d7bdec]"
                }`}
              />
            </div>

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
              onAddScriptBlock={handleAddScriptBlock}
              onDuplicateClip={handleDuplicateClip}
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
              onDeleteClip={handleDeleteClip}
              onDropAssetAtTime={handleDropAssetAtTime}
            />
          </div>

          {/* Interactive Right Resize Handle (Desktop) */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Redimensionar panel de Copiloto IA"
            title="Arrastra para ajustar ancho · Doble clic para restablecer"
            onPointerDown={(e) => startResize("right", e)}
            onDoubleClick={() => resetLayoutDimension("right")}
            className={`hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center border-x border-[#4a454d]/60 transition-colors group ${
              draggingEdge === "right"
                ? "bg-[#d7bdec]/45 border-[#d7bdec]"
                : "bg-[#15121a] hover:bg-[#d7bdec]/30 hover:border-[#d7bdec]/70"
            }`}
          >
            <span
              className={`w-0.5 h-8 rounded-full transition-colors ${
                draggingEdge === "right"
                  ? "bg-[#d7bdec]"
                  : "bg-[#4a454d] group-hover:bg-[#d7bdec]"
              }`}
            />
          </div>

          {/* Right Sidebar: AI Video Editing Copilot */}
          <div
            className={`${
              mobilePanel === "ai" ? "flex flex-1" : "hidden"
            } lg:flex lg:flex-none lg:w-[var(--studio-right-w)] shrink-0 min-h-0 overflow-hidden`}
          >
            <StudioAiCopilot
              blockId={blockId}
              projectId={data.project.id}
              shareToken={shareToken}
              composition={composition}
              folders={data.block.folders ?? []}
              assets={data.block.assets}
              canUndo={undoStack.length > 0}
              onUndo={handleUndo}
              onAiCompositionApplied={(nextComp, affectedClipIds) =>
                commitComposition(nextComp, affectedClipIds)
              }
              onFocusClip={(clipId) => {
                const found = composition.tracks
                  .flatMap((t) => t.clips)
                  .find((c) => c.id === clipId);
                setSelectedClipId(clipId);
                setLeftTab("tools");
                if (found) {
                  setIsPlaying(false);
                  setCurrentTime(found.startSec);
                }
                setMobilePanel("editor");
              }}
              onBrandboardUpdated={handleBrandboardUpdated}
              onMediaLibraryUpdated={applyMediaState}
              onTrashAssets={handleTrashAssets}
              onMoveAssets={handleMoveAssets}
            />
          </div>
        </main>

      <StudioExportModal
        open={exportModalOpen}
        blockId={blockId}
        projectId={data.project.id}
        shareToken={shareToken}
        composition={composition}
        exportedAssets={data.exportedAssets}
        ffmpegAvailable={data.ffmpegAvailable}
        onClose={() => setExportModalOpen(false)}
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
    </div>
  );
};
