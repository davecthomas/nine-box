import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { BOX_BY_ID } from "../../shared/boxes";
import { boxesOf, placeKey, placeLabel, scoresOf, type Scores } from "../../shared/scores";
import type { AppConfig, Placement } from "../../shared/types";
import { reviewerColors, type ReviewerColor } from "../lib/palette";
import { notesFor } from "../lib/pdf";
import { useNotes, type PlacementStore, type SetStatus } from "../lib/store";
import { ClearReviewerBox } from "./ClearReviewerBox";
import { CopyTools } from "./CopyTools";
import { NoteBox } from "./NoteBox";
import { MiniGrid, ScoreStrip, VizKey, type Mark } from "./ScoreViz";
import { Stage } from "./Stage";

type Props = {
  cfg: AppConfig;
  cal: string;
  calLabel: string;
  store: PlacementStore;
  splits: Map<string, Placement[]>;
  shownReviewers: Set<string>;
  onToggleReviewer: (name: string) => void;
  currentReviewer: string | null;
  onSetManager: (employee: string, manager: string) => void;
  setStatus: SetStatus;
};

type Sort = "name" | "score" | "spread";

function Badge({ name, color }: { name: string; color: ReviewerColor }) {
  return (
    <span className="vbadge" style={{ background: color.bg, color: color.ink }} aria-hidden>
      {name[0]}
    </span>
  );
}

export function CompareView({ cfg, cal, calLabel, store, splits, shownReviewers, onToggleReviewer, currentReviewer, onSetManager, setStatus }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef(1);
  const [focus, setFocus] = useState<string | null>(null);
  const [mgrFilter, setMgrFilter] = useState("*");
  const [sort, setSort] = useState<Sort>("name");
  const notes = useNotes(cal, setStatus, true);

  const reviewers = cfg.reviewers;
  const managers = reviewers.filter((r) => r.manager).map((r) => r.name);
  const colors = useMemo(() => reviewerColors(reviewers.map((r) => r.name)), [reviewers]);
  const managerOf = useMemo(() => new Map(cfg.employees.map((e) => [e.name, e.manager])), [cfg.employees]);
  const placementOf = useMemo(() => new Map(store.placements.map((p) => [`${p.reviewer}\u0000${p.employee}`, p])), [store.placements]);
  const shown = store.placements.filter((p) => shownReviewers.has(p.reviewer));

  useEffect(() => setFocus(null), [cal]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFocus(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const countFor = (m: string) => cfg.employees.filter((e) => e.manager === m).length;
  const filterOptions: [string, string][] = [
    ["*", `Everyone (${cfg.employees.length})`],
    ...managers.filter((m) => countFor(m)).map((m): [string, string] => [m, `${m} (${countFor(m)})`]),
  ];
  if (countFor("")) filterOptions.push(["", `Unassigned (${countFor("")})`]);
  const activeFilter = filterOptions.some(([v]) => v === mgrFilter) ? mgrFilter : "*";
  const rows = cfg.employees.filter((e) => activeFilter === "*" || e.manager === activeFilter);

  // Per person: each reviewer's placement and scores, the average, and the spread (highest minus lowest score).
  const info = rows.map((emp) => {
    const picks = reviewers.map((r) => placementOf.get(`${r.name}\u0000${emp.name}`) ?? null);
    const marks: (Mark & { p: Placement })[] = picks.flatMap((p) => {
      if (!p) return [];
      const sc = scoresOf(p);
      const final = p.reviewer === emp.manager ? " (final call)" : "";
      return [{ reviewer: p.reviewer, p, sc, tip: `${p.reviewer}${final}: ${placeLabel(p)}. Score ${sc.score}: performance ${sc.perf}, potential ${sc.pot}` }];
    });
    const mean = (k: keyof Scores) => Math.round(marks.reduce((t, m) => t + m.sc[k], 0) / marks.length);
    const avg: Scores | null = marks.length ? { perf: mean("perf"), pot: mean("pot"), score: mean("score") } : null;
    const scores = marks.map((m) => m.sc.score);
    const spread = marks.length > 1 ? Math.max(...scores) - Math.min(...scores) : -1;
    return { emp, picks, marks, avg, spread };
  });
  if (sort === "score") info.sort((a, b) => (b.avg?.score ?? -1) - (a.avg?.score ?? -1) || a.emp.name.localeCompare(b.emp.name));
  else if (sort === "spread") info.sort((a, b) => b.spread - a.spread || a.emp.name.localeCompare(b.emp.name));

  let aligned = 0, splitCount = 0;
  const tableRows = info.map(({ emp, picks, marks, avg, spread }) => {
    const distinct = new Set(marks.map((m) => placeKey(m.p)));
    const split = distinct.size > 1;
    let agree;
    if (marks.length === reviewers.length && distinct.size === 1) {
      agree = <span className="text-xs font-semibold text-hi-ink">Aligned</span>;
      aligned++;
    } else if (split) {
      agree = <span className="text-xs font-semibold text-warn-ink">Split {distinct.size} ways</span>;
      splitCount++;
    } else {
      agree = (
        <span className="text-xs text-muted">
          {marks.length} of {reviewers.length} placed
        </span>
      );
    }
    const missing = reviewers.filter((_, i) => !picks[i]).map((r) => (r.name === emp.manager ? `${r.name} (manager)` : r.name));
    return (
      <Fragment key={emp.name}>
        <tr className={split ? "bg-warn-bg" : undefined}>
          <td>{emp.name}</td>
          <td>
            <select
              className="select px-1.5 py-1 text-[13px] font-normal"
              aria-label={`Dev manager for ${emp.name}`}
              value={emp.manager}
              onChange={(e) => onSetManager(emp.name, e.target.value)}
            >
              <option value="">Unassigned</option>
              {managers.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </td>
          {avg ? (
            <>
              <td>
                <MiniGrid name={emp.name} marks={marks} manager={emp.manager} avg={avg} colors={colors} />
              </td>
              <td>
                <div className="flex items-center gap-2">
                  <ScoreStrip marks={marks} manager={emp.manager} avg={avg} colors={colors} />
                  <div>
                    <div className="min-w-[2ch] text-[15px] font-semibold tabular-nums" title={`Average score. Performance ${avg.perf}, potential ${avg.pot}`}>
                      {avg.score}
                    </div>
                    {spread > 0 && <div className="text-[11px] text-muted tabular-nums">spread {spread}</div>}
                  </div>
                </div>
              </td>
            </>
          ) : (
            <>
              <td className="text-muted">–</td>
              <td className="text-muted">–</td>
            </>
          )}
          <td>{agree}</td>
          <td>
            {/* One line per reviewer who placed the person: initial, score, box (every box, when the name spans a line). */}
            <div className="flex flex-col gap-[3px] text-xs">
              {marks.map((m) => {
                const isMgr = m.reviewer === emp.manager;
                return (
                  <div key={m.reviewer} className="flex items-center gap-1.5 whitespace-nowrap" title={m.tip}>
                    <Badge name={m.reviewer} color={colors[m.reviewer]} />
                    <span className="-ml-1 min-w-[2ch] text-right font-semibold tabular-nums">{m.sc.score}</span>
                    {boxesOf(m.p).map((id, k) => {
                      const b = BOX_BY_ID[id];
                      return (
                        <span key={id} className="inline-flex items-center gap-1.5">
                          {k > 0 && <span className="text-muted" aria-hidden>/</span>}
                          <span className={`pill t-${b.tier} px-[7px] py-px text-[11.5px]${isMgr ? " font-semibold ring-2 ring-fg" : ""}`}>{b.name}</span>
                        </span>
                      );
                    })}
                    {isMgr && <span className="text-[10px] font-bold uppercase tracking-wide">Final call</span>}
                  </div>
                );
              })}
              {missing.length > 0 && <div className="text-[11.5px] whitespace-normal text-muted">Not placed: {missing.join(", ")}</div>}
            </div>
          </td>
        </tr>
        <tr className={`noterow${split ? " bg-warn-bg" : ""}`}>
          <td colSpan={6}>
            {/* Keyed by date, so a date change unmounts the box and saves any unsaved text under the old date. */}
            <NoteBox key={cal} employee={emp.name} saved={notes.byEmployee.get(emp.name) ?? ""} onSave={(text) => notes.save(emp.name, text)} />
          </td>
        </tr>
      </Fragment>
    );
  });

  const done = reviewers.map((r) => `${r.name} ${store.placements.filter((p) => p.reviewer === r.name).length}/${cfg.employees.length}`).join(" · ");
  const shownNames = reviewers.filter((r) => shownReviewers.has(r.name)).map((r) => r.name);

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold">All input on one grid</h2>
          <CopyTools
            stageRef={stageRef}
            title={`All input: ${shownNames.join(", ")} · ${calLabel}`}
            filename={`nine-box-${cal}-all-input.png`}
            colors={colors}
            setStatus={setStatus}
            notes={() =>
              notesFor(shown.map((p) => p.employee), notes.byEmployee, (n) =>
                shown.filter((p) => p.employee === n).map((p) => `${p.reviewer}: ${placeLabel(p)}`).join(" · "),
              )
            }
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show input from">
          {reviewers.map((r) => {
            const on = shownReviewers.has(r.name);
            return (
              <button
                key={r.name}
                type="button"
                aria-pressed={on}
                onClick={() => onToggleReviewer(r.name)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface py-1 pr-2.5 pl-1.5 text-[13px] font-semibold ${on ? "" : "opacity-45"}`}
              >
                <Badge name={r.name} color={colors[r.name]} />
                {r.name}
              </button>
            );
          })}
        </div>
        <p className="hint">
          {focus
            ? `Showing where each reviewer placed ${focus}. Click the name again to show everyone.`
            : "Each person appears once per reviewer: a dot at the exact spot that reviewer chose, with the name beside it. Click a name to show only that person; everyone else fades to a dot."}
        </p>
        <Stage
          stageRef={stageRef}
          scaleRef={scaleRef}
          coordLabel={(b) => `${shown.filter((p) => boxesOf(p).includes(b.id)).length} · ${b.pot} pot / ${b.perf} perf`}
          renderField={(b) =>
            shown
              .filter((p) => p.box === b.id)
              .map((p) => {
                const cls = `chip placed static${splits.has(p.employee) ? " split" : ""}${focus && focus !== p.employee ? " dim" : ""}${focus === p.employee ? " focus" : ""}`;
                const toggle = () => setFocus((f) => (f === p.employee ? null : p.employee));
                return (
                  <div
                    key={`${p.reviewer}|${p.employee}`}
                    className={cls}
                    role="button"
                    tabIndex={0}
                    data-emp={p.employee}
                    data-voter={p.reviewer}
                    data-box={p.box}
                    data-title={`${p.employee}\nPlaced by ${p.reviewer}: ${placeLabel(p)}\nScore ${scoresOf(p).score}\nManager: ${managerOf.get(p.employee) || "Unassigned"}`}
                    aria-label={`${p.employee}, placed by ${p.reviewer} in ${placeLabel(p)}, manager ${managerOf.get(p.employee) || "unassigned"}`}
                    data-x={p.x}
                    data-y={p.y}
                    data-dot={colors[p.reviewer]?.bgVar}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggle();
                      }
                    }}
                  >
                    <Badge name={p.reviewer} color={colors[p.reviewer]} />
                    {p.employee}
                  </div>
                );
              })
          }
        />
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="flex items-baseline justify-between font-display text-base font-semibold">
          Input by person
          <span className="font-sans text-xs font-medium text-muted tabular-nums">
            {splitCount} split · {aligned} aligned
          </span>
        </h2>
        <p className="hint">Placed so far: {done}</p>
        <p className="hint">
          Scores: performance and potential each run 1–100 across the grid, with the box lines at 33 and 67. A reviewer's score is the average of the two. The big
          number is everyone's average; spread is the gap between the highest and lowest score. Hover a dot for details.
        </p>
        <p className="hint flex items-center gap-1.5">
          <span className="size-2 flex-none rounded-full bg-warn-ink" aria-hidden />
          Highlighted rows: reviewers placed the person differently. The dev manager's placement is the final call; change a manager in the Manager column.
        </p>
        <p className="hint">Calibration notes sit under each person and belong to this calibration date. They save as you type, and everyone signed in sees them.</p>
        <VizKey reviewers={reviewers.map((r) => r.name)} colors={colors} />
        <div className="flex flex-wrap items-end gap-6">
          <div className="flex flex-col gap-1.5">
            <label className="label" htmlFor="mgr-filter">
              Show people managed by
            </label>
            <select id="mgr-filter" className="select font-normal" value={activeFilter} onChange={(e) => setMgrFilter(e.target.value)}>
              {filterOptions.map(([v, label]) => (
                <option key={v || "none"} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="label" htmlFor="compare-sort">
              Sort by
            </label>
            <select id="compare-sort" className="select font-normal" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="name">Name</option>
              <option value="score">Average score, highest first</option>
              <option value="spread">Disagreement, widest first</option>
            </select>
          </div>
          <div className="w-full max-w-xs">
            <ClearReviewerBox
              reviewers={reviewers}
              initial={currentReviewer ?? reviewers[0].name}
              countFor={(r) => store.placements.filter((p) => p.reviewer === r).length}
              onClear={store.clearReviewer}
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] border-collapse text-[13px] [&_td]:border-b [&_td]:border-line [&_td]:px-[7px] [&_td]:py-2 [&_td]:align-middle [&_td]:whitespace-nowrap">
            <thead>
              <tr className="text-left [&_th]:border-b [&_th]:border-line [&_th]:px-[7px] [&_th]:py-2 [&_th]:label">
                <th>Name</th>
                <th>Manager</th>
                <th>On the grid</th>
                <th>Score (1–100)</th>
                <th>Agreement</th>
                <th>Reviewers</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.length ? (
                tableRows
              ) : (
                <tr>
                  <td colSpan={6} className="text-muted">
                    Nobody matches this manager.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
