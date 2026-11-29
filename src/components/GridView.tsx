import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { BOX_MID, centerInStage, round4, spotAt, type Spot } from "../../shared/geometry";
import { boxesOf, placeLabel, scoresOf } from "../../shared/scores";
import type { AppConfig, Placement } from "../../shared/types";
import { dotOf, setDragging } from "../lib/marks";
import { reviewerColors } from "../lib/palette";
import { notesFor } from "../lib/pdf";
import { useNotes, type PlacementStore, type SetStatus } from "../lib/store";
import { ClearReviewerBox } from "./ClearReviewerBox";
import { CopyTools } from "./CopyTools";
import { Stage } from "./Stage";

type Split = Map<string, Placement[]>;

type Props = {
  cfg: AppConfig;
  reviewer: string;
  calLabel: string;
  cal: string;
  store: PlacementStore;
  splits: Split;
  /** A reviewer link: the clear box only offers this reviewer's own placements. */
  onlyOwn?: boolean;
  setStatus: SetStatus;
};

const inRect = (r: DOMRect, x: number, y: number) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

export function GridView({ cfg, reviewer, calLabel, cal, store, splits, onlyOwn, setStatus }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef(1);
  const rosterRef = useRef<HTMLElement>(null);
  const suppressClick = useRef(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  // Notes go into the PDF only; a reviewer link never shows them.
  const notes = useNotes(cal, setStatus, !onlyOwn);

  const managerOf = useMemo(() => new Map(cfg.employees.map((e) => [e.name, e.manager])), [cfg.employees]);
  const mine = useMemo(() => store.placements.filter((p) => p.reviewer === reviewer), [store.placements, reviewer]);
  const mineByEmp = useMemo(() => new Map(mine.map((p) => [p.employee, p])), [mine]);
  const unplaced = cfg.employees.filter((e) => !mineByEmp.has(e.name)).map((e) => e.name);
  const shown = unplaced.filter((e) => e.toLowerCase().includes(filter.toLowerCase()));
  const colors = useMemo(() => reviewerColors(cfg.reviewers.map((r) => r.name)), [cfg.reviewers]);
  const touching = (box: string) => mine.filter((p) => boxesOf(p).includes(box as Placement["box"])).length;

  useEffect(() => setSelected(null), [reviewer, cal]);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setSelected(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tooltip = (emp: string) => {
    const lines = [`Manager: ${managerOf.get(emp) || "Unassigned"}`];
    const p = mineByEmp.get(emp);
    if (p) {
      const s = scoresOf(p);
      lines.unshift(`Score ${s.score} (performance ${s.perf}, potential ${s.pot})`);
    }
    const sp = splits.get(emp);
    if (sp) lines.push(sp.map((x) => `${x.reviewer}: ${placeLabel(x)}`).join(" · "));
    return lines.join("\n");
  };
  const chipClass = (emp: string, placed: boolean) => `chip${splits.has(emp) ? " split" : ""}${placed ? " placed" : ""}`;

  const place = (emp: string, spot: Spot) => {
    setSelected(null);
    store.place(reviewer, emp, spot);
  };
  const unplace = (emp: string) => {
    setSelected(null);
    if (mineByEmp.has(emp)) store.unplace(reviewer, emp);
  };

  const spotFromClient = (cx: number, cy: number) => {
    const stage = stageRef.current;
    if (!stage) return null;
    const r = stage.getBoundingClientRect();
    const s = scaleRef.current;
    return spotAt((cx - r.left) / s, (cy - r.top) / s);
  };

  // A floating dot with the name beside it, positioned by its dot.
  const makeGhost = (emp: string) => {
    const g = document.createElement("div");
    g.className = "markghost";
    const dot = document.createElement("span");
    dot.className = "gdot";
    const chip = document.createElement("div");
    chip.className = `chip${splits.has(emp) ? " split" : ""}`;
    chip.textContent = emp;
    g.append(dot, chip);
    document.body.append(g);
    return g;
  };

  const tapPlace = (emp: string, clientX: number, clientY: number) => {
    const spot = spotFromClient(clientX, clientY);
    if (spot) place(emp, spot);
  };

  // Pointer drag with a floating dot and name. The dot is where the name lands: dragging a placed name
  // moves its dot by the same amount, and a name from the list brings its dot to the pointer.
  // Drop on the grid places it; drop on the list clears it.
  const startDrag = (e: ReactPointerEvent<HTMLElement>, emp: string, placed: boolean) => {
    if (e.button !== 0) return;
    if (!placed && e.pointerType === "touch") return; // the list scrolls on touch; tap a name, then a spot
    const chip = e.currentTarget;
    let offX = 0, offY = 0;
    const stage = stageRef.current;
    if (placed && stage) {
      const sr = stage.getBoundingClientRect(), s = scaleRef.current, d = dotOf(chip);
      offX = sr.left + d.x * s - e.clientX;
      offY = sr.top + d.y * s - e.clientY;
    }
    const d = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, ghost: null as HTMLElement | null };
    const overStage = (x: number, y: number) => !!stageRef.current && inRect(stageRef.current.getBoundingClientRect(), x, y);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== d.pointerId) return;
      if (!d.ghost) {
        if (Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) < 4) return;
        d.ghost = makeGhost(emp);
        setDragging(chip, true);
      }
      ev.preventDefault();
      const x = ev.clientX + offX, y = ev.clientY + offY;
      d.ghost.style.transform = `scale(${overStage(x, y) ? scaleRef.current : 1})`;
      d.ghost.style.left = `${x}px`;
      d.ghost.style.top = `${y}px`;
      const roster = rosterRef.current;
      roster?.classList.toggle("drop", placed && inRect(roster.getBoundingClientRect(), ev.clientX, ev.clientY));
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      d.ghost?.remove();
      setDragging(chip, false);
      rosterRef.current?.classList.remove("drop");
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== d.pointerId) return;
      end();
      if (!d.ghost) return; // a plain click; the click handler selects
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const roster = rosterRef.current;
      if (roster && inRect(roster.getBoundingClientRect(), ev.clientX, ev.clientY)) {
        if (placed) unplace(emp);
        return;
      }
      const spot = spotFromClient(ev.clientX + offX, ev.clientY + offY);
      if (spot) place(emp, spot);
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
  };

  const toggleSelect = (emp: string) => setSelected((s) => (s === emp ? null : emp));

  const onChipKey = (e: KeyboardEvent<HTMLDivElement>, emp: string, p?: Placement) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      toggleSelect(emp);
      return;
    }
    if (p && e.key.startsWith("Arrow")) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      // Nudging moves the dot, and can carry it over a title or onto a box line, just like dragging.
      const c = centerInStage(p.box, p.x, p.y);
      const spot = spotAt(c.x + dx, c.y + dy);
      if (spot) store.nudge(p, spot);
    }
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside ref={rosterRef} className="roster card flex flex-col gap-3 lg:sticky lg:top-3">
        <ClearReviewerBox
          reviewers={onlyOwn ? cfg.reviewers.filter((r) => r.name === reviewer) : cfg.reviewers}
          initial={reviewer}
          countFor={(r) => store.placements.filter((p) => p.reviewer === r).length}
          onClear={store.clearReviewer}
        />
        <hr className="border-line" />
        <h2 className="flex items-baseline justify-between font-display text-base font-semibold">
          Not yet placed
          <span className="font-sans text-xs font-medium text-muted tabular-nums">
            {unplaced.length} of {cfg.employees.length}
          </span>
        </h2>
        <input
          type="search"
          placeholder="Find a name"
          aria-label="Find a name"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-full rounded-lg border border-line bg-bg px-2.5 py-2"
        />
        <p className="hint">
          {selected
            ? `Selected: ${selected}. Click the exact spot on the grid to place them.`
            : "Drag a name to the exact spot on the grid, or click a name and then a spot. Drop it on the line between boxes to place it across both. Drag a name back here to clear it."}
        </p>
        <p className="hint">
          The dot marks the exact spot. The name sits beside it, or moves aside with a line back to the dot so names don't cover each other.
        </p>
        <p className="hint">Arrow keys nudge a focused name's dot by 1px. Hold Shift for 10px.</p>
        <p className="hint flex items-center gap-1.5">
          <span className="size-2.5 flex-none rounded-[3px] border-2 border-covered" aria-hidden />A violet outline means another name partly covers it.
        </p>
        {splits.size > 0 && (
          <p className="hint flex items-center gap-1.5">
            <span className="size-2 flex-none rounded-full bg-warn-ink" aria-hidden />
            Highlighted names sit in different boxes across reviewers. Hover to see each placement.
          </p>
        )}
        <div className="flex max-h-[56vh] flex-col gap-1 overflow-y-auto p-1 max-lg:max-h-56">
          {!unplaced.length && <p className="py-2 text-[13px] text-muted">Everyone is placed. Drag a name back here to clear it.</p>}
          {unplaced.length > 0 && !shown.length && <p className="py-2 text-[13px] text-muted">No unplaced names match.</p>}
          {shown.map((emp) => (
            <div
              key={emp}
              className={`${chipClass(emp, false)} w-full`}
              role="button"
              tabIndex={0}
              aria-pressed={selected === emp}
              title={tooltip(emp)}
              onPointerDown={(e) => startDrag(e, emp, false)}
              onClick={(e) => {
                e.stopPropagation();
                if (!suppressClick.current) toggleSelect(emp);
              }}
              onKeyDown={(e) => onChipKey(e, emp)}
            >
              {emp}
            </div>
          ))}
        </div>
      </aside>

      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold">{reviewer}'s grid</h2>
          <CopyTools
            stageRef={stageRef}
            title={`${reviewer}'s nine-box grid · ${calLabel}`}
            filename={`nine-box-${cal}-${reviewer.toLowerCase()}.png`}
            colors={colors}
            setStatus={setStatus}
            notes={() => (onlyOwn ? null : notesFor(mineByEmp.keys(), notes.byEmployee, (n) => placeLabel(mineByEmp.get(n)!)))}
          />
        </div>
        <Stage
          stageRef={stageRef}
          scaleRef={scaleRef}
          targeting={!!selected}
          coordLabel={(b) => `${touching(b.id)} · ${b.pot} pot / ${b.perf} perf`}
          boxLabel={(b) => `${b.name}: ${b.pot.toLowerCase()} potential, ${b.perf.toLowerCase()} performance, ${touching(b.id)} placed`}
          onBoxClick={(_, e) => {
            if (selected && !suppressClick.current) tapPlace(selected, e.clientX, e.clientY);
          }}
          onBoxKeyDown={(b, e) => {
            if (e.target === e.currentTarget && selected && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              place(selected, { box: b.id, x: round4(BOX_MID.x), y: round4(BOX_MID.y), also: [] });
            }
          }}
          renderField={(b) =>
            mine
              .filter((p) => p.box === b.id)
              .map((p) => (
                <div
                  key={p.employee}
                  className={chipClass(p.employee, true)}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selected === p.employee}
                  data-emp={p.employee}
                  data-box={p.box}
                  data-x={p.x}
                  data-y={p.y}
                  data-title={tooltip(p.employee)}
                  onPointerDown={(e) => startDrag(e, p.employee, true)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!suppressClick.current) toggleSelect(p.employee);
                  }}
                  onKeyDown={(e) => onChipKey(e, p.employee, p)}
                >
                  {p.employee}
                </div>
              ))
          }
        />
      </div>
    </div>
  );
}
