import type {
  PdfFloatingElement,
  PdfFontPreset,
  PdfSectionConfig,
  PdfTemplateId,
  ProposalPdfConfig,
} from "@/types";

export const PDF_TEMPLATE_META: Array<{
  id: PdfTemplateId;
  name: string;
  tagline: string;
}> = [
  {
    id: "editorial",
    name: "Editorial Minimalista",
    tagline: "Fondo blanco puro, tipografía aireada y líneas finas.",
  },
  {
    id: "agency",
    name: "Agencia Moderna",
    tagline: "Cabecera de marca a color con tarjetas de alto impacto.",
  },
  {
    id: "executive",
    name: "Ejecutiva Premium",
    tagline: "Franja lateral de acento, tono sobrio y bloque de firma.",
  },
];

export const PDF_COLOR_PRESETS: Array<{
  name: string;
  primaryColor: string;
  secondaryColor: string;
}> = [
  {
    name: "Púrpura Agencia",
    primaryColor: "#4c1d95",
    secondaryColor: "#059669",
  },
  {
    name: "Esmeralda Gastronomía",
    primaryColor: "#065f46",
    secondaryColor: "#d97706",
  },
  {
    name: "Terracota Local",
    primaryColor: "#9a3412",
    secondaryColor: "#0f766e",
  },
  {
    name: "Azul Corporativo",
    primaryColor: "#1e3a8a",
    secondaryColor: "#0284c7",
  },
  {
    name: "Grafito Premium",
    primaryColor: "#18181b",
    secondaryColor: "#6d28d9",
  },
];

export const PDF_FONT_FAMILIES: Record<
  PdfFontPreset,
  { label: string; cssFamily: string; headingFamily: string }
> = {
  "modern-sans": {
    label: "Sans Moderna (Limpia)",
    cssFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    headingFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  },
  "editorial-serif": {
    label: "Editorial Clásica (Serif)",
    cssFamily:
      'Georgia, "Times New Roman", Cambria, Times, serif',
    headingFamily:
      'Georgia, "Times New Roman", Cambria, Times, serif',
  },
  "tech-clean": {
    label: "Estudio Tech (Geométrica)",
    cssFamily:
      '"Trebuchet MS", "Segoe UI", Verdana, Geneva, sans-serif',
    headingFamily:
      '"Trebuchet MS", "Segoe UI", Verdana, Geneva, sans-serif',
  },
};

export const PDF_STAMP_PRESETS: Array<{
  label: string;
  text: string;
  subtext: string;
  bgColor: string;
  textColor: string;
  borderColor: string;
}> = [
  {
    label: "1ª Semana Gratis",
    text: "1ª SEMANA GRATIS",
    subtext: "Sin permanencia ni riesgo",
    bgColor: "#ecfdf5",
    textColor: "#065f46",
    borderColor: "#10b981",
  },
  {
    label: "Web Inicial 0 €",
    text: "WEB INICIAL 0 €",
    subtext: "Incluida en el arranque",
    bgColor: "#f5f3ff",
    textColor: "#4c1d95",
    borderColor: "#7c3aed",
  },
  {
    label: "Sin Permanencia",
    text: "SIN PERMANENCIA",
    subtext: "Cancela si no ves resultados",
    bgColor: "#fffbeb",
    textColor: "#92400e",
    borderColor: "#f59e0b",
  },
  {
    label: "Válida 15 Días",
    text: "VÁLIDA 15 DÍAS",
    subtext: "Condiciones de lanzamiento",
    bgColor: "#eff6ff",
    textColor: "#1e3a8a",
    borderColor: "#3b82f6",
  },
];

export function createDefaultSections(): PdfSectionConfig[] {
  return [
    {
      id: "sec-intro",
      type: "intro",
      label: "Resumen Ejecutivo",
      visible: true,
      width: "full",
    },
    {
      id: "sec-trial",
      type: "trial",
      label: "Semana de Prueba",
      visible: true,
      width: "half",
    },
    {
      id: "sec-web",
      type: "webSetup",
      label: "Creación Web Inicial",
      visible: true,
      width: "half",
    },
    {
      id: "sec-plans",
      type: "plans",
      label: "Planes y Tarifas",
      visible: true,
      width: "full",
    },
    {
      id: "sec-deliverables",
      type: "deliverables",
      label: "Entregables del Proyecto",
      visible: false,
      width: "full",
    },
    {
      id: "sec-terms",
      type: "terms",
      label: "Forma de Trabajo y Condiciones",
      visible: true,
      width: "half",
    },
    {
      id: "sec-cta",
      type: "cta",
      label: "Siguiente Paso",
      visible: true,
      width: "half",
    },
  ];
}

export function createInitialProposalPdfConfig(params: {
  clientName: string;
  businessType?: string | null;
  contactName?: string | null;
  proposalTitle?: string;
}): ProposalPdfConfig {
  const sectorLabel = params.businessType?.trim()
    ? `Propuesta personalizada para ${params.clientName} · ${params.businessType}`
    : `Propuesta comercial personalizada para ${params.clientName}`;

  const greetingTarget = params.contactName?.trim()
    ? `Para ${params.contactName.trim()} y el equipo de ${params.clientName}: `
    : `Para el equipo de ${params.clientName}: `;

  return {
    template: "agency",
    primaryColor: "#4c1d95",
    secondaryColor: "#059669",
    fontPreset: "modern-sans",
    logoMode: "monogram",
    logoDataUrl: null,
    monogramText: "YM",
    brandName: "Yoider Murillo · Studio",
    senderName: "Yoider Murillo Salazar",
    senderRole: "Desarrollo Web, Contenido & Automatización",
    senderWebsite: "https://cvyoi.n0v4.es",
    senderEmail: "yodiermurillo@gmail.com",
    senderWhatsapp: "Atención directa por WhatsApp",
    validityText: `Emitida: ${new Date().toLocaleDateString("es-ES")} · Válida 15 días`,
    footerLeft: "Yoider Murillo Salazar · https://cvyoi.n0v4.es",
    footerRight: `Preparado para ${params.clientName}`,
    subtitle: sectorLabel,
    introHeading: "Resumen ejecutivo",
    introBody: `${greetingTarget}este plan combina producción audiovisual (Reels y fotografía profesional) con una landing page rápida para impulsar visitas y consultas directas sin quitarte tiempo operativo.`,
    termsHeading: "Condiciones y garantías",
    termsBody:
      "• Sin permanencias obligatorias ni costes ocultos.\n• Reservas y consultas directas a tu WhatsApp.\n• Aprobación visual de todo el material antes de publicar.",
    ctaHeading: "¿Arrancamos la prueba?",
    ctaBody:
      "Confírmame por WhatsApp el plan que mejor encaja contigo y agendamos la primera jornada de grabación + web demo.",
    sections: createDefaultSections(),
    floatingElements: [],
  };
}

export function mergePdfConfig(
  saved: Partial<ProposalPdfConfig> | null | undefined,
  defaults: ProposalPdfConfig
): ProposalPdfConfig {
  if (!saved || typeof saved !== "object") {
    return defaults;
  }

  const savedSections = Array.isArray(saved.sections)
    ? saved.sections.filter((s) => s && typeof s.id === "string" && typeof s.type === "string")
    : [];
  const mergedSections =
    savedSections.length > 0 ? savedSections : defaults.sections;

  const floatingElements: PdfFloatingElement[] = Array.isArray(
    saved.floatingElements
  )
    ? saved.floatingElements.filter(
        (el) => el && typeof el.id === "string" && typeof el.kind === "string"
      )
    : [];

  return {
    ...defaults,
    ...saved,
    sections: mergedSections,
    floatingElements,
  };
}

export function compressImageFileToDataUrl(
  file: File,
  maxWidth = 640,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result) {
        reject(new Error("Archivo de imagen vacío."));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error("Formato de imagen no válido."));
      img.onload = () => {
        const ratio =
          img.width > maxWidth ? maxWidth / Math.max(1, img.width) : 1;
        const targetW = Math.round(img.width * ratio);
        const targetH = Math.round(img.height * ratio);

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const outType =
          file.type === "image/png" ? "image/png" : "image/jpeg";
        resolve(canvas.toDataURL(outType, quality));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}
