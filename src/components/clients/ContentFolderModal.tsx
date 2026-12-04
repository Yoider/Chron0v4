"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sound } from "@/lib/audio";
import type {
  ContentAsset,
  ContentBlock,
  ContentBlockStatus,
  ContentFolder,
} from "@/types";

export type ContentApiMode =
  | { mode: "client"; clientId: string; actorName?: string }
  | { mode: "share"; shareToken: string; actorName: string };

interface ContentFolderModalProps {
  open: boolean;
  block: ContentBlock | null;
  apiMode: ContentApiMode;
  readOnly?: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void> | void;
}

export const CONTENT_STATUS_META: Record<
  ContentBlockStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  PLANNED: {
    label: "Planificado",
    badgeClass: "bg-[#211e27] border-[#4a454d] text-[#d2c1d6]",
    dotClass: "bg-[#d2c1d6]",
  },
  SHOOTING: {
    label: "Grabando / Fotos",
    badgeClass: "bg-[#161109] border-[#71685c] text-[#d1c5b6]",
    dotClass: "bg-[#d1c5b6]",
  },
  EDITING: {
    label: "Edición",
    badgeClass: "bg-[#1b082d] border-[#4a454d] text-[#d7bdec]",
    dotClass: "bg-[#d7bdec]",
  },
  READY: {
    label: "Listo",
    badgeClass: "bg-[#1b082d] border-[#d7bdec]/50 text-[#f0dbff]",
    dotClass: "bg-[#f0dbff]",
  },
  PUBLISHED: {
    label: "Publicado",
    badgeClass: "bg-[#2c2832] border-[#4a454d] text-[#e7e0ec]",
    dotClass: "bg-[#e7e0ec]",
  },
};

function formatShortDateEs(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildMediaUrl(
  assetId: string,
  apiMode: ContentApiMode,
  opts: boolean | { download?: boolean; thumb?: "sm" | "md" | "lg" } = false
): string {
  const options = typeof opts === "boolean" ? { download: opts } : opts;
  const params = new URLSearchParams();
  if (apiMode.mode === "share") {
    params.set("shareToken", apiMode.shareToken);
  }
  if (options.download) {
    params.set("download", "1");
  } else if (options.thumb) {
    params.set("thumb", options.thumb);
  }
  const qs = params.toString();
  return qs ? `/api/media/${assetId}?${qs}` : `/api/media/${assetId}`;
}

interface MediaAssetCardProps {
  asset: ContentAsset;
  mediaUrl: string;
  downloadUrl: string;
  studioHref: string;
  canOpenStudio: boolean;
  canManageFolders: boolean;
  readOnly: boolean;
  isMenuOpen: boolean;
  isDeleting: boolean;
  onPreview: (asset: ContentAsset) => void;
  onToggleMenu: (assetId: string) => void;
  onCloseMenu: () => void;
  onMove: (asset: ContentAsset) => void;
  onDelete: (assetId: string) => void;
}

const MediaAssetCard = memo(function MediaAssetCard({
  asset,
  mediaUrl,
  downloadUrl,
  studioHref,
  canOpenStudio,
  canManageFolders,
  readOnly,
  isMenuOpen,
  isDeleting,
  onPreview,
  onToggleMenu,
  onCloseMenu,
  onMove,
  onDelete,
}: MediaAssetCardProps) {
  const isVideo = asset.mediaKind === "VIDEO";
  const [posterFailed, setPosterFailed] = useState(false);

  return (
    <article
      style={{ contentVisibility: "auto", containIntrinsicSize: "260px" }}
      className="relative bg-[#211e27] rounded-[10px] border border-[#4a454d] overflow-visible flex flex-col shadow-lg hover:bg-[#2c2832]/70 transition-colors group"
    >
      <div className="relative h-44 w-full overflow-hidden rounded-t-[10px] bg-[#100d15]">
        <button
          type="button"
          onClick={() => onPreview(asset)}
          className="w-full h-full block cursor-pointer relative"
        >
          {isVideo && posterFailed ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_center,#1b082d_0%,#07050c_100%)]">
              <div className="w-11 h-11 rounded-[8px] bg-[#1b082d] border border-[#d7bdec]/40 flex items-center justify-center shadow-[2px_2px_0px_#07050c] group-hover:scale-105 transition-transform">
                <span className="material-symbols-outlined text-[24px] text-[#d7bdec] ms-fill">
                  play_arrow
                </span>
              </div>
              <span className="stitch-label-micro text-[#d1c5b6] uppercase">
                VÍDEO
              </span>
            </div>
          ) : (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={mediaUrl}
                alt={asset.fileName}
                loading="lazy"
                decoding="async"
                onError={isVideo ? () => setPosterFailed(true) : undefined}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              {isVideo && (
                <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="w-11 h-11 rounded-[8px] bg-[#07050c]/80 border border-[#d7bdec]/60 flex items-center justify-center shadow-[2px_2px_0px_#07050c]">
                    <span className="material-symbols-outlined text-[24px] text-[#d7bdec] ms-fill">
                      play_arrow
                    </span>
                  </span>
                </span>
              )}
            </>
          )}
        </button>

        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-[4px] bg-[#07050c]/90 text-[#d1c5b6] stitch-data-mono text-[11px] border border-[#4a454d]">
          {isVideo ? "MP4" : "IMG"}
        </span>

        <button
          type="button"
          aria-label={`Menú rápido de ${asset.fileName}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleMenu(asset.id);
          }}
          className="absolute top-2.5 right-2.5 w-8 h-8 rounded-[6px] bg-[#07050c]/90 text-[#e7e0ec] hover:text-[#d7bdec] flex items-center justify-center border border-[#4a454d] cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">
            more_vert
          </span>
        </button>
      </div>

      <div className="p-3.5 flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <h3
            className="stitch-data-mono text-[13px] text-[#e7e0ec] font-bold truncate"
            title={asset.fileName}
          >
            {asset.fileName}
          </h3>
          <span className="stitch-data-mono text-[12px] text-[#ccc4ce] shrink-0">
            {formatBytes(asset.sizeBytes)}
          </span>
        </div>

        {asset.caption && (
          <p className="stitch-body-sm text-[#ccc4ce] line-clamp-1">
            {asset.caption}
          </p>
        )}

        <div className="flex items-center justify-between text-[#ccc4ce] pt-1">
          <span className="stitch-body-sm flex items-center gap-1">
            <span className="material-symbols-outlined text-[14px] text-[#d7bdec]">
              person
            </span>
            Autor:{" "}
            <strong className="text-[#e7e0ec] font-medium">
              {asset.uploadedBy}
            </strong>
          </span>

          {canOpenStudio && (
            <a
              href={studioHref}
              onClick={() => sound.playClick()}
              className="stitch-label-micro text-[#d7bdec] hover:underline uppercase cursor-pointer no-underline"
            >
              Studio →
            </a>
          )}
        </div>
      </div>

      {/* Quick Action Popover Menu */}
      {isMenuOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-2.5 top-12 w-48 bg-[#2c2832] rounded-[8px] border border-[#4a454d] shadow-2xl z-30 py-1"
        >
          {canOpenStudio && (
            <a
              href={studioHref}
              onClick={() => sound.playClick()}
              className="w-full px-3 py-2 text-left stitch-body-sm text-[#d7bdec] hover:bg-[#37333d] flex items-center gap-2 cursor-pointer no-underline"
            >
              <span className="material-symbols-outlined text-[16px]">
                movie_edit
              </span>
              <span>Abrir en Studio</span>
            </a>
          )}
          {canManageFolders && (
            <button
              type="button"
              onClick={() => onMove(asset)}
              className="w-full px-3 py-2 text-left stitch-body-sm text-[#e7e0ec] hover:bg-[#37333d] flex items-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">
                drive_file_move
              </span>
              <span>Mover a carpeta</span>
            </button>
          )}
          <a
            href={downloadUrl}
            download={asset.fileName}
            onClick={onCloseMenu}
            className="w-full px-3 py-2 text-left stitch-body-sm text-[#e7e0ec] hover:bg-[#37333d] flex items-center gap-2"
          >
            <span className="material-symbols-outlined text-[16px]">
              download
            </span>
            <span>Descargar</span>
          </a>
          {!readOnly && (
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => onDelete(asset.id)}
              className="w-full px-3 py-2 text-left stitch-body-sm text-[#ffb4ab] hover:bg-[#93000a]/30 flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[16px]">
                delete
              </span>
              <span>Eliminar</span>
            </button>
          )}
        </div>
      )}
    </article>
  );
});

export const ContentFolderModal: React.FC<ContentFolderModalProps> = ({
  open,
  block,
  apiMode,
  readOnly = false,
  onClose,
  onRefresh,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Record<string, boolean>>({});
  const [kindFilter, setKindFilter] = useState<"ALL" | "PHOTO" | "VIDEO">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [captionInput, setCaptionInput] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [busyStatus, setBusyStatus] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<ContentAsset | null>(null);

  // Subfolder CRUD states
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [savingFolder, setSavingFolder] = useState(false);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderName, setRenameFolderName] = useState("");

  // Card quick menu & move modal
  const [openMenuAssetId, setOpenMenuAssetId] = useState<string | null>(null);
  const [movingAsset, setMovingAsset] = useState<ContentAsset | null>(null);
  const [movingTargetFolderId, setMovingTargetFolderId] = useState<string | null>(null);
  const [movingBusy, setMovingBusy] = useState(false);

  const folders = useMemo(() => block?.folders ?? [], [block]);
  const allAssets = useMemo(() => block?.assets ?? [], [block]);

  // Folder maps & recursive counts
  const folderMap = useMemo(() => {
    const map = new Map<string, ContentFolder>();
    for (const f of folders) map.set(f.id, f);
    return map;
  }, [folders]);

  const effectiveActiveFolderId =
    activeFolderId && folderMap.has(activeFolderId) ? activeFolderId : null;

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, ContentFolder[]>();
    for (const f of folders) {
      const pId = f.parentId && folderMap.has(f.parentId) ? f.parentId : null;
      const list = map.get(pId) ?? [];
      list.push(f);
      map.set(pId, list);
    }
    return map;
  }, [folders, folderMap]);

  const directAssetCounts = useMemo(() => {
    const map = new Map<string | null, number>();
    for (const a of allAssets) {
      const fid = a.folderId && folderMap.has(a.folderId) ? a.folderId : null;
      map.set(fid, (map.get(fid) ?? 0) + 1);
    }
    return map;
  }, [allAssets, folderMap]);

  const recursiveAssetCounts = useMemo(() => {
    const memo = new Map<string, number>();
    const countRecursive = (folderId: string, visited = new Set<string>()): number => {
      if (memo.has(folderId)) return memo.get(folderId)!;
      if (visited.has(folderId)) return 0;
      visited.add(folderId);
      let total = directAssetCounts.get(folderId) ?? 0;
      const kids = childrenByParent.get(folderId) ?? [];
      for (const kid of kids) {
        total += countRecursive(kid.id, visited);
      }
      memo.set(folderId, total);
      return total;
    };
    for (const f of folders) countRecursive(f.id);
    return memo;
  }, [folders, directAssetCounts, childrenByParent]);

  // Breadcrumb path from root to active folder
  const breadcrumbs = useMemo(() => {
    const trail: ContentFolder[] = [];
    const seen = new Set<string>();
    let cursor = effectiveActiveFolderId;
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const node = folderMap.get(cursor);
      if (!node) break;
      trail.unshift(node);
      cursor = node.parentId;
    }
    return trail;
  }, [effectiveActiveFolderId, folderMap]);

  // Assets in current folder (or global search across block when query is active)
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const currentFolderAssets = useMemo(() => {
    if (normalizedQuery) {
      return allAssets.filter(
        (a) =>
          a.fileName.toLowerCase().includes(normalizedQuery) ||
          (a.caption ?? "").toLowerCase().includes(normalizedQuery) ||
          a.uploadedBy.toLowerCase().includes(normalizedQuery)
      );
    }
    return allAssets.filter((a) => {
      const fid = a.folderId && folderMap.has(a.folderId) ? a.folderId : null;
      return fid === effectiveActiveFolderId;
    });
  }, [allAssets, folderMap, effectiveActiveFolderId, normalizedQuery]);

  const countsInView = useMemo(() => {
    let photos = 0;
    let videos = 0;
    for (const a of currentFolderAssets) {
      if (a.mediaKind === "VIDEO") videos += 1;
      else photos += 1;
    }
    return { total: currentFolderAssets.length, photos, videos };
  }, [currentFolderAssets]);

  const visibleAssets = useMemo(() => {
    if (kindFilter === "ALL") return currentFolderAssets;
    if (kindFilter === "VIDEO") {
      return currentFolderAssets.filter((a) => a.mediaKind === "VIDEO");
    }
    return currentFolderAssets.filter((a) => a.mediaKind !== "VIDEO");
  }, [currentFolderAssets, kindFilter]);

  const visibleSubfolders = useMemo(() => {
    if (normalizedQuery) {
      return folders.filter((f) =>
        f.name.toLowerCase().includes(normalizedQuery)
      );
    }
    return childrenByParent.get(effectiveActiveFolderId) ?? [];
  }, [folders, childrenByParent, effectiveActiveFolderId, normalizedQuery]);

  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const viewKey = `${block?.id ?? ""}|${effectiveActiveFolderId ?? "root"}|${kindFilter}|${normalizedQuery}`;
  const [batchState, setBatchState] = useState<{ key: string; limit: number }>({
    key: viewKey,
    limit: 24,
  });
  const visibleLimit = batchState.key === viewKey ? batchState.limit : 24;

  useEffect(() => {
    if (!open) return;
    const node = loadMoreRef.current;
    if (!node || visibleLimit >= visibleAssets.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setBatchState((prev) => ({
            key: viewKey,
            limit: (prev.key === viewKey ? prev.limit : 24) + 24,
          }));
        }
      },
      { rootMargin: "400px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [open, viewKey, visibleLimit, visibleAssets.length]);

  const handleCardPreview = useCallback((asset: ContentAsset) => {
    setPreviewAsset(asset);
  }, []);

  const handleCardToggleMenu = useCallback((assetId: string) => {
    setOpenMenuAssetId((prev) => (prev === assetId ? null : assetId));
  }, []);

  const handleCardCloseMenu = useCallback(() => {
    setOpenMenuAssetId(null);
  }, []);

  const handleCardMove = useCallback((asset: ContentAsset) => {
    setOpenMenuAssetId(null);
    setMovingAsset(asset);
    setMovingTargetFolderId(asset.folderId ?? null);
  }, []);

  const handleDeleteAsset = useCallback(
    async (assetId: string) => {
      if (!block || readOnly || deletingId) return;
      setDeletingId(assetId);
      setOpenMenuAssetId(null);
      setErrorMsg(null);
      try {
        const endpoint =
          apiMode.mode === "client"
            ? `/api/clients/${apiMode.clientId}/content-blocks/${block.id}/assets?assetId=${encodeURIComponent(
                assetId
              )}`
            : `/api/share/${apiMode.shareToken}?assetId=${encodeURIComponent(
                assetId
              )}`;
        const res = await fetch(endpoint, { method: "DELETE" });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || "No se pudo eliminar el archivo");
        }
        setPreviewAsset((prev) => (prev?.id === assetId ? null : prev));
        sound.playClick();
        await onRefresh();
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Error eliminando el archivo"
        );
      } finally {
        setDeletingId(null);
      }
    },
    [apiMode, block, deletingId, onRefresh, readOnly]
  );

  if (!open || !block) return null;

  const dateRangeLabel =
    block.startDate === block.endDate
      ? formatShortDateEs(block.startDate)
      : `${formatShortDateEs(block.startDate)} – ${formatShortDateEs(block.endDate)}`;

  const canManageFolders = !readOnly;
  const canOpenStudio = !readOnly;

  const handleSelectFolder = (folderId: string | null) => {
    sound.playClick();
    setActiveFolderId(folderId);
    setOpenMenuAssetId(null);
    if (folderId) {
      setExpandedFolderIds((prev) => ({ ...prev, [folderId]: true }));
    }
  };

  const toggleExpand = (folderId: string) => {
    setExpandedFolderIds((prev) => ({
      ...prev,
      [folderId]: !(prev[folderId] ?? true),
    }));
  };

  const buildStudioHref = (assetId?: string) => {
    const params = new URLSearchParams();
    if (assetId) params.set("asset", assetId);
    if (apiMode.mode === "share") params.set("shareToken", apiMode.shareToken);
    const qs = params.toString();
    return `/studio/${block.id}${qs ? `?${qs}` : ""}`;
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.size > 0);
    if (files.length === 0 || readOnly) return;

    setErrorMsg(null);
    setUploadingCount(files.length);
    try {
      const endpoint =
        apiMode.mode === "client"
          ? `/api/clients/${apiMode.clientId}/content-blocks/${block.id}/assets`
          : `/api/share/${apiMode.shareToken}`;

      let uploadedOk = 0;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadingCount(files.length - i);

        const formData = new FormData();
        formData.append("files", file);
        if (captionInput.trim()) {
          formData.append("caption", captionInput.trim());
        }
        if (effectiveActiveFolderId) {
          formData.append("folderId", effectiveActiveFolderId);
        }
        if (apiMode.mode === "client") {
          formData.append("uploadedBy", apiMode.actorName ?? "Yoider");
        } else {
          formData.append("blockId", block.id);
        }

        const res = await fetch(endpoint, {
          method: "POST",
          body: formData,
        });
        const rawText = await res.text();
        let json: { success?: boolean; error?: string } = {};
        try {
          json = JSON.parse(rawText) as { success?: boolean; error?: string };
        } catch {
          throw new Error(
            res.status === 413
              ? `El archivo "${file.name}" supera el límite de tamaño del servidor (413).`
              : `Error del servidor (${res.status}) al subir "${file.name}".`
          );
        }

        if (!res.ok || !json.success) {
          throw new Error(
            json.error || `Error al subir "${file.name}" (${res.status})`
          );
        }
        uploadedOk += 1;
      }

      if (uploadedOk > 0) {
        sound.playHabitComplete();
        setCaptionInput("");
        await onRefresh();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "No se pudieron subir los archivos"
      );
      await onRefresh();
    } finally {
      setUploadingCount(0);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleChangeStatus = async (nextStatus: ContentBlockStatus) => {
    if (readOnly || busyStatus || nextStatus === block.status) return;
    setBusyStatus(true);
    setErrorMsg(null);
    try {
      const endpoint =
        apiMode.mode === "client"
          ? `/api/clients/${apiMode.clientId}/content-blocks`
          : `/api/share/${apiMode.shareToken}`;
      const res = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: block.id, status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo cambiar el estado");
      }
      sound.playClick();
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error actualizando estado"
      );
    } finally {
      setBusyStatus(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageFolders || !newFolderName.trim() || savingFolder) return;
    setSavingFolder(true);
    setErrorMsg(null);
    try {
      const res =
        apiMode.mode === "client"
          ? await fetch(
              `/api/clients/${apiMode.clientId}/content-blocks/${block.id}/folders`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  name: newFolderName.trim(),
                  parentId: effectiveActiveFolderId,
                }),
              }
            )
          : await fetch(`/api/share/${apiMode.shareToken}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "create_folder",
                blockId: block.id,
                name: newFolderName.trim(),
                parentId: effectiveActiveFolderId,
              }),
            });
      const json = (await res.json()) as {
        success?: boolean;
        data?: ContentFolder;
        error?: string;
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || "No se pudo crear la subcarpeta");
      }
      sound.playHabitComplete();
      if (effectiveActiveFolderId) {
        setExpandedFolderIds((prev) => ({ ...prev, [effectiveActiveFolderId]: true }));
      }
      setActiveFolderId(json.data.id);
      setNewFolderName("");
      setIsCreatingFolder(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error creando subcarpeta"
      );
    } finally {
      setSavingFolder(false);
    }
  };

  const handleRenameFolder = async (folderId: string) => {
    if (!canManageFolders || !renameFolderName.trim() || savingFolder) return;
    setSavingFolder(true);
    setErrorMsg(null);
    try {
      const res =
        apiMode.mode === "client"
          ? await fetch(
              `/api/clients/${apiMode.clientId}/content-blocks/${block.id}/folders`,
              {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: folderId, name: renameFolderName.trim() }),
              }
            )
          : await fetch(`/api/share/${apiMode.shareToken}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "rename_folder",
                blockId: block.id,
                id: folderId,
                name: renameFolderName.trim(),
              }),
            });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo renombrar la subcarpeta");
      }
      sound.playClick();
      setRenamingFolderId(null);
      setRenameFolderName("");
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Error renombrando");
    } finally {
      setSavingFolder(false);
    }
  };

  const handleDeleteFolder = async (folder: ContentFolder) => {
    if (!canManageFolders || savingFolder) return;
    if (
      !window.confirm(
        `¿Eliminar la subcarpeta "${folder.name}"? Los archivos que contenga pasarán a la carpeta superior sin borrarse.`
      )
    ) {
      return;
    }
    setSavingFolder(true);
    setErrorMsg(null);
    try {
      const endpoint =
        apiMode.mode === "client"
          ? `/api/clients/${apiMode.clientId}/content-blocks/${block.id}/folders?folderId=${encodeURIComponent(
              folder.id
            )}`
          : `/api/share/${apiMode.shareToken}?blockId=${encodeURIComponent(
              block.id
            )}&folderId=${encodeURIComponent(folder.id)}`;
      const res = await fetch(endpoint, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo eliminar la subcarpeta");
      }
      sound.playDelete();
      if (effectiveActiveFolderId === folder.id) {
        setActiveFolderId(folder.parentId ?? null);
      }
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Error eliminando carpeta");
    } finally {
      setSavingFolder(false);
    }
  };

  const handleMoveAssetConfirm = async () => {
    if (!canManageFolders || !movingAsset || movingBusy) return;
    setMovingBusy(true);
    setErrorMsg(null);
    try {
      const res =
        apiMode.mode === "client"
          ? await fetch(
              `/api/clients/${apiMode.clientId}/content-blocks/${block.id}/assets`,
              {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  assetId: movingAsset.id,
                  folderId: movingTargetFolderId,
                }),
              }
            )
          : await fetch(`/api/share/${apiMode.shareToken}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "move_asset",
                blockId: block.id,
                assetId: movingAsset.id,
                folderId: movingTargetFolderId,
              }),
            });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo mover el archivo");
      }
      sound.playHabitComplete();
      setMovingAsset(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Error moviendo archivo");
    } finally {
      setMovingBusy(false);
    }
  };

  const renderTreeNodes = (parentId: string | null, depth = 0) => {
    const items = childrenByParent.get(parentId) ?? [];
    if (items.length === 0) return null;

    return (
      <ul className={depth > 0 ? "flex flex-col gap-1 pl-5 mt-1" : "flex flex-col gap-1"}>
        {items.map((folder) => {
          const children = childrenByParent.get(folder.id) ?? [];
          const hasChildren = children.length > 0;
          const isExpanded = expandedFolderIds[folder.id] ?? true;
          const isActive = effectiveActiveFolderId === folder.id;
          const count = recursiveAssetCounts.get(folder.id) ?? 0;

          return (
            <li key={folder.id}>
              {renamingFolderId === folder.id ? (
                <div className="flex items-center gap-1 px-2 py-1 bg-[#211e27] rounded-[6px] border border-[#d7bdec]/50">
                  <input
                    type="text"
                    value={renameFolderName}
                    onChange={(e) => setRenameFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleRenameFolder(folder.id);
                      if (e.key === "Escape") setRenamingFolderId(null);
                    }}
                    autoFocus
                    className="flex-1 min-w-0 bg-[#100d15] text-[#e7e0ec] stitch-body-sm px-2 py-1 rounded-[4px] border border-[#4a454d] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleRenameFolder(folder.id)}
                    className="text-[#d7bdec] hover:text-white p-1 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      check
                    </span>
                  </button>
                </div>
              ) : (
                <div
                  className={`group flex items-center justify-between px-2.5 py-2 rounded-[6px] transition-colors ${
                    isActive
                      ? "bg-[#1b082d] text-[#e7e0ec] border border-[#4a454d]"
                      : "text-[#ccc4ce] hover:bg-[#2c2832] hover:text-[#e7e0ec] border border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {hasChildren ? (
                      <button
                        type="button"
                        onClick={() => toggleExpand(folder.id)}
                        className="text-[#ccc4ce] hover:text-[#d7bdec] cursor-pointer flex items-center justify-center"
                        aria-label="Expandir o colapsar"
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          {isExpanded ? "expand_more" : "chevron_right"}
                        </span>
                      </button>
                    ) : (
                      <span className="w-[18px] shrink-0" />
                    )}

                    <button
                      type="button"
                      onClick={() => handleSelectFolder(folder.id)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span
                        className={`material-symbols-outlined text-[18px] shrink-0 ${
                          isActive
                            ? "text-[#d7bdec] ms-fill"
                            : "text-[#d1c5b6]"
                        }`}
                      >
                        {isActive || (hasChildren && isExpanded)
                          ? "folder_open"
                          : "folder"}
                      </span>
                      <span
                        className={`stitch-body-md truncate ${
                          isActive ? "font-semibold text-[#e7e0ec]" : ""
                        }`}
                      >
                        {folder.name}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {canManageFolders && (
                      <div className="hidden group-hover:flex items-center gap-0.5 mr-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenamingFolderId(folder.id);
                            setRenameFolderName(folder.name);
                          }}
                          title="Renombrar carpeta"
                          className="p-0.5 text-[#ccc4ce] hover:text-[#d7bdec] cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]">
                            edit
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteFolder(folder);
                          }}
                          title="Eliminar carpeta"
                          className="p-0.5 text-[#ccc4ce] hover:text-[#ffb4ab] cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]">
                            delete
                          </span>
                        </button>
                      </div>
                    )}
                    <span
                      className={`stitch-data-mono text-[12px] ${
                        isActive ? "text-[#d7bdec]" : "text-[#ccc4ce]"
                      }`}
                    >
                      ({count})
                    </span>
                  </div>
                </div>
              )}

              {hasChildren && isExpanded && renderTreeNodes(folder.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#07050c]/90 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Explorador de carpeta: ${block.title}`}
      onClick={(e) => {
        setOpenMenuAssetId(null);
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl h-[90vh] bg-[#07050c] border border-[#4a454d] rounded-[12px] shadow-[6px_6px_0px_#040208] flex flex-col overflow-hidden">
        {/* Top Obsidian Title Strip */}
        <div className="px-5 py-3 bg-[#15121a] border-b border-[#4a454d] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-3 h-3 rounded-[2px] shrink-0 border border-white/20"
              style={{ backgroundColor: block.color }}
            />
            <span className="material-symbols-outlined text-[20px] text-[#d1c5b6] ms-fill">
              folder_open
            </span>
            <h2 className="stitch-headline-md text-[#e7e0ec] uppercase truncate">
              {block.title}
            </h2>
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-[4px] bg-[#100d15] border border-[#4a454d] stitch-data-mono text-[12px] text-[#d2c1d6] shrink-0">
              {dateRangeLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar explorador"
            className="px-3 py-1.5 rounded-[6px] bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] text-[#ccc4ce] hover:text-[#e7e0ec] stitch-data-mono text-[12px] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
            <span className="hidden sm:inline">Cerrar</span>
          </button>
        </div>

        {/* Stitch 2-Column Explorer Grid */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 overflow-hidden">
          {/* Left Navigation Sidebar (#1d1a23) */}
          <aside className="lg:col-span-3 bg-[#1d1a23] rounded-[10px] p-4 flex flex-col justify-between gap-4 border border-[#4a454d] shadow-xl min-h-0 overflow-hidden">
            <div className="flex flex-col gap-4 min-h-0 flex-1 overflow-hidden">
              {/* Primary CTA: Editar en Studio */}
              {canOpenStudio && (
                <a
                  href={buildStudioHref()}
                  onClick={(e) => {
                    e.stopPropagation();
                    sound.playClick();
                  }}
                  className="w-full bg-[#d7bdec] text-[#3b284e] stitch-headline-sm uppercase tracking-wider py-3 px-4 rounded-[8px] flex items-center justify-center gap-2 shadow-[2px_2px_0px_#07050c] hover:brightness-110 transition-all cursor-pointer shrink-0 no-underline"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    movie_edit
                  </span>
                  <span>Editar en Studio</span>
                </a>
              )}

              {/* Directory Header + Scrollable Folder Tree */}
              <div className="flex flex-col gap-2 min-h-0 flex-1 overflow-y-auto pr-1">
                <div className="flex items-center justify-between px-2 pb-1">
                  <span className="stitch-data-mono text-[12px] uppercase tracking-widest text-[#ccc4ce]">
                    Directorio
                  </span>
                  <span className="stitch-data-mono text-[12px] text-[#d7bdec]">
                    {String(folders.length + 1).padStart(2, "0")}
                  </span>
                </div>

                {/* Root folder button */}
                <button
                  type="button"
                  onClick={() => handleSelectFolder(null)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-[6px] transition-colors text-left cursor-pointer ${
                    effectiveActiveFolderId === null
                      ? "bg-[#1b082d] text-[#e7e0ec] border border-[#4a454d]"
                      : "text-[#ccc4ce] hover:bg-[#2c2832] hover:text-[#e7e0ec] border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`material-symbols-outlined text-[18px] ${
                        effectiveActiveFolderId === null
                          ? "text-[#d7bdec] ms-fill"
                          : "text-[#ccc4ce]"
                      }`}
                    >
                      folder_special
                    </span>
                    <span
                      className={`stitch-body-md truncate ${
                        effectiveActiveFolderId === null ? "font-semibold" : ""
                      }`}
                    >
                      Raíz del bloque
                    </span>
                  </span>
                  <span
                    className={`stitch-data-mono text-[12px] ${
                      effectiveActiveFolderId === null
                        ? "text-[#d7bdec]"
                        : "text-[#ccc4ce]"
                    }`}
                  >
                    ({directAssetCounts.get(null) ?? 0})
                  </span>
                </button>

                {/* Nested Subfolders Tree */}
                {renderTreeNodes(null, 0)}
              </div>
            </div>

            {/* Bottom: + Nueva subcarpeta */}
            {canManageFolders && (
              <div className="shrink-0 pt-2 border-t border-[#4a454d]/60">
                {isCreatingFolder ? (
                  <form onSubmit={handleCreateFolder} className="space-y-2">
                    <input
                      type="text"
                      required
                      autoFocus
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder={
                        effectiveActiveFolderId
                          ? "Subcarpeta aquí..."
                          : "Nueva carpeta en raíz..."
                      }
                      className="w-full bg-[#100d15] text-[#e7e0ec] placeholder-[#9c8bb8] stitch-body-sm px-3 py-2 rounded-[6px] border border-[#d7bdec]/50 outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={savingFolder}
                        className="flex-1 py-1.5 rounded-[6px] bg-[#d7bdec] text-[#3b284e] stitch-label-micro uppercase cursor-pointer hover:brightness-110 disabled:opacity-50"
                      >
                        {savingFolder ? "Creando..." : "Crear"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCreatingFolder(false);
                          setNewFolderName("");
                        }}
                        className="px-3 py-1.5 rounded-[6px] bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] stitch-label-micro uppercase cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setIsCreatingFolder(true);
                    }}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-[8px] bg-[#211e27] text-[#d7bdec] hover:bg-[#2c2832] border border-[#4a454d] stitch-headline-sm transition-all cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      create_new_folder
                    </span>
                    <span>+ Nueva subcarpeta</span>
                  </button>
                )}
              </div>
            )}
          </aside>

          {/* Right Main Explorer Column (#07050c) */}
          <section
            onDragOver={(e) => {
              if (readOnly) return;
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              if (readOnly) return;
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                void handleUploadFiles(e.dataTransfer.files);
              }
            }}
            className={`lg:col-span-9 bg-[#07050c] flex flex-col gap-4 min-w-0 min-h-0 overflow-y-auto pr-1 rounded-[10px] transition-colors ${
              isDragging ? "ring-2 ring-[#d7bdec]/60 bg-[#1b082d]/20" : ""
            }`}
          >
            {/* Top Bar: Breadcrumbs + Search + Status + Upload */}
            <div className="bg-[#211e27] rounded-[10px] p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 border border-[#4a454d] shrink-0">
              <nav
                aria-label="Ruta actual de carpeta"
                className="flex items-center flex-wrap gap-1.5 stitch-data-mono text-[13px] min-w-0"
              >
                <button
                  type="button"
                  onClick={() => handleSelectFolder(null)}
                  className={`transition-colors cursor-pointer ${
                    effectiveActiveFolderId === null && !normalizedQuery
                      ? "text-[#d7bdec] font-bold"
                      : "text-[#ccc4ce] hover:text-[#d7bdec]"
                  }`}
                >
                  {block.title}
                </button>
                {breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === breadcrumbs.length - 1;
                  return (
                    <React.Fragment key={crumb.id}>
                      <span className="text-[#4a454d]">/</span>
                      <button
                        type="button"
                        onClick={() => handleSelectFolder(crumb.id)}
                        className={`transition-colors cursor-pointer truncate max-w-[160px] ${
                          isLast
                            ? "text-[#d7bdec] font-bold"
                            : "text-[#ccc4ce] hover:text-[#d7bdec]"
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </React.Fragment>
                  );
                })}
                {normalizedQuery && (
                  <>
                    <span className="text-[#4a454d]">/</span>
                    <span className="text-[#d1c5b6]">
                      Búsqueda: &ldquo;{searchQuery}&rdquo;
                    </span>
                  </>
                )}
              </nav>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-initial sm:w-60">
                  <span className="material-symbols-outlined text-[18px] text-[#ccc4ce] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                    search
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar archivo o subcarpeta..."
                    className="w-full bg-[#100d15] text-[#e7e0ec] placeholder-[#ccc4ce]/65 stitch-data-mono text-[12px] pl-9 pr-3 py-2 rounded-[8px] border border-[#4a454d] focus:outline-none focus:border-[#d7bdec] transition-colors"
                  />
                </div>

                {!readOnly && (
                  <div className="relative">
                    <select
                      aria-label="Estado del bloque"
                      value={block.status}
                      disabled={busyStatus}
                      onChange={(e) =>
                        void handleChangeStatus(
                          e.target.value as ContentBlockStatus
                        )
                      }
                      className="appearance-none bg-[#2c2832] text-[#d1c5b6] stitch-data-mono text-[12px] pl-3 pr-8 py-2 rounded-[8px] border border-[#4a454d] focus:outline-none cursor-pointer"
                    >
                      {Object.entries(CONTENT_STATUS_META).map(([key, meta]) => (
                        <option
                          key={key}
                          value={key}
                          className="bg-[#15121a] text-[#e7e0ec]"
                        >
                          Estado: {meta.label}
                        </option>
                      ))}
                    </select>
                    <span className="material-symbols-outlined text-[16px] text-[#d1c5b6] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">
                      expand_more
                    </span>
                  </div>
                )}

                {!readOnly && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*,video/*,.mp4,.mov,.webm,.m4v,.jpg,.jpeg,.png,.webp,.gif,.heic"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          void handleUploadFiles(e.target.files);
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={uploadingCount > 0}
                      onClick={() => fileInputRef.current?.click()}
                      className="bg-[#d7bdec] text-[#3b284e] stitch-headline-sm px-4 py-2 rounded-[8px] flex items-center gap-1.5 shadow-[2px_2px_0px_#07050c] hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        upload_file
                      </span>
                      <span>
                        {uploadingCount > 0
                          ? `Subiendo (${uploadingCount})...`
                          : "+ Subir archivos"}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {errorMsg && (
              <div className="px-4 py-2.5 bg-[#93000a]/30 border border-[#ffb4ab]/50 rounded-[8px] stitch-body-sm text-[#ffb4ab] flex items-center justify-between gap-2 shrink-0">
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="text-[#ffb4ab] hover:text-white cursor-pointer"
                >
                  OK
                </button>
              </div>
            )}

            {/* Optional quick note before dropping/uploading + Filter strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 shrink-0">
              <div className="flex items-center flex-wrap gap-2">
                {(
                  [
                    { key: "ALL", label: `Todos (${countsInView.total})` },
                    { key: "PHOTO", label: `Fotos (${countsInView.photos})` },
                    { key: "VIDEO", label: `Vídeos (${countsInView.videos})` },
                  ] as const
                ).map((pill) => {
                  const active = kindFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setKindFilter(pill.key)}
                      className={`px-3 py-1.5 rounded-[8px] border stitch-data-mono text-[12px] transition-all cursor-pointer ${
                        active
                          ? "bg-[#1b082d] text-[#d7bdec] border-[#4a454d] font-bold"
                          : "bg-[#211e27] text-[#ccc4ce] hover:bg-[#2c2832] hover:text-[#e7e0ec] border-[#4a454d]"
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                {!readOnly && (
                  <input
                    type="text"
                    value={captionInput}
                    onChange={(e) => setCaptionInput(e.target.value)}
                    placeholder="Nota al subir (opcional)"
                    className="hidden sm:block bg-[#100d15] border border-[#4a454d] focus:border-[#d7bdec] rounded-[6px] px-2.5 py-1 stitch-body-sm text-[#e7e0ec] placeholder-[#ccc4ce]/60 outline-none w-48"
                  />
                )}
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#211e27] border border-[#4a454d]">
                  <span className="material-symbols-outlined text-[14px] text-[#d1c5b6]">
                    auto_awesome
                  </span>
                  <span className="stitch-data-mono text-[12px] text-[#ccc4ce]">
                    Creado por{" "}
                    <strong className="text-[#e7e0ec]">{block.createdBy}</strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Child Subfolders Row */}
            {visibleSubfolders.length > 0 && (
              <div className="flex flex-col gap-2 shrink-0">
                <span className="stitch-data-mono text-[11px] uppercase tracking-wider text-[#ccc4ce] px-1">
                  Subcarpetas ({visibleSubfolders.length})
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {visibleSubfolders.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => handleSelectFolder(sub.id)}
                      className="flex items-center justify-between p-3 rounded-[8px] bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] transition-all text-left group cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="material-symbols-outlined text-[20px] text-[#d1c5b6] ms-fill group-hover:scale-110 transition-transform">
                          folder
                        </span>
                        <span className="stitch-body-md text-[#e7e0ec] font-medium truncate">
                          {sub.name}
                        </span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="stitch-data-mono text-[11px] text-[#ccc4ce]">
                          {recursiveAssetCounts.get(sub.id) ?? 0}
                        </span>
                        <span className="material-symbols-outlined text-[18px] text-[#ccc4ce] group-hover:text-[#d7bdec]">
                          arrow_forward
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Media Grid */}
            {visibleAssets.length === 0 ? (
              <div className="flex-1 min-h-[220px] bg-[#15121a] border border-dashed border-[#4a454d] rounded-[10px] p-8 flex flex-col items-center justify-center text-center gap-3">
                <span className="material-symbols-outlined text-[36px] text-[#d2c1d6]/70">
                  cloud_upload
                </span>
                <div className="space-y-1">
                  <p className="stitch-headline-sm text-[#e7e0ec] uppercase">
                    {normalizedQuery
                      ? "Sin coincidencias para tu búsqueda"
                      : "Carpeta vacía"}
                  </p>
                  <p className="stitch-body-sm text-[#ccc4ce] max-w-md">
                    {normalizedQuery
                      ? "Prueba otro nombre de archivo o limpia el buscador."
                      : "Arrastra fotos o vídeos aquí (JPG, PNG, WEBP, MP4, MOV, WEBM) o pulsa + Subir archivos."}
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 pb-4">
                  {visibleAssets.slice(0, visibleLimit).map((asset) => (
                    <MediaAssetCard
                      key={asset.id}
                      asset={asset}
                      mediaUrl={buildMediaUrl(asset.id, apiMode, { thumb: "md" })}
                      downloadUrl={buildMediaUrl(asset.id, apiMode, { download: true })}
                      studioHref={buildStudioHref(asset.id)}
                      canOpenStudio={canOpenStudio}
                      canManageFolders={canManageFolders}
                      readOnly={readOnly}
                      isMenuOpen={openMenuAssetId === asset.id}
                      isDeleting={deletingId === asset.id}
                      onPreview={handleCardPreview}
                      onToggleMenu={handleCardToggleMenu}
                      onCloseMenu={handleCardCloseMenu}
                      onMove={handleCardMove}
                      onDelete={handleDeleteAsset}
                    />
                  ))}
                </div>
                {visibleLimit < visibleAssets.length && (
                  <div
                    ref={loadMoreRef}
                    className="py-4 text-center stitch-data-mono text-[12px] text-[#ccc4ce]"
                  >
                    Cargando más archivos ({visibleLimit} / {visibleAssets.length})...
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>

      {/* Move Asset to Folder Modal */}
      {movingAsset && (
        <div
          className="fixed inset-0 z-[65] bg-[#07050c]/85 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMovingAsset(null);
          }}
        >
          <div className="w-full max-w-md bg-[#1d1a23] border border-[#4a454d] rounded-[10px] shadow-[4px_4px_0px_#040208] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="stitch-headline-sm text-[#e7e0ec] uppercase">
                Mover archivo de carpeta
              </h3>
              <button
                type="button"
                onClick={() => setMovingAsset(null)}
                className="text-[#ccc4ce] hover:text-white cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  close
                </span>
              </button>
            </div>

            <p className="stitch-data-mono text-[12px] text-[#d7bdec] truncate">
              {movingAsset.fileName}
            </p>

            <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
              <button
                type="button"
                onClick={() => setMovingTargetFolderId(null)}
                className={`w-full px-3 py-2 rounded-[6px] text-left stitch-body-sm flex items-center gap-2 cursor-pointer ${
                  movingTargetFolderId === null
                    ? "bg-[#1b082d] text-[#d7bdec] border border-[#4a454d]"
                    : "bg-[#211e27] text-[#ccc4ce] hover:bg-[#2c2832]"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  folder_special
                </span>
                <span>Raíz del bloque ({block.title})</span>
              </button>

              {folders.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMovingTargetFolderId(f.id)}
                  className={`w-full px-3 py-2 rounded-[6px] text-left stitch-body-sm flex items-center gap-2 cursor-pointer ${
                    movingTargetFolderId === f.id
                      ? "bg-[#1b082d] text-[#d7bdec] border border-[#4a454d]"
                      : "bg-[#211e27] text-[#ccc4ce] hover:bg-[#2c2832]"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px] text-[#d1c5b6]">
                    folder
                  </span>
                  <span className="truncate">{f.name}</span>
                </button>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#4a454d]/60">
              <button
                type="button"
                onClick={() => setMovingAsset(null)}
                className="px-4 py-2 rounded-[6px] bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] stitch-headline-sm uppercase cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={movingBusy}
                onClick={() => void handleMoveAssetConfirm()}
                className="px-4 py-2 rounded-[6px] bg-[#d7bdec] text-[#3b284e] stitch-headline-sm uppercase shadow-[2px_2px_0px_#07050c] hover:brightness-110 cursor-pointer disabled:opacity-50"
              >
                {movingBusy ? "Moviendo..." : "Mover aquí"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dark-Fantasy Lightbox / Video Player */}
      {previewAsset && (
        <div
          className="fixed inset-0 z-[60] bg-[#07050c]/95 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewAsset(null);
          }}
        >
          <div className="w-full max-w-4xl bg-[#15121a] border border-[#4a454d] rounded-[10px] shadow-[6px_6px_0px_#040208] overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-4 py-3 bg-[#1d1a23] border-b border-[#4a454d] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="stitch-data-mono text-[13px] text-[#e7e0ec] truncate">
                  {previewAsset.fileName}
                </p>
                <p className="stitch-body-sm text-[#ccc4ce]">
                  Subido por {previewAsset.uploadedBy} ·{" "}
                  {formatBytes(previewAsset.sizeBytes)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canOpenStudio && (
                  <a
                    href={buildStudioHref(previewAsset.id)}
                    onClick={(e) => {
                      e.stopPropagation();
                      sound.playClick();
                    }}
                    className="px-3 py-1.5 rounded-[6px] bg-[#d7bdec] text-[#3b284e] stitch-label-micro uppercase inline-flex items-center gap-1 cursor-pointer no-underline"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      movie_edit
                    </span>
                    <span>Editar en Studio</span>
                  </a>
                )}
                <a
                  href={buildMediaUrl(previewAsset.id, apiMode, true)}
                  download={previewAsset.fileName}
                  className="px-3 py-1.5 rounded-[6px] bg-[#211e27] border border-[#4a454d] text-[#d2c1d6] stitch-data-mono text-[12px] inline-flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    download
                  </span>
                  <span>Descargar</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewAsset(null)}
                  className="p-1.5 rounded-[6px] bg-[#211e27] border border-[#4a454d] text-[#ccc4ce] hover:text-white cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    close
                  </span>
                </button>
              </div>
            </div>

            <div className="flex-1 bg-[#07050c] flex items-center justify-center p-2 overflow-auto">
              {previewAsset.mediaKind === "VIDEO" ? (
                <video
                  controls
                  autoPlay
                  playsInline
                  src={buildMediaUrl(previewAsset.id, apiMode, false)}
                  className="max-h-[72vh] w-full object-contain"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={buildMediaUrl(previewAsset.id, apiMode, false)}
                  alt={previewAsset.fileName}
                  className="max-h-[72vh] max-w-full object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
