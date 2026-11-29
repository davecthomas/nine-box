import { BOXES, type BoxId } from "./boxes.js";

// Fixed stage geometry in logical pixels. The stage is scaled as a whole, so stored
// positions (fractions of a box's field) render identically at every screen size.
// A placement is a dot, stored relative to its box's field. The dot may sit anywhere in its box,
// over the title included, or on the line between boxes (fractions then fall outside 0-1).
export const L = { padL: 32, boxW: 300, boxH: 280, gap: 8, bottom: 44, fieldX: 10, fieldY: 40, fieldW: 280, fieldH: 230 } as const;
export const GRID_H = 3 * L.boxH + 2 * L.gap;
export const STAGE_W = L.padL + 3 * L.boxW + 2 * L.gap;
export const STAGE_H = GRID_H + L.bottom;
export const boxLeft = (c: number) => L.padL + c * (L.boxW + L.gap);
export const boxTop = (r: number) => r * (L.boxH + L.gap);
/** +1 for the box's 1px border: the field sits inside it. */
export const fieldLeft = (c: number) => boxLeft(c) + 1 + L.fieldX;
export const fieldTop = (r: number) => boxTop(r) + 1 + L.fieldY;

export const BOX_INDEX: Record<string, number> = Object.fromEntries(BOXES.map((b, i) => [b.id, i]));
/** The middle of a whole box (title included), in field fractions. */
export const BOX_MID = { x: (L.boxW / 2 - 1 - L.fieldX) / L.fieldW, y: (L.boxH / 2 - 1 - L.fieldY) / L.fieldH };
/** Radius of the dot that marks a placement's exact spot. */
export const DOT_R = 5;
/** A dot this close (px) to a box counts as sitting on the line, so it is in that box too. */
export const LINE_ZONE = 14;
/** Stored fractions stay within this range; anything outside it can't come from a drop on the grid. */
export const POS_MIN = -0.5;
export const POS_MAX = 1.5;

export const round4 = (n: number) => Math.round(n * 10000) / 10000;
export const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export type Spot = { box: BoxId; x: number; y: number; also: BoxId[] };

/**
 * Stage-space dot -> where it lands, or null when well off the grid. The dot is kept on the grid.
 * Its box is the one under it; `also` lists the other boxes whose edge is within LINE_ZONE, nearest first,
 * so a dot dropped on a line between boxes counts in both.
 */
export function spotAt(cx: number, cy: number): Spot | null {
  if (cx < L.padL - 24 || cx > STAGE_W + 24 || cy < -24 || cy > GRID_H + 24) return null;
  cx = Math.min(STAGE_W - DOT_R, Math.max(L.padL + DOT_R, cx));
  cy = Math.min(GRID_H - DOT_R, Math.max(DOT_R, cy));
  const col = clampInt(Math.floor((cx - L.padL + L.gap / 2) / (L.boxW + L.gap)), 0, 2);
  const row = clampInt(Math.floor((cy + L.gap / 2) / (L.boxH + L.gap)), 0, 2);
  const i = row * 3 + col;
  const also: { id: BoxId; d: number }[] = [];
  BOXES.forEach((b, j) => {
    if (j === i) return;
    const bl = boxLeft(j % 3), bt = boxTop(Math.floor(j / 3));
    const d = Math.max(bl - cx, cx - (bl + L.boxW), bt - cy, cy - (bt + L.boxH), 0);
    if (d <= LINE_ZONE) also.push({ id: b.id, d });
  });
  return {
    box: BOXES[i].id,
    x: round4((cx - fieldLeft(col)) / L.fieldW),
    y: round4((cy - fieldTop(row)) / L.fieldH),
    also: also.sort((a, b) => a.d - b.d || BOX_INDEX[a.id] - BOX_INDEX[b.id]).map((o) => o.id),
  };
}

/** A placement's center in stage pixels. */
export function centerInStage(box: BoxId, x: number, y: number) {
  const i = BOX_INDEX[box];
  return { x: fieldLeft(i % 3) + x * L.fieldW, y: fieldTop(Math.floor(i / 3)) + y * L.fieldH };
}

export type Rect = { l: number; t: number; r: number; b: number };

/** For rects in drawing order (bottom first), the indexes of later rects overlapping each one. */
export function coveredBy(rects: Rect[]): number[][] {
  return rects.map((a, i) => {
    const above: number[] = [];
    for (let j = i + 1; j < rects.length; j++) {
      const o = rects[j];
      if (a.l < o.r && o.l < a.r && a.t < o.b && o.t < a.b) above.push(j);
    }
    return above;
  });
}
