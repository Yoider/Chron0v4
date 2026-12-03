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
  Loader2,
  Pencil,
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
    const barColor =
      item.status === "DELIVERED"
        ? "bg-[#10b981] opacity-80"
        : item.status === "REVIEW"
          ? "bg-[#4cd7f6]"
          : item.status === "IN_PROGRESS"
            ? "bg-[#f59e0b]"
            : "bg-[#958ea0]";
    return (
      <div
        key={item.id}
        className="relative overflow-hidden bg-[#211e27] hover:bg-[#2c2832] rounded-[4px] pl-5 pr-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3 transition-colors"
      >
        <div className={`absolute left-0 top-0 bottom-0 w-1 ${barColor}`} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-1.5 py-0.5 rounded-[2px] stitch-label-micro uppercase bg-[#d0bcff]/15 text-[#d0bcff]">
              {CATEGORY_LABELS[item.category]}
            </span>
            <span
              className={`stitch-body-md font-medium ${
                item.status === "DELIVERED"
                  ? "line-through text-[#10b981]/80"
                  : "text-[#e7e0ed]"
              }`}
            >
              {item.title}
            </span>
            {item.assetUrl && (
              <a
                href={item.assetUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 stitch-data-mono text-[#4cd7f6] hover:underline"
              >
                <span>Recurso</span>
                <span className="material-symbols-outlined text-[14px]">
                  open_in_new
                </span>
              </a>
            )}
          </div>
          {(item.dueDate || item.notes) && (
            <div className="stitch-body-sm text-[#cbc3d7]">
              {item.dueDate ? (
                <span className="stitch-data-mono">
                  Vence: {new Date(item.dueDate).toLocaleDateString("es-ES")}
                </span>
              ) : null}
              {item.dueDate && item.notes ? " · " : ""}
              {item.notes || ""}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <select
            aria-label={`Estado de ${item.title}`}
            value={item.status}
            onChange={(e) =>
              void handleSetStatus(item, e.target.value as DeliverableStatus)
            }
            className={`rounded-[2px] px-2.5 py-1 stitch-label-micro uppercase outline-none cursor-pointer ${meta.cls}`}
          >
            <option value="TODO" className="bg-[#211e27] text-[#e7e0ed]">
              Pendiente
            </option>
            <option value="IN_PROGRESS" className="bg-[#211e27] text-[#e7e0ed]">
              En curso
            </option>
            <option value="REVIEW" className="bg-[#211e27] text-[#e7e0ed]">
              En revisión
            </option>
            <option value="DELIVERED" className="bg-[#211e27] text-[#e7e0ed]">
              Entregado
            </option>
          </select>

          <ClientDropdownMenu
            widthClass="w-44"
            renderTrigger={({ toggle }) => (
              <button
                type="button"
                onClick={toggle}
                aria-label={`Opciones de ${item.title}`}
                className="w-8 h-8 rounded-[2px] bg-[#2c2832] hover:bg-[#3b3742] text-[#cbc3d7] hover:text-[#e7e0ed] flex items-center justify-center cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">
                  more_horiz
                </span>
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
    <div className="flex flex-col gap-6">
      {/* Stitch Top Sub-tab Switcher & Media Counter Pill */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center p-1 rounded-[4px] bg-[#0f0d15] shadow-[2px_2px_0px_#06060a]">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setViewMode("board");
            }}
            className={`px-4 py-2 rounded-[2px] stitch-headline-sm uppercase transition-all cursor-pointer ${
              viewMode === "board"
                ? "bg-[#4cd7f6]/15 text-[#4cd7f6] shadow-[2px_2px_0px_#06060a]"
                : "text-[#cbc3d7] hover:text-[#e7e0ed]"
            }`}
          >
            Tablero Mensual ({blocks.length})
          </button>
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setViewMode("checklist");
            }}
            className={`px-4 py-2 rounded-[2px] stitch-headline-sm uppercase transition-all cursor-pointer ${
              viewMode === "checklist"
                ? "bg-[#4cd7f6]/15 text-[#4cd7f6] shadow-[2px_2px_0px_#06060a]"
                : "text-[#cbc3d7] hover:text-[#e7e0ed]"
            }`}
          >
            Checklist ({deliveredItems.length}/{deliverables.length})
          </button>
        </div>

        <div className="flex items-center gap-2 px-4 py-2 rounded-[4px] bg-[#211e27] shadow-[2px_2px_0px_#06060a]">
          {viewMode === "board" ? (
            <>
              <span className="stitch-data-mono text-[#e7e0ed]">
                📷 {mediaSummary.photos} fotos
              </span>
              <span className="text-[#cbc3d7]">·</span>
              <span className="stitch-data-mono text-[#4cd7f6]">
                🎬 {mediaSummary.videos} vídeos
              </span>
            </>
          ) : (
            <span className="stitch-data-mono text-[#10b981]">
              {pct}% completado
            </span>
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
          {/* Stitch Checklist Header & Progress */}
          <div className="bg-[#1d1a23] rounded-[8px] p-5 space-y-3 shadow-[3px_3px_0px_#08080d]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[20px] text-[#4cd7f6] ms-fill">
                  check_circle
                </span>
                <span className="stitch-headline-sm text-[#e7e0ed] uppercase">
                  Entregables ({deliveredItems.length}/{deliverables.length})
                </span>
                <span className="stitch-data-mono text-[#10b981]">{pct}%</span>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-[2px] bg-[#0f0d15] p-0.5 stitch-data-mono">
                  <button
                    type="button"
                    onClick={() => setFilterMode("all")}
                    className={`px-2.5 py-1 rounded-[2px] cursor-pointer transition-colors ${
                      filterMode === "all"
                        ? "bg-[#2c2832] text-[#e7e0ed]"
                        : "text-[#cbc3d7] hover:text-[#e7e0ed]"
                    }`}
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode("active")}
                    className={`px-2.5 py-1 rounded-[2px] cursor-pointer transition-colors ${
                      filterMode === "active"
                        ? "bg-[#2c2832] text-[#e7e0ed]"
                        : "text-[#cbc3d7] hover:text-[#e7e0ed]"
                    }`}
                  >
                    Activos ({activeItems.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={openCreateModal}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-[2px] bg-[#a078ff] hover:bg-[#d0bcff] text-[#340080] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    add
                  </span>
                  <span>Entregable</span>
                </button>
              </div>
            </div>

            <div className="w-full h-1.5 bg-[#37333d] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#4cd7f6] to-[#10b981] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {/* Active Deliverables List */}
          {deliverables.length === 0 ? (
            <div className="bg-[#211e27] rounded-[8px] p-8 text-center space-y-3 shadow-md">
              <p className="stitch-body-sm text-[#cbc3d7]">
                No hay entregables registrados todavía para este cliente.
              </p>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#a078ff] hover:bg-[#d0bcff] text-[#340080] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">
                  add
                </span>
                <span>Crear primer entregable</span>
              </button>
            </div>
          ) : activeItems.length === 0 ? (
            <div className="bg-[#211e27] rounded-[8px] p-5 text-center stitch-body-sm text-[#10b981] shadow-md">
              ¡Todo al día! No quedan entregables pendientes.
            </div>
          ) : (
            <div className="space-y-2.5">{activeItems.map(renderRow)}</div>
          )}

          {/* Collapsed Delivered Items */}
          {filterMode === "all" && deliveredItems.length > 0 && (
            <ClientCollapsible
              title="Entregados / Completados"
              count={deliveredItems.length}
            >
              <div className="space-y-2.5">{deliveredItems.map(renderRow)}</div>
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
