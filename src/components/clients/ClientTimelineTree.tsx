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
  Bot,
  GitBranch,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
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
  { label: string; colorClass: string }
> = {
  OVERVIEW: {
    label: "Base",
    colorClass: "border-purple-500/60 bg-purple-950/70 text-purple-200",
  },
  NOTE: {
    label: "Nota",
    colorClass: "border-slate-500/60 bg-slate-900/70 text-slate-200",
  },
  EMAIL_SENT: {
    label: "Enviado",
    colorClass: "border-emerald-500/60 bg-emerald-950/70 text-emerald-200",
  },
  EMAIL_REPLY: {
    label: "Respuesta",
    colorClass: "border-cyan-500/60 bg-cyan-950/70 text-cyan-200",
  },
  CALL: {
    label: "Llamada / WhatsApp",
    colorClass: "border-sky-500/60 bg-sky-950/70 text-sky-200",
  },
  MEETING: {
    label: "Visita / Reunión",
    colorClass: "border-amber-500/60 bg-amber-950/70 text-amber-200",
  },
  MILESTONE: {
    label: "Hito",
    colorClass: "border-fuchsia-500/60 bg-fuchsia-950/70 text-fuchsia-200",
  },
  AI_SUMMARY: {
    label: "Síntesis IA",
    colorClass: "border-violet-500/60 bg-violet-950/70 text-violet-200",
  },
};

const SOURCE_BADGE: Record<ContextNodeSource, string> = {
  USER: "TU",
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
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    return (
      <div key={node.id} className={depth > 0 ? "ml-6 mt-2 relative" : "relative"}>
        {depth > 0 && (
          <span
            aria-hidden="true"
            className="absolute -left-4 top-4 w-3 h-px bg-[#584496]"
          />
        )}

        <div className="bg-[#131220] border border-[#27233d] hover:border-[#4b3e78] rounded-md p-3.5 space-y-2 transition-colors">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`pixel-tag text-[9px] ${meta.colorClass}`}>
                {meta.label}
              </span>
              <span className="pixel-tag text-[8px] border-white/15 bg-white/5 text-purple-200/80">
                {SOURCE_BADGE[node.source]}
              </span>
              <span className="text-[10px] font-mono text-purple-300/70">
                {formattedDate}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openAddModal(node)}
                className="text-[10px] font-mono px-2 py-0.5 border border-[#3a335c] bg-[#161326] hover:border-[#8b5cf6] rounded-sm text-purple-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <GitBranch className="w-3 h-3" />
                <span>Ramificar</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteNode(node.id)}
                className="p-1 text-purple-300/60 hover:text-rose-400 cursor-pointer"
                title="Eliminar hito"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="font-chat text-xs font-semibold text-white">
            {node.title}
          </div>
          <p className="font-chat text-xs text-purple-100/85 whitespace-pre-wrap leading-relaxed">
            {node.description}
          </p>
        </div>

        {node.childBranches.length > 0 && (
          <div className="border-l border-[#392d63] ml-2 pl-1 space-y-2">
            {node.childBranches.map((child) =>
              renderNodeBranch(child, depth + 1)
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-silk text-xs text-white uppercase tracking-wider">
            Árbol Temporal del Cliente ({nodes.length})
          </h3>
          <p className="text-[11px] font-chat text-purple-300/70">
            Acuerdos, rodajes, entregas y evolución cronológica de {clientName}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onAskCopilot(
                `Sintetiza el estado actual de "${clientName}", sus entregables pendientes y próximos pasos clave en un nodo AI_SUMMARY del Árbol Temporal.`
              )
            }
            className="cyber-btn text-[11px] py-1 px-2.5 gap-1.5 border-emerald-500/55 text-emerald-200"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Sintetizar IA</span>
          </button>

          <button
            type="button"
            onClick={() => openAddModal()}
            className="cyber-btn cyber-btn-accent text-[11px] py-1 px-2.5 gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Añadir hito</span>
          </button>
        </div>
      </div>

      {treeRoots.length === 0 ? (
        <div className="bg-[#131220] border border-[#27233d] rounded-md p-6 text-center space-y-2.5">
          <Bot className="w-6 h-6 mx-auto text-emerald-400" />
          <p className="text-xs font-chat text-purple-300/70">
            Todavía no hay hitos en el Árbol Temporal de {clientName}.
          </p>
          <button
            type="button"
            onClick={() => openAddModal()}
            className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Añadir primer hito</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5 pl-2 border-l border-[#2c2547]">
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
