"use client";

import React from "react";
import type {
  AgentId,
  AgentNodeLiveState,
  AgentProfileInfo,
  AgentTopologyEdge,
} from "@/types";
import { sound } from "@/lib/audio";
import {
  Box,
  Briefcase,
  Building2,
  Cpu,
  Database,
  Globe,
  Target,
  User,
} from "lucide-react";

interface AgentTopologyGraphProps {
  agents: AgentProfileInfo[];
  nodesState: Record<AgentId, AgentNodeLiveState>;
  edges: AgentTopologyEdge[];
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
}

interface NodeCoord {
  x: number;
  y: number;
  w: number;
  h: number;
}

const NODE_COORDS: Record<string, NodeCoord> = {
  USER: { x: 560, y: 46, w: 196, h: 48 },
  "CHRON-PRIME": { x: 430, y: 170, w: 290, h: 86 },
  "SCHEMA-3D": { x: 910, y: 170, w: 220, h: 66 },
  "CHRON-CAREER": { x: 170, y: 332, w: 248, h: 88 },
  "CHRON-BIZ": { x: 520, y: 332, w: 256, h: 88 },
  "CHRON-OPS": { x: 890, y: 332, w: 240, h: 88 },
  "CHRON-INTEL": { x: 345, y: 468, w: 266, h: 80 },
  POSTGRESQL: { x: 560, y: 576, w: 320, h: 56 },
};

const VIEWBOX_W = 1120;
const VIEWBOX_H = 630;

function computeEdgePath(fromId: string, toId: string): {
  d: string;
  lx: number;
  ly: number;
} {
  const from = NODE_COORDS[fromId];
  const to = NODE_COORDS[toId];
  if (!from || !to) {
    return { d: "M0 0 L0 0", lx: 0, ly: 0 };
  }

  const x1 = from.x;
  const y1 = from.y + from.h / 2;
  const x2 = to.x;
  const y2 = to.y - to.h / 2;
  const midY = (y1 + y2) / 2;

  const d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
  return {
    d,
    lx: (x1 + x2) / 2,
    ly: midY,
  };
}

function getEdgeStrokeColor(edge: AgentTopologyEdge): string {
  if (edge.isActive) {
    switch (edge.kind) {
      case "DELEGATION":
        return "#34d399";
      case "DIRECT_ACTION":
        return "#fbbf24";
      case "RESEARCH":
        return "#38bdf8";
      case "DATABASE":
        return "#c084fc";
      default:
        return "#22d3ee";
    }
  }
  switch (edge.kind) {
    case "DELEGATION":
      return "#4c397a";
    case "DIRECT_ACTION":
      return "#6b4f1d";
    case "RESEARCH":
      return "#1e5168";
    case "DATABASE":
      return "#3b2c5c";
    case "READ_ONLY":
      return "#475569";
    default:
      return "#393259";
  }
}

export const AgentTopologyGraph: React.FC<AgentTopologyGraphProps> = ({
  agents,
  nodesState,
  edges,
  selectedNodeId,
  onSelectNode,
}) => {
  const agentMap = new Map(agents.map((a) => [a.id, a]));

  const renderAgentIcon = (id: AgentId) => {
    switch (id) {
      case "CHRON-CAREER":
        return <Building2 className="w-3.5 h-3.5 text-cyan-300" />;
      case "CHRON-BIZ":
        return <Briefcase className="w-3.5 h-3.5 text-emerald-300" />;
      case "CHRON-OPS":
        return <Target className="w-3.5 h-3.5 text-amber-300" />;
      case "CHRON-INTEL":
        return <Globe className="w-3.5 h-3.5 text-sky-300" />;
      case "CHRON-PRIME":
      default:
        return <Cpu className="w-3.5 h-3.5 text-purple-300" />;
    }
  };

  return (
    <div className="w-full h-full overflow-auto p-3">
      <div
        className="relative mx-auto min-w-[820px] max-w-[1120px] aspect-[1120/630] border border-[#2a2447] bg-[#0b0a13]"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 75% 45% at 50% 0%, rgba(124, 58, 237, 0.16), transparent), linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
          backgroundSize: "100% 100%, 24px 24px, 24px 24px",
        }}
      >
        {/* Animated SVG Edges Layer */}
        <svg
          viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <marker
              id="topo-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#7c6ca8" />
            </marker>
            <marker
              id="topo-arrow-active"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#22d3ee" />
            </marker>
          </defs>

          {edges.map((edge) => {
            const { d, lx, ly } = computeEdgePath(edge.from, edge.to);
            const stroke = getEdgeStrokeColor(edge);
            const isDashed =
              edge.kind === "RESEARCH" || edge.kind === "READ_ONLY";

            return (
              <g key={edge.id}>
                <path
                  d={d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={edge.isActive ? 2.6 : 1.35}
                  strokeDasharray={
                    edge.isActive ? "8 6" : isDashed ? "5 5" : undefined
                  }
                  markerEnd={
                    edge.isActive
                      ? "url(#topo-arrow-active)"
                      : "url(#topo-arrow)"
                  }
                  className={edge.isActive ? "animate-pulse" : "opacity-80"}
                />
                {(edge.isActive ||
                  edge.kind === "DELEGATION" ||
                  edge.kind === "DIRECT_ACTION") && (
                  <g transform={`translate(${lx}, ${ly})`}>
                    <rect
                      x={-72}
                      y={-10}
                      width={144}
                      height={18}
                      rx={2}
                      fill={edge.isActive ? "#102833" : "#121020"}
                      stroke={edge.isActive ? "#22d3ee" : "#2f294d"}
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={2}
                      textAnchor="middle"
                      fill={edge.isActive ? "#a5f3fc" : "#b8aed9"}
                      fontSize="9"
                      fontFamily="monospace"
                    >
                      {(edge.activeLabel || edge.label).slice(0, 25)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {/* Interactive Nodes Layer */}
        {(Object.keys(NODE_COORDS) as Array<keyof typeof NODE_COORDS>).map(
          (nodeId) => {
            const coord = NODE_COORDS[nodeId];
            const leftPct = ((coord.x - coord.w / 2) / VIEWBOX_W) * 100;
            const topPct = ((coord.y - coord.h / 2) / VIEWBOX_H) * 100;
            const widthPct = (coord.w / VIEWBOX_W) * 100;
            const heightPct = (coord.h / VIEWBOX_H) * 100;

            const isSelected = selectedNodeId === nodeId;

            if (nodeId === "USER") {
              return (
                <div
                  key={nodeId}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                  }}
                  className="absolute border border-[#4c3e82] bg-[#161329] px-3 py-1.5 flex items-center justify-center gap-2 shadow-[3px_3px_0px_#050509]"
                >
                  <User className="w-4 h-4 text-purple-300" />
                  <span className="font-silk text-[11px] text-white">
                    Yoider Murillo
                  </span>
                </div>
              );
            }

            if (nodeId === "SCHEMA-3D") {
              return (
                <button
                  key={nodeId}
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onSelectNode("SCHEMA-3D");
                  }}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                  }}
                  className={`absolute text-left border px-3 py-2 flex flex-col justify-between transition-all cursor-pointer shadow-[3px_3px_0px_#050509] ${
                    isSelected
                      ? "border-cyan-400 bg-[#152030]"
                      : "border-slate-600/70 bg-[#121520] hover:border-slate-400"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1.5 font-silk text-[10px] text-cyan-200">
                      <Box className="w-3.5 h-3.5 text-cyan-400" />
                      <span>ESQUEMA DB 3D</span>
                    </span>
                    <span className="pixel-tag text-[8px] border-slate-500/60 bg-slate-900 text-slate-300">
                      READ ONLY
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-300/80 truncate">
                    Mapa PostgreSQL vivo WebGL
                  </span>
                </button>
              );
            }

            if (nodeId === "POSTGRESQL") {
              const anyDbPulse = edges.some(
                (e) => e.to === "POSTGRESQL" && e.isActive
              );
              return (
                <div
                  key={nodeId}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                  }}
                  className={`absolute border px-4 py-2 flex items-center justify-between transition-all shadow-[3px_3px_0px_#050509] ${
                    anyDbPulse
                      ? "border-purple-400 bg-[#22163b] shadow-[0_0_18px_rgba(168,85,247,0.35)]"
                      : "border-[#3b2f63] bg-[#131021]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Database
                      className={`w-4 h-4 ${
                        anyDbPulse ? "text-cyan-300 animate-pulse" : "text-purple-300"
                      }`}
                    />
                    <span className="font-silk text-[10px] text-white">
                      PostgreSQL + MemoryFact
                    </span>
                  </div>
                  <span className="text-[9px] font-mono text-purple-200/75">
                    {anyDbPulse ? "ESCRIBIENDO..." : "BD Compartida"}
                  </span>
                </div>
              );
            }

            const agentId = nodeId as AgentId;
            const profile = agentMap.get(agentId);
            const live = nodesState[agentId];
            const isRunning = live?.status === "RUNNING";
            const isErr = live?.status === "ERROR";

            return (
              <button
                key={nodeId}
                type="button"
                onClick={() => {
                  sound.playClick();
                  onSelectNode(agentId);
                }}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  width: `${widthPct}%`,
                  height: `${heightPct}%`,
                }}
                className={`absolute text-left border px-3 py-2 flex flex-col justify-between transition-all cursor-pointer shadow-[4px_4px_0px_#050509] ${
                  isRunning
                    ? "border-cyan-400 bg-[#112432] shadow-[0_0_22px_rgba(34,211,238,0.35)]"
                    : isSelected
                    ? "border-purple-400 bg-[#1e1738]"
                    : isErr
                    ? "border-rose-500/70 bg-[#24121b]"
                    : "border-[#322b54] bg-[#141223] hover:border-purple-400/75"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 font-silk text-[10px] text-white truncate">
                    {renderAgentIcon(agentId)}
                    <span>{agentId}</span>
                  </span>
                  <span
                    className={`pixel-tag text-[8px] flex-shrink-0 ${
                      isRunning
                        ? "border-cyan-400 bg-cyan-950 text-cyan-200 animate-pulse"
                        : isErr
                        ? "border-rose-400 bg-rose-950 text-rose-200"
                        : "border-emerald-500/45 bg-emerald-950/60 text-emerald-200"
                    }`}
                  >
                    {isRunning ? "EJECUTANDO" : isErr ? "ERROR" : "LISTO"}
                  </span>
                </div>

                <div className="text-[10px] font-chat text-purple-200/85 truncate">
                  {live?.currentTaskSummary || profile?.department || ""}
                </div>

                <div className="flex items-center justify-between text-[9px] font-mono text-purple-300/75 pt-0.5 border-t border-white/10">
                  <span className="truncate max-w-[140px]">
                    {live?.lastToolUsed ? `tool: ${live.lastToolUsed}` : "sin tools aún"}
                  </span>
                  <span className="flex-shrink-0">
                    {live?.runsLast24h ?? 0}·24h
                    {live?.avgDurationMs ? ` · ${live.avgDurationMs}ms` : ""}
                  </span>
                </div>
              </button>
            );
          }
        )}
      </div>
    </div>
  );
};
