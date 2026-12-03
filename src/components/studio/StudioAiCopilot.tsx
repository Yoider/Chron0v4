"use client";

import React, { useRef, useState } from "react";
import type { StudioComposition } from "@/lib/studio/compositionTypes";

export interface CopilotOperationBadge {
  id: string;
  label: string;
  clipIds: string[];
}

export interface StudioChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  operations?: CopilotOperationBadge[];
}

interface StudioAiCopilotProps {
  blockId: string;
  projectId: string;
  shareToken?: string | null;
  composition: StudioComposition;
  canUndo: boolean;
  onUndo: () => void;
  onAiCompositionApplied: (
    nextComp: StudioComposition,
    affectedClipIds: string[]
  ) => void;
}

const QUICK_PROMPTS = [
  { label: "Montaje 15s", prompt: "Crea un montaje dinámico de 15 segundos usando los archivos de la carpeta." },
  { label: "Añadir subtítulos", prompt: "Añade un título llamativo al principio del vídeo y un subtítulo de llamada a la acción al final." },
  { label: "Aplicar Brandboard", prompt: "Aplica el estilo visual del Brandboard del cliente a todos los clips y textos." },
  { label: "Look Dark-Fantasy", prompt: "Aplica el filtro dark-fantasy y transición fade inicial al montaje." },
];

export const StudioAiCopilot: React.FC<StudioAiCopilotProps> = ({
  blockId,
  projectId,
  shareToken = null,
  composition,
  canUndo,
  onUndo,
  onAiCompositionApplied,
}) => {
  const [messages, setMessages] = useState<StudioChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Soy tu Copiloto IA de Chron_0V4 Studio. Pídeme recortes, subtítulos, filtros o un montaje automático y lo aplicaré directo en tu timeline y código.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const msgSeqRef = useRef(0);

  const nextMsgId = (prefix: string) => {
    msgSeqRef.current += 1;
    return `${prefix}_${msgSeqRef.current}`;
  };

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;

    const userMsg: StudioChatMessage = {
      id: nextMsgId("u"),
      role: "user",
      text: clean,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setLoading(true);

    try {
      const studioQuery = shareToken
        ? `?shareToken=${encodeURIComponent(shareToken)}`
        : "";
      const res = await fetch(`/api/studio/${blockId}/ai${studioQuery}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: clean,
          projectId,
          composition,
          history: nextHistory
            .filter((m) => m.id !== "welcome")
            .slice(-8)
            .map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: {
          reply: string;
          composition: StudioComposition;
          operations: CopilotOperationBadge[];
        };
      };

      if (!res.ok || !json.success || !json.data) {
        setMessages((prev) => [
          ...prev,
          {
            id: nextMsgId("err"),
            role: "assistant",
            text: json.error || "No pude completar la edición solicitada.",
          },
        ]);
        return;
      }

      const affectedIds = json.data.operations.flatMap((op) => op.clipIds);
      onAiCompositionApplied(json.data.composition, affectedIds);

      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId("a"),
          role: "assistant",
          text: json.data!.reply,
          operations: json.data!.operations,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId("err"),
          role: "assistant",
          text: "Error de red al contactar con el Copiloto IA.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside className="flex-1 w-full bg-[#120d1d] lg:border-l border-[#4a454d] flex flex-col min-h-0 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-[#1d1a23] border-b border-[#4a454d] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="material-symbols-outlined text-[18px] text-[#d7bdec] ms-fill">
            auto_awesome
          </span>
          <span className="stitch-headline-sm text-[#e7e0ec] uppercase truncate">
            Copiloto IA de Edición
          </span>
        </div>
        {canUndo && (
          <button
            type="button"
            onClick={onUndo}
            className="px-2 py-1 rounded-[4px] bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] stitch-label-micro text-[#d2c1d6] cursor-pointer"
          >
            Deshacer
          </button>
        )}
      </div>

      {/* Quick Chips */}
      <div className="px-3 py-2.5 border-b border-[#4a454d]/60 flex flex-wrap gap-1.5 bg-[#15121a] shrink-0">
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp.label}
            type="button"
            disabled={loading}
            onClick={() => void sendPrompt(qp.prompt)}
            className="px-2.5 py-1 rounded-[6px] bg-[#211e27] hover:bg-[#1b082d] border border-[#4a454d] stitch-data-mono text-[11px] text-[#d2c1d6] hover:text-[#d7bdec] transition-colors cursor-pointer disabled:opacity-50"
          >
            {qp.label}
          </button>
        ))}
      </div>

      {/* Messages + Live Operations Feed */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`rounded-[8px] p-3 border space-y-2 ${
              msg.role === "user"
                ? "bg-[#1b082d] border-[#4a454d] ml-4"
                : "bg-[#211e27] border-[#4a454d] mr-2"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="stitch-label-micro uppercase text-[#d1c5b6]">
                {msg.role === "user" ? "Tú" : "Chron_0V4 Studio IA"}
              </span>
            </div>
            <p className="stitch-body-sm text-[#e7e0ec] whitespace-pre-wrap leading-relaxed">
              {msg.text}
            </p>

            {msg.operations && msg.operations.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-[#4a454d]/50">
                {msg.operations.map((op) => (
                  <div
                    key={op.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] bg-[#100d15] border border-[#4a454d]"
                  >
                    <span className="flex items-center gap-1.5 stitch-data-mono text-[11px] text-[#d7bdec] min-w-0">
                      <span className="material-symbols-outlined text-[14px] text-[#d1c5b6] shrink-0">
                        check_circle
                      </span>
                      <span className="truncate">{op.label}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="rounded-[8px] p-3 bg-[#211e27] border border-[#4a454d] flex items-center gap-2 stitch-data-mono text-[12px] text-[#d7bdec]">
            <span className="material-symbols-outlined text-[16px] animate-spin">
              autorenew
            </span>
            <span>Editando composición en vivo...</span>
          </div>
        )}
      </div>

      {/* Prompt Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="p-3 bg-[#1d1a23] border-t border-[#4a454d] flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          placeholder="Pide un corte, efecto o ritmo..."
          className="flex-1 min-w-0 bg-[#100d15] border border-[#4a454d] focus:border-[#d7bdec] rounded-[6px] px-3 py-2 stitch-body-sm text-[#e7e0ec] placeholder-[#9c8bb8] outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Enviar instrucción al Copiloto IA"
          className="px-3 py-2 rounded-[6px] bg-[#d7bdec] text-[#3b284e] hover:brightness-110 disabled:opacity-50 cursor-pointer flex items-center justify-center shadow-[2px_2px_0px_#07050c]"
        >
          <span className="material-symbols-outlined text-[18px]">send</span>
        </button>
      </form>
    </aside>
  );
};
