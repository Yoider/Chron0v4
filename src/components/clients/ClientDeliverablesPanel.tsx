"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ClientDeliverable,
  ContentBlock,
  DeliverableCategory,
  DeliverableStatus,
} from "@/types";
import {
  ClientCollapsible,
  ClientDropdownMenu,
  ClientModal,
} from "./ClientUiPrimitives";
import { ContentCalendarBoard } from "./ContentCalendarBoard";
import { sound } from "@/lib/audio";
import {
  CalendarDays,
  CheckSquare,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Save,
  Trash2,
} from "lucide-react";

interface ClientDeliverablesPanelProps {
  clientId: string;
  deliverables: ClientDeliverable[];
  createTriggerSeq?: number;
  onCreateTriggerConsumed?: () => void;
  onRefreshClient: () => Promise<void>;
}

const CATEGORY_LABELS: Record<DeliverableCategory, string> = {
  REEL: "Reel",
  VIDEO: "Vídeo",
  PHOTO: "Fotos",
  WEB: "Web",
  AUTOMATION: "Automatización",
  OTHER: "Otro",
};

const STATUS_BADGE: Record<
  DeliverableStatus,
  { label: string; cls: string }
> = {
  TODO: {
    label: "Pendiente",
    cls: "border-slate-500/60 bg-slate-900/70 text-slate-200",
  },
  IN_PROGRESS: {
    label: "En curso",
    cls: "border-amber-500/60 bg-amber-950/70 text-amber-200",
  },
  REVIEW: {
    label: "En revisión",
    cls: "border-cyan-500/60 bg-cyan-950/70 text-cyan-200",
  },
  DELIVERED: {
    label: "Entregado",
    cls: "border-emerald-500/60 bg-emerald-950/70 text-emerald-200",
  },
};

export const ClientDeliverablesPanel: React.FC<ClientDeliverablesPanelProps> = ({
  clientId,
  deliverables,
  createTriggerSeq = 0,
  onCreateTriggerConsumed,
  onRefreshClient,
}) => {
  const [viewMode, setViewMode] = useState<"board" | "checklist">("board");
  const [blocks, setBlocks] = useState<ContentBlock[]>([]);
  const [filterMode, setFilterMode] = useState<"active" | "all">("all");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<DeliverableCategory>("REEL");
  const [status, setStatus] = useState<DeliverableStatus>("TODO");
  const [dueDate, setDueDate] = useState("");
  const [assetUrl, setAssetUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const lastSeqRef = useRef(0);

  const openCreateModal = () => {
    sound.playClick();
    setEditingId(null);
    setTitle("");
    setCategory("REEL");
    setStatus("TODO");
    setDueDate("");
    setAssetUrl("");
    setNotes("");
    setModalError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (item: ClientDeliverable) => {
    sound.playClick();
    setEditingId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setStatus(item.status);
    setDueDate(item.dueDate ? item.dueDate.slice(0, 10) : "");
    setAssetUrl(item.assetUrl ?? "");
    setNotes(item.notes ?? "");
    setModalError(null);
    setIsModalOpen(true);
  };

  const refreshBlocks = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/content-blocks`);
      const json = await res.json();
      if (json.success) {
        setBlocks(json.data ?? []);
      }
    } catch {
      // ignore transient error
    }
  }, [clientId]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/clients/${clientId}/content-blocks`)
      .then((res) => res.json())
      .then((json) => {
        if (active && json.success) {
          setBlocks(json.data ?? []);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [clientId]);

  const mediaSummary = useMemo(() => {
    let photos = 0;
    let videos = 0;
    for (const b of blocks) {
      for (const a of b.assets ?? []) {
        if (a.mediaKind === "VIDEO") videos += 1;
        else photos += 1;
      }
    }
    return { photos, videos };
  }, [blocks]);

  useEffect(() => {
    if (!createTriggerSeq || createTriggerSeq === lastSeqRef.current) return;
    lastSeqRef.current = createTriggerSeq;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setViewMode("checklist");
      setEditingId(null);
      setTitle("");
      setCategory("REEL");
      setStatus("TODO");
      setDueDate("");
      setAssetUrl("");
      setNotes("");
      setModalError(null);
      setIsModalOpen(true);
      onCreateTriggerConsumed?.();
    });
    return () => {
      active = false;
    };
  }, [createTriggerSeq, onCreateTriggerConsumed]);

  const activeItems = deliverables.filter((d) => d.status !== "DELIVERED");
  const deliveredItems = deliverables.filter((d) => d.status === "DELIVERED");
  const pct =
    deliverables.length > 0
      ? Math.round((deliveredItems.length / deliverables.length) * 100)
      : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    sound.playClick();
    setSaving(true);
    setModalError(null);
    try {
      const payload = {
        ...(editingId ? { id: editingId } : {}),
        title: title.trim(),
        category,
        status,
        dueDate: dueDate || null,
        assetUrl: assetUrl.trim() || null,
        notes: notes.trim() || null,
      };
      const res = await fetch(`/api/clients/${clientId}/deliverables`, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        setModalError(data.error || "No se pudo guardar el entregable.");
        return;
      }
      sound.playHabitComplete();
      setIsModalOpen(false);
      await onRefreshClient();
    } catch {
      setModalError("Error de red al guardar el entregable.");
    } finally {
      setSaving(false);
    }
  };

  const handleSetStatus = async (
    item: ClientDeliverable,
    nextStatus: DeliverableStatus
  ) => {
    if (nextStatus === "DELIVERED") {
      sound.playHabitComplete();
    } else {
      sound.playClick();
    }
    await fetch(`/api/clients/${clientId}/deliverables`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, status: nextStatus }),
    });
    await onRefreshClient();
  };

  const handleDelete = async (deliverableId: string) => {
    sound.playDelete();
    await fetch(
      `/api/clients/${clientId}/deliverables?deliverableId=${encodeURIComponent(
        deliverableId
      )}`,
      { method: "DELETE" }
    );
    await onRefreshClient();
  };

  const renderRow = (item: ClientDeliverable) => {
    const meta = STATUS_BADGE[item.status];
    return (
      <div
        key={item.id}
        className={`bg-[#131220] border border-[#27233d] hover:border-[#3c365c] rounded-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 transition-colors ${
          item.status === "DELIVERED" ? "opacity-80" : ""
        }`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-1.5 py-0.5 rounded-sm text-[9px] font-silk border border-purple-500/45 bg-[#1c1633] text-purple-200">
              {CATEGORY_LABELS[item.category]}
            </span>
            <span
              className={`font-chat text-xs font-medium ${
                item.status === "DELIVERED"
                  ? "line-through text-emerald-200/80"
                  : "text-white"
              }`}
            >
              {item.title}
            </span>
            {item.assetUrl && (
              <a
                href={item.assetUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[10px] font-mono text-cyan-300 hover:underline"
              >
                <span>Recurso</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
          </div>
          {(item.dueDate || item.notes) && (
            <div className="text-[11px] font-chat text-purple-300/70">
              {item.dueDate ? (
                <span className="font-mono">
                  Vence: {new Date(item.dueDate).toLocaleDateString("es-ES")}
                </span>
              ) : null}
              {item.dueDate && item.notes ? " · " : ""}
              {item.notes || ""}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          <select
            aria-label={`Estado de ${item.title}`}
            value={item.status}
            onChange={(e) =>
              void handleSetStatus(item, e.target.value as DeliverableStatus)
            }
            className={`border rounded-sm px-2 py-1 text-[10px] font-mono outline-none cursor-pointer ${meta.cls}`}
          >
            <option value="TODO">Pendiente</option>
            <option value="IN_PROGRESS">En curso</option>
            <option value="REVIEW">En revisión</option>
            <option value="DELIVERED">Entregado</option>
          </select>

          <ClientDropdownMenu
            widthClass="w-44"
            renderTrigger={({ toggle }) => (
              <button
                type="button"
                onClick={toggle}
                aria-label={`Opciones de ${item.title}`}
                className="p-1.5 rounded-sm border border-[#2a2642] bg-[#161426] hover:border-purple-400 text-purple-200 cursor-pointer"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            )}
            items={[
              {
                id: "edit",
                label: "Editar entregable",
                icon: <Pencil className="w-3.5 h-3.5" />,
                onSelect: () => openEditModal(item),
              },
              "divider",
              {
                id: "delete",
                label: "Eliminar",
                danger: true,
                icon: <Trash2 className="w-3.5 h-3.5" />,
                onSelect: () => void handleDelete(item.id),
              },
            ]}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Compact Mode Switcher: Tablero Mensual vs Checklist */}
      <div className="bg-[#131220] border border-[#27233d] rounded-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex items-center gap-1 bg-[#0c0b14] border border-[#2a2642] rounded-sm p-1">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setViewMode("board");
            }}
            className={`px-2.5 py-1 rounded-sm font-silk text-[10px] inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === "board"
                ? "bg-[#16272e] border border-cyan-500/60 text-cyan-200"
                : "text-purple-300/75 hover:text-white"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Tablero Mensual ({blocks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setViewMode("checklist");
            }}
            className={`px-2.5 py-1 rounded-sm font-silk text-[10px] inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === "checklist"
                ? "bg-[#241f3f] border border-purple-400/60 text-white"
                : "text-purple-300/75 hover:text-white"
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>
              Checklist ({deliveredItems.length}/{deliverables.length})
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-[10px] font-mono">
          {viewMode === "board" ? (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-sm bg-[#0c0b14] border border-[#2a2642] text-purple-200">
              <span className="inline-flex items-center gap-1 text-cyan-300">
                <ImageIcon className="w-3 h-3" />
                {mediaSummary.photos} fotos
              </span>
              <span className="text-purple-500">·</span>
              <span className="inline-flex items-center gap-1 text-amber-300">
                <Film className="w-3 h-3" />
                {mediaSummary.videos} vídeos
              </span>
            </div>
          ) : (
            <span className="text-emerald-300 font-bold">{pct}% completado</span>
          )}
        </div>
      </div>

      {viewMode === "board" ? (
        <ContentCalendarBoard
          blocks={blocks}
          apiMode={{ mode: "client", clientId, actorName: "Yoider" }}
          onRefreshBlocks={refreshBlocks}
        />
      ) : (
        <>
          {/* Compact Checklist Header & Progress */}
          <div className="bg-[#131220] border border-[#27233d] rounded-md p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono">
                <CheckSquare className="w-4 h-4 text-cyan-400" />
                <span className="text-white font-semibold">
                  Entregables ({deliveredItems.length}/{deliverables.length})
                </span>
                <span className="text-emerald-300 font-bold">{pct}%</span>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex border border-[#2a2642] rounded-sm overflow-hidden text-[10px] font-mono">
                  <button
                    type="button"
                    onClick={() => setFilterMode("all")}
                    className={`px-2 py-1 cursor-pointer ${
                      filterMode === "all"
                        ? "bg-[#241f3f] text-white"
                        : "bg-[#0e0d17] text-purple-300/75"
                    }`}
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode("active")}
                    className={`px-2 py-1 cursor-pointer ${
                      filterMode === "active"
                        ? "bg-[#241f3f] text-white"
                        : "bg-[#0e0d17] text-purple-300/75"
                    }`}
                  >
                    Activos ({activeItems.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={openCreateModal}
                  className="cyber-btn cyber-btn-accent text-[11px] py-1 px-2.5 gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Entregable</span>
                </button>
              </div>
            </div>

            <div className="w-full h-1.5 bg-[#0b0a12] border border-[#25213d] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {/* Active Deliverables List */}
          {deliverables.length === 0 ? (
            <div className="bg-[#131220] border border-[#27233d] rounded-md p-6 text-center space-y-2.5">
              <p className="text-xs font-chat text-purple-200/70">
                No hay entregables registrados todavía para este cliente.
              </p>
              <button
                type="button"
                onClick={openCreateModal}
                className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Crear primer entregable</span>
              </button>
            </div>
          ) : activeItems.length === 0 ? (
            <div className="bg-[#121f1c] border border-emerald-500/40 rounded-md p-4 text-center text-xs font-chat text-emerald-200">
              ¡Todo al día! No quedan entregables pendientes.
            </div>
          ) : (
            <div className="space-y-2">{activeItems.map(renderRow)}</div>
          )}

          {/* Collapsed Delivered Items */}
          {filterMode === "all" && deliveredItems.length > 0 && (
            <ClientCollapsible
              title="Entregados / Completados"
              count={deliveredItems.length}
            >
              <div className="space-y-2">{deliveredItems.map(renderRow)}</div>
            </ClientCollapsible>
          )}
        </>
      )}

      {/* Create / Edit Modal */}
      <ClientModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingId ? "Editar entregable" : "Nuevo entregable"}
        subtitle="Control operativo con fecha, enlace y cambio de estado rápido."
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-3">
          {modalError && (
            <div className="px-3 py-2 bg-rose-950/60 border border-rose-500/60 rounded-sm text-xs font-chat text-rose-100">
              {modalError}
            </div>
          )}

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Título del entregable *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. 2 Reels de muestra editados"
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Categoría
              </label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as DeliverableCategory)
                }
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Estado
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as DeliverableStatus)
                }
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              >
                <option value="TODO">Pendiente</option>
                <option value="IN_PROGRESS">En curso</option>
                <option value="REVIEW">En revisión</option>
                <option value="DELIVERED">Entregado</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Fecha límite
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-silk text-cyan-300 uppercase mb-1">
              URL del recurso / Drive / Demo (opcional)
            </label>
            <input
              type="url"
              value={assetUrl}
              onChange={(e) => setAssetUrl(e.target.value)}
              placeholder="https://..."
              className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-cyan-200 outline-none"
            />
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Notas operativas (opcional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detalles de grabación, formato o validación..."
              className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#26233b]">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="cyber-btn text-[11px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{editingId ? "Guardar cambios" : "Crear entregable"}</span>
            </button>
          </div>
        </form>
      </ClientModal>
    </div>
  );
};
