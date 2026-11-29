import { useMemo, useRef, useState } from "react";
import { boxesOf, placeLabel, scoresOf } from "../../shared/scores";
import type { AppConfig, Placement } from "../../shared/types";
import { reviewerColors, type ReviewerColor } from "../lib/palette";
import { notesFor } from "../lib/pdf";
import { useNotes, type PlacementStore, type SetStatus } from "../lib/store";
import { CopyTools } from "./CopyTools";
import { Stage } from "./Stage";

type Props = {
  cfg: AppConfig;
  cal: string;
  calLabel: string;
  store: PlacementStore;
  splits: Map<string, Placement[]>;
  /** On a reviewer link: show the managers' calls only, never the other reviewers' input. */
  managersOnly?: boolean;
  setStatus: SetStatus;
};

function Badge({ name, color }: { name: string; color: ReviewerColor }) {
  return (
    <span className="vbadge" style={{ background: color.bg, color: color.ink }} aria-hidden>
      {name[0]}
    </span>
  );
}

/**
 * Final call: each person sits where their dev manager placed them. People whose manager hasn't
 * placed them yet, or who have no manager, are listed beside the grid instead.
 */
export function FinalView({ cfg, cal, calLabel, store, splits, managersOnly, setStatus }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef(1);
  const [mgrFilter, setMgrFilter] = useState("*");
  // Notes go into the PDF only; a reviewer link never shows them.
  const notes = useNotes(cal, setStatus, !managersOnly);

  const colors = useMemo(() => reviewerColors(cfg.reviewers.map((r) => r.name)), [cfg.reviewers]);
  const placementOf = useMemo(() => new Map(store.placements.map((p) => [`${p.reviewer}\u0000${p.employee}`, p])), [store.placements]);

  const managers = cfg.reviewers.filter((r) => r.manager).map((r) => r.name);
  const countFor = (m: string) => cfg.employees.filter((e) => e.manager === m).length;
  const filterOptions: [string, string][] = [
    ["*", `Everyone (${cfg.employees.length})`],
    ...managers.filter((m) => countFor(m)).map((m): [string, string] => [m, `${m} (${countFor(m)})`]),
  ];
  if (countFor("")) filterOptions.push(["", `Unassigned (${countFor("")})`]);
  const activeFilter = filterOptions.some(([v]) => v === mgrFilter) ? mgrFilter : "*";
  const people = cfg.employees.filter((e) => activeFilter === "*" || e.manager === activeFilter);

  const placed: Placement[] = [];
  const waiting: { name: string; manager: string }[] = [];
  const noManager: string[] = [];
  for (const e of people) {
    const p = e.manager ? placementOf.get(`${e.manager}\u0000${e.name}`) : undefined;
    if (p) placed.push(p);
    else if (e.manager) waiting.push(e);
    else noManager.push(e.name);
  }

  const tooltip = (p: Placement) => {
    const others = managersOnly ? [] : store.placements.filter((o) => o.employee === p.employee && o.reviewer !== p.reviewer).map((o) => `${o.reviewer}: ${placeLabel(o)}`);
    const sc = scoresOf(p);
    return (
      `${p.employee}\nFinal call by ${p.reviewer}: ${placeLabel(p)}\nScore ${sc.score} (performance ${sc.perf}, potential ${sc.pot})` +
      (others.length ? `\nOther reviewers: ${others.join(" · ")}` : "")
    );
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="card flex flex-col gap-3 lg:sticky lg:top-3">
        <div className="flex flex-col gap-1.5">
          <label className="label" htmlFor="final-mgr-filter">
            Show people managed by
          </label>
          <select id="final-mgr-filter" className="select font-normal" value={activeFilter} onChange={(e) => setMgrFilter(e.target.value)}>
            {filterOptions.map(([v, label]) => (
              <option key={v || "none"} value={v}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <WaitList title="Waiting on the manager" count={waiting.length}>
          {waiting.length ? (
            waiting.map((e) => (
              <WaitRow key={e.name} name={e.name}>
                <span className="inline-flex items-center gap-1 text-xs whitespace-nowrap text-muted">
                  <Badge name={e.manager} color={colors[e.manager]} />
                  {e.manager}
                </span>
              </WaitRow>
            ))
          ) : (
            <p className="py-2 text-[13px] text-muted">Every manager has placed their people.</p>
          )}
        </WaitList>
        {noManager.length > 0 && (
          <>
            <WaitList title="No manager assigned" count={noManager.length}>
              {noManager.map((n) => (
                <WaitRow key={n} name={n} />
              ))}
            </WaitList>
            <p className="hint">Assign a manager in the Manager column on Compare input.</p>
          </>
        )}
        {splits.size > 0 && (
          <p className="hint flex items-center gap-1.5">
            <span className="size-2 flex-none rounded-full bg-warn-ink" aria-hidden />
            Highlighted names: other reviewers placed them in a different box. Hover to see where.
          </p>
        )}
      </aside>

      <section className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold">
            Final call{" "}
            <span className="font-sans text-xs font-medium text-muted tabular-nums">
              {placed.length} of {people.length} placed by their manager
            </span>
          </h2>
          <CopyTools
            stageRef={stageRef}
            title={`Final call: where each manager placed their people · ${calLabel}`}
            filename={`nine-box-${cal}-final-call.png`}
            colors={colors}
            setStatus={setStatus}
            notes={() => {
              if (managersOnly) return null;
              const by = new Map(placed.map((p) => [p.employee, p]));
              return notesFor(by.keys(), notes.byEmployee, (n) => `${by.get(n)!.reviewer}: ${placeLabel(by.get(n)!)}`);
            }}
          />
        </div>
        <p className="hint">
          Each person sits where their dev manager placed them, marked with the manager's initial.{" "}
          {managersOnly ? "Hover a name for the score." : "Hover a name for the score and the other reviewers' placements."}
        </p>
        <Stage
          stageRef={stageRef}
          scaleRef={scaleRef}
          coordLabel={(b) => `${placed.filter((p) => boxesOf(p).includes(b.id)).length} · ${b.pot} pot / ${b.perf} perf`}
          renderField={(b) =>
            placed
              .filter((p) => p.box === b.id)
              .map((p) => (
                <div
                  key={p.employee}
                  className={`chip placed static${splits.has(p.employee) ? " split" : ""}`}
                  tabIndex={0}
                  data-emp={p.employee}
                  data-voter={p.reviewer}
                  data-box={p.box}
                  data-title={tooltip(p)}
                  aria-label={`${p.employee}, final call by ${p.reviewer}: ${placeLabel(p)}.${splits.has(p.employee) ? " Other reviewers placed them differently." : ""}`}
                  data-x={p.x}
                    data-y={p.y}
                    data-dot={colors[p.reviewer]?.bgVar}
                >
                  <Badge name={p.reviewer} color={colors[p.reviewer]} />
                  {p.employee}
                </div>
              ))
          }
        />
      </section>
    </div>
  );
}

function WaitList({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <h3 className="flex items-baseline justify-between font-display text-base font-semibold">
        {title}
        <span className="font-sans text-xs font-medium text-muted tabular-nums">{count}</span>
      </h3>
      <div className="flex max-h-[60vh] flex-col overflow-y-auto">{children}</div>
    </div>
  );
}

function WaitRow({ name, children }: { name: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-line py-[5px] text-[13px] last:border-b-0">
      <span>{name}</span>
      {children}
    </div>
  );
}
