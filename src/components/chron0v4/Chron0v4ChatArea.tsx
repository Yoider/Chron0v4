"use client";

import React, { useEffect, useRef, useState } from "react";
import type {
  AgentId,
  ChatMessage,
  NetworkingChatPanelVoiceProps,
  ToolActionLog,
  WebSource,
} from "@/types";
import { WebCitationsBar } from "@/components/sources/WebCitationsBar";
import { AgentBadge } from "@/components/agents/AgentBadge";
import { formatTimeShort } from "@/lib/networking/formatters";
import { sound } from "@/lib/audio";
import {
  Bot,
  Brain,
  Calendar,
  Compass,
  Globe,
  Menu,
  Mic,
  MicOff,
  PanelLeft,
  PanelRight,
  Phone,
  PhoneOff,
  Radio,
  Send,
  Sparkles,
  Square,
  Sun,
  Target,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";

interface SpeechRecognitionAlt {
  transcript: string;
}

interface SpeechRecognitionRes {
  0: SpeechRecognitionAlt;
}

interface SpeechRecognitionEvt {
  results: ArrayLike<SpeechRecognitionRes>;
}

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvt) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}

interface WindowSpeech extends Window {
  SpeechRecognition?: new () => SpeechRecLike;
  webkitSpeechRecognition?: new () => SpeechRecLike;
}

interface Chron0v4ChatAreaProps {
  activeSessionId: string | null;
  activeSessionTitle: string | null;
  messages: ChatMessage[];
  memoryCount: number;
  todayStr: string;
  habitsDoneCount: number;
  habitsTotalCount: number;
  pendingTasksCount: number;
  upcomingWeekEventsCount: number;
  isLoadingMessages: boolean;
  isSending: boolean;
  errorMsg: string | null;
  bannerMsg: string | null;
  inputText: string;
  focusTrigger: number;
  isSidebarCollapsedDesktop: boolean;
  isMyDayOpen: boolean;
  webSearchEnabled: boolean;
  isTogglingWebSearch: boolean;
  savedSources: WebSource[];
  voice: NetworkingChatPanelVoiceProps;
  onOpenSidebarMobile: () => void;
  onExpandSidebarDesktop: () => void;
  onToggleMyDay: () => void;
  onOpenMemory: () => void;
  onToggleWebSearch: () => void;
  onOpenAgentProfile?: (agentId: AgentId) => void;
  onSaveCitation: (input: {
    url: string;
    title?: string;
    companyId?: string | null;
    sessionId?: string | null;
  }) => Promise<WebSource | null>;
  onInputTextChange: (text: string) => void;
  onSendMessage: (content: string) => Promise<void>;
}

interface QuickStarterCard {
  id: string;
  title: string;
  subtitle: string;
  prompt: string;
  accentClass: string;
  icon: React.ReactNode;
}

const WELCOME_STARTERS: QuickStarterCard[] = [
  {
    id: "day",
    title: "Organizar mi día",
    subtitle: "Ordena bloques horarios reales con tus hábitos y tareas de hoy.",
    prompt:
      "Ayúdame a organizar mi día de hoy por bloques horarios realistas teniendo en cuenta mis hábitos pendientes, agenda y tareas prioritarias.",
    accentClass: "text-amber-300 border-amber-500/35",
    icon: <Sun className="w-4 h-4 text-amber-300" />,
  },
  {
    id: "week",
    title: "Planificar mi semana",
    subtitle: "Revisa los próximos 7 días y reparte energía y entregables.",
    prompt:
      "Planifiquemos mi semana (próximos 7 días): resume mis eventos próximos y dime en qué momentos conviene avanzar en mis proyectos y búsqueda tech.",
    accentClass: "text-cyan-300 border-cyan-500/35",
    icon: <Calendar className="w-4 h-4 text-cyan-300" />,
  },
  {
    id: "habits",
    title: "Cumplir mis hábitos",
    subtitle: "Estrategia rápida para cerrar los hábitos pendientes sin fricción.",
    prompt:
      "Revisa mis hábitos de hoy y dame un plan concreto y ligero para completar los que me faltan sin perder la racha.",
    accentClass: "text-emerald-300 border-emerald-500/35",
    icon: <Target className="w-4 h-4 text-emerald-300" />,
  },
  {
    id: "advice",
    title: "Consejo de foco",
    subtitle: "Prioriza lo de mayor impacto según tu contexto y memoria.",
    prompt:
      "Basándote en mi memoria, tareas y momento actual, ¿qué único paso de mayor impacto me recomiendas priorizar ahora mismo y por qué?",
    accentClass: "text-purple-300 border-purple-500/35",
    icon: <Compass className="w-4 h-4 text-purple-300" />,
  },
];

function parseToolActions(toolCallsJson: string | null): ToolActionLog[] {
  if (!toolCallsJson) return [];
  try {
    const parsed: unknown = JSON.parse(toolCallsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is ToolActionLog => {
      if (typeof item !== "object" || item === null) return false;
      const obj = item as Record<string, unknown>;
      return typeof obj.name === "string" && typeof obj.summary === "string";
    });
  } catch {
    return [];
  }
}

function renderInlineMarkdown(line: string, prefix: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)]+)/g);
  return parts.map((seg, idx) => {
    if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) {
      return (
        <strong key={`${prefix}-b-${idx}`} className="text-white font-semibold">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    if (seg.startsWith("`") && seg.endsWith("`") && seg.length > 2) {
      return (
        <code
          key={`${prefix}-c-${idx}`}
          className="px-1.5 py-0.5 rounded-sm bg-[#0c0a16] border border-[#2f294a] text-amber-300 font-mono text-[12px]"
        >
          {seg.slice(1, -1)}
        </code>
      );
    }
    if (/^https?:\/\//.test(seg)) {
      return (
        <a
          key={`${prefix}-u-${idx}`}
          href={seg}
          target="_blank"
          rel="noopener noreferrer"
          className="text-cyan-300 hover:text-cyan-200 underline underline-offset-2 break-all"
        >
          {seg}
        </a>
      );
    }
    return <React.Fragment key={`${prefix}-t-${idx}`}>{seg}</React.Fragment>;
  });
}

function renderMessageBody(content: string): React.ReactNode {
  const lines = content.split("\n");
  return (
    <div className="space-y-2">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={`sp-${idx}`} className="h-1" />;
        }
        const bulletMatch = line.match(/^(\s*[-*]|\s*\d+\.)\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={`li-${idx}`} className="flex items-start gap-2 pl-1">
              <span className="text-purple-400 mt-0.5 flex-shrink-0">•</span>
              <span className="leading-relaxed">
                {renderInlineMarkdown(bulletMatch[2], `li-${idx}`)}
              </span>
            </div>
          );
        }
        if (
          line.startsWith("### ") ||
          line.startsWith("## ") ||
          line.startsWith("# ")
        ) {
          const clean = line.replace(/^#{1,3}\s+/, "");
          return (
            <h4
              key={`hd-${idx}`}
              className="font-silk text-xs text-purple-200 font-bold pt-1.5 tracking-wide"
            >
              {clean}
            </h4>
          );
        }
        return (
          <p key={`p-${idx}`} className="leading-relaxed">
            {renderInlineMarkdown(line, `p-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}

export const Chron0v4ChatArea: React.FC<Chron0v4ChatAreaProps> = ({
  activeSessionId,
  activeSessionTitle,
  messages,
  memoryCount,
  todayStr,
  habitsDoneCount,
  habitsTotalCount,
  pendingTasksCount,
  upcomingWeekEventsCount,
  isLoadingMessages,
  isSending,
  errorMsg,
  bannerMsg,
  inputText,
  focusTrigger,
  isSidebarCollapsedDesktop,
  isMyDayOpen,
  webSearchEnabled,
  isTogglingWebSearch,
  savedSources,
  voice,
  onOpenSidebarMobile,
  onExpandSidebarDesktop,
  onToggleMyDay,
  onOpenMemory,
  onToggleWebSearch,
  onOpenAgentProfile,
  onSaveCitation,
  onInputTextChange,
  onSendMessage,
}) => {
  const [isDictating, setIsDictating] = useState<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending, voice.liveUserTranscript, voice.liveAssistantTranscript]);

  useEffect(() => {
    if (focusTrigger > 0) {
      textareaRef.current?.focus();
    }
  }, [focusTrigger]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || isSending) return;
    const msgToSend = inputText.trim();
    onInputTextChange("");
    sound.playDropMind();
    await onSendMessage(msgToSend);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handleToggleDictation = () => {
    sound.playClick();
    const win = window as WindowSpeech;
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec || isDictating) {
      setIsDictating(false);
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = voice.voiceLanguage;
      recognition.interimResults = true;
      recognition.continuous = false;

      recognition.onstart = () => setIsDictating(true);
      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          parts.push(event.results[i][0].transcript);
        }
        onInputTextChange(parts.join(""));
      };
      recognition.onerror = () => setIsDictating(false);
      recognition.onend = () => setIsDictating(false);
      recognition.start();
    } catch {
      setIsDictating(false);
    }
  };

  const showWelcomeScreen =
    !activeSessionId && messages.length === 0 && !isSending && !isLoadingMessages;

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[#0c0c12]">
      {/* Refined Top Header */}
      <header className="min-h-14 py-1.5 border-b border-[#211e33] bg-[#0e0d16]/95 backdrop-blur-md px-3 sm:px-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-[200px] flex-1 overflow-hidden">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onOpenSidebarMobile();
            }}
            className="md:hidden p-1.5 rounded-sm text-purple-300 hover:text-white hover:bg-[#1a172c] flex-shrink-0"
            title="Abrir historial de sesiones"
            aria-label="Abrir historial de sesiones"
          >
            <Menu className="w-4 h-4" />
          </button>

          {isSidebarCollapsedDesktop && (
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onExpandSidebarDesktop();
              }}
              className="hidden md:inline-flex p-1.5 rounded-sm text-purple-300 hover:text-white hover:bg-[#1a172c] flex-shrink-0 cursor-pointer"
              title="Mostrar barra de conversaciones"
              aria-label="Mostrar barra de conversaciones"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}

          <div className="min-w-0 flex-1 flex items-center gap-2 overflow-hidden">
            <div className="w-6 h-6 rounded-sm bg-[#1b1631] border border-[#6d28d9]/80 flex items-center justify-center flex-shrink-0">
              <Bot className="w-3.5 h-3.5 text-purple-300" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="font-chat text-[13px] font-semibold text-white truncate">
                {activeSessionTitle || "Chron_0V4"}
              </h1>
            </div>
            <AgentBadge
              agentId="CHRON-PRIME"
              onClick={onOpenAgentProfile}
              pulse={isSending}
              size="xs"
            />
            {bannerMsg && (
              <span className="pixel-tag text-[8px] py-0 px-1.5 bg-emerald-950/80 border-emerald-400 text-emerald-200 hidden 2xl:inline-block flex-shrink-0">
                {bannerMsg}
              </span>
            )}
          </div>
        </div>

        {/* Voice + Memory + My Day Toggle */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={voice.onToggleVoiceCall}
            disabled={voice.voiceStatus === "connecting"}
            className={`cyber-btn text-[10px] py-1.5 px-2 xl:px-2.5 inline-flex items-center gap-1.5 ${
              voice.voiceEngine !== "off"
                ? "bg-rose-900/80 border-rose-400 text-white shadow-[0_0_12px_rgba(244,63,94,0.4)]"
                : "border-cyan-500/60 bg-cyan-950/55 text-cyan-200 hover:border-cyan-300"
            }`}
            title="Hablar en directo por voz con Chron_0V4"
          >
            {voice.voiceEngine !== "off" ? (
              <PhoneOff className="w-3.5 h-3.5" />
            ) : (
              <Phone className="w-3.5 h-3.5" />
            )}
            <span className="hidden 2xl:inline">
              {voice.voiceStatus === "connecting"
                ? "CONECTANDO..."
                : voice.voiceEngine !== "off"
                ? "COLGAR VOZ"
                : "HABLAR EN VIVO"}
            </span>
            <span className="hidden sm:inline 2xl:hidden">
              {voice.voiceStatus === "connecting"
                ? "..."
                : voice.voiceEngine !== "off"
                ? "COLGAR"
                : "VOZ"}
            </span>
          </button>

          {voice.voiceEngine !== "off" && (
            <button
              type="button"
              onClick={voice.onToggleMicMute}
              className={`cyber-btn text-[10px] py-1.5 px-2 inline-flex items-center gap-1 ${
                voice.isMicMuted
                  ? "bg-amber-950/80 border-amber-400 text-amber-200"
                  : "border-emerald-500/50 text-emerald-200"
              }`}
              title={voice.isMicMuted ? "Activar micrófono" : "Silenciar micrófono"}
            >
              {voice.isMicMuted ? (
                <MicOff className="w-3 h-3" />
              ) : (
                <Mic className="w-3 h-3" />
              )}
              <span className="hidden xl:inline">
                {voice.isMicMuted ? "MUTE" : "MIC"}
              </span>
            </button>
          )}

          {voice.voiceStatus === "speaking" && (
            <button
              type="button"
              onClick={voice.onInterruptSpeech}
              className="cyber-btn text-[10px] py-1.5 px-2 inline-flex items-center gap-1 border-amber-500/60 text-amber-200"
              title="Interrumpir locución"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              <span className="hidden xl:inline">CALLAR</span>
            </button>
          )}

          <div className="hidden sm:flex items-center bg-[#12101d] border border-[#2b2644] text-[9px] font-silk">
            {(["es-ES", "en-US"] as const).map((langCode) => (
              <button
                key={langCode}
                type="button"
                onClick={() => {
                  sound.playClick();
                  voice.onChangeVoiceLanguage(langCode);
                }}
                className={`px-1.5 py-1 transition-colors cursor-pointer ${
                  voice.voiceLanguage === langCode
                    ? "bg-purple-700 text-white"
                    : "text-purple-300/70 hover:text-white"
                }`}
              >
                {langCode === "es-ES" ? "ES" : "EN"}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={voice.onToggleAutoSpeak}
            className={`hidden 2xl:inline-flex p-1.5 border text-[10px] items-center gap-1 cursor-pointer ${
              voice.autoSpeakReplies
                ? "bg-emerald-950/75 border-emerald-400 text-emerald-200"
                : "bg-[#12101d] border-[#2b2644] text-purple-300/75 hover:text-white"
            }`}
            title="Lectura automática en voz alta (TTS)"
          >
            {voice.autoSpeakReplies ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span className="font-silk text-[8px]">TTS</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onOpenMemory();
            }}
            className="cyber-btn text-[10px] py-1.5 px-2 2xl:px-2.5 inline-flex items-center gap-1 border-emerald-500/45 text-emerald-200"
            title="Abrir memoria persistente"
          >
            <Brain className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden 2xl:inline">MEMORIA</span>
            <span>({memoryCount})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onToggleMyDay();
            }}
            className={`cyber-btn text-[10px] py-1.5 px-2 xl:px-2.5 inline-flex items-center gap-1.5 ${
              isMyDayOpen
                ? "border-purple-400 bg-[#22193d] text-white"
                : "border-[#363052] text-purple-200"
            }`}
            title={isMyDayOpen ? "Ocultar panel Mi Día" : "Mostrar panel Mi Día"}
          >
            <PanelRight className="w-3.5 h-3.5 text-purple-300" />
            <span className="hidden sm:inline">Mi Día</span>
          </button>
        </div>
      </header>

      {/* Live Voice HUD */}
      {(voice.voiceEngine !== "off" ||
        voice.voiceStatus === "connecting" ||
        voice.voiceNotice) && (
        <div className="border-b border-cyan-500/35 bg-[#0e1522] px-4 py-2.5">
          <div className="max-w-3xl mx-auto space-y-1 text-xs font-mono">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-cyan-200 font-bold">
                <Radio
                  className={`w-3.5 h-3.5 ${
                    voice.voiceStatus === "speaking" ||
                    voice.voiceStatus === "listening"
                      ? "text-emerald-400 animate-pulse"
                      : "text-cyan-300"
                  }`}
                />
                <span>
                  {voice.voiceStatus === "connecting"
                    ? "CONECTANDO AUDIO..."
                    : voice.voiceStatus === "speaking"
                    ? "CHRON_0V4 HABLANDO..."
                    : voice.voiceStatus === "thinking"
                    ? "PROCESANDO RESPUESTA..."
                    : voice.voiceStatus === "listening"
                    ? voice.isMicMuted
                      ? "MICRÓFONO SILENCIADO"
                      : "ESCUCHANDO EN VIVO..."
                    : "ESTADO DE VOZ"}
                </span>
              </div>

              {voice.voiceEngine !== "off" && (
                <span className="pixel-tag text-[8px] bg-cyan-950 border-cyan-400 text-cyan-200">
                  {voice.voiceEngine === "gemini_live"
                    ? "GEMINI LIVE AUDIO"
                    : "VOZ NAVEGADOR"}
                </span>
              )}
            </div>

            {voice.voiceNotice && (
              <p className="text-[11px] text-amber-200/95">{voice.voiceNotice}</p>
            )}
            {voice.liveUserTranscript && (
              <p className="text-[11px] text-purple-100">
                <strong className="text-cyan-300">Tú:</strong>{" "}
                {voice.liveUserTranscript}
              </p>
            )}
            {voice.liveAssistantTranscript && (
              <p className="text-[11px] text-emerald-200">
                <strong className="text-emerald-400">Chron_0V4:</strong>{" "}
                {voice.liveAssistantTranscript}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Center Scrollable Feed or Welcome Screen */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        {isLoadingMessages ? (
          <div className="max-w-3xl mx-auto py-16 text-center text-xs font-mono text-purple-300/70">
            Cargando conversación...
          </div>
        ) : showWelcomeScreen ? (
          <div className="max-w-2xl mx-auto min-h-full flex flex-col justify-center py-6 space-y-7 animate-fade-in">
            <div className="space-y-3 text-center">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#171429] border border-[#3a2f63] text-[10px] font-silk text-purple-200">
                <Sparkles className="w-3 h-3 text-purple-400" />
                <span>CHRON_0V4 · ASISTENTE DE VIDA Y FOCO</span>
              </div>

              <h2 className="font-chat text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                ¿Cómo organizamos hoy, Yoi?
              </h2>

              <p className="font-chat text-sm text-purple-200/70 max-w-lg mx-auto leading-relaxed">
                Cuéntame qué tienes en mente y ordenamos tu día, la semana, tus
                hábitos o el siguiente paso clave con tu memoria siempre activa.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <span className="px-2.5 py-1 rounded-sm bg-[#141222] border border-[#292543] text-[11px] font-mono text-emerald-300">
                  {habitsDoneCount}/{habitsTotalCount} hábitos hoy
                </span>
                <span className="px-2.5 py-1 rounded-sm bg-[#141222] border border-[#292543] text-[11px] font-mono text-purple-200">
                  {pendingTasksCount} tareas pendientes
                </span>
                <span className="px-2.5 py-1 rounded-sm bg-[#141222] border border-[#292543] text-[11px] font-mono text-cyan-300">
                  {upcomingWeekEventsCount} eventos próximos
                </span>
                {todayStr && (
                  <span className="px-2.5 py-1 rounded-sm bg-[#141222] border border-[#292543] text-[11px] font-mono text-purple-300/75">
                    {todayStr}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {WELCOME_STARTERS.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  disabled={isSending}
                  onClick={() => {
                    sound.playDropMind();
                    void onSendMessage(card.prompt);
                  }}
                  className="chron-card rounded-sm p-4 text-left space-y-2 cursor-pointer disabled:opacity-50"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`p-1.5 rounded-sm bg-[#100e1c] border ${card.accentClass}`}
                    >
                      {card.icon}
                    </span>
                    <span className="font-chat text-sm font-semibold text-white">
                      {card.title}
                    </span>
                  </div>
                  <p className="font-chat text-xs text-purple-200/70 leading-relaxed">
                    {card.subtitle}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-4">
            {messages.map((msg) => {
              const isUser = msg.role === "USER";
              const tools = parseToolActions(msg.toolCallsJson);

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isUser ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`rounded-sm p-3.5 sm:p-4 font-chat text-[14px] max-w-[92%] sm:max-w-[85%] border ${
                      isUser
                        ? "bg-[#22183f] border-[#6d28d9]/80 text-white"
                        : "bg-[#141222] border-[#292442] text-[#e7e5f5]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4 mb-1.5 text-[10px] font-silk">
                      <span
                        className={
                          isUser ? "text-purple-200" : "text-emerald-300"
                        }
                      >
                        {isUser ? "YOIDER" : "CHRON_0V4"}
                      </span>
                      <span className="font-mono text-purple-300/55">
                        {formatTimeShort(msg.createdAt)}
                      </span>
                    </div>

                    {renderMessageBody(msg.content)}

                    {tools.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-[#292442] flex flex-wrap gap-1.5">
                        {tools.map((tool, idx) => (
                          <span
                            key={`${msg.id}-tool-${idx}`}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[10px] font-mono border ${
                              tool.ok
                                ? "bg-emerald-950/60 border-emerald-500/45 text-emerald-200"
                                : "bg-rose-950/60 border-rose-500/45 text-rose-200"
                            }`}
                          >
                            <Zap className="w-2.5 h-2.5" />
                            {tool.delegatedTo && (
                              <span className="px-1 bg-purple-950/90 border border-purple-400/60 text-purple-200 text-[9px]">
                                {tool.delegatedTo}
                              </span>
                            )}
                            <span>{tool.summary}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {!isUser && (
                      <WebCitationsBar
                        citationsJson={msg.citationsJson}
                        savedSources={savedSources}
                        sessionId={activeSessionId}
                        onSaveCitation={onSaveCitation}
                      />
                    )}
                  </div>
                </div>
              );
            })}

            {isSending && (
              <div className="flex items-start">
                <div className="rounded-sm p-3.5 bg-[#141222] border border-[#3a2f63] text-purple-200 text-xs font-chat flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-purple-400 animate-spin" />
                  <span>
                    Chron_0V4 está revisando tu día, hábitos y memoria...
                  </span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Bottom Composer */}
      <div className="border-t border-[#211e33] bg-[#0e0d16] px-4 sm:px-6 py-3">
        <div className="max-w-3xl mx-auto space-y-2">
          {errorMsg && (
            <div className="px-3 py-2 rounded-sm bg-rose-950/75 border border-rose-500/60 text-xs font-chat text-rose-200">
              {errorMsg}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-2 bg-[#141222] border border-[#2f294a] focus-within:border-[#7c3aed] rounded-sm p-2 transition-colors"
          >
            <textarea
              ref={textareaRef}
              value={inputText}
              onChange={(e) => onInputTextChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                webSearchEnabled
                  ? "Búsqueda web activa: pregunta datos recientes o pide guardar fuentes..."
                  : "Escribe a Chron_0V4 para organizar tu día, revisar hábitos o pedir consejo..."
              }
              rows={2}
              disabled={isSending}
              className="flex-1 bg-transparent px-2 py-1 font-chat text-sm text-white placeholder-purple-300/45 focus:outline-none resize-none"
            />

            <button
              type="button"
              onClick={onToggleWebSearch}
              disabled={isTogglingWebSearch}
              aria-pressed={webSearchEnabled}
              title={
                webSearchEnabled
                  ? "Búsqueda web activa en este chat (clic para desactivar)"
                  : "Activar búsqueda web en este chat"
              }
              className={`px-2.5 py-2 rounded-sm border text-[11px] font-mono inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                webSearchEnabled
                  ? "bg-cyan-950/75 border-cyan-400/75 text-cyan-200 shadow-[0_0_10px_rgba(34,211,238,0.2)]"
                  : "bg-[#1a172c] border-[#312b4e] text-purple-300/75 hover:text-white"
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{webSearchEnabled ? "Web ON" : "Web OFF"}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleDictation}
              title="Dictar por voz"
              aria-label="Dictar por voz"
              className={`p-2 rounded-sm border transition-colors cursor-pointer ${
                isDictating
                  ? "bg-rose-900 border-rose-400 text-white animate-pulse"
                  : "bg-[#1a172c] border-[#312b4e] text-purple-300 hover:text-white"
              }`}
            >
              {isDictating ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>

            <button
              type="submit"
              disabled={isSending || !inputText.trim()}
              title="Enviar mensaje (Enter)"
              aria-label="Enviar mensaje (Enter)"
              className="p-2.5 rounded-sm bg-[#7c3aed] hover:bg-[#8b5cf6] disabled:opacity-40 text-white transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
