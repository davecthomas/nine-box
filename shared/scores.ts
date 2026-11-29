import { BOX_BY_ID, type BoxId } from "./boxes.js";
import { BOX_INDEX, BOX_MID, boxLeft, boxTop, DOT_R, fieldLeft, fieldTop, L } from "./geometry.js";

type Placed = { box: BoxId; x?: number; y?: number; also?: BoxId[] };

/** Every box a placement touches, in grid order. */
export const boxesOf = (p: Placed): BoxId[] => [p.box, ...(p.also ?? [])].sort((a, b) => BOX_INDEX[a] - BOX_INDEX[b]);
/** Two placements agree when they touch the same boxes. */
export const placeKey = (p: Placed) => boxesOf(p).join("+");
export const placeLabel = (p: Placed) => boxesOf(p).map((id) => BOX_BY_ID[id].name).join(" / ");

export type Scores = { perf: number; pot: number; score: number };

/**
 * Stretches the outer third on each side so the farthest a dot can reach reads 1 or 100.
 * `g` is 0-100 by box edges; `reach` is how close (same units) the dot gets to either end.
 */
function stretch(g: number, reach: number) {
  const lo = 100 / 3, hi = 200 / 3;
  if (g < lo) return 1 + ((Math.max(g, reach) - reach) / (lo - reach)) * (lo - 1);
  if (g > hi) return hi + ((Math.min(g, 100 - reach) - hi) / (100 - reach - hi)) * (100 - hi);
  return g;
}

/**
 * Scores from 1 to 100 across the whole grid: performance left to right, potential bottom to top.
 * Each box covers a third of each axis (1-33 low, 33-67 moderate, 67-100 high), measured from the
 * placement's dot. The dot stays fully on the grid, so the outer box on each side is stretched to make
 * its farthest spot read 1 or 100.
 * The overall score is the average of the two.
 */
export function scoresOf(p: Placed): Scores {
  const size = { w: DOT_R * 2, h: DOT_R * 2 };
  const i = BOX_INDEX[p.box], r = Math.floor(i / 3), c = i % 3;
  const has = typeof p.x === "number" && typeof p.y === "number";
  const cx = fieldLeft(c) + (has ? p.x! : BOX_MID.x) * L.fieldW;
  const cy = fieldTop(r) + (has ? p.y! : BOX_MID.y) * L.fieldH;
  const u = Math.min(1, Math.max(0, (cx - boxLeft(c)) / L.boxW));
  const w = Math.min(1, Math.max(0, (cy - boxTop(r)) / L.boxH));
  const perf = stretch(((c + u) / 3) * 100, (size.w / 2 / L.boxW / 3) * 100);
  const pot = stretch(((3 - r - w) / 3) * 100, (size.h / 2 / L.boxH / 3) * 100);
  const fit = (n: number) => Math.min(100, Math.max(1, Math.round(n)));
  return { perf: fit(perf), pot: fit(pot), score: fit((perf + pot) / 2) };
}
