import { useEffect, useId, useState } from "react";
import type { Reviewer } from "../../shared/types";

type Props = {
  reviewers: Reviewer[];
  initial: string;
  countFor: (reviewer: string) => number;
  onClear: (reviewer: string) => void;
};

export function ClearReviewerBox({ reviewers, initial, countFor, onClear }: Props) {
  const id = useId();
  const [pick, setPick] = useState(initial);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    setPick(initial);
    setConfirming(false);
  }, [initial]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setConfirming(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const n = countFor(pick);

  return (
    <div className="flex flex-col gap-1.5">
      <label className="label" htmlFor={id}>
        Clear a reviewer's placements
      </label>
      <select
        id={id}
        className="select w-full font-normal"
        value={pick}
        onChange={(e) => {
          setPick(e.target.value);
          setConfirming(false);
        }}
      >
        {reviewers.map((r) => {
          const c = countFor(r.name);
          return (
            <option key={r.name} value={r.name}>
              {r.name} ({c} {c === 1 ? "placement" : "placements"})
            </option>
          );
        })}
      </select>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {confirming && n > 0 ? (
          <>
            <span>
              Clear all {n} of {pick}'s placements?
            </span>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => {
                setConfirming(false);
                onClear(pick);
              }}
            >
              Clear
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-sm" disabled={!n} onClick={() => setConfirming(true)} aria-label={`Clear all of ${pick}'s placements`}>
            Clear placements
          </button>
        )}
      </div>
      <p className="hint">Removes every placement that reviewer has made on this date.</p>
    </div>
  );
}
