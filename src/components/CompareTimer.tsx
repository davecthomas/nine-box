import { useEffect, useState } from "react";
import { pad2 } from "../../shared/dates";

// A 2-minute countdown for discussing each person, pinned to the top of the window on the Compare tab.
// Each viewer has their own. The component stays mounted while other tabs are open, so it keeps counting.
const TIMER_MS = 2 * 60 * 1000;
const fmt = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
};

/** `started`: run at least once since the last reset, so a stopped timer reads Paused and Resume. */
type T = { left: number; endAt: number; running: boolean; started: boolean };

export function CompareTimer({ hidden }: { hidden: boolean }) {
  const [t, setT] = useState<T>({ left: TIMER_MS, endAt: 0, running: false, started: false });
  const [, tick] = useState(0);
  const left = t.running ? Math.max(0, t.endAt - Date.now()) : t.left;

  useEffect(() => {
    if (!t.running) return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [t.running]);
  useEffect(() => {
    if (t.running && left === 0) setT({ left: 0, endAt: 0, running: false, started: true });
  }, [t.running, left]);

  const start = () => setT((s) => (s.running || s.left === 0 ? s : { ...s, running: true, started: true, endAt: Date.now() + s.left }));
  const stop = () => setT((s) => (s.running ? { left: Math.max(0, s.endAt - Date.now()), endAt: 0, running: false, started: true } : s));
  const reset = () => setT({ left: TIMER_MS, endAt: 0, running: false, started: false });
  // Adds a minute whether the timer is running, paused, or already at 0:00.
  const addMinute = () => setT((s) => (s.running ? { ...s, endAt: s.endAt + 60_000 } : { ...s, left: s.left + 60_000 }));

  const done = left === 0;
  const low = !done && left <= 15_000;
  const label = done ? "Time's up" : t.running ? "Discussing" : t.started ? "Paused" : left === TIMER_MS ? "2-minute timer" : "Ready";
  const ink = done ? "text-lo-ink" : low ? "text-warn-ink" : "text-fg";

  return (
    <div className="pointer-events-none sticky top-2 z-[900] flex justify-center" hidden={hidden}>
      <div
        role="group"
        aria-label="Discussion timer"
        className={`pointer-events-auto inline-flex items-center gap-2.5 rounded-full border bg-surface py-1.5 pr-2 pl-3.5 shadow-[var(--shadow-lift)] ${done ? "border-lo-ink" : "border-line"}`}
      >
        <span className={`label ${done ? "text-lo-ink" : ""}`}>{label}</span>
        <span role="timer" aria-label="Time left" className={`min-w-[3.2ch] text-center font-display text-[22px] font-bold tabular-nums ${ink}`}>
          {fmt(left)}
        </span>
        <button type="button" className="btn btn-sm border-accent bg-accent text-surface hover:border-accent" disabled={t.running || done} onClick={start}>
          {t.started && !t.running && !done ? "Resume" : "Start"}
        </button>
        <button type="button" className="btn btn-sm" disabled={!t.running} onClick={stop}>
          Stop
        </button>
        <button type="button" className="btn btn-sm" aria-label="Add 1 minute" onClick={addMinute}>
          +1 minute
        </button>
        <button type="button" className="btn btn-sm" disabled={!t.started && left === TIMER_MS} onClick={reset}>
          Reset
        </button>
        <span className="sr-only" aria-live="assertive">
          {done ? "Time's up" : ""}
        </span>
      </div>
    </div>
  );
}
