import { toPng } from "html-to-image";
import { jsPDF } from "jspdf";

function sanitizeFilename(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 72);
}

/** Captures the live A4 sheet DOM node at 2x DPI (ignoring editor-only chrome) and downloads a real A4 .pdf file. */
export async function downloadProposalPdfDirect(
  sheetNode: HTMLElement,
  filenameBase: string
): Promise<string> {
  const prevTransform = sheetNode.style.transform;
  const prevTransformOrigin = sheetNode.style.transformOrigin;
  sheetNode.style.transform = "none";
  sheetNode.style.transformOrigin = "top left";

  let dataUrl: string;
  let captureWidthPx: number;
  let captureHeightPx: number;
  try {
    captureWidthPx = sheetNode.offsetWidth || 794;
    captureHeightPx = Math.max(sheetNode.scrollHeight, sheetNode.offsetHeight, 1123);

    dataUrl = await toPng(sheetNode, {
      pixelRatio: 2,
      cacheBust: true,
      skipFonts: true,
      fontEmbedCSS: "",
      backgroundColor: "#ffffff",
      width: captureWidthPx,
      height: captureHeightPx,
      filter: (node) => {
        if (
          node instanceof HTMLElement &&
          node.dataset?.pdfEditorOnly === "true"
        ) {
          return false;
        }
        return true;
      },
    });
  } finally {
    sheetNode.style.transform = prevTransform;
    sheetNode.style.transformOrigin = prevTransformOrigin;
  }

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const pageWidthMm = 210;
  const pageHeightMm = 297;
  const renderedHeightMm = (captureHeightPx * pageWidthMm) / captureWidthPx;

  let remainingMm = renderedHeightMm;
  let offsetMm = 0;

  pdf.addImage(dataUrl, "PNG", 0, offsetMm, pageWidthMm, renderedHeightMm, undefined, "FAST");
  remainingMm -= pageHeightMm;

  while (remainingMm > 4) {
    offsetMm -= pageHeightMm;
    pdf.addPage();
    pdf.addImage(
      dataUrl,
      "PNG",
      0,
      offsetMm,
      pageWidthMm,
      renderedHeightMm,
      undefined,
      "FAST"
    );
    remainingMm -= pageHeightMm;
  }

  const safeName = `${sanitizeFilename(filenameBase) || "Propuesta_Chron0v4"}.pdf`;
  pdf.save(safeName);
  return safeName;
}

/** Opens a crisp, selectable-text A4 print window cloned from the active sheet (stripping editor-only handles). */
export function exportProposalPdfVectorPrint(
  sheetNode: HTMLElement,
  documentTitle: string
): boolean {
  const printWin = window.open("", "_blank", "width=940,height=820");
  if (!printWin) {
    return false;
  }

  const clone = sheetNode.cloneNode(true) as HTMLElement;
  clone.style.transform = "none";
  clone.style.margin = "0 auto";
  clone.style.boxShadow = "none";

  clone
    .querySelectorAll('[data-pdf-editor-only="true"]')
    .forEach((el) => el.remove());

  clone.querySelectorAll("[contenteditable]").forEach((el) => {
    el.removeAttribute("contenteditable");
  });

  clone.querySelectorAll("input, textarea").forEach((el) => {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const span = document.createElement("div");
      span.style.cssText = el.style.cssText;
      span.style.whiteSpace = "pre-wrap";
      span.textContent = el.value;
      el.replaceWith(span);
    }
  });

  const safeTitle = documentTitle.replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0; padding: 0; background: #f1f5f9; }
    @media print {
      html, body { background: #ffffff; }
    }
  </style>
</head>
<body>
  ${clone.outerHTML}
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 180);
    };
  </script>
</body>
</html>`;

  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  return true;
}
