"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { AgentId, AgentTopologySnapshot } from "@/types";
import { AgentTopologyGraph } from "./AgentTopologyGraph";
import { sound } from "@/lib/audio";
import {
  Activity,
  ArrowLeft,
  Brain,
  Check,
  Copy,
  Loader2,
  Menu,
  Network,
  PanelLeft,
  Pause,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  Wrench,
} from "lucide-react";

interface AgentTopologyPanelProps {
  isSidebarCollapsedDesktop: boolean;
  onOpenSidebarMobile: () => void;
  onExpandSidebarDesktop: () => void;
  onBackToChat: () => void;
  onDataMutatedFromProbe?: (flags: {
    clientsMutated?: boolean;
    companiesMutated?: boolean;
    tasksMutated?: boolean;
    habitsMutated?: boolean;
    eventsMutated?: boolean;
  }) => void;
}

export const AgentTopologyPanel: React.FC<AgentTopologyPanelProps> = ({
  isSidebarCollapsedDesktop,
  onOpenSidebarMobile,
  onExpandSidebarDesktop,
  onBackToChat,
  onDataMutatedFromProbe,
}) => {
  const [snapshot, setSnapshot] = useState<AgentTopologySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [livePolling, setLivePolling] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string>("CHRON-PRIME");
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const [probeText, setProbeText] = useState("");
  const [sendingProbe, setSendingProbe] = useState(false);
  const [probeFeedback, setProbeFeedback] = useState<string | null>(null);

  const fetchTopology = useCallback(async () => {
    try {
      const res = await fetch("/api/agents/topology");
      const data = (await res.json()) as {
        success?: boolean;
        topology?: AgentTopologySnapshot;
      };
      if (res.ok && data.success && data.topology) {
        setSnapshot(data.topology);
      }
    } catch (err) {
      console.error("Error fetching agent topology:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void fetchTopology();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchTopology]);

  useEffect(() => {
    if (!livePolling) return;
    const timer = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      void fetchTopology();
    }, 1500);
    return () => clearInterval(timer);
  }, [livePolling, fetchTopology]);

  const selectedProfile =
    snapshot?.agents.find((a) => a.id === selectedNodeId) ?? null;
  const selectedLive =
    selectedProfile && snapshot
      ? snapshot.nodesState[selectedProfile.id]
      : null;

  const handleCopyPrompt = async (text: string) => {
    sound.playClick();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleRunLiveProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = probeText.trim();
    if (!prompt || sendingProbe) return;

    sound.playClick();
    setSendingProbe(true);
    setProbeFeedback(null);

    try {
      // Find existing global session or create one cleanly
      const sessRes = await fetch("/api/networking/chat/sessions");
      const sessData = (await sessRes.json()) as {
        success?: boolean;
        sessions?: Array<{ id: string }>;
      };
      let targetSessionId = sessData.sessions?.[0]?.id ?? null;

      if (!targetSessionId) {
        const createRes = await fetch("/api/networking/chat/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "Orquestador en Vivo",
            contextTag: "COPILOT",
            skipWelcomeMessage: true,
          }),
        });
        const created = (await createRes.json()) as {
          session?: { id: string };
        };
        targetSessionId = created.session?.id ?? null;
      }

      if (!targetSessionId) {
        setProbeFeedback("No se pudo abrir sesión para probar el orquestador.");
        return;
      }

      // Start immediate topology polling while Gemini executes
      setTimeout(() => void fetchTopology(), 350);

      const msgRes = await fetch("/api/networking/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: targetSessionId,
          content: prompt,
          activeTab: "overview",
        }),
      });
      const msgData = (await msgRes.json()) as {
        success?: boolean;
        error?: string;
        operatedByAgent?: AgentId;
        delegatedAgents?: AgentId[];
        clientsMutated?: boolean;
        companiesMutated?: boolean;
        tasksMutated?: boolean;
        habitsMutated?: boolean;
        eventsMutated?: boolean;
        assistantMessage?: { content: string };
      };

      await fetchTopology();

      if (!msgRes.ok || !msgData.success) {
        setProbeFeedback(msgData.error || "Error ejecutando prueba en vivo.");
        return;
      }

      setProbeText("");
      const delegated =
        msgData.delegatedAgents && msgData.delegatedAgents.length > 0
          ? ` -> Delegado a ${msgData.delegatedAgents.join(", ")}`
          : "";
      setProbeFeedback(
        `Ejecutado por ${msgData.operatedByAgent || "CHRON-PRIME"}${delegated}: ${(
          msgData.assistantMessage?.content || ""
        ).slice(0, 160)}`
      );

      onDataMutatedFromProbe?.({
        clientsMutated: msgData.clientsMutated,
        companiesMutated: msgData.companiesMutated,
        tasksMutated: msgData.tasksMutated,
        habitsMutated: msgData.habitsMutated,
        eventsMutated: msgData.eventsMutated,
      });
    } catch (err) {
      console.error("Live probe error:", err);
      setProbeFeedback("Error de red probando orquestador.");
    } finally {
      setSendingProbe(false);
    }
  };

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col bg-[#0c0c12] overflow-hidden">
      {/* Header */}
      <header className="px-4 py-3 border-b border-[#252239] bg-[#100f1b] flex flex-wrap items-center justify-between gap-2.5 flex-shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebarMobile}
            className="md:hidden p-1.5 text-purple-300 hover:text-white hover:bg-[#1c192d]"
            aria-label="Abrir menú"
          >
            <Menu className="w-4 h-4" />
          </button>

          {isSidebarCollapsedDesktop && (
            <button
              type="button"
              onClick={onExpandSidebarDesktop}
              className="hidden md:inline-flex p-1.5 text-purple-300 hover:text-white hover:bg-[#1c192d]"
              title="Mostrar barra lateral"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}

          <div className="flex items-center gap-2 min-w-0">
            <Network className="w-4 h-4 text-cyan-400 flex-shrink-0" />
            <h1 className="font-silk text-xs sm:text-sm text-white tracking-wider truncate">
              TOPOLOGÍA IA EN VIVO
            </h1>
            <span className="pixel-tag text-[9px] border-purple-500/55 bg-[#1c1633] text-purple-200 hidden sm:inline-flex">
              ORQUESTADOR + 4 DEPT.
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setLivePolling((prev) => !prev);
            }}
            className={`cyber-btn text-[10px] py-1 px-2.5 gap-1.5 ${
              livePolling
                ? "border-emerald-500/60 bg-emerald-950/50 text-emerald-200"
                : "border-amber-500/60 bg-amber-950/50 text-amber-200"
            }`}
          >
            {livePolling ? (
              <Pause className="w-3 h-3" />
            ) : (
              <Play className="w-3 h-3" />
            )}
            <span>{livePolling ? "EN VIVO · 1.5s" : "PAUSADO"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              void fetchTopology();
            }}
            className="cyber-btn text-[10px] py-1 px-2.5 gap-1.5"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Refrescar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onBackToChat();
            }}
            className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver al Chat</span>
          </button>
        </div>
      </header>

      {/* Main Split: Graph + Inspector */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left/Center Graph + Live Probe + Trace Feed */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-hidden">
            {loading && !snapshot ? (
              <div className="h-full flex items-center justify-center gap-2 text-xs text-purple-200">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                <span>Cargando topología multi-agente...</span>
              </div>
            ) : snapshot ? (
              <AgentTopologyGraph
                agents={snapshot.agents}
                nodesState={snapshot.nodesState}
                edges={snapshot.activeEdges}
                selectedNodeId={selectedNodeId}
                onSelectNode={setSelectedNodeId}
              />
            ) : null}
          </div>

          {/* Inline Live Orchestrator Test Bar + Feed */}
          <div className="border-t border-[#252239] bg-[#0e0d18] p-3 space-y-2.5 flex-shrink-0">
            <form
              onSubmit={handleRunLiveProbe}
              className="flex flex-wrap sm:flex-nowrap items-center gap-2"
            >
              <input
                type="text"
                value={probeText}
                onChange={(e) => setProbeText(e.target.value)}
                placeholder='Probar Orquestador en vivo (ej. "Añade un entregable de foto para Alipapa y crea tarea de revisar Gmail")'
                className="flex-1 min-w-0 bg-[#151324] border border-[#2f2a4c] focus:border-cyan-400 px-3 py-1.5 text-xs font-chat text-white outline-none"
              />
              <button
                type="submit"
                disabled={sendingProbe || !probeText.trim()}
                className="cyber-btn cyber-btn-accent text-[11px] gap-1.5 disabled:opacity-60"
              >
                {sendingProbe ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{sendingProbe ? "Orquestando..." : "Probar en vivo"}</span>
              </button>
            </form>

            {probeFeedback && (
              <div className="px-2.5 py-1.5 bg-[#12202c] border border-cyan-500/45 text-[11px] font-chat text-cyan-100">
                {probeFeedback}
              </div>
            )}

            {/* Live Execution Trace Feed */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-silk text-purple-300/75 uppercase">
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="w-3 h-3 text-cyan-400" />
                  <span>Registro en Vivo (Últimas ejecuciones)</span>
                </span>
                <span className="font-mono">
                  {snapshot?.recentRuns.length ?? 0} trazas
                </span>
              </div>
              <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                {!snapshot || snapshot.recentRuns.length === 0 ? (
                  <div className="text-[11px] font-chat text-purple-300/55 py-1">
                    Aún no hay ejecuciones registradas desde este despliegue. Lanza un prompt arriba o chatea en cualquier pestaña.
                  </div>
                ) : (
                  snapshot.recentRuns.slice(0, 8).map((run) => {
                    const timeStr = new Date(run.startedAt).toLocaleTimeString(
                      "es-ES",
                      { hour: "2-digit", minute: "2-digit", second: "2-digit" }
                    );
                    return (
                      <div
                        key={run.id}
                        className="px-2.5 py-1 bg-[#141222] border border-[#25213d] flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono"
                      >
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <span className="text-purple-300/60">{timeStr}</span>
                          {run.delegatedFrom && (
                            <span className="text-emerald-300">
                              {run.delegatedFrom} -&gt;
                            </span>
                          )}
                          <span className="text-cyan-200 font-semibold">
                            {run.agentId}
                          </span>
                          <span
                            className={`px-1 border text-[8px] ${
                              run.status === "RUNNING"
                                ? "border-cyan-400 text-cyan-200 animate-pulse"
                                : run.status === "ERROR"
                                ? "border-rose-400 text-rose-200"
                                : "border-emerald-500/50 text-emerald-200"
                            }`}
                          >
                            {run.status}
                          </span>
                          <span className="font-chat text-purple-100/80 truncate max-w-[320px]">
                            {run.triggerSummary}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-purple-300/70">
                          {run.toolsUsed.length > 0 && (
                            <span className="truncate max-w-[180px]">
                              [{run.toolsUsed.join(", ")}]
                            </span>
                          )}
                          {run.durationMs !== null && (
                            <span>{run.durationMs}ms</span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Node Inspector */}
        <aside className="w-full lg:w-88 xl:w-96 border-t lg:border-t-0 lg:border-l border-[#252239] bg-[#100f1b] overflow-y-auto p-4 space-y-4 flex-shrink-0">
          {selectedNodeId === "SCHEMA-3D" ? (
            <div className="space-y-3 text-xs font-chat">
              <h2 className="font-silk text-xs text-cyan-300 uppercase">
                Esquema DB 3D (Solo Lectura)
              </h2>
              <p className="text-purple-100/85 leading-relaxed">
                Visualizador WebGL retro 32/64 bits de todas las tablas y relaciones reales en PostgreSQL. No ejecuta herramientas ni modifica datos.
              </p>
            </div>
          ) : selectedProfile ? (
            <div className="space-y-4 text-xs font-chat">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-silk text-xs text-white">
                    {selectedProfile.codename}
                  </span>
                  <span
                    className={`pixel-tag text-[8px] ${
                      selectedLive?.status === "RUNNING"
                        ? "border-cyan-400 bg-cyan-950 text-cyan-200"
                        : "border-emerald-500/50 bg-emerald-950/60 text-emerald-200"
                    }`}
                  >
                    {selectedLive?.runsLast24h ?? 0} ejecuciones (24h)
                  </span>
                </div>
                <p className="text-[11px] text-purple-200/80">
                  {selectedProfile.title} · {selectedProfile.department}
                </p>
              </div>

              <div className="notion-box p-3 space-y-1.5">
                <div className="font-silk text-[10px] text-cyan-300 uppercase">
                  Misión del Bot
                </div>
                <p className="text-purple-100/90 leading-relaxed">
                  {selectedProfile.mission}
                </p>
              </div>

              <div className="notion-box p-3 space-y-1.5">
                <div className="font-silk text-[10px] text-emerald-300 uppercase flex items-center gap-1.5">
                  <Brain className="w-3.5 h-3.5" />
                  <span>Forma de Pensar</span>
                </div>
                <ol className="list-decimal pl-4 space-y-1 text-purple-100/90">
                  {selectedProfile.thinkingProcess.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ol>
              </div>

              <div className="notion-box p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-silk text-[10px] text-purple-300 uppercase">
                    Prompt Maestro
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyPrompt(selectedProfile.masterPrompt)
                    }
                    className="cyber-btn text-[9px] py-0.5 px-2 gap-1"
                  >
                    {copiedPrompt ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedPrompt ? "Copiado" : "Copiar"}</span>
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-mono text-[10px] leading-relaxed bg-[#0a0912] border border-[#2a2445] p-2.5 text-purple-100">
                  {selectedProfile.masterPrompt}
                </pre>
              </div>

              <div className="notion-box p-3 space-y-1.5">
                <div className="font-silk text-[10px] text-amber-300 uppercase flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Herramientas ({selectedProfile.toolNames.length})</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {selectedProfile.toolNames.map((tool) => (
                    <span
                      key={tool}
                      className="text-[10px] font-mono px-1.5 py-0.5 bg-[#151226] border border-[#30294f] text-purple-200"
                    >
                      {tool}
                    </span>
                  ))}
                </div>
              </div>

              <div className="notion-box p-3 space-y-1.5 border-rose-500/40 bg-rose-950/15">
                <div className="font-silk text-[10px] text-rose-300 uppercase flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Guardrails</span>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-rose-100/90">
                  {selectedProfile.guardrails.map((g, idx) => (
                    <li key={idx}>{g}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
};
