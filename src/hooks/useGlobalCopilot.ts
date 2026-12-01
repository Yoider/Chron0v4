"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ActiveTab,
  ChatMessage,
  ChatSession,
  CopilotMutationFlags,
  MemoryCategory,
  MemoryFact,
  SourceRelationType,
  ToolActionLog,
  WebSource,
} from "@/types";
import { sound } from "@/lib/audio";
import { useCopilotVoice } from "./useCopilotVoice";

interface UseGlobalCopilotOptions {
  activeTab: ActiveTab;
  startOnWelcome?: boolean;
  onDataMutated?: (flags: CopilotMutationFlags) => void;
}

let globalOptimisticCounter = 0;

function createOptimisticUserMessage(
  sessionId: string,
  content: string
): ChatMessage {
  globalOptimisticCounter += 1;
  return {
    id: `temp-global-${globalOptimisticCounter}`,
    sessionId,
    role: "USER",
    content,
    toolCallsJson: null,
    createdAt: new Date().toISOString(),
  };
}

export function useGlobalCopilot({
  activeTab,
  startOnWelcome = false,
  onDataMutated,
}: UseGlobalCopilotOptions) {
  const [isCopilotOpen, setIsCopilotOpen] = useState<boolean>(false);
  const [isWide, setIsWide] = useState<boolean>(false);
  const [isMemoryOpen, setIsMemoryOpen] = useState<boolean>(false);

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memoryFacts, setMemoryFacts] = useState<MemoryFact[]>([]);
  const [webSources, setWebSources] = useState<WebSource[]>([]);
  const [isSourcesOpen, setIsSourcesOpen] = useState<boolean>(false);
  const [draftWebSearchEnabled, setDraftWebSearchEnabled] =
    useState<boolean>(false);
  const [isTogglingWebSearch, setIsTogglingWebSearch] =
    useState<boolean>(false);

  const [isLoadingMessages, setIsLoadingMessages] = useState<boolean>(false);
  const [isSendingChat, setIsSendingChat] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatInputText, setChatInputText] = useState<string>("");
  const [chatFocusTrigger, setChatFocusTrigger] = useState<number>(0);
  const [copilotBanner, setCopilotBanner] = useState<string | null>(null);

  const chatAbortRef = useRef<AbortController | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const onDataMutatedRef = useRef(onDataMutated);
  const activeSessionObj =
    sessions.find((s) => s.id === activeSessionId) ?? null;
  const webSearchEnabled = activeSessionObj
    ? Boolean(activeSessionObj.webSearchEnabled)
    : draftWebSearchEnabled;
  const webSearchEnabledRef = useRef<boolean>(webSearchEnabled);

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  useEffect(() => {
    webSearchEnabledRef.current = webSearchEnabled;
  }, [webSearchEnabled]);

  useEffect(() => {
    onDataMutatedRef.current = onDataMutated;
  }, [onDataMutated]);

  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
    };
  }, []);

  const speakReplyRef = useRef<((text: string) => void) | null>(null);

  const showCopilotBanner = useCallback((message: string, ms = 4500) => {
    setCopilotBanner(message);
    setTimeout(() => {
      setCopilotBanner((current) => (current === message ? null : current));
    }, ms);
  }, []);

  const fetchMemory = useCallback(async () => {
    try {
      const res = await fetch("/api/networking/memory");
      const data: { success?: boolean; facts?: MemoryFact[] } = await res.json();
      if (data.success && data.facts) {
        setMemoryFacts(data.facts);
      }
    } catch (err) {
      console.error("Error fetching global copilot memory:", err);
    }
  }, []);

  const fetchWebSources = useCallback(async () => {
    try {
      const res = await fetch("/api/sources");
      const data: { success?: boolean; sources?: WebSource[] } = await res.json();
      if (data.success && data.sources) {
        setWebSources(data.sources);
      }
    } catch (err) {
      console.error("Error fetching web sources:", err);
    }
  }, []);

  const fetchSessionMessages = useCallback(async (sessionId: string) => {
    setIsLoadingMessages(true);
    try {
      const res = await fetch(
        `/api/networking/chat/messages?sessionId=${encodeURIComponent(sessionId)}`
      );
      const data: { success?: boolean; messages?: ChatMessage[] } =
        await res.json();
      if (data.success && data.messages) {
        setMessages(data.messages);
      }
    } catch (err) {
      console.error("Error fetching global copilot messages:", err);
    } finally {
      setIsLoadingMessages(false);
    }
  }, []);

  const fetchSessions = useCallback(
    async (selectId?: string) => {
      try {
        const res = await fetch("/api/networking/chat/sessions");
        const data: { success?: boolean; sessions?: ChatSession[] } =
          await res.json();
        if (data.success && data.sessions) {
          setSessions(data.sessions);
          const targetId = selectId ?? data.sessions[0]?.id ?? null;
          setActiveSessionId(targetId);
          if (targetId) {
            await fetchSessionMessages(targetId);
          } else {
            setMessages([]);
          }
        }
      } catch (err) {
        console.error("Error fetching global copilot sessions:", err);
      }
    },
    [fetchSessionMessages]
  );

  useEffect(() => {
    let active = true;

    const loadInitial = async () => {
      try {
        const [memRes, sessRes, srcRes] = await Promise.all([
          fetch("/api/networking/memory"),
          fetch("/api/networking/chat/sessions"),
          fetch("/api/sources"),
        ]);

        const [memData, sessData, srcData] = (await Promise.all([
          memRes.json(),
          sessRes.json(),
          srcRes.json(),
        ])) as [
          { success?: boolean; facts?: MemoryFact[] },
          { success?: boolean; sessions?: ChatSession[] },
          { success?: boolean; sources?: WebSource[] }
        ];

        if (!active) return;

        if (memData.success && memData.facts) {
          setMemoryFacts(memData.facts);
        }
        if (srcData.success && srcData.sources) {
          setWebSources(srcData.sources);
        }

        const loadedSessions = sessData.success ? sessData.sessions ?? [] : [];
        setSessions(loadedSessions);

        if (startOnWelcome) {
          activeSessionIdRef.current = null;
          setActiveSessionId(null);
          setMessages([]);
          return;
        }

        const firstSessionId = loadedSessions[0]?.id ?? null;
        activeSessionIdRef.current = firstSessionId;
        setActiveSessionId(firstSessionId);

        if (firstSessionId) {
          const msgRes = await fetch(
            `/api/networking/chat/messages?sessionId=${encodeURIComponent(
              firstSessionId
            )}`
          );
          const msgData: { success?: boolean; messages?: ChatMessage[] } =
            await msgRes.json();
          if (active && msgData.success) {
            setMessages(msgData.messages ?? []);
          }
        }
      } catch (err) {
        console.error("Error initializing global copilot:", err);
      }
    };

    void loadInitial();
    return () => {
      active = false;
    };
  }, [startOnWelcome]);

  const startNewWelcomeDraft = useCallback(() => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsSendingChat(false);
    setChatError(null);
    activeSessionIdRef.current = null;
    setActiveSessionId(null);
    setDraftWebSearchEnabled(false);
    setMessages([]);
  }, []);

  const ensureActiveSession = useCallback(async (): Promise<string | null> => {
    if (activeSessionIdRef.current) {
      return activeSessionIdRef.current;
    }
    try {
      const res = await fetch("/api/networking/chat/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Nueva conversación",
          contextTag: "DAILY_COACH",
          webSearchEnabled: webSearchEnabledRef.current,
          skipWelcomeMessage: true,
        }),
      });
      const data: { success?: boolean; session?: ChatSession } =
        await res.json();
      if (!res.ok || !data.success || !data.session) {
        return null;
      }
      const createdSession = data.session;
      activeSessionIdRef.current = createdSession.id;
      setActiveSessionId(createdSession.id);
      setSessions((prev) => [
        createdSession,
        ...prev.filter((s) => s.id !== createdSession.id),
      ]);
      return createdSession.id;
    } catch (err) {
      console.error("Error creating welcome session lazily:", err);
      return null;
    }
  }, []);

  const handleSelectSession = async (sessionId: string) => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsSendingChat(false);
    activeSessionIdRef.current = sessionId;
    setActiveSessionId(sessionId);
    setChatError(null);
    await fetchSessionMessages(sessionId);
  };

  const handleCreateSession = async () => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsSendingChat(false);
    const res = await fetch("/api/networking/chat/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Nueva conversación" }),
    });
    const data: { success?: boolean; session?: ChatSession } = await res.json();
    if (data.success && data.session) {
      activeSessionIdRef.current = data.session.id;
      await fetchSessions(data.session.id);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsSendingChat(false);
    const deletingActive = sessionId === activeSessionIdRef.current;
    await fetch(
      `/api/networking/chat/sessions?id=${encodeURIComponent(sessionId)}`,
      { method: "DELETE" }
    );
    if (startOnWelcome && deletingActive) {
      try {
        const res = await fetch("/api/networking/chat/sessions");
        const data: { success?: boolean; sessions?: ChatSession[] } =
          await res.json();
        if (data.success && data.sessions) {
          setSessions(data.sessions);
        }
      } catch (err) {
        console.error("Error refreshing sessions after delete:", err);
      }
      activeSessionIdRef.current = null;
      setActiveSessionId(null);
      setMessages([]);
      return;
    }
    await fetchSessions(deletingActive ? undefined : activeSessionIdRef.current ?? undefined);
  };

  const sendChatMessageTurn = useCallback(
    async (
      content: string,
      speakIfTyped = true
    ): Promise<{ ok: boolean; replyText?: string; error?: string }> => {
      chatAbortRef.current?.abort();
      const controller = new AbortController();
      chatAbortRef.current = controller;

      setIsSendingChat(true);
      setChatError(null);

      const targetSessionId = await ensureActiveSession();
      if (!targetSessionId) {
        if (chatAbortRef.current === controller) {
          chatAbortRef.current = null;
          setIsSendingChat(false);
        }
        const errMessage = "No se pudo iniciar la conversación con Chron_0V4.";
        setChatError(errMessage);
        return { ok: false, error: errMessage };
      }

      const optimisticUser = createOptimisticUserMessage(
        targetSessionId,
        content
      );
      setMessages((prev) => [...prev, optimisticUser]);

      try {
        const res = await fetch("/api/networking/chat/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            sessionId: targetSessionId,
            content,
            activeTab,
            webSearchEnabled: webSearchEnabledRef.current,
          }),
        });

        const data: {
          success?: boolean;
          error?: string;
          userMessage?: ChatMessage;
          assistantMessage?: ChatMessage;
          leadsMutated?: boolean;
          companiesMutated?: boolean;
          clientsMutated?: boolean;
          sourcesMutated?: boolean;
          memoryMutated?: boolean;
          tasksMutated?: boolean;
          habitsMutated?: boolean;
          eventsMutated?: boolean;
          dropsMutated?: boolean;
          plannerMutated?: boolean;
        } = await res.json();

        if (!res.ok || !data.success) {
          const errMessage =
            data.error || "No se pudo obtener respuesta de Gemini.";
          setChatError(errMessage);
          setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
          return { ok: false, error: errMessage };
        }

        setMessages((prev) => {
          const withoutTemp = prev.filter((m) => m.id !== optimisticUser.id);
          const next: ChatMessage[] = [...withoutTemp];
          if (data.userMessage) next.push(data.userMessage);
          if (data.assistantMessage) next.push(data.assistantMessage);
          return next;
        });

        if (data.memoryMutated) {
          await fetchMemory();
        }
        if (data.sourcesMutated) {
          await fetchWebSources();
        }

        const anyOsMutation = Boolean(
          data.leadsMutated ||
            data.companiesMutated ||
            data.clientsMutated ||
            data.sourcesMutated ||
            data.tasksMutated ||
            data.habitsMutated ||
            data.eventsMutated ||
            data.dropsMutated ||
            data.plannerMutated
        );

        if (anyOsMutation) {
          sound.playHabitComplete();
          onDataMutatedRef.current?.({
            leadsMutated: data.leadsMutated,
            companiesMutated: data.companiesMutated,
            clientsMutated: data.clientsMutated,
            sourcesMutated: data.sourcesMutated,
            tasksMutated: data.tasksMutated,
            habitsMutated: data.habitsMutated,
            eventsMutated: data.eventsMutated,
            dropsMutated: data.dropsMutated,
            plannerMutated: data.plannerMutated,
          });
          showCopilotBanner("Sistema actualizado por el Copiloto IA");
        }

        const sessRes = await fetch("/api/networking/chat/sessions");
        const sessData: { success?: boolean; sessions?: ChatSession[] } =
          await sessRes.json();
        if (sessData.success && sessData.sessions) {
          setSessions(sessData.sessions);
        }

        const replyText = data.assistantMessage?.content;
        if (speakIfTyped && replyText) {
          speakReplyRef.current?.(replyText);
        }

        return { ok: true, replyText };
      } catch (err) {
        const isAborted =
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError");
        if (isAborted) {
          setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
          return { ok: false, error: "Cancelado" };
        }
        console.error("Error sending global copilot message:", err);
        const errMessage = "Error de red comunicando con el copiloto.";
        setChatError(errMessage);
        setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
        return { ok: false, error: errMessage };
      } finally {
        if (chatAbortRef.current === controller) {
          chatAbortRef.current = null;
          setIsSendingChat(false);
        }
      }
    },
    [activeTab, ensureActiveSession, fetchMemory, fetchWebSources, showCopilotBanner]
  );

  const handleSendChatMessage = useCallback(
    async (content: string) => {
      await sendChatMessageTurn(content, true);
    },
    [sendChatMessageTurn]
  );

  const handlePersistLiveVoiceTurn = useCallback(
    async (payload: {
      sessionId: string | null;
      userText: string;
      assistantText: string;
      toolActions: ToolActionLog[];
    }) => {
      try {
        const targetSessionId =
          payload.sessionId ?? (await ensureActiveSession());
        if (!targetSessionId) return;

        const res = await fetch("/api/copilot/voice-turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: targetSessionId,
            userText: payload.userText,
            assistantText: payload.assistantText,
            toolActions: payload.toolActions,
          }),
        });
        const data: {
          success?: boolean;
          userMessage?: ChatMessage | null;
          assistantMessage?: ChatMessage | null;
        } = await res.json();

        if (data.success) {
          setMessages((prev) => {
            const next = [...prev];
            if (data.userMessage) next.push(data.userMessage);
            if (data.assistantMessage) next.push(data.assistantMessage);
            return next;
          });
        }
        if (!payload.sessionId) {
          const sessRes = await fetch("/api/networking/chat/sessions");
          const sessData: { success?: boolean; sessions?: ChatSession[] } =
            await sessRes.json();
          if (sessData.success && sessData.sessions) {
            setSessions(sessData.sessions);
          }
        }
        if (payload.toolActions.some((t) => t.mutatedMemory)) {
          await fetchMemory();
        }
      } catch (err) {
        console.error("Error persisting voice turn:", err);
      }
    },
    [ensureActiveSession, fetchMemory]
  );

  const voice = useCopilotVoice({
    activeTab,
    activeSessionId,
    onSendTextTurn: (spoken) => sendChatMessageTurn(spoken, false),
    onPersistLiveTurn: handlePersistLiveVoiceTurn,
    onDataMutated,
  });

  useEffect(() => {
    speakReplyRef.current = voice.speakTypedReplyIfEnabled;
  }, [voice.speakTypedReplyIfEnabled]);

  const stopVoiceRef = useRef(voice.stopVoiceConversation);
  useEffect(() => {
    stopVoiceRef.current = voice.stopVoiceConversation;
  }, [voice.stopVoiceConversation]);

  const openCopilot = useCallback(() => {
    setIsCopilotOpen(true);
    setChatFocusTrigger((n) => n + 1);
  }, []);

  const closeCopilot = useCallback(() => {
    stopVoiceRef.current();
    setIsCopilotOpen(false);
  }, []);

  const toggleCopilot = useCallback(() => {
    setIsCopilotOpen((prev) => {
      const next = !prev;
      if (next) {
        setChatFocusTrigger((n) => n + 1);
      } else {
        stopVoiceRef.current();
      }
      return next;
    });
  }, []);

  const toggleWide = useCallback(() => {
    setIsWide((prev) => !prev);
  }, []);

  const openCopilotWithPrompt = useCallback((prompt: string) => {
    setChatInputText(prompt);
    setIsCopilotOpen(true);
    setChatFocusTrigger((n) => n + 1);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        sound.playClick();
        toggleCopilot();
        return;
      }

      if (e.key === "Escape") {
        if (isMemoryOpen) {
          setIsMemoryOpen(false);
        } else if (isCopilotOpen) {
          closeCopilot();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeCopilot, isCopilotOpen, isMemoryOpen, toggleCopilot]);

  const handleAddMemoryFact = async (input: {
    category: MemoryCategory;
    title: string;
    content: string;
    importance: number;
  }) => {
    const res = await fetch("/api/networking/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data: { success?: boolean; error?: string } = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Error al guardar memoria");
    }
    await fetchMemory();
  };

  const handleDeleteMemoryFact = async (id: string) => {
    await fetch(`/api/networking/memory?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await fetchMemory();
  };

  const handleToggleWebSearch = useCallback(async () => {
    const nextValue = !webSearchEnabledRef.current;
    sound.playClick();

    if (!activeSessionIdRef.current) {
      setDraftWebSearchEnabled(nextValue);
      return;
    }

    const sid = activeSessionIdRef.current;
    setIsTogglingWebSearch(true);
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sid ? { ...s, webSearchEnabled: nextValue } : s
      )
    );
    try {
      await fetch("/api/networking/chat/sessions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sid, webSearchEnabled: nextValue }),
      });
    } catch (err) {
      console.error("Error toggling web search on session:", err);
    } finally {
      setIsTogglingWebSearch(false);
    }
  }, []);

  const handleSaveWebSource = useCallback(
    async (input: {
      url: string;
      title?: string;
      summary?: string;
      excerpt?: string;
      tags?: string;
      companyId?: string | null;
      clientId?: string | null;
      sessionId?: string | null;
    }): Promise<WebSource | null> => {
      try {
        const res = await fetch("/api/sources", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...input,
            sessionId: input.sessionId ?? activeSessionIdRef.current ?? null,
            createdBy: "USER",
          }),
        });
        const data: { success?: boolean; source?: WebSource } = await res.json();
        if (res.ok && data.success && data.source) {
          sound.playHabitComplete();
          await fetchWebSources();
          return data.source;
        }
        return null;
      } catch (err) {
        console.error("Error saving web source:", err);
        return null;
      }
    },
    [fetchWebSources]
  );

  const handleDeleteWebSource = useCallback(
    async (sourceId: string) => {
      await fetch(`/api/sources?id=${encodeURIComponent(sourceId)}`, {
        method: "DELETE",
      });
      await fetchWebSources();
    },
    [fetchWebSources]
  );

  const handleCreateSourceRelation = useCallback(
    async (input: {
      fromSourceId: string;
      toSourceId: string;
      relationType: SourceRelationType;
      note?: string;
    }) => {
      await fetch("/api/sources/relations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      await fetchWebSources();
    },
    [fetchWebSources]
  );

  const handleDeleteSourceRelation = useCallback(
    async (relationId: string) => {
      await fetch(`/api/sources/relations?id=${encodeURIComponent(relationId)}`, {
        method: "DELETE",
      });
      await fetchWebSources();
    },
    [fetchWebSources]
  );

  return {
    isCopilotOpen,
    isWide,
    isMemoryOpen,
    isSourcesOpen,
    sessions,
    activeSessionId,
    messages,
    memoryFacts,
    webSources,
    webSearchEnabled,
    isTogglingWebSearch,
    isLoadingMessages,
    isSendingChat,
    chatError,
    chatInputText,
    chatFocusTrigger,
    copilotBanner,
    voice,
    setChatInputText,
    openCopilot,
    closeCopilot,
    toggleCopilot,
    toggleWide,
    openCopilotWithPrompt,
    openMemory: () => setIsMemoryOpen(true),
    closeMemory: () => setIsMemoryOpen(false),
    openSources: () => setIsSourcesOpen(true),
    closeSources: () => setIsSourcesOpen(false),
    fetchWebSources,
    handleToggleWebSearch,
    handleSaveWebSource,
    handleDeleteWebSource,
    handleCreateSourceRelation,
    handleDeleteSourceRelation,
    handleSelectSession,
    handleCreateSession,
    startNewWelcomeDraft,
    handleDeleteSession,
    handleSendChatMessage,
    handleAddMemoryFact,
    handleDeleteMemoryFact,
  };
}
