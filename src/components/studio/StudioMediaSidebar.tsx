"use client";

import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import type { ContentAsset, ContentFolder } from "@/types";
import type {
  StudioClip,
  StudioFilterPreset,
  StudioScriptRole,
  StudioTransition,
} from "@/lib/studio/compositionTypes";

interface StudioMediaSidebarProps {
  assets: ContentAsset[];
  trashedAssets: ContentAsset[];
  folders: ContentFolder[];
  leftTab: "media" | "tools";
  selectedClip: StudioClip | null;
  shareToken: string | null;
  mobileVisible: boolean;
  onSelectTab: (tab: "media" | "tools") => void;
  onAddAssetToTrack: (asset: ContentAsset, trackId: "V1" | "O1") => void;
  onUpdateSelectedClip: (patch: Partial<StudioClip>) => void;
  onCreateFolder: (name: string, parentId: string | null) => Promise<void>;
  onRenameFolder: (folderId: string, name: string) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
  onMoveAssets: (assetIds: string[], folderId: string | null) => Promise<void>;
  onTrashAssets: (assetIds: string[]) => Promise<void>;
  onRestoreAssets: (assetIds: string[]) => Promise<void>;
  onEmptyTrash: (assetIds?: string[]) => Promise<void>;
  onUploadFiles?: (files: FileList, folderId: string | null) => Promise<void>;
}

interface IdeFileRowProps {
  asset: ContentAsset;
  thumbSrc: string;
  viewMode: "tree" | "grid";
  folders: ContentFolder[];
  onAdd: (asset: ContentAsset, trackId: "V1" | "O1") => void;
  onTrash: (assetIds: string[]) => Promise<void>;
  onMove: (assetIds: string[], folderId: string | null) => Promise<void>;
}

const IdeFileRow = memo(function IdeFileRow({
  asset,
  thumbSrc,
  viewMode,
  folders,
  onAdd,
  onTrash,
  onMove,
}: IdeFileRowProps) {
  const isVideo = asset.mediaKind === "VIDEO";
  const [posterFailed, setPosterFailed] = useState(false);
  const [showMoveMenu, setShowMoveMenu] = useState(false);

  if (viewMode === "grid") {
    return (
      <div
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("text/chron0v4-asset", asset.id);
        }}
        style={{ contentVisibility: "auto", containIntrinsicSize: "110px" }}
        className="group relative rounded-[6px] bg-[#211e27] border border-[#4a454d] hover:border-[#d7bdec]/60 overflow-hidden flex flex-col"
      >
        <div className="relative h-20 w-full bg-[#07050c] flex items-center justify-center overflow-hidden">
          {isVideo && posterFailed ? (
            <span className="material-symbols-outlined text-[20px] text-[#d7bdec] ms-fill">
              movie
            </span>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumbSrc}
              alt={asset.fileName}
              loading="lazy"
              decoding="async"
              onError={isVideo ? () => setPosterFailed(true) : undefined}
              className="w-full h-full object-cover"
            />
          )}
          <span className="absolute top-1 left-1 px-1 rounded-[2px] bg-[#07050c]/85 text-[8px] font-mono text-[#d1c5b6]">
            {isVideo ? "MP4" : "IMG"}
          </span>
          <button
            type="button"
            title="Enviar a Papelera (7d)"
            onClick={() => void onTrash([asset.id])}
            className="opacity-0 group-hover:opacity-100 transition-opacity absolute top-1 right-1 p-0.5 rounded-[3px] bg-[#07050c]/85 text-[#ccc4ce] hover:text-[#ffb4ab] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[13px] block">
              delete
            </span>
          </button>
        </div>

        <div className="p-1.5 space-y-1">
          <p
            className="stitch-data-mono text-[#e7e0ec] truncate"
            title={asset.fileName}
          >
            {asset.fileName}
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onAdd(asset, "V1")}
              className="flex-1 py-0.5 rounded-[3px] bg-[#1b082d] border border-[#4a454d] text-[#d7bdec] stitch-label-micro uppercase cursor-pointer hover:brightness-110"
            >
              +V1
            </button>
            {!isVideo && (
              <button
                type="button"
                onClick={() => onAdd(asset, "O1")}
                className="flex-1 py-0.5 rounded-[3px] bg-[#261c3d] border border-[#4a454d] text-[#d2c1d6] stitch-label-micro uppercase cursor-pointer"
              >
                +Capa
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/chron0v4-asset", asset.id);
        e.dataTransfer.effectAllowed = "copyMove";
      }}
      style={{ contentVisibility: "auto", containIntrinsicSize: "24px" }}
      className="group relative flex items-center gap-1.5 py-[2px] px-1 min-h-[24px] rounded-[3px] hover:bg-[#261c3d]/70 border border-transparent hover:border-[#d7bdec]/30 transition-colors cursor-grab active:cursor-grabbing"
    >
      <div className="w-4 h-4 rounded-[2px] overflow-hidden bg-[#07050c] border border-[#4a454d]/70 shrink-0 flex items-center justify-center relative">
        {isVideo && posterFailed ? (
          <span className="material-symbols-outlined text-[11px] text-[#d7bdec] ms-fill">
            movie
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbSrc}
            alt={asset.fileName}
            loading="lazy"
            decoding="async"
            onError={isVideo ? () => setPosterFailed(true) : undefined}
            className="w-full h-full object-cover"
          />
        )}
      </div>

      <span
        className="font-mono text-[11.5px] leading-tight text-[#e7e0ec] truncate flex-1 min-w-0"
        title={`${asset.fileName} · Arrastra al timeline/canvas para añadir, o sobre una carpeta para mover`}
      >
        {asset.fileName}
      </span>

      <span
        className={`px-1 rounded-[2px] text-[8px] font-mono shrink-0 group-hover:hidden ${
          isVideo
            ? "bg-[#1b082d] text-[#d7bdec] border border-[#d7bdec]/35"
            : "bg-[#142029] text-[#7dd3fc]/85 border border-[#38bdf8]/25"
        }`}
      >
        {isVideo ? "MP4" : "IMG"}
      </span>

      {/* Quick IDE Hover Actions */}
      <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          title="Añadir a pista V1"
          onClick={() => onAdd(asset, "V1")}
          className="px-1 py-0 rounded-[2px] bg-[#1b082d] border border-[#d7bdec]/45 text-[#d7bdec] text-[9px] font-mono leading-[14px] cursor-pointer hover:brightness-110"
        >
          +V1
        </button>
        {!isVideo && (
          <button
            type="button"
            title="Añadir como capa O1"
            onClick={() => onAdd(asset, "O1")}
            className="px-1 py-0 rounded-[2px] bg-[#261c3d] border border-[#4a454d] text-[#d2c1d6] text-[9px] font-mono leading-[14px] cursor-pointer"
          >
            +C
          </button>
        )}
        <button
          type="button"
          title="Mover a carpeta"
          onClick={(e) => {
            e.stopPropagation();
            setShowMoveMenu((s) => !s);
          }}
          className="p-0.5 rounded-[2px] text-[#ccc4ce] hover:text-[#d7bdec] cursor-pointer"
        >
          <span className="material-symbols-outlined text-[12px] block">
            drive_file_move
          </span>
        </button>
        <button
          type="button"
          title="Mover a Papelera (7d)"
          onClick={() => void onTrash([asset.id])}
          className="p-0.5 rounded-[3px] text-[#ccc4ce] hover:text-[#ffb4ab] cursor-pointer"
        >
          <span className="material-symbols-outlined text-[13px] block">
            delete
          </span>
        </button>
      </div>

      {showMoveMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-1 top-7 z-40 w-44 bg-[#2c2832] border border-[#4a454d] rounded-[6px] shadow-xl py-1"
        >
          <div className="px-2 py-0.5 flex items-center justify-between border-b border-[#4a454d]/60">
            <span className="stitch-label-micro uppercase text-[#d1c5b6]">
              Mover a:
            </span>
            <button
              type="button"
              onClick={() => setShowMoveMenu(false)}
              className="text-[#ccc4ce] hover:text-white cursor-pointer"
            >
              <span className="material-symbols-outlined text-[12px]">close</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowMoveMenu(false);
              void onMove([asset.id], null);
            }}
            className="w-full px-2.5 py-1 text-left stitch-body-sm text-[#e7e0ec] hover:bg-[#37333d] truncate cursor-pointer"
          >
            / Raíz del bloque
          </button>
          {folders.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setShowMoveMenu(false);
                void onMove([asset.id], f.id);
              }}
              className="w-full px-2.5 py-1 text-left stitch-body-sm text-[#e7e0ec] hover:bg-[#37333d] truncate cursor-pointer"
            >
              📁 {f.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

export const StudioMediaSidebar = memo(function StudioMediaSidebar({
  assets,
  trashedAssets,
  folders,
  leftTab,
  selectedClip,
  shareToken,
  mobileVisible,
  onSelectTab,
  onAddAssetToTrack,
  onUpdateSelectedClip,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveAssets,
  onTrashAssets,
  onRestoreAssets,
  onEmptyTrash,
  onUploadFiles,
}: StudioMediaSidebarProps) {
  const [mediaQuery, setMediaQuery] = useState("");
  const [viewMode, setViewMode] = useState<"tree" | "grid">("tree");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({
    __root__: true,
  });
  const [dragTargetId, setDragTargetId] = useState<string | "__root__" | null>(
    null
  );
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [fileDropActive, setFileDropActive] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [trashExpanded, setTrashExpanded] = useState(false);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => setNowMs(Date.now()));
    return () => cancelAnimationFrame(rafId);
  }, []);

  const folderMap = useMemo(() => {
    const m = new Map<string, ContentFolder>();
    for (const f of folders) m.set(f.id, f);
    return m;
  }, [folders]);

  const effectiveSelectedFolderId =
    selectedFolderId && folderMap.has(selectedFolderId)
      ? selectedFolderId
      : null;

  const childrenByParent = useMemo(() => {
    const m = new Map<string | null, ContentFolder[]>();
    for (const f of folders) {
      const p = f.parentId && folderMap.has(f.parentId) ? f.parentId : null;
      const list = m.get(p) ?? [];
      list.push(f);
      m.set(p, list);
    }
    return m;
  }, [folders, folderMap]);

  const assetsByFolder = useMemo(() => {
    const m = new Map<string | null, ContentAsset[]>();
    for (const a of assets) {
      const fid = a.folderId && folderMap.has(a.folderId) ? a.folderId : null;
      const list = m.get(fid) ?? [];
      list.push(a);
      m.set(fid, list);
    }
    return m;
  }, [assets, folderMap]);

  const normalizedQuery = mediaQuery.trim().toLowerCase();
  const visibleAssetsForScope = useMemo(() => {
    if (normalizedQuery) {
      return assets.filter((a) =>
        a.fileName.toLowerCase().includes(normalizedQuery)
      );
    }
    return assetsByFolder.get(effectiveSelectedFolderId) ?? [];
  }, [assets, assetsByFolder, effectiveSelectedFolderId, normalizedQuery]);

  const batchKey = `${viewMode}|${effectiveSelectedFolderId ?? "root"}|${normalizedQuery}`;
  const [batchState, setBatchState] = useState<{ key: string; limit: number }>({
    key: batchKey,
    limit: 40,
  });
  const visibleLimit = batchState.key === batchKey ? batchState.limit : 40;

  useEffect(() => {
    const node = loadMoreRef.current;
    if (leftTab !== "media" || !node) return;
    const totalInList = visibleAssetsForScope.length;
    if (visibleLimit >= totalInList) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setBatchState((prev) => ({
            key: batchKey,
            limit: (prev.key === batchKey ? prev.limit : 40) + 40,
          }));
        }
      },
      { rootMargin: "300px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [leftTab, batchKey, visibleLimit, visibleAssetsForScope.length]);

  const buildThumbUrl = (assetId: string) => {
    const params = new URLSearchParams({ thumb: "sm" });
    if (shareToken) params.set("shareToken", shareToken);
    return `/api/media/${assetId}?${params.toString()}`;
  };

  const toggleExpand = (key: string) => {
    setExpandedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExternalFilesUpload = async (
    files: FileList | null,
    targetFolderId: string | null
  ) => {
    if (!files || files.length === 0 || !onUploadFiles || uploadingFiles) return;
    setUploadingFiles(true);
    try {
      await onUploadFiles(files, targetFolderId);
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleFolderDrop = (
    e: React.DragEvent,
    targetFolderId: string | null
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragTargetId(null);
    setFileDropActive(false);
    const assetId = e.dataTransfer.getData("text/chron0v4-asset");
    if (assetId) {
      void onMoveAssets([assetId], targetFolderId);
      return;
    }
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleExternalFilesUpload(e.dataTransfer.files, targetFolderId);
    }
  };

  const submitCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim() || busyAction) return;
    setBusyAction(true);
    try {
      await onCreateFolder(newFolderName.trim(), effectiveSelectedFolderId);
      setExpandedMap((prev) => ({
        ...prev,
        [effectiveSelectedFolderId ?? "__root__"]: true,
      }));
      setNewFolderName("");
      setCreatingFolder(false);
    } finally {
      setBusyAction(false);
    }
  };

  const submitRenameFolder = async (folderId: string) => {
    if (!renameValue.trim() || busyAction) return;
    setBusyAction(true);
    try {
      await onRenameFolder(folderId, renameValue.trim());
      setRenamingFolderId(null);
      setRenameValue("");
    } finally {
      setBusyAction(false);
    }
  };

  const renderTreeBranch = (parentId: string | null, depth = 0) => {
    const childFolders = childrenByParent.get(parentId) ?? [];
    const branchFiles = assetsByFolder.get(parentId) ?? [];
    const shownFiles =
      parentId === effectiveSelectedFolderId
        ? branchFiles.slice(0, visibleLimit)
        : branchFiles.slice(0, 40);

    return (
      <div
        className={
          depth > 0
            ? "ml-2.5 pl-2 border-l border-[#4a454d]/55 space-y-[1px]"
            : "space-y-[1px]"
        }
      >
        {childFolders.map((folder) => {
          const isExpanded = Boolean(expandedMap[folder.id]);
          const isSelected = effectiveSelectedFolderId === folder.id;
          const folderFiles = assetsByFolder.get(folder.id) ?? [];
          const hasKids =
            (childrenByParent.get(folder.id)?.length ?? 0) > 0 ||
            folderFiles.length > 0;
          const isDragOver = dragTargetId === folder.id;

          return (
            <div key={folder.id}>
              {renamingFolderId === folder.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitRenameFolder(folder.id);
                  }}
                  className="flex items-center gap-1 px-1 py-0.5"
                >
                  <input
                    autoFocus
                    type="text"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setRenamingFolderId(null);
                    }}
                    className="flex-1 min-w-0 bg-[#100d15] border border-[#d7bdec]/60 rounded-[3px] px-1.5 py-0.5 font-mono text-[11px] text-[#e7e0ec] outline-none"
                  />
                  <button
                    type="submit"
                    className="px-1.5 py-0.5 rounded bg-[#d7bdec] text-[#3b284e] text-[9px] font-mono uppercase cursor-pointer"
                  >
                    OK
                  </button>
                </form>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragTargetId(folder.id);
                  }}
                  onDragLeave={() => {
                    if (dragTargetId === folder.id) setDragTargetId(null);
                  }}
                  onDrop={(e) => handleFolderDrop(e, folder.id)}
                  className={`group flex items-center justify-between gap-1 py-[2px] px-1 min-h-[24px] rounded-[3px] border transition-colors ${
                    isDragOver
                      ? "bg-[#1b082d] border-[#d7bdec]"
                      : isSelected
                        ? "bg-[#1b082d]/85 border-[#4a454d]/80 text-[#e7e0ec]"
                        : "border-transparent hover:bg-[#2c2832]/80 text-[#ccc4ce]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFolderId(folder.id);
                      toggleExpand(folder.id);
                    }}
                    className="flex items-center gap-1 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[13px] text-[#9c8bb8] shrink-0">
                      {hasKids
                        ? isExpanded
                          ? "expand_more"
                          : "chevron_right"
                        : "chevron_right"}
                    </span>
                    <span
                      className={`material-symbols-outlined text-[14px] shrink-0 ${
                        isExpanded || isSelected
                          ? "text-[#d7bdec] ms-fill"
                          : "text-[#d1c5b6]"
                      }`}
                    >
                      {isExpanded ? "folder_open" : "folder"}
                    </span>
                    <span className="font-mono text-[11.5px] leading-tight truncate text-[#e7e0ec]">
                      {folder.name}
                    </span>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <div className="hidden group-hover:flex items-center gap-0.5 mr-0.5">
                      <button
                        type="button"
                        title="Renombrar subcarpeta"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingFolderId(folder.id);
                          setRenameValue(folder.name);
                        }}
                        className="p-0.5 text-[#ccc4ce] hover:text-[#d7bdec] cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[11px] block">
                          edit
                        </span>
                      </button>
                      <button
                        type="button"
                        title="Eliminar subcarpeta"
                        onClick={(e) => {
                          e.stopPropagation();
                          void onDeleteFolder(folder.id);
                        }}
                        className="p-0.5 text-[#ccc4ce] hover:text-[#ffb4ab] cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[11px] block">
                          delete
                        </span>
                      </button>
                    </div>
                    <span className="font-mono text-[10px] text-[#9c8bb8]">
                      {folderFiles.length}
                    </span>
                  </div>
                </div>
              )}

              {isExpanded && renderTreeBranch(folder.id, depth + 1)}
            </div>
          );
        })}

        {shownFiles.map((asset) => (
          <IdeFileRow
            key={asset.id}
            asset={asset}
            thumbSrc={buildThumbUrl(asset.id)}
            viewMode="tree"
            folders={folders}
            onAdd={onAddAssetToTrack}
            onTrash={onTrashAssets}
            onMove={onMoveAssets}
          />
        ))}

        {parentId === effectiveSelectedFolderId &&
          visibleLimit < branchFiles.length && (
            <div
              ref={loadMoreRef}
              className="py-1.5 text-center stitch-label-micro text-[#9c8bb8]"
            >
              Cargando ({visibleLimit}/{branchFiles.length})...
            </div>
          )}
      </div>
    );
  };

  const getDaysLeft = (trashedAtIso?: string | null) => {
    if (!trashedAtIso || !nowMs) return "7d";
    const expiresAt =
      new Date(trashedAtIso).getTime() + 7 * 24 * 60 * 60 * 1000;
    const days = Math.max(1, Math.ceil((expiresAt - nowMs) / (24 * 60 * 60 * 1000)));
    return `${days}d`;
  };

  return (
    <aside
      className={`${
        mobileVisible ? "flex flex-1" : "hidden"
      } lg:flex lg:flex-none lg:w-[var(--studio-left-w)] shrink-0 bg-[#1d1a23] flex-col min-h-0 overflow-hidden`}
    >
      {/* Top Left Tabs: Medios | Herramientas */}
      <div className="flex items-center px-3 pt-2 gap-4 bg-[#211e27] border-b border-[#4a454d] shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab("media")}
          className={`pb-2 stitch-headline-sm uppercase cursor-pointer ${
            leftTab === "media"
              ? "text-[#e7e0ec] border-b-2 border-[#d7bdec]"
              : "text-[#ccc4ce] hover:text-[#e7e0ec]"
          }`}
        >
          Medios ({assets.length})
        </button>
        <button
          type="button"
          onClick={() => onSelectTab("tools")}
          className={`pb-2 stitch-headline-sm uppercase cursor-pointer ${
            leftTab === "tools"
              ? "text-[#e7e0ec] border-b-2 border-[#d7bdec]"
              : "text-[#ccc4ce] hover:text-[#e7e0ec]"
          }`}
        >
          Herramientas
        </button>
      </div>

      {leftTab === "media" ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* IDE Explorer Toolbar: Search + New Folder + Tree/Grid Toggle */}
          <div className="p-2 border-b border-[#4a454d]/60 space-y-1.5 bg-[#15121a] shrink-0">
            <div className="flex items-center gap-1">
              <div className="flex-1 min-w-0 flex items-center gap-1.5 px-2 py-1 rounded-[5px] bg-[#100d15] border border-[#4a454d]">
                <span className="material-symbols-outlined text-[14px] text-[#ccc4ce]">
                  search
                </span>
                <input
                  type="text"
                  value={mediaQuery}
                  onChange={(e) => setMediaQuery(e.target.value)}
                  placeholder="Buscar..."
                  className="bg-transparent w-full stitch-body-sm text-[#e7e0ec] placeholder-[#9c8bb8] outline-none"
                />
              </div>

              <button
                type="button"
                title="Crear nueva subcarpeta"
                onClick={() => setCreatingFolder((s) => !s)}
                className={`p-1.5 rounded-[5px] border cursor-pointer ${
                  creatingFolder
                    ? "bg-[#1b082d] border-[#d7bdec] text-[#d7bdec]"
                    : "bg-[#211e27] border-[#4a454d] text-[#ccc4ce] hover:text-[#e7e0ec]"
                }`}
              >
                <span className="material-symbols-outlined text-[15px] block">
                  create_new_folder
                </span>
              </button>

              <button
                type="button"
                title={
                  viewMode === "tree"
                    ? "Cambiar a vista Miniaturas"
                    : "Cambiar a vista Árbol IDE"
                }
                onClick={() =>
                  setViewMode((m) => (m === "tree" ? "grid" : "tree"))
                }
                className="p-1.5 rounded-[5px] bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] hover:text-[#d7bdec] cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px] block">
                  {viewMode === "tree" ? "grid_view" : "account_tree"}
                </span>
              </button>
            </div>

            {creatingFolder && (
              <form
                onSubmit={(e) => void submitCreateFolder(e)}
                className="flex items-center gap-1"
              >
                <input
                  autoFocus
                  type="text"
                  required
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder={
                    effectiveSelectedFolderId
                      ? "Subcarpeta aquí..."
                      : "Nueva subcarpeta en raíz..."
                  }
                  className="flex-1 min-w-0 bg-[#100d15] border border-[#d7bdec]/60 rounded-[4px] px-2 py-1 stitch-body-sm text-[#e7e0ec] outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-2 py-1 rounded-[4px] bg-[#d7bdec] text-[#3b284e] stitch-label-micro uppercase cursor-pointer"
                >
                  Crear
                </button>
              </form>
            )}
          </div>

          {/* Scrollable Explorer Body */}
          <div
            onDragOver={(e) => {
              if (!onUploadFiles || !e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              setFileDropActive(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setFileDropActive(false);
              }
            }}
            onDrop={(e) => {
              if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
              e.preventDefault();
              setFileDropActive(false);
              void handleExternalFilesUpload(
                e.dataTransfer.files,
                effectiveSelectedFolderId
              );
            }}
            className={`flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1.5 relative transition-colors ${
              fileDropActive ? "bg-[#1b082d]/40 ring-1 ring-inset ring-[#d7bdec]/70" : ""
            }`}
          >
            {(fileDropActive || uploadingFiles) && (
              <div className="px-2 py-1 rounded-[4px] bg-[#1b082d] border border-[#d7bdec]/65 stitch-label-micro uppercase text-[#d7bdec] flex items-center justify-center gap-1.5">
                <span className="material-symbols-outlined text-[13px]">
                  {uploadingFiles ? "autorenew" : "upload_file"}
                </span>
                <span>
                  {uploadingFiles
                    ? "Subiendo archivos al bloque..."
                    : "Soltar archivos para subir aquí"}
                </span>
              </div>
            )}
            {normalizedQuery ? (
              <div className="space-y-1">
                <p className="px-1 stitch-label-micro uppercase text-[#9c8bb8]">
                  Coincidencias ({visibleAssetsForScope.length})
                </p>
                {viewMode === "grid" ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    {visibleAssetsForScope
                      .slice(0, visibleLimit)
                      .map((asset) => (
                        <IdeFileRow
                          key={asset.id}
                          asset={asset}
                          thumbSrc={buildThumbUrl(asset.id)}
                          viewMode="grid"
                          folders={folders}
                          onAdd={onAddAssetToTrack}
                          onTrash={onTrashAssets}
                          onMove={onMoveAssets}
                        />
                      ))}
                  </div>
                ) : (
                  visibleAssetsForScope
                    .slice(0, visibleLimit)
                    .map((asset) => (
                      <IdeFileRow
                        key={asset.id}
                        asset={asset}
                        thumbSrc={buildThumbUrl(asset.id)}
                        viewMode="tree"
                        folders={folders}
                        onAdd={onAddAssetToTrack}
                        onTrash={onTrashAssets}
                        onMove={onMoveAssets}
                      />
                    ))
                )}
              </div>
            ) : viewMode === "grid" ? (
              <div className="space-y-2">
                {/* Folder selector pills for grid mode */}
                <div className="flex flex-wrap gap-1 px-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedFolderId(null)}
                    className={`px-2 py-0.5 rounded-[4px] stitch-label-micro uppercase border cursor-pointer ${
                      effectiveSelectedFolderId === null
                        ? "bg-[#1b082d] border-[#d7bdec]/60 text-[#d7bdec]"
                        : "bg-[#211e27] border-[#4a454d] text-[#ccc4ce]"
                    }`}
                  >
                    Raíz ({assetsByFolder.get(null)?.length ?? 0})
                  </button>
                  {folders.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSelectedFolderId(f.id)}
                      className={`px-2 py-0.5 rounded-[4px] stitch-label-micro uppercase border cursor-pointer ${
                        effectiveSelectedFolderId === f.id
                          ? "bg-[#1b082d] border-[#d7bdec]/60 text-[#d7bdec]"
                          : "bg-[#211e27] border-[#4a454d] text-[#ccc4ce]"
                      }`}
                    >
                      {f.name} ({assetsByFolder.get(f.id)?.length ?? 0})
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {visibleAssetsForScope
                    .slice(0, visibleLimit)
                    .map((asset) => (
                      <IdeFileRow
                        key={asset.id}
                        asset={asset}
                        thumbSrc={buildThumbUrl(asset.id)}
                        viewMode="grid"
                        folders={folders}
                        onAdd={onAddAssetToTrack}
                        onTrash={onTrashAssets}
                        onMove={onMoveAssets}
                      />
                    ))}
                </div>

                {visibleLimit < visibleAssetsForScope.length && (
                  <div
                    ref={loadMoreRef}
                    className="py-2 text-center stitch-label-micro text-[#9c8bb8]"
                  >
                    Cargando ({visibleLimit}/{visibleAssetsForScope.length})...
                  </div>
                )}
              </div>
            ) : (
              /* VS Code-Style Hierarchical IDE Tree */
              <div className="space-y-[1px]">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragTargetId("__root__");
                  }}
                  onDragLeave={() => {
                    if (dragTargetId === "__root__") setDragTargetId(null);
                  }}
                  onDrop={(e) => handleFolderDrop(e, null)}
                  className={`flex items-center justify-between py-[2px] px-1 min-h-[24px] rounded-[3px] border transition-colors ${
                    dragTargetId === "__root__"
                      ? "bg-[#1b082d] border-[#d7bdec]"
                      : effectiveSelectedFolderId === null
                        ? "bg-[#1b082d]/85 border-[#4a454d]/80"
                        : "border-transparent hover:bg-[#2c2832]/80"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFolderId(null);
                      toggleExpand("__root__");
                    }}
                    className="flex items-center gap-1 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[13px] text-[#9c8bb8]">
                      {expandedMap.__root__ ? "expand_more" : "chevron_right"}
                    </span>
                    <span className="material-symbols-outlined text-[14px] text-[#d7bdec] ms-fill">
                      folder_special
                    </span>
                    <span className="font-mono text-[11.5px] leading-tight text-[#e7e0ec] truncate font-semibold">
                      Raíz del bloque
                    </span>
                  </button>
                  <span className="font-mono text-[10px] text-[#9c8bb8]">
                    {assetsByFolder.get(null)?.length ?? 0}
                  </span>
                </div>

                {expandedMap.__root__ && renderTreeBranch(null, 1)}
              </div>
            )}

            {/* 7-Day Recoverable Trash Branch */}
            <div className="pt-2 mt-2 border-t border-[#4a454d]/60">
              <div className="flex items-center justify-between px-1.5 py-1 rounded-[4px] hover:bg-[#2c2832]">
                <button
                  type="button"
                  onClick={() => setTrashExpanded((s) => !s)}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[14px] text-[#9c8bb8]">
                    {trashExpanded ? "expand_more" : "chevron_right"}
                  </span>
                  <span className="material-symbols-outlined text-[14px] text-[#d1c5b6]">
                    delete_outline
                  </span>
                  <span className="stitch-data-mono text-[#d1c5b6] truncate">
                    Papelera (7 días)
                  </span>
                </button>
                <span className="stitch-label-micro text-[#9c8bb8]">
                  {trashedAssets.length}
                </span>
              </div>

              {trashExpanded && (
                <div className="pl-2.5 ml-2 border-l border-[#4a454d]/55 space-y-1 mt-1">
                  {trashedAssets.length === 0 ? (
                    <p className="px-2 py-1 stitch-body-sm text-[#9c8bb8]">
                      La papelera está vacía.
                    </p>
                  ) : (
                    <>
                      {confirmEmptyTrash ? (
                        <div className="p-2 rounded-[5px] bg-[#93000a]/25 border border-[#ffb4ab]/50 space-y-1.5">
                          <p className="stitch-body-sm text-[#ffb4ab]">
                            ¿Eliminar definitivamente{" "}
                            <strong>{trashedAssets.length}</strong> archivo(s)?
                          </p>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmEmptyTrash(false);
                                void onEmptyTrash();
                              }}
                              className="flex-1 py-1 rounded bg-[#ffb4ab] text-[#3b0b0c] stitch-label-micro uppercase cursor-pointer"
                            >
                              Sí, vaciar ({trashedAssets.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmEmptyTrash(false)}
                              className="py-1 px-2 rounded bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] stitch-label-micro uppercase cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmEmptyTrash(true)}
                          className="w-full py-1 px-2 rounded-[4px] bg-[#211e27] hover:bg-[#93000a]/30 border border-[#4a454d] text-[#ffb4ab] stitch-label-micro uppercase cursor-pointer"
                        >
                          Vaciar papelera ({trashedAssets.length})
                        </button>
                      )}

                      {trashedAssets.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-1.5 py-1 px-1.5 rounded-[4px] bg-[#15121a] border border-[#4a454d]/60"
                        >
                          <span className="stitch-data-mono text-[#ccc4ce] truncate flex-1 min-w-0">
                            {item.fileName}
                          </span>
                          <span className="stitch-label-micro text-[#9c8bb8] shrink-0">
                            {getDaysLeft(item.trashedAt)}
                          </span>
                          <button
                            type="button"
                            title="Restaurar archivo"
                            onClick={() => void onRestoreAssets([item.id])}
                            className="px-1.5 py-0.5 rounded bg-[#1b082d] border border-[#d7bdec]/45 text-[#d7bdec] stitch-label-micro uppercase cursor-pointer shrink-0"
                          >
                            Restaurar
                          </button>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
          {!selectedClip ? (
            <p className="stitch-body-sm text-[#ccc4ce]">
              Selecciona un clip en el timeline inferior para editar recortes,
              velocidad, filtros o texto.
            </p>
          ) : (
            <>
              <div className="p-2.5 rounded-[6px] bg-[#211e27] border border-[#4a454d]">
                <span className="stitch-label-micro uppercase text-[#d1c5b6]">
                  Clip seleccionado ({selectedClip.trackId})
                </span>
                <p className="stitch-data-mono text-[#e7e0ec] truncate mt-0.5">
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
                      onUpdateSelectedClip({
                        startSec: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1 stitch-data-mono text-[#e7e0ec]"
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
                      onUpdateSelectedClip({
                        durationSec: Math.max(0.3, Number(e.target.value)),
                      })
                    }
                    className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1 stitch-data-mono text-[#e7e0ec]"
                  />
                </label>
              </div>

              {selectedClip.kind === "script" ? (
                <div className="space-y-2.5">
                  <div className="px-2 py-1.5 rounded-[6px] bg-[#142029] border border-[#38bdf8]/40 text-[#7dd3fc] stitch-label-micro uppercase">
                    Bloque de Guión IA (S1)
                  </div>

                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Rol narrativo
                    </span>
                    <select
                      value={selectedClip.scriptRole ?? "showcase"}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          scriptRole: e.target.value as StudioScriptRole,
                        })
                      }
                      className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1.5 stitch-body-sm text-[#e7e0ec]"
                    >
                      <option value="hook">HOOK · Gancho inicial</option>
                      <option value="problem">PROBLEM · Tensión / Dolor</option>
                      <option value="showcase">SHOWCASE · Muestra visual</option>
                      <option value="proof">PROOF · Prueba / Ambiente</option>
                      <option value="cta">CTA · Llamado a la acción</option>
                      <option value="transition">TRANSITION · Respiro / Corte</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Título del bloque
                    </span>
                    <input
                      type="text"
                      value={selectedClip.label}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          label: e.target.value || "Bloque S1",
                        })
                      }
                      className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1.5 stitch-body-sm text-[#e7e0ec]"
                    />
                  </label>

                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Guión / Copy de voz o texto
                    </span>
                    <textarea
                      rows={3}
                      value={selectedClip.scriptNotes ?? ""}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          scriptNotes: e.target.value,
                        })
                      }
                      placeholder="Qué se dice o se lee en esta escena..."
                      className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] p-2 stitch-body-sm text-[#e7e0ec]"
                    />
                  </label>

                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Dirección visual y ritmo
                    </span>
                    <textarea
                      rows={2}
                      value={selectedClip.visualDirection ?? ""}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          visualDirection: e.target.value,
                        })
                      }
                      placeholder="Ej. Zoom in 1.15x, plano detalle, corte al beat..."
                      className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] p-2 stitch-body-sm text-[#e7e0ec]"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-2">
                    <label className="block">
                      <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                        Rasgo de referencia
                      </span>
                      <input
                        type="text"
                        value={selectedClip.referenceTag ?? ""}
                        onChange={(e) =>
                          onUpdateSelectedClip({
                            referenceTag: e.target.value,
                          })
                        }
                        placeholder="Ej. Hook rápido 0.8s + tipografía hueso"
                        className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1 stitch-data-mono text-[#e7e0ec]"
                      />
                    </label>
                    <label className="block">
                      <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                        Fuente de tendencia
                      </span>
                      <input
                        type="text"
                        value={selectedClip.trendSource ?? ""}
                        onChange={(e) =>
                          onUpdateSelectedClip({
                            trendSource: e.target.value,
                          })
                        }
                        placeholder="Ej. Formato Reels Gastro 2026"
                        className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1 stitch-data-mono text-[#e7e0ec]"
                      />
                    </label>
                  </div>
                </div>
              ) : selectedClip.kind === "text" ? (
                <div className="space-y-2.5">
                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Texto / Subtítulo
                    </span>
                    <textarea
                      rows={3}
                      value={selectedClip.textContent ?? ""}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          textContent: e.target.value,
                          label: e.target.value.slice(0, 24) || "Texto",
                        })
                      }
                      className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] p-2 stitch-body-sm text-[#e7e0ec]"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                        Tamaño (px)
                      </span>
                      <input
                        type="number"
                        min={14}
                        max={120}
                        step={2}
                        value={Math.round(selectedClip.fontSize ?? 38)}
                        onChange={(e) =>
                          onUpdateSelectedClip({
                            fontSize: Math.min(
                              120,
                              Math.max(14, Number(e.target.value) || 38)
                            ),
                          })
                        }
                        className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1 stitch-data-mono text-[#e7e0ec]"
                      />
                    </label>
                    <label className="block">
                      <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                        Color texto
                      </span>
                      <input
                        type="color"
                        value={
                          selectedClip.textColor?.startsWith("#")
                            ? selectedClip.textColor
                            : "#ffffff"
                        }
                        onChange={(e) =>
                          onUpdateSelectedClip({
                            textColor: e.target.value,
                          })
                        }
                        className="w-full h-[30px] mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-1 py-0.5 cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="space-y-2 pt-1 border-t border-[#4a454d]/60">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSelectedClip({
                          textBg: "transparent",
                          textColor: "#ffffff",
                          textStrokeColor: "#000000",
                          textStrokeWidth: 3,
                        })
                      }
                      className="w-full py-1 px-2 rounded-[5px] bg-[#1b082d] hover:bg-[#2c1545] border border-[#d7bdec]/55 stitch-label-micro uppercase text-[#d7bdec] cursor-pointer"
                    >
                      Sin fondo · Blanco + Borde Negro
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                          Fondo
                        </span>
                        <div className="flex items-center gap-1 mt-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSelectedClip({
                                textBg:
                                  selectedClip.textBg === "transparent"
                                    ? "#1b082d"
                                    : "transparent",
                              })
                            }
                            className={`flex-1 h-[30px] rounded-[6px] border stitch-label-micro uppercase cursor-pointer ${
                              selectedClip.textBg === "transparent"
                                ? "bg-[#142029] border-[#38bdf8] text-[#7dd3fc]"
                                : "bg-[#100d15] border-[#4a454d] text-[#ccc4ce]"
                            }`}
                          >
                            {selectedClip.textBg === "transparent"
                              ? "Ninguno"
                              : "Caja"}
                          </button>
                          {selectedClip.textBg !== "transparent" && (
                            <input
                              type="color"
                              value={
                                selectedClip.textBg?.startsWith("#")
                                  ? selectedClip.textBg
                                  : "#1b082d"
                              }
                              onChange={(e) =>
                                onUpdateSelectedClip({
                                  textBg: e.target.value,
                                })
                              }
                              className="w-8 h-[30px] bg-[#100d15] border border-[#4a454d] rounded-[6px] p-0.5 cursor-pointer shrink-0"
                            />
                          )}
                        </div>
                      </label>

                      <label className="block">
                        <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                          Contorno
                        </span>
                        <input
                          type="color"
                          value={
                            selectedClip.textStrokeColor?.startsWith("#")
                              ? selectedClip.textStrokeColor
                              : "#000000"
                          }
                          onChange={(e) =>
                            onUpdateSelectedClip({
                              textStrokeColor: e.target.value,
                              textStrokeWidth:
                                (selectedClip.textStrokeWidth ?? 0) > 0
                                  ? selectedClip.textStrokeWidth
                                  : 3,
                            })
                          }
                          className="w-full h-[30px] mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-1 py-0.5 cursor-pointer"
                        />
                      </label>
                    </div>

                    <label className="block">
                      <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                        Grosor contorno ({selectedClip.textStrokeWidth ?? 0}px)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={8}
                        step={0.5}
                        value={selectedClip.textStrokeWidth ?? 0}
                        onChange={(e) =>
                          onUpdateSelectedClip({
                            textStrokeWidth: Number(e.target.value),
                            textStrokeColor:
                              selectedClip.textStrokeColor || "#000000",
                          })
                        }
                        className="w-full mt-1 accent-[#d7bdec]"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Filtro de Color
                    </span>
                    <select
                      value={selectedClip.filter}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          filter: e.target.value as StudioFilterPreset,
                        })
                      }
                      className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1.5 stitch-body-sm text-[#e7e0ec]"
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
                        onUpdateSelectedClip({
                          speed: Number(e.target.value),
                        })
                      }
                      className="w-full mt-1 accent-[#d7bdec]"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                        Trans. entrada
                      </span>
                      <select
                        value={selectedClip.transitionIn}
                        onChange={(e) =>
                          onUpdateSelectedClip({
                            transitionIn: e.target.value as StudioTransition,
                          })
                        }
                        className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1.5 stitch-body-sm text-[#e7e0ec]"
                      >
                        <option value="none">Ninguna</option>
                        <option value="fade">Fade</option>
                        <option value="zoom">Zoom</option>
                        <option value="slide">Slide</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                        Trans. salida
                      </span>
                      <select
                        value={selectedClip.transitionOut}
                        onChange={(e) =>
                          onUpdateSelectedClip({
                            transitionOut: e.target.value as StudioTransition,
                          })
                        }
                        className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1.5 stitch-body-sm text-[#e7e0ec]"
                      >
                        <option value="none">Ninguna</option>
                        <option value="fade">Fade</option>
                        <option value="zoom">Zoom</option>
                        <option value="slide">Slide</option>
                      </select>
                    </label>
                  </div>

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
                        onUpdateSelectedClip({
                          volume: Number(e.target.value),
                        })
                      }
                      className="w-full mt-1 accent-[#d7bdec]"
                    />
                  </label>
                </div>
              )}

              {selectedClip.kind !== "script" &&
                selectedClip.kind !== "audio" && (
                  <div className="pt-2 border-t border-[#4a454d]/70 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="stitch-label-micro uppercase text-[#d1c5b6]">
                        Transformación Canvas
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSelectedClip({
                            xPercent: 50,
                            yPercent: selectedClip.kind === "text" ? 76 : 50,
                            scale: selectedClip.trackId === "O1" ? 0.55 : 1,
                            rotationDeg: 0,
                            opacity: 1,
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-[#211e27] border border-[#4a454d] hover:border-[#d7bdec] stitch-label-micro uppercase text-[#ccc4ce] hover:text-[#d7bdec] cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                          X (%)
                        </span>
                        <input
                          type="number"
                          step="1"
                          min={-50}
                          max={150}
                          value={Math.round(selectedClip.xPercent ?? 50)}
                          onChange={(e) =>
                            onUpdateSelectedClip({
                              xPercent: Math.min(
                                150,
                                Math.max(-50, Number(e.target.value) || 0)
                              ),
                            })
                          }
                          className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1 stitch-data-mono text-[#e7e0ec]"
                        />
                      </label>
                      <label className="block">
                        <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                          Y (%)
                        </span>
                        <input
                          type="number"
                          step="1"
                          min={-50}
                          max={150}
                          value={Math.round(
                            selectedClip.yPercent ??
                              (selectedClip.kind === "text" ? 76 : 50)
                          )}
                          onChange={(e) =>
                            onUpdateSelectedClip({
                              yPercent: Math.min(
                                150,
                                Math.max(-50, Number(e.target.value) || 0)
                              ),
                            })
                          }
                          className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1 stitch-data-mono text-[#e7e0ec]"
                        />
                      </label>
                      <label className="block">
                        <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                          Escala
                        </span>
                        <input
                          type="number"
                          step="0.05"
                          min={0.15}
                          max={3.5}
                          value={Number((selectedClip.scale ?? 1).toFixed(2))}
                          onChange={(e) =>
                            onUpdateSelectedClip({
                              scale: Math.min(
                                3.5,
                                Math.max(0.15, Number(e.target.value) || 1)
                              ),
                            })
                          }
                          className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1 stitch-data-mono text-[#e7e0ec]"
                        />
                      </label>
                      <label className="block">
                        <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                          Rotación (°)
                        </span>
                        <input
                          type="number"
                          step="1"
                          min={-180}
                          max={180}
                          value={Math.round(selectedClip.rotationDeg ?? 0)}
                          onChange={(e) =>
                            onUpdateSelectedClip({
                              rotationDeg: Math.min(
                                180,
                                Math.max(-180, Number(e.target.value) || 0)
                              ),
                            })
                          }
                          className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1 stitch-data-mono text-[#e7e0ec]"
                        />
                      </label>
                    </div>

                    <label className="block">
                      <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                        Opacidad ({Math.round((selectedClip.opacity ?? 1) * 100)}
                        %)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={selectedClip.opacity ?? 1}
                        onChange={(e) =>
                          onUpdateSelectedClip({
                            opacity: Number(e.target.value),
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
  );
});
