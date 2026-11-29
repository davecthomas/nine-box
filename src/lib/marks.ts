import type { BoxId } from "../../shared/boxes";
import { BOX_INDEX, centerInStage, coveredBy, DOT_R, fieldLeft, fieldTop, type Rect } from "../../shared/geometry";
import { layoutLabels, leaderEnd, needsLeader } from "../../shared/labels";

// Each placed name is a dot at its exact spot plus a label (the chip) beside it. Chips carry data-box,
// data-x and data-y (the dot, as field fractions) and optionally data-dot (a color token). After every
// render this lays the labels out, draws the dots and leader lines, and records each label's rect for
// the PNG export. Two svg layers: svg.leaders below the names holds solid leader lines; svg.leaders.over
// above the names holds a dashed copy of each line and every dot. In open space the two lines coincide
// and read as one solid line; where a line passes behind another name only the dashed copy shows, so the
// reader can follow it, and no name ever hides a dot.

const SVG = "http://www.w3.org/2000/svg";
const isOnTop = (c: HTMLElement) => c.getAttribute("aria-pressed") === "true" || c.classList.contains("focus");
const rects = new WeakMap<HTMLElement, Rect>();
const marks = new WeakMap<HTMLElement, SVGElement[]>();
const cache = new WeakMap<HTMLElement, { key: string; out: Rect[] }>();

/** Placed chips on the stage, in drawing order (bottom to top): grid order, then selected and focused chips. */
export function drawOrder(stage: Element): HTMLElement[] {
  const chips = [...stage.querySelectorAll<HTMLElement>(".chip.placed")];
  return chips.filter((c) => !isOnTop(c)).concat(chips.filter(isOnTop));
}

/** A placed chip's dot in stage pixels. */
export function dotOf(c: HTMLElement) {
  return centerInStage(c.dataset.box as BoxId, Number(c.dataset.x), Number(c.dataset.y));
}

/** A placed chip's label rect in stage pixels, as last laid out. */
export function labelOf(c: HTMLElement): Rect {
  const r = rects.get(c);
  if (r) return r;
  const d = dotOf(c);
  return { l: d.x, t: d.y - c.offsetHeight / 2, r: d.x + c.offsetWidth, b: d.y + c.offsetHeight / 2 };
}

export function layoutMarks(stage: HTMLElement | null) {
  if (!stage) return;
  // A dimmed name (Compare, while another person is focused) shows only its faded dot.
  const all = drawOrder(stage);
  const chips = all.filter((c) => !c.classList.contains("dim"));
  const items = chips.map((c) => {
    const d = dotOf(c);
    return { cx: d.x, cy: d.y, w: c.offsetWidth, h: c.offsetHeight, box: BOX_INDEX[c.dataset.box!] };
  });
  // Layout depends only on the dots and label sizes, so a render that changes neither reuses it.
  const key = JSON.stringify(items);
  let hit = cache.get(stage);
  if (!hit || hit.key !== key) {
    hit = { key, out: layoutLabels(items) };
    cache.set(stage, hit);
  }
  const out = hit.out;

  const under = stage.querySelector<SVGSVGElement>("svg.leaders:not(.over)");
  const over = stage.querySelector<SVGSVGElement>("svg.leaders.over");
  under?.replaceChildren();
  over?.replaceChildren();
  const el = <K extends string>(tag: K, attrs: Record<string, string | number>) => {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
  };
  const dotEl = (c: HTMLElement, x: number, y: number) => {
    const dot = el("circle", { cx: x, cy: y, r: DOT_R });
    if (c.dataset.dot) dot.style.fill = `var(${c.dataset.dot})`;
    return dot;
  };
  for (const c of all) if (c.classList.contains("dim")) {
    rects.delete(c);
    marks.delete(c);
    if (!over) continue;
    const d = dotOf(c), g = el("g", { class: "mark dim" });
    g.append(dotEl(c, d.x, d.y));
    over.append(g);
  }
  chips.forEach((c, i) => {
    const r = out[i], it = items[i], bi = it.box;
    rects.set(c, r);
    c.style.left = `${(r.l + r.r) / 2 - fieldLeft(bi % 3)}px`;
    c.style.top = `${(r.t + r.b) / 2 - fieldTop(Math.floor(bi / 3))}px`;
    if (!under || !over) return;
    const cls = `mark${isOnTop(c) ? " hot" : ""}${c.classList.contains("dragging") ? " dragging" : ""}`;
    const lo = el("g", { class: cls }), hi = el("g", { class: cls });
    if (needsLeader(it.cx, it.cy, r)) {
      const e = leaderEnd(it.cx, it.cy, r);
      const seg = { x1: it.cx, y1: it.cy, x2: e.x, y2: e.y };
      lo.append(el("line", seg));
      hi.append(el("line", { ...seg, class: "dash" }));
    }
    hi.append(dotEl(c, it.cx, it.cy));
    under.append(lo);
    over.append(hi);
    marks.set(c, [lo, hi]);
  });

  // Hovering or focusing a name highlights its dot and line.
  if (!stage.dataset.marksHover) {
    stage.dataset.marksHover = "1";
    const hot = (e: Event, on: boolean) => {
      const c = (e.target as Element).closest?.<HTMLElement>(".chip.placed");
      if (c) marks.get(c)?.forEach((g) => g.classList.toggle("hover", on));
    };
    stage.addEventListener("pointerover", (e) => hot(e, true));
    stage.addEventListener("pointerout", (e) => hot(e, false));
    stage.addEventListener("focusin", (e) => hot(e, true));
    stage.addEventListener("focusout", (e) => hot(e, false));
  }

  // Overlaps the layout couldn't avoid: outline the name underneath and make both see-through.
  const covered = coveredBy(out);
  const overlapping = new Set(covered.flatMap((above, i) => (above.length ? [i, ...above] : [])));
  covered.forEach((above, i) => {
    const c = chips[i];
    c.classList.toggle("overlap", overlapping.has(i));
    c.classList.toggle("covered", above.length > 0);
    const base = c.dataset.title ?? "";
    const extra = above.length ? `Partly hidden by ${above.map((j) => chips[j].dataset.emp).join(", ")}` : "";
    c.title = [base, extra].filter(Boolean).join("\n");
  });
}

/** Fades a chip and its dot while it is being dragged. */
export function setDragging(c: HTMLElement, on: boolean) {
  c.classList.toggle("dragging", on);
  marks.get(c)?.forEach((g) => g.classList.toggle("dragging", on));
}
