import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { placeKey } from "../shared/scores";
import type { Placement } from "../shared/types";
import { idLabel, todayId } from "../shared/dates";
import { parseReviewerLink } from "../shared/links";
import { CompareTimer } from "./components/CompareTimer";
import { CompareView } from "./components/CompareView";
import { FinalView } from "./components/FinalView";
import { GridView } from "./components/GridView";
import { Header } from "./components/Header";
import { ReviewerLinks } from "./components/ReviewerLinks";
import { SavedView } from "./components/SavedView";
import { SignIn } from "./components/SignIn";
import { LogOut } from "lucide-react";
import { api } from "./lib/api";
import { useCalibrations, useConfig, useDeleteCalibration, useMe, usePlacements, useSetManager, type Status } from "./lib/store";

type Tab = "grid" | "compare" | "final" | "saved";
const TABS: [Tab, string][] = [
  ["grid", "My grid"],
  ["compare", "Compare input"],
  ["final", "Final call"],
  ["saved", "Saved calibrations"],
];
const REVIEWER_KEY = "ninebox-reviewer";
const NO_SPLITS = new Map<string, Placement[]>();

export default function App() {
  const [status, setStatusState] = useState<Status | null>(null);
  const statusTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const setStatus = useCallback((text: string, warn?: boolean) => {
    clearTimeout(statusTimer.current);
    setStatusState({ text, warn });
    statusTimer.current = setTimeout(() => setStatusState(null), warn ? 8000 : 3000);
  }, []);

  const meQ = useMe();
  const me = meQ.data;
  const signedIn = !!me && (!me.authEnabled || !!me.user);
  const cfgQ = useConfig(signedIn);
  const cfg = cfgQ.data;
  // A reviewer link (?reviewer=Avery, optionally &date=...) locks the page to that reviewer's grid.
  // A calibration link (?date=..., optionally &tab=final) opens that date; a bare date opens Compare input.
  const link = useMemo(() => parseReviewerLink(location.search, location.hash), []);
  const [cal, setCal] = useState(link.date ?? todayId());
  const [tabState, setTab] = useState<Tab>(link.tab ?? (link.date && !link.reviewer ? "compare" : "grid"));
  const [storedReviewer, setStoredReviewer] = useState<string | null>(() => {
    try {
      return localStorage.getItem(REVIEWER_KEY);
    } catch {
      return null;
    }
  });
  // Until the config loads, a link's name counts as locked so the other tabs never flash. Then an unknown name
  // falls back to the normal view, and a full-view reviewer's link just picks their name.
  const linked = link.reviewer && cfg ? cfg.reviewers.find((r) => r.name.toLowerCase() === link.reviewer!.toLowerCase()) : undefined;
  const locked = !link.reviewer ? null : cfg ? (linked && !linked.fullView ? linked.name : null) : link.reviewer;
  // Reviewer links show My grid and Final call only.
  const tab: Tab = locked && tabState !== "final" ? "grid" : tabState;
  const reviewer = locked ?? (cfg?.reviewers.some((r) => r.name === storedReviewer) ? storedReviewer : null);
  const chooseReviewer = (name: string) => {
    setStoredReviewer(name);
    try {
      localStorage.setItem(REVIEWER_KEY, name);
    } catch {
      /* private mode: the choice lasts for this visit */
    }
  };
  const fullViewName = linked?.fullView ? linked.name : null;
  useEffect(() => {
    if (fullViewName) chooseReviewer(fullViewName);
  }, [fullViewName]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const shownReviewers = useMemo(() => new Set((cfg?.reviewers ?? []).map((r) => r.name).filter((n) => !hidden.has(n))), [cfg, hidden]);

  const store = usePlacements(cal, setStatus, signedIn);
  const cals = useCalibrations(signedIn);
  const setManager = useSetManager(setStatus);
  const deleteCalibration = useDeleteCalibration(setStatus);

  const calLabel = idLabel(cal);
  useEffect(() => {
    document.title = `Nine-Box Talent Calibration · ${calLabel}`;
  }, [calLabel]);

  // People whose reviewers placed them differently (different boxes, or across different box lines).
  const splits = useMemo(() => {
    const by = new Map<string, Placement[]>();
    for (const p of store.placements) by.set(p.employee, [...(by.get(p.employee) ?? []), p]);
    for (const [emp, list] of by) if (new Set(list.map(placeKey)).size < 2) by.delete(emp);
    return by;
  }, [store.placements]);

  const live = store.query.isError
    ? { text: "Can't reach the server. Changes won't save until it's back.", warn: true }
    : store.query.isPending
      ? { text: `Loading input for ${calLabel}…` }
      : { text: `Live · ${store.placements.length} ${store.placements.length === 1 ? "placement" : "placements"} for ${calLabel}` };
  const shownStatus = status ?? live;

  if (!signedIn) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4">
        <h1 className="font-display text-[26px] leading-tight font-bold tracking-tight">Nine-Box Talent Calibration</h1>
        {meQ.isPending ? (
          <p className="text-muted">Loading…</p>
        ) : meQ.isError ? (
          <p className="text-lo-ink">Can't reach the server. Reload to try again.</p>
        ) : (
          <SignIn />
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-[1320px] flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="max-w-[65ch]">
          <h1 className="font-display text-[26px] leading-tight font-bold tracking-tight text-balance">Nine-Box Talent Calibration for {calLabel}</h1>
          <p className="mt-1 text-muted">
            {locked
              ? `This link opens ${locked}'s grid. Pick the calibration date, then drag each person to the exact spot you want. Each person's dev manager makes the final call; the Final call tab shows where they placed them.`
              : "Pick the calibration date and your name, then drag each person to the exact spot you want on the grid. Each calibration date keeps its own input. Each person's dev manager makes the final call."}
          </p>
        </div>
        {cfg && <Header cal={cal} onCal={setCal} reviewers={cfg.reviewers} reviewer={reviewer} onReviewer={chooseReviewer} locked={!!locked} />}
      </header>
      {me?.user && (
        <div className="-mt-2 flex items-center gap-2 text-xs text-muted">
          Signed in as {me.user.email}
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 font-semibold text-fg hover:text-accent"
            onClick={async () => {
              await api.logout().catch(() => undefined);
              location.assign("/");
            }}
          >
            <LogOut className="size-3.5" aria-hidden />
            Sign out
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex gap-1 rounded-full border border-line bg-surface p-1" role="tablist">
          {TABS.filter(([id]) => !locked || id === "grid" || id === "final").map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`cursor-pointer rounded-full px-4 py-1.5 font-semibold transition-colors ${tab === id ? "bg-accent text-surface" : "text-fg hover:bg-bg"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <span role="status" className={`text-[13px] ${shownStatus.warn ? "text-lo-ink" : "text-muted"}`}>
          {shownStatus.text}
        </span>
      </div>

      {/* Always mounted so it keeps counting on other tabs; shown on Compare only. */}
      <CompareTimer hidden={tab !== "compare"} />

      {cfgQ.isError ? (
        <div className="card text-lo-ink">{cfgQ.error.message}</div>
      ) : !cfg ? (
        <div className="card text-muted">Loading…</div>
      ) : tab === "grid" ? (
        reviewer ? (
          <GridView
            cfg={cfg}
            reviewer={reviewer}
            cal={cal}
            calLabel={calLabel}
            store={store}
            // A reviewer link never hints at how others placed people.
            splits={locked ? NO_SPLITS : splits}
            onlyOwn={!!locked}
            setStatus={setStatus}
          />
        ) : (
          <div className="card py-8 text-center text-muted">Choose your name above to start placing people.</div>
        )
      ) : tab === "compare" ? (
        <CompareView
          cfg={cfg}
          cal={cal}
          calLabel={calLabel}
          store={store}
          splits={splits}
          shownReviewers={shownReviewers}
          onToggleReviewer={(name) =>
            setHidden((h) => {
              const next = new Set(h);
              if (next.has(name)) next.delete(name);
              else next.add(name);
              return next;
            })
          }
          currentReviewer={reviewer}
          onSetManager={setManager}
          setStatus={setStatus}
        />
      ) : tab === "final" ? (
        <FinalView cfg={cfg} cal={cal} calLabel={calLabel} store={store} splits={locked ? NO_SPLITS : splits} managersOnly={!!locked} setStatus={setStatus} />
      ) : (
        <>
          <SavedView
            calibrations={cals.data}
            loading={cals.isPending}
            current={cal}
            onOpen={(id) => {
              setCal(id);
              setTab("compare");
            }}
            onDelete={(id) => deleteCalibration(id, idLabel(id))}
            setStatus={setStatus}
          />
          <ReviewerLinks reviewers={cfg.reviewers} cal={cal} setStatus={setStatus} />
        </>
      )}
    </div>
  );
}
