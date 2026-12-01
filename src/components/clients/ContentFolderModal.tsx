"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Play,
  Trash2,
  UploadCloud,
  User,
  X,
} from "lucide-react";
import { sound } from "@/lib/audio";
import type {
  ContentAsset,
  ContentBlock,
  ContentBlockStatus,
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
    badgeClass: "bg-[#1a1829] border-purple-500/40 text-purple-200",
    dotClass: "bg-purple-400",
  },
  SHOOTING: {
    label: "Grabando / Fotos",
    badgeClass: "bg-[#22170e] border-amber-500/45 text-amber-200",
    dotClass: "bg-amber-400",
  },
  EDITING: {
    label: "Edición",
    badgeClass: "bg-[#0e1b26] border-cyan-500/45 text-cyan-200",
    dotClass: "bg-cyan-400",
  },
  READY: {
    label: "Listo",
    badgeClass: "bg-[#0e2018] border-emerald-500/45 text-emerald-200",
    dotClass: "bg-emerald-400",
  },
  PUBLISHED: {
    label: "Publicado",
    badgeClass: "bg-[#19162b] border-indigo-400/45 text-indigo-200",
    dotClass: "bg-indigo-400",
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
  download = false
): string {
  const params = new URLSearchParams();
  if (apiMode.mode === "share") {
    params.set("shareToken", apiMode.shareToken);
  }
  if (download) {
    params.set("download", "1");
  }
  const qs = params.toString();
  return qs ? `/api/media/${assetId}?${qs}` : `/api/media/${assetId}`;
}

export const ContentFolderModal: React.FC<ContentFolderModalProps> = ({
  open,
  block,
  apiMode,
  readOnly = false,
  onClose,
  onRefresh,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [kindFilter, setKindFilter] = useState<"ALL" | "IMAGE" | "VIDEO">("ALL");
  const [captionInput, setCaptionInput] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [busyStatus, setBusyStatus] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<ContentAsset | null>(null);

  const counts = useMemo(() => {
    const assets = block?.assets ?? [];
    let images = 0;
    let videos = 0;
    for (const a of assets) {
      if (a.mediaKind === "VIDEO") videos += 1;
      else images += 1;
    }
    return { total: assets.length, images, videos };
  }, [block]);

  const filteredAssets = useMemo(() => {
    const assets = block?.assets ?? [];
    if (kindFilter === "ALL") return assets;
    return assets.filter((a) => a.mediaKind === kindFilter);
  }, [block, kindFilter]);

  if (!open || !block) return null;

  const statusMeta = CONTENT_STATUS_META[block.status] ?? CONTENT_STATUS_META.PLANNED;
  const dateRangeLabel =
    block.startDate === block.endDate
      ? formatShortDateEs(block.startDate)
      : `${formatShortDateEs(block.startDate)} – ${formatShortDateEs(block.endDate)}`;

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

  const handleDeleteAsset = async (assetId: string) => {
    if (readOnly || deletingId) return;
    setDeletingId(assetId);
    setErrorMsg(null);
    try {
      const endpoint =
        apiMode.mode === "client"
          ? `/api/clients/${apiMode.clientId}/content-blocks/${block.id}/assets?assetId=${encodeURIComponent(assetId)}`
          : `/api/share/${apiMode.shareToken}?assetId=${encodeURIComponent(assetId)}`;
      const res = await fetch(endpoint, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo eliminar el archivo");
      }
      if (previewAsset?.id === assetId) {
        setPreviewAsset(null);
      }
      sound.playClick();
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error eliminando el archivo"
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Carpeta de contenido: ${block.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-4xl flex flex-col max-h-[90vh]">
        {/* 16-32 bit Pixel Folder Top Tab */}
        <div className="flex items-end justify-between gap-2 pl-1">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-[#1b1830] border-2 border-b-0 border-[#4d437a] rounded-t-md shadow-[3px_0_0_#07070c]">
            <span
              className="w-2.5 h-2.5 rounded-none border border-black/60 flex-shrink-0"
              style={{ backgroundColor: block.color }}
            />
            <FolderOpen className="w-3.5 h-3.5 text-amber-300" />
            <span className="font-silk text-[10px] text-amber-200 uppercase tracking-wider">
              CARPETA_CONTENIDO
            </span>
            <span className="px-1.5 py-0.5 rounded-sm bg-[#100e1c] border border-[#3a335e] font-mono text-[10px] text-cyan-300">
              {dateRangeLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar carpeta"
            className="mb-1 px-2 py-1 rounded-sm bg-[#1b1830] border border-[#4d437a] text-purple-200 hover:text-white hover:border-rose-400/70 transition-colors cursor-pointer inline-flex items-center gap-1 font-mono text-[10px]"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Cerrar</span>
          </button>
        </div>

        {/* Main Pixel Folder Frame */}
        <div className="bg-[#12111d] border-2 border-[#4d437a] rounded-b-md rounded-tr-md shadow-[5px_5px_0_#07070c] flex flex-col min-h-0 flex-1 overflow-hidden">
          {/* Folder Header */}
          <div className="px-4 py-3 border-b border-[#2b2646] bg-[#161425] flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-silk text-xs sm:text-sm text-white uppercase tracking-wide truncate">
                  {block.title}
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm border font-mono text-[10px] ${statusMeta.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                  {statusMeta.label}
                </span>
              </div>
              {block.notes && (
                <p className="text-[11px] font-chat text-purple-200/80 mt-1 line-clamp-2">
                  {block.notes}
                </p>
              )}
            </div>

            {!readOnly && (
              <div className="flex items-center gap-2">
                <select
                  aria-label="Estado de la carpeta"
                  value={block.status}
                  disabled={busyStatus}
                  onChange={(e) =>
                    void handleChangeStatus(e.target.value as ContentBlockStatus)
                  }
                  className="bg-[#0d0c16] border border-[#3a335e] rounded-sm px-2 py-1 text-[11px] font-mono text-white outline-none cursor-pointer"
                >
                  {Object.entries(CONTENT_STATUS_META).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Scrollable Folder Workspace */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Multi-file Dropzone */}
            {!readOnly && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files?.length) {
                    void handleUploadFiles(e.dataTransfer.files);
                  }
                }}
                className={`border-2 border-dashed rounded-md p-3.5 transition-colors ${
                  isDragging
                    ? "border-cyan-400 bg-cyan-950/25"
                    : "border-[#3c3561] bg-[#0e0d18] hover:border-purple-400/70"
                }`}
              >
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="flex items-center gap-3 text-center sm:text-left">
                    <div className="w-10 h-10 rounded-sm bg-[#1b1830] border border-[#4d437a] shadow-[2px_2px_0_#07070c] flex items-center justify-center flex-shrink-0">
                      <UploadCloud className="w-5 h-5 text-cyan-300" />
                    </div>
                    <div>
                      <p className="font-silk text-[10px] text-white uppercase">
                        {uploadingCount > 0
                          ? `Subiendo ${uploadingCount} archivo(s)...`
                          : "Sube fotos o vídeos a esta semana"}
                      </p>
                      <p className="text-[11px] font-chat text-purple-300/70">
                        Arrastra aquí o selecciona varios archivos (JPG, PNG, WEBP, MP4, MOV, WEBM).
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-center sm:justify-end">
                    <input
                      type="text"
                      value={captionInput}
                      onChange={(e) => setCaptionInput(e.target.value)}
                      placeholder="Nota breve (opcional)"
                      className="w-full sm:w-44 bg-[#141322] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-[11px] font-chat text-purple-100 placeholder:text-purple-400/45 outline-none focus:border-cyan-400/70"
                    />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,video/*"
                      multiple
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
                      className="px-3 py-1.5 rounded-sm bg-[#16272e] border border-cyan-500/60 shadow-[2px_2px_0_#07070c] font-silk text-[10px] text-cyan-200 hover:text-white hover:border-cyan-300 disabled:opacity-50 cursor-pointer"
                    >
                      {uploadingCount > 0 ? "Subiendo..." : "+ Seleccionar archivos"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="px-3 py-2 rounded-sm bg-rose-950/50 border border-rose-500/50 text-[11px] font-mono text-rose-200">
                {errorMsg}
              </div>
            )}

            {/* Icon Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 bg-[#0e0d18] border border-[#2d2848] rounded-sm p-1">
                <button
                  type="button"
                  onClick={() => setKindFilter("ALL")}
                  className={`px-2.5 py-1 rounded-sm font-mono text-[11px] inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    kindFilter === "ALL"
                      ? "bg-[#262042] text-white border border-purple-400/50"
                      : "text-purple-300/75 hover:text-white"
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>Todos ({counts.total})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setKindFilter("IMAGE")}
                  className={`px-2.5 py-1 rounded-sm font-mono text-[11px] inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    kindFilter === "IMAGE"
                      ? "bg-[#142530] text-cyan-200 border border-cyan-400/50"
                      : "text-purple-300/75 hover:text-white"
                  }`}
                >
                  <ImageIcon className="w-3 h-3" />
                  <span>Fotos ({counts.images})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setKindFilter("VIDEO")}
                  className={`px-2.5 py-1 rounded-sm font-mono text-[11px] inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    kindFilter === "VIDEO"
                      ? "bg-[#261a10] text-amber-200 border border-amber-400/50"
                      : "text-purple-300/75 hover:text-white"
                  }`}
                >
                  <Film className="w-3 h-3" />
                  <span>Vídeos ({counts.videos})</span>
                </button>
              </div>

              <span className="text-[10px] font-mono text-purple-400/75">
                Creado por {block.createdBy}
              </span>
            </div>

            {/* Visual Grid */}
            {filteredAssets.length === 0 ? (
              <div className="border border-dashed border-[#2d2848] rounded-md py-10 px-4 text-center space-y-2 bg-[#0d0c16]">
                <FolderOpen className="w-7 h-7 text-purple-400/50 mx-auto" />
                <p className="font-silk text-[11px] text-purple-200">
                  Carpeta vacía
                </p>
                <p className="text-[11px] font-chat text-purple-400/70">
                  {readOnly
                    ? "Todavía no hay archivos en este bloque."
                    : "Sube las fotos y vídeos grabados para esta semana."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {filteredAssets.map((asset) => {
                  const mediaUrl = buildMediaUrl(asset.id, apiMode, false);
                  const downloadUrl = buildMediaUrl(asset.id, apiMode, true);
                  const isVideo = asset.mediaKind === "VIDEO";

                  return (
                    <div
                      key={asset.id}
                      className="group bg-[#161425] border-2 border-[#312b4f] hover:border-cyan-400/70 rounded-sm shadow-[3px_3px_0_#07070c] overflow-hidden flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewAsset(asset)}
                        className="relative aspect-[4/3] w-full bg-[#090811] overflow-hidden flex items-center justify-center cursor-pointer"
                      >
                        {isVideo ? (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-[radial-gradient(circle_at_center,#1d1936_0%,#090811_100%)]">
                            <div className="w-10 h-10 rounded-sm bg-amber-500/15 border border-amber-400/60 flex items-center justify-center shadow-[2px_2px_0_#07070c]">
                              <Play className="w-4 h-4 text-amber-300 ml-0.5" />
                            </div>
                            <span className="font-silk text-[9px] text-amber-200 uppercase">
                              VIDEO
                            </span>
                          </div>
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={mediaUrl}
                            alt={asset.fileName}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        )}

                        <span
                          className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-sm font-mono text-[9px] border ${
                            isVideo
                              ? "bg-black/80 border-amber-500/50 text-amber-200"
                              : "bg-black/80 border-cyan-500/50 text-cyan-200"
                          }`}
                        >
                          {isVideo ? "MP4/VID" : "IMG"}
                        </span>
                      </button>

                      <div className="p-2 flex-1 flex flex-col justify-between gap-1.5">
                        <div>
                          <p
                            className="text-[11px] font-mono text-white truncate"
                            title={asset.fileName}
                          >
                            {asset.fileName}
                          </p>
                          {asset.caption && (
                            <p className="text-[10px] font-chat text-purple-200/75 line-clamp-1 mt-0.5">
                              {asset.caption}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#26223d]">
                          <span className="inline-flex items-center gap-1 text-[9px] font-mono text-purple-300/80 truncate">
                            <User className="w-2.5 h-2.5 flex-shrink-0 text-purple-400" />
                            <span className="truncate">{asset.uploadedBy}</span>
                          </span>
                          <span className="text-[9px] font-mono text-purple-400/70 flex-shrink-0">
                            {formatBytes(asset.sizeBytes)}
                          </span>
                        </div>

                        <div className="flex items-center justify-end gap-1">
                          <a
                            href={downloadUrl}
                            download={asset.fileName}
                            aria-label={`Descargar ${asset.fileName}`}
                            className="px-2 py-1 rounded-sm bg-[#0f1f24] border border-cyan-500/40 text-cyan-200 hover:text-white text-[10px] font-mono inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            <span>Bajar</span>
                          </a>
                          {!readOnly && (
                            <button
                              type="button"
                              disabled={deletingId === asset.id}
                              onClick={() => void handleDeleteAsset(asset.id)}
                              aria-label={`Eliminar ${asset.fileName}`}
                              className="p-1 rounded-sm bg-[#1f121b] border border-rose-500/35 text-rose-300 hover:border-rose-400 disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Lightbox / Video Player */}
      {previewAsset && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPreviewAsset(null);
            }
          }}
        >
          <div className="w-full max-w-4xl bg-[#12111d] border-2 border-[#4d437a] rounded-md shadow-[6px_6px_0_#07070c] overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-4 py-2.5 bg-[#171528] border-b border-[#2e284b] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-xs text-white truncate">
                  {previewAsset.fileName}
                </p>
                <p className="text-[10px] font-mono text-purple-300/75">
                  Subido por {previewAsset.uploadedBy} · {formatBytes(previewAsset.sizeBytes)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={buildMediaUrl(previewAsset.id, apiMode, true)}
                  download={previewAsset.fileName}
                  className="px-2.5 py-1 rounded-sm bg-[#0f1f24] border border-cyan-500/50 text-cyan-200 text-[11px] font-mono inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewAsset(null)}
                  className="p-1.5 rounded-sm bg-[#1c192d] border border-[#3a335e] text-purple-200 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-black flex items-center justify-center p-2 overflow-auto">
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
