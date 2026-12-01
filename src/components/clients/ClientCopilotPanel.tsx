"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { AgentId, ChatMessage, ChatSession, WebSource } from "@/types";
import { WebCitationsBar } from "@/components/sources/WebCitationsBar";
import { AgentBadge } from "@/components/agents/AgentBadge";
import { sound } from "@/lib/audio";
import { Globe, Loader2, Plus, Send, Sparkles } from "lucide-react";

interface ClientCopilotPanelProps {
  clientId: string;
  clientName: string;
  savedSources: WebSource[];
  externalPrompt?: { seq: number; text: string } | null;
  onClientMutated: () => Promise<void>;
  onSourcesMutated: () => Promise<void>;
  onSaveCitation: (input: {
    url: string;
    title?: string;
    clientId?: string | null;
    sessionId?: string | null;
  }) => Promise<WebSource | null>;
  onOpenAgentProfile?: (agentId: AgentId) => void;
}

export const ClientCopilotPanel: React.FC<ClientCopilotPanelProps> = ({
  clientId,
  clientName,
  savedSources,
  externalPrompt,
  onClientMutated,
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
    const data = (await res.json()) as {
      success?: boolean;
      messages?: ChatMessage[];
    };
    if (data.success && data.messages) {
      setMessages(data.messages);
    }
  }, []);

  const loadClientSessions = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/networking/chat/sessions?clientId=${encodeURIComponent(clientId)}`
      );
      const data = (await res.json()) as {
        success?: boolean;
        sessions?: ChatSession[];
      };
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
      console.error("Error loading client chat sessions:", err);
      setErrorMsg("Error cargando historial de chat del cliente.");
    } finally {
      setIsLoading(false);
    }
  }, [clientId, loadMessages]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadClientSessions();
      }
    });
    return () => {
      active = false;
    };
  }, [loadClientSessions]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const ensureSession = useCallback(async (): Promise<string | null> => {
    if (activeSessionId) return activeSessionId;
    const res = await fetch("/api/networking/chat/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId,
        title: `Proyecto · ${clientName}`,
        contextTag: "CLIENT_COPILOT",
        webSearchEnabled: draftWebSearchEnabled,
        skipWelcomeMessage: true,
      }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      session?: ChatSession;
    };
    if (res.ok && data.success && data.session) {
      setActiveSessionId(data.session.id);
      setSessions((prev) => [data.session!, ...prev]);
      return data.session.id;
    }
    return null;
  }, [activeSessionId, clientId, clientName, draftWebSearchEnabled]);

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
        body: JSON.stringify({
          id: activeSessionId,
          webSearchEnabled: nextValue,
        }),
      });
    } finally {
      setIsTogglingWeb(false);
    }
  }, [activeSessionId, webSearchEnabled]);

  const sendMessage = useCallback(
    async (textToSend: string) => {
      const clean = textToSend.trim();
      if (!clean || isSending) return;

      setErrorMsg(null);
      setIsSending(true);
      sound.playClick();

      const sessionId = await ensureSession();
      if (!sessionId) {
        setErrorMsg("No se pudo iniciar la sesión de chat para este cliente.");
        setIsSending(false);
        return;
      }

      const optimisticUser: ChatMessage = {
        id: `temp-client-msg-${Date.now()}`,
        sessionId,
        role: "USER",
        content: clean,
        toolCallsJson: null,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);
      setInputText("");

      try {
        const res = await fetch("/api/networking/chat/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            content: clean,
            activeTab: "overview",
            webSearchEnabled,
          }),
        });
        const data = (await res.json()) as {
          success?: boolean;
          error?: string;
          userMessage?: ChatMessage;
          assistantMessage?: ChatMessage;
          clientsMutated?: boolean;
          sourcesMutated?: boolean;
        };

        if (!res.ok || !data.success || !data.assistantMessage) {
          setErrorMsg(data.error || "Error hablando con CHRON-BIZ.");
          setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
          return;
        }

        setMessages((prev) => [
          ...prev.filter((m) => m.id !== optimisticUser.id),
          ...(data.userMessage ? [data.userMessage] : [optimisticUser]),
          data.assistantMessage!,
        ]);

        if (data.clientsMutated) {
          await onClientMutated();
        }
        if (data.sourcesMutated) {
          await onSourcesMutated();
        }
      } catch (err) {
        console.error("Client copilot send error:", err);
        setErrorMsg("Error de red enviando mensaje a CHRON-BIZ.");
      } finally {
        setIsSending(false);
      }
    },
    [ensureSession, isSending, onClientMutated, onSourcesMutated, webSearchEnabled]
  );

  useEffect(() => {
    if (
      externalPrompt &&
      externalPrompt.seq > 0 &&
      externalPrompt.seq !== lastExternalSeqRef.current
    ) {
      lastExternalSeqRef.current = externalPrompt.seq;
      void Promise.resolve().then(() => {
        void sendMessage(externalPrompt.text);
      });
    }
  }, [externalPrompt, sendMessage]);

  const handleNewThread = async () => {
    sound.playClick();
    const res = await fetch("/api/networking/chat/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId,
        title: `Proyecto · ${clientName} #${sessions.length + 1}`,
        contextTag: "CLIENT_COPILOT",
        webSearchEnabled: draftWebSearchEnabled,
      }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      session?: ChatSession;
    };
    if (res.ok && data.success && data.session) {
      setSessions((prev) => [data.session!, ...prev]);
      setActiveSessionId(data.session.id);
      await loadMessages(data.session.id);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#100f1b] border border-[#28243e]">
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-[#242038] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <AgentBadge
              agentId="CHRON-BIZ"
              onClick={onOpenAgentProfile}
              pulse={isSending}
              size="xs"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleToggleWebSearch()}
              disabled={isTogglingWeb}
              className={`cyber-btn text-[10px] py-1 px-2 gap-1 ${
                webSearchEnabled
                  ? "border-cyan-400/75 bg-cyan-950/60 text-cyan-200"
                  : "border-[#2f2a4c] text-purple-300/75"
              }`}
              title="Activar/Desactivar búsqueda web en vivo"
            >
              <Globe className="w-3 h-3" />
              <span>Web {webSearchEnabled ? "ON" : "OFF"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleNewThread()}
              className="cyber-btn text-[10px] py-1 px-2 gap-1"
              title="Nuevo hilo del cliente"
            >
              <Plus className="w-3 h-3" />
              <span>Hilo</span>
            </button>
          </div>
        </div>
        <div className="text-[11px] font-chat text-purple-200/80 truncate">
          Proyecto: <strong className="text-white">{clientName}</strong>
        </div>
      </div>

      {/* Quick Prompts */}
      <div className="px-3 py-2 border-b border-[#1f1c31] flex flex-wrap gap-1.5 bg-[#0d0c16]">
        {[
          "Ajusta la propuesta para WhatsApp",
          "Crea checklist de grabación semanal",
          "Propón ideas de 2 Reels para este negocio",
        ].map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void sendMessage(q)}
            disabled={isSending}
            className="text-[10px] font-chat px-2 py-0.5 bg-[#161327] hover:bg-[#231b40] border border-[#2f294d] text-emerald-200 cursor-pointer"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {isLoading ? (
          <div className="flex items-center justify-center py-8 gap-2 text-xs text-purple-300/70">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Cargando contexto...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="p-4 text-center space-y-2 text-xs font-chat text-purple-200/75">
            <Sparkles className="w-5 h-5 mx-auto text-emerald-400" />
            <p>
              Pregúntale a <strong>CHRON-BIZ</strong> sobre pricing, guiones de Reels, entregables o propuestas para <strong>{clientName}</strong>.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`p-2.5 text-xs font-chat leading-relaxed border ${
                msg.role === "USER"
                  ? "ml-6 bg-[#1d1735] border-[#5b3ec4] text-white"
                  : "mr-3 bg-[#131220] border-[#292445] text-purple-100"
              }`}
            >
              <div className="whitespace-pre-wrap">{msg.content}</div>
              {msg.role === "MODEL" && msg.citationsJson && (
                <WebCitationsBar
                  citationsJson={msg.citationsJson}
                  savedSources={savedSources}
                  companyId={null}
                  sessionId={activeSessionId}
                  onSaveCitation={(cit) =>
                    onSaveCitation({
                      url: cit.url,
                      title: cit.title,
                      clientId,
                      sessionId: activeSessionId,
                    })
                  }
                />
              )}
            </div>
          ))
        )}
        {isSending && (
          <div className="p-2.5 text-xs font-mono text-emerald-300 flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>CHRON-BIZ trabajando...</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {errorMsg && (
        <div className="px-3 py-1.5 bg-rose-950/80 border-t border-rose-500/60 text-[11px] font-chat text-rose-100">
          {errorMsg}
        </div>
      )}

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(inputText);
        }}
        className="p-2.5 border-t border-[#242038] bg-[#0d0c16] flex items-center gap-2"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={`Hablar con CHRON-BIZ sobre ${clientName}...`}
          className="flex-1 bg-[#151324] border border-[#2f2a4c] focus:border-emerald-400 px-2.5 py-1.5 text-xs font-chat text-white outline-none"
        />
        <button
          type="submit"
          disabled={isSending || !inputText.trim()}
          className="cyber-btn cyber-btn-accent p-2 disabled:opacity-50"
          aria-label="Enviar mensaje"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
