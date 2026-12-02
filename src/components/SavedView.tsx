import { useEffect, useState } from "react";
import { idLabel } from "../../shared/dates";
import { calibrationLinkUrl, type LinkTab } from "../../shared/links";
import type { Calibration } from "../../shared/types";
import type { SetStatus } from "../lib/store";

const LINKS: [LinkTab, string][] = [
  ["compare", "Compare input"],
  ["final", "Final call"],
];

type Props = {
  calibrations: Calibration[] | undefined;
  loading: boolean;
  current: string;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  setStatus: SetStatus;
};

export function SavedView({ calibrations, loading, current, onOpen, onDelete, setStatus }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  // Copies a link; where the browser blocks the clipboard, shows it in the status line instead.
  const copy = async (key: string, url: string, what: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1600);
      setStatus(`Copied ${what}`);
    } catch {
      setStatus(`This browser blocked copying. ${what}: ${url}`, true);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setConfirming(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const list = calibrations ?? [];

  return (
    <section className="card flex flex-col gap-3">
      <h2 className="flex items-baseline justify-between font-display text-base font-semibold">
        Saved calibrations
        <span className="font-sans text-xs font-medium text-muted tabular-nums">{list.length}</span>
      </h2>
      <p className="hint">
        Each calibration date keeps its own input. Open one to view its combined grid and input. Copy a link to send someone straight to a date's Compare input or
        Final call.
      </p>
      {loading && !calibrations ? (
        <p className="text-[13px] text-muted">Loading…</p>
      ) : !list.length ? (
        <p className="text-[13px] text-muted">No saved calibrations yet. Placements save to the date in the title.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px] [&_td]:border-b [&_td]:border-line [&_td]:px-2.5 [&_td]:py-2 [&_td]:whitespace-nowrap">
            <thead>
              <tr className="text-left [&_th]:border-b [&_th]:border-line [&_th]:px-2.5 [&_th]:py-2 [&_th]:label">
                <th>Calibration date</th>
                <th>Placements</th>
                <th>View</th>
                <th>Copy link</th>
                <th>Delete</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => {
                const label = idLabel(c.id);
                return (
                  <tr key={c.id}>
                    <td className="font-semibold">{label}</td>
                    <td className="tabular-nums">{c.placements}</td>
                    <td>
                      {c.id === current ? (
                        <span className="text-xs font-semibold text-hi-ink">Viewing now</span>
                      ) : (
                        <button type="button" className="btn btn-sm" aria-label={`Open ${label}`} onClick={() => onOpen(c.id)}>
                          Open
                        </button>
                      )}
                    </td>
                    <td>
                      <span className="inline-flex gap-1.5">
                        {LINKS.map(([tab, name]) => {
                          const key = `${c.id}-${tab}`;
                          const url = calibrationLinkUrl(location.origin, c.id, tab);
                          const what = `the ${name} link for ${label}`;
                          return (
                            <button key={tab} type="button" className="btn btn-sm" title={url} aria-label={`Copy ${what}`} onClick={() => copy(key, url, what)}>
                              {copied === key ? "Copied" : name}
                            </button>
                          );
                        })}
                      </span>
                    </td>
                    <td>
                      {confirming === c.id ? (
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          Delete {label} and all its input?
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => {
                              setConfirming(null);
                              onDelete(c.id);
                            }}
                          >
                            Delete
                          </button>
                          <button type="button" className="btn btn-sm" onClick={() => setConfirming(null)}>
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button type="button" className="btn btn-sm" aria-label={`Delete the ${label} calibration`} onClick={() => setConfirming(c.id)}>
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
