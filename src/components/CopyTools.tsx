import { Check, Copy, Download, FileText } from "lucide-react";
import { useState, type RefObject } from "react";
import { gridPdfBlob, inLightTheme, type NoteEntry } from "../lib/pdf";
import { gridPngBlob } from "../lib/png";
import type { ReviewerColor } from "../lib/palette";
import type { SetStatus } from "../lib/store";

type Props = {
  stageRef: RefObject<HTMLDivElement | null>;
  title: string;
  filename: string;
  colors: Record<string, ReviewerColor>;
  setStatus: SetStatus;
  /** The notes printed under the grid in the PDF, or null when this viewer doesn't see notes. */
  notes: () => NoteEntry[] | null;
};

const save = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function CopyTools({ stageRef, title, filename, colors, setStatus, notes }: Props) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const draw = () => {
    if (!stageRef.current) throw new Error("no grid");
    return gridPngBlob(stageRef.current, title, colors);
  };

  const copy = async () => {
    try {
      if (!navigator.clipboard || !window.ClipboardItem) throw new Error("no clipboard");
      // Pass the promise straight in so Safari keeps the click's permission to write.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": draw() })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
      setStatus("Copied the grid as a PNG");
    } catch {
      setStatus("This browser blocked copying the image. Use Download PNG instead.", true);
    }
  };

  const download = async () => {
    try {
      save(await draw(), filename);
    } catch {
      setStatus("Couldn't draw the grid image.", true);
    }
  };

  const pdf = async () => {
    setBusy(true);
    setStatus("Preparing the PDF…");
    try {
      // Light colors whatever the page shows, so the PDF prints well.
      const png = await inLightTheme(draw);
      save(await gridPdfBlob(png, title, notes()), filename.replace(/\.png$/, ".pdf"));
      setStatus("Downloaded the grid as a PDF");
    } catch {
      setStatus("Couldn't make the PDF.", true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" className="btn" onClick={copy} aria-label="Copy grid as PNG">
        {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        {copied ? "Copied" : "Copy PNG"}
      </button>
      <button type="button" className="btn" onClick={download} aria-label="Download grid as PNG">
        <Download className="size-4" aria-hidden />
        Download PNG
      </button>
      <button type="button" className="btn" onClick={pdf} disabled={busy} aria-label="Download grid and notes as PDF">
        <FileText className="size-4" aria-hidden />
        Download PDF
      </button>
    </div>
  );
}
