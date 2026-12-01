"use client";

import React, { useState } from "react";
import type { AgentProfileInfo } from "@/types";
import { sound } from "@/lib/audio";
import {
  Brain,
  Check,
  Copy,
  Network,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";

interface AgentProfileModalProps {
  agent: AgentProfileInfo;
  onClose: () => void;
  onOpenTopology?: () => void;
}

export const AgentProfileModal: React.FC<AgentProfileModalProps> = ({
  agent,
  onClose,
  onOpenTopology,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyPrompt = async () => {
    sound.playClick();
    try {
      await navigator.clipboard.writeText(agent.masterPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="agent-profile-title"
    >
      <div className="notion-box-purple max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden bg-[#100f1b]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#2a2445] flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: agent.accentColor }}
              />
              <h2
                id="agent-profile-title"
                className="font-silk text-sm text-white tracking-wider"
              >
                {agent.codename}
              </h2>
              <span className="pixel-tag text-[9px] border-purple-500/60 bg-[#1e1738] text-purple-200">
                {agent.department}
              </span>
            </div>
            <p className="font-chat text-xs text-purple-200/80">
              {agent.title}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onClose();
            }}
            className="p-1 text-purple-300/75 hover:text-white cursor-pointer"
            aria-label="Cerrar ficha del agente"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs font-chat">
          {/* Mission + Operated Views */}
          <div className="notion-box p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 font-silk text-[10px] text-cyan-300 uppercase">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Misión & Alcance</span>
            </div>
            <p className="text-purple-100 leading-relaxed">{agent.mission}</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {agent.operatedViews.map((view) => (
                <span
                  key={view}
                  className="pixel-tag text-[9px] border-cyan-500/45 bg-cyan-950/50 text-cyan-200"
                >
                  {view}
                </span>
              ))}
            </div>
          </div>

          {/* Thinking Process */}
          <div className="notion-box p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 font-silk text-[10px] text-emerald-300 uppercase">
              <Brain className="w-3.5 h-3.5" />
              <span>Forma de Pensar (Cadena de Razonamiento)</span>
            </div>
            <ol className="space-y-1.5 pl-4 list-decimal text-purple-100/90">
              {agent.thinkingProcess.map((step, idx) => (
                <li key={idx} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>
          </div>

          {/* Master Prompt */}
          <div className="notion-box p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-silk text-[10px] text-purple-300 uppercase">
                Prompt Maestro Real (Injected en Runtime)
              </span>
              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                className="cyber-btn text-[10px] py-0.5 px-2 gap-1"
              >
                {copied ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copied ? "Copiado" : "Copiar prompt"}</span>
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed bg-[#0a0912] border border-[#292344] p-3 text-purple-100">
              {agent.masterPrompt}
            </pre>
          </div>

          {/* Authorized Tools */}
          <div className="notion-box p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 font-silk text-[10px] text-amber-300 uppercase">
              <Wrench className="w-3.5 h-3.5" />
              <span>Herramientas Autorizadas ({agent.toolNames.length})</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {agent.toolNames.map((tool) => (
                <span
                  key={tool}
                  className="text-[10px] font-mono px-2 py-0.5 bg-[#161327] border border-[#322b54] text-purple-200"
                >
                  {tool}
                </span>
              ))}
            </div>
          </div>

          {/* Guardrails */}
          <div className="notion-box p-3.5 space-y-2 border-rose-500/40 bg-rose-950/15">
            <div className="flex items-center gap-1.5 font-silk text-[10px] text-rose-300 uppercase">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Reglas de Seguridad (Guardrails)</span>
            </div>
            <ul className="space-y-1 text-rose-100/90 list-disc pl-4">
              {agent.guardrails.map((rule, idx) => (
                <li key={idx}>{rule}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#2a2445] bg-[#0d0c16] flex items-center justify-between gap-2">
          {onOpenTopology ? (
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onClose();
                onOpenTopology();
              }}
              className="cyber-btn text-[11px] gap-1.5 border-cyan-500/60 text-cyan-200"
            >
              <Network className="w-3.5 h-3.5" />
              <span>Abrir Topología IA en Vivo</span>
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onClose();
            }}
            className="cyber-btn cyber-btn-accent text-[11px]"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
