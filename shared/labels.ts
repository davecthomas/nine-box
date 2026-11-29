import { boxLeft, boxTop, DOT_R, GRID_H, L, STAGE_W, type Rect } from "./geometry.js";

// Label layout for placed names. Each placement is a dot at its exact spot; its name sits in a label
// beside the dot, moved away when it would cover another name or dot, with a leader line back to the dot.
// Pure and deterministic, so every viewer sees the same layout and the PNG matches the screen.

export type LabelIn = { cx: number; cy: number; w: number; h: number; box: number };

/** Gap between the dot's edge and an adjacent label. */
const NEAR = 3;
/** Extra distance (px) a label may move away from its dot, tried nearest first. */
const STEPS = [0, 8, 18, 30, 44, 60, 80];
/** Directions, east first: a name reads best just right of its dot. */
const DIRS = Array.from({ length: 16 }, (_, k) => (k * Math.PI) / 8);
const PAD = 2;
const HEAD = 40;
const BOUNDS: Rect = { l: L.padL, t: 0, r: STAGE_W, b: GRID_H };

const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
const area = (a: Rect) => (a.r - a.l) * (a.b - a.t);
const boxRect = (i: number): Rect => {
  const l = boxLeft(i % 3), t = boxTop(Math.floor(i / 3));
  return { l, t, r: l + L.boxW, b: t + L.boxH };
};

/** The point on a label nearest its dot: where the leader line meets the label. */
export function leaderEnd(cx: number, cy: number, r: Rect) {
  return { x: Math.min(r.r, Math.max(r.l, cx)), y: Math.min(r.b, Math.max(r.t, cy)) };
}
/** True when the label sits apart from its dot, so a leader line is drawn. */
export function needsLeader(cx: number, cy: number, r: Rect) {
  const e = leaderEnd(cx, cy, r);
  return Math.hypot(e.x - cx, e.y - cy) > DOT_R + NEAR + 2;
}

function segHitsRect(x1: number, y1: number, x2: number, y2: number, r: Rect) {
  // Liang-Barsky clip: does the segment pass through the rect's interior?
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  const edges: [number, number][] = [[-dx, x1 - r.l], [dx, r.r - x1], [-dy, y1 - r.t], [dy, r.b - y1]];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q <= 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 >= t1) return false;
    }
  }
  return t1 - t0 > 0.02;
}

function segsCross(a: number[], b: number[]) {
  const d = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const [p1, p2, p3, p4] = [[a[0], a[1]], [a[2], a[3]], [b[0], b[1]], [b[2], b[3]]];
  return d(p3, p4, p1) * d(p3, p4, p2) < 0 && d(p1, p2, p3) * d(p1, p2, p4) < 0;
}

/** Buckets ids by the grid cells their rects touch, so a candidate is only checked against its neighbors. */
class Cells {
  private cells = new Map<number, Set<number>>();
  private stamp: number[] = [];
  private tick = 0;
  private static readonly SIZE = 64;
  private keys(r: Rect) {
    const S = Cells.SIZE, out: number[] = [];
    for (let x = Math.floor(r.l / S); x <= Math.floor(r.r / S); x++) for (let y = Math.floor(r.t / S); y <= Math.floor(r.b / S); y++) out.push(x * 1000 + y);
    return out;
  }
  add(id: number, r: Rect) {
    for (const k of this.keys(r)) {
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = new Set()));
      c.add(id);
    }
  }
  remove(id: number, r: Rect) {
    for (const k of this.keys(r)) this.cells.get(k)?.delete(id);
  }
  near(r: Rect, visit: (id: number) => void) {
    const t = ++this.tick;
    for (const k of this.keys(r)) {
      const c = this.cells.get(k);
      if (c) for (const id of c) if (this.stamp[id] !== t) {
        this.stamp[id] = t;
        visit(id);
      }
    }
  }
}

const union = (a: Rect, s: number[] | null): Rect =>
  s ? { l: Math.min(a.l, s[0], s[2]), t: Math.min(a.t, s[1], s[3]), r: Math.max(a.r, s[0], s[2]), b: Math.max(a.b, s[1], s[3]) } : a;

/**
 * Places each label (w x h) near its dot (cx, cy), keeping labels off each other and off every dot.
 * Returns each label's rect, in input order. Crowded dots are placed first, then every label is
 * placed again against the rest so early choices don't box in later ones. Where there is no room,
 * a label stays beside its dot and overlaps (the page makes overlapping labels see-through).
 */
export function layoutLabels(items: LabelIn[]): Rect[] {
  const n = items.length;
  const dots: Rect[] = items.map((it) => ({ l: it.cx - DOT_R - 1, t: it.cy - DOT_R - 1, r: it.cx + DOT_R + 1, b: it.cy + DOT_R + 1 }));
  const homes = items.map((it) => boxRect(it.box));
  const heads = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
    const b = boxRect(i);
    return { ...b, b: b.t + HEAD };
  });
  const rects: (Rect | null)[] = new Array(n).fill(null);
  const leaders: (number[] | null)[] = new Array(n).fill(null);
  const footprint: (Rect | null)[] = new Array(n).fill(null);
  const dotCells = new Cells(), labelCells = new Cells();
  dots.forEach((d, i) => dotCells.add(i, d));

  const leaderFor = (it: LabelIn, r: Rect) => {
    if (!needsLeader(it.cx, it.cy, r)) return null;
    const e = leaderEnd(it.cx, it.cy, r);
    return [it.cx, it.cy, e.x, e.y];
  };

  const cost = (i: number, r: Rect, k: number, d: number) => {
    const it = items[i];
    const padded = { l: r.l - PAD, t: r.t - PAD, r: r.r + PAD, b: r.b + PAD };
    const lead = leaderFor(it, r);
    const e = leaderEnd(it.cx, it.cy, r);
    let c = Math.hypot(e.x - it.cx, e.y - it.cy) * 2.5 + d * 0.5 + (k === 0 ? 0 : k === 8 ? 4 : 8);
    c += (area(r) - overlap(r, homes[i])) * 1.2;
    for (const h of heads) c += overlap(r, h) * 0.8;
    const reach = union(padded, lead);
    dotCells.near(reach, (j) => {
      c += overlap(padded, dots[j]) * 6;
      if (j !== i && lead && segHitsRect(lead[0], lead[1], lead[2], lead[3], dots[j])) c += 80;
    });
    labelCells.near(reach, (j) => {
      if (j === i) return;
      const o = rects[j]!;
      c += overlap(padded, o) * 4;
      if (lead && segHitsRect(lead[0], lead[1], lead[2], lead[3], o)) c += 300;
      const ol = leaders[j];
      if (ol) {
        if (segHitsRect(ol[0], ol[1], ol[2], ol[3], r)) c += 300;
        if (lead && segsCross(lead, ol)) c += 120;
      }
    });
    return c;
  };

  const beside = (it: LabelIn): Rect => {
    const x = Math.min(BOUNDS.r - it.w, Math.max(BOUNDS.l, it.cx + DOT_R + NEAR));
    const y = Math.min(BOUNDS.b - it.h, Math.max(BOUNDS.t, it.cy - it.h / 2));
    return { l: x, t: y, r: x + it.w, b: y + it.h };
  };

  const place = (i: number) => {
    const it = items[i];
    if (footprint[i]) labelCells.remove(i, footprint[i]!);
    let best: Rect | null = null, bestCost = Infinity;
    for (const d of STEPS) {
      // Every candidate at this step sits at least this far from the dot, so a good enough fit ends the search.
      if (bestCost <= 2.5 * Math.max(0, 0.6 * d - 6) + d * 0.5) break;
      DIRS.forEach((a, k) => {
        const c = Math.cos(a), s = Math.sin(a);
        let x = it.cx + c * (it.w / 2 + DOT_R + NEAR + d) - it.w / 2;
        let y = it.cy + s * (it.h / 2 + DOT_R + NEAR + d) - it.h / 2;
        x = Math.min(BOUNDS.r - it.w, Math.max(BOUNDS.l, x));
        y = Math.min(BOUNDS.b - it.h, Math.max(BOUNDS.t, y));
        const r = { l: x, t: y, r: x + it.w, b: y + it.h };
        const cc = cost(i, r, k, d);
        if (cc < bestCost - 1e-9) {
          bestCost = cc;
          best = r;
        }
      });
    }
    // No mostly clear spot nearby: stay right beside the dot rather than push into space other names need.
    let crowded = 0;
    labelCells.near(best!, (j) => {
      if (j !== i) crowded += overlap(best!, rects[j]!);
    });
    if (crowded > area(best!) * 0.25) best = beside(it);
    rects[i] = best;
    leaders[i] = leaderFor(it, best!);
    footprint[i] = union({ l: best!.l - PAD, t: best!.t - PAD, r: best!.r + PAD, b: best!.b + PAD }, leaders[i]);
    labelCells.add(i, footprint[i]!);
  };

  // Most crowded first; ties by position so the order never depends on input order.
  const crowd = items.map((a) => items.filter((b) => Math.abs(a.cx - b.cx) < 130 && Math.abs(a.cy - b.cy) < 60).length);
  const order = items.map((_, i) => i).sort((a, b) => crowd[b] - crowd[a] || items[a].cy - items[b].cy || items[a].cx - items[b].cx || a - b);
  for (const i of order) place(i);
  for (let pass = 0; pass < (n > 150 ? 1 : 2); pass++) for (const i of order) place(i);
  return rects as Rect[];
}
