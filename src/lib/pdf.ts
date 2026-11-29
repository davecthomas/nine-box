// PDF export: the grid image on the first page, then the calibration notes for the people on it.
// jsPDF is loaded on first use so it stays out of the main bundle.

import { pdfSafe, type NoteEntry } from "../../shared/pdfText";

export { notesFor, type NoteEntry } from "../../shared/pdfText";

/** Draws the light-theme grid PNG while the page itself stays in whatever theme it shows. */
export function inLightTheme<T>(draw: () => T): T {
  const root = document.documentElement, prev = root.getAttribute("data-theme");
  root.setAttribute("data-theme", "light");
  try {
    return draw();
  } finally {
    if (prev === null) root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", prev);
  }
}

/**
 * Letter portrait: the grid across the top of page 1, then "Calibration notes" with each person's
 * name, where they sit, and their note, flowing onto more pages as needed. notes is null when the
 * viewer can't see notes (a reviewer link); the PDF then holds the grid alone.
 */
export async function gridPdfBlob(png: Blob, title: string, notes: NoteEntry[] | null): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter", orientation: "portrait", compress: true });
  doc.setProperties({ title: pdfSafe(title) });
  const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
  const M = 40, W = PW - M * 2, BOTTOM = PH - M - 14;

  const bytes = new Uint8Array(await png.arrayBuffer());
  const { width, height } = doc.getImageProperties(bytes);
  let iw = W, ih = (W * height) / width;
  if (ih > PH * 0.62) {
    ih = PH * 0.62;
    iw = (ih * width) / height;
  }
  doc.addImage(bytes, "PNG", M + (W - iw) / 2, M, iw, ih, undefined, "FAST");
  let y = M + ih + 26;

  const INK: [number, number, number] = [26, 31, 41], MUTED: [number, number, number] = [96, 104, 120];
  const newPage = () => {
    doc.addPage();
    y = M;
  };
  if (notes) {
    doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(...INK);
    doc.text("Calibration notes", M, y);
    y += 20;
    if (!notes.length) {
      doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...MUTED);
      doc.text("No one on this grid has notes for this calibration date.", M, y);
    }
    for (const n of notes) {
      doc.setFont("helvetica", "normal").setFontSize(10);
      const lines: string[] = doc.splitTextToSize(pdfSafe(n.text), W);
      const name = pdfSafe(n.name), sub = n.sub ? pdfSafe(n.sub) : "";
      doc.setFont("helvetica", "bold").setFontSize(11);
      const nameW = doc.getTextWidth(name);
      doc.setFont("helvetica", "normal").setFontSize(9);
      // Where they sit goes beside the name when it fits, else wrapped on its own lines below it.
      const beside = !sub || nameW + 8 + doc.getTextWidth(sub) <= W;
      const subLines: string[] = beside ? [] : doc.splitTextToSize(sub, W);
      // Keep a name with at least the first two lines of its note.
      if (y + 16 + subLines.length * 12 + Math.min(lines.length, 2) * 13 > BOTTOM) newPage();
      doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...INK);
      doc.text(name, M, y);
      doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...MUTED);
      if (sub && beside) doc.text(sub, M + nameW + 8, y);
      for (const ln of subLines) {
        y += 12;
        doc.text(ln, M, y);
      }
      y += 15;
      doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...INK);
      for (const ln of lines) {
        if (y > BOTTOM) newPage();
        doc.text(ln, M, y);
        y += 13;
      }
      y += 10;
    }
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTED);
    doc.text(pdfSafe(title), M, PH - M + 6);
    if (pages > 1) doc.text(`${i} / ${pages}`, PW - M, PH - M + 6, { align: "right" });
  }
  return doc.output("blob");
}
