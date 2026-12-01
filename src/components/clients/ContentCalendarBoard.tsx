"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { sound } from "@/lib/audio";
import type { ContentBlock, ContentBlockStatus } from "@/types";
import { ClientModal } from "./ClientUiPrimitives";
import {
  CONTENT_STATUS_META,
  ContentFolderModal,
  type ContentApiMode,
} from "./ContentFolderModal";

interface ContentCalendarBoardProps {
  blocks: ContentBlock[];
  apiMode: ContentApiMode;
  readOnly?: boolean;
  onRefreshBlocks: () => Promise<void> | void;
}

const WEEKDAY_HEADERS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

const BLOCK_COLOR_PRESETS = [
  "#8b5cf6", // Purple
  "#06b6d4", // Cyan
  "#10b981", // Emerald
  "#f59e0b", // Amber
  "#ec4899", // Pink
  "#6366f1", // Indigo
];

function toIsoDate(year: number, monthZeroBased: number, day: number): string {
  const d = new Date(Date.UTC(year, monthZeroBased, day));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatMonthLabelEs(year: number, monthZeroBased: number): string {
  const date = new Date(Date.UTC(year, monthZeroBased, 1));
  return new Intl.DateTimeFormat("es-ES", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatDayShortEs(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

interface CalendarCell {
  iso: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

function buildMonthGrid(year: number, monthZeroBased: number): CalendarCell[] {
  const firstDayUtc = new Date(Date.UTC(year, monthZeroBased, 1));
  const jsWeekday = firstDayUtc.getUTCDay(); // 0=Sun..6=Sat
  const offsetFromMonday = (jsWeekday + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthZeroBased + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((offsetFromMonday + daysInMonth) / 7) * 7;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const dayOffset = 1 - offsetFromMonday + i;
    const cellDate = new Date(Date.UTC(year, monthZeroBased, dayOffset));
    const y = cellDate.getUTCFullYear();
    const m = cellDate.getUTCMonth();
    const d = cellDate.getUTCDate();
    cells.push({
      iso: toIsoDate(y, m, d),
      dayNumber: d,
      inCurrentMonth: y === year && m === monthZeroBased,
    });
  }
  return cells;
}

function normalizePair(a: string, b: string): [string, string] {
  return a <= b ? [a, b] : [b, a];
}

function countAssetsByKind(block: ContentBlock): { images: number; videos: number } {
  let images = 0;
  let videos = 0;
  for (const asset of block.assets ?? []) {
    if (asset.mediaKind === "VIDEO") videos += 1;
    else images += 1;
  }
  return { images, videos };
}

export const ContentCalendarBoard: React.FC<ContentCalendarBoardProps> = ({
  blocks,
  apiMode,
  readOnly = false,
  onRefreshBlocks,
}) => {
  const initialNow = useMemo(() => new Date(), []);
  const [viewYear, setViewYear] = useState(initialNow.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialNow.getMonth());
  const todayIso = useMemo(() => getTodayIso(), []);

  // Day selection states (drag or 2-click)
  const [dragAnchor, setDragAnchor] = useState<string | null>(null);
  const [dragHover, setDragHover] = useState<string | null>(null);
  const [clickAnchor, setClickAnchor] = useState<string | null>(null);

  // Selected block action modal ("Mostrar contenido" | "Modificar rango" | "Eliminar")
  const [actionBlockId, setActionBlockId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Open 16-32 bit Folder modal
  const [folderBlockId, setFolderBlockId] = useState<string | null>(null);

  // Create / Edit Block modal
  const [blockModalMode, setBlockModalMode] = useState<"create" | "edit" | null>(null);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formStartDate, setFormStartDate] = useState(todayIso);
  const [formEndDate, setFormEndDate] = useState(todayIso);
  const [formColor, setFormColor] = useState(BLOCK_COLOR_PRESETS[0]);
  const [formStatus, setFormStatus] = useState<ContentBlockStatus>("PLANNED");
  const [formNotes, setFormNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const sortedBlocks = useMemo(() => {
    return [...blocks].sort((a, b) => {
      if (a.startDate !== b.startDate) {
        return a.startDate.localeCompare(b.startDate);
      }
      return a.createdAt.localeCompare(b.createdAt);
    });
  }, [blocks]);

  const activeMonthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;
  const blocksInMonth = useMemo(() => {
    const firstIso = cells[0]?.iso ?? `${activeMonthPrefix}-01`;
    const lastIso = cells[cells.length - 1]?.iso ?? `${activeMonthPrefix}-31`;
    return sortedBlocks.filter(
      (b) => b.endDate >= firstIso && b.startDate <= lastIso
    );
  }, [sortedBlocks, cells, activeMonthPrefix]);

  const actionBlock = useMemo(
    () => blocks.find((b) => b.id === actionBlockId) ?? null,
    [blocks, actionBlockId]
  );
  const folderBlock = useMemo(
    () => blocks.find((b) => b.id === folderBlockId) ?? null,
    [blocks, folderBlockId]
  );

  const highlightedRange = useMemo<[string, string] | null>(() => {
    if (dragAnchor && dragHover) return normalizePair(dragAnchor, dragHover);
    if (clickAnchor) return [clickAnchor, clickAnchor];
    return null;
  }, [dragAnchor, dragHover, clickAnchor]);

  const openCreateModalForRange = (startIso: string, endIso: string) => {
    if (readOnly) return;
    const [s, e] = normalizePair(startIso, endIso);
    setBlockModalMode("create");
    setEditingBlockId(null);
    setFormTitle(
      s === e
        ? `Contenido ${formatDayShortEs(s)}`
        : `Semana ${formatDayShortEs(s)} – ${formatDayShortEs(e)}`
    );
    setFormStartDate(s);
    setFormEndDate(e);
    setFormColor(BLOCK_COLOR_PRESETS[blocks.length % BLOCK_COLOR_PRESETS.length]);
    setFormStatus("PLANNED");
    setFormNotes("");
    setErrorMsg(null);
    setClickAnchor(null);
    setDragAnchor(null);
    setDragHover(null);
  };

  const openEditModalForBlock = (block: ContentBlock) => {
    if (readOnly) return;
    setActionBlockId(null);
    setConfirmDeleteId(null);
    setBlockModalMode("edit");
    setEditingBlockId(block.id);
    setFormTitle(block.title);
    setFormStartDate(block.startDate);
    setFormEndDate(block.endDate);
    setFormColor(block.color || BLOCK_COLOR_PRESETS[0]);
    setFormStatus(block.status);
    setFormNotes(block.notes ?? "");
    setErrorMsg(null);
  };

  const handleSaveBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || submitting || readOnly) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const [startDate, endDate] = normalizePair(formStartDate, formEndDate);
      const endpoint =
        apiMode.mode === "client"
          ? `/api/clients/${apiMode.clientId}/content-blocks`
          : `/api/share/${apiMode.shareToken}`;

      const method = blockModalMode === "edit" ? "PATCH" : "POST";
      const payload =
        blockModalMode === "edit"
          ? {
              id: editingBlockId,
              title: formTitle.trim(),
              startDate,
              endDate,
              color: formColor,
              status: formStatus,
              notes: formNotes.trim() || null,
            }
          : {
              ...(apiMode.mode === "share" ? { action: "create_block" } : {}),
              title: formTitle.trim(),
              startDate,
              endDate,
              color: formColor,
              status: formStatus,
              notes: formNotes.trim() || null,
              createdBy: apiMode.actorName ?? "Yoider",
            };

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo guardar el bloque");
      }

      sound.playHabitComplete();
      const createdId = blockModalMode === "create" ? json.data?.id : null;
      setBlockModalMode(null);
      setEditingBlockId(null);
      await onRefreshBlocks();
      if (createdId) {
        setFolderBlockId(createdId);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error guardando bloque"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBlock = async (blockId: string) => {
    if (readOnly || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const endpoint =
        apiMode.mode === "client"
          ? `/api/clients/${apiMode.clientId}/content-blocks?blockId=${encodeURIComponent(blockId)}`
          : `/api/share/${apiMode.shareToken}?blockId=${encodeURIComponent(blockId)}`;
      const res = await fetch(endpoint, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo eliminar el bloque");
      }
      sound.playClick();
      setActionBlockId(null);
      setConfirmDeleteId(null);
      if (folderBlockId === blockId) {
        setFolderBlockId(null);
      }
      await onRefreshBlocks();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error eliminando bloque"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCellPointerDown = (iso: string) => {
    if (readOnly) return;
    setDragAnchor(iso);
    setDragHover(iso);
  };

  const handleCellPointerUp = (iso: string) => {
    if (readOnly || !dragAnchor) return;
    const anchor = dragAnchor;
    setDragAnchor(null);
    setDragHover(null);

    if (anchor !== iso) {
      openCreateModalForRange(anchor, iso);
      return;
    }

    // 2-click selection support (great for mobile + clean precision)
    if (!clickAnchor) {
      setClickAnchor(iso);
      sound.playClick();
    } else if (clickAnchor === iso) {
      openCreateModalForRange(iso, iso);
    } else {
      openCreateModalForRange(clickAnchor, iso);
    }
  };

  const stepMonth = (delta: number) => {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
  };

  const jumpToToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  };

  return (
    <div
      className="space-y-4 select-none"
      onPointerLeave={() => {
        if (dragAnchor) {
          setDragAnchor(null);
          setDragHover(null);
        }
      }}
    >
      {/* Calendar Header Controls */}
      <div className="bg-[#131220] border-2 border-[#2d2848] rounded-md shadow-[3px_3px_0_#07070c] p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center bg-[#0d0c16] border border-[#322d4d] rounded-sm">
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              aria-label="Mes anterior"
              className="p-1.5 text-purple-300 hover:text-white cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2.5 font-silk text-[11px] sm:text-xs text-white uppercase min-w-[140px] text-center">
              {formatMonthLabelEs(viewYear, viewMonth)}
            </span>
            <button
              type="button"
              onClick={() => stepMonth(1)}
              aria-label="Mes siguiente"
              className="p-1.5 text-purple-300 hover:text-white cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={jumpToToday}
            className="px-2.5 py-1.5 rounded-sm bg-[#161425] border border-[#342e52] font-mono text-[11px] text-purple-200 hover:text-white cursor-pointer"
          >
            Hoy
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {clickAnchor ? (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-sm bg-cyan-950/50 border border-cyan-400/60 text-[11px] font-mono text-cyan-200">
              <span>
                Inicio {formatDayShortEs(clickAnchor)} · elige día fin
              </span>
              <button
                type="button"
                onClick={() => openCreateModalForRange(clickAnchor, clickAnchor)}
                className="underline text-white cursor-pointer"
              >
                Solo este día
              </button>
              <button
                type="button"
                onClick={() => setClickAnchor(null)}
                aria-label="Cancelar selección"
                className="text-rose-300 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            !readOnly && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-chat text-purple-300/75">
                <CalendarDays className="w-3.5 h-3.5 text-cyan-300" />
                Arrastra o haz clic en 2 días para crear una carpeta semanal
              </span>
            )
          )}

          {!readOnly && (
            <button
              type="button"
              onClick={() => openCreateModalForRange(todayIso, todayIso)}
              className="px-2.5 py-1.5 rounded-sm bg-[#16272e] border border-cyan-500/60 shadow-[2px_2px_0_#07070c] font-silk text-[10px] text-cyan-200 hover:text-white hover:border-cyan-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuevo bloque</span>
            </button>
          )}
        </div>
      </div>

      {/* Monthly Calendar Grid */}
      <div className="bg-[#11101b] border-2 border-[#342e52] rounded-md shadow-[4px_4px_0_#07070c] overflow-hidden">
        <div className="grid grid-cols-7 border-b border-[#2b2644] bg-[#161425]">
          {WEEKDAY_HEADERS.map((label) => (
            <div
              key={label}
              className="py-2 text-center font-silk text-[10px] text-purple-300 uppercase tracking-wider border-r last:border-r-0 border-[#242038]"
            >
              {label}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {cells.map((cell, idx) => {
            const isToday = cell.iso === todayIso;
            const isSelected =
              highlightedRange !== null &&
              cell.iso >= highlightedRange[0] &&
              cell.iso <= highlightedRange[1];

            const dayBlocks = blocksInMonth.filter(
              (b) => b.startDate <= cell.iso && cell.iso <= b.endDate
            );
            const isMondayColumn = idx % 7 === 0;

            return (
              <div
                key={cell.iso}
                onPointerDown={() => handleCellPointerDown(cell.iso)}
                onPointerEnter={() => {
                  if (dragAnchor) setDragHover(cell.iso);
                }}
                onPointerUp={() => handleCellPointerUp(cell.iso)}
                className={`min-h-[88px] sm:min-h-[104px] p-1 border-r border-b border-[#221f35] flex flex-col gap-1 transition-colors relative ${
                  !readOnly ? "cursor-pointer" : ""
                } ${
                  isSelected
                    ? "bg-cyan-500/15 ring-1 ring-inset ring-cyan-400/70"
                    : cell.inCurrentMonth
                      ? "bg-[#11101b] hover:bg-[#171527]"
                      : "bg-[#0b0a12] opacity-60 hover:opacity-85"
                }`}
              >
                {/* Day Header Row */}
                <div className="flex items-center justify-between px-1 pt-0.5">
                  <span
                    className={`font-mono text-[11px] leading-none px-1.5 py-0.5 rounded-sm ${
                      isToday
                        ? "bg-cyan-500/25 border border-cyan-400 text-cyan-200 font-bold"
                        : cell.inCurrentMonth
                          ? "text-purple-100"
                          : "text-purple-400/60"
                    }`}
                  >
                    {cell.dayNumber}
                  </span>
                </div>

                {/* Block Strips inside day */}
                <div className="space-y-1 flex-1 overflow-hidden">
                  {dayBlocks.slice(0, 3).map((block) => {
                    const isStart = block.startDate === cell.iso;
                    const isEnd = block.endDate === cell.iso;
                    const showText = isStart || isMondayColumn;
                    const counts = countAssetsByKind(block);

                    return (
                      <button
                        key={block.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onPointerUp={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          sound.playClick();
                          setConfirmDeleteId(null);
                          setActionBlockId(block.id);
                        }}
                        title={`${block.title} (${formatDayShortEs(block.startDate)} – ${formatDayShortEs(block.endDate)})`}
                        style={{
                          borderColor: `${block.color}aa`,
                          backgroundColor: `${block.color}24`,
                        }}
                        className={`w-full text-left border px-1.5 py-0.5 min-h-[22px] flex items-center justify-between gap-1 text-[10px] font-mono text-white hover:brightness-125 transition-all cursor-pointer ${
                          isStart ? "rounded-l-sm" : "border-l-0 -ml-1 pl-2"
                        } ${isEnd ? "rounded-r-sm" : "border-r-0 -mr-1 pr-2"}`}
                      >
                        {showText ? (
                          <span className="truncate font-semibold flex items-center gap-1">
                            <span
                              className="w-1.5 h-1.5 rounded-none flex-shrink-0"
                              style={{ backgroundColor: block.color }}
                            />
                            <span className="truncate">{block.title}</span>
                          </span>
                        ) : (
                          <span className="opacity-0 select-none">·</span>
                        )}

                        {(isEnd || showText) && (counts.images > 0 || counts.videos > 0) && (
                          <span className="hidden sm:inline-flex items-center gap-1 text-[9px] text-purple-100/90 flex-shrink-0">
                            {counts.images > 0 && <span>📷{counts.images}</span>}
                            {counts.videos > 0 && <span>🎬{counts.videos}</span>}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {dayBlocks.length > 3 && (
                    <span className="block px-1 text-[9px] font-mono text-cyan-300">
                      +{dayBlocks.length - 3} más
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Compact Month Folders Strip (quick access on mobile & summary) */}
      {blocksInMonth.length > 0 && (
        <div className="space-y-2">
          <p className="font-silk text-[10px] text-purple-300 uppercase tracking-wider px-0.5">
            Carpetas de contenido en este mes ({blocksInMonth.length})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {blocksInMonth.map((block) => {
              const counts = countAssetsByKind(block);
              const meta =
                CONTENT_STATUS_META[block.status] ?? CONTENT_STATUS_META.PLANNED;
              return (
                <div
                  key={block.id}
                  onClick={() => {
                    sound.playClick();
                    setFolderBlockId(block.id);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setFolderBlockId(block.id);
                    }
                  }}
                  className="bg-[#141322] border-2 border-[#312b4f] hover:border-cyan-400/70 rounded-sm shadow-[3px_3px_0_#07070c] p-3 flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-none flex-shrink-0 border border-black/50"
                        style={{ backgroundColor: block.color }}
                      />
                      <span className="font-silk text-[11px] text-white truncate">
                        {block.title}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-purple-300/80">
                      <span>
                        {formatDayShortEs(block.startDate)} –{" "}
                        {formatDayShortEs(block.endDate)}
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded-sm border ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-purple-200 bg-[#0d0c16] border border-[#2b2644] px-2 py-1 rounded-sm">
                      <span className="inline-flex items-center gap-0.5 text-cyan-300">
                        <ImageIcon className="w-3 h-3" />
                        {counts.images}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-amber-300">
                        <Film className="w-3 h-3" />
                        {counts.videos}
                      </span>
                    </div>
                    <FolderOpen className="w-4 h-4 text-amber-300" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Block Click Popover Modal: Mostrar contenido | Modificar rango | Eliminar */}
      <ClientModal
        open={actionBlock !== null}
        onClose={() => {
          setActionBlockId(null);
          setConfirmDeleteId(null);
        }}
        title={actionBlock?.title ?? "Bloque de contenido"}
        subtitle={
          actionBlock
            ? `${formatDayShortEs(actionBlock.startDate)} – ${formatDayShortEs(actionBlock.endDate)}`
            : undefined
        }
        size="sm"
      >
        {actionBlock && (
          <div className="space-y-3">
            <div className="flex items-center justify-between bg-[#0e0d18] border border-[#2d2848] rounded-sm px-3 py-2">
              <div className="flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-none border border-black/50"
                  style={{ backgroundColor: actionBlock.color }}
                />
                <span className="font-mono text-xs text-purple-200">
                  {CONTENT_STATUS_META[actionBlock.status]?.label ??
                    actionBlock.status}
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px] text-purple-200">
                <span>📷 {countAssetsByKind(actionBlock).images}</span>
                <span>🎬 {countAssetsByKind(actionBlock).videos}</span>
              </div>
            </div>

            {actionBlock.notes && (
              <p className="text-xs font-chat text-purple-200/85 bg-[#151324] border border-[#2a2542] rounded-sm p-2.5">
                {actionBlock.notes}
              </p>
            )}

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => {
                  const targetId = actionBlock.id;
                  setActionBlockId(null);
                  setFolderBlockId(targetId);
                }}
                className="w-full px-3.5 py-2.5 rounded-sm bg-[#16272e] border-2 border-cyan-500/70 shadow-[3px_3px_0_#07070c] font-silk text-[11px] text-cyan-100 hover:text-white hover:border-cyan-300 flex items-center justify-center gap-2 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 text-amber-300" />
                <span>Mostrar contenido (Carpeta 16-32 bits)</span>
              </button>

              {!readOnly && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModalForBlock(actionBlock)}
                    className="px-3 py-2 rounded-sm bg-[#181629] border border-[#3e3761] font-mono text-xs text-purple-100 hover:text-white hover:border-purple-400 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Modificar rango</span>
                  </button>

                  {confirmDeleteId === actionBlock.id ? (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleDeleteBlock(actionBlock.id)}
                      className="px-3 py-2 rounded-sm bg-rose-950/70 border border-rose-400 font-mono text-xs text-rose-100 hover:bg-rose-900/70 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Confirmar borrado</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(actionBlock.id)}
                      className="px-3 py-2 rounded-sm bg-[#1f121b] border border-rose-500/40 font-mono text-xs text-rose-200 hover:border-rose-400 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </ClientModal>

      {/* Create / Edit Content Block Modal */}
      <ClientModal
        open={blockModalMode !== null}
        onClose={() => {
          setBlockModalMode(null);
          setEditingBlockId(null);
        }}
        title={
          blockModalMode === "edit"
            ? "Modificar bloque de contenido"
            : "Nuevo bloque semanal de contenido"
        }
        subtitle="Define los días de trabajo y abre su carpeta para subir fotos o vídeos."
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setBlockModalMode(null)}
              className="px-3 py-1.5 rounded-sm bg-[#161425] border border-[#322d4d] font-mono text-xs text-purple-200 hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="content-block-form"
              disabled={submitting || !formTitle.trim()}
              className="px-3.5 py-1.5 rounded-sm bg-[#16272e] border border-cyan-500/70 shadow-[2px_2px_0_#07070c] font-silk text-[10px] text-cyan-100 hover:text-white disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? "Guardando..."
                : blockModalMode === "edit"
                  ? "Guardar cambios"
                  : "Crear bloque y abrir carpeta"}
            </button>
          </div>
        }
      >
        <form
          id="content-block-form"
          onSubmit={handleSaveBlock}
          className="space-y-3"
        >
          {errorMsg && (
            <div className="px-3 py-2 rounded-sm bg-rose-950/50 border border-rose-500/50 text-[11px] font-mono text-rose-200">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
              Nombre del bloque / campaña
            </label>
            <input
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="Ej: Reels Semana 1 - Alipapa"
              className="w-full bg-[#0d0c16] border border-[#322d4d] rounded-sm px-3 py-2 text-xs font-chat text-white outline-none focus:border-cyan-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                Día inicio
              </label>
              <input
                type="date"
                required
                value={formStartDate}
                onChange={(e) => setFormStartDate(e.target.value)}
                className="w-full bg-[#0d0c16] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                Día fin
              </label>
              <input
                type="date"
                required
                value={formEndDate}
                onChange={(e) => setFormEndDate(e.target.value)}
                className="w-full bg-[#0d0c16] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                Estado
              </label>
              <select
                value={formStatus}
                onChange={(e) =>
                  setFormStatus(e.target.value as ContentBlockStatus)
                }
                className="w-full bg-[#0d0c16] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
              >
                {Object.entries(CONTENT_STATUS_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                Color del bloque
              </label>
              <div className="flex items-center gap-2 pt-1">
                {BLOCK_COLOR_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Color ${hex}`}
                    onClick={() => setFormColor(hex)}
                    style={{ backgroundColor: hex }}
                    className={`w-6 h-6 rounded-sm border-2 cursor-pointer transition-transform ${
                      formColor === hex
                        ? "border-white scale-110 shadow-[2px_2px_0_#07070c]"
                        : "border-black/50 opacity-75 hover:opacity-100"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
              Guion o indicaciones para la semana (opcional)
            </label>
            <textarea
              rows={2}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Ej: 3 vídeos verticales preparando alipapas + fotos de terraza."
              className="w-full bg-[#0d0c16] border border-[#322d4d] rounded-sm px-3 py-2 text-xs font-chat text-white outline-none focus:border-cyan-400 resize-none"
            />
          </div>
        </form>
      </ClientModal>

      {/* 16-32 bit Content Folder Modal */}
      <ContentFolderModal
        open={folderBlock !== null}
        block={folderBlock}
        apiMode={apiMode}
        readOnly={readOnly}
        onClose={() => setFolderBlockId(null)}
        onRefresh={onRefreshBlocks}
      />
    </div>
  );
};
