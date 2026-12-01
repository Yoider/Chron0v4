"use client";

import React, { useEffect, useState } from "react";
import type { AuthUser, ChatSession } from "@/types";
import { sound } from "@/lib/audio";
import {
  Bot,
  Box,
  Brain,
  Briefcase,
  Building2,
  CalendarRange,
  Globe,
  LogOut,
  MessageSquare,
  Network,
  PanelLeftClose,
  Pin,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  User as UserIcon,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";

export type Chron0v4MainView =
  | "chat"
  | "planner"
  | "companies"
  | "clients"
  | "agents-topology"
  | "schema-3d";

interface Chron0v4SessionSidebarProps {
  activeView: Chron0v4MainView;
  sessions: ChatSession[];
  activeSessionId: string | null;
  memoryCount: number;
  sourcesCount: number;
  clientsPendingCount?: number;
  plannerDraftCount?: number;
  unreadRepliesCount?: number;
  supervisorConnected?: boolean;
  supervisorEnabled?: boolean;
  supervisorIntervalSec?: number;
  isCheckingGmail?: boolean;
  onQuickCheckGmail?: () => void;
  isOpenMobile: boolean;
  isCollapsedDesktop: boolean;
  onChangeView: (view: Chron0v4MainView) => void;
  onCloseMobile: () => void;
  onToggleCollapseDesktop: () => void;
  onNewChat: () => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onOpenMemory: () => void;
  onOpenSources: () => void;
  currentUser?: AuthUser | null;
  onOpenAccountModal?: () => void;
  onLogout?: () => void;
}

export const Chron0v4SessionSidebar: React.FC<Chron0v4SessionSidebarProps> = ({
  activeView,
  sessions,
  activeSessionId,
  memoryCount,
  sourcesCount,
  clientsPendingCount = 0,
  plannerDraftCount = 0,
  unreadRepliesCount = 0,
  supervisorConnected = false,
  supervisorEnabled = true,
  supervisorIntervalSec = 120,
  isCheckingGmail = false,
  onQuickCheckGmail,
  isOpenMobile,
  isCollapsedDesktop,
  onChangeView,
  onCloseMobile,
  onToggleCollapseDesktop,
  onNewChat,
  onSelectSession,
  onDeleteSession,
  onOpenMemory,
  onOpenSources,
  currentUser = null,
  onOpenAccountModal,
  onLogout,
}) => {
  const [timeStr, setTimeStr] = useState<string>("");
  const [dateStr, setDateStr] = useState<string>("");
  const [isMuted, setIsMuted] = useState<boolean>(false);

  useEffect(() => {
    let active = true;

    const updateClock = () => {
      if (!active) return;
      const now = new Date();
      setTimeStr(
        now.toLocaleTimeString("es-ES", {
          hour: "2-digit",
          minute: "2-digit",
        })
      );
      setDateStr(
        now
          .toLocaleDateString("es-ES", {
            weekday: "short",
            day: "2-digit",
            month: "short",
          })
          .toUpperCase()
      );
    };

    void Promise.resolve().then(() => {
      if (!active) return;
      setIsMuted(sound.getMuted());
      updateClock();
    });

    const interval = setInterval(updateClock, 15_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const handleToggleSound = () => {
    const nextMuted = sound.toggleMute();
    setIsMuted(nextMuted);
    if (!nextMuted) {
      sound.playClick();
    }
  };

  const sidebarContent = (
    <aside
      aria-label="Historial de conversaciones Chron_0V4"
      className="w-64 md:w-60 xl:w-64 h-full bg-[#100f1b] border-r border-[#252239] flex flex-col justify-between select-none"
    >
      {/* Top Brand + New Chat */}
      <div className="p-3.5 border-b border-[#211e33] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onChangeView("chat");
              onNewChat();
              onCloseMobile();
            }}
            className="flex items-center gap-2.5 text-left group min-w-0"
            title="Volver a la pantalla de inicio de Chron_0V4"
          >
            <div className="w-8 h-8 rounded-sm bg-[#1c1733] border border-[#7c3aed] flex items-center justify-center shadow-[0_0_12px_rgba(124,58,237,0.22)] group-hover:border-[#a78bfa] transition-colors flex-shrink-0">
              <span className="font-pixel text-[9px] text-[#d8ccff]">C4</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-silk text-xs font-bold text-white tracking-wider truncate">
                  Chron_0V4
                </span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#10b981] flex-shrink-0" />
              </div>
              <span className="block font-mono text-[9px] text-purple-300/65 truncate">
                AI Daily Copilot
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onToggleCollapseDesktop();
            }}
            className="hidden md:inline-flex p-1.5 rounded-sm text-purple-300/75 hover:text-white hover:bg-[#1c192d] transition-colors"
            title="Ocultar barra lateral"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onCloseMobile();
            }}
            className="md:hidden p-1.5 rounded-sm text-purple-300/75 hover:text-white hover:bg-[#1c192d]"
            title="Cerrar menú"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Primary 4-mode Workspace Switcher */}
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-sm bg-[#0b0a13] border border-[#242038]">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onChangeView("chat");
              onCloseMobile();
            }}
            className={`py-1.5 px-1.5 rounded-sm text-[9px] font-silk flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeView === "chat"
                ? "bg-[#23193d] text-white border border-[#7c3aed]/70"
                : "text-purple-300/70 hover:text-white border border-transparent"
            }`}
          >
            <Bot className="w-3 h-3 flex-shrink-0" />
            <span className="truncate">Copiloto</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onChangeView("planner");
              onCloseMobile();
            }}
            className={`py-1.5 px-1.5 rounded-sm text-[9px] font-silk flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeView === "planner"
                ? "bg-[#281b3a] text-amber-100 border border-amber-400/70"
                : "text-purple-300/70 hover:text-white border border-transparent"
            }`}
          >
            <CalendarRange className="w-3 h-3 flex-shrink-0" />
            <span className="truncate">Semana</span>
            {plannerDraftCount > 0 && (
              <span className="px-1 py-0 rounded-sm bg-amber-500/25 border border-amber-400/75 text-amber-200 font-mono text-[8px] leading-tight">
                {plannerDraftCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onChangeView("companies");
              onCloseMobile();
            }}
            className={`py-1.5 px-1.5 rounded-sm text-[9px] font-silk flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeView === "companies"
                ? "bg-[#23193d] text-white border border-[#7c3aed]/70"
                : "text-purple-300/70 hover:text-white border border-transparent"
            }`}
          >
            <Building2 className="w-3 h-3 flex-shrink-0" />
            <span className="truncate">Empresas</span>
            {unreadRepliesCount > 0 && (
              <span className="px-1 py-0 rounded-sm bg-cyan-500/25 border border-cyan-400/75 text-cyan-200 font-mono text-[8px] leading-tight animate-pulse">
                {unreadRepliesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onChangeView("clients");
              onCloseMobile();
            }}
            className={`py-1.5 px-1.5 rounded-sm text-[9px] font-silk flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeView === "clients"
                ? "bg-[#142b26] text-emerald-100 border border-emerald-500/70"
                : "text-purple-300/70 hover:text-white border border-transparent"
            }`}
          >
            <Briefcase className="w-3 h-3 flex-shrink-0" />
            <span className="truncate">Clientes</span>
            {clientsPendingCount > 0 && (
              <span className="px-1 py-0 rounded-sm bg-emerald-500/25 border border-emerald-400/70 text-emerald-200 font-mono text-[8px] leading-tight">
                {clientsPendingCount}
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            sound.playClick();
            onChangeView("chat");
            onNewChat();
            onCloseMobile();
          }}
          className="w-full py-2 px-3 rounded-sm bg-[#7c3aed] hover:bg-[#8b5cf6] border border-[#a78bfa]/70 text-white font-silk text-[11px] flex items-center justify-center gap-1.5 shadow-[0_4px_14px_rgba(124,58,237,0.3)] transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nueva conversación</span>
        </button>
      </div>

      {/* Sessions List */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
        <div className="px-2 pb-1.5 flex items-center justify-between text-[10px] font-silk text-purple-300/55 uppercase">
          <span>Conversaciones</span>
          <span>{sessions.length}</span>
        </div>

        {sessions.length === 0 ? (
          <div className="px-2.5 py-4 text-[11px] font-chat text-purple-300/55 leading-relaxed">
            Aún no hay conversaciones guardadas. Empieza escribiendo hoy.
          </div>
        ) : (
          sessions.map((session) => {
            const isActive = session.id === activeSessionId;
            const canDelete = !session.isPinned || sessions.length > 1;
            const msgCount = session._count?.messages ?? 0;

            return (
              <div
                key={session.id}
                className={`group flex items-center gap-1.5 rounded-sm px-2.5 py-2 border transition-colors ${
                  isActive
                    ? "bg-[#1d1834] border-[#6d28d9] text-white"
                    : "bg-transparent border-transparent hover:bg-[#161425] hover:border-[#2a2542] text-purple-200/80"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onChangeView("chat");
                    onSelectSession(session.id);
                    onCloseMobile();
                  }}
                  className="flex-1 min-w-0 text-left flex items-start gap-2 cursor-pointer"
                >
                  {session.isPinned ? (
                    <Pin className="w-3.5 h-3.5 mt-0.5 text-amber-300 flex-shrink-0" />
                  ) : (
                    <MessageSquare className="w-3.5 h-3.5 mt-0.5 text-purple-400/80 flex-shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-chat text-[12px] font-medium leading-snug truncate">
                      {session.title}
                    </div>
                    <div className="text-[10px] font-mono text-purple-300/55 mt-0.5">
                      {msgCount} {msgCount === 1 ? "mensaje" : "mensajes"}
                    </div>
                  </div>
                </button>

                {canDelete && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      sound.playDelete();
                      void onDeleteSession(session.id);
                    }}
                    title={
                      isActive
                        ? "Eliminar sesión actual"
                        : `Eliminar ${session.title}`
                    }
                    aria-label={
                      isActive
                        ? "Eliminar sesión actual"
                        : `Eliminar ${session.title}`
                    }
                    className={`p-1 rounded-sm transition-colors flex-shrink-0 cursor-pointer ${
                      isActive
                        ? "text-purple-300/75 hover:text-rose-400 hover:bg-[#2a1728]"
                        : "opacity-0 group-hover:opacity-100 focus:opacity-100 text-purple-300/60 hover:text-rose-400 hover:bg-[#2a1728]"
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer Radar + Sources + Memory + Schema 3D + Sound + Clock */}
      <div className="p-3 border-t border-[#211e33] bg-[#0d0c16] space-y-2">
        {supervisorConnected && (
          <div className="w-full py-1.5 px-2.5 rounded-sm bg-[#101822] border border-[#243247] flex items-center justify-between gap-2 text-[10px]">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onChangeView("companies");
                onCloseMobile();
              }}
              className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
              title="Abrir Empresas & Supervisor Gmail"
            >
              <span
                className={`w-2 h-2 rounded-full flex-shrink-0 ${
                  isCheckingGmail
                    ? "bg-cyan-400 animate-ping"
                    : supervisorEnabled
                    ? "bg-emerald-400 shadow-[0_0_6px_#10b981] animate-pulse"
                    : "bg-amber-400"
                }`}
              />
              <span className="font-mono text-purple-100 truncate">
                {supervisorEnabled
                  ? `Radar Gmail ON · ${
                      supervisorIntervalSec < 60
                        ? `${supervisorIntervalSec}s`
                        : `${Math.round(supervisorIntervalSec / 60)}m`
                    }`
                  : "Radar Gmail PAUSADO"}
              </span>
            </button>

            <div className="flex items-center gap-1 flex-shrink-0">
              {unreadRepliesCount > 0 && (
                <span className="pixel-tag text-[8px] py-0 px-1 border-cyan-400/75 bg-cyan-950/85 text-cyan-200 animate-pulse">
                  {unreadRepliesCount}
                </span>
              )}
              {onQuickCheckGmail && (
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onQuickCheckGmail();
                  }}
                  disabled={isCheckingGmail}
                  className="p-1 rounded-sm text-cyan-300 hover:text-white hover:bg-[#19273a] disabled:opacity-60 cursor-pointer"
                  title="Revisar respuestas en Gmail ahora"
                  aria-label="Revisar respuestas en Gmail ahora"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${isCheckingGmail ? "animate-spin" : ""}`}
                  />
                </button>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            sound.playClick();
            onChangeView(
              activeView === "agents-topology" ? "chat" : "agents-topology"
            );
            onCloseMobile();
          }}
          className={`w-full py-1.5 px-2.5 rounded-sm border flex items-center justify-between text-xs transition-colors cursor-pointer ${
            activeView === "agents-topology"
              ? "bg-[#201638] border-[#8b5cf6] text-white"
              : "bg-[#121324] hover:bg-[#191a32] border-[#292748] hover:border-purple-400/60 text-purple-200"
          }`}
          title="Abrir Topología en Vivo de Orquestador y Departamentos IA"
        >
          <span className="flex items-center gap-2 font-chat text-[11px] font-medium">
            <Network className="w-3.5 h-3.5 text-purple-400" />
            <span>Topología IA</span>
          </span>
          <span className="pixel-tag text-[8px] py-0 px-1.5 bg-purple-950/75 border-purple-500/50 text-purple-200">
            VIVO
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            sound.playClick();
            onOpenSources();
            onCloseMobile();
          }}
          className="w-full py-1.5 px-2.5 rounded-sm bg-[#121726] hover:bg-[#182136] border border-[#2a334e] hover:border-cyan-400/60 flex items-center justify-between text-xs transition-colors cursor-pointer"
          title="Abrir Biblioteca de Fuentes Web relacionadas"
        >
          <span className="flex items-center gap-2 font-chat text-[11px] font-medium text-cyan-200">
            <Globe className="w-3.5 h-3.5 text-cyan-400" />
            <span>Fuentes Web</span>
          </span>
          <span className="pixel-tag text-[8px] py-0 px-1.5 bg-cyan-950/75 border-cyan-500/50 text-cyan-200">
            {sourcesCount}
          </span>
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onOpenMemory();
              onCloseMobile();
            }}
            className="py-2 px-2 rounded-sm bg-[#151326] hover:bg-[#1c1833] border border-[#2d2849] hover:border-emerald-500/55 flex items-center justify-between text-xs transition-colors cursor-pointer min-w-0"
            title="Abrir Memoria Persistente"
          >
            <span className="flex items-center gap-1.5 font-chat text-[11px] font-medium text-emerald-200 truncate">
              <Brain className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
              <span className="truncate">Memoria</span>
            </span>
            <span className="pixel-tag text-[8px] py-0 px-1 bg-emerald-950/75 border-emerald-500/50 text-emerald-200 flex-shrink-0">
              {memoryCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onChangeView(activeView === "schema-3d" ? "chat" : "schema-3d");
              onCloseMobile();
            }}
            className={`py-2 px-2 rounded-sm border flex items-center justify-between text-xs transition-colors cursor-pointer min-w-0 ${
              activeView === "schema-3d"
                ? "bg-[#23193d] border-[#8b5cf6] text-white"
                : "bg-[#151326] hover:bg-[#1c1833] border-[#2d2849] hover:border-cyan-500/55 text-cyan-200"
            }`}
            title="Abrir Tablero 3D interactivo de tablas y relaciones"
          >
            <span className="flex items-center gap-1.5 font-chat text-[11px] font-medium truncate">
              <Box className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
              <span className="truncate">Esquema DB</span>
            </span>
            <span className="pixel-tag text-[8px] py-0 px-1 bg-cyan-950/75 border-cyan-500/50 text-cyan-200 flex-shrink-0">
              3D
            </span>
          </button>
        </div>

        {currentUser && (
          <div className="py-1.5 px-2 rounded-sm bg-[#12111d] border border-[#2b2646] flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onOpenAccountModal?.();
                onCloseMobile();
              }}
              className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group"
              title="Gestionar mi cuenta y equipo"
            >
              <div className="w-6 h-6 rounded-sm bg-[#1c1833] border border-cyan-500/40 flex items-center justify-center flex-shrink-0">
                <UserIcon className="w-3 h-3 text-cyan-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-silk text-[10px] text-white group-hover:text-cyan-200 truncate">
                    {currentUser.name}
                  </span>
                  <span className="px-1 py-0 rounded-sm bg-emerald-950/60 border border-emerald-500/40 font-mono text-[8px] text-emerald-200">
                    {currentUser.role}
                  </span>
                </div>
                <p className="font-mono text-[9px] text-purple-300/65 truncate">
                  {currentUser.email}
                </p>
              </div>
              <Settings className="w-3 h-3 text-purple-400 group-hover:text-cyan-300 flex-shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onLogout?.();
              }}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="p-1.5 rounded-sm bg-[#1b1219] border border-rose-500/35 text-rose-300 hover:border-rose-400 hover:text-white cursor-pointer flex-shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between text-[10px] font-mono text-purple-300/60 px-1">
          <span>
            {timeStr || "--:--"} · {dateStr || "---"}
          </span>
          <button
            type="button"
            onClick={handleToggleSound}
            title={isMuted ? "Activar efectos de sonido" : "Silenciar sonidos"}
            aria-label={
              isMuted ? "Activar efectos de sonido" : "Silenciar sonidos"
            }
            className="p-1 rounded-sm hover:text-white hover:bg-[#1c192d] transition-colors cursor-pointer"
          >
            {isMuted ? (
              <VolumeX className="w-3.5 h-3.5 text-purple-400/60" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-purple-300" />
            )}
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {!isCollapsedDesktop && (
        <div className="hidden md:flex h-full flex-shrink-0">{sidebarContent}</div>
      )}

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 md:hidden flex animate-fade-in">
          <div className="h-full flex-shrink-0">{sidebarContent}</div>
          <div
            onClick={onCloseMobile}
            className="flex-1 bg-black/60 backdrop-blur-[1px]"
            aria-hidden="true"
          />
        </div>
      )}
    </>
  );
};
