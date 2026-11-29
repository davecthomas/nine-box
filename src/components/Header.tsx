import { daysInMonth, idParts, MONTHS, calibrationId } from "../../shared/dates";
import { reviewerColors } from "../lib/palette";
import type { Reviewer } from "../../shared/types";

type Props = {
  cal: string;
  onCal: (id: string) => void;
  reviewers: Reviewer[];
  reviewer: string | null;
  onReviewer: (name: string) => void;
  /** A reviewer link: show the name, with no way to switch. */
  locked?: boolean;
};

export function Header({ cal, onCal, reviewers, reviewer, onReviewer, locked }: Props) {
  const colors = reviewerColors(reviewers.map((r) => r.name));
  const [y, m, d] = idParts(cal);
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 6 }, (_, i) => thisYear - 3 + i);
  if (!years.includes(y)) years.push(y);
  years.sort((a, b) => a - b);

  return (
    <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
      <div className="flex flex-col gap-1.5">
        <span className="label">Calibration date</span>
        <div className="flex flex-wrap gap-1.5">
          <select className="select" aria-label="Month" value={m} onChange={(e) => onCal(calibrationId(y, Number(e.target.value), d))}>
            {MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
          <select className="select" aria-label="Day" value={d} onChange={(e) => onCal(calibrationId(y, m, Number(e.target.value)))}>
            {Array.from({ length: daysInMonth(y, m) }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
          <select className="select" aria-label="Year" value={y} onChange={(e) => onCal(calibrationId(Number(e.target.value), m, d))}>
            {years.map((yy) => (
              <option key={yy} value={yy}>
                {yy}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="label" id="reviewer-label">
          Your name
        </span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="reviewer-label">
          {reviewers.filter((r) => !locked || r.name === reviewer).map((r) => {
            const on = r.name === reviewer;
            if (locked)
              return (
                <span key={r.name} className="inline-flex items-center gap-2 rounded-full border border-accent bg-accent px-3.5 py-1.5 font-semibold text-surface">
                  <span className="size-2.5 rounded-full ring-2 ring-surface" style={{ background: colors[r.name].bg }} aria-hidden />
                  {r.name}
                </span>
              );
            return (
              <button
                key={r.name}
                type="button"
                aria-pressed={on}
                onClick={() => onReviewer(r.name)}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 font-semibold transition-colors ${
                  on ? "border-accent bg-accent text-surface" : "border-line bg-surface text-fg hover:border-accent"
                }`}
              >
                <span className="size-2.5 rounded-full ring-2 ring-surface" style={{ background: colors[r.name].bg }} aria-hidden />
                {r.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
