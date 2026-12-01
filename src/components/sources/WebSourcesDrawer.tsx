"use client";

import React, { useMemo, useState } from "react";
import type { AgentId, SourceRelationType, WebSource } from "@/types";
import { AgentBadge } from "@/components/agents/AgentBadge";
import { sound } from "@/lib/audio";
import {
  BookmarkPlus,
  Building2,
  ExternalLink,
  Globe,
  Link2,
  MessageSquare,
  Plus,
  Search,
  Trash2,
  Unlink,
  X,
} from "lucide-react";

interface WebSourcesDrawerProps {
  sources: WebSource[];
  companyFilterId?: string | null;
  companyFilterName?: string | null;
  clientFilterId?: string | null;
  clientFilterName?: string | null;
  onClose: () => void;
  onOpenAgentProfile?: (agentId: AgentId) => void;
  onSaveSource: (input: {
    url: string;
    title?: string;
    summary?: string;
    tags?: string;
    companyId?: string | null;
    clientId?: string | null;
  }) => Promise<WebSource | null>;
  onDeleteSource: (sourceId: string) => Promise<void>;
  onCreateRelation: (input: {
    fromSourceId: string;
    toSourceId: string;
    relationType: SourceRelationType;
    note?: string;
  }) => Promise<void>;
  onDeleteRelation: (relationId: string) => Promise<void>;
}

const RELATION_LABELS: Record<SourceRelationType, string> = {
  RELATED: "Relacionada",
  SUPPORTS: "Respalda",
  EXTENDS: "Amplía",
  CONTRADICTS: "Contrasta",
  COMPETITOR: "Competidor",
  REFERENCE: "Referencia",
};

export const WebSourcesDrawer: React.FC<WebSourcesDrawerProps> = ({
  sources,
  companyFilterId,
  companyFilterName,
  clientFilterId,
  clientFilterName,
  onClose,
  onOpenAgentProfile,
  onSaveSource,
  onDeleteSource,
  onCreateRelation,
  onDeleteRelation,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyScopedEntity, setOnlyScopedEntity] = useState(
    Boolean(companyFilterId || clientFilterId)
  );
  const [isAddOpen, setIsAddOpen] = useState(false);

  const [newUrl, setNewUrl] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newTags, setNewTags] = useState("");
  const [newSummary, setNewSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [linkingFromId, setLinkingFromId] = useState<string | null>(null);
  const [linkToId, setLinkToId] = useState<string>("");
  const [linkType, setLinkType] = useState<SourceRelationType>("SUPPORTS");
  const [linkNote, setLinkNote] = useState("");

  const filteredSources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sources.filter((s) => {
      if (onlyScopedEntity && companyFilterId && s.companyId !== companyFilterId) {
        return false;
      }
      if (onlyScopedEntity && clientFilterId && s.clientId !== clientFilterId) {
        return false;
      }
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.url.toLowerCase().includes(q) ||
        s.domain.toLowerCase().includes(q) ||
        (s.tags ?? "").toLowerCase().includes(q) ||
        (s.summary ?? "").toLowerCase().includes(q) ||
        (s.company?.name ?? "").toLowerCase().includes(q) ||
        (s.client?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [sources, searchQuery, onlyScopedEntity, companyFilterId, clientFilterId]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUrl.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const saved = await onSaveSource({
        url: newUrl.trim(),
        title: newTitle.trim() || undefined,
        tags: newTags.trim() || undefined,
        summary: newSummary.trim() || undefined,
        companyId: companyFilterId ?? null,
        clientId: clientFilterId ?? null,
      });
      if (!saved) {
        setErrorMsg("No se pudo guardar la fuente (revisa que la URL sea válida).");
        return;
      }
      sound.playHabitComplete();
      setNewUrl("");
      setNewTitle("");
      setNewTags("");
      setNewSummary("");
      setIsAddOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleLinkSubmit = async (fromId: string) => {
    if (!linkToId || linkToId === fromId) return;
    sound.playClick();
    await onCreateRelation({
      fromSourceId: fromId,
      toSourceId: linkToId,
      relationType: linkType,
      note: linkNote.trim() || undefined,
    });
    setLinkingFromId(null);
    setLinkToId("");
    setLinkNote("");
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex justify-end animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Biblioteca de Fuentes Web"
    >
      <div className="flex-1" onClick={onClose} aria-hidden="true" />

      <aside className="w-full max-w-xl h-full bg-[#100f1b] border-l border-[#342b57] flex flex-col shadow-[-8px_0_30px_rgba(0,0,0,0.65)]">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-[#252239] bg-[#141224] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="w-4 h-4 text-cyan-400 flex-shrink-0" />
            <div className="min-w-0">
              <h2 className="font-silk text-xs text-white tracking-wider truncate">
                FUENTES WEB RELACIONADAS ({sources.length})
              </h2>
              <div className="flex items-center gap-2 flex-wrap mt-0.5">
                <p className="text-[10px] font-mono text-purple-300/65 truncate">
                  {companyFilterName
                    ? `Empresa: ${companyFilterName}`
                    : clientFilterName
                    ? `Cliente: ${clientFilterName}`
                    : "Conocimiento web cruzado entre chats, empresas y clientes"}
                </p>
                <AgentBadge
                  agentId="CHRON-INTEL"
                  onClick={onOpenAgentProfile}
                  size="xs"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setIsAddOpen((v) => !v);
              }}
              className="cyber-btn cyber-btn-accent text-[10px] py-1 px-2.5 gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>Guardar URL</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-purple-300/75 hover:text-white cursor-pointer"
              aria-label="Cerrar biblioteca de fuentes"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="px-4 py-2.5 border-b border-[#211e33] bg-[#0e0d18] space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-purple-400/70 absolute left-2.5 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por título, dominio, etiqueta o resumen..."
              className="w-full bg-[#151324] border border-[#2d2947] focus:border-cyan-400 pl-8 pr-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />
          </div>

          {(companyFilterId || clientFilterId) && (
            <label className="inline-flex items-center gap-2 text-[11px] font-chat text-purple-200 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyScopedEntity}
                onChange={(e) => setOnlyScopedEntity(e.target.checked)}
                className="accent-[#06b6d4]"
              />
              <span>
                Solo fuentes vinculadas a{" "}
                {companyFilterName || clientFilterName || "este registro"}
              </span>
            </label>
          )}
        </div>

        {/* Manual Save URL Form */}
        {isAddOpen && (
          <form
            onSubmit={handleAddSubmit}
            className="p-4 border-b border-[#342b57] bg-[#161326] space-y-2.5"
          >
            {errorMsg && (
              <div className="text-[11px] bg-rose-950/60 border border-rose-500/50 text-rose-200 px-2.5 py-1.5">
                {errorMsg}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://ejemplo.com/articulo"
                className="bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              />
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Título corto de la fuente"
                className="bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="Etiquetas (ej. nextjs, inpro, ofertas)"
                className="bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              />
              <input
                type="text"
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                placeholder="Resumen o nota rápida"
                className="bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="cyber-btn text-[10px] py-1 px-2.5"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="cyber-btn cyber-btn-accent text-[10px] py-1 px-3 gap-1"
              >
                <BookmarkPlus className="w-3 h-3" />
                <span>{saving ? "Guardando..." : "Guardar fuente"}</span>
              </button>
            </div>
          </form>
        )}

        {/* Saved Sources List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredSources.length === 0 ? (
            <div className="notion-box p-6 text-center space-y-2">
              <Globe className="w-6 h-6 text-cyan-400/60 mx-auto" />
              <p className="text-xs font-chat text-purple-200/80">
                No hay fuentes web guardadas que coincidan.
              </p>
              <p className="text-[11px] font-chat text-purple-300/60">
                Activa el interruptor <strong>Web</strong> en un chat o guarda URLs aquí para relacionarlas entre conversaciones y empresas.
              </p>
            </div>
          ) : (
            filteredSources.map((src) => {
              const otherSources = sources.filter((o) => o.id !== src.id);
              const allRelations = [
                ...(src.outgoingLinks ?? []).map((rel) => ({
                  id: rel.id,
                  type: rel.relationType,
                  targetTitle: rel.toSource?.title || rel.toSourceId,
                  direction: "→",
                  note: rel.note,
                })),
                ...(src.incomingLinks ?? []).map((rel) => ({
                  id: rel.id,
                  type: rel.relationType,
                  targetTitle: rel.fromSource?.title || rel.fromSourceId,
                  direction: "←",
                  note: rel.note,
                })),
              ];

              return (
                <div key={src.id} className="notion-box p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-chat text-xs font-semibold text-white hover:text-cyan-300 inline-flex items-center gap-1.5"
                      >
                        <span className="truncate">{src.title}</span>
                        <ExternalLink className="w-3 h-3 flex-shrink-0 text-cyan-400" />
                      </a>
                      <div className="text-[10px] font-mono text-cyan-300/80 truncate">
                        {src.domain}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 flex-shrink-0">
                      {otherSources.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            sound.playClick();
                            setLinkingFromId(
                              linkingFromId === src.id ? null : src.id
                            );
                            setLinkToId(otherSources[0]?.id ?? "");
                          }}
                          className="text-[10px] font-mono px-2 py-0.5 bg-[#161428] hover:bg-[#221d3d] border border-[#322b54] text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                          title="Relacionar con otra fuente guardada"
                        >
                          <Link2 className="w-3 h-3" />
                          <span>Relacionar</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          sound.playDelete();
                          void onDeleteSource(src.id);
                        }}
                        className="p-1 text-purple-300/60 hover:text-rose-400 cursor-pointer"
                        title="Eliminar fuente"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {src.summary && (
                    <p className="text-[11px] font-chat text-purple-100/85 leading-relaxed">
                      {src.summary}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                    {src.company && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-purple-950/70 border border-purple-500/45 text-purple-200">
                        <Building2 className="w-2.5 h-2.5" />
                        <span>{src.company.name}</span>
                      </span>
                    )}
                    {src.session && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#171528] border border-[#2f2a4c] text-purple-300/80">
                        <MessageSquare className="w-2.5 h-2.5" />
                        <span className="truncate max-w-[140px]">
                          {src.session.title}
                        </span>
                      </span>
                    )}
                    {src.tags &&
                      src.tags
                        .split(",")
                        .map((t) => t.trim())
                        .filter(Boolean)
                        .map((tag) => (
                          <span
                            key={tag}
                            className="px-1.5 py-0.5 bg-cyan-950/50 border border-cyan-500/35 text-cyan-200"
                          >
                            #{tag}
                          </span>
                        ))}
                  </div>

                  {/* Relations list */}
                  {allRelations.length > 0 && (
                    <div className="pt-2 border-t border-[#252239] space-y-1">
                      <div className="text-[9px] font-silk text-purple-300/70 uppercase">
                        Fuentes conectadas
                      </div>
                      {allRelations.map((rel) => (
                        <div
                          key={rel.id}
                          className="flex items-center justify-between gap-2 text-[11px] font-chat bg-[#0c0b14] border border-[#231f3a] px-2 py-1"
                        >
                          <div className="min-w-0 truncate">
                            <span className="text-cyan-300 font-mono mr-1.5">
                              {rel.direction} {RELATION_LABELS[rel.type]}
                            </span>
                            <span className="text-purple-100">
                              {rel.targetTitle}
                            </span>
                            {rel.note && (
                              <span className="text-purple-300/65 ml-1.5">
                                ({rel.note})
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void onDeleteRelation(rel.id)}
                            className="text-purple-300/55 hover:text-rose-400 cursor-pointer flex-shrink-0"
                            title="Quitar relación"
                          >
                            <Unlink className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Inline Link Builder */}
                  {linkingFromId === src.id && otherSources.length > 0 && (
                    <div className="p-2.5 bg-[#151326] border border-cyan-500/45 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={linkType}
                          onChange={(e) =>
                            setLinkType(e.target.value as SourceRelationType)
                          }
                          className="bg-[#0d0c16] border border-[#2f2b48] px-2 py-1 text-[11px] font-mono text-white outline-none"
                        >
                          {Object.entries(RELATION_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl} ({k})
                            </option>
                          ))}
                        </select>
                        <select
                          value={linkToId}
                          onChange={(e) => setLinkToId(e.target.value)}
                          className="bg-[#0d0c16] border border-[#2f2b48] px-2 py-1 text-[11px] font-chat text-white outline-none"
                        >
                          {otherSources.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.title} ({o.domain})
                            </option>
                          ))}
                        </select>
                      </div>
                      <input
                        type="text"
                        value={linkNote}
                        onChange={(e) => setLinkNote(e.target.value)}
                        placeholder="Nota opcional sobre la relación..."
                        className="w-full bg-[#0d0c16] border border-[#2f2b48] px-2 py-1 text-[11px] font-chat text-white outline-none"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setLinkingFromId(null)}
                          className="cyber-btn text-[10px] py-0.5 px-2"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLinkSubmit(src.id)}
                          className="cyber-btn cyber-btn-accent text-[10px] py-0.5 px-2.5"
                        >
                          Conectar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
