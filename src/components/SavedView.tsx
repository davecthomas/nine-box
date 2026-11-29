import { useEffect, useState } from "react";
import { idLabel } from "../../shared/dates";
import type { Calibration } from "../../shared/types";

type Props = {
  calibrations: Calibration[] | undefined;
  loading: boolean;
  current: string;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
};

export function SavedView({ calibrations, loading, current, onOpen, onDelete }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);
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
      <p className="hint">Each calibration date keeps its own input. Open one to view its combined grid and input.</p>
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
