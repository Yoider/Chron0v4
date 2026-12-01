"use client";

import React, { useEffect, useRef } from "react";
import type {
  ClientDeliverable,
  ClientPlanOption,
  PdfFloatingElement,
  PdfSectionConfig,
  ProposalPdfConfig,
} from "@/types";
import { PDF_FONT_FAMILIES } from "@/lib/pdf/proposalPdfDefaults";
import { Trash2 } from "lucide-react";

interface ProposalA4SheetProps {
  sheetRef: React.RefObject<HTMLDivElement | null>;
  clientName: string;
  proposalTitle: string;
  proposalVersion: number;
  trialSummary: string;
  webSetupSummary: string;
  plans: ClientPlanOption[];
  deliverables: ClientDeliverable[];
  config: ProposalPdfConfig;
  zoom: number;
  isCleanPreview: boolean;
  selectedElementId: string | null;
  onSelectElement: (id: string | null) => void;
  onUpdateTitle: (val: string) => void;
  onUpdateTrialSummary: (val: string) => void;
  onUpdateWebSetupSummary: (val: string) => void;
  onUpdatePlans: (next: ClientPlanOption[]) => void;
  onUpdateConfig: (patch: Partial<ProposalPdfConfig>) => void;
  onUpdateSection: (id: string, patch: Partial<PdfSectionConfig>) => void;
  onUpdateFloatingElement: (
    id: string,
    patch: Partial<PdfFloatingElement>
  ) => void;
  onDeleteFloatingElement: (id: string) => void;
}

interface EditableTextProps {
  value: string;
  onCommit: (next: string) => void;
  editable: boolean;
  style?: React.CSSProperties;
  placeholder?: string;
  multiline?: boolean;
}

const EditableText: React.FC<EditableTextProps> = ({
  value,
  onCommit,
  editable,
  style,
  placeholder,
  multiline = false,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const focusedRef = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || focusedRef.current) return;
    if (el.innerText !== value) {
      el.innerText = value;
    }
  }, [value]);

  return (
    <div
      ref={ref}
      contentEditable={editable}
      suppressContentEditableWarning
      role={editable ? "textbox" : undefined}
      aria-label={placeholder}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onBlur={(e) => {
        focusedRef.current = false;
        const text = e.currentTarget.innerText.replace(/\r/g, "");
        const cleaned = multiline ? text.trimEnd() : text.replace(/\n+/g, " ").trim();
        if (cleaned !== value) {
          onCommit(cleaned);
        }
      }}
      onKeyDown={(e) => {
        if (!multiline && e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      style={{
        outline: "none",
        cursor: editable ? "text" : "default",
        whiteSpace: multiline ? "pre-wrap" : "normal",
        borderRadius: "3px",
        ...style,
      }}
    >
      {value || (!editable ? "" : placeholder ?? "")}
    </div>
  );
};

const DELIVERABLE_STATUS_ES: Record<string, string> = {
  TODO: "Pendiente",
  IN_PROGRESS: "En curso",
  REVIEW: "En revisión",
  DELIVERED: "Entregado",
};

const DELIVERABLE_CAT_ES: Record<string, string> = {
  REEL: "Reel",
  VIDEO: "Vídeo",
  PHOTO: "Foto",
  WEB: "Web",
  AUTOMATION: "Automatización",
  OTHER: "Otro",
};

export const ProposalA4Sheet: React.FC<ProposalA4SheetProps> = ({
  sheetRef,
  clientName,
  proposalTitle,
  proposalVersion,
  trialSummary,
  webSetupSummary,
  plans,
  deliverables,
  config,
  zoom,
  isCleanPreview,
  selectedElementId,
  onSelectElement,
  onUpdateTitle,
  onUpdateTrialSummary,
  onUpdateWebSetupSummary,
  onUpdatePlans,
  onUpdateConfig,
  onUpdateSection,
  onUpdateFloatingElement,
  onDeleteFloatingElement,
}) => {
  const fontSet = PDF_FONT_FAMILIES[config.fontPreset] ?? PDF_FONT_FAMILIES["modern-sans"];
  const editable = !isCleanPreview;
  const primary = config.primaryColor || "#4c1d95";
  const secondary = config.secondaryColor || "#059669";

  const startDragElement = (
    e: React.PointerEvent,
    el: PdfFloatingElement,
    mode: "move" | "resize"
  ) => {
    if (!editable) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectElement(el.id);

    const sheet = sheetRef.current;
    if (!sheet) return;
    const rect = sheet.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = el.xPct;
    const origY = el.yPct;
    const origW = el.widthPct;
    const origH = el.heightPct;

    const onMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - startY) / rect.height) * 100;
      if (mode === "move") {
        onUpdateFloatingElement(el.id, {
          xPct: Math.max(0, Math.min(96 - origW, Math.round((origX + dxPct) * 10) / 10)),
          yPct: Math.max(0, Math.min(96 - origH, Math.round((origY + dyPct) * 10) / 10)),
        });
      } else {
        onUpdateFloatingElement(el.id, {
          widthPct: Math.max(10, Math.min(95 - origX, Math.round((origW + dxPct) * 10) / 10)),
          heightPct: Math.max(5, Math.min(60, Math.round((origH + dyPct) * 10) / 10)),
        });
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const renderLogo = (onDarkBg: boolean) => {
    if (config.logoMode === "none") return null;
    if (config.logoMode === "image" && config.logoDataUrl) {
      return (
        <img
          src={config.logoDataUrl}
          alt={config.brandName}
          style={{
            width: "52px",
            height: "52px",
            objectFit: "contain",
            borderRadius: "8px",
            backgroundColor: onDarkBg ? "rgba(255,255,255,0.14)" : "#f8fafc",
            padding: "4px",
            border: onDarkBg
              ? "1px solid rgba(255,255,255,0.28)"
              : "1px solid #e2e8f0",
          }}
        />
      );
    }

    return (
      <div
        style={{
          width: "48px",
          height: "48px",
          borderRadius: "10px",
          backgroundColor: onDarkBg ? "#ffffff" : primary,
          color: onDarkBg ? primary : "#ffffff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 800,
          fontSize: "17px",
          letterSpacing: "0.04em",
          flexShrink: 0,
        }}
      >
        {(config.monogramText || "YM").slice(0, 3).toUpperCase()}
      </div>
    );
  };

  const renderHeader = () => {
    if (config.template === "agency") {
      return (
        <header
          style={{
            background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`,
            color: "#ffffff",
            padding: "28px 36px 24px",
            borderRadius: "10px",
            marginBottom: "22px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "20px",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: "14px", flex: 1, minWidth: 0 }}>
            {renderLogo(true)}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: "10px",
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  opacity: 0.88,
                  fontWeight: 700,
                  marginBottom: "4px",
                }}
              >
                {config.brandName} · v{proposalVersion}
              </div>
              <EditableText
                value={proposalTitle}
                onCommit={onUpdateTitle}
                editable={editable}
                placeholder="Título de la propuesta"
                style={{
                  fontSize: "22px",
                  fontWeight: 800,
                  lineHeight: 1.2,
                  fontFamily: fontSet.headingFamily,
                  color: "#ffffff",
                }}
              />
              <EditableText
                value={config.subtitle}
                onCommit={(val) => onUpdateConfig({ subtitle: val })}
                editable={editable}
                placeholder="Subtítulo para el cliente"
                style={{
                  fontSize: "12px",
                  marginTop: "6px",
                  color: "rgba(255,255,255,0.92)",
                }}
              />
            </div>
          </div>

          <div
            style={{
              textAlign: "right",
              fontSize: "11px",
              lineHeight: 1.5,
              color: "rgba(255,255,255,0.92)",
              flexShrink: 0,
            }}
          >
            <div style={{ fontWeight: 700, fontSize: "12px" }}>
              {config.senderName}
            </div>
            <div>{config.senderRole}</div>
            <div style={{ opacity: 0.88 }}>{config.senderWebsite}</div>
            <div
              style={{
                marginTop: "6px",
                display: "inline-block",
                backgroundColor: "rgba(255,255,255,0.18)",
                padding: "2px 8px",
                borderRadius: "999px",
                fontSize: "10px",
                fontWeight: 600,
              }}
            >
              {config.validityText}
            </div>
          </div>
        </header>
      );
    }

    if (config.template === "executive") {
      return (
        <header
          style={{
            backgroundColor: "#f8fafc",
            borderTop: `5px solid ${primary}`,
            borderRight: "1px solid #cbd5e1",
            borderBottom: "1px solid #cbd5e1",
            borderLeft: "1px solid #cbd5e1",
            padding: "22px 26px",
            borderRadius: "6px",
            marginBottom: "22px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "18px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px", flex: 1 }}>
            {renderLogo(false)}
            <div style={{ flex: 1 }}>
              <div
                style={{
                  fontSize: "10px",
                  letterSpacing: "0.12em",
                  textTransform: "uppercase",
                  color: primary,
                  fontWeight: 700,
                }}
              >
                {config.brandName} · PROPUESTA COMERCIAL v{proposalVersion}
              </div>
              <EditableText
                value={proposalTitle}
                onCommit={onUpdateTitle}
                editable={editable}
                style={{
                  fontSize: "21px",
                  fontWeight: 800,
                  color: "#0f172a",
                  marginTop: "3px",
                  fontFamily: fontSet.headingFamily,
                }}
              />
              <EditableText
                value={config.subtitle}
                onCommit={(val) => onUpdateConfig({ subtitle: val })}
                editable={editable}
                style={{
                  fontSize: "12px",
                  color: "#475569",
                  marginTop: "3px",
                }}
              />
            </div>
          </div>

          <div style={{ textAlign: "right", fontSize: "11px", color: "#334155", lineHeight: 1.5 }}>
            <div style={{ fontWeight: 700, color: "#0f172a" }}>{config.senderName}</div>
            <div>{config.senderEmail}</div>
            <div>{config.senderWhatsapp}</div>
            <div style={{ color: secondary, fontWeight: 700, marginTop: "3px" }}>
              {config.validityText}
            </div>
          </div>
        </header>
      );
    }

    // Editorial Minimalista
    return (
      <header
        style={{
          borderBottom: `2px solid ${primary}`,
          paddingBottom: "18px",
          marginBottom: "22px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: "20px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px", flex: 1 }}>
          {renderLogo(false)}
          <div style={{ flex: 1 }}>
            <div
              style={{
                fontSize: "10px",
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: secondary,
                fontWeight: 700,
                marginBottom: "4px",
              }}
            >
              {config.brandName} · {clientName}
            </div>
            <EditableText
              value={proposalTitle}
              onCommit={onUpdateTitle}
              editable={editable}
              style={{
                fontSize: "23px",
                fontWeight: 800,
                color: "#0f172a",
                lineHeight: 1.18,
                fontFamily: fontSet.headingFamily,
              }}
            />
            <EditableText
              value={config.subtitle}
              onCommit={(val) => onUpdateConfig({ subtitle: val })}
              editable={editable}
              style={{
                fontSize: "12px",
                color: "#64748b",
                marginTop: "5px",
              }}
            />
          </div>
        </div>

        <div style={{ textAlign: "right", fontSize: "11px", color: "#475569", lineHeight: 1.5 }}>
          <div style={{ fontWeight: 700, color: "#0f172a" }}>{config.senderName}</div>
          <div>{config.senderRole}</div>
          <div>{config.senderWebsite}</div>
          <div style={{ fontSize: "10px", color: primary, fontWeight: 600 }}>
            {config.validityText}
          </div>
        </div>
      </header>
    );
  };

  const getSectionBoxStyle = (accentColor: string): React.CSSProperties => {
    if (config.template === "editorial") {
      return {
        backgroundColor: "#ffffff",
        borderTop: `2px solid ${accentColor}`,
        borderRight: "1px solid #e2e8f0",
        borderBottom: "1px solid #e2e8f0",
        borderLeft: "1px solid #e2e8f0",
        padding: "14px 16px",
        borderRadius: "6px",
      };
    }
    if (config.template === "executive") {
      return {
        backgroundColor: "#f8fafc",
        borderTop: "1px solid #cbd5e1",
        borderRight: "1px solid #cbd5e1",
        borderBottom: "1px solid #cbd5e1",
        borderLeft: `4px solid ${accentColor}`,
        padding: "14px 16px",
        borderRadius: "6px",
      };
    }
    return {
      backgroundColor: "#f8fafc",
      borderTop: "1px solid #e2e8f0",
      borderRight: "1px solid #e2e8f0",
      borderBottom: "1px solid #e2e8f0",
      borderLeft: `4px solid ${accentColor}`,
      padding: "14px 16px",
      borderRadius: "8px",
    };
  };

  const renderSectionContent = (sec: PdfSectionConfig) => {
    const sectionTitle = sec.titleOverride?.trim() || sec.label;

    if (sec.type === "intro") {
      return (
        <div style={getSectionBoxStyle(primary)}>
          <EditableText
            value={sec.titleOverride ?? config.introHeading}
            onCommit={(val) => onUpdateConfig({ introHeading: val })}
            editable={editable}
            style={{
              fontSize: "11px",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: primary,
              fontWeight: 800,
              marginBottom: "6px",
            }}
          />
          <EditableText
            value={config.introBody}
            onCommit={(val) => onUpdateConfig({ introBody: val })}
            editable={editable}
            multiline
            style={{
              fontSize: "12.5px",
              lineHeight: 1.58,
              color: "#334155",
            }}
          />
        </div>
      );
    }

    if (sec.type === "trial") {
      return (
        <div style={getSectionBoxStyle(secondary)}>
          <EditableText
            value={sectionTitle}
            onCommit={(val) => onUpdateSection(sec.id, { titleOverride: val })}
            editable={editable}
            style={{
              fontSize: "11px",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: secondary,
              fontWeight: 800,
              marginBottom: "6px",
            }}
          />
          <EditableText
            value={trialSummary || "Haz clic para detallar la semana de prueba."}
            onCommit={onUpdateTrialSummary}
            editable={editable}
            multiline
            style={{
              fontSize: "12px",
              lineHeight: 1.55,
              color: "#1e293b",
            }}
          />
        </div>
      );
    }

    if (sec.type === "webSetup") {
      return (
        <div style={getSectionBoxStyle(primary)}>
          <EditableText
            value={sectionTitle}
            onCommit={(val) => onUpdateSection(sec.id, { titleOverride: val })}
            editable={editable}
            style={{
              fontSize: "11px",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: primary,
              fontWeight: 800,
              marginBottom: "6px",
            }}
          />
          <EditableText
            value={webSetupSummary || "Haz clic para describir el desarrollo web."}
            onCommit={onUpdateWebSetupSummary}
            editable={editable}
            multiline
            style={{
              fontSize: "12px",
              lineHeight: 1.55,
              color: "#1e293b",
            }}
          />
        </div>
      );
    }

    if (sec.type === "plans") {
      return (
        <div>
          <EditableText
            value={sectionTitle}
            onCommit={(val) => onUpdateSection(sec.id, { titleOverride: val })}
            editable={editable}
            style={{
              fontSize: "11px",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: primary,
              fontWeight: 800,
              marginBottom: "10px",
            }}
          />
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                plans.length <= 1 ? "1fr" : "repeat(2, minmax(0, 1fr))",
              gap: "12px",
            }}
          >
            {plans.map((pl, idx) => {
              const isRec = Boolean(pl.recommended);
              return (
                <div
                  key={`pdf-plan-${idx}`}
                  style={{
                    border: isRec
                      ? `2px solid ${secondary}`
                      : "1px solid #cbd5e1",
                    backgroundColor: isRec ? "#f0fdf4" : "#ffffff",
                    borderRadius: "8px",
                    padding: "14px 16px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        gap: "8px",
                        borderBottom: "1px solid #e2e8f0",
                        paddingBottom: "8px",
                        marginBottom: "10px",
                      }}
                    >
                      <div>
                        <EditableText
                          value={pl.name}
                          onCommit={(nextName) => {
                            const next = plans.map((item, i) =>
                              i === idx ? { ...item, name: nextName } : item
                            );
                            onUpdatePlans(next);
                          }}
                          editable={editable}
                          style={{
                            fontSize: "14px",
                            fontWeight: 800,
                            color: "#0f172a",
                          }}
                        />
                        {isRec && (
                          <span
                            style={{
                              display: "inline-block",
                              marginTop: "3px",
                              fontSize: "9px",
                              fontWeight: 800,
                              letterSpacing: "0.06em",
                              backgroundColor: secondary,
                              color: "#ffffff",
                              padding: "2px 7px",
                              borderRadius: "999px",
                            }}
                          >
                            RECOMENDADO
                          </span>
                        )}
                      </div>

                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <span
                          style={{
                            fontSize: "20px",
                            fontWeight: 800,
                            color: primary,
                          }}
                        >
                          {pl.priceEur} €
                        </span>
                        <span
                          style={{
                            fontSize: "11px",
                            color: "#64748b",
                            marginLeft: "2px",
                          }}
                        >
                          {pl.billingCycle === "ONE_TIME" ? "único" : "/mes"}
                        </span>
                      </div>
                    </div>

                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: "16px",
                        fontSize: "11.5px",
                        color: "#334155",
                        lineHeight: 1.55,
                      }}
                    >
                      {pl.features.map((feat, fIdx) => (
                        <li key={fIdx} style={{ marginBottom: "3px" }}>
                          <EditableText
                            value={feat}
                            onCommit={(nextFeat) => {
                              const next = plans.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      features: item.features.map((f, fi) =>
                                        fi === fIdx ? nextFeat : f
                                      ),
                                    }
                                  : item
                              );
                              onUpdatePlans(next);
                            }}
                            editable={editable}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (sec.type === "deliverables") {
      return (
        <div style={getSectionBoxStyle(secondary)}>
          <EditableText
            value={sectionTitle}
            onCommit={(val) => onUpdateSection(sec.id, { titleOverride: val })}
            editable={editable}
            style={{
              fontSize: "11px",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: secondary,
              fontWeight: 800,
              marginBottom: "8px",
            }}
          />
          {deliverables.length === 0 ? (
            <div style={{ fontSize: "11.5px", color: "#64748b" }}>
              Sin entregables registrados en la ficha del cliente todavía.
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: "6px 14px",
                fontSize: "11.5px",
                color: "#1e293b",
              }}
            >
              {deliverables.slice(0, 8).map((deliv) => (
                <div
                  key={deliv.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "6px",
                    padding: "4px 8px",
                    backgroundColor: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "4px",
                  }}
                >
                  <span style={{ fontWeight: 600 }}>
                    · {deliv.title} ({DELIVERABLE_CAT_ES[deliv.category] ?? deliv.category})
                  </span>
                  <span style={{ fontSize: "10px", color: "#64748b", flexShrink: 0 }}>
                    {DELIVERABLE_STATUS_ES[deliv.status] ?? deliv.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (sec.type === "terms") {
      return (
        <div style={getSectionBoxStyle("#64748b")}>
          <EditableText
            value={sec.titleOverride ?? config.termsHeading}
            onCommit={(val) => onUpdateConfig({ termsHeading: val })}
            editable={editable}
            style={{
              fontSize: "11px",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: "#334155",
              fontWeight: 800,
              marginBottom: "6px",
            }}
          />
          <EditableText
            value={config.termsBody}
            onCommit={(val) => onUpdateConfig({ termsBody: val })}
            editable={editable}
            multiline
            style={{
              fontSize: "11.5px",
              lineHeight: 1.55,
              color: "#475569",
            }}
          />
        </div>
      );
    }

    if (sec.type === "cta") {
      return (
        <div
          style={{
            backgroundColor: primary,
            color: "#ffffff",
            padding: "14px 16px",
            borderRadius: "8px",
            height: "100%",
          }}
        >
          <EditableText
            value={sec.titleOverride ?? config.ctaHeading}
            onCommit={(val) => onUpdateConfig({ ctaHeading: val })}
            editable={editable}
            style={{
              fontSize: "12px",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              fontWeight: 800,
              color: "#ffffff",
              marginBottom: "6px",
            }}
          />
          <EditableText
            value={config.ctaBody}
            onCommit={(val) => onUpdateConfig({ ctaBody: val })}
            editable={editable}
            multiline
            style={{
              fontSize: "11.5px",
              lineHeight: 1.55,
              color: "rgba(255,255,255,0.92)",
            }}
          />
        </div>
      );
    }

    // Custom section
    return (
      <div style={getSectionBoxStyle(primary)}>
        <EditableText
          value={sec.titleOverride || sec.label}
          onCommit={(val) => onUpdateSection(sec.id, { titleOverride: val })}
          editable={editable}
          style={{
            fontSize: "11px",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            color: primary,
            fontWeight: 800,
            marginBottom: "6px",
          }}
        />
        <EditableText
          value={
            sec.customBody ||
            "Haz clic aquí para escribir el contenido de este bloque personalizado."
          }
          onCommit={(val) => onUpdateSection(sec.id, { customBody: val })}
          editable={editable}
          multiline
          style={{
            fontSize: "12px",
            lineHeight: 1.55,
            color: "#334155",
          }}
        />
      </div>
    );
  };

  const visibleSections = config.sections.filter((s) => s.visible);

  return (
    <div
      style={{
        width: `${Math.round(794 * zoom)}px`,
        minHeight: `${Math.round(1123 * zoom)}px`,
        position: "relative",
        flexShrink: 0,
      }}
    >
      <div
        ref={sheetRef}
        onClick={() => {
          if (editable) onSelectElement(null);
        }}
        style={{
          width: "794px",
          minHeight: "1123px",
          transform: `scale(${zoom})`,
          transformOrigin: "top left",
          backgroundColor: "#ffffff",
          color: "#0f172a",
          fontFamily: fontSet.cssFamily,
          padding: config.template === "executive" ? "30px 36px 28px 44px" : "34px 38px",
          position: "relative",
          boxShadow: "0 20px 50px rgba(0,0,0,0.45)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          overflow: "hidden",
        }}
      >
        {/* Executive left vertical accent bar */}
        {config.template === "executive" && (
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: "10px",
              background: `linear-gradient(180deg, ${primary} 0%, ${secondary} 100%)`,
            }}
          />
        )}

        {/* Main Document Body */}
        <div>
          {renderHeader()}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: "14px",
              alignItems: "stretch",
            }}
          >
            {visibleSections.map((sec) => (
              <div
                key={sec.id}
                style={{
                  gridColumn: sec.width === "full" ? "1 / -1" : "span 1",
                  minWidth: 0,
                }}
              >
                {renderSectionContent(sec)}
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <footer
          style={{
            marginTop: "26px",
            paddingTop: "12px",
            borderTop: "1px solid #e2e8f0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            fontSize: "10.5px",
            color: "#64748b",
          }}
        >
          <EditableText
            value={config.footerLeft}
            onCommit={(val) => onUpdateConfig({ footerLeft: val })}
            editable={editable}
          />
          <EditableText
            value={config.footerRight}
            onCommit={(val) => onUpdateConfig({ footerRight: val })}
            editable={editable}
            style={{ textAlign: "right" }}
          />
        </footer>

        {/* Draggable & Resizable Floating Canvas Layer */}
        {config.floatingElements.map((el) => {
          const isSelected = editable && selectedElementId === el.id;

          return (
            <div
              key={el.id}
              onClick={(e) => {
                if (!editable) return;
                e.stopPropagation();
                onSelectElement(el.id);
              }}
              onPointerDown={(e) => startDragElement(e, el, "move")}
              style={{
                position: "absolute",
                left: `${el.xPct}%`,
                top: `${el.yPct}%`,
                width: `${el.widthPct}%`,
                minHeight: `${el.heightPct}%`,
                transform: `rotate(${el.rotationDeg}deg)`,
                zIndex: isSelected ? 30 : 20,
                cursor: editable ? "grab" : "default",
                userSelect: "none",
                outline: isSelected ? "2px dashed #7c3aed" : "none",
                outlineOffset: "3px",
              }}
            >
              {el.kind === "image" && el.imageDataUrl ? (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    backgroundColor: "#ffffff",
                    border: `1px solid ${el.borderColor || "#cbd5e1"}`,
                    borderRadius: "8px",
                    padding: "4px",
                    boxShadow: "0 8px 20px rgba(15,23,42,0.12)",
                  }}
                >
                  <img
                    src={el.imageDataUrl}
                    alt={el.text || "Imagen adjunta"}
                    draggable={false}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      borderRadius: "5px",
                      display: "block",
                    }}
                  />
                  {el.text && (
                    <div
                      style={{
                        fontSize: "9.5px",
                        color: "#334155",
                        textAlign: "center",
                        marginTop: "3px",
                        fontWeight: 600,
                      }}
                    >
                      {el.text}
                    </div>
                  )}
                </div>
              ) : el.kind === "signature" ? (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    backgroundColor: "rgba(255,255,255,0.92)",
                    border: `1px solid ${el.borderColor || "#cbd5e1"}`,
                    borderRadius: "6px",
                    padding: "8px 10px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "flex-end",
                  }}
                >
                  <div
                    style={{
                      fontFamily: 'Georgia, "Times New Roman", serif',
                      fontStyle: "italic",
                      fontSize: "16px",
                      color: primary,
                      borderBottom: "1px solid #94a3b8",
                      paddingBottom: "3px",
                      marginBottom: "4px",
                    }}
                  >
                    {el.text || config.senderName}
                  </div>
                  <div style={{ fontSize: "9px", color: "#64748b" }}>
                    {el.subtext || "Firma autorizada · Acuerdo comercial"}
                  </div>
                </div>
              ) : el.kind === "note" ? (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    backgroundColor: el.bgColor || "#fffbeb",
                    color: el.textColor || "#78350f",
                    border: `1.5px solid ${el.borderColor || "#f59e0b"}`,
                    borderRadius: "8px",
                    padding: "9px 11px",
                    boxShadow: "0 6px 18px rgba(15,23,42,0.1)",
                  }}
                >
                  <div style={{ fontSize: "11px", fontWeight: 800, marginBottom: "2px" }}>
                    {el.text || "Nota destacada"}
                  </div>
                  {el.subtext && (
                    <div style={{ fontSize: "10px", lineHeight: 1.4 }}>
                      {el.subtext}
                    </div>
                  )}
                </div>
              ) : (
                // Stamp
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    backgroundColor: el.bgColor || "#ecfdf5",
                    color: el.textColor || "#065f46",
                    border: `2px solid ${el.borderColor || "#10b981"}`,
                    borderRadius: "8px",
                    padding: "6px 10px",
                    textAlign: "center",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 6px 16px rgba(15,23,42,0.12)",
                  }}
                >
                  <div
                    style={{
                      fontSize: "11px",
                      fontWeight: 900,
                      letterSpacing: "0.06em",
                      lineHeight: 1.15,
                    }}
                  >
                    {el.text || "SELLO"}
                  </div>
                  {el.subtext && (
                    <div style={{ fontSize: "9px", marginTop: "2px", opacity: 0.9 }}>
                      {el.subtext}
                    </div>
                  )}
                </div>
              )}

              {/* Editor-only selection handles */}
              {isSelected && (
                <>
                  <button
                    type="button"
                    data-pdf-editor-only="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteFloatingElement(el.id);
                    }}
                    title="Eliminar elemento"
                    style={{
                      position: "absolute",
                      top: "-10px",
                      right: "-10px",
                      width: "20px",
                      height: "20px",
                      borderRadius: "999px",
                      backgroundColor: "#e11d48",
                      color: "#ffffff",
                      border: "1.5px solid #ffffff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                    }}
                  >
                    <Trash2 style={{ width: "11px", height: "11px" }} />
                  </button>

                  <div
                    data-pdf-editor-only="true"
                    onPointerDown={(e) => startDragElement(e, el, "resize")}
                    title="Arrastra para redimensionar"
                    style={{
                      position: "absolute",
                      bottom: "-6px",
                      right: "-6px",
                      width: "12px",
                      height: "12px",
                      borderRadius: "2px",
                      backgroundColor: "#7c3aed",
                      border: "1.5px solid #ffffff",
                      cursor: "nwse-resize",
                    }}
                  />
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
