"use client";

import React, { useMemo, useRef, useState } from "react";
import type {
  ClientDeliverable,
  ClientPlanOption,
  PdfFloatingElement,
  PdfSectionConfig,
  ProposalPdfConfig,
} from "@/types";
import {
  createInitialProposalPdfConfig,
  mergePdfConfig,
} from "@/lib/pdf/proposalPdfDefaults";
import {
  downloadProposalPdfDirect,
  exportProposalPdfVectorPrint,
} from "@/lib/pdf/proposalPdfExporter";
import { ProposalA4Sheet } from "./ProposalA4Sheet";
import { ProposalPdfControlsPanel } from "./ProposalPdfControlsPanel";
import { sound } from "@/lib/audio";
import {
  Bot,
  Check,
  Eye,
  FileDown,
  Loader2,
  Printer,
  Save,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export interface ProposalPdfSavePayload {
  title: string;
  trialSummary: string;
  webSetupSummary: string;
  plans: ClientPlanOption[];
  pdfConfig: ProposalPdfConfig;
}

interface ProposalPdfStudioModalProps {
  clientName: string;
  businessType?: string | null;
  contactName?: string | null;
  proposalVersion: number;
  initialTitle: string;
  initialTrialSummary: string;
  initialWebSetupSummary: string;
  initialPlans: ClientPlanOption[];
  initialPdfConfig?: Partial<ProposalPdfConfig> | null;
  deliverables: ClientDeliverable[];
  onClose: () => void;
  onSaveProposalAndDesign: (payload: ProposalPdfSavePayload) => Promise<void>;
  onAskBizPolish: (draftSummary: ProposalPdfSavePayload) => void;
}

export const ProposalPdfStudioModal: React.FC<ProposalPdfStudioModalProps> = ({
  clientName,
  businessType,
  contactName,
  proposalVersion,
  initialTitle,
  initialTrialSummary,
  initialWebSetupSummary,
  initialPlans,
  initialPdfConfig,
  deliverables,
  onClose,
  onSaveProposalAndDesign,
  onAskBizPolish,
}) => {
  const defaults = useMemo(
    () =>
      createInitialProposalPdfConfig({
        clientName,
        businessType,
        contactName,
        proposalTitle: initialTitle,
      }),
    [clientName, businessType, contactName, initialTitle]
  );

  const [title, setTitle] = useState(initialTitle);
  const [trialSummary, setTrialSummary] = useState(initialTrialSummary);
  const [webSetupSummary, setWebSetupSummary] = useState(
    initialWebSetupSummary
  );
  const [plans, setPlans] = useState<ClientPlanOption[]>(initialPlans);
  const [config, setConfig] = useState<ProposalPdfConfig>(() =>
    mergePdfConfig(initialPdfConfig, defaults)
  );

  const [zoom, setZoom] = useState<number>(0.78);
  const [isCleanPreview, setIsCleanPreview] = useState<boolean>(false);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(
    null
  );
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const sheetRef = useRef<HTMLDivElement | null>(null);

  const handleUpdateConfig = (patch: Partial<ProposalPdfConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleUpdateSection = (
    id: string,
    patch: Partial<PdfSectionConfig>
  ) => {
    setConfig((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const handleReorderSections = (fromIdx: number, toIdx: number) => {
    setConfig((prev) => {
      const next = [...prev.sections];
      const [moved] = next.splice(fromIdx, 1);
      if (!moved) return prev;
      next.splice(toIdx, 0, moved);
      return { ...prev, sections: next };
    });
  };

  const handleAddCustomSection = () => {
    const nextSec: PdfSectionConfig = {
      id: `sec-custom-${Date.now()}`,
      type: "custom",
      label: "Sección personalizada",
      visible: true,
      width: "full",
      titleOverride: "Apartado Adicional",
      customBody:
        "Detalla aquí ejemplos, calendario de rodaje o condiciones específicas.",
    };
    setConfig((prev) => ({
      ...prev,
      sections: [...prev.sections, nextSec],
    }));
  };

  const handleAddFloatingElement = (el: PdfFloatingElement) => {
    setConfig((prev) => ({
      ...prev,
      floatingElements: [...prev.floatingElements, el],
    }));
  };

  const handleUpdateFloatingElement = (
    id: string,
    patch: Partial<PdfFloatingElement>
  ) => {
    setConfig((prev) => ({
      ...prev,
      floatingElements: prev.floatingElements.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  };

  const handleDeleteFloatingElement = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      floatingElements: prev.floatingElements.filter((item) => item.id !== id),
    }));
    if (selectedElementId === id) {
      setSelectedElementId(null);
    }
  };

  const handleSave = async () => {
    sound.playClick();
    setIsSaving(true);
    setStatusMsg(null);
    try {
      await onSaveProposalAndDesign({
        title: title.trim() || initialTitle,
        trialSummary,
        webSetupSummary,
        plans,
        pdfConfig: config,
      });
      sound.playHabitComplete();
      setStatusMsg("Diseño y propuesta guardados en PostgreSQL.");
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : "Error al guardar el diseño."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!sheetRef.current || isExporting) return;
    sound.playClick();
    setIsExporting(true);
    setStatusMsg(null);
    const prevSelected = selectedElementId;
    setSelectedElementId(null);
    try {
      const savedName = await downloadProposalPdfDirect(
        sheetRef.current,
        `Propuesta_${clientName}_v${proposalVersion}`
      );
      sound.playHabitComplete();
      setStatusMsg(`PDF descargado: ${savedName}`);
    } catch (err) {
      console.error("Error generating PDF:", err);
      setStatusMsg(
        "No se pudo generar la descarga directa. Usa 'PDF Vectorial' como alternativa."
      );
    } finally {
      setSelectedElementId(prevSelected);
      setIsExporting(false);
    }
  };

  const handleVectorPrint = () => {
    if (!sheetRef.current) return;
    sound.playClick();
    const ok = exportProposalPdfVectorPrint(
      sheetRef.current,
      `${title} — ${clientName}`
    );
    if (!ok) {
      setStatusMsg(
        "El navegador bloqueó la ventana emergente de impresión vectorial."
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Estudio PDF — ${clientName}`}
      className="fixed inset-0 z-50 flex flex-col bg-[#090811] text-[#e7e5f5]"
    >
      {/* Studio Top Bar */}
      <header className="px-3 sm:px-4 py-2.5 border-b border-[#26223e] bg-[#100f1c] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="pixel-tag text-[9px] border-emerald-400/75 bg-emerald-950/70 text-emerald-200">
            ESTUDIO PDF · v{proposalVersion}
          </span>
          <h2 className="font-silk text-xs sm:text-sm text-white truncate">
            {clientName}
          </h2>
          {statusMsg && (
            <span className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-950/70 border border-emerald-500/60 text-emerald-200 text-[10px] font-mono">
              <Check className="w-3 h-3" />
              {statusMsg}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Zoom Controls */}
          <div className="inline-flex items-center bg-[#0b0a13] border border-[#2b2644] px-1 py-0.5 gap-1 text-[10px] font-mono">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
              className="p-1 text-purple-300 hover:text-white cursor-pointer"
              title="Alejar zoom"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="w-10 text-center">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.2, Number((z + 0.1).toFixed(2))))}
              className="p-1 text-purple-300 hover:text-white cursor-pointer"
              title="Acercar zoom"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setIsCleanPreview((v) => !v);
            }}
            className={`cyber-btn text-[10px] py-1.5 px-2.5 gap-1 ${
              isCleanPreview
                ? "border-cyan-400 bg-cyan-950/60 text-cyan-100"
                : "border-[#363052] text-purple-200"
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{isCleanPreview ? "Vista limpia ON" : "Vista limpia"}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onAskBizPolish({
                title,
                trialSummary,
                webSetupSummary,
                plans,
                pdfConfig: config,
              })
            }
            className="cyber-btn text-[10px] py-1.5 px-2.5 gap-1 border-purple-500/60 text-purple-100"
            title="Pedir a CHRON-BIZ que mejore el copy comercial"
          >
            <Bot className="w-3.5 h-3.5 text-purple-300" />
            <span className="hidden sm:inline">Pulir copy</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="cyber-btn text-[10px] py-1.5 px-2.5 gap-1 border-emerald-500/75 bg-emerald-950/60 text-emerald-100"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>Guardar diseño y cambios</span>
          </button>

          <button
            type="button"
            onClick={handleVectorPrint}
            className="cyber-btn text-[10px] py-1.5 px-2.5 gap-1 border-cyan-500/60 text-cyan-100"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden md:inline">PDF Vectorial</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleDownloadPdf()}
            className="cyber-btn cyber-btn-accent text-[10px] py-1.5 px-3 gap-1"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            <span>{isExporting ? "Generando..." : "Descargar .pdf"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onClose();
            }}
            className="p-1.5 text-purple-300 hover:text-white border border-[#2f2b48] bg-[#151324] cursor-pointer"
            aria-label="Cerrar Estudio PDF"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {statusMsg && (
        <div className="xl:hidden px-3 py-1.5 bg-emerald-950/75 border-b border-emerald-500/50 text-[11px] font-mono text-emerald-200">
          {statusMsg}
        </div>
      )}

      {/* Split Workspace: Controls + Interactive A4 Canvas */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <ProposalPdfControlsPanel
          config={config}
          plans={plans}
          selectedElementId={selectedElementId}
          onSelectElement={setSelectedElementId}
          onUpdateConfig={handleUpdateConfig}
          onUpdatePlans={setPlans}
          onUpdateSection={handleUpdateSection}
          onReorderSections={handleReorderSections}
          onAddCustomSection={handleAddCustomSection}
          onAddFloatingElement={handleAddFloatingElement}
          onUpdateFloatingElement={handleUpdateFloatingElement}
          onDeleteFloatingElement={handleDeleteFloatingElement}
        />

        <main className="flex-1 min-w-0 min-h-0 overflow-auto bg-[#07060d] p-4 sm:p-6 flex justify-center items-start">
          <ProposalA4Sheet
            sheetRef={sheetRef}
            clientName={clientName}
            proposalTitle={title}
            proposalVersion={proposalVersion}
            trialSummary={trialSummary}
            webSetupSummary={webSetupSummary}
            plans={plans}
            deliverables={deliverables}
            config={config}
            zoom={zoom}
            isCleanPreview={isCleanPreview}
            selectedElementId={selectedElementId}
            onSelectElement={setSelectedElementId}
            onUpdateTitle={setTitle}
            onUpdateTrialSummary={setTrialSummary}
            onUpdateWebSetupSummary={setWebSetupSummary}
            onUpdatePlans={setPlans}
            onUpdateConfig={handleUpdateConfig}
            onUpdateSection={handleUpdateSection}
            onUpdateFloatingElement={handleUpdateFloatingElement}
            onDeleteFloatingElement={handleDeleteFloatingElement}
          />
        </main>
      </div>
    </div>
  );
};
