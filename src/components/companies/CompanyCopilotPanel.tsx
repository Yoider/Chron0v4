"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { AgentId, ChatMessage, ChatSession, WebSource } from "@/types";
import { WebCitationsBar } from "@/components/sources/WebCitationsBar";
import { AgentBadge } from "@/components/agents/AgentBadge";
import { sound } from "@/lib/audio";
import { Globe, Loader2, Plus, Send, Sparkles } from "lucide-react";

interface CompanyCopilotPanelProps {
  companyId: string;
  companyName: string;
  savedSources: WebSource[];
  externalPrompt?: { seq: number; text: string } | null;
  onCompanyMutated: () => Promise<void>;
  onSourcesMutated: () => Promise<void>;
  onSaveCitation: (input: {
    url: string;
    title?: string;
    companyId?: string | null;
    sessionId?: string | null;
  }) => Promise<WebSource | null>;
  onOpenAgentProfile?: (agentId: AgentId) => void;
}

export const CompanyCopilotPanel: React.FC<CompanyCopilotPanelProps> = ({
  companyId,
  companyName,
  savedSources,
  externalPrompt,
  onCompanyMutated,
  onSourcesMutated,
  onSaveCitation,
  onOpenAgentProfile,
}) => {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [draftWebSearchEnabled, setDraftWebSearchEnabled] = useState(false);
  const [isTogglingWeb, setIsTogglingWeb] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastExternalSeqRef = useRef<number>(0);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const webSearchEnabled = activeSession
    ? Boolean(activeSession.webSearchEnabled)
    : draftWebSearchEnabled;

  const loadMessages = useCallback(async (sessionId: string) => {
    const res = await fetch(
      `/api/networking/chat/messages?sessionId=${encodeURIComponent(sessionId)}`
    );
    const data: { success?: boolean; messages?: ChatMessage[] } = await res.json();
    if (data.success && data.messages) {
      setMessages(data.messages);
    }
  }, []);

  const loadCompanySessions = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/networking/chat/sessions?companyId=${encodeURIComponent(companyId)}`
      );
      const data: { success?: boolean; sessions?: ChatSession[] } = await res.json();
      if (data.success && data.sessions) {
        setSessions(data.sessions);
        const firstId = data.sessions[0]?.id ?? null;
        setActiveSessionId(firstId);
        if (firstId) {
          await loadMessages(firstId);
        } else {
          setMessages([]);
        }
      }
    } catch (err) {
      console.error("Error loading company chat sessions:", err);
      setErrorMsg("Error cargando historial de chat de la empresa.");
    } finally {
      setIsLoading(false);
    }
  }, [companyId, loadMessages]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadCompanySessions();
      }
    });
    return () => {
      active = false;
    };
  }, [loadCompanySessions]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const ensureSession = useCallback(async (): Promise<string | null> => {
    if (activeSessionId) return activeSessionId;
    const res = await fetch("/api/networking/chat/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId,
        title: `Seguimiento · ${companyName}`,
        contextTag: "COMPANY_COPILOT",
        webSearchEnabled: draftWebSearchEnabled,
        skipWelcomeMessage: true,
      }),
    });
    const data: { success?: boolean; session?: ChatSession } = await res.json();
    if (res.ok && data.success && data.session) {
      setActiveSessionId(data.session.id);
      setSessions((prev) => [data.session!, ...prev]);
      return data.session.id;
    }
    return null;
  }, [activeSessionId, companyId, companyName, draftWebSearchEnabled]);

  const handleToggleWebSearch = useCallback(async () => {
    const nextValue = !webSearchEnabled;
    sound.playClick();
    if (!activeSessionId) {
      setDraftWebSearchEnabled(nextValue);
      return;
    }
    setIsTogglingWeb(true);
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSessionId ? { ...s, webSearchEnabled: nextValue } : s
      )
    );
    try {
      await fetch("/api/networking/chat/sessions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: activeSessionId, webSearchEnabled: nextValue }),
      });
    } catch (err) {
      console.error("Error toggling company web search:", err);
    } finally {
      setIsTogglingWeb(false);
    }
  }, [activeSessionId, webSearchEnabled]);

  const handleSend = useCallback(
    async (textToSend: string) => {
      const clean = textToSend.trim();
      if (!clean || isSending) return;

      setIsSending(true);
      setErrorMsg(null);
      setInputText("");

      try {
        const sid = await ensureSession();
        if (!sid) {
          setErrorMsg("No se pudo crear la sesión contextual.");
          return;
        }

        const tempUser: ChatMessage = {
          id: `temp-${Date.now()}`,
          sessionId: sid,
          role: "USER",
          content: clean,
          toolCallsJson: null,
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, tempUser]);

        const res = await fetch("/api/networking/chat/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: sid,
            content: clean,
            activeTab: "networking",
            webSearchEnabled,
          }),
        });

        const data: {
          success?: boolean;
          error?: string;
          userMessage?: ChatMessage;
          assistantMessage?: ChatMessage;
          companiesMutated?: boolean;
          sourcesMutated?: boolean;
        } = await res.json();

        if (!res.ok || !data.success) {
          setErrorMsg(data.error || "Error comunicando con Chron_0V4.");
          setMessages((prev) => prev.filter((m) => m.id !== tempUser.id));
          return;
        }

        setMessages((prev) => {
          const filtered = prev.filter((m) => m.id !== tempUser.id);
          const next = [...filtered];
          if (data.userMessage) next.push(data.userMessage);
          if (data.assistantMessage) next.push(data.assistantMessage);
          return next;
        });

        if (data.companiesMutated) {
          sound.playHabitComplete();
          await onCompanyMutated();
        }
        if (data.sourcesMutated) {
          await onSourcesMutated();
        }
      } catch (err) {
        console.error("Company copilot send error:", err);
        setErrorMsg("Error de red enviando mensaje.");
      } finally {
        setIsSending(false);
      }
    },
    [ensureSession, isSending, onCompanyMutated, onSourcesMutated, webSearchEnabled]
  );

  useEffect(() => {
    if (
      externalPrompt &&
      externalPrompt.seq > lastExternalSeqRef.current &&
      externalPrompt.text.trim()
    ) {
      lastExternalSeqRef.current = externalPrompt.seq;
      void handleSend(externalPrompt.text);
    }
  }, [externalPrompt, handleSend]);

  const handleNewThread = async () => {
    sound.playClick();
    setActiveSessionId(null);
    setMessages([]);
  };

  return (
    <div className="flex flex-col h-full bg-[#100f1b] border border-[#282442]">
      <div className="px-3.5 py-2.5 border-b border-[#252239] flex items-center justify-between gap-2 bg-[#141224]">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <AgentBadge
              agentId="CHRON-CAREER"
              onClick={onOpenAgentProfile}
              pulse={isSending}
            />
          </div>
          <div className="font-silk text-[11px] text-white truncate">
            {companyName}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleNewThread()}
          className="cyber-btn text-[10px] py-1 px-2 gap-1"
          title="Nuevo hilo contextual para esta empresa"
        >
          <Plus className="w-3 h-3" />
          <span>Hilo</span>
        </button>
      </div>

      {sessions.length > 1 && (
        <div className="px-3 py-1.5 border-b border-[#211e33] flex items-center gap-1.5 overflow-x-auto bg-[#0e0d18]">
          {sessions.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setActiveSessionId(s.id);
                void loadMessages(s.id);
              }}
              className={`text-[10px] font-chat px-2 py-0.5 border whitespace-nowrap cursor-pointer ${
                s.id === activeSessionId
                  ? "bg-[#23193d] border-[#8b5cf6] text-white"
                  : "bg-[#151324] border-[#292542] text-purple-300/70 hover:text-white"
              }`}
            >
              {s.title}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-[240px]">
        {isLoading ? (
          <div className="flex items-center justify-center py-8 text-purple-300/65 text-xs gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Cargando chat de trazabilidad...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="space-y-2.5 pt-2">
            <p className="text-xs font-chat text-purple-200/80 leading-relaxed">
              Pídele a <strong>Chron_0V4</strong> un borrador de correo, preparar seguimiento para RRHH o sintetizar el Árbol Temporal de <strong>{companyName}</strong>.
            </p>
            <div className="space-y-1.5">
              {[
                `Redacta un primer correo personalizado para ${companyName} adaptado a su stack y guárdalo en borradores.`,
                `Resume el estado actual de ${companyName} y añade un hito al Árbol Temporal.`,
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void handleSend(suggestion)}
                  className="w-full text-left p-2 bg-[#161427] hover:bg-[#1f1b38] border border-[#2d2849] hover:border-[#7c3aed] text-[11px] font-chat text-purple-200 flex items-start gap-2 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-purple-400 flex-shrink-0 mt-0.5" />
                  <span>{suggestion}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${
                msg.role === "USER" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[90%] px-3 py-2 text-xs font-chat whitespace-pre-wrap leading-relaxed border ${
                  msg.role === "USER"
                    ? "bg-[#251a45] border-[#7c3aed]/70 text-white"
                    : "bg-[#151324] border-[#2c2745] text-purple-100"
                }`}
              >
                {msg.content}
                {msg.role !== "USER" && (
                  <WebCitationsBar
                    citationsJson={msg.citationsJson}
                    savedSources={savedSources}
                    companyId={companyId}
                    sessionId={activeSessionId}
                    onSaveCitation={onSaveCitation}
                  />
                )}
              </div>
            </div>
          ))
        )}

        {isSending && (
          <div className="flex items-center gap-2 text-[11px] font-mono text-purple-300/75">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-400" />
            <span>Chron_0V4 está preparando tu respuesta...</span>
          </div>
        )}

        {errorMsg && (
          <div className="text-[11px] bg-rose-950/60 border border-rose-500/50 text-rose-200 px-2.5 py-1.5">
            {errorMsg}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend(inputText);
        }}
        className="p-2.5 border-t border-[#252239] bg-[#0e0d18] space-y-2"
      >
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend(inputText);
              }
            }}
            placeholder={`Pregunta o pide un borrador para ${companyName}...`}
            className="flex-1 bg-[#141222] border border-[#2f2b48] focus:border-[#8b5cf6] px-2.5 py-1.5 text-xs font-chat text-white outline-none resize-none"
          />
          <button
            type="submit"
            disabled={isSending || !inputText.trim()}
            className="cyber-btn cyber-btn-accent py-2 px-3 disabled:opacity-50"
            aria-label="Enviar al copiloto de empresa"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={isTogglingWeb}
            aria-pressed={webSearchEnabled}
            onClick={() => void handleToggleWebSearch()}
            className={`px-2 py-0.5 rounded-sm border text-[10px] font-mono inline-flex items-center gap-1 cursor-pointer ${
              webSearchEnabled
                ? "bg-cyan-950/75 border-cyan-400/75 text-cyan-200"
                : "bg-[#151324] border-[#2d2947] text-purple-300/70 hover:text-white"
            }`}
          >
            <Globe className="w-3 h-3" />
            <span>{webSearchEnabled ? "Web ON" : "Web OFF"}</span>
          </button>

          <span className="text-[10px] font-mono text-purple-300/55 truncate">
            {webSearchEnabled
              ? "Búsqueda web activa"
              : "Solo contexto + fuentes guardadas"}
          </span>
        </div>
      </form>
    </div>
  );
};
