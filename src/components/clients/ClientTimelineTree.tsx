"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  ClientTimelineNode,
  ContextNodeSource,
  ContextNodeType,
} from "@/types";
import { ClientModal } from "./ClientUiPrimitives";
import { sound } from "@/lib/audio";
import {
  Loader2,
  Save,
} from "lucide-react";

interface ClientTimelineTreeProps {
  clientId: string;
  clientName: string;
  nodes: ClientTimelineNode[];
  createTriggerSeq?: number;
  onCreateTriggerConsumed?: () => void;
  onRefreshClient: () => Promise<void>;
  onAskCopilot: (prompt: string) => void;
}

const NODE_TYPE_META: Record<
  ContextNodeType,
  { label: string; colorClass: string; boxCls: string; icon: string }
> = {
  OVERVIEW: {
    label: "Base",
    colorClass: "bg-[#a078ff]/30 text-[#d0bcff]",
    boxCls: "bg-[#a078ff] text-[#340080]",
    icon: "database",
  },
  NOTE: {
    label: "Nota",
    colorClass: "bg-[#2c2832] text-[#cbc3d7]",
    boxCls: "bg-[#2c2832] text-[#d0bcff]",
    icon: "sticky_note_2",
  },
  EMAIL_SENT: {
    label: "Enviado",
    colorClass: "bg-[#10b981]/20 text-[#10b981]",
    boxCls: "bg-[#10b981] text-[#003640]",
    icon: "mail",
  },
  EMAIL_REPLY: {
    label: "Respuesta",
    colorClass: "bg-[#4cd7f6]/20 text-[#4cd7f6]",
    boxCls: "bg-[#4cd7f6] text-[#003640]",
    icon: "mark_email_read",
  },
  CALL: {
    label: "Llamada / WhatsApp",
    colorClass: "bg-[#4cd7f6]/20 text-[#4cd7f6]",
    boxCls: "bg-[#4cd7f6] text-[#003640]",
    icon: "chat",
  },
  MEETING: {
    label: "Visita / Reunión",
    colorClass: "bg-[#f59e0b]/20 text-[#f59e0b]",
    boxCls: "bg-[#f59e0b] text-[#482900]",
    icon: "videocam",
  },
  MILESTONE: {
    label: "Hito",
    colorClass: "bg-[#10b981] text-[#003640]",
    boxCls: "bg-[#10b981] text-[#003640]",
    icon: "flag",
  },
  AI_SUMMARY: {
    label: "Síntesis IA",
    colorClass: "bg-[#d0bcff]/20 text-[#d0bcff]",
    boxCls: "bg-[#d0bcff] text-[#3c0091]",
    icon: "psychology",
  },
};

const SOURCE_BADGE: Record<ContextNodeSource, string> = {
  USER: "TÚ",
  AI: "CHRON-BIZ",
  SYSTEM: "AUTO",
};

interface TreeRenderNode extends ClientTimelineNode {
  childBranches: TreeRenderNode[];
}

export const ClientTimelineTree: React.FC<ClientTimelineTreeProps> = ({
  clientId,
  clientName,
  nodes,
  createTriggerSeq = 0,
  onCreateTriggerConsumed,
  onRefreshClient,
  onAskCopilot,
}) => {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [parentId, setParentId] = useState<string | null>(null);
  const [parentTitle, setParentTitle] = useState<string | null>(null);
  const [nodeType, setNodeType] = useState<ContextNodeType>("NOTE");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const lastSeqRef = useRef(0);

  const treeRoots = useMemo(() => {
    const map = new Map<string, TreeRenderNode>();
    for (const n of nodes) {
      map.set(n.id, { ...n, childBranches: [] });
    }
    const roots: TreeRenderNode[] = [];
    for (const item of map.values()) {
      if (item.parentId && map.has(item.parentId)) {
        map.get(item.parentId)!.childBranches.push(item);
      } else {
        roots.push(item);
      }
    }
    const sortDesc = (a: TreeRenderNode, b: TreeRenderNode) =>
      new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime();
    roots.sort(sortDesc);
    for (const item of map.values()) {
      item.childBranches.sort(
        (a, b) =>
          new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
      );
    }
    return roots;
  }, [nodes]);

  const openAddModal = (branchFrom?: ClientTimelineNode) => {
    sound.playClick();
    setParentId(branchFrom?.id ?? null);
    setParentTitle(branchFrom?.title ?? null);
    setNodeType("NOTE");
    setTitle("");
    setDescription("");
    setIsAddOpen(true);
  };

  useEffect(() => {
    if (!createTriggerSeq || createTriggerSeq === lastSeqRef.current) return;
    lastSeqRef.current = createTriggerSeq;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setParentId(null);
      setParentTitle(null);
      setNodeType("NOTE");
      setTitle("");
      setDescription("");
      setIsAddOpen(true);
      onCreateTriggerConsumed?.();
    });
    return () => {
      active = false;
    };
  }, [createTriggerSeq, onCreateTriggerConsumed]);

  const handleSaveNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim() || saving) return;
    sound.playClick();
    setSaving(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/context`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentId,
          nodeType,
          title: title.trim(),
          description: description.trim(),
          source: "USER",
        }),
      });
      if (res.ok) {
        sound.playHabitComplete();
        setIsAddOpen(false);
        await onRefreshClient();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNode = async (nodeId: string) => {
    if (!window.confirm("¿Eliminar este hito del Árbol Temporal?")) return;
    sound.playDelete();
    await fetch(
      `/api/clients/${clientId}/context?nodeId=${encodeURIComponent(nodeId)}`,
      { method: "DELETE" }
    );
    await onRefreshClient();
  };

  const renderNodeBranch = (node: TreeRenderNode, depth = 0) => {
    const meta = NODE_TYPE_META[node.nodeType] ?? NODE_TYPE_META.NOTE;
    const formattedDate = new Date(node.occurredAt).toLocaleString("es-ES", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).toUpperCase();

    const sourceCls =
      node.source === "AI"
        ? "bg-[#a078ff] text-[#340080]"
        : node.source === "SYSTEM"
          ? "bg-[#2c2832] text-[#cbc3d7]"
          : "bg-[#2c2832] text-[#e7e0ed]";

    if (depth > 0) {
      return (
        <div key={node.id} className="relative pl-8 mt-2">
          {/* L-shaped Connector */}
          <div className="absolute left-3 -top-2 w-0.5 h-8 bg-[#494454]/60" />
          <div className="absolute left-3 top-6 w-5 h-0.5 bg-[#494454]/60" />

          <div className="rounded-[4px] bg-[#1d1a23] p-3 shadow-sm flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <span
                  className={`w-6 h-6 rounded-[2px] flex items-center justify-center shrink-0 ${meta.boxCls}`}
                >
                  <span className="material-symbols-outlined text-[14px]">
                    {meta.icon}
                  </span>
                </span>
                <span
                  className={`stitch-label-micro uppercase px-1.5 py-0.5 rounded-[2px] shrink-0 ${meta.colorClass}`}
                >
                  {meta.label}
                </span>
                <span className="stitch-body-md font-medium text-[#e7e0ed] truncate">
                  {node.title}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="stitch-data-mono text-[#cbc3d7]">
                  {formattedDate}
                </span>
                <button
                  type="button"
                  onClick={() => openAddModal(node)}
                  title="Ramificar este hito"
                  className="p-1 rounded-[2px] text-[#cbc3d7] hover:text-[#d0bcff] hover:bg-[#2c2832] cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    call_split
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteNode(node.id)}
                  title="Eliminar hito"
                  className="p-1 rounded-[2px] text-[#cbc3d7]/70 hover:text-[#f43f5e] cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    delete
                  </span>
                </button>
              </div>
            </div>

            {node.description && (
              <p className="stitch-body-sm text-[#cbc3d7] whitespace-pre-wrap pl-8">
                {node.description}
              </p>
            )}
          </div>

          {node.childBranches.length > 0 && (
            <div className="space-y-2">
              {node.childBranches.map((child) =>
                renderNodeBranch(child, depth + 1)
              )}
            </div>
          )}
        </div>
      );
    }

    const isAi = node.nodeType === "AI_SUMMARY";
    const isBase = node.nodeType === "OVERVIEW";

    return (
      <div key={node.id} className="relative flex flex-col">
        {/* Square Icon Badge on Continuous Rail */}
        <div
          className={`absolute -left-12 top-1 w-10 h-10 rounded-[4px] flex items-center justify-center shadow-[2px_2px_0px_#06060a] z-10 ${meta.boxCls}`}
        >
          <span className="material-symbols-outlined text-[20px] ms-fill">
            {meta.icon}
          </span>
        </div>

        {/* Main Timeline Card */}
        <div
          className={`relative overflow-hidden rounded-[4px] p-4 shadow-md ${
            isAi
              ? "bg-[#211e27] bg-gradient-to-br from-[#d0bcff]/10 via-transparent to-transparent"
              : isBase
                ? "bg-[#1d1a23] shadow-sm"
                : "bg-[#211e27]"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`stitch-label-micro uppercase px-2 py-0.5 rounded-[2px] ${meta.colorClass}`}
              >
                {meta.label}
              </span>
              <span
                className={`stitch-label-micro uppercase px-2 py-0.5 rounded-[2px] ${sourceCls}`}
              >
                {SOURCE_BADGE[node.source]}
              </span>
              <span className="stitch-data-mono text-[#cbc3d7]">
                {formattedDate}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openAddModal(node)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-[#2c2832] text-[#d0bcff] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] hover:bg-[#d0bcff] hover:text-[#3c0091] transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[14px]">
                  call_split
                </span>
                <span>Ramificar</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteNode(node.id)}
                className="w-7 h-7 rounded-[2px] flex items-center justify-center text-[#cbc3d7]/70 hover:text-[#f43f5e] hover:bg-[#2c2832] cursor-pointer transition-colors"
                title="Eliminar hito"
              >
                <span className="material-symbols-outlined text-[16px]">
                  delete
                </span>
              </button>
            </div>
          </div>

          <h3 className="stitch-headline-sm text-[#e7e0ed] mb-1">
            {node.title}
          </h3>
          <p
            className={`${
              isBase ? "stitch-body-sm" : "stitch-body-md"
            } text-[#cbc3d7] whitespace-pre-wrap leading-relaxed`}
          >
            {node.description}
          </p>
        </div>

        {node.childBranches.length > 0 && (
          <div className="flex flex-col gap-2">
            {node.childBranches.map((child) =>
              renderNodeBranch(child, depth + 1)
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col">
      {/* Stitch Section Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="stitch-label-micro uppercase px-1.5 py-0.5 rounded-[2px] bg-[#2c2832] text-[#d0bcff]">
              SEC_04 // TIMELINE
            </span>
            <span className="stitch-data-mono text-[#cbc3d7]">SYNC: OK</span>
          </div>
          <h2 className="stitch-headline-md uppercase text-[#e7e0ed] tracking-wide">
            ÁRBOL TEMPORAL DEL CLIENTE ({nodes.length})
          </h2>
          <p className="stitch-body-sm text-[#cbc3d7]">
            Acuerdos, rodajes, entregas y evolución cronológica de {clientName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              onAskCopilot(
                `Sintetiza el estado actual de "${clientName}", sus entregables pendientes y próximos pasos clave en un nodo AI_SUMMARY del Árbol Temporal.`
              )
            }
            className="flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#10b981] text-[#003640] stitch-headline-sm uppercase shadow-[3px_3px_0px_#06060a] hover:opacity-90 transition-opacity cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px] ms-fill">
              auto_awesome
            </span>
            <span>Sintetizar IA</span>
          </button>

          <button
            type="button"
            onClick={() => openAddModal()}
            className="flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#a078ff] text-[#340080] stitch-headline-sm uppercase shadow-[3px_3px_0px_#06060a] hover:bg-[#d0bcff] hover:text-[#3c0091] transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            <span>+ Añadir hito</span>
          </button>
        </div>
      </div>

      {treeRoots.length === 0 ? (
        <div className="bg-[#211e27] rounded-[8px] p-10 text-center space-y-4 shadow-md">
          <div className="w-12 h-12 rounded-[8px] bg-[#10b981]/15 text-[#10b981] flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-[26px] ms-fill">
              account_tree
            </span>
          </div>
          <p className="stitch-body-sm text-[#cbc3d7]">
            Todavía no hay hitos en el Árbol Temporal de {clientName}.
          </p>
          <button
            type="button"
            onClick={() => openAddModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#a078ff] hover:bg-[#d0bcff] text-[#340080] stitch-headline-sm uppercase shadow-[3px_3px_0px_#06060a] transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            <span>+ Añadir primer hito</span>
          </button>
        </div>
      ) : (
        <div className="relative pl-12 flex flex-col gap-6 pb-8">
          {/* Continuous Vertical Rail */}
          <div className="absolute left-5 top-4 bottom-8 w-0.5 bg-[#494454]/40" />
          {treeRoots.map((root) => renderNodeBranch(root, 0))}
        </div>
      )}

      {/* Modal for Add / Branch Node */}
      <ClientModal
        open={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title={
          parentTitle
            ? "Ramificar hito en Árbol Temporal"
            : "Nuevo hito en Árbol Temporal"
        }
        subtitle={
          parentTitle
            ? `Derivado de: "${parentTitle}"`
            : `Línea cronológica de ${clientName}`
        }
        size="md"
      >
        <form onSubmit={handleSaveNode} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Tipo de nodo
              </label>
              <select
                value={nodeType}
                onChange={(e) => setNodeType(e.target.value as ContextNodeType)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              >
                <option value="NOTE">Nota</option>
                <option value="MEETING">Visita / Reunión</option>
                <option value="CALL">Llamada / WhatsApp</option>
                <option value="MILESTONE">Hito</option>
                <option value="OVERVIEW">Contexto Base</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Título corto *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Visita de rodaje y validación con Alejandra"
                className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Detalle / Acuerdos *
            </label>
            <textarea
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe qué se habló, qué entregamos o cuál es el siguiente paso..."
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#26233b]">
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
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
              <span>Guardar nodo</span>
            </button>
          </div>
        </form>
      </ClientModal>
    </div>
  );
};
