import { describe, expect, it } from "vitest";
import { notesFor, pdfSafe } from "../shared/pdfText.js";

describe("pdfSafe", () => {
  it("keeps Latin-1 and Windows-1252 punctuation", () => {
    expect(pdfSafe("Café “quoted” — it’s… €5")).toBe("Café “quoted” — it’s… €5");
  });
  it("drops accents the font lacks and replaces the rest", () => {
    expect(pdfSafe("Łukasz ı ő")).toBe("Lukasz i o");
    expect(pdfSafe("ok 😀 中")).toBe("ok ? ?");
  });
  it("keeps newlines and expands tabs", () => {
    expect(pdfSafe("a\n\tb")).toBe("a\n    b");
  });
});

describe("notesFor", () => {
  const notes = new Map([
    ["Blake", "Second"],
    ["Avery", "First"],
    ["Casey", "   "],
  ]);
  it("lists people with a note once, by name, with where they sit", () => {
    expect(notesFor(["Blake", "Casey", "Avery", "Blake", "Drew"], notes, (n) => `at ${n}`)).toEqual([
      { name: "Avery", sub: "at Avery", text: "First" },
      { name: "Blake", sub: "at Blake", text: "Second" },
    ]);
  });
});
