import type { ReactNode } from "react";
import { BOXES } from "../../shared/boxes";
import type { Scores } from "../../shared/scores";
import type { ReviewerColor } from "../lib/palette";

// Small charts for the Compare table. Each reviewer is a colored dot carrying their initial, so the
// charts never rely on color alone; the dev manager's final call gets a ring.

export type Mark = { reviewer: string; sc: Scores; tip: string };

const DOT_R = 7;
const MINI = 96;
const clampDot = (v: number, size: number) => Math.min(size - DOT_R - 1, Math.max(DOT_R + 1, v));

function Dot({ x, y, reviewer, color, isFinal, tip }: { x: number; y: number; reviewer: string; color: ReviewerColor; isFinal: boolean; tip: string }) {
  return (
    <g>
      <title>{tip}</title>
      {isFinal && <circle className="final" cx={x} cy={y} r={DOT_R + 2.5} />}
      <circle className="dot" cx={x} cy={y} r={DOT_R} style={{ fill: color.bg }} />
      <text className="ini" x={x} y={y} style={{ fill: color.ink }}>
        {reviewer[0]}
      </text>
    </g>
  );
}

function Diamond({ x, y, tip, size = 9 }: { x: number; y: number; tip?: string; size?: number }) {
  return (
    <g>
      {tip && <title>{tip}</title>}
      <rect className="avg" x={x - size / 2} y={y - size / 2} width={size} height={size} transform={`rotate(45 ${x} ${y})`} />
    </g>
  );
}

type ChartProps = { name: string; marks: Mark[]; manager: string; avg: Scores; colors: Record<string, ReviewerColor> };

/** A small nine-box with one dot per reviewer at the exact spot they chose, plus the average. */
export function MiniGrid({ name, marks, manager, avg, colors }: ChartProps) {
  const cell = MINI / 3;
  const at = (s: Scores) => [clampDot((s.perf / 100) * MINI, MINI), clampDot((1 - s.pot / 100) * MINI, MINI)] as const;
  const [ax, ay] = at(avg);
  return (
    <svg className="viz" width={MINI} height={MINI} viewBox={`0 0 ${MINI} ${MINI}`} role="img" aria-label={`Where each reviewer placed ${name}`}>
      {BOXES.map((b, i) => (
        <rect key={b.id} className={`t-${b.tier}`} x={(i % 3) * cell + 1} y={Math.floor(i / 3) * cell + 1} width={cell - 2} height={cell - 2} rx={3} />
      ))}
      {marks.length > 1 && <Diamond x={ax} y={ay} tip={`Average: performance ${avg.perf}, potential ${avg.pot}`} />}
      {marks.map((m) => {
        const [x, y] = at(m.sc);
        return <Dot key={m.reviewer} x={x} y={y} reviewer={m.reviewer} color={colors[m.reviewer]} isFinal={m.reviewer === manager} tip={m.tip} />;
      })}
    </svg>
  );
}

/**
 * The overall score on a 1-100 line, one dot per reviewer, and the average. Dots that would overlap
 * stack upward, at most three high; past that they overlap, which only happens when reviewers nearly agree.
 */
export function ScoreStrip({ marks, manager, avg, colors }: Omit<ChartProps, "name">) {
  const W = 160, LANE = 16, PAD = DOT_R + 2;
  const xOf = (n: number) => PAD + ((n - 1) / 99) * (W - 2 * PAD);
  const lanes: number[] = [];
  const placed = [...marks]
    .sort((a, b) => a.sc.score - b.sc.score)
    .map((m) => {
      const x = xOf(m.sc.score);
      let lane = lanes.findIndex((last) => x - last >= 2 * DOT_R + 1);
      if (lane < 0 && lanes.length < 3) lane = lanes.push(x) - 1;
      else if (lane < 0) lane = lanes.indexOf(Math.min(...lanes));
      lanes[lane] = x;
      return { ...m, x, lane };
    });
  const plotH = Math.max(1, lanes.length) * LANE, H = plotH + 14;
  return (
    <svg className="viz" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Overall scores: ${marks.map((m) => `${m.reviewer} ${m.sc.score}`).join(", ")}`}>
      <rect className="band" x={xOf(100 / 3)} y={0} width={xOf(200 / 3) - xOf(100 / 3)} height={plotH} rx={2} />
      {[1, 33, 67, 100].map((t) => (
        <g key={t}>
          <line className="tick" x1={xOf(t)} x2={xOf(t)} y1={0} y2={plotH + 2} />
          <text className="ticklabel" x={xOf(t)} y={H - 1} textAnchor={t === 1 ? "start" : t === 100 ? "end" : "middle"}>
            {t}
          </text>
        </g>
      ))}
      {marks.length > 1 && (
        <line className="avgline" x1={xOf(avg.score)} x2={xOf(avg.score)} y1={1} y2={plotH - 1}>
          <title>Average score {avg.score}</title>
        </line>
      )}
      {placed.map((m) => (
        <Dot key={m.reviewer} x={m.x} y={plotH - LANE / 2 - m.lane * LANE} reviewer={m.reviewer} color={colors[m.reviewer]} isFinal={m.reviewer === manager} tip={m.tip} />
      ))}
    </svg>
  );
}

/** The key for both charts. */
export function VizKey({ reviewers, colors }: { reviewers: string[]; colors: Record<string, ReviewerColor> }) {
  const item = (svg: ReactNode, text: string) => (
    <span key={text} className="inline-flex items-center gap-1">
      {svg}
      {text}
    </span>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-muted">
      {reviewers.map((r) =>
        item(
          <svg width={18} height={18} viewBox="0 0 18 18" className="viz" aria-hidden>
            <circle className="dot" cx={9} cy={9} r={DOT_R} style={{ fill: colors[r].bg }} />
            <text className="ini" x={9} y={9} style={{ fill: colors[r].ink }}>
              {r[0]}
            </text>
          </svg>,
          r,
        ),
      )}
      {item(
        <svg width={22} height={22} viewBox="0 0 22 22" className="viz" aria-hidden>
          <circle className="final" cx={11} cy={11} r={DOT_R + 2.5} />
          <circle className="dot" cx={11} cy={11} r={DOT_R} style={{ fill: "var(--muted)" }} />
        </svg>,
        "Dev manager's final call",
      )}
      {item(
        <svg width={18} height={18} viewBox="0 0 18 18" className="viz" aria-hidden>
          <Diamond x={9} y={9} />
        </svg>,
        "Average on the grid",
      )}
      {item(
        <svg width={18} height={18} viewBox="0 0 18 18" className="viz" aria-hidden>
          <line className="avgline" x1={9} x2={9} y1={2} y2={16} />
        </svg>,
        "Average score",
      )}
    </div>
  );
}
