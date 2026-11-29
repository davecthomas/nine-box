import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { BOXES, type Box } from "../../shared/boxes";
import { boxLeft, boxTop, GRID_H, STAGE_H, STAGE_W } from "../../shared/geometry";
import { layoutMarks } from "../lib/marks";

const X_TICKS = ["Low performance", "Moderate performance", "High performance"];

type Props = {
  stageRef: RefObject<HTMLDivElement | null>;
  scaleRef: RefObject<number>;
  renderField: (box: Box) => ReactNode;
  coordLabel: (box: Box) => string;
  boxLabel?: (box: Box) => string;
  targeting?: boolean;
  onBoxClick?: (box: Box, e: MouseEvent<HTMLDivElement>) => void;
  onBoxKeyDown?: (box: Box, e: KeyboardEvent<HTMLDivElement>) => void;
};

/** The 3x3 grid at a fixed logical size, scaled to the available width so every viewer sees the same layout. */
export function Stage({ stageRef, scaleRef, renderField, coordLabel, boxLabel, targeting, onBoxClick, onBoxKeyDown }: Props) {
  const outerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;
    const update = () => {
      const s = Math.max(0.6, Math.min(1.2, outer.clientWidth / STAGE_W));
      scaleRef.current = s;
      setScale(s);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(outer);
    return () => ro.disconnect();
  }, [scaleRef]);

  // Label layout depends on rendered chip sizes, so it runs after every render and again once fonts load.
  useLayoutEffect(() => layoutMarks(stageRef.current));
  useEffect(() => {
    document.fonts?.ready.then(() => layoutMarks(stageRef.current));
  }, [stageRef]);

  return (
    <div ref={outerRef} className="min-w-0 overflow-x-auto">
      <div className="relative" style={{ width: STAGE_W * scale, height: STAGE_H * scale }}>
        <div ref={stageRef} className="stage" style={{ transform: `scale(${scale})` }}>
          <div className="yaxis">
            <span className="axis">Potential →</span>
          </div>
          {BOXES.map((b, i) => {
            const r = Math.floor(i / 3), c = i % 3;
            const interactive = !!onBoxClick;
            return (
              <div
                key={b.id}
                className={`box t-${b.tier}${targeting ? " target" : ""}`}
                style={{ left: boxLeft(c), top: boxTop(r) }}
                tabIndex={interactive ? 0 : undefined}
                role={interactive ? "button" : undefined}
                aria-label={boxLabel?.(b)}
                onClick={onBoxClick ? (e) => onBoxClick(b, e) : undefined}
                onKeyDown={onBoxKeyDown ? (e) => onBoxKeyDown(b, e) : undefined}
              >
                <div className="box-head">
                  <span className="box-name">{b.name}</span>
                  <span className="box-coord">{coordLabel(b)}</span>
                </div>
                <div className="field">
                  <p className="box-desc">{b.desc}</p>
                  {renderField(b)}
                </div>
              </div>
            );
          })}
          {/* Leader lines and dots, drawn by layoutMarks: solid lines below the names, dashed copies and dots above. */}
          <svg className="leaders" width={STAGE_W} height={GRID_H} aria-hidden />
          <svg className="leaders over" width={STAGE_W} height={GRID_H} aria-hidden />
          {X_TICKS.map((t, c) => (
            <div key={t} className="xtick" style={{ left: boxLeft(c), top: GRID_H + 4 }}>
              {t}
            </div>
          ))}
          <div className="xaxis" style={{ top: GRID_H + 22 }}>
            <span className="axis">Performance →</span>
          </div>
        </div>
      </div>
    </div>
  );
}
