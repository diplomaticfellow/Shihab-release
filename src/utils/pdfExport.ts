import { PDFDocument, rgb, StandardFonts, type RGB } from "pdf-lib";
import type { PDFAnnotation } from "../components/pdfTypes";

function parseHexToRgb(hex: string): RGB {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0]! + clean[0]!, 16);
    const g = parseInt(clean[1]! + clean[1]!, 16);
    const b = parseInt(clean[2]! + clean[2]!, 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return rgb(r / 255, g / 255, b / 255);
    }
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return rgb(r / 255, g / 255, b / 255);
    }
  }
  // Fallback antique gold (#C28D39)
  return rgb(194 / 255, 141 / 255, 57 / 255);
}

/**
 * Standard Helvetica uses WinAnsi encoding; sanitize unsupported glyphs
 * only for the non-browser fallback. Browser exports rasterize text with Amiri.
 */
function toWinAnsiSafe(text: string): string {
  const sanitized = text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?").trim();
  return sanitized || "[Note]";
}

function wrapText(text: string, maxCharsPerLine: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word.slice(0, maxCharsPerLine);
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word.slice(0, maxCharsPerLine);
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 4);
}

async function textBoxPngBytes(
  annotation: Extract<PDFAnnotation, { type: "text" }>,
  width: number,
  boxHeight: number,
  availableHeight: number,
): Promise<{ bytes: Uint8Array; height: number } | null> {
  if (typeof document === "undefined") return null;

  try {
    if (document.fonts?.load) {
      try {
        await document.fonts.load(`${annotation.fontSize ?? 11}px "Amiri"`);
      } catch {
        // Keep going with the browser's Arabic-capable fallback font.
      }
    }

    const scale = 3;
    const padding = 4;
    const requestedFontSize = Math.max(4, Math.min(36, annotation.fontSize ?? 11));
    const hasArabic = /[\u0600-\u06FF]/.test(annotation.text);
    const timestamp = annotation.lectureSeconds !== undefined
      ? `L${annotation.lessonNumber ?? ""} · ${annotation.lectureTimestampFormatted ?? ""}`
      : "";
    const top = padding + (timestamp ? 10 : 0);
    const contentWidth = Math.max(1, width - padding * 2);

    const measureLayout = (fontSize: number) => {
      const measureCanvas = document.createElement("canvas");
      const measureContext = measureCanvas.getContext("2d");
      if (!measureContext) throw new Error("Canvas text measurement is unavailable");
      measureContext.font = `${fontSize}px "Amiri", "Segoe UI", serif`;
      const lines: string[] = [];
      for (const paragraph of annotation.text.split(/\r?\n/)) {
        let line = "";
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
          const candidate = line ? `${line} ${word}` : word;
          if (line && measureContext.measureText(candidate).width > contentWidth) {
            lines.push(line);
            line = "";
          }
          if (measureContext.measureText(word).width <= contentWidth) {
            line = line ? `${line} ${word}` : word;
          } else {
            // Break exceptionally long words instead of letting them overflow the box.
            for (const character of word) {
              const next = line + character;
              if (line && measureContext.measureText(next).width > contentWidth) {
                lines.push(line);
                line = character;
              } else {
                line = next;
              }
            }
          }
        }
        if (line) lines.push(line);
        else if (!paragraph.trim()) lines.push("");
      }
      if (lines.length === 0) lines.push("");
      const lineHeight = fontSize * 1.35;
      return { lines, lineHeight, requiredHeight: top + lines.length * lineHeight + padding };
    };

    // Preserve the chosen type size where possible. Grow the exported box downward
    // to reveal all lines; only reduce type when the remaining page height requires it.
    let fontSize = requestedFontSize;
    let layout = measureLayout(fontSize);
    while (layout.requiredHeight > availableHeight && fontSize > 1.5) {
      fontSize = Math.max(1.5, fontSize - 0.5);
      layout = measureLayout(fontSize);
    }
    if (layout.requiredHeight > availableHeight) {
      throw new Error("This text note is too long to fit on the remaining page. Shorten it or move it higher before exporting.");
    }
    const renderHeight = Math.min(availableHeight, Math.max(boxHeight, layout.requiredHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(width * scale));
    canvas.height = Math.max(1, Math.ceil(renderHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.scale(scale, scale);

    context.fillStyle = "rgba(239,229,210,0.97)";
    context.fillRect(0, 0, width, renderHeight);
    context.strokeStyle = annotation.color;
    context.lineWidth = 1;
    context.strokeRect(0.5, 0.5, Math.max(1, width - 1), Math.max(1, renderHeight - 1));

    if (timestamp) {
      context.font = '7px "Amiri", "Segoe UI", serif';
      context.fillStyle = "#710912";
      context.textAlign = "left";
      context.direction = "ltr";
      context.fillText(timestamp, padding, padding + 1, contentWidth);
    }

    context.font = `${fontSize}px "Amiri", "Segoe UI", serif`;
    context.fillStyle = "#19130F";
    context.direction = hasArabic ? "rtl" : "ltr";
    context.textAlign = hasArabic ? "right" : "left";
    layout.lines.forEach((textLine, index) => {
      context.fillText(
        textLine,
        hasArabic ? width - padding : padding,
        top + (index + 1) * layout.lineHeight - fontSize * 0.2,
        contentWidth,
      );
    });

    const base64 = canvas.toDataURL("image/png").split(",")[1];
    if (!base64) return null;
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return { bytes, height: renderHeight };
  } catch (error) {
    if (error instanceof Error && error.message.includes("too long to fit")) throw error;
    // Canvas is unavailable in non-browser test environments; use the PDF text fallback.
    return null;
  }
}

/**
 * Load raw PDF bytes with pdf-lib and draw highlights, underlines, and page-positioned text boxes
 * using flipped Y-axis coordinates (`pdfY = pageHeight - normY * pageHeight`).
 */
export async function buildAnnotatedPdfBytes(
  originalPdfBytes: ArrayBuffer | Uint8Array,
  annotations: PDFAnnotation[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(originalPdfBytes);
  const pages = pdfDoc.getPages();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const annot of annotations) {
    const page = pages[annot.page - 1];
    if (!page) continue;

    const { width: pageWidth, height: pageHeight } = page.getSize();
    const color = parseHexToRgb(annot.color);

    if (annot.type === "highlight") {
      const pdfX = annot.x * pageWidth;
      const pdfW = Math.max(2, annot.w * pageWidth);
      const pdfH = Math.max(2, annot.h * pageHeight);
      const pdfY = pageHeight - (annot.y + annot.h) * pageHeight;

      page.drawRectangle({
        x: pdfX,
        y: Math.max(0, pdfY),
        width: pdfW,
        height: pdfH,
        color,
        opacity: 0.42,
      });
    } else if (annot.type === "underline") {
      const pdfX1 = annot.x1 * pageWidth;
      const pdfX2 = annot.x2 * pageWidth;
      const pdfY1 = pageHeight - annot.y1 * pageHeight;
      const pdfY2 = pageHeight - annot.y2 * pageHeight;

      page.drawLine({
        start: { x: pdfX1, y: pdfY1 },
        end: { x: pdfX2, y: pdfY2 },
        thickness: 2,
        color,
        opacity: 0.9,
      });
    } else if (annot.type === "text") {
      const boxX = annot.x * pageWidth;
      const boxWidth = Math.max(24, annot.w * pageWidth);
      const boxHeight = Math.max(18, annot.h * pageHeight);
      const boxY = Math.max(0, pageHeight - (annot.y + annot.h) * pageHeight);
      const renderedText = await textBoxPngBytes(
        annot,
        boxWidth,
        boxHeight,
        pageHeight - annot.y * pageHeight,
      );

      if (renderedText) {
        const image = await pdfDoc.embedPng(renderedText.bytes);
        page.drawImage(image, {
          x: boxX,
          y: pageHeight - annot.y * pageHeight - renderedText.height,
          width: boxWidth,
          height: renderedText.height,
        });
      } else {
        // Non-browser fallback used by tests and server-side export paths.
        page.drawRectangle({
          x: boxX,
          y: boxY,
          width: boxWidth,
          height: boxHeight,
          color: rgb(239 / 255, 229 / 255, 210 / 255),
          borderColor: color,
          borderWidth: 1,
          opacity: 0.96,
        });
        const safeText = toWinAnsiSafe(annot.text);
        const lines = wrapText(safeText, Math.max(8, Math.floor(boxWidth / 5))).slice(0, 8);
        const lineHeight = Math.max(8, (annot.fontSize ?? 11) + 2);
        lines.forEach((line, index) => {
          page.drawText(line, {
            x: boxX + 4,
            y: boxY + boxHeight - lineHeight - 3 - index * lineHeight,
            size: Math.max(6, Math.min(12, annot.fontSize ?? 11)),
            font,
            color: rgb(25 / 255, 19 / 255, 15 / 255),
          });
        });
      }
    }
  }

  return pdfDoc.save();
}

/**
 * Fetch `/pdfs/<filename>.pdf`, apply saved annotations via pdf-lib,
 * and trigger a browser download of `annotated-<filename>`.
 */
export async function exportAnnotatedPdf(
  pdfUrl: string,
  filename: string,
  annotations: PDFAnnotation[]
): Promise<void> {
  const response = await fetch(pdfUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch PDF (${response.status}): ${pdfUrl}`);
  }

  const originalBytes = await response.arrayBuffer();
  const annotatedBytes = await buildAnnotatedPdfBytes(originalBytes, annotations);

  const blob = new Blob([new Uint8Array(annotatedBytes)], { type: "application/pdf" });
  const blobUrl = URL.createObjectURL(blob);

  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = filename.startsWith("annotated-") ? filename : `annotated-${filename}`;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  // Allow mobile browsers (Android Chrome / iOS Safari) enough time to read the Blob URL
  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 15000);
}
