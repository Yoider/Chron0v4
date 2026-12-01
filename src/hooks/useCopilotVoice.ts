"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  GoogleGenAI,
  Modality,
  type LiveServerMessage,
  type Session,
} from "@google/genai";
import type {
  ActiveTab,
  CopilotMutationFlags,
  ToolActionLog,
} from "@/types";
import {
  PcmAudioPlayer,
  speakBrowserText,
  startMicPcmCapture,
  stopBrowserSpeech,
  type MicCaptureController,
} from "@/lib/ai/voiceAudio";
import { sound } from "@/lib/audio";

export type VoiceEngineMode = "off" | "gemini_live" | "browser_voice";
export type VoiceCallStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "error";
export type VoiceLanguageCode = "es-ES" | "en-US";

interface SpeechRecognitionAlt {
  transcript: string;
}

interface SpeechRecognitionRes {
  isFinal: boolean;
  0: SpeechRecognitionAlt;
}

interface SpeechRecognitionEvt {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionRes>;
}

interface ContinuousSpeechRec {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvt) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface WindowWithContinuousSpeech extends Window {
  SpeechRecognition?: new () => ContinuousSpeechRec;
  webkitSpeechRecognition?: new () => ContinuousSpeechRec;
}

interface UseCopilotVoiceOptions {
  activeTab: ActiveTab;
  activeSessionId: string | null;
  onSendTextTurn: (
    content: string
  ) => Promise<{ ok: boolean; replyText?: string; error?: string }>;
  onPersistLiveTurn: (payload: {
    sessionId: string | null;
    userText: string;
    assistantText: string;
    toolActions: ToolActionLog[];
  }) => Promise<void>;
  onDataMutated?: (flags: CopilotMutationFlags) => void;
}

export function useCopilotVoice({
  activeTab,
  activeSessionId,
  onSendTextTurn,
  onPersistLiveTurn,
  onDataMutated,
}: UseCopilotVoiceOptions) {
  const [voiceEngine, setVoiceEngine] = useState<VoiceEngineMode>("off");
  const [voiceStatus, setVoiceStatus] = useState<VoiceCallStatus>("idle");
  const [voiceLanguage, setVoiceLanguage] =
    useState<VoiceLanguageCode>("es-ES");
  const [isMicMuted, setIsMicMuted] = useState<boolean>(false);
  const [autoSpeakReplies, setAutoSpeakReplies] = useState<boolean>(false);
  const [liveUserTranscript, setLiveUserTranscript] = useState<string>("");
  const [liveAssistantTranscript, setLiveAssistantTranscript] =
    useState<string>("");
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const isMicMutedRef = useRef<boolean>(false);
  const isClosingManuallyRef = useRef<boolean>(false);
  const voiceEngineRef = useRef<VoiceEngineMode>("off");
  const activeSessionIdRef = useRef<string | null>(activeSessionId);
  const voiceLangRef = useRef<VoiceLanguageCode>(voiceLanguage);

  const liveSessionRef = useRef<Session | null>(null);
  const micCaptureRef = useRef<MicCaptureController | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const speechRecRef = useRef<ContinuousSpeechRec | null>(null);

  const userTurnBufferRef = useRef<string>("");
  const assistantTurnBufferRef = useRef<string>("");
  const toolTurnBufferRef = useRef<ToolActionLog[]>([]);

  const onSendTextTurnRef = useRef(onSendTextTurn);
  const onPersistLiveTurnRef = useRef(onPersistLiveTurn);
  const onDataMutatedRef = useRef(onDataMutated);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  useEffect(() => {
    voiceEngineRef.current = voiceEngine;
  }, [voiceEngine]);

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  useEffect(() => {
    voiceLangRef.current = voiceLanguage;
  }, [voiceLanguage]);

  useEffect(() => {
    onSendTextTurnRef.current = onSendTextTurn;
  }, [onSendTextTurn]);

  useEffect(() => {
    onPersistLiveTurnRef.current = onPersistLiveTurn;
  }, [onPersistLiveTurn]);

  useEffect(() => {
    onDataMutatedRef.current = onDataMutated;
  }, [onDataMutated]);

  const cleanupVoiceResources = useCallback(() => {
    micCaptureRef.current?.stop();
    micCaptureRef.current = null;

    if (liveSessionRef.current) {
      try {
        liveSessionRef.current.close();
      } catch {
        // Ignore close errors
      }
      liveSessionRef.current = null;
    }

    if (speechRecRef.current) {
      try {
        speechRecRef.current.onend = null;
        speechRecRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      speechRecRef.current = null;
    }

    playerRef.current?.close();
    playerRef.current = null;
    stopBrowserSpeech();

    userTurnBufferRef.current = "";
    assistantTurnBufferRef.current = "";
    toolTurnBufferRef.current = [];
  }, []);

  const stopVoiceConversation = useCallback(() => {
    isClosingManuallyRef.current = true;
    cleanupVoiceResources();
    voiceEngineRef.current = "off";
    setVoiceEngine("off");
    setVoiceStatus("idle");
    setLiveUserTranscript("");
    setLiveAssistantTranscript("");
  }, [cleanupVoiceResources]);

  useEffect(() => {
    return () => {
      cleanupVoiceResources();
    };
  }, [cleanupVoiceResources]);

  const startBrowserVoiceLoop = useCallback((initialNotice?: string) => {
    const win = window as WindowWithContinuousSpeech;
    const RecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!RecCtor) {
      voiceEngineRef.current = "off";
      setVoiceEngine("off");
      setVoiceStatus("error");
      setVoiceNotice(
        initialNotice ||
          "Tu navegador no soporta reconocimiento de voz Web Speech y falta GEMINI_API_KEY para voz nativa."
      );
      return;
    }

    voiceEngineRef.current = "browser_voice";
    setVoiceEngine("browser_voice");
    if (initialNotice) {
      setVoiceNotice(initialNotice);
    }

    const startRecognizer = () => {
      if (voiceEngineRef.current !== "browser_voice") return;
      if (isMicMutedRef.current) {
        setVoiceStatus("listening");
        return;
      }

      const rec = new RecCtor();
      rec.lang = voiceLangRef.current;
      rec.interimResults = true;
      rec.continuous = false;
      speechRecRef.current = rec;

      let committedText = "";

      rec.onstart = () => {
        if (voiceEngineRef.current === "browser_voice") {
          setVoiceStatus("listening");
        }
      };

      rec.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            committedText = `${committedText} ${piece}`.trim();
          } else {
            interim = `${interim} ${piece}`.trim();
          }
        }
        setLiveUserTranscript((committedText || interim).trim());
      };

      rec.onerror = (evt) => {
        if (evt.error === "not-allowed" || evt.error === "service-not-allowed") {
          setVoiceNotice("Permiso de micrófono denegado en el navegador.");
          setVoiceStatus("error");
          voiceEngineRef.current = "off";
          setVoiceEngine("off");
        }
      };

      rec.onend = () => {
        if (voiceEngineRef.current !== "browser_voice") return;
        const spoken = committedText.trim();
        committedText = "";

        if (!spoken) {
          setTimeout(() => {
            if (voiceEngineRef.current === "browser_voice") {
              startRecognizer();
            }
          }, 250);
          return;
        }

        setVoiceStatus("thinking");
        setLiveAssistantTranscript("");

        void onSendTextTurnRef.current(spoken).then((result) => {
          if (voiceEngineRef.current !== "browser_voice") return;

          if (!result.ok) {
            setVoiceNotice(
              result.error ||
                "Configura GEMINI_API_KEY en .env para activar las respuestas habladas del asistente."
            );
            setVoiceStatus("error");
            voiceEngineRef.current = "off";
            setVoiceEngine("off");
            return;
          }

          const reply = result.replyText ?? "";
          setLiveAssistantTranscript(reply.slice(0, 260));
          setVoiceStatus("speaking");
          speakBrowserText(reply, voiceLangRef.current, () => {
            if (voiceEngineRef.current === "browser_voice") {
              setLiveUserTranscript("");
              startRecognizer();
            }
          });
        });
      };

      try {
        rec.start();
      } catch {
        setTimeout(() => {
          if (voiceEngineRef.current === "browser_voice") {
            startRecognizer();
          }
        }, 400);
      }
    };

    startRecognizer();
  }, []);

  const startVoiceConversation = useCallback(async () => {
    if (voiceEngineRef.current !== "off") {
      sound.playClick();
      setVoiceNotice(null);
      stopVoiceConversation();
      return;
    }

    sound.playClick();
    setVoiceNotice(null);
    setLiveUserTranscript("");
    setLiveAssistantTranscript("");
    setVoiceStatus("connecting");

    try {
      const tokenRes = await fetch("/api/copilot/live-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activeTab }),
      });
      const tokenData: {
        success?: boolean;
        mode?: "gemini_live" | "browser_voice";
        token?: string;
        model?: string;
        reason?: string;
        error?: string;
      } = await tokenRes.json();

      if (!tokenRes.ok || !tokenData.success) {
        throw new Error(tokenData.error || "No se pudo iniciar el modo voz.");
      }

      if (
        tokenData.mode !== "gemini_live" ||
        !tokenData.token ||
        !tokenData.model
      ) {
        startBrowserVoiceLoop(tokenData.reason);
        return;
      }

      const player = new PcmAudioPlayer(() => {
        if (voiceEngineRef.current === "gemini_live") {
          setVoiceStatus("listening");
        }
      });
      playerRef.current = player;

      const ai = new GoogleGenAI({
        apiKey: tokenData.token,
        httpOptions: { apiVersion: "v1alpha" },
      });

      const handleLiveMessage = (message: LiveServerMessage) => {
        const sc = message.serverContent;

        if (sc?.interrupted) {
          player.stopAndClear();
          setVoiceStatus("listening");
        }

        if (sc?.inputTranscription?.text) {
          userTurnBufferRef.current = `${userTurnBufferRef.current} ${sc.inputTranscription.text}`.trim();
          setLiveUserTranscript(userTurnBufferRef.current);
        }

        if (sc?.outputTranscription?.text) {
          assistantTurnBufferRef.current = `${assistantTurnBufferRef.current} ${sc.outputTranscription.text}`.trim();
          setLiveAssistantTranscript(assistantTurnBufferRef.current);
        }

        const parts = sc?.modelTurn?.parts;
        if (parts) {
          for (const part of parts) {
            if (
              part.inlineData?.data &&
              part.inlineData.mimeType?.startsWith("audio/")
            ) {
              setVoiceStatus("speaking");
              player.enqueueBase64Pcm(
                part.inlineData.data,
                part.inlineData.mimeType
              );
            }
          }
        }

        const calls = message.toolCall?.functionCalls;
        if (calls && calls.length > 0 && liveSessionRef.current) {
          setVoiceStatus("thinking");
          void Promise.all(
            calls.map(async (call) => {
              const name = call.name || "unknown";
              const args = (call.args ?? {}) as Record<string, unknown>;
              const res = await fetch("/api/copilot/tool", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name, args }),
              });
              const execData: {
                ok?: boolean;
                summary?: string;
                data?: unknown;
                error?: string;
                mutatedLeads?: boolean;
                mutatedMemory?: boolean;
                mutatedTasks?: boolean;
                mutatedHabits?: boolean;
                mutatedEvents?: boolean;
                mutatedDrops?: boolean;
              } = await res.json();

              const logItem: ToolActionLog = {
                name,
                args,
                ok: Boolean(execData.ok),
                summary: execData.summary ?? name,
                mutatedLeads: Boolean(execData.mutatedLeads),
                mutatedMemory: Boolean(execData.mutatedMemory),
                mutatedTasks: execData.mutatedTasks,
                mutatedHabits: execData.mutatedHabits,
                mutatedEvents: execData.mutatedEvents,
                mutatedDrops: execData.mutatedDrops,
              };
              toolTurnBufferRef.current.push(logItem);

              if (
                execData.mutatedLeads ||
                execData.mutatedMemory ||
                execData.mutatedTasks ||
                execData.mutatedHabits ||
                execData.mutatedEvents ||
                execData.mutatedDrops
              ) {
                sound.playHabitComplete();
                onDataMutatedRef.current?.({
                  leadsMutated: execData.mutatedLeads,
                  tasksMutated: execData.mutatedTasks,
                  habitsMutated: execData.mutatedHabits,
                  eventsMutated: execData.mutatedEvents,
                  dropsMutated: execData.mutatedDrops,
                });
              }

              return {
                id: call.id,
                name,
                response: {
                  ok: Boolean(execData.ok),
                  summary: execData.summary ?? "",
                  data: execData.data ?? null,
                  error: execData.error ?? null,
                },
              };
            })
          ).then((functionResponses) => {
            liveSessionRef.current?.sendToolResponse({ functionResponses });
          });
        }

        if (sc?.turnComplete) {
          const finalUser = userTurnBufferRef.current.trim();
          const finalAssistant = assistantTurnBufferRef.current.trim();
          const finalTools = [...toolTurnBufferRef.current];
          userTurnBufferRef.current = "";
          assistantTurnBufferRef.current = "";
          toolTurnBufferRef.current = [];

          if (finalUser || finalAssistant) {
            void onPersistLiveTurnRef.current({
              sessionId: activeSessionIdRef.current,
              userText: finalUser,
              assistantText: finalAssistant,
              toolActions: finalTools,
            });
          }
        }
      };

      isClosingManuallyRef.current = false;

      const session = await ai.live.connect({
        model: tokenData.model,
        config: {
          responseModalities: [Modality.AUDIO],
        },
        callbacks: {
          onopen: () => {
            voiceEngineRef.current = "gemini_live";
            setVoiceEngine("gemini_live");
            setVoiceStatus("listening");
          },
          onmessage: handleLiveMessage,
          onerror: (ev) => {
            const detail = ev?.message?.trim()
              ? `Error de conexión con Gemini Live: ${ev.message.trim()}`
              : "Se perdió la conexión de audio en directo con Gemini Live.";
            setVoiceNotice(detail);
            stopVoiceConversation();
          },
          onclose: (ev) => {
            if (isClosingManuallyRef.current) return;
            const detail = ev?.reason?.trim()
              ? `Gemini Live cerró la sesión (${ev.code}): ${ev.reason.trim()}`
              : `La sesión de voz Gemini Live se cerró inesperadamente${ev?.code ? ` (código ${ev.code})` : ""}.`;
            setVoiceNotice(detail);
            stopVoiceConversation();
          },
        },
      });

      liveSessionRef.current = session;

      const mic = await startMicPcmCapture(
        (base64Pcm16k) => {
          liveSessionRef.current?.sendRealtimeInput({
            audio: {
              data: base64Pcm16k,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        },
        () => isMicMutedRef.current
      );
      micCaptureRef.current = mic;
    } catch (err) {
      cleanupVoiceResources();
      voiceEngineRef.current = "off";
      setVoiceEngine("off");
      setVoiceStatus("error");
      setVoiceNotice(
        err instanceof Error
          ? err.message
          : "No se pudo conectar el audio en vivo."
      );
    }
  }, [activeTab, cleanupVoiceResources, startBrowserVoiceLoop, stopVoiceConversation]);

  const toggleMicMute = useCallback(() => {
    sound.playClick();
    setIsMicMuted((prev) => {
      const next = !prev;
      isMicMutedRef.current = next;
      if (voiceEngineRef.current === "browser_voice") {
        if (next) {
          speechRecRef.current?.stop();
        } else {
          try {
            speechRecRef.current?.start();
          } catch {
            // Will auto-restart on end
          }
        }
      }
      return next;
    });
  }, []);

  const interruptAssistantSpeech = useCallback(() => {
    sound.playClick();
    playerRef.current?.stopAndClear();
    stopBrowserSpeech();
    if (voiceEngineRef.current !== "off") {
      setVoiceStatus("listening");
    }
  }, []);

  const speakTypedReplyIfEnabled = useCallback(
    (text: string) => {
      if (!autoSpeakReplies || voiceEngineRef.current !== "off") return;
      speakBrowserText(text, voiceLangRef.current);
    },
    [autoSpeakReplies]
  );

  return {
    voiceEngine,
    voiceStatus,
    voiceLanguage,
    isMicMuted,
    autoSpeakReplies,
    liveUserTranscript,
    liveAssistantTranscript,
    voiceNotice,
    setVoiceLanguage,
    setAutoSpeakReplies,
    startVoiceConversation,
    stopVoiceConversation,
    toggleMicMute,
    interruptAssistantSpeech,
    speakTypedReplyIfEnabled,
  };
}
