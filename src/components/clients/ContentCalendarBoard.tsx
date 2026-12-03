"use client";

import React, { useMemo, useState } from "react";
import {
  Edit3,
  FolderOpen,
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

  const weeks = useMemo(() => {
    const grouped: CalendarCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      grouped.push(cells.slice(i, i + 7));
    }
    return grouped;
  }, [cells]);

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
      className="flex flex-col gap-6 select-none"
      onPointerLeave={() => {
        if (dragAnchor) {
          setDragAnchor(null);
          setDragHover(null);
        }
      }}
    >
      {/* Stitch Protagonist Monthly Board Container */}
      <section className="flex flex-col gap-4 bg-[#1d1a23] p-6 rounded-[8px] shadow-[3px_3px_0px_#08080d]">
        {/* Month Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              aria-label="Mes anterior"
              className="w-8 h-8 flex items-center justify-center rounded-[2px] bg-[#2c2832] text-[#e7e0ed] hover:bg-[#3b3742] shadow-[2px_2px_0px_#06060a] transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                chevron_left
              </span>
            </button>
            <h2 className="stitch-headline-md uppercase text-[#e7e0ed] tracking-wide px-2">
              {formatMonthLabelEs(viewYear, viewMonth)}
            </h2>
            <button
              type="button"
              onClick={() => stepMonth(1)}
              aria-label="Mes siguiente"
              className="w-8 h-8 flex items-center justify-center rounded-[2px] bg-[#2c2832] text-[#e7e0ed] hover:bg-[#3b3742] shadow-[2px_2px_0px_#06060a] transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                chevron_right
              </span>
            </button>
            <button
              type="button"
              onClick={jumpToToday}
              className="ml-2 px-4 py-1.5 rounded-[2px] bg-[#211e27] text-[#cbc3d7] hover:text-[#e7e0ed] hover:bg-[#2c2832] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] transition-colors cursor-pointer"
            >
              Hoy
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {clickAnchor ? (
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-[2px] bg-[#4cd7f6]/15 text-[11px] stitch-data-mono text-[#4cd7f6]">
                <span>
                  Inicio {formatDayShortEs(clickAnchor)} · elige día fin
                </span>
                <button
                  type="button"
                  onClick={() => openCreateModalForRange(clickAnchor, clickAnchor)}
                  className="underline text-[#e7e0ed] cursor-pointer"
                >
                  Solo este día
                </button>
                <button
                  type="button"
                  onClick={() => setClickAnchor(null)}
                  aria-label="Cancelar selección"
                  className="text-[#f43f5e] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              !readOnly && (
                <span className="stitch-body-sm text-[#cbc3d7] hidden sm:inline">
                  Arrastra o haz clic en 2 días para crear una carpeta
                </span>
              )
            )}

            {!readOnly && (
              <button
                type="button"
                onClick={() => openCreateModalForRange(todayIso, todayIso)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#4cd7f6] hover:bg-[#acedff] text-[#003640] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] transition-colors cursor-pointer"
              >
                <span>+ Nuevo bloque</span>
              </button>
            )}
          </div>
        </div>

        {/* 7-Column Stitch Tonal Grid */}
        <div className="flex flex-col gap-1.5">
          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1.5 pb-1">
            {WEEKDAY_HEADERS.map((label, idx) => (
              <div
                key={label}
                className={`text-center stitch-label-micro uppercase py-1 ${
                  idx >= 5 ? "text-[#4cd7f6]" : "text-[#cbc3d7]"
                }`}
              >
                {label}
              </div>
            ))}
          </div>

          {/* Weekly Rows */}
          <div className="flex flex-col gap-1.5">
            {weeks.map((weekCells, wIdx) => {
              const weekStart = weekCells[0]?.iso ?? "";
              const weekEnd = weekCells[6]?.iso ?? "";
              const weekBlocks = blocksInMonth.filter(
                (b) => b.startDate <= weekEnd && b.endDate >= weekStart
              );
              const visibleWeekBlocks = weekBlocks.slice(0, 3);
              const minRowHeight = Math.max(
                96,
                44 + visibleWeekBlocks.length * 36
              );

              return (
                <div
                  key={`week-${wIdx}-${weekStart}`}
                  className="relative grid grid-cols-7 gap-1.5"
                >
                  {/* Day Cells */}
                  {weekCells.map((cell) => {
                    const isToday = cell.iso === todayIso;
                    const isSelected =
                      highlightedRange !== null &&
                      cell.iso >= highlightedRange[0] &&
                      cell.iso <= highlightedRange[1];

                    return (
                      <div
                        key={cell.iso}
                        style={{ minHeight: `${minRowHeight}px` }}
                        onPointerDown={() => handleCellPointerDown(cell.iso)}
                        onPointerEnter={() => {
                          if (dragAnchor) setDragHover(cell.iso);
                        }}
                        onPointerUp={() => handleCellPointerUp(cell.iso)}
                        className={`rounded-[2px] p-2 flex flex-col justify-between transition-colors relative ${
                          !readOnly ? "cursor-pointer" : ""
                        } ${
                          isSelected
                            ? "bg-[#4cd7f6]/20 ring-1 ring-inset ring-[#4cd7f6]"
                            : cell.inCurrentMonth
                              ? `bg-[#211e27] hover:bg-[#2c2832] ${
                                  isToday ? "ring-1 ring-[#4cd7f6]/75" : ""
                                }`
                              : "bg-[#0f0d15]/60 opacity-45 hover:opacity-75"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`stitch-data-mono leading-none ${
                              isToday
                                ? "px-1.5 py-0.5 rounded-[2px] bg-[#4cd7f6]/20 text-[#4cd7f6] font-bold"
                                : cell.inCurrentMonth
                                  ? "text-[#e7e0ed]"
                                  : "text-[#cbc3d7]/70"
                            }`}
                          >
                            {cell.dayNumber}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {/* Continuous Spanning Week Ribbons Overlay */}
                  {visibleWeekBlocks.length > 0 && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-2 px-0 space-y-1 z-10">
                      {visibleWeekBlocks.map((block) => {
                        const rawStart =
                          block.startDate <= weekStart
                            ? 0
                            : weekCells.findIndex(
                                (c) => c.iso === block.startDate
                              );
                        const rawEnd =
                          block.endDate >= weekEnd
                            ? 6
                            : weekCells.findIndex((c) => c.iso === block.endDate);
                        const startCol = Math.max(
                          0,
                          rawStart === -1 ? 0 : rawStart
                        );
                        const endCol = Math.max(
                          startCol,
                          rawEnd === -1 ? 6 : rawEnd
                        );
                        const span = endCol - startCol + 1;
                        const counts = countAssetsByKind(block);
                        const continuesLeft = block.startDate < weekStart;
                        const continuesRight = block.endDate > weekEnd;

                        return (
                          <div
                            key={`${block.id}-w${wIdx}`}
                            className="grid grid-cols-7 gap-1.5"
                          >
                            <button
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
                                gridColumn: `${startCol + 1} / span ${span}`,
                                background: `linear-gradient(90deg, ${block.color}42 0%, ${block.color}24 100%)`,
                              }}
                              className={`pointer-events-auto h-8 ${
                                continuesLeft ? "rounded-l-none" : "rounded-l-[2px]"
                              } ${
                                continuesRight
                                  ? "rounded-r-none"
                                  : "rounded-r-[2px]"
                              } backdrop-blur-sm px-3 flex items-center justify-between gap-2 shadow-[2px_2px_0px_#06060a] hover:brightness-125 transition-all cursor-pointer overflow-hidden`}
                            >
                              <span className="inline-flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2 h-2 rounded-[2px] shrink-0"
                                  style={{ backgroundColor: block.color }}
                                />
                                <span className="stitch-label-micro uppercase text-[#e7e0ed] truncate">
                                  {block.title}
                                </span>
                              </span>

                              {(counts.images > 0 || counts.videos > 0) && (
                                <span className="stitch-data-mono text-[#e7e0ed] shrink-0">
                                  {counts.images > 0 ? `📷 ${counts.images}` : ""}
                                  {counts.images > 0 && counts.videos > 0
                                    ? " · "
                                    : ""}
                                  {counts.videos > 0 ? `🎬 ${counts.videos}` : ""}
                                </span>
                              )}
                            </button>
                          </div>
                        );
                      })}

                      {weekBlocks.length > 3 && (
                        <span className="inline-block px-2 py-0.5 stitch-data-mono text-[10px] text-[#4cd7f6] bg-[#15121b]/90 rounded-[2px]">
                          +{weekBlocks.length - 3} carpetas más esta semana
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom Folders Strip (Exact Stitch Section 4) */}
      {blocksInMonth.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="stitch-headline-sm uppercase text-[#e7e0ed] tracking-wider">
              Carpetas de contenido en este mes ({blocksInMonth.length})
            </h3>
            <span className="stitch-data-mono text-[#cbc3d7]">
              {formatMonthLabelEs(viewYear, viewMonth)
                .slice(0, 3)
                .toUpperCase()}
              _{viewYear} {"//"} {String(blocksInMonth.length).padStart(2, "0")}{" "}
              FOLDERS
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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
                  className="group cursor-pointer flex flex-col"
                >
                  {/* Protruding Colored Folder Tab */}
                  <div
                    className="w-32 h-3 rounded-t-[4px] ml-2 transition-all group-hover:w-36"
                    style={{
                      background: `linear-gradient(90deg, ${block.color}, #a078ff)`,
                    }}
                  />
                  {/* Folder Body */}
                  <div className="bg-[#211e27] p-4 rounded-[8px] rounded-tl-none shadow-[3px_3px_0px_#08080d] group-hover:bg-[#2c2832] transition-colors flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <div
                        className="w-11 h-11 rounded-[4px] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${block.color}26` }}
                      >
                        <span
                          className="material-symbols-outlined text-[24px] ms-fill"
                          style={{ color: block.color }}
                        >
                          folder_open
                        </span>
                      </div>
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="stitch-headline-sm text-[#e7e0ed] truncate">
                            {block.title}
                          </span>
                          <span
                            className={`stitch-label-micro uppercase px-2 py-0.5 rounded-[2px] shrink-0 ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <span className="stitch-data-mono text-[#cbc3d7]">
                          {formatDayShortEs(block.startDate)} –{" "}
                          {formatDayShortEs(block.endDate)}
                        </span>
                      </div>
                    </div>

                    <div className="stitch-data-mono text-[#e7e0ed] bg-[#0f0d15] px-2.5 py-1.5 rounded-[2px] shrink-0">
                      📷 {counts.images} · 🎬 {counts.videos}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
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
