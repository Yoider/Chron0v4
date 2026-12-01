"use client";

import React, { useState } from "react";
import type { MemoryCategory, MemoryFact } from "@/types";
import { MEMORY_CATEGORY_LABELS } from "@/lib/networking/formatters";
import { sound } from "@/lib/audio";
import { Brain, Plus, Trash2, X } from "lucide-react";

interface MemoryDrawerProps {
  facts: MemoryFact[];
  onClose: () => void;
  onAddFact: (input: {
    category: MemoryCategory;
    title: string;
    content: string;
    importance: number;
  }) => Promise<void>;
  onDeleteFact: (id: string) => Promise<void>;
}

const ALL_CATEGORIES: MemoryCategory[] = [
  "PROFILE",
  "PROJECT",
  "CONTACT",
  "EVENT",
  "STRATEGY",
  "GOAL",
  "PREFERENCE",
];

export const MemoryDrawer: React.FC<MemoryDrawerProps> = ({
  facts,
  onClose,
  onAddFact,
  onDeleteFact,
}) => {
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [category, setCategory] = useState<MemoryCategory>("STRATEGY");
  const [title, setTitle] = useState<string>("");
  const [content, setContent] = useState<string>("");
  const [importance, setImportance] = useState<number>(8);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSaveFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setErrorMsg("Título y contenido son obligatorios.");
      return;
    }
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onAddFact({
        category,
        title: title.trim(),
        content: content.trim(),
        importance,
      });
      sound.playHabitComplete();
      setTitle("");
      setContent("");
      setShowAddForm(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error guardando recuerdo"
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="notion-box max-w-2xl w-full bg-[#12101e] border border-[#593d8e] shadow-[0_0_35px_rgba(124,58,237,0.35)] flex flex-col max-h-[88vh] overflow-hidden">
        {/* Header */}
        <div className="p-4 bg-[#161328] border-b border-[#2d2547] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-[#201938] border border-emerald-500/60 flex items-center justify-center text-emerald-400">
              <Brain className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-silk text-sm font-bold text-white flex items-center gap-2">
                MEMORIA PERSISTENTE A LARGO PLAZO
                <span className="pixel-tag text-[8px] bg-emerald-950/80 border-emerald-400 text-emerald-200">
                  {facts.length} HECHOS
                </span>
              </h3>
              <p className="text-[10px] font-mono text-purple-400/75">
                Inyectado automáticamente en cada turno del Chatbot Gemini
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onClose();
            }}
            className="p-1.5 text-purple-400 hover:text-white hover:bg-purple-900/40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 flex-1 overflow-y-auto space-y-3 text-xs font-mono">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-purple-300/80">
              Semilla inicial de InproInnova 2026 + aprendizajes guardados por la IA.
            </span>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setShowAddForm((p) => !p);
              }}
              className="cyber-btn cyber-btn-accent text-[10px] py-1 px-3 flex items-center gap-1 flex-shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddForm ? "OCULTAR" : "AÑADIR HECHO"}</span>
            </button>
          </div>

          {showAddForm && (
            <form
              onSubmit={handleSaveFact}
              className="p-3.5 bg-[#161328] border border-[#44356e] space-y-3"
            >
              {errorMsg && (
                <div className="p-2 bg-red-950 border border-red-500 text-red-200 text-[11px]">
                  {errorMsg}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[9px] font-silk text-purple-300 mb-1">
                    CATEGORÍA
                  </label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as MemoryCategory)
                    }
                    className="w-full bg-[#0b0a14] border border-[#322b4d] px-2 py-1.5 text-white outline-none"
                  >
                    {ALL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {MEMORY_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[9px] font-silk text-purple-300 mb-1">
                    TÍTULO
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej. Objetivo Salarial / Impulsar"
                    className="w-full bg-[#0b0a14] border border-[#322b4d] px-2.5 py-1.5 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-silk text-purple-300 mb-1">
                    IMPORTANCIA (1-10)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={importance}
                    onChange={(e) => setImportance(Number(e.target.value) || 5)}
                    className="w-full bg-[#0b0a14] border border-[#322b4d] px-2.5 py-1.5 text-white outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[9px] font-silk text-purple-300 mb-1">
                  CONTENIDO DEL RECUERDO
                </label>
                <textarea
                  rows={2}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Detalle concreto que quieres que Gemini recuerde siempre..."
                  className="w-full bg-[#0b0a14] border border-[#322b4d] px-2.5 py-1.5 text-white outline-none"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="cyber-btn cyber-btn-accent text-[10px] py-1 px-4"
                >
                  {isSaving ? "GUARDANDO..." : "GUARDAR EN MEMORIA"}
                </button>
              </div>
            </form>
          )}

          {/* Facts List */}
          <div className="space-y-2.5">
            {facts.map((fact) => (
              <div
                key={fact.id}
                className="p-3 bg-[#0e0d18] border border-[#282340] flex items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="pixel-tag text-[8px] bg-purple-950/90 border-purple-500 text-purple-200">
                      {MEMORY_CATEGORY_LABELS[fact.category]}
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 bg-[#1a172c] border border-[#322c4d] text-amber-300">
                      P{fact.importance}
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 bg-[#141724] border border-[#2a2f47] text-emerald-300">
                      {fact.source}
                    </span>
                    <h4 className="font-silk text-xs text-white font-bold">
                      {fact.title}
                    </h4>
                  </div>
                  <p className="text-[11px] text-purple-200/85 leading-relaxed whitespace-pre-wrap">
                    {fact.content}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    sound.playDelete();
                    void onDeleteFact(fact.id);
                  }}
                  className="p-1 text-purple-400/60 hover:text-red-400 flex-shrink-0"
                  title="Eliminar recuerdo"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
