"use client";

import React, { useState } from "react";
import type {
  ClientPlanOption,
  PdfFloatingElement,
  PdfFontPreset,
  PdfSectionConfig,
  PdfTemplateId,
  ProposalPdfConfig,
} from "@/types";
import {
  compressImageFileToDataUrl,
  PDF_COLOR_PRESETS,
  PDF_FONT_FAMILIES,
  PDF_STAMP_PRESETS,
  PDF_TEMPLATE_META,
} from "@/lib/pdf/proposalPdfDefaults";
import { sound } from "@/lib/audio";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  Layers,
  Palette,
  PenTool,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
} from "lucide-react";

interface ProposalPdfControlsPanelProps {
  config: ProposalPdfConfig;
  plans: ClientPlanOption[];
  selectedElementId: string | null;
  onSelectElement: (id: string | null) => void;
  onUpdateConfig: (patch: Partial<ProposalPdfConfig>) => void;
  onUpdatePlans: (next: ClientPlanOption[]) => void;
  onUpdateSection: (id: string, patch: Partial<PdfSectionConfig>) => void;
  onReorderSections: (fromIdx: number, toIdx: number) => void;
  onAddCustomSection: () => void;
  onAddFloatingElement: (el: PdfFloatingElement) => void;
  onUpdateFloatingElement: (
    id: string,
    patch: Partial<PdfFloatingElement>
  ) => void;
  onDeleteFloatingElement: (id: string) => void;
}

type StudioControlTab = "style" | "sections" | "elements" | "plans";

export const ProposalPdfControlsPanel: React.FC<
  ProposalPdfControlsPanelProps
> = ({
  config,
  plans,
  selectedElementId,
  onSelectElement,
  onUpdateConfig,
  onUpdatePlans,
  onUpdateSection,
  onReorderSections,
  onAddCustomSection,
  onAddFloatingElement,
  onUpdateFloatingElement,
  onDeleteFloatingElement,
}) => {
  const [activeTab, setActiveTab] = useState<StudioControlTab>("style");
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const selectedElement =
    config.floatingElements.find((el) => el.id === selectedElementId) ?? null;

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 360, 0.85);
      onUpdateConfig({ logoMode: "image", logoDataUrl: dataUrl });
    } catch {
      setUploadError("No se pudo procesar la imagen del logo.");
    }
  };

  const handleUploadFloatingImage = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 640, 0.82);
      const id = `el-img-${Date.now()}`;
      onAddFloatingElement({
        id,
        kind: "image",
        xPct: 58,
        yPct: 58,
        widthPct: 30,
        heightPct: 18,
        rotationDeg: 0,
        text: "Muestra visual del proyecto",
        imageDataUrl: dataUrl,
        borderColor: config.primaryColor,
      });
      onSelectElement(id);
      setActiveTab("elements");
    } catch {
      setUploadError("No se pudo procesar la imagen adjunta.");
    }
  };

  return (
    <aside className="w-full lg:w-[360px] xl:w-[390px] bg-[#100f1b] border-r border-[#252239] flex flex-col min-h-0 flex-shrink-0">
      {/* Tabs */}
      <div className="grid grid-cols-4 border-b border-[#242038] bg-[#0b0a13] p-1 gap-1">
        {(
          [
            { id: "style", label: "Estilo", icon: <Palette className="w-3 h-3" /> },
            { id: "sections", label: "Secciones", icon: <Layers className="w-3 h-3" /> },
            { id: "elements", label: "Elementos", icon: <Sparkles className="w-3 h-3" /> },
            { id: "plans", label: "Planes", icon: <PenTool className="w-3 h-3" /> },
          ] as Array<{
            id: StudioControlTab;
            label: string;
            icon: React.ReactNode;
          }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              sound.playClick();
              setActiveTab(tab.id);
            }}
            className={`py-1.5 px-1 text-[9px] font-silk flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              activeTab === tab.id
                ? "bg-[#23193d] text-white border border-purple-500/70"
                : "text-purple-300/70 hover:text-white border border-transparent"
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {uploadError && (
          <div className="p-2 bg-rose-950/75 border border-rose-500/60 text-[11px] font-chat text-rose-200">
            {uploadError}
          </div>
        )}

        {/* 1. STYLE TAB */}
        {activeTab === "style" && (
          <div className="space-y-4">
            <section className="space-y-2">
              <div className="text-[10px] font-silk text-purple-300/80 uppercase">
                1. Plantilla Visual
              </div>
              <div className="space-y-1.5">
                {PDF_TEMPLATE_META.map((tpl) => {
                  const selected = config.template === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        onUpdateConfig({ template: tpl.id as PdfTemplateId });
                      }}
                      className={`w-full text-left p-2.5 rounded-sm border transition-colors cursor-pointer ${
                        selected
                          ? "bg-[#22193d] border-purple-400 text-white"
                          : "bg-[#151324] border-[#26223e] text-purple-100 hover:border-purple-500/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-silk text-[11px]">
                          {tpl.name}
                        </span>
                        {selected && (
                          <span className="pixel-tag text-[8px] border-emerald-400 bg-emerald-950/70 text-emerald-200">
                            Activa
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] font-chat text-purple-200/70 mt-0.5">
                        {tpl.tagline}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-2 pt-2 border-t border-[#221e36]">
              <div className="text-[10px] font-silk text-purple-300/80 uppercase">
                2. Paleta de Marca
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PDF_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      onUpdateConfig({
                        primaryColor: preset.primaryColor,
                        secondaryColor: preset.secondaryColor,
                      });
                    }}
                    title={preset.name}
                    className="px-2 py-1 border border-[#2d2748] bg-[#151324] hover:border-purple-400 flex items-center gap-1.5 text-[10px] font-mono text-purple-100 cursor-pointer"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: preset.primaryColor }}
                    />
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: preset.secondaryColor }}
                    />
                    <span>{preset.name.split(" ")[0]}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1 text-[10px] font-mono text-purple-200">
                  <span>Color primario</span>
                  <div className="flex items-center gap-1.5 bg-[#0c0b14] border border-[#2f2b48] p-1">
                    <input
                      type="color"
                      value={config.primaryColor}
                      onChange={(e) =>
                        onUpdateConfig({ primaryColor: e.target.value })
                      }
                      className="w-6 h-6 bg-transparent border-0 cursor-pointer"
                    />
                    <span className="text-[11px]">{config.primaryColor}</span>
                  </div>
                </label>

                <label className="block space-y-1 text-[10px] font-mono text-purple-200">
                  <span>Color secundario</span>
                  <div className="flex items-center gap-1.5 bg-[#0c0b14] border border-[#2f2b48] p-1">
                    <input
                      type="color"
                      value={config.secondaryColor}
                      onChange={(e) =>
                        onUpdateConfig({ secondaryColor: e.target.value })
                      }
                      className="w-6 h-6 bg-transparent border-0 cursor-pointer"
                    />
                    <span className="text-[11px]">{config.secondaryColor}</span>
                  </div>
                </label>
              </div>
            </section>

            <section className="space-y-2 pt-2 border-t border-[#221e36]">
              <div className="text-[10px] font-silk text-purple-300/80 uppercase">
                3. Tipografía y Logo
              </div>
              <select
                aria-label="Tipografía del documento"
                value={config.fontPreset}
                onChange={(e) =>
                  onUpdateConfig({ fontPreset: e.target.value as PdfFontPreset })
                }
                className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              >
                {Object.entries(PDF_FONT_FAMILIES).map(([key, info]) => (
                  <option key={key} value={key}>
                    {info.label}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-3 gap-1">
                {(["monogram", "image", "none"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateConfig({ logoMode: mode })}
                    className={`py-1 px-2 text-[10px] font-mono border cursor-pointer ${
                      config.logoMode === mode
                        ? "bg-purple-950/75 border-purple-400 text-white"
                        : "bg-[#151324] border-[#292442] text-purple-300/75"
                    }`}
                  >
                    {mode === "monogram"
                      ? "Iniciales"
                      : mode === "image"
                      ? "Logo IMG"
                      : "Sin logo"}
                  </button>
                ))}
              </div>

              {config.logoMode === "monogram" && (
                <input
                  type="text"
                  maxLength={3}
                  value={config.monogramText}
                  onChange={(e) =>
                    onUpdateConfig({ monogramText: e.target.value })
                  }
                  placeholder="Iniciales (ej. YM)"
                  className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
                />
              )}

              {config.logoMode === "image" && (
                <div className="space-y-1.5">
                  <label className="cyber-btn text-[10px] py-1.5 px-2.5 justify-center gap-1.5 w-full cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Subir imagen de logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleUploadLogo(e)}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="url"
                    value={config.logoDataUrl ?? ""}
                    onChange={(e) =>
                      onUpdateConfig({ logoDataUrl: e.target.value || null })
                    }
                    placeholder="O pega URL pública de logo..."
                    className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2.5 py-1 text-[11px] font-mono text-white outline-none"
                  />
                </div>
              )}
            </section>

            <section className="space-y-2 pt-2 border-t border-[#221e36]">
              <div className="text-[10px] font-silk text-purple-300/80 uppercase">
                4. Datos Emisor y Validez
              </div>
              <input
                type="text"
                value={config.brandName}
                onChange={(e) => onUpdateConfig({ brandName: e.target.value })}
                placeholder="Nombre comercial / Estudio"
                className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2.5 py-1 text-xs font-chat text-white outline-none"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={config.senderName}
                  onChange={(e) => onUpdateConfig({ senderName: e.target.value })}
                  placeholder="Tu nombre"
                  className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2 py-1 text-[11px] font-chat text-white outline-none"
                />
                <input
                  type="text"
                  value={config.senderWebsite}
                  onChange={(e) =>
                    onUpdateConfig({ senderWebsite: e.target.value })
                  }
                  placeholder="Web / Portfolio"
                  className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2 py-1 text-[11px] font-mono text-white outline-none"
                />
              </div>
              <input
                type="text"
                value={config.validityText}
                onChange={(e) => onUpdateConfig({ validityText: e.target.value })}
                placeholder="Validez / Fecha"
                className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2.5 py-1 text-[11px] font-mono text-white outline-none"
              />
            </section>
          </div>
        )}

        {/* 2. SECTIONS TAB */}
        {activeTab === "sections" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-silk text-purple-300/80 uppercase">
                Orden y Visibilidad (Arrastra)
              </span>
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onAddCustomSection();
                }}
                className="cyber-btn text-[10px] py-1 px-2 border-emerald-500/60 text-emerald-200 gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>Bloque libre</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {config.sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  draggable
                  onDragStart={() => setDraggedIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (draggedIdx !== null && draggedIdx !== idx) {
                      onReorderSections(draggedIdx, idx);
                    }
                    setDraggedIdx(null);
                  }}
                  className={`p-2 rounded-sm border space-y-1.5 ${
                    sec.visible
                      ? "bg-[#151324] border-[#2b2646]"
                      : "bg-[#0e0d16] border-[#211d33] opacity-60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <GripVertical className="w-3.5 h-3.5 text-purple-400/70 cursor-grab flex-shrink-0" />
                      <span className="text-xs font-chat font-semibold text-white truncate">
                        {sec.titleOverride || sec.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSection(sec.id, {
                            width: sec.width === "full" ? "half" : "full",
                          })
                        }
                        className="px-1.5 py-0.5 text-[9px] font-mono border border-[#322c52] bg-[#0c0b14] text-cyan-200 cursor-pointer"
                        title="Alternar ancho 1 col / 2 cols"
                      >
                        {sec.width === "full" ? "100%" : "50%"}
                      </button>

                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onReorderSections(idx, idx - 1)}
                        className="p-0.5 text-purple-300/70 hover:text-white disabled:opacity-30 cursor-pointer"
                        aria-label="Subir sección"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === config.sections.length - 1}
                        onClick={() => onReorderSections(idx, idx + 1)}
                        className="p-0.5 text-purple-300/70 hover:text-white disabled:opacity-30 cursor-pointer"
                        aria-label="Bajar sección"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSection(sec.id, { visible: !sec.visible })
                        }
                        className="p-0.5 text-purple-200 hover:text-white cursor-pointer"
                        title={sec.visible ? "Ocultar bloque" : "Mostrar bloque"}
                      >
                        {sec.visible ? (
                          <Eye className="w-3.5 h-3.5 text-emerald-300" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </button>
                    </div>
                  </div>

                  {sec.type === "custom" && sec.visible && (
                    <textarea
                      rows={2}
                      value={sec.customBody ?? ""}
                      onChange={(e) =>
                        onUpdateSection(sec.id, { customBody: e.target.value })
                      }
                      placeholder="Texto del bloque personalizado..."
                      className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2 py-1 text-[11px] font-chat text-white outline-none resize-none"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. FLOATING ELEMENTS TAB */}
        {activeTab === "elements" && (
          <div className="space-y-4">
            <section className="space-y-2">
              <div className="text-[10px] font-silk text-purple-300/80 uppercase">
                Sellos Rápidos (Arrastrables)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PDF_STAMP_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      const id = `el-stamp-${Date.now()}`;
                      onAddFloatingElement({
                        id,
                        kind: "stamp",
                        xPct: 68,
                        yPct: 16,
                        widthPct: 26,
                        heightPct: 7,
                        rotationDeg: -5,
                        text: preset.text,
                        subtext: preset.subtext,
                        bgColor: preset.bgColor,
                        textColor: preset.textColor,
                        borderColor: preset.borderColor,
                      });
                      onSelectElement(id);
                    }}
                    className="p-2 text-left rounded-sm border border-[#2f2b48] bg-[#151324] hover:border-emerald-400/70 text-[10px] font-mono text-emerald-200 cursor-pointer"
                  >
                    + {preset.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-2 pt-2 border-t border-[#221e36]">
              <div className="text-[10px] font-silk text-purple-300/80 uppercase">
                Notas, Fotos y Firma Libre
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    const id = `el-note-${Date.now()}`;
                    onAddFloatingElement({
                      id,
                      kind: "note",
                      xPct: 8,
                      yPct: 72,
                      widthPct: 36,
                      heightPct: 10,
                      rotationDeg: 0,
                      text: "Garantía sin riesgo",
                      subtext: "Si en la 1ª semana no ves tracción, cancelamos sin coste.",
                      bgColor: "#fffbeb",
                      textColor: "#78350f",
                      borderColor: "#f59e0b",
                    });
                    onSelectElement(id);
                  }}
                  className="cyber-btn text-[10px] py-1.5 justify-center gap-1"
                >
                  <StickyNote className="w-3 h-3 text-amber-300" />
                  <span>Nota</span>
                </button>

                <label className="cyber-btn text-[10px] py-1.5 justify-center gap-1 cursor-pointer">
                  <ImagePlus className="w-3 h-3 text-cyan-300" />
                  <span>Foto</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleUploadFloatingImage(e)}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    const id = `el-sig-${Date.now()}`;
                    onAddFloatingElement({
                      id,
                      kind: "signature",
                      xPct: 60,
                      yPct: 80,
                      widthPct: 32,
                      heightPct: 9,
                      rotationDeg: 0,
                      text: config.senderName,
                      subtext: "Firma y fecha de aceptación",
                      borderColor: "#cbd5e1",
                    });
                    onSelectElement(id);
                  }}
                  className="cyber-btn text-[10px] py-1.5 justify-center gap-1"
                >
                  <PenTool className="w-3 h-3 text-purple-300" />
                  <span>Firma</span>
                </button>
              </div>
            </section>

            {/* Selected Floating Element Inspector */}
            {selectedElement ? (
              <section className="p-3 rounded-sm bg-[#161326] border border-purple-500/60 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-silk text-purple-200 uppercase">
                    Elemento seleccionado ({selectedElement.kind})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const dupId = `el-dup-${Date.now()}`;
                        onAddFloatingElement({
                          ...selectedElement,
                          id: dupId,
                          xPct: Math.min(80, selectedElement.xPct + 4),
                          yPct: Math.min(85, selectedElement.yPct + 4),
                        });
                        onSelectElement(dupId);
                      }}
                      className="p-1 text-cyan-300 hover:text-white cursor-pointer"
                      title="Duplicar"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteFloatingElement(selectedElement.id)}
                      className="p-1 text-rose-300 hover:text-rose-100 cursor-pointer"
                      title="Eliminar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={selectedElement.text ?? ""}
                  onChange={(e) =>
                    onUpdateFloatingElement(selectedElement.id, {
                      text: e.target.value,
                    })
                  }
                  placeholder="Texto principal"
                  className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2 py-1 text-xs font-chat text-white outline-none"
                />
                <input
                  type="text"
                  value={selectedElement.subtext ?? ""}
                  onChange={(e) =>
                    onUpdateFloatingElement(selectedElement.id, {
                      subtext: e.target.value,
                    })
                  }
                  placeholder="Subtexto opcional"
                  className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2 py-1 text-[11px] font-chat text-white outline-none"
                />

                <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-purple-200">
                  <label className="space-y-1">
                    <span>Rotación: {selectedElement.rotationDeg}°</span>
                    <input
                      type="range"
                      min={-25}
                      max={25}
                      value={selectedElement.rotationDeg}
                      onChange={(e) =>
                        onUpdateFloatingElement(selectedElement.id, {
                          rotationDeg: Number(e.target.value),
                        })
                      }
                      className="w-full"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>Ancho: {Math.round(selectedElement.widthPct)}%</span>
                    <input
                      type="range"
                      min={12}
                      max={80}
                      value={selectedElement.widthPct}
                      onChange={(e) =>
                        onUpdateFloatingElement(selectedElement.id, {
                          widthPct: Number(e.target.value),
                        })
                      }
                      className="w-full"
                    />
                  </label>
                </div>
              </section>
            ) : (
              <p className="text-[11px] font-chat text-purple-300/65">
                Haz clic sobre cualquier sello, nota, foto o firma en la hoja A4
                para arrastrarlo, redimensionarlo o editar sus colores.
              </p>
            )}
          </div>
        )}

        {/* 4. PLANS TAB */}
        {activeTab === "plans" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-silk text-purple-300/80 uppercase">
                Planes ({plans.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdatePlans([
                    ...plans,
                    {
                      name: `Plan ${plans.length + 1}`,
                      priceEur: 180,
                      billingCycle: "MONTHLY",
                      recommended: false,
                      features: ["Entregable principal"],
                    },
                  ])
                }
                className="cyber-btn text-[10px] py-1 px-2 border-emerald-500/60 text-emerald-200 gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>Plan</span>
              </button>
            </div>

            {plans.map((pl, idx) => (
              <div
                key={`ctrl-plan-${idx}`}
                className="p-2.5 rounded-sm bg-[#151324] border border-[#2a2544] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={pl.name}
                    onChange={(e) =>
                      onUpdatePlans(
                        plans.map((item, i) =>
                          i === idx ? { ...item, name: e.target.value } : item
                        )
                      )
                    }
                    className="flex-1 bg-[#0c0b14] border border-[#2f2b48] px-2 py-1 text-xs font-chat font-semibold text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePlans(plans.filter((_, i) => i !== idx))
                    }
                    className="text-rose-300/75 hover:text-rose-200 cursor-pointer"
                    title="Quitar plan"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5 items-center">
                  <input
                    type="number"
                    min={0}
                    value={pl.priceEur}
                    onChange={(e) =>
                      onUpdatePlans(
                        plans.map((item, i) =>
                          i === idx
                            ? { ...item, priceEur: Number(e.target.value) || 0 }
                            : item
                        )
                      )
                    }
                    className="bg-[#0c0b14] border border-[#2f2b48] px-2 py-1 text-xs font-mono text-white outline-none"
                  />
                  <select
                    value={pl.billingCycle}
                    onChange={(e) =>
                      onUpdatePlans(
                        plans.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                billingCycle: e.target.value as
                                  | "MONTHLY"
                                  | "ONE_TIME",
                              }
                            : item
                        )
                      )
                    }
                    className="bg-[#0c0b14] border border-[#2f2b48] px-1.5 py-1 text-[10px] font-mono text-white outline-none"
                  >
                    <option value="MONTHLY">€/mes</option>
                    <option value="ONE_TIME">Único</option>
                  </select>
                  <label className="flex items-center gap-1 text-[10px] font-mono text-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(pl.recommended)}
                      onChange={(e) =>
                        onUpdatePlans(
                          plans.map((item, i) =>
                            i === idx
                              ? { ...item, recommended: e.target.checked }
                              : item
                          )
                        )
                      }
                    />
                    <span>Top</span>
                  </label>
                </div>

                <textarea
                  rows={3}
                  value={pl.features.join("\n")}
                  onChange={(e) =>
                    onUpdatePlans(
                      plans.map((item, i) =>
                        i === idx
                          ? {
                              ...item,
                              features: e.target.value.split("\n"),
                            }
                          : item
                      )
                    )
                  }
                  placeholder="Una característica por línea"
                  className="w-full bg-[#0c0b14] border border-[#2f2b48] px-2 py-1 text-[11px] font-chat text-white outline-none resize-none"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
