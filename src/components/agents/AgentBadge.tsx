"use client";

import React from "react";
import type { AgentId } from "@/types";
import { Bot, Cpu, Globe, Briefcase, Building2, Target } from "lucide-react";

interface AgentBadgeProps {
  agentId: AgentId;
  label?: string;
  onClick?: (agentId: AgentId) => void;
  size?: "xs" | "sm";
  pulse?: boolean;
}

const AGENT_THEME: Record<
  AgentId,
  { border: string; bg: string; text: string; dot: string; shortLabel: string }
> = {
  "CHRON-PRIME": {
    border: "border-purple-400/70",
    bg: "bg-purple-950/70 hover:bg-purple-900/70",
    text: "text-purple-100",
    dot: "bg-purple-400",
    shortLabel: "Orquestador",
  },
  "CHRON-CAREER": {
    border: "border-cyan-400/70",
    bg: "bg-cyan-950/70 hover:bg-cyan-900/70",
    text: "text-cyan-100",
    dot: "bg-cyan-400",
    shortLabel: "Dept. Empleo",
  },
  "CHRON-BIZ": {
    border: "border-emerald-400/70",
    bg: "bg-emerald-950/70 hover:bg-emerald-900/70",
    text: "text-emerald-100",
    dot: "bg-emerald-400",
    shortLabel: "Dept. Clientes",
  },
  "CHRON-OPS": {
    border: "border-amber-400/70",
    bg: "bg-amber-950/70 hover:bg-amber-900/70",
    text: "text-amber-100",
    dot: "bg-amber-400",
    shortLabel: "Mi Día",
  },
  "CHRON-INTEL": {
    border: "border-sky-400/70",
    bg: "bg-sky-950/70 hover:bg-sky-900/70",
    text: "text-sky-100",
    dot: "bg-sky-400",
    shortLabel: "Intel Web",
  },
};

function renderAgentIcon(agentId: AgentId, sizeClass: string) {
  switch (agentId) {
    case "CHRON-CAREER":
      return <Building2 className={sizeClass} />;
    case "CHRON-BIZ":
      return <Briefcase className={sizeClass} />;
    case "CHRON-OPS":
      return <Target className={sizeClass} />;
    case "CHRON-INTEL":
      return <Globe className={sizeClass} />;
    case "CHRON-PRIME":
    default:
      return <Cpu className={sizeClass} />;
  }
}

export const AgentBadge: React.FC<AgentBadgeProps> = ({
  agentId,
  label,
  onClick,
  size = "xs",
  pulse = false,
}) => {
  const theme = AGENT_THEME[agentId] ?? {
    border: "border-purple-400/70",
    bg: "bg-[#1a1630]",
    text: "text-purple-100",
    dot: "bg-purple-400",
    shortLabel: "Bot",
  };

  const textSize = size === "sm" ? "text-[10px] px-2.5 py-1" : "text-[9px] px-2 py-0.5";
  const iconSize = size === "sm" ? "w-3.5 h-3.5" : "w-3 h-3";

  return (
    <button
      type="button"
      onClick={() => onClick?.(agentId)}
      title={`Ver ficha técnica, Prompt Maestro y forma de pensar de ${agentId}`}
      className={`inline-flex items-center gap-1.5 border font-mono tracking-tight whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer ${textSize} ${theme.border} ${theme.bg} ${theme.text}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${theme.dot} ${
          pulse ? "animate-ping" : ""
        }`}
      />
      {renderAgentIcon(agentId, `${iconSize} flex-shrink-0`) || (
        <Bot className={iconSize} />
      )}
      <span className="font-semibold">{agentId}</span>
      <span className="opacity-75 hidden sm:inline">
        · {label || theme.shortLabel}
      </span>
    </button>
  );
};
