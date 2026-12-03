"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  ClientDeliverable,
  ClientPlanOption,
  ClientProposal,
  ProposalPdfConfig,
  ProposalStatus,
} from "@/types";
import {
  ClientDropdownMenu,
  ClientModal,
  type ClientDropdownEntry,
} from "./ClientUiPrimitives";
import {
  ProposalPdfStudioModal,
  type ProposalPdfSavePayload,
} from "./pdf/ProposalPdfStudioModal";
import { sound } from "@/lib/audio";
import {
  Check,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";

interface ClientProposalsPanelProps {
  clientId: string;
  clientName: string;
  businessType?: string | null;
  contactName?: string | null;
  whatsappPhone: string | null;
  proposals: ClientProposal[];
  deliverables?: ClientDeliverable[];
  createAction?: { type: "proposal" | "plan"; seq: number } | null;
  onCreateActionConsumed?: () => void;
  onRefreshClient: () => Promise<void>;
  onAskBizCopilot: (prompt: string) => void;
}

const PROPOSAL_STATUS_META: Record<
  ProposalStatus,
  { label: string; cls: string }
> = {
  DRAFT: {
    label: "Borrador",
    cls: "border-purple-500/60 bg-purple-950/70 text-purple-200",
  },
  SENT: {
    label: "Enviada",
    cls: "border-cyan-500/60 bg-cyan-950/70 text-cyan-200",
  },
  ACCEPTED: {
    label: "Aceptada",
    cls: "border-emerald-500/60 bg-emerald-950/70 text-emerald-200",
  },
  REJECTED: {
    label: "Rechazada",
    cls: "border-rose-500/60 bg-rose-950/70 text-rose-200",
  },
};

function sanitizeWhatsappDigits(rawPhone: string | null | undefined): string {
  if (!rawPhone) return "";
  return rawPhone.replace(/[^\d]/g, "");
}

function parsePlansSafe(proposal: ClientProposal | null): ClientPlanOption[] {
  if (!proposal) return [];
  if (Array.isArray(proposal.plans)) return proposal.plans;
  try {
    const parsed = JSON.parse(proposal.plansJson) as unknown;
    return Array.isArray(parsed) ? (parsed as ClientPlanOption[]) : [];
  } catch {
    return [];
  }
}

function buildLocalWhatsappPreview(params: {
  clientName: string;
  trialSummary: string;
  webSetupSummary: string;
  plans: ClientPlanOption[];
}): string {
  const lines: string[] = [];
  lines.push(`Hola, te paso la propuesta para *${params.clientName}*:`);
  lines.push("");

  if (params.trialSummary.trim()) {
    lines.push("*1. Arranque / Semana de Prueba:*");
    lines.push(params.trialSummary.trim());
    lines.push("");
  }

  if (params.webSetupSummary.trim()) {
    lines.push("*2. Creación Web y Puesta en Marcha:*");
    lines.push(params.webSetupSummary.trim());
    lines.push("");
  }

  if (params.plans.length > 0) {
    lines.push("*3. Planes Disponibles:*");
    for (const plan of params.plans) {
      const cycle = plan.billingCycle === "ONE_TIME" ? "pago único" : "€/mes";
      const badge = plan.recommended ? " *(Recomendado)*" : "";
      const feats =
        plan.features.length > 0 ? ` — ${plan.features.join(" · ")}` : "";
      lines.push(
        `• *${plan.name} (${plan.priceEur} ${
          plan.billingCycle === "ONE_TIME" ? "€ " + cycle : cycle
        })*${badge}${feats}`
      );
    }
    lines.push("");
  }

  lines.push("¿Qué día y hora te viene mejor para verlo y arrancar?");
  return lines.join("\n");
}

function buildDefaultPlans(): ClientPlanOption[] {
  return [
    {
      name: "Plan Completo",
      priceEur: 180,
      billingCycle: "MONTHLY",
      recommended: true,
      features: [
        "3 Reels cortos/semana (~12/mes)",
        "4 publicaciones foto + 1 vídeo promo 45s",
        "Landing & Carta Digital con WhatsApp",
        "Sesión mensual de grabación incluida",
      ],
    },
    {
      name: "Plan Esencial",
      priceEur: 150,
      billingCycle: "MONTHLY",
      recommended: false,
      features: [
        "2 Reels cortos/semana (~8/mes)",
        "2 publicaciones de foto fija al mes",
        "Landing & Carta Digital con WhatsApp",
      ],
    },
  ];
}

export const ClientProposalsPanel: React.FC<ClientProposalsPanelProps> = ({
  clientId,
  clientName,
  businessType,
  contactName,
  whatsappPhone,
  proposals,
  deliverables = [],
  createAction = null,
  onCreateActionConsumed,
  onRefreshClient,
  onAskBizCopilot,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(
    proposals[0]?.id ?? null
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);
  const [isPdfStudioOpen, setIsPdfStudioOpen] = useState(false);

  // Proposal Create/Edit Modal State
  const [isProposalModalOpen, setIsProposalModalOpen] = useState(false);
  const [proposalModalMode, setProposalModalMode] = useState<"create" | "edit">(
    "edit"
  );
  const [pTitle, setPTitle] = useState("");
  const [pStatus, setPStatus] = useState<ProposalStatus>("DRAFT");
  const [pTrial, setPTrial] = useState("");
  const [pWeb, setPWeb] = useState("");
  const [pNotes, setPNotes] = useState("");
  const [savingProposal, setSavingProposal] = useState(false);

  // Individual Plan Modal State (Edit existing plan or Add new plan)
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
  const [editingPlanIndex, setEditingPlanIndex] = useState<number | null>(null);
  const [planName, setPlanName] = useState("");
  const [planPrice, setPlanPrice] = useState("180");
  const [planCycle, setPlanCycle] = useState<"MONTHLY" | "ONE_TIME">(
    "MONTHLY"
  );
  const [planRecommended, setPlanRecommended] = useState(false);
  const [planFeaturesText, setPlanFeaturesText] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);

  // WhatsApp Message Modal State
  const [isWaModalOpen, setIsWaModalOpen] = useState(false);
  const [waDraft, setWaDraft] = useState("");
  const [savingWa, setSavingWa] = useState(false);

  const lastActionSeqRef = useRef(0);

  const activeProposal = useMemo(
    () => proposals.find((p) => p.id === selectedId) ?? proposals[0] ?? null,
    [proposals, selectedId]
  );

  const activePlans = useMemo(
    () => parsePlansSafe(activeProposal),
    [activeProposal]
  );

  const activeWhatsappText = useMemo(() => {
    if (!activeProposal) return "";
    return (
      activeProposal.whatsappMessage?.trim() ||
      buildLocalWhatsappPreview({
        clientName,
        trialSummary: activeProposal.trialSummary ?? "",
        webSetupSummary: activeProposal.webSetupSummary ?? "",
        plans: activePlans,
      })
    );
  }, [activeProposal, activePlans, clientName]);

  const parsedPdfConfig = useMemo<Partial<ProposalPdfConfig> | null>(() => {
    if (!activeProposal) return null;
    if (activeProposal.pdfConfig) return activeProposal.pdfConfig;
    if (!activeProposal.pdfConfigJson) return null;
    try {
      const parsed = JSON.parse(activeProposal.pdfConfigJson) as unknown;
      return parsed && typeof parsed === "object"
        ? (parsed as Partial<ProposalPdfConfig>)
        : null;
    } catch {
      return null;
    }
  }, [activeProposal]);

  const waHref = useMemo(() => {
    const text = encodeURIComponent(waDraft || activeWhatsappText);
    const digits = sanitizeWhatsappDigits(whatsappPhone);
    return digits
      ? `https://wa.me/${digits}?text=${text}`
      : `https://wa.me/?text=${text}`;
  }, [waDraft, activeWhatsappText, whatsappPhone]);

  const openProposalModal = (mode: "create" | "edit") => {
    sound.playClick();
    setProposalModalMode(mode);
    if (mode === "create" || !activeProposal) {
      setPTitle(`Propuesta v${proposals.length + 1} — ${clientName}`);
      setPStatus("DRAFT");
      setPTrial(
        activeProposal?.trialSummary ??
          "Semana 1 sin riesgo y sin coste previo: rodaje presencial (~1h), 2 Reels de muestra editados y Landing demo (0 €)."
      );
      setPWeb(
        activeProposal?.webSetupSummary ??
          "Landing Page en subdominio gratuito (0 € infraestructura inicial) con carta digital y botón directo a WhatsApp."
      );
      setPNotes("");
    } else {
      setPTitle(activeProposal.title);
      setPStatus(activeProposal.status);
      setPTrial(activeProposal.trialSummary ?? "");
      setPWeb(activeProposal.webSetupSummary ?? "");
      setPNotes(activeProposal.notes ?? "");
    }
    setIsProposalModalOpen(true);
  };

  const openPlanModal = (index: number | null) => {
    sound.playClick();
    if (index !== null && activePlans[index]) {
      const plan = activePlans[index];
      setEditingPlanIndex(index);
      setPlanName(plan.name);
      setPlanPrice(String(plan.priceEur));
      setPlanCycle(plan.billingCycle ?? "MONTHLY");
      setPlanRecommended(Boolean(plan.recommended));
      setPlanFeaturesText(plan.features.join("\n"));
    } else {
      setEditingPlanIndex(null);
      setPlanName("");
      setPlanPrice("180");
      setPlanCycle("MONTHLY");
      setPlanRecommended(false);
      setPlanFeaturesText("");
    }
    setIsPlanModalOpen(true);
  };

  useEffect(() => {
    if (!createAction || createAction.seq === lastActionSeqRef.current) return;
    lastActionSeqRef.current = createAction.seq;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      if (createAction.type === "plan" && activeProposal) {
        setEditingPlanIndex(null);
        setPlanName("");
        setPlanPrice("180");
        setPlanCycle("MONTHLY");
        setPlanRecommended(false);
        setPlanFeaturesText("");
        setIsPlanModalOpen(true);
      } else {
        setProposalModalMode("create");
        setPTitle(`Propuesta v${proposals.length + 1} — ${clientName}`);
        setPStatus("DRAFT");
        setPTrial(
          activeProposal?.trialSummary ??
            "Semana 1 sin riesgo y sin coste previo: rodaje presencial (~1h), 2 Reels de muestra editados y Landing demo (0 €)."
        );
        setPWeb(
          activeProposal?.webSetupSummary ??
            "Landing Page en subdominio gratuito (0 € infraestructura inicial) con carta digital y botón directo a WhatsApp."
        );
        setPNotes("");
        setIsProposalModalOpen(true);
      }
      onCreateActionConsumed?.();
    });
    return () => {
      active = false;
    };
  }, [createAction, activeProposal, clientName, proposals.length, onCreateActionConsumed]);

  const handleQuickStatusChange = async (nextStatus: ProposalStatus) => {
    if (!activeProposal) return;
    sound.playClick();
    const res = await fetch(`/api/clients/${clientId}/proposals`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: activeProposal.id, status: nextStatus }),
    });
    if (res.ok) {
      sound.playHabitComplete();
      setFeedback(
        `Propuesta v${activeProposal.version} marcada como ${PROPOSAL_STATUS_META[nextStatus].label}.`
      );
      await onRefreshClient();
    }
  };

  const handleSaveProposalModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pTitle.trim() || savingProposal) return;
    sound.playClick();
    setSavingProposal(true);
    setFeedback(null);
    try {
      const isCreate = proposalModalMode === "create" || !activeProposal;
      const plansToUse = isCreate
        ? activePlans.length > 0
          ? activePlans
          : buildDefaultPlans()
        : activePlans;

      const bodyPayload = isCreate
        ? {
            title: pTitle.trim(),
            status: pStatus,
            trialSummary: pTrial,
            webSetupSummary: pWeb,
            plans: plansToUse,
            whatsappMessage: buildLocalWhatsappPreview({
              clientName,
              trialSummary: pTrial,
              webSetupSummary: pWeb,
              plans: plansToUse,
            }),
            notes: pNotes,
          }
        : {
            id: activeProposal.id,
            title: pTitle.trim(),
            status: pStatus,
            trialSummary: pTrial,
            webSetupSummary: pWeb,
            notes: pNotes,
          };

      const res = await fetch(`/api/clients/${clientId}/proposals`, {
        method: isCreate ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await res.json()) as {
        success?: boolean;
        proposal?: ClientProposal;
        error?: string;
      };
      if (!res.ok || !data.success || !data.proposal) {
        setFeedback(data.error || "No se pudo guardar la propuesta.");
        return;
      }
      sound.playHabitComplete();
      setSelectedId(data.proposal.id);
      setIsProposalModalOpen(false);
      setFeedback(`Propuesta v${data.proposal.version} guardada.`);
      await onRefreshClient();
    } finally {
      setSavingProposal(false);
    }
  };

  const persistPlans = async (nextPlans: ClientPlanOption[], okMsg: string) => {
    if (!activeProposal) return;
    setSavingPlan(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/proposals`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: activeProposal.id,
          plans: nextPlans,
        }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        setFeedback(data.error || "No se pudo actualizar el plan.");
        return;
      }
      sound.playHabitComplete();
      setIsPlanModalOpen(false);
      setFeedback(okMsg);
      await onRefreshClient();
    } finally {
      setSavingPlan(false);
    }
  };

  const handleSavePlanModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProposal || !planName.trim() || savingPlan) return;
    sound.playClick();
    const updatedPlan: ClientPlanOption = {
      name: planName.trim(),
      priceEur: Number(planPrice) || 0,
      billingCycle: planCycle,
      recommended: planRecommended,
      features: planFeaturesText
        .split("\n")
        .map((f) => f.trim())
        .filter(Boolean),
    };

    const nextPlans =
      editingPlanIndex !== null
        ? activePlans.map((p, i) => (i === editingPlanIndex ? updatedPlan : p))
        : [...activePlans, updatedPlan];

    await persistPlans(
      nextPlans,
      editingPlanIndex !== null
        ? `Plan "${updatedPlan.name}" actualizado.`
        : `Plan "${updatedPlan.name}" añadido a la propuesta.`
    );
  };

  const handleRemovePlanFromModal = async () => {
    if (editingPlanIndex === null || !activeProposal || savingPlan) return;
    if (!window.confirm("¿Quitar este plan de la propuesta?")) return;
    sound.playDelete();
    const nextPlans = activePlans.filter((_, i) => i !== editingPlanIndex);
    await persistPlans(nextPlans, "Plan eliminado de la propuesta.");
  };

  const handleQuickDeletePlan = async (idx: number) => {
    if (!activeProposal || savingPlan) return;
    if (!window.confirm("¿Quitar este plan de la propuesta?")) return;
    sound.playDelete();
    const nextPlans = activePlans.filter((_, i) => i !== idx);
    await persistPlans(nextPlans, "Plan eliminado de la propuesta.");
  };

  const handleOpenWaModal = () => {
    sound.playClick();
    setWaDraft(activeWhatsappText);
    setIsWaModalOpen(true);
  };

  const handleSaveWaModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProposal || savingWa) return;
    sound.playClick();
    setSavingWa(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/proposals`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: activeProposal.id,
          whatsappMessage: waDraft,
        }),
      });
      if (res.ok) {
        sound.playHabitComplete();
        setIsWaModalOpen(false);
        setFeedback("Mensaje de WhatsApp actualizado.");
        await onRefreshClient();
      }
    } finally {
      setSavingWa(false);
    }
  };

  const handleDeleteProposal = async (proposalId: string) => {
    if (!window.confirm("¿Eliminar esta versión de propuesta?")) return;
    sound.playDelete();
    await fetch(
      `/api/clients/${clientId}/proposals?proposalId=${encodeURIComponent(
        proposalId
      )}`,
      { method: "DELETE" }
    );
    setSelectedId(null);
    await onRefreshClient();
  };

  const handleSaveFromPdfStudio = async (payload: ProposalPdfSavePayload) => {
    const normalizedPlans = payload.plans.map((pl) => ({
      ...pl,
      name: pl.name.trim() || "Plan",
      priceEur: Number(pl.priceEur) || 0,
      features: pl.features.map((f) => f.trim()).filter(Boolean),
    }));
    const serializedPdfConfig = JSON.stringify(payload.pdfConfig);
    const finalWhatsappMsg =
      activeProposal?.whatsappMessage?.trim() ||
      buildLocalWhatsappPreview({
        clientName,
        trialSummary: payload.trialSummary,
        webSetupSummary: payload.webSetupSummary,
        plans: normalizedPlans,
      });

    const isUpdating = Boolean(activeProposal);
    const res = await fetch(`/api/clients/${clientId}/proposals`, {
      method: isUpdating ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        isUpdating
          ? {
              id: activeProposal!.id,
              title: payload.title,
              status: activeProposal!.status,
              trialSummary: payload.trialSummary,
              webSetupSummary: payload.webSetupSummary,
              plans: normalizedPlans,
              whatsappMessage: finalWhatsappMsg,
              notes: activeProposal!.notes ?? "",
              pdfConfigJson: serializedPdfConfig,
            }
          : {
              title: payload.title,
              status: "DRAFT",
              trialSummary: payload.trialSummary,
              webSetupSummary: payload.webSetupSummary,
              plans: normalizedPlans,
              whatsappMessage: finalWhatsappMsg,
              notes: "",
              pdfConfigJson: serializedPdfConfig,
            }
      ),
    });

    const data = (await res.json()) as {
      success?: boolean;
      proposal?: ClientProposal;
      error?: string;
    };
    if (!res.ok || !data.success || !data.proposal) {
      throw new Error(data.error || "No se pudo guardar el diseño del PDF.");
    }

    setSelectedId(data.proposal.id);
    setFeedback(`Estudio PDF v${data.proposal.version} guardado.`);
    await onRefreshClient();
  };

  const handleAskBizPolishFromStudio = (payload: ProposalPdfSavePayload) => {
    setIsPdfStudioOpen(false);
    onAskBizCopilot(
      `Pule el copy comercial de la propuesta "${payload.title}" para ${clientName} (resumen de arranque, creación web y cierre WhatsApp) para que se vea impecable en PDF sin inventar precios ni enviarla automáticamente.`
    );
  };

  const versionMenuItems: ClientDropdownEntry[] = [
    ...proposals.map((p) => {
      const meta = PROPOSAL_STATUS_META[p.status];
      return {
        id: p.id,
        label: `v${p.version} · ${p.title}`,
        description: meta.label,
        badge: meta.label,
        active: p.id === activeProposal?.id,
        onSelect: () => {
          setSelectedId(p.id);
          setFeedback(null);
        },
      };
    }),
    ...(proposals.length > 0 ? (["divider"] as const) : []),
    {
      id: "new-version",
      label: "Nueva versión de propuesta",
      icon: <Plus className="w-3.5 h-3.5" />,
      onSelect: () => openProposalModal("create"),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      {feedback && (
        <div className="px-4 py-2 bg-[#1d1a23] rounded-[4px] shadow-sm flex items-center justify-between gap-2 stitch-body-sm text-[#d0bcff]">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="stitch-label-micro text-[#cbc3d7] hover:text-white cursor-pointer"
          >
            OK
          </button>
        </div>
      )}

      {!activeProposal ? (
        <div className="bg-[#211e27] rounded-[8px] p-8 text-center space-y-3 shadow-md">
          <span className="material-symbols-outlined text-[32px] text-[#d0bcff]">
            description
          </span>
          <div className="space-y-1">
            <h3 className="stitch-headline-sm text-[#e7e0ed] uppercase">
              Sin presupuestos creados todavía
            </h3>
            <p className="stitch-body-sm text-[#cbc3d7] max-w-md mx-auto">
              Crea una propuesta con planes escalonados (Esencial / Completo), texto listo para WhatsApp y Estudio PDF A4.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => openProposalModal("create")}
              className="flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#d0bcff] hover:bg-[#e9ddff] text-[#3c0091] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              <span>Crear propuesta</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onAskBizCopilot(
                  `Redacta una propuesta comercial clara para "${clientName}" con semana de prueba y 2 planes mensuales (sin enviarla automáticamente).`
                )
              }
              className="flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#2c2832] hover:bg-[#3b3742] text-[#10b981] stitch-headline-sm uppercase shadow-[2px_2px_0px_#06060a] cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[16px] ms-fill">
                auto_awesome
              </span>
              <span>Generar con CHRON-BIZ</span>
            </button>
          </div>
        </div>
      ) : (
        <section className="flex flex-col gap-4">
          {/* Stitch Proposal Version Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#1d1a23] rounded-[4px] px-4 py-2 shadow-sm">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <ClientDropdownMenu
                align="left"
                widthClass="w-80"
                items={versionMenuItems}
                renderTrigger={({ toggle }) => (
                  <button
                    type="button"
                    onClick={toggle}
                    className="inline-flex items-center gap-1.5 stitch-headline-sm text-[#e7e0ed] hover:text-[#d0bcff] transition-colors cursor-pointer max-w-full"
                  >
                    <span className="truncate max-w-[260px] sm:max-w-[360px]">
                      v{activeProposal.version} · {activeProposal.title}
                    </span>
                    <span className="material-symbols-outlined text-[18px] text-[#cbc3d7]">
                      arrow_drop_down
                    </span>
                  </button>
                )}
              />

              <select
                aria-label="Estado de propuesta"
                value={activeProposal.status}
                onChange={(e) =>
                  void handleQuickStatusChange(e.target.value as ProposalStatus)
                }
                className={`stitch-label-micro uppercase px-2 py-0.5 rounded-[2px] outline-none cursor-pointer ${
                  activeProposal.status === "ACCEPTED"
                    ? "bg-[#10b981]/15 text-[#10b981]"
                    : activeProposal.status === "SENT"
                      ? "bg-[#4cd7f6]/15 text-[#4cd7f6]"
                      : activeProposal.status === "REJECTED"
                        ? "bg-[#f43f5e]/15 text-[#f43f5e]"
                        : "bg-[#2c2832] text-[#cbc3d7]"
                }`}
              >
                <option value="DRAFT" className="bg-[#211e27] text-[#e7e0ed]">
                  Borrador
                </option>
                <option value="SENT" className="bg-[#211e27] text-[#e7e0ed]">
                  Enviada
                </option>
                <option value="ACCEPTED" className="bg-[#211e27] text-[#e7e0ed]">
                  Aceptada
                </option>
                <option value="REJECTED" className="bg-[#211e27] text-[#e7e0ed]">
                  Rechazada
                </option>
              </select>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  setIsPdfStudioOpen(true);
                }}
                className="flex items-center gap-1.5 bg-[#2c2832] hover:bg-[#3b3742] text-[#e7e0ed] px-2.5 py-1.5 rounded-[2px] stitch-body-sm transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[#d0bcff] text-[16px]">
                  picture_as_pdf
                </span>
                <span>Estudio PDF A4</span>
              </button>

              <button
                type="button"
                onClick={handleOpenWaModal}
                aria-label="Enviar por WhatsApp"
                title="Mensaje listo para WhatsApp (copiar, abrir o editar)"
                className="flex items-center justify-center w-8 h-8 rounded-[2px] bg-[#10b981]/15 hover:bg-[#10b981]/25 text-[#10b981] transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  chat
                </span>
              </button>

              <ClientDropdownMenu
                widthClass="w-56"
                renderTrigger={({ toggle }) => (
                  <button
                    type="button"
                    onClick={toggle}
                    aria-label="Más opciones"
                    className="flex items-center justify-center w-8 h-8 rounded-[2px] bg-[#2c2832] hover:bg-[#3b3742] text-[#cbc3d7] hover:text-[#e7e0ed] transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      more_horiz
                    </span>
                  </button>
                )}
                items={[
                  {
                    id: "edit-proposal",
                    label: "Editar propuesta",
                    description: "Título, bloque de prueba, web y notas",
                    icon: <Pencil className="w-3.5 h-3.5" />,
                    onSelect: () => openProposalModal("edit"),
                  },
                  {
                    id: "add-plan",
                    label: "Añadir plan tarifario",
                    icon: <Plus className="w-3.5 h-3.5" />,
                    onSelect: () => openPlanModal(null),
                  },
                  {
                    id: "new-version",
                    label: "Nueva versión",
                    icon: <Layers className="w-3.5 h-3.5" />,
                    onSelect: () => openProposalModal("create"),
                  },
                  {
                    id: "polish-ai",
                    label: "Mejorar con CHRON-BIZ",
                    icon: <Sparkles className="w-3.5 h-3.5 text-emerald-300" />,
                    onSelect: () =>
                      onAskBizCopilot(
                        `Revisa o mejora la propuesta comercial v${activeProposal.version} de "${clientName}" con planes claros y texto persuasivo para WhatsApp (sin enviarlo automáticamente).`
                      ),
                  },
                  "divider",
                  {
                    id: "delete-proposal",
                    label: `Eliminar v${activeProposal.version}`,
                    danger: true,
                    icon: <Trash2 className="w-3.5 h-3.5" />,
                    onSelect: () => void handleDeleteProposal(activeProposal.id),
                  },
                ]}
              />
            </div>
          </div>

          {/* Stitch Trial & Web Setup 2-Column Info Cards */}
          {(activeProposal.trialSummary || activeProposal.webSetupSummary) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div
                onClick={() => openProposalModal("edit")}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") openProposalModal("edit");
                }}
                className="bg-[#211e27] rounded-[4px] p-4 shadow-sm flex items-start gap-4 hover:bg-[#2c2832] transition-colors cursor-pointer text-left"
              >
                <div className="w-10 h-10 rounded-[2px] bg-[#10b981]/15 text-[#10b981] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]">
                    rocket_launch
                  </span>
                </div>
                <div className="flex flex-col gap-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="stitch-headline-sm text-[#e7e0ed]">
                      Semana de Prueba / Arranque
                    </h3>
                    <span className="stitch-data-mono text-[#10b981] bg-[#10b981]/10 px-1.5 py-0.5 rounded-[2px]">
                      0 €
                    </span>
                  </div>
                  <p className="stitch-body-sm text-[#cbc3d7]">
                    {activeProposal.trialSummary || "Sin especificar."}
                  </p>
                </div>
              </div>

              <div
                onClick={() => openProposalModal("edit")}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") openProposalModal("edit");
                }}
                className="bg-[#211e27] rounded-[4px] p-4 shadow-sm flex items-start gap-4 hover:bg-[#2c2832] transition-colors cursor-pointer text-left"
              >
                <div className="w-10 h-10 rounded-[2px] bg-[#4cd7f6]/15 text-[#4cd7f6] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]">
                    language
                  </span>
                </div>
                <div className="flex flex-col gap-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="stitch-headline-sm text-[#e7e0ed]">
                      Creación Web / Setup
                    </h3>
                    <span className="stitch-data-mono text-[#4cd7f6] bg-[#4cd7f6]/10 px-1.5 py-0.5 rounded-[2px]">
                      0 €
                    </span>
                  </div>
                  <p className="stitch-body-sm text-[#cbc3d7]">
                    {activeProposal.webSetupSummary || "Sin especificar."}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Plans Header + Stitch 2-Column Plan Cards */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="stitch-label-micro text-[#cbc3d7] uppercase tracking-widest">
              Planes y Tarifas ({activePlans.length})
            </span>
            <button
              type="button"
              onClick={() => openPlanModal(null)}
              className="stitch-body-sm px-2.5 py-1 rounded-[2px] bg-[#2c2832] hover:bg-[#3b3742] text-[#e7e0ed] inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[15px] text-[#10b981]">
                add
              </span>
              <span>Añadir plan</span>
            </button>
          </div>

          {activePlans.length === 0 ? (
            <div className="bg-[#211e27] rounded-[4px] p-6 text-center stitch-body-sm text-[#cbc3d7] shadow-sm">
              Sin planes todavía. Añade uno para comparar precios.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {activePlans.map((plan, idx) => (
                <article
                  key={`plan-card-${idx}`}
                  className={
                    plan.recommended
                      ? "bg-[#2c2832] rounded-[4px] p-4 shadow-[3px_3px_0px_rgba(0,0,0,0.75)] flex flex-col justify-between gap-4"
                      : "bg-[#211e27] rounded-[4px] p-4 shadow-md flex flex-col justify-between gap-4"
                  }
                >
                  <div className="flex flex-col gap-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="stitch-headline-md text-[#e7e0ed]">
                            {plan.name}
                          </h3>
                          {plan.recommended ? (
                            <span className="stitch-label-micro uppercase bg-[#d0bcff] text-[#3c0091] px-2 py-0.5 rounded-[2px]">
                              Recomendado
                            </span>
                          ) : (
                            <span className="stitch-label-micro uppercase bg-[#10b981]/15 text-[#10b981] px-2 py-0.5 rounded-[2px]">
                              Opción {idx + 1}
                            </span>
                          )}
                        </div>
                        <span className="stitch-body-sm text-[#cbc3d7]">
                          {plan.recommended
                            ? "Cobertura integral de contenido y captación"
                            : "Presencia constante y mantenimiento base"}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label="Editar plan"
                          onClick={() => openPlanModal(idx)}
                          className="w-7 h-7 rounded-[2px] flex items-center justify-center text-[#cbc3d7] hover:text-[#d0bcff] hover:bg-[#3b3742] transition-colors cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            edit
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label="Borrar plan"
                          onClick={() => void handleQuickDeletePlan(idx)}
                          className="w-7 h-7 rounded-[2px] flex items-center justify-center text-[#cbc3d7] hover:text-[#f43f5e] hover:bg-[#3b3742] transition-colors cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            delete
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="flex items-baseline gap-1">
                      <span
                        className={`stitch-headline-lg ${
                          plan.recommended ? "text-[#d0bcff]" : "text-[#10b981]"
                        }`}
                      >
                        {plan.priceEur} €
                      </span>
                      <span className="stitch-data-mono text-[#cbc3d7]">
                        {plan.billingCycle === "ONE_TIME" ? "único" : "/mes"}
                      </span>
                    </div>

                    {plan.features.length > 0 && (
                      <ul className="flex flex-col gap-2 stitch-body-md text-[#e7e0ed]">
                        {plan.features.map((feat, fIdx) => (
                          <li
                            key={`feat-${idx}-${fIdx}`}
                            className="flex items-start gap-2"
                          >
                            <span className="material-symbols-outlined text-[#10b981] text-[18px] shrink-0 mt-0.5">
                              check_circle
                            </span>
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {activeProposal.notes && (
            <div className="px-4 py-2.5 rounded-[4px] bg-[#1d1a23] stitch-body-sm text-[#cbc3d7]">
              <strong className="stitch-data-mono text-[#d0bcff]">Notas:</strong>{" "}
              {activeProposal.notes}
            </div>
          )}
        </section>
      )}

      {/* Modal 1: Create / Edit Proposal */}
      <ClientModal
        open={isProposalModalOpen}
        onClose={() => setIsProposalModalOpen(false)}
        title={
          proposalModalMode === "create"
            ? "Nueva versión de propuesta"
            : `Editar propuesta v${activeProposal?.version ?? 1}`
        }
        subtitle={`Cliente: ${clientName}`}
        size="lg"
      >
        <form onSubmit={handleSaveProposalModal} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Título de la propuesta *
              </label>
              <input
                type="text"
                required
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Estado
              </label>
              <select
                value={pStatus}
                onChange={(e) => setPStatus(e.target.value as ProposalStatus)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              >
                <option value="DRAFT">Borrador</option>
                <option value="SENT">Enviada</option>
                <option value="ACCEPTED">Aceptada</option>
                <option value="REJECTED">Rechazada</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-silk text-cyan-300 uppercase mb-1">
                Bloque Semana de Prueba / Muestra
              </label>
              <textarea
                rows={3}
                value={pTrial}
                onChange={(e) => setPTrial(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-cyan-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-silk text-purple-300 uppercase mb-1">
                Condiciones Creación Web / Landing
              </label>
              <textarea
                rows={3}
                value={pWeb}
                onChange={(e) => setPWeb(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Notas internas (opcional)
            </label>
            <textarea
              rows={2}
              value={pNotes}
              onChange={(e) => setPNotes(e.target.value)}
              className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#26233b]">
            <button
              type="button"
              onClick={() => setIsProposalModalOpen(false)}
              className="cyber-btn text-[11px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingProposal}
              className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
            >
              {savingProposal ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>
                {proposalModalMode === "create"
                  ? "Crear propuesta"
                  : "Guardar cambios"}
              </span>
            </button>
          </div>
        </form>
      </ClientModal>

      {/* Modal 2: Edit / Add Specific Plan (e.g. Plan Completo) */}
      <ClientModal
        open={isPlanModalOpen}
        onClose={() => setIsPlanModalOpen(false)}
        title={
          editingPlanIndex !== null
            ? `Editar ${planName || "plan"}`
            : "Añadir plan tarifario"
        }
        subtitle={`Propuesta v${activeProposal?.version ?? 1} · Se guarda directamente en ficha`}
        size="md"
      >
        <form onSubmit={handleSavePlanModal} className="space-y-3.5">
          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Nombre del plan *
            </label>
            <input
              type="text"
              required
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              placeholder="Ej. Plan Completo"
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-emerald-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-silk text-emerald-300 uppercase mb-1">
                Precio (€) *
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={planPrice}
                onChange={(e) => setPlanPrice(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-emerald-300 outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Ciclo de cobro
              </label>
              <select
                value={planCycle}
                onChange={(e) =>
                  setPlanCycle(e.target.value as "MONTHLY" | "ONE_TIME")
                }
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              >
                <option value="MONTHLY">Mensual (€/mes)</option>
                <option value="ONE_TIME">Pago único (€)</option>
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-chat text-emerald-200 cursor-pointer">
            <input
              type="checkbox"
              checked={planRecommended}
              onChange={(e) => setPlanRecommended(e.target.checked)}
            />
            <span>Destacar como plan RECOMENDADO</span>
          </label>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Qué incluye (1 punto por línea)
            </label>
            <textarea
              rows={5}
              value={planFeaturesText}
              onChange={(e) => setPlanFeaturesText(e.target.value)}
              placeholder={"3 Reels cortos/semana (~12/mes)\n4 publicaciones foto + 1 vídeo promo\nLanding & Carta Digital con WhatsApp"}
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-2 text-xs font-chat text-white outline-none leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#26233b]">
            {editingPlanIndex !== null ? (
              <button
                type="button"
                onClick={() => void handleRemovePlanFromModal()}
                disabled={savingPlan}
                className="cyber-btn cyber-btn-red text-[11px] gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Quitar plan</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlanModalOpen(false)}
                className="cyber-btn text-[11px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingPlan}
                className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
              >
                {savingPlan ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Guardar plan</span>
              </button>
            </div>
          </div>
        </form>
      </ClientModal>

      {/* Modal 3: WhatsApp Message Full Options Modal */}
      <ClientModal
        open={isWaModalOpen}
        onClose={() => setIsWaModalOpen(false)}
        title="Mensaje listo para WhatsApp"
        subtitle="Copia, abre WhatsApp o ajusta el texto antes de guardar (nunca se envía solo)"
        size="lg"
      >
        <form onSubmit={handleSaveWaModal} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-mono text-purple-300/75">
              Vista previa / editor directo
            </span>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setWaDraft(
                  buildLocalWhatsappPreview({
                    clientName,
                    trialSummary: activeProposal?.trialSummary ?? "",
                    webSetupSummary: activeProposal?.webSetupSummary ?? "",
                    plans: activePlans,
                  })
                );
              }}
              className="text-[11px] font-mono text-cyan-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Regenerar desde planes actuales</span>
            </button>
          </div>

          <textarea
            rows={11}
            value={waDraft}
            onChange={(e) => setWaDraft(e.target.value)}
            className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-emerald-400 rounded-sm px-3 py-2 text-xs font-chat text-white outline-none leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#26233b]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const text = waDraft || activeWhatsappText;
                  if (!text) return;
                  sound.playClick();
                  try {
                    await navigator.clipboard.writeText(text);
                    setCopiedWa(true);
                    setTimeout(() => setCopiedWa(false), 2000);
                  } catch {
                    setFeedback("No se pudo copiar al portapapeles.");
                  }
                }}
                className="cyber-btn text-[11px] py-1.5 px-2.5 gap-1.5 border-emerald-500/60 text-emerald-200"
              >
                {copiedWa ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedWa ? "Copiado" : "Copiar"}</span>
              </button>

              <a
                href={waHref}
                target="_blank"
                rel="noreferrer"
                className="cyber-btn text-[11px] py-1.5 px-2.5 gap-1.5 border-cyan-500/60 text-cyan-200"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Abrir WhatsApp</span>
              </a>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsWaModalOpen(false)}
                className="cyber-btn text-[11px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingWa}
                className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
              >
                {savingWa ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Guardar mensaje</span>
              </button>
            </div>
          </div>
        </form>
      </ClientModal>

      {/* Studio PDF A4 Modal (preserved intact) */}
      {isPdfStudioOpen && activeProposal && (
        <ProposalPdfStudioModal
          key={`${clientId}:${activeProposal.id}:${activeProposal.updatedAt}`}
          clientName={clientName}
          businessType={businessType}
          contactName={contactName}
          proposalVersion={activeProposal.version}
          initialTitle={activeProposal.title || `Propuesta comercial — ${clientName}`}
          initialTrialSummary={activeProposal.trialSummary ?? ""}
          initialWebSetupSummary={activeProposal.webSetupSummary ?? ""}
          initialPlans={activePlans}
          initialPdfConfig={parsedPdfConfig}
          deliverables={deliverables}
          onClose={() => setIsPdfStudioOpen(false)}
          onSaveProposalAndDesign={handleSaveFromPdfStudio}
          onAskBizPolish={handleAskBizPolishFromStudio}
        />
      )}
    </div>
  );
};
