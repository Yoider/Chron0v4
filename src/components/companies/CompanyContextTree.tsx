"use client";

import React, { useMemo, useState } from "react";
import type {
  CompanyContextNode,
  ContextNodeSource,
  ContextNodeType,
} from "@/types";
import { sound } from "@/lib/audio";
import {
  Bot,
  CalendarClock,
  Check,
  GitBranch,
  MailCheck,
  MailOpen,
  Milestone,
  PhoneCall,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
  User,
  X,
} from "lucide-react";

interface CompanyContextTreeProps {
  companyId: string;
  companyName: string;
  nodes: CompanyContextNode[];
  onRefreshCompany: () => Promise<void>;
  onAskCopilot: (prompt: string) => void;
}

const NODE_TYPE_META: Record<
  ContextNodeType,
  { label: string; colorClass: string; icon: React.ReactNode }
> = {
  OVERVIEW: {
    label: "Contexto Base",
    colorClass: "border-purple-500/60 bg-purple-950/60 text-purple-200",
    icon: <GitBranch className="w-3 h-3" />,
  },
  NOTE: {
    label: "Nota",
    colorClass: "border-slate-500/60 bg-slate-900/70 text-slate-200",
    icon: <StickyNote className="w-3 h-3" />,
  },
  EMAIL_SENT: {
    label: "Email Enviado",
    colorClass: "border-emerald-500/60 bg-emerald-950/60 text-emerald-200",
    icon: <MailCheck className="w-3 h-3" />,
  },
  EMAIL_REPLY: {
    label: "Respuesta Email",
    colorClass: "border-cyan-500/60 bg-cyan-950/60 text-cyan-200",
    icon: <MailOpen className="w-3 h-3" />,
  },
  CALL: {
    label: "Llamada / WhatsApp",
    colorClass: "border-sky-500/60 bg-sky-950/60 text-sky-200",
    icon: <PhoneCall className="w-3 h-3" />,
  },
  MEETING: {
    label: "Reunión / Entrevista",
    colorClass: "border-pink-500/60 bg-pink-950/60 text-pink-200",
    icon: <CalendarClock className="w-3 h-3" />,
  },
  MILESTONE: {
    label: "Hito",
    colorClass: "border-amber-500/60 bg-amber-950/60 text-amber-200",
    icon: <Milestone className="w-3 h-3" />,
  },
  AI_SUMMARY: {
    label: "Síntesis IA",
    colorClass: "border-violet-400/70 bg-violet-950/70 text-violet-200",
    icon: <Sparkles className="w-3 h-3" />,
  },
};

function SourceBadge({ source }: { source: ContextNodeSource }) {
  if (source === "AI") {
    return (
      <span className="inline-flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 bg-violet-950/80 border border-violet-500/40 text-violet-200">
        <Bot className="w-2.5 h-2.5" />
        Chron_0V4
      </span>
    );
  }
  if (source === "SYSTEM") {
    return (
      <span className="inline-flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 bg-emerald-950/60 border border-emerald-500/40 text-emerald-200">
        AUTO
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 bg-slate-900 border border-slate-600/50 text-slate-300">
      <User className="w-2.5 h-2.5" />
      Yoider
    </span>
  );
}

function buildHierarchy(nodes: CompanyContextNode[]): CompanyContextNode[] {
  const cloned = nodes.map((n) => ({
    ...n,
    children: [] as CompanyContextNode[],
  }));
  const map = new Map<string, CompanyContextNode & { children: CompanyContextNode[] }>();
  for (const n of cloned) map.set(n.id, n);

  const roots: CompanyContextNode[] = [];
  for (const n of cloned) {
    if (n.parentId && n.parentId !== n.id && map.has(n.parentId)) {
      map.get(n.parentId)!.children.push(n);
    } else {
      roots.push(n);
    }
  }
  return roots;
}

function formatDateLocalInput(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const CompanyContextTree: React.FC<CompanyContextTreeProps> = ({
  companyId,
  companyName,
  nodes,
  onRefreshCompany,
  onAskCopilot,
}) => {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [parentId, setParentId] = useState<string>("");
  const [nodeType, setNodeType] = useState<ContextNodeType>("NOTE");
  const [occurredAt, setOccurredAt] = useState<string>(() =>
    formatDateLocalInput()
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const treeRoots = useMemo(() => buildHierarchy(nodes), [nodes]);

  const openAddNode = (targetParentId = "") => {
    sound.playClick();
    setParentId(targetParentId);
    setOccurredAt(formatDateLocalInput());
    setNodeType(targetParentId ? "MILESTONE" : "NOTE");
    setTitle("");
    setDescription("");
    setIsAddOpen(true);
  };

  const handleCreateNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;

    setSaving(true);
    try {
      const isoDate = occurredAt
        ? new Date(occurredAt).toISOString()
        : new Date().toISOString();

      const res = await fetch(`/api/companies/${companyId}/context`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentId: parentId || null,
          occurredAt: isoDate,
          nodeType,
          title: title.trim(),
          description: description.trim(),
          source: "USER",
        }),
      });
      if (res.ok) {
        sound.playHabitComplete();
        setIsAddOpen(false);
        await onRefreshCompany();
      }
    } catch (err) {
      console.error("Error adding context node:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNode = async (nodeId: string) => {
    sound.playDelete();
    try {
      await fetch(
        `/api/companies/${companyId}/context?nodeId=${encodeURIComponent(nodeId)}`,
        { method: "DELETE" }
      );
      await onRefreshCompany();
    } catch (err) {
      console.error("Error deleting context node:", err);
    }
  };

  const renderNodeBranch = (node: CompanyContextNode, depth: number) => {
    const meta = NODE_TYPE_META[node.nodeType] ?? NODE_TYPE_META.NOTE;
    const dateLabel = new Date(node.occurredAt).toLocaleString("es-ES", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    return (
      <div key={node.id} className="relative">
        <div
          className={`relative pl-6 pb-4 ${
            depth > 0 ? "ml-5 border-l-2 border-[#3b2f63]" : ""
          }`}
        >
          {/* Timeline anchor dot */}
          <span
            className={`absolute left-[-7px] top-3 w-3 h-3 border border-[#0c0c12] shadow-[0_0_8px_rgba(139,92,246,0.55)] ${
              depth === 0 ? "bg-[#8b5cf6]" : "bg-[#22d3ee]"
            }`}
          />

          <div className="notion-box p-3.5 space-y-2 hover:border-[#6d28d9]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`pixel-tag text-[9px] inline-flex items-center gap-1 ${meta.colorClass}`}>
                  {meta.icon}
                  <span>{meta.label}</span>
                </span>
                <SourceBadge source={node.source} />
                <span className="text-[10px] font-mono text-purple-300/65">
                  {dateLabel}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openAddNode(node.id)}
                  title="Ramificar un hito hijo desde este nodo"
                  className="text-[10px] font-mono px-2 py-0.5 bg-[#1b1730] hover:bg-[#2a234a] border border-[#3d3463] text-cyan-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <GitBranch className="w-3 h-3" />
                  <span>Ramificar</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteNode(node.id)}
                  title="Eliminar nodo"
                  className="p-1 text-purple-300/55 hover:text-rose-400 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <h4 className="font-chat text-sm font-semibold text-white">
              {node.title}
            </h4>
            <p className="font-chat text-xs text-purple-100/85 whitespace-pre-wrap leading-relaxed">
              {node.description}
            </p>
          </div>

          {node.children && node.children.length > 0 && (
            <div className="mt-3 space-y-1">
              {node.children.map((child) => renderNodeBranch(child, depth + 1))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-silk text-xs text-white uppercase tracking-wider">
            Árbol Temporal de Contexto ({nodes.length} nodos)
          </h3>
          <p className="text-[11px] font-chat text-purple-300/65 mt-0.5">
            Evolución cronológica y ramificada de lo que es {companyName} y cada paso realizado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onAskCopilot(
                `Analiza todo el contexto, contactos e historial de correos de ${companyName} y añade un nodo de síntesis (nodeType="AI_SUMMARY") en su Árbol Temporal usando addCompanyContextNode con el estado actual y siguiente paso recomendado.`
              );
            }}
            className="cyber-btn text-[11px] gap-1.5 border-violet-500/55 text-violet-200"
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-300" />
            <span>Sintetizar con Chron_0V4</span>
          </button>

          <button
            type="button"
            onClick={() => openAddNode("")}
            className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Añadir hito</span>
          </button>
        </div>
      </div>

      {isAddOpen && (
        <form
          onSubmit={handleCreateNode}
          className="notion-box-purple p-4 space-y-3 animate-fade-in"
        >
          <div className="flex items-center justify-between">
            <span className="font-silk text-[11px] text-purple-200 uppercase">
              {parentId
                ? "Nuevo nodo ramificado (hijo)"
                : "Nuevo nodo raíz en la línea temporal"}
            </span>
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="text-purple-300/70 hover:text-white p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Tipo de evento
              </label>
              <select
                value={nodeType}
                onChange={(e) => setNodeType(e.target.value as ContextNodeType)}
                className="w-full bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              >
                {Object.entries(NODE_TYPE_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Fecha y hora
              </label>
              <input
                type="datetime-local"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Nodo padre (opcional)
              </label>
              <select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="w-full bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              >
                <option value="">(Nodo principal / raíz)</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {new Date(n.occurredAt).toLocaleDateString("es-ES")} · {n.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Título del nodo *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Contacto inicial en InproInnova / Llamada con CTO"
              className="w-full bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Descripción del contexto *
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe qué pasó, acuerdos, stack técnico detectado o próximos pasos..."
              className="w-full bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none resize-y"
              required
            />
          </div>

          <div className="flex justify-end gap-2">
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
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? "Guardando..." : "Guardar en árbol"}</span>
            </button>
          </div>
        </form>
      )}

      {treeRoots.length === 0 ? (
        <div className="notion-box p-6 text-center space-y-2">
          <GitBranch className="w-6 h-6 text-purple-400/60 mx-auto" />
          <p className="font-chat text-xs text-purple-200/80">
            El Árbol Temporal todavía está vacío.
          </p>
        </div>
      ) : (
        <div className="border-l-2 border-[#2a2444] ml-2 space-y-2 pt-1">
          {treeRoots.map((rootNode) => renderNodeBranch(rootNode, 0))}
        </div>
      )}
    </div>
  );
};
