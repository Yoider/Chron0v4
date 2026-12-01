"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AgentId,
  Company,
  CompanyContact,
  CompanyDetail,
  GmailConnectionStatus,
  LeadStatus,
  LeadTier,
  WebSource,
} from "@/types";
import { AgentBadge } from "@/components/agents/AgentBadge";
import { CompanyContactsPanel } from "./CompanyContactsPanel";
import { CompanyContextTree } from "./CompanyContextTree";
import { CompanyEmailCenter } from "./CompanyEmailCenter";
import { CompanyCopilotPanel } from "./CompanyCopilotPanel";
import { sound } from "@/lib/audio";
import type { GmailSupervisorControls } from "@/hooks/useGmailReplySupervisor";
import {
  Bell,
  BellRing,
  Bot,
  Building2,
  Check,
  ExternalLink,
  GitBranch,
  Globe,
  Loader2,
  Mail,
  Menu,
  PanelLeft,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";

interface CompaniesWorkspaceProps {
  isSidebarCollapsedDesktop: boolean;
  onOpenSidebarMobile: () => void;
  onExpandSidebarDesktop: () => void;
  oauthNotice?: string | null;
  supervisor?: GmailSupervisorControls;
  focusCompanyRequest?: { companyId: string; seq: number } | null;
  webSources: WebSource[];
  onRefreshWebSources: () => Promise<void>;
  onSaveCitation: (input: {
    url: string;
    title?: string;
    companyId?: string | null;
    sessionId?: string | null;
  }) => Promise<WebSource | null>;
  onOpenSourcesForCompany: (company: { id: string; name: string }) => void;
  onOpenAgentProfile?: (agentId: AgentId) => void;
}

type DetailTab = "emails" | "tree" | "contacts" | "copilot";

const STATUS_LABELS: Record<LeadStatus, { label: string; badgeClass: string }> = {
  PENDING: {
    label: "Pendiente",
    badgeClass: "border-slate-500/60 bg-slate-900/70 text-slate-200",
  },
  DRAFT_READY: {
    label: "Borrador listo",
    badgeClass: "border-purple-500/60 bg-purple-950/70 text-purple-200",
  },
  SENT: {
    label: "Enviado",
    badgeClass: "border-emerald-500/60 bg-emerald-950/70 text-emerald-200",
  },
  FOLLOW_UP: {
    label: "Requiere respuesta",
    badgeClass: "border-cyan-500/70 bg-cyan-950/70 text-cyan-200",
  },
  INTERVIEW: {
    label: "Entrevista",
    badgeClass: "border-amber-500/70 bg-amber-950/70 text-amber-200",
  },
  ARCHIVED: {
    label: "Archivado",
    badgeClass: "border-zinc-600/60 bg-zinc-900/70 text-zinc-400",
  },
};

const TIER_COLORS: Record<LeadTier, string> = {
  TIER_1: "border-amber-500/60 bg-amber-950/70 text-amber-200",
  TIER_2: "border-violet-500/60 bg-violet-950/70 text-violet-200",
  TIER_3: "border-sky-500/60 bg-sky-950/70 text-sky-200",
};

export const CompaniesWorkspace: React.FC<CompaniesWorkspaceProps> = ({
  isSidebarCollapsedDesktop,
  onOpenSidebarMobile,
  onExpandSidebarDesktop,
  oauthNotice,
  supervisor,
  focusCompanyRequest,
  webSources,
  onRefreshWebSources,
  onSaveCitation,
  onOpenSourcesForCompany,
  onOpenAgentProfile,
}) => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CompanyDetail | null>(null);
  const [gmailStatus, setGmailStatus] = useState<GmailConnectionStatus | null>(
    null
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<LeadTier | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = useState<LeadStatus | "ALL">("ALL");

  const [activeDetailTab, setActiveDetailTab] = useState<DetailTab>("emails");
  const [isCopilotDrawerOpen, setIsCopilotDrawerOpen] = useState(true);
  const [preferredContactId, setPreferredContactId] = useState<string | null>(
    null
  );
  const [externalPrompt, setExternalPrompt] = useState<{
    seq: number;
    text: string;
  } | null>(null);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [isSyncingGmail, setIsSyncingGmail] = useState(false);
  const [banner, setBanner] = useState<string | null>(oauthNotice ?? null);

  // Editable General Summary
  const [summaryDraft, setSummaryDraft] = useState("");
  const [savingSummary, setSavingSummary] = useState(false);

  // Create Company Modal
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [newCompanyForm, setNewCompanyForm] = useState({
    name: "",
    sector: "",
    tier: "TIER_1" as LeadTier,
    techStack: "",
    websiteUrl: "",
    sourceEvent: "InproInnova 2026",
    generalSummary: "",
    contactName: "",
    contactRole: "RRHH",
    contactEmail: "",
    contactPhone: "",
  });
  const [creatingCompany, setCreatingCompany] = useState(false);

  const fetchGmailStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/networking/gmail/status");
      const data: {
        success?: boolean;
        gmail?: GmailConnectionStatus;
        status?: GmailConnectionStatus;
      } = await res.json();
      const resolved = data.gmail ?? data.status ?? null;
      if (data.success && resolved) {
        setGmailStatus(resolved);
      }
    } catch (err) {
      console.error("Error fetching Gmail status:", err);
    }
  }, []);

  const fetchCompanyDetail = useCallback(async (companyId: string) => {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/companies/${companyId}`);
      const data: { success?: boolean; company?: CompanyDetail } =
        await res.json();
      if (data.success && data.company) {
        setDetail(data.company);
        setSummaryDraft(data.company.generalSummary ?? "");
      }
    } catch (err) {
      console.error("Error fetching company detail:", err);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const fetchCompaniesList = useCallback(
    async (keepSelectedId?: string | null) => {
      setLoadingList(true);
      try {
        const res = await fetch("/api/companies");
        const data: { success?: boolean; companies?: Company[] } =
          await res.json();
        if (data.success && data.companies) {
          setCompanies(data.companies);
          const candidateId =
            keepSelectedId &&
            data.companies.some((c) => c.id === keepSelectedId)
              ? keepSelectedId
              : data.companies[0]?.id ?? null;
          setSelectedId(candidateId);
          if (candidateId) {
            await fetchCompanyDetail(candidateId);
          } else {
            setDetail(null);
          }
        }
      } catch (err) {
        console.error("Error fetching companies:", err);
      } finally {
        setLoadingList(false);
      }
    },
    [fetchCompanyDetail]
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      void fetchCompaniesList();
      void fetchGmailStatus();
    });
    return () => {
      active = false;
    };
  }, [fetchCompaniesList, fetchGmailStatus]);

  useEffect(() => {
    if (!oauthNotice) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) setBanner(oauthNotice);
    });
    return () => {
      active = false;
    };
  }, [oauthNotice]);

  const handleRefreshActive = useCallback(async () => {
    if (!selectedId) {
      await fetchCompaniesList();
      return;
    }
    const [listRes] = await Promise.all([
      fetch("/api/companies"),
      fetchCompanyDetail(selectedId),
    ]);
    const listData: { success?: boolean; companies?: Company[] } =
      await listRes.json();
    if (listData.success && listData.companies) {
      setCompanies(listData.companies);
    }
  }, [selectedId, fetchCompanyDetail, fetchCompaniesList]);

  const supervisorSyncRevision = supervisor?.syncRevision ?? 0;
  useEffect(() => {
    if (supervisorSyncRevision === 0) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void handleRefreshActive();
      }
    });
    return () => {
      active = false;
    };
  }, [supervisorSyncRevision, handleRefreshActive]);

  const markCompanyReadLocally = useCallback(
    (companyId: string) => {
      setCompanies((prev) =>
        prev.map((c) =>
          c.id === companyId ? { ...c, unreadRepliesCount: 0 } : c
        )
      );
      if (supervisor) {
        void supervisor.markCompanyRead(companyId);
      }
    },
    [supervisor]
  );

  useEffect(() => {
    if (!focusCompanyRequest) return;
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      setSelectedId(focusCompanyRequest.companyId);
      setPreferredContactId(null);
      setActiveDetailTab("emails");
      await fetchCompanyDetail(focusCompanyRequest.companyId);
      if (active) {
        markCompanyReadLocally(focusCompanyRequest.companyId);
      }
    });
    return () => {
      active = false;
    };
  }, [focusCompanyRequest, fetchCompanyDetail, markCompanyReadLocally]);

  const effectiveGmailStatus = useMemo<GmailConnectionStatus | null>(() => {
    if (!gmailStatus && !supervisor?.state) return null;
    return {
      configured:
        supervisor?.state?.configured ?? gmailStatus?.configured ?? false,
      connected:
        supervisor?.state?.connected ?? gmailStatus?.connected ?? false,
      email: supervisor?.state?.email ?? gmailStatus?.email ?? null,
      lastSyncedAt:
        supervisor?.state?.lastSyncedAt ?? gmailStatus?.lastSyncedAt ?? null,
      redirectUri: gmailStatus?.redirectUri ?? "",
      supervisorEnabled: supervisor?.state?.supervisorEnabled,
      supervisorIntervalSec: supervisor?.state?.supervisorIntervalSec,
      unreadRepliesCount: supervisor?.state?.unreadRepliesCount,
    };
  }, [gmailStatus, supervisor?.state]);

  const filteredCompanies = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return companies.filter((c) => {
      if (tierFilter !== "ALL" && c.tier !== tierFilter) return false;
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (!term) return true;
      const inName = c.name.toLowerCase().includes(term);
      const inSector = (c.sector ?? "").toLowerCase().includes(term);
      const inStack = (c.techStack ?? "").toLowerCase().includes(term);
      const inContacts = (c.contacts ?? []).some(
        (ct) =>
          ct.name.toLowerCase().includes(term) ||
          (ct.email ?? "").toLowerCase().includes(term) ||
          (ct.role ?? "").toLowerCase().includes(term)
      );
      return inName || inSector || inStack || inContacts;
    });
  }, [companies, searchQuery, tierFilter, statusFilter]);

  const handleSelectCompany = async (companyId: string) => {
    sound.playClick();
    const targetCompany = companies.find((c) => c.id === companyId);
    const hasUnread = (targetCompany?.unreadRepliesCount ?? 0) > 0;
    setSelectedId(companyId);
    setPreferredContactId(null);
    if (hasUnread) {
      setActiveDetailTab("emails");
    }
    await fetchCompanyDetail(companyId);
    if (hasUnread) {
      markCompanyReadLocally(companyId);
    }
  };

  const handleSaveGeneralSummary = async () => {
    if (!detail) return;
    setSavingSummary(true);
    try {
      const res = await fetch(`/api/companies/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ generalSummary: summaryDraft }),
      });
      if (res.ok) {
        sound.playHabitComplete();
        setBanner("Resumen general actualizado.");
        await handleRefreshActive();
      }
    } catch (err) {
      console.error("Error updating summary:", err);
    } finally {
      setSavingSummary(false);
    }
  };

  const handleChangeStatusOrTier = async (patch: {
    status?: LeadStatus;
    tier?: LeadTier;
  }) => {
    if (!detail) return;
    sound.playClick();
    try {
      const res = await fetch(`/api/companies/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        await handleRefreshActive();
      }
    } catch (err) {
      console.error("Error updating company fields:", err);
    }
  };

  const handleDeleteCompany = async () => {
    if (!detail) return;
    if (!window.confirm(`¿Eliminar la empresa "${detail.name}" y todo su historial?`)) {
      return;
    }
    sound.playDelete();
    try {
      await fetch(`/api/companies/${detail.id}`, { method: "DELETE" });
      setBanner(`Empresa "${detail.name}" eliminada.`);
      await fetchCompaniesList(null);
    } catch (err) {
      console.error("Error deleting company:", err);
    }
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompanyForm.name.trim()) return;

    setCreatingCompany(true);
    try {
      const payload = {
        name: newCompanyForm.name.trim(),
        sector: newCompanyForm.sector.trim() || undefined,
        tier: newCompanyForm.tier,
        techStack: newCompanyForm.techStack.trim() || undefined,
        websiteUrl: newCompanyForm.websiteUrl.trim() || undefined,
        sourceEvent: newCompanyForm.sourceEvent.trim() || "InproInnova 2026",
        generalSummary: newCompanyForm.generalSummary.trim() || undefined,
        ...(newCompanyForm.contactName.trim()
          ? {
              initialContact: {
                name: newCompanyForm.contactName.trim(),
                role: newCompanyForm.contactRole.trim() || undefined,
                email: newCompanyForm.contactEmail.trim() || undefined,
                phone: newCompanyForm.contactPhone.trim() || undefined,
              },
            }
          : {}),
      };

      const res = await fetch("/api/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data: { success?: boolean; company?: CompanyDetail; error?: string } =
        await res.json();

      if (res.ok && data.success && data.company) {
        sound.playHabitComplete();
        setIsNewModalOpen(false);
        setNewCompanyForm({
          name: "",
          sector: "",
          tier: "TIER_1",
          techStack: "",
          websiteUrl: "",
          sourceEvent: "InproInnova 2026",
          generalSummary: "",
          contactName: "",
          contactRole: "RRHH",
          contactEmail: "",
          contactPhone: "",
        });
        await fetchCompaniesList(data.company.id);
      } else {
        setBanner(data.error || "No se pudo crear la empresa.");
      }
    } catch (err) {
      console.error("Error creating company:", err);
      setBanner("Error de red creando empresa.");
    } finally {
      setCreatingCompany(false);
    }
  };

  const handleSyncGmail = async (targetCompanyId?: string) => {
    sound.playClick();
    setIsSyncingGmail(true);
    try {
      if (supervisor) {
        const outcome = await supervisor.checkNow(
          targetCompanyId && targetCompanyId !== "all"
            ? targetCompanyId
            : undefined
        );
        setBanner(outcome.summary);
        await handleRefreshActive();
        return;
      }

      const target = targetCompanyId || "all";
      const res = await fetch(`/api/companies/${target}/emails/sync`, {
        method: "POST",
      });
      const data: { success?: boolean; summary?: string; error?: string } =
        await res.json();
      setBanner(
        data.success
          ? data.summary || "Hilos Gmail sincronizados."
          : data.error || "No se pudo sincronizar Gmail."
      );
      await handleRefreshActive();
    } catch (err) {
      console.error("Error syncing Gmail:", err);
      setBanner("Error de red sincronizando Gmail.");
    } finally {
      setIsSyncingGmail(false);
    }
  };

  const handleAskCompanyCopilot = (promptText: string) => {
    setIsCopilotDrawerOpen(true);
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      setActiveDetailTab("copilot");
    }
    setExternalPrompt((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      text: promptText,
    }));
  };

  const handleComposeForContact = (contact: CompanyContact) => {
    setPreferredContactId(contact.id);
    setActiveDetailTab("emails");
  };

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col bg-[#0c0c12] overflow-hidden">
      {/* Top Bar */}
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
            <Building2 className="w-4 h-4 text-purple-400 flex-shrink-0" />
            <h1 className="font-silk text-xs sm:text-sm text-white tracking-wider truncate">
              EMPRESAS & EMAILING
            </h1>
            <span className="pixel-tag text-[9px] border-purple-500/50 bg-[#1c1633] text-purple-200">
              {companies.length}
            </span>
            <AgentBadge
              agentId="CHRON-CAREER"
              onClick={onOpenAgentProfile}
              size="xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {effectiveGmailStatus?.connected ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 bg-emerald-950/60 border border-emerald-500/45 text-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>{effectiveGmailStatus.email}</span>
              </span>

              {supervisor && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      void supervisor.toggleSupervisor();
                    }}
                    className={`cyber-btn text-[10px] py-1 px-2 gap-1 ${
                      effectiveGmailStatus.supervisorEnabled !== false
                        ? "border-emerald-500/60 bg-emerald-950/50 text-emerald-200"
                        : "border-amber-500/60 bg-amber-950/50 text-amber-200"
                    }`}
                    title="Activar o pausar el supervisor automático de respuestas Gmail"
                  >
                    <Radio
                      className={`w-3 h-3 ${
                        effectiveGmailStatus.supervisorEnabled !== false
                          ? "animate-pulse"
                          : ""
                      }`}
                    />
                    <span>
                      {effectiveGmailStatus.supervisorEnabled !== false
                        ? "Radar ON"
                        : "Pausado"}
                    </span>
                  </button>

                  <select
                    aria-label="Intervalo del supervisor Gmail"
                    value={effectiveGmailStatus.supervisorIntervalSec ?? 120}
                    onChange={(e) => {
                      sound.playClick();
                      void supervisor.setIntervalSec(Number(e.target.value));
                    }}
                    className="bg-[#151324] border border-[#2d2947] focus:border-[#8b5cf6] px-2 py-1 text-[10px] font-mono text-purple-200 outline-none"
                    title="Frecuencia automática de revisión"
                  >
                    <option value={60}>Cada 1m</option>
                    <option value={120}>Cada 2m</option>
                    <option value={300}>Cada 5m</option>
                    <option value={900}>Cada 15m</option>
                  </select>

                  {supervisor.notificationPermission !== "unsupported" && (
                    <button
                      type="button"
                      onClick={() =>
                        void supervisor.requestDesktopNotifications()
                      }
                      className={`cyber-btn text-[10px] py-1 px-2 gap-1 ${
                        supervisor.notificationPermission === "granted"
                          ? "border-emerald-500/55 bg-emerald-950/45 text-emerald-200"
                          : "border-cyan-500/55 text-cyan-200"
                      }`}
                      title={
                        supervisor.notificationPermission === "granted"
                          ? "Notificaciones de escritorio activas en Windows/navegador"
                          : "Activar notificaciones de escritorio cuando llegue una respuesta"
                      }
                    >
                      {supervisor.notificationPermission === "granted" ? (
                        <BellRing className="w-3 h-3" />
                      ) : (
                        <Bell className="w-3 h-3" />
                      )}
                      <span className="hidden xl:inline">
                        {supervisor.notificationPermission === "granted"
                          ? "Alertas PC ON"
                          : "Alertas PC"}
                      </span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => void handleSyncGmail("all")}
                disabled={isSyncingGmail || Boolean(supervisor?.isChecking)}
                className="cyber-btn text-[11px] gap-1.5"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    isSyncingGmail || supervisor?.isChecking ? "animate-spin" : ""
                  }`}
                />
                <span className="hidden sm:inline">Revisar ahora</span>
              </button>

              {effectiveGmailStatus.lastSyncedAt && (
                <span className="hidden 2xl:inline text-[10px] font-mono text-purple-300/65">
                  Últ:{" "}
                  {new Date(
                    effectiveGmailStatus.lastSyncedAt
                  ).toLocaleTimeString("es-ES", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              )}
            </div>
          ) : (
            <a
              href="/api/networking/gmail/auth?returnTo=%2F%3Fview%3Dcompanies"
              className="cyber-btn text-[11px] gap-1.5 border-amber-500/55 text-amber-200"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Conectar Gmail</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setIsNewModalOpen(true);
            }}
            className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva Empresa</span>
          </button>
        </div>
      </header>

      {(banner || supervisor?.lastError) && (
        <div
          className={`px-4 py-2 border-b flex items-center justify-between gap-2 text-xs font-chat ${
            (banner &&
              (banner.startsWith("No se pudo") || banner.startsWith("Error"))) ||
            (!banner && supervisor?.lastError)
              ? "bg-rose-950/85 border-rose-500/70 text-rose-100"
              : "bg-[#1a1530] border-[#4c337d] text-purple-100"
          }`}
        >
          <span className="break-words">
            {(banner || supervisor?.lastError || "")
              .split(/(https?:\/\/[^\s]+)/g)
              .map((part, idx) =>
                /^https?:\/\//.test(part) ? (
                  <a
                    key={`bn-url-${idx}`}
                    href={part}
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-300 underline hover:text-white"
                  >
                    {part}
                  </a>
                ) : (
                  <React.Fragment key={`bn-txt-${idx}`}>{part}</React.Fragment>
                )
              )}
          </span>
          {banner && (
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-purple-300 hover:text-white flex-shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Main Master-Detail Split */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Companies List */}
        <section className="w-full lg:w-72 xl:w-80 border-b lg:border-b-0 lg:border-r border-[#252239] bg-[#0e0d17] flex flex-col max-h-56 lg:max-h-none flex-shrink-0">
          <div className="p-3 space-y-2 border-b border-[#211e33]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-purple-400/70 absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar empresa, RRHH o stack..."
                className="w-full bg-[#151324] border border-[#2d2947] focus:border-[#8b5cf6] pl-8 pr-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={tierFilter}
                onChange={(e) =>
                  setTierFilter(e.target.value as LeadTier | "ALL")
                }
                className="flex-1 bg-[#151324] border border-[#2d2947] px-2 py-1 text-[10px] font-mono text-purple-200 outline-none"
              >
                <option value="ALL">Todos Tiers</option>
                <option value="TIER_1">TIER 1</option>
                <option value="TIER_2">TIER 2</option>
                <option value="TIER_3">TIER 3</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as LeadStatus | "ALL")
                }
                className="flex-1 bg-[#151324] border border-[#2d2947] px-2 py-1 text-[10px] font-mono text-purple-200 outline-none"
              >
                <option value="ALL">Todos Estados</option>
                {Object.entries(STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {loadingList ? (
              <div className="flex items-center justify-center py-8 text-xs text-purple-300/65 gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Cargando empresas...</span>
              </div>
            ) : filteredCompanies.length === 0 ? (
              <div className="p-4 text-center text-xs font-chat text-purple-300/60">
                No hay empresas que coincidan con el filtro.
              </div>
            ) : (
              filteredCompanies.map((comp) => {
                const active = comp.id === selectedId;
                const statusMeta = STATUS_LABELS[comp.status];
                const unreadCount = comp.unreadRepliesCount ?? 0;
                return (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() => void handleSelectCompany(comp.id)}
                    className={`w-full text-left p-2.5 border transition-all cursor-pointer ${
                      active
                        ? "bg-[#1d1834] border-[#8b5cf6] shadow-[2px_2px_0px_#06060a]"
                        : unreadCount > 0
                        ? "bg-[#111e2a] border-cyan-400/75 hover:border-cyan-300"
                        : "bg-[#131120] border-[#26223b] hover:border-[#4b3e78]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-chat text-xs font-semibold text-white truncate">
                        {comp.name}
                      </span>
                      <span
                        className={`pixel-tag text-[8px] flex-shrink-0 ${
                          TIER_COLORS[comp.tier]
                        }`}
                      >
                        {comp.tier.replace("_", " ")}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1 min-w-0 flex-wrap">
                        <span
                          className={`pixel-tag text-[8px] ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        {unreadCount > 0 && (
                          <span className="pixel-tag text-[8px] border-cyan-400/80 bg-cyan-950/90 text-cyan-200 animate-pulse">
                            NUEVA RESPUESTA ({unreadCount})
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-purple-300/65 flex-shrink-0">
                        {comp._count?.contacts ?? 0}c ·{" "}
                        {comp._count?.emails ?? 0}m ·{" "}
                        {comp._count?.contextNodes ?? 0}n
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Detail Workspace + Optional Side Company Copilot */}
        <section className="flex-1 min-w-0 min-h-0 flex overflow-hidden">
          <div className="flex-1 min-w-0 h-full overflow-y-auto p-4 sm:p-5 space-y-5">
            {loadingDetail && !detail ? (
              <div className="flex items-center justify-center py-16 gap-2 text-purple-300/70 text-xs">
                <Loader2 className="w-5 h-5 animate-spin text-purple-400" />
                <span>Cargando dossier de empresa...</span>
              </div>
            ) : !detail ? (
              <div className="notion-box p-8 text-center space-y-3 max-w-md mx-auto mt-10">
                <Building2 className="w-8 h-8 text-purple-400 mx-auto" />
                <h2 className="font-silk text-sm text-white">
                  Selecciona o crea una empresa
                </h2>
                <p className="font-chat text-xs text-purple-200/75">
                  Aquí gestionarás contactos de RRHH/CTO, su Árbol Temporal de Contexto y los correos asistidos por Chron_0V4.
                </p>
              </div>
            ) : (
              <>
                {/* Company Header & General Summary */}
                <div className="notion-box-purple p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-silk text-base text-white">
                          {detail.name}
                        </h2>
                        {detail.websiteUrl && (
                          <a
                            href={detail.websiteUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-300 hover:underline"
                          >
                            <Globe className="w-3 h-3" />
                            <span>Web</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-purple-300/75">
                        {detail.sector && <span>Sector: {detail.sector}</span>}
                        {detail.techStack && (
                          <span>· Stack: {detail.techStack}</span>
                        )}
                        <span>· Origen: {detail.sourceEvent}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={detail.tier}
                        onChange={(e) =>
                          void handleChangeStatusOrTier({
                            tier: e.target.value as LeadTier,
                          })
                        }
                        className="bg-[#0d0c16] border border-[#3d3463] px-2 py-1 text-[11px] font-mono text-white outline-none"
                      >
                        <option value="TIER_1">TIER 1</option>
                        <option value="TIER_2">TIER 2</option>
                        <option value="TIER_3">TIER 3</option>
                      </select>

                      <select
                        value={detail.status}
                        onChange={(e) =>
                          void handleChangeStatusOrTier({
                            status: e.target.value as LeadStatus,
                          })
                        }
                        className="bg-[#0d0c16] border border-[#3d3463] px-2 py-1 text-[11px] font-mono text-white outline-none"
                      >
                        {Object.entries(STATUS_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          setIsCopilotDrawerOpen((prev) => !prev)
                        }
                        className={`hidden xl:inline-flex cyber-btn text-[11px] gap-1.5 ${
                          isCopilotDrawerOpen ? "cyber-btn-accent" : ""
                        }`}
                      >
                        <Bot className="w-3.5 h-3.5" />
                        <span>Copiloto</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteCompany()}
                        title="Eliminar empresa"
                        className="cyber-btn cyber-btn-red p-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* General Context Summary Editor */}
                  <div className="pt-2 border-t border-white/10 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-silk text-purple-300/85 uppercase">
                        Nota / Contexto General de la Empresa
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleSaveGeneralSummary()}
                        disabled={savingSummary}
                        className="text-[10px] font-mono px-2.5 py-0.5 bg-[#23193d] hover:bg-[#34235e] border border-[#7c3aed]/70 text-purple-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        <span>{savingSummary ? "Guardando..." : "Guardar nota"}</span>
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={summaryDraft}
                      onChange={(e) => setSummaryDraft(e.target.value)}
                      placeholder="Resume qué hace esta empresa, por qué encajas tú y el estado global del proceso..."
                      className="w-full bg-[#0d0c16] border border-[#2c2745] focus:border-[#8b5cf6] px-2.5 py-1.5 text-xs font-chat text-white outline-none resize-y"
                    />
                  </div>
                </div>

                {/* Detail Sub-tabs */}
                <div className="flex flex-wrap items-center gap-1.5 border-b border-[#252239] pb-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDetailTab("emails");
                      if (
                        detail &&
                        (companies.find((c) => c.id === detail.id)
                          ?.unreadRepliesCount ?? 0) > 0
                      ) {
                        markCompanyReadLocally(detail.id);
                      }
                    }}
                    className={`cyber-btn text-[11px] gap-1.5 ${
                      activeDetailTab === "emails" ? "cyber-btn-accent" : ""
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Correos ({detail.emails.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDetailTab("tree")}
                    className={`cyber-btn text-[11px] gap-1.5 ${
                      activeDetailTab === "tree" ? "cyber-btn-accent" : ""
                    }`}
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    <span>Árbol Temporal ({detail.contextNodes.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDetailTab("contacts")}
                    className={`cyber-btn text-[11px] gap-1.5 ${
                      activeDetailTab === "contacts" ? "cyber-btn-accent" : ""
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Contactos ({detail.contacts.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenSourcesForCompany({ id: detail.id, name: detail.name })}
                    className="cyber-btn text-[11px] gap-1.5 border-cyan-500/50 text-cyan-200"
                    title="Abrir fuentes web vinculadas a esta empresa"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>
                      Fuentes ({webSources.filter((s) => s.companyId === detail.id).length})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDetailTab("copilot")}
                    className={`xl:hidden cyber-btn text-[11px] gap-1.5 ${
                      activeDetailTab === "copilot" ? "cyber-btn-accent" : ""
                    }`}
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>Chat IA</span>
                  </button>
                </div>

                {/* Active Sub-tab Content */}
                {activeDetailTab === "emails" && (
                  <CompanyEmailCenter
                    companyId={detail.id}
                    companyName={detail.name}
                    contacts={detail.contacts}
                    emails={detail.emails}
                    gmailStatus={effectiveGmailStatus}
                    preferredContactId={preferredContactId}
                    onRefreshCompany={handleRefreshActive}
                    onSyncCompanyGmail={() => handleSyncGmail(detail.id)}
                    isSyncingGmail={
                      isSyncingGmail || Boolean(supervisor?.isChecking)
                    }
                    onAskCopilotDraft={handleAskCompanyCopilot}
                  />
                )}

                {activeDetailTab === "tree" && (
                  <CompanyContextTree
                    companyId={detail.id}
                    companyName={detail.name}
                    nodes={detail.contextNodes}
                    onRefreshCompany={handleRefreshActive}
                    onAskCopilot={handleAskCompanyCopilot}
                  />
                )}

                {activeDetailTab === "contacts" && (
                  <CompanyContactsPanel
                    companyId={detail.id}
                    contacts={detail.contacts}
                    onRefreshCompany={handleRefreshActive}
                    onComposeForContact={handleComposeForContact}
                  />
                )}

                {activeDetailTab === "copilot" && (
                  <div className="h-[480px] xl:hidden">
                    <CompanyCopilotPanel
                      companyId={detail.id}
                      companyName={detail.name}
                      savedSources={webSources}
                      externalPrompt={externalPrompt}
                      onCompanyMutated={handleRefreshActive}
                      onSourcesMutated={onRefreshWebSources}
                      onSaveCitation={onSaveCitation}
                      onOpenAgentProfile={onOpenAgentProfile}
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {/* Desktop Persistent Company Copilot Drawer */}
          {detail && isCopilotDrawerOpen && (
            <aside className="hidden xl:flex w-80 2xl:w-96 border-l border-[#252239] h-full flex-col flex-shrink-0 p-3 bg-[#0d0c16]">
              <CompanyCopilotPanel
                companyId={detail.id}
                companyName={detail.name}
                savedSources={webSources}
                externalPrompt={externalPrompt}
                onCompanyMutated={handleRefreshActive}
                onSourcesMutated={onRefreshWebSources}
                onSaveCitation={onSaveCitation}
                onOpenAgentProfile={onOpenAgentProfile}
              />
            </aside>
          )}
        </section>
      </div>

      {/* Create Company Modal */}
      {isNewModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateCompany}
            className="notion-box-purple max-w-xl w-full p-5 space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-silk text-xs text-white uppercase">
                Nueva Empresa + Contacto Inicial
              </h3>
              <button
                type="button"
                onClick={() => setIsNewModalOpen(false)}
                className="text-purple-300/70 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                  Nombre de la empresa *
                </label>
                <input
                  type="text"
                  required
                  value={newCompanyForm.name}
                  onChange={(e) =>
                    setNewCompanyForm((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="Ej. Ayesa / Soltel"
                  className="w-full bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                  Prioridad
                </label>
                <select
                  value={newCompanyForm.tier}
                  onChange={(e) =>
                    setNewCompanyForm((p) => ({
                      ...p,
                      tier: e.target.value as LeadTier,
                    }))
                  }
                  className="w-full bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
                >
                  <option value="TIER_1">TIER 1 (Contacto directo / RRHH)</option>
                  <option value="TIER_2">TIER 2 (Stand / Activo)</option>
                  <option value="TIER_3">TIER 3 (Portal / QR)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                  Sector
                </label>
                <input
                  type="text"
                  value={newCompanyForm.sector}
                  onChange={(e) =>
                    setNewCompanyForm((p) => ({ ...p, sector: e.target.value }))
                  }
                  placeholder="Ej. Consultoría IT / Salud"
                  className="w-full bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                  Stack tecnológico
                </label>
                <input
                  type="text"
                  value={newCompanyForm.techStack}
                  onChange={(e) =>
                    setNewCompanyForm((p) => ({
                      ...p,
                      techStack: e.target.value,
                    }))
                  }
                  placeholder="Ej. .NET, Next.js, Azure, IA"
                  className="w-full bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Contexto general inicial
              </label>
              <textarea
                rows={2}
                value={newCompanyForm.generalSummary}
                onChange={(e) =>
                  setNewCompanyForm((p) => ({
                    ...p,
                    generalSummary: e.target.value,
                  }))
                }
                placeholder="Qué hace la empresa y qué objetivo tenemos con ella..."
                className="w-full bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>

            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="text-[10px] font-silk text-cyan-300 uppercase">
                Primer contacto (opcional · luego podrás añadir más)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newCompanyForm.contactName}
                  onChange={(e) =>
                    setNewCompanyForm((p) => ({
                      ...p,
                      contactName: e.target.value,
                    }))
                  }
                  placeholder="Nombre contacto (ej. RRHH Sevilla)"
                  className="bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
                />
                <input
                  type="text"
                  value={newCompanyForm.contactRole}
                  onChange={(e) =>
                    setNewCompanyForm((p) => ({
                      ...p,
                      contactRole: e.target.value,
                    }))
                  }
                  placeholder="Cargo (RRHH, CTO...)"
                  className="bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
                />
                <input
                  type="email"
                  value={newCompanyForm.contactEmail}
                  onChange={(e) =>
                    setNewCompanyForm((p) => ({
                      ...p,
                      contactEmail: e.target.value,
                    }))
                  }
                  placeholder="Email directo"
                  className="bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
                />
                <input
                  type="text"
                  value={newCompanyForm.contactPhone}
                  onChange={(e) =>
                    setNewCompanyForm((p) => ({
                      ...p,
                      contactPhone: e.target.value,
                    }))
                  }
                  placeholder="Teléfono / WhatsApp"
                  className="bg-[#0d0c16] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsNewModalOpen(false)}
                className="cyber-btn text-[11px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={creatingCompany}
                className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {creatingCompany ? "Creando..." : "Crear empresa"}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
