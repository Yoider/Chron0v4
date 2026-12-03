"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AgentId,
  Client,
  ClientDetail,
  ClientStatus,
  ClientsSummaryMetrics,
  WebSource,
} from "@/types";
import { AgentBadge } from "@/components/agents/AgentBadge";
import {
  ClientDropdownMenu,
  ClientModal,
} from "./ClientUiPrimitives";
import { ClientProposalsPanel } from "./ClientProposalsPanel";
import { ClientDeliverablesPanel } from "./ClientDeliverablesPanel";
import { ClientPaymentsPanel } from "./ClientPaymentsPanel";
import { ClientTimelineTree } from "./ClientTimelineTree";
import { ClientChannelsPanel } from "./ClientChannelsPanel";
import { ClientCopilotPanel } from "./ClientCopilotPanel";
import { ClientShareModal } from "./ClientShareModal";
import { sound } from "@/lib/audio";
import {
  Bot,
  Briefcase,
  Check,
  CheckSquare,
  Coins,
  FileText,
  GitBranch,
  Globe,
  Layers,
  Loader2,
  Menu,
  PanelLeft,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";

interface ClientsWorkspaceProps {
  isSidebarCollapsedDesktop: boolean;
  onOpenSidebarMobile: () => void;
  onExpandSidebarDesktop: () => void;
  focusClientRequest?: { clientId: string; seq: number } | null;
  webSources: WebSource[];
  onRefreshWebSources: () => Promise<void>;
  onSaveCitation: (input: {
    url: string;
    title?: string;
    clientId?: string | null;
    sessionId?: string | null;
  }) => Promise<WebSource | null>;
  onOpenSourcesForClient: (client: { id: string; name: string }) => void;
  onOpenAgentProfile?: (agentId: AgentId) => void;
  onSummaryUpdated?: (summary: ClientsSummaryMetrics) => void;
  externalMutationRevision?: number;
}

type ClientDetailTab =
  | "proposals"
  | "deliverables"
  | "payments"
  | "tree"
  | "copilot";

type PendingCreateRequest = {
  type: "proposal" | "plan" | "deliverable" | "payment" | "milestone";
  seq: number;
};

const CLIENT_STATUS_META: Record<
  ClientStatus,
  { label: string; badgeClass: string }
> = {
  PROSPECT: {
    label: "Prospecto",
    badgeClass: "border-slate-500/60 bg-slate-900/70 text-slate-200",
  },
  PROPOSAL_SENT: {
    label: "Propuesta",
    badgeClass: "border-purple-500/60 bg-purple-950/70 text-purple-200",
  },
  FREE_TRIAL: {
    label: "Prueba Gratis",
    badgeClass: "border-cyan-500/70 bg-cyan-950/70 text-cyan-200",
  },
  ACTIVE: {
    label: "Activo",
    badgeClass: "border-emerald-500/70 bg-emerald-950/70 text-emerald-200",
  },
  PAUSED: {
    label: "Pausado",
    badgeClass: "border-amber-500/70 bg-amber-950/70 text-amber-200",
  },
  CLOSED: {
    label: "Cerrado",
    badgeClass: "border-zinc-600/60 bg-zinc-900/70 text-zinc-400",
  },
};

export const ClientsWorkspace: React.FC<ClientsWorkspaceProps> = ({
  isSidebarCollapsedDesktop,
  onOpenSidebarMobile,
  onExpandSidebarDesktop,
  focusClientRequest,
  webSources,
  onRefreshWebSources,
  onSaveCitation,
  onOpenSourcesForClient,
  onOpenAgentProfile,
  onSummaryUpdated,
  externalMutationRevision = 0,
}) => {
  const [clients, setClients] = useState<Client[]>([]);
  const [summary, setSummary] = useState<ClientsSummaryMetrics | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ClientDetail | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<ClientStatus | "ALL">("ALL");
  const [activeTab, setActiveTab] = useState<ClientDetailTab>("proposals");
  const [isCopilotDrawerOpen, setIsCopilotDrawerOpen] = useState(false);
  const [externalPrompt, setExternalPrompt] = useState<{
    seq: number;
    text: string;
  } | null>(null);
  const [pendingCreate, setPendingCreate] =
    useState<PendingCreateRequest | null>(null);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  // Edit Client Summary Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editBusinessType, setEditBusinessType] = useState("");
  const [editStatus, setEditStatus] = useState<ClientStatus>("PROSPECT");
  const [editFee, setEditFee] = useState("0");
  const [editSummary, setEditSummary] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Channels & Access Popup State
  const [isChannelsModalOpen, setIsChannelsModalOpen] = useState(false);

  // Collaborative Share Modal State
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  // New Client Popup State
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [creatingClient, setCreatingClient] = useState(false);
  const [newForm, setNewForm] = useState({
    name: "",
    businessType: "",
    status: "PROSPECT" as ClientStatus,
    contactName: "",
    whatsapp: "",
    instagramUrl: "",
    monthlyFeeEur: "150",
    generalSummary: "",
  });

  const fetchClientDetail = useCallback(async (clientId: string) => {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/clients/${clientId}`);
      const data = (await res.json()) as {
        success?: boolean;
        client?: ClientDetail;
      };
      if (data.success && data.client) {
        setDetail(data.client);
      }
    } catch (err) {
      console.error("Error loading client detail:", err);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const fetchClientsList = useCallback(
    async (keepSelectedId?: string | null) => {
      setLoadingList(true);
      try {
        const res = await fetch("/api/clients");
        const data = (await res.json()) as {
          success?: boolean;
          clients?: Client[];
          summary?: ClientsSummaryMetrics;
        };
        if (data.success && data.clients) {
          setClients(data.clients);
          if (data.summary) {
            setSummary(data.summary);
            onSummaryUpdated?.(data.summary);
          }
          const targetId =
            keepSelectedId &&
            data.clients.some((c) => c.id === keepSelectedId)
              ? keepSelectedId
              : data.clients[0]?.id ?? null;
          setSelectedId(targetId);
          if (targetId) {
            await fetchClientDetail(targetId);
          } else {
            setDetail(null);
          }
        }
      } catch (err) {
        console.error("Error loading clients:", err);
      } finally {
        setLoadingList(false);
      }
    },
    [fetchClientDetail, onSummaryUpdated]
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void fetchClientsList();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchClientsList]);

  const handleRefreshActive = useCallback(async () => {
    if (!selectedId) {
      await fetchClientsList();
      return;
    }
    const [listRes] = await Promise.all([
      fetch("/api/clients"),
      fetchClientDetail(selectedId),
    ]);
    const listData = (await listRes.json()) as {
      success?: boolean;
      clients?: Client[];
      summary?: ClientsSummaryMetrics;
    };
    if (listData.success && listData.clients) {
      setClients(listData.clients);
    }
    if (listData.success && listData.summary) {
      setSummary(listData.summary);
      onSummaryUpdated?.(listData.summary);
    }
  }, [selectedId, fetchClientDetail, fetchClientsList, onSummaryUpdated]);

  useEffect(() => {
    if (externalMutationRevision === 0) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void handleRefreshActive();
      }
    });
    return () => {
      active = false;
    };
  }, [externalMutationRevision, handleRefreshActive]);

  useEffect(() => {
    if (!focusClientRequest) return;
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      setSelectedId(focusClientRequest.clientId);
      setActiveTab("deliverables");
      await fetchClientDetail(focusClientRequest.clientId);
    });
    return () => {
      active = false;
    };
  }, [focusClientRequest, fetchClientDetail]);

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.businessType ?? "").toLowerCase().includes(q) ||
        (c.contactName ?? "").toLowerCase().includes(q) ||
        (c.instagramUrl ?? "").toLowerCase().includes(q)
      );
    });
  }, [clients, searchQuery, statusFilter]);

  const handleSelectClient = async (clientId: string) => {
    sound.playClick();
    setSelectedId(clientId);
    setPendingCreate(null);
    await fetchClientDetail(clientId);
  };

  const handleChangeStatus = async (nextStatus: ClientStatus) => {
    if (!detail) return;
    sound.playClick();
    await fetch(`/api/clients/${detail.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    await handleRefreshActive();
  };

  const openEditClientModal = () => {
    if (!detail) return;
    sound.playClick();
    setEditName(detail.name);
    setEditBusinessType(detail.businessType ?? "");
    setEditStatus(detail.status);
    setEditFee(String(detail.monthlyFeeEur ?? 0));
    setEditSummary(detail.generalSummary ?? "");
    setIsEditModalOpen(true);
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !editName.trim() || savingEdit) return;
    sound.playClick();
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/clients/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          businessType: editBusinessType.trim() || null,
          status: editStatus,
          monthlyFeeEur: Number(editFee) || 0,
          generalSummary: editSummary.trim() || null,
        }),
      });
      if (res.ok) {
        sound.playHabitComplete();
        setIsEditModalOpen(false);
        setBanner("Ficha y contexto general actualizados.");
        await handleRefreshActive();
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteClient = async () => {
    if (!detail) return;
    if (
      !window.confirm(
        `¿Eliminar el cliente "${detail.name}" junto con sus propuestas, entregables y cobros?`
      )
    ) {
      return;
    }
    sound.playDelete();
    await fetch(`/api/clients/${detail.id}`, { method: "DELETE" });
    setBanner(`Cliente "${detail.name}" eliminado.`);
    await fetchClientsList(null);
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.name.trim() || creatingClient) return;
    sound.playClick();
    setCreatingClient(true);
    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newForm.name.trim(),
          businessType: newForm.businessType.trim() || undefined,
          status: newForm.status,
          contactName: newForm.contactName.trim() || undefined,
          whatsapp: newForm.whatsapp.trim() || undefined,
          instagramUrl: newForm.instagramUrl.trim() || undefined,
          monthlyFeeEur: Number(newForm.monthlyFeeEur) || 0,
          generalSummary: newForm.generalSummary.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        client?: ClientDetail;
        error?: string;
      };
      if (res.ok && data.success && data.client) {
        sound.playHabitComplete();
        setIsNewModalOpen(false);
        setActiveTab("proposals");
        setNewForm({
          name: "",
          businessType: "",
          status: "PROSPECT",
          contactName: "",
          whatsapp: "",
          instagramUrl: "",
          monthlyFeeEur: "150",
          generalSummary: "",
        });
        await fetchClientsList(data.client.id);
      } else {
        setBanner(data.error || "No se pudo crear el cliente.");
      }
    } finally {
      setCreatingClient(false);
    }
  };

  const handleAskBizCopilot = (promptText: string) => {
    setIsCopilotDrawerOpen(true);
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      setActiveTab("copilot");
    }
    setExternalPrompt((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      text: promptText,
    }));
  };

  const triggerCreateInSection = (
    targetTab: Exclude<ClientDetailTab, "copilot">,
    type: PendingCreateRequest["type"]
  ) => {
    setActiveTab(targetTab);
    setPendingCreate((prev) => ({
      type,
      seq: (prev?.seq ?? 0) + 1,
    }));
  };

  const clearPendingCreate = useCallback(() => {
    setPendingCreate(null);
  }, []);

  const sectionMeta = useMemo(() => {
    if (!detail) {
      return {
        label: "Presupuestos",
        count: 0,
        materialIcon: "description",
        iconColor: "text-[#d0bcff]",
      };
    }
    switch (activeTab) {
      case "deliverables":
        return {
          label: "Entregables",
          count: detail.deliverables.length,
          materialIcon: "folder_open",
          iconColor: "text-[#4cd7f6]",
        };
      case "payments":
        return {
          label: "Cobros",
          count: detail.payments.length,
          materialIcon: "receipt_long",
          iconColor: "text-[#f59e0b]",
        };
      case "tree":
        return {
          label: "Árbol Temporal",
          count: detail.timelineNodes.length,
          materialIcon: "account_tree",
          iconColor: "text-[#d0bcff]",
        };
      case "copilot":
        return {
          label: "Copiloto CHRON-BIZ",
          count: undefined,
          materialIcon: "bolt",
          iconColor: "text-[#10b981]",
        };
      default:
        return {
          label: "Presupuestos",
          count: detail.proposals.length,
          materialIcon: "description",
          iconColor: "text-[#d0bcff]",
        };
    }
  }, [activeTab, detail]);

  const whatsappDigits = detail?.whatsapp?.replace(/[^\d]/g, "") ?? "";

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col bg-[#0c0c12] overflow-hidden">
      {/* Top Bar + KPI Strip */}
      <header className="px-4 py-2.5 border-b border-[#252239] bg-[#100f1b] flex flex-wrap items-center justify-between gap-2.5 flex-shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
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
              className="hidden md:inline-flex p-1.5 text-purple-300 hover:text-white hover:bg-[#1c192d] cursor-pointer"
              title="Mostrar barra lateral"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}

          <div className="flex items-center gap-2 min-w-0">
            <Briefcase className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <h1 className="font-silk text-xs sm:text-sm text-white tracking-wider truncate">
              CLIENTES & PROYECTOS
            </h1>
            <span className="pixel-tag text-[9px] border-emerald-500/50 bg-emerald-950/60 text-emerald-200">
              {clients.length}
            </span>
          </div>

          <AgentBadge
            agentId="CHRON-BIZ"
            onClick={onOpenAgentProfile}
            size="xs"
          />
        </div>

        {/* KPI Metrics + New Client */}
        <div className="flex flex-wrap items-center gap-2">
          {summary && (
            <div className="hidden xl:flex items-center gap-2 text-[10px] font-mono">
              <span className="px-2.5 py-1 rounded-sm bg-[#0e1b18] border border-emerald-500/50 text-emerald-200 shadow-[2px_2px_0_#06060a]">
                MRR: <strong className="text-white">{summary.mrrEur} €</strong>
              </span>
              <span className="px-2.5 py-1 rounded-sm bg-[#14141e] border border-[#322c50] text-purple-100 shadow-[2px_2px_0_#06060a]">
                Activos: <strong className="text-white">{summary.activeCount}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-sm bg-[#102029] border border-cyan-500/45 text-cyan-200 shadow-[2px_2px_0_#06060a]">
                Prueba: <strong className="text-white">{summary.freeTrialCount}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-sm bg-[#22170e] border border-amber-500/45 text-amber-200 shadow-[2px_2px_0_#06060a]">
                Pend.: <strong className="text-white">{summary.pendingPaymentsEur} €</strong>
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setIsNewModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#a078ff] hover:bg-[#b594ff] text-[#1c0640] font-silk text-[10px] font-bold uppercase tracking-wider border border-[#8b5cf6] shadow-[2px_2px_0_#06060a] transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo Cliente</span>
          </button>
        </div>
      </header>

      {banner && (
        <div className="px-4 py-2 bg-[#142029] border-b border-emerald-500/45 flex items-center justify-between gap-2 text-xs font-chat text-emerald-100">
          <span>{banner}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-emerald-200 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Master-Detail Split */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Clients List */}
        <section className="w-full lg:w-64 xl:w-72 border-b lg:border-b-0 lg:border-r border-[#252239] bg-[#0e0d17] flex flex-col max-h-52 lg:max-h-none flex-shrink-0">
          <div className="p-3 space-y-2 border-b border-[#211e33]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-purple-400/70 absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar cliente o negocio..."
                className="w-full bg-[#151324] border border-[#2d2947] focus:border-emerald-400 rounded-sm pl-8 pr-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>

            <select
              aria-label="Filtrar por estado"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as ClientStatus | "ALL")
              }
              className="w-full bg-[#151324] border border-[#2d2947] rounded-sm px-2 py-1 text-[10px] font-mono text-purple-200 outline-none"
            >
              <option value="ALL">Todos los estados</option>
              {Object.entries(CLIENT_STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {loadingList ? (
              <div className="flex items-center justify-center py-8 text-xs text-purple-300/65 gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Cargando clientes...</span>
              </div>
            ) : filteredClients.length === 0 ? (
              <div className="p-4 text-center text-xs font-chat text-purple-300/60">
                No hay clientes que coincidan.
              </div>
            ) : (
              filteredClients.map((cl) => {
                const active = cl.id === selectedId;
                const statusMeta = CLIENT_STATUS_META[cl.status];
                const leftAccent =
                  cl.status === "ACTIVE"
                    ? "border-l-emerald-400"
                    : cl.status === "FREE_TRIAL"
                      ? "border-l-cyan-400"
                      : cl.status === "PROPOSAL_SENT"
                        ? "border-l-purple-400"
                        : cl.status === "PAUSED"
                          ? "border-l-amber-400"
                          : "border-l-slate-500";
                return (
                  <button
                    key={cl.id}
                    type="button"
                    onClick={() => void handleSelectClient(cl.id)}
                    className={`w-full text-left p-2.5 rounded-md border border-l-[3px] ${leftAccent} transition-all cursor-pointer ${
                      active
                        ? "bg-[#181f2c] border-emerald-400/90 shadow-[3px_3px_0_#08080d]"
                        : "bg-[#14141e] border-[#262436] hover:bg-[#191826] hover:border-[#3d3957]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-chat text-xs font-semibold text-white truncate">
                        {cl.name}
                      </span>
                      {cl.monthlyFeeEur > 0 && (
                        <span className="text-[10px] font-mono font-semibold text-emerald-300 flex-shrink-0">
                          {cl.monthlyFeeEur} €/m
                        </span>
                      )}
                    </div>

                    {cl.businessType && (
                      <div className="text-[10px] font-chat text-purple-300/75 truncate mt-0.5">
                        {cl.businessType}
                      </div>
                    )}

                    <div className="mt-2 flex items-center justify-between gap-1.5">
                      <span
                        className={`pixel-tag text-[8px] ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      <span className="text-[10px] font-mono text-purple-300/70">
                        {cl._count?.proposals ?? 0}p ·{" "}
                        {cl.pendingDeliverablesCount ?? 0} pend.
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Center Detail Workspace + CHRON-BIZ Side Copilot */}
        <section className="flex-1 min-w-0 min-h-0 flex overflow-hidden">
          <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden stitch-canvas">
            {/* Sticky Workspace Navigation Bar (Exact Stitch Top Bar) */}
            {detail && (
              <div className="px-6 pt-4 pb-2 flex-shrink-0 z-20">
                <nav
                  aria-label="Navegación de apartados del cliente"
                  className="flex flex-wrap items-center justify-between gap-4 bg-[#1d1a23] px-4 py-2 rounded-[4px] shadow-[2px_2px_0px_#06060a]"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <ClientDropdownMenu
                      align="left"
                      widthClass="w-64"
                      renderTrigger={({ toggle }) => (
                        <button
                          type="button"
                          onClick={toggle}
                          aria-label="Cambiar apartado del cliente"
                          className="flex items-center gap-2 bg-[#2c2832] hover:bg-[#3b3742] text-[#e7e0ed] px-4 py-2 rounded-[2px] stitch-headline-sm uppercase tracking-wide shadow-[2px_2px_0px_#06060a] transition-colors cursor-pointer"
                        >
                          <span
                            className={`material-symbols-outlined text-[18px] ${sectionMeta.iconColor}`}
                          >
                            {sectionMeta.materialIcon}
                          </span>
                          <span>
                            Apartado: {sectionMeta.label}
                            {sectionMeta.count !== undefined
                              ? ` (${sectionMeta.count})`
                              : ""}
                          </span>
                          <span className="material-symbols-outlined text-[18px] text-[#cbc3d7]">
                            arrow_drop_down
                          </span>
                        </button>
                      )}
                      items={[
                        {
                          id: "tab-proposals",
                          label: "Presupuestos",
                          description: "Propuestas, planes y Estudio PDF A4",
                          badge: detail.proposals.length,
                          icon: <FileText className="w-3.5 h-3.5" />,
                          active: activeTab === "proposals",
                          onSelect: () => setActiveTab("proposals"),
                        },
                        {
                          id: "tab-deliverables",
                          label: "Entregables",
                          description: "Reels, vídeos, fotos y web demo",
                          badge: detail.deliverables.length,
                          icon: <CheckSquare className="w-3.5 h-3.5" />,
                          active: activeTab === "deliverables",
                          onSelect: () => setActiveTab("deliverables"),
                        },
                        {
                          id: "tab-payments",
                          label: "Cobros",
                          description: "Cuotas pagadas y vencimientos",
                          badge: detail.payments.length,
                          icon: <Coins className="w-3.5 h-3.5" />,
                          active: activeTab === "payments",
                          onSelect: () => setActiveTab("payments"),
                        },
                        {
                          id: "tab-tree",
                          label: "Árbol Temporal",
                          description: "Reuniones, acuerdos y evolución",
                          badge: detail.timelineNodes.length,
                          icon: <GitBranch className="w-3.5 h-3.5" />,
                          active: activeTab === "tree",
                          onSelect: () => setActiveTab("tree"),
                        },
                      ]}
                    />

                    {activeTab !== "proposals" && (
                      <div
                        title={detail.name}
                        className="hidden sm:flex items-center gap-2 bg-[#211e27] px-4 py-2 rounded-[2px] shadow-[2px_2px_0px_#06060a] min-w-0 max-w-[340px]"
                      >
                        <span className="w-2 h-2 rounded-full bg-[#10b981] shrink-0" />
                        <span className="stitch-body-sm font-semibold text-[#e7e0ed] truncate">
                          {detail.name}
                        </span>
                        <span className="stitch-label-micro uppercase px-1.5 py-0.5 rounded-[2px] bg-[#10b981]/20 text-[#10b981] shrink-0">
                          {CLIENT_STATUS_META[detail.status].label}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Right-side Nav Actions: COMPARTIR, OPCIONES, + CREAR, CHRON-BIZ */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        setIsShareModalOpen(true);
                      }}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#4cd7f6] hover:bg-[#acedff] text-[#003640] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        share
                      </span>
                      <span>Compartir</span>
                    </button>

                    <ClientDropdownMenu
                      widthClass="w-60"
                      renderTrigger={({ toggle }) => (
                        <button
                          type="button"
                          onClick={toggle}
                          className="flex items-center gap-1 px-4 py-2 rounded-[2px] bg-[#2c2832] hover:bg-[#3b3742] text-[#e7e0ed] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] transition-colors cursor-pointer"
                          aria-label="Opciones del cliente en barra"
                        >
                          <span>Opciones</span>
                          <span className="material-symbols-outlined text-[16px]">
                            arrow_drop_down
                          </span>
                        </button>
                      )}
                      items={[
                        {
                          id: "nav-edit-client",
                          label: "Editar ficha y contexto",
                          description: "Nombre, cuota €/mes y resumen",
                          icon: <Pencil className="w-3.5 h-3.5" />,
                          onSelect: openEditClientModal,
                        },
                        {
                          id: "nav-channels",
                          label: "Contactos, redes y accesos",
                          description: "WhatsApp, Maps, Web demo/prod",
                          icon: <Phone className="w-3.5 h-3.5" />,
                          onSelect: () => setIsChannelsModalOpen(true),
                        },
                        {
                          id: "nav-sources",
                          label: "Fuentes Web",
                          badge: webSources.filter(
                            (s) => s.clientId === detail.id
                          ).length,
                          icon: <Globe className="w-3.5 h-3.5 text-cyan-300" />,
                          onSelect: () =>
                            onOpenSourcesForClient({
                              id: detail.id,
                              name: detail.name,
                            }),
                        },
                        {
                          id: "nav-copilot",
                          label: isCopilotDrawerOpen
                            ? "Ocultar CHRON-BIZ"
                            : "Mostrar CHRON-BIZ",
                          icon: <Bot className="w-3.5 h-3.5 text-purple-300" />,
                          onSelect: () =>
                            setIsCopilotDrawerOpen((prev) => !prev),
                        },
                        "divider",
                        {
                          id: "nav-delete-client",
                          label: "Eliminar cliente",
                          danger: true,
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          onSelect: () => void handleDeleteClient(),
                        },
                      ]}
                    />

                    {/* Quick Create Dropdown across any section */}
                    <ClientDropdownMenu
                      widthClass="w-56"
                      renderTrigger={({ toggle }) => (
                        <button
                          type="button"
                          onClick={toggle}
                          className="flex items-center gap-1 px-4 py-2 rounded-[2px] bg-[#10b981] hover:opacity-90 text-[#003640] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] transition-opacity cursor-pointer"
                        >
                          <span>+ Crear</span>
                          <span className="material-symbols-outlined text-[16px]">
                            arrow_drop_down
                          </span>
                        </button>
                      )}
                      items={[
                        {
                          id: "create-deliverable",
                          label: "Nuevo entregable",
                          icon: <CheckSquare className="w-3.5 h-3.5" />,
                          onSelect: () =>
                            triggerCreateInSection("deliverables", "deliverable"),
                        },
                        {
                          id: "create-payment",
                          label: "Registrar cobro",
                          icon: <Coins className="w-3.5 h-3.5" />,
                          onSelect: () =>
                            triggerCreateInSection("payments", "payment"),
                        },
                        {
                          id: "create-milestone",
                          label: "Nuevo hito en Árbol",
                          icon: <GitBranch className="w-3.5 h-3.5" />,
                          onSelect: () =>
                            triggerCreateInSection("tree", "milestone"),
                        },
                        "divider",
                        {
                          id: "create-plan",
                          label: "Añadir plan a propuesta",
                          icon: <Plus className="w-3.5 h-3.5" />,
                          onSelect: () =>
                            triggerCreateInSection("proposals", "plan"),
                        },
                        {
                          id: "create-proposal",
                          label: "Nueva propuesta",
                          icon: <Layers className="w-3.5 h-3.5" />,
                          onSelect: () =>
                            triggerCreateInSection("proposals", "proposal"),
                        },
                      ]}
                    />

                    <div className="hidden xl:block">
                      <button
                        type="button"
                        onClick={() =>
                          setIsCopilotDrawerOpen((prev) => !prev)
                        }
                        className={`flex items-center gap-1.5 px-4 py-2 rounded-[2px] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] transition-colors cursor-pointer ${
                          isCopilotDrawerOpen
                            ? "bg-[#7c3aed] text-white"
                            : "bg-[#a078ff] hover:bg-[#d0bcff] text-[#340080]"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px] ms-fill">
                          bolt
                        </span>
                        <span>CHRON-BIZ</span>
                      </button>
                    </div>

                    <div className="xl:hidden">
                      <button
                        type="button"
                        onClick={() => setActiveTab("copilot")}
                        className={`flex items-center gap-1.5 px-4 py-2 rounded-[2px] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] transition-colors cursor-pointer ${
                          activeTab === "copilot"
                            ? "bg-[#7c3aed] text-white"
                            : "bg-[#a078ff] hover:bg-[#d0bcff] text-[#340080]"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px] ms-fill">
                          bolt
                        </span>
                        <span>CHRON-BIZ</span>
                      </button>
                    </div>
                  </div>
                </nav>
              </div>
            )}

            <div className="flex-1 min-w-0 overflow-y-auto px-6 py-4 flex flex-col gap-6">
            {loadingDetail && !detail ? (
              <div className="flex items-center justify-center py-16 gap-2 text-[#cbc3d7] stitch-body-sm">
                <Loader2 className="w-5 h-5 animate-spin text-[#10b981]" />
                <span>Cargando ficha de cliente...</span>
              </div>
            ) : !detail ? (
              <div className="bg-[#211e27] rounded-[8px] p-8 text-center space-y-3 max-w-md mx-auto mt-10 shadow-md">
                <Briefcase className="w-8 h-8 text-[#10b981] mx-auto" />
                <h2 className="stitch-headline-sm text-[#e7e0ed]">
                  Selecciona o crea un cliente
                </h2>
                <p className="stitch-body-sm text-[#cbc3d7]">
                  Opera propuestas, entregables, cobros e historial con formularios en ventana emergente y vista limpia.
                </p>
              </div>
            ) : (
              <>
                {/* Stitch Client Hero Card (only visible in Presupuestos) */}
                {activeTab === "proposals" && (
                <section className="bg-[#211e27] rounded-[4px] p-4 shadow-md flex flex-col gap-4">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="stitch-headline-md text-[#e7e0ed] tracking-tight truncate">
                          {detail.name}
                        </h2>
                        <span className="stitch-data-mono bg-[#10b981]/15 text-[#10b981] px-2 py-0.5 rounded-[2px] shrink-0">
                          {detail.monthlyFeeEur} €/mes
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[#cbc3d7] stitch-body-sm">
                        <span>
                          {[
                            detail.businessType,
                            detail.contactName
                              ? `Contacto: ${detail.contactName}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Ficha de cliente activa"}
                        </span>

                        <div className="flex flex-wrap items-center gap-1">
                          {whatsappDigits && (
                            <a
                              href={`https://wa.me/${whatsappDigits}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 bg-[#2c2832] hover:bg-[#3b3742] text-[#cbc3d7] hover:text-[#10b981] px-2 py-0.5 rounded-[2px] stitch-label-micro uppercase transition-colors"
                            >
                              <span className="material-symbols-outlined text-[14px]">
                                chat
                              </span>
                              <span>WhatsApp</span>
                            </a>
                          )}
                          {detail.instagramUrl && (
                            <a
                              href={detail.instagramUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 bg-[#2c2832] hover:bg-[#3b3742] text-[#cbc3d7] hover:text-[#4cd7f6] px-2 py-0.5 rounded-[2px] stitch-label-micro uppercase transition-colors"
                            >
                              <span className="material-symbols-outlined text-[14px]">
                                photo_camera
                              </span>
                              <span>Instagram</span>
                            </a>
                          )}
                          {detail.googleMapsUrl && (
                            <a
                              href={detail.googleMapsUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 bg-[#2c2832] hover:bg-[#3b3742] text-[#cbc3d7] hover:text-[#10b981] px-2 py-0.5 rounded-[2px] stitch-label-micro uppercase transition-colors"
                            >
                              <span className="material-symbols-outlined text-[14px]">
                                location_on
                              </span>
                              <span>Maps</span>
                            </a>
                          )}
                          {(detail.websiteProdUrl || detail.websiteDemoUrl) && (
                            <a
                              href={
                                detail.websiteProdUrl ||
                                detail.websiteDemoUrl ||
                                "#"
                              }
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 bg-[#2c2832] hover:bg-[#3b3742] text-[#cbc3d7] hover:text-[#d0bcff] px-2 py-0.5 rounded-[2px] stitch-label-micro uppercase transition-colors"
                            >
                              <span className="material-symbols-outlined text-[14px]">
                                language
                              </span>
                              <span>
                                {detail.websiteProdUrl ? "Web" : "Demo"}
                              </span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label="Estado del cliente"
                        value={detail.status}
                        onChange={(e) =>
                          void handleChangeStatus(
                            e.target.value as ClientStatus
                          )
                        }
                        className="bg-[#10b981]/15 hover:bg-[#10b981]/25 text-[#10b981] px-2.5 py-1.5 rounded-[2px] stitch-label-micro uppercase outline-none cursor-pointer transition-colors"
                      >
                        {Object.entries(CLIENT_STATUS_META).map(([k, v]) => (
                          <option
                            key={k}
                            value={k}
                            className="bg-[#211e27] text-[#e7e0ed]"
                          >
                            {v.label}
                          </option>
                        ))}
                      </select>

                      <div className="hidden xl:block">
                        <button
                          type="button"
                          onClick={() =>
                            setIsCopilotDrawerOpen((prev) => !prev)
                          }
                          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] stitch-label-micro uppercase transition-colors cursor-pointer ${
                            isCopilotDrawerOpen
                              ? "bg-[#7c3aed] text-white"
                              : "bg-[#2c2832] hover:bg-[#3b3742] text-[#d0bcff]"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[14px]">
                            analytics
                          </span>
                          <span>CHRON-BIZ</span>
                          <span className="material-symbols-outlined text-[14px]">
                            {isCopilotDrawerOpen ? "expand_less" : "expand_more"}
                          </span>
                        </button>
                      </div>

                      <ClientDropdownMenu
                        widthClass="w-60"
                        renderTrigger={({ toggle }) => (
                          <button
                            type="button"
                            onClick={toggle}
                            className="flex items-center gap-1 bg-[#2c2832] hover:bg-[#3b3742] text-[#cbc3d7] hover:text-[#e7e0ed] px-2.5 py-1.5 rounded-[2px] stitch-label-micro uppercase transition-colors cursor-pointer"
                            aria-label="Opciones del cliente"
                          >
                            <span>Opciones</span>
                            <span className="material-symbols-outlined text-[14px]">
                              arrow_drop_down
                            </span>
                          </button>
                        )}
                        items={[
                          {
                            id: "edit-client",
                            label: "Editar ficha y contexto",
                            description: "Nombre, cuota €/mes y resumen",
                            icon: <Pencil className="w-3.5 h-3.5" />,
                            onSelect: openEditClientModal,
                          },
                          {
                            id: "channels",
                            label: "Contactos, redes y accesos",
                            description: "WhatsApp, Maps, Web demo/prod",
                            icon: <Phone className="w-3.5 h-3.5" />,
                            onSelect: () => setIsChannelsModalOpen(true),
                          },
                          {
                            id: "sources",
                            label: "Fuentes Web",
                            badge: webSources.filter(
                              (s) => s.clientId === detail.id
                            ).length,
                            icon: <Globe className="w-3.5 h-3.5 text-cyan-300" />,
                            onSelect: () =>
                              onOpenSourcesForClient({
                                id: detail.id,
                                name: detail.name,
                              }),
                          },
                          "divider",
                          {
                            id: "delete-client",
                            label: "Eliminar cliente",
                            danger: true,
                            icon: <Trash2 className="w-3.5 h-3.5" />,
                            onSelect: () => void handleDeleteClient(),
                          },
                        ]}
                      />
                    </div>
                  </div>

                  {/* Clean Read-Only General Summary Row (Stitch surface-container-low) */}
                  <div className="flex items-start justify-between gap-4 bg-[#1d1a23] rounded-[2px] p-2.5">
                    {detail.generalSummary ? (
                      <p className="stitch-body-md text-[#cbc3d7] line-clamp-2 flex-1">
                        {detail.generalSummary}
                      </p>
                    ) : (
                      <p className="stitch-body-md text-[#cbc3d7]/55 italic flex-1">
                        Sin contexto general todavía.
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={openEditClientModal}
                      className="shrink-0 flex items-center gap-1 text-[#cbc3d7] hover:text-[#d0bcff] stitch-body-sm px-2 py-1 rounded-[2px] hover:bg-[#2c2832] transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        edit
                      </span>
                      <span>Editar</span>
                    </button>
                  </div>
                </section>
                )}

                {/* Active Sub-view Content */}
                {activeTab === "proposals" && (
                  <ClientProposalsPanel
                    key={detail.id}
                    clientId={detail.id}
                    clientName={detail.name}
                    businessType={detail.businessType}
                    contactName={detail.contactName}
                    whatsappPhone={detail.whatsapp}
                    proposals={detail.proposals}
                    deliverables={detail.deliverables}
                    createAction={
                      pendingCreate &&
                      (pendingCreate.type === "proposal" ||
                        pendingCreate.type === "plan")
                        ? {
                            type: pendingCreate.type,
                            seq: pendingCreate.seq,
                          }
                        : null
                    }
                    onCreateActionConsumed={clearPendingCreate}
                    onRefreshClient={handleRefreshActive}
                    onAskBizCopilot={handleAskBizCopilot}
                  />
                )}

                {activeTab === "deliverables" && (
                  <ClientDeliverablesPanel
                    key={detail.id}
                    clientId={detail.id}
                    deliverables={detail.deliverables}
                    createTriggerSeq={
                      pendingCreate?.type === "deliverable"
                        ? pendingCreate.seq
                        : 0
                    }
                    onCreateTriggerConsumed={clearPendingCreate}
                    onRefreshClient={handleRefreshActive}
                  />
                )}

                {activeTab === "payments" && (
                  <ClientPaymentsPanel
                    key={detail.id}
                    clientId={detail.id}
                    monthlyFeeEur={detail.monthlyFeeEur}
                    payments={detail.payments}
                    createTriggerSeq={
                      pendingCreate?.type === "payment" ? pendingCreate.seq : 0
                    }
                    onCreateTriggerConsumed={clearPendingCreate}
                    onRefreshClient={handleRefreshActive}
                  />
                )}

                {activeTab === "tree" && (
                  <ClientTimelineTree
                    key={detail.id}
                    clientId={detail.id}
                    clientName={detail.name}
                    nodes={detail.timelineNodes}
                    createTriggerSeq={
                      pendingCreate?.type === "milestone"
                        ? pendingCreate.seq
                        : 0
                    }
                    onCreateTriggerConsumed={clearPendingCreate}
                    onRefreshClient={handleRefreshActive}
                    onAskCopilot={handleAskBizCopilot}
                  />
                )}

                {activeTab === "copilot" && (
                  <div className="h-[480px] xl:hidden">
                    <ClientCopilotPanel
                      clientId={detail.id}
                      clientName={detail.name}
                      savedSources={webSources}
                      externalPrompt={externalPrompt}
                      onClientMutated={handleRefreshActive}
                      onSourcesMutated={onRefreshWebSources}
                      onSaveCitation={onSaveCitation}
                      onOpenAgentProfile={onOpenAgentProfile}
                    />
                  </div>
                )}
              </>
            )}
            </div>
          </div>

          {/* Desktop Persistent CHRON-BIZ Side Copilot */}
          {detail && isCopilotDrawerOpen && (
            <aside className="hidden xl:flex w-80 2xl:w-96 border-l border-[#252239] h-full flex-col flex-shrink-0 p-3 bg-[#0d0c16]">
              <ClientCopilotPanel
                clientId={detail.id}
                clientName={detail.name}
                savedSources={webSources}
                externalPrompt={externalPrompt}
                onClientMutated={handleRefreshActive}
                onSourcesMutated={onRefreshWebSources}
                onSaveCitation={onSaveCitation}
                onOpenAgentProfile={onOpenAgentProfile}
              />
            </aside>
          )}
        </section>
      </div>

      {/* Modal 1: New Client */}
      <ClientModal
        open={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        title="Nuevo Cliente / Proyecto"
        subtitle="Alta rápida en tu CRM de agencia"
        size="md"
      >
        <form onSubmit={handleCreateClient} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Nombre del negocio *
              </label>
              <input
                type="text"
                required
                value={newForm.name}
                onChange={(e) =>
                  setNewForm((p) => ({ ...p, name: e.target.value }))
                }
                placeholder="Ej. Restaurante La Palma"
                className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Rubro / Actividad
              </label>
              <input
                type="text"
                value={newForm.businessType}
                onChange={(e) =>
                  setNewForm((p) => ({ ...p, businessType: e.target.value }))
                }
                placeholder="Ej. Hostelería / Clínica / Tienda"
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Estado inicial
              </label>
              <select
                value={newForm.status}
                onChange={(e) =>
                  setNewForm((p) => ({
                    ...p,
                    status: e.target.value as ClientStatus,
                  }))
                }
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              >
                {Object.entries(CLIENT_STATUS_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-silk text-emerald-300 uppercase mb-1">
                Cuota mensual prevista (€)
              </label>
              <input
                type="number"
                min={0}
                value={newForm.monthlyFeeEur}
                onChange={(e) =>
                  setNewForm((p) => ({ ...p, monthlyFeeEur: e.target.value }))
                }
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-emerald-300 outline-none"
              />
            </div>

            <input
              type="text"
              value={newForm.contactName}
              onChange={(e) =>
                setNewForm((p) => ({ ...p, contactName: e.target.value }))
              }
              placeholder="Contacto principal"
              className="bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />

            <input
              type="text"
              value={newForm.whatsapp}
              onChange={(e) =>
                setNewForm((p) => ({ ...p, whatsapp: e.target.value }))
              }
              placeholder="WhatsApp (+34 ...)"
              className="bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
            />
          </div>

          <input
            type="url"
            value={newForm.instagramUrl}
            onChange={(e) =>
              setNewForm((p) => ({ ...p, instagramUrl: e.target.value }))
            }
            placeholder="URL Instagram (opcional)"
            className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-cyan-200 outline-none"
          />

          <textarea
            rows={2}
            value={newForm.generalSummary}
            onChange={(e) =>
              setNewForm((p) => ({ ...p, generalSummary: e.target.value }))
            }
            placeholder="Qué necesita el cliente y qué acuerdo le propusiste..."
            className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-[#26233b]">
            <button
              type="button"
              onClick={() => setIsNewModalOpen(false)}
              className="cyber-btn text-[11px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creatingClient}
              className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{creatingClient ? "Creando..." : "Crear cliente"}</span>
            </button>
          </div>
        </form>
      </ClientModal>

      {/* Modal 2: Edit Client Summary & Quota */}
      <ClientModal
        open={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title="Editar ficha y contexto general"
        subtitle={detail?.name}
        size="md"
      >
        <form onSubmit={handleSaveEditModal} className="space-y-3">
          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Nombre del cliente *
            </label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Rubro / Tipo
              </label>
              <input
                type="text"
                value={editBusinessType}
                onChange={(e) => setEditBusinessType(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Estado
              </label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as ClientStatus)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              >
                {Object.entries(CLIENT_STATUS_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-silk text-emerald-300 uppercase mb-1">
                Cuota (€/mes)
              </label>
              <input
                type="number"
                min={0}
                value={editFee}
                onChange={(e) => setEditFee(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-emerald-300 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Contexto general, trato y oportunidad
            </label>
            <textarea
              rows={4}
              value={editSummary}
              onChange={(e) => setEditSummary(e.target.value)}
              placeholder="Ubicación, persona de contacto, necesidades y propuesta..."
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-emerald-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none leading-relaxed"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#26233b]">
            <button
              type="button"
              onClick={() => setIsEditModalOpen(false)}
              className="cyber-btn text-[11px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
            >
              {savingEdit ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>{savingEdit ? "Guardando..." : "Guardar ficha"}</span>
            </button>
          </div>
        </form>
      </ClientModal>

      {/* Modal 3: Contacts, Channels, Dates & Operational Notes */}
      {detail && (
        <ClientModal
          open={isChannelsModalOpen}
          onClose={() => setIsChannelsModalOpen(false)}
          title="Contactos, redes y accesos"
          subtitle={`${detail.name} · Enlaces directos, fechas y referencias`}
          size="lg"
        >
          <ClientChannelsPanel
            client={detail}
            embeddedInModal
            onRefreshClient={handleRefreshActive}
            onSaved={() => {
              setIsChannelsModalOpen(false);
              setBanner("Canales, fechas y notas operativas guardados.");
            }}
            onCancel={() => setIsChannelsModalOpen(false)}
          />
        </ClientModal>
      )}

      {/* Modal 4: Collaborative Share Access */}
      {detail && (
        <ClientShareModal
          open={isShareModalOpen}
          clientId={detail.id}
          clientName={detail.name}
          onClose={() => setIsShareModalOpen(false)}
        />
      )}
    </div>
  );
};
