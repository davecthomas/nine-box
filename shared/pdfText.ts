// Text for the PDF export: what goes under the grid, made safe for the PDF's built-in font.

export type NoteEntry = { name: string; sub?: string; text: string };

// Letters with no accent-free decomposition, spelled plainly.
const PLAIN: Record<string, string> = { ı: "i", Ł: "L", ł: "l", Đ: "D", đ: "d", Ħ: "H", ħ: "h" };
// Windows-1252 beyond Latin-1: the only characters jsPDF's built-in fonts can show besides Latin-1.
const CP1252 = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/**
 * Makes text safe for the PDF's built-in Helvetica. One character outside Windows-1252 makes jsPDF
 * garble the whole line, so accents it lacks are dropped (ő becomes o, ł becomes l) and anything else becomes "?".
 */
export function pdfSafe(s: string) {
  let out = "";
  for (const ch of s.normalize("NFC")) {
    const c = ch.codePointAt(0)!;
    if (c === 9) out += "    ";
    else if (c === 10 || (c >= 32 && c < 127) || (c >= 160 && c <= 255) || CP1252.has(ch)) out += ch;
    else if (PLAIN[ch]) out += PLAIN[ch];
    else {
      const base = ch.normalize("NFD").replace(/\p{M}/gu, "");
      out += base && [...base].every((b) => b.charCodeAt(0) < 256) ? base : c < 32 ? "" : "?";
    }
  }
  return out;
}

/** Notes for the people on a grid who have one, by name. */
export function notesFor(names: Iterable<string>, notes: Map<string, string>, sub?: (name: string) => string | undefined): NoteEntry[] {
  return [...new Set(names)]
    .filter((n) => notes.get(n)?.trim())
    .sort((a, b) => a.localeCompare(b))
    .map((n) => ({ name: n, sub: sub?.(n), text: notes.get(n)!.trim() }));
}
