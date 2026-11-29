import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { round4, type Spot } from "../../shared/geometry";
import type { AppConfig, Calibration, Placement } from "../../shared/types";
import { api, ApiError } from "./api";

export type Status = { text: string; warn?: boolean };
export type SetStatus = (text: string, warn?: boolean) => void;

const key = (reviewer: string, employee: string) => `${reviewer}\u0000${employee}`;
const toPlacement = (reviewer: string, employee: string, s: Spot): Placement => ({
  reviewer, employee, box: s.box, x: round4(s.x), y: round4(s.y), ...(s.also.length ? { also: s.also } : {}), updatedAt: new Date().toISOString(),
});
const errText = (e: unknown, fallback: string) => (e instanceof ApiError && e.status === 400 ? e.message : fallback);

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: api.me, staleTime: 60_000 });
}

export function useConfig(enabled: boolean) {
  return useQuery({ queryKey: ["config"], queryFn: api.config, refetchInterval: 30_000, enabled });
}

/** Calibration notes for one date, polled every few seconds. The note boxes keep their own unsaved text. */
export function useNotes(cal: string, setStatus: SetStatus, enabled: boolean) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["notes", cal], queryFn: () => api.notes(cal), refetchInterval: 10_000, enabled });
  const byEmployee = useMemo(() => new Map((q.data ?? []).map((n) => [n.employee, n.text])), [q.data]);
  const save = useCallback(
    async (employee: string, text: string) => {
      try {
        await api.setNote(cal, employee, text);
        setStatus(`Saved the note for ${employee}`);
        qc.invalidateQueries({ queryKey: ["notes", cal] });
        qc.invalidateQueries({ queryKey: ["calibrations"] });
      } catch (e) {
        setStatus(errText(e, `Couldn't save the note for ${employee}. Try again.`), true);
        throw e;
      }
    },
    [cal, qc, setStatus],
  );
  return { byEmployee, save };
}

export function useCalibrations(enabled: boolean) {
  return useQuery({ queryKey: ["calibrations"], queryFn: api.calibrations, refetchInterval: 15_000, enabled });
}

/**
 * Placements for one calibration date, polled every few seconds. Local writes show at once:
 * they sit in `pending` until the server confirms them, so a poll that lands mid-write can't undo them.
 */
export function usePlacements(cal: string, setStatus: SetStatus, enabled: boolean) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["placements", cal], queryFn: () => api.placements(cal), refetchInterval: 4_000, enabled });
  const [pending, setPending] = useState<{ cal: string; map: Record<string, Placement | null> }>({ cal, map: {} });
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    Object.values(timers.current).forEach(clearTimeout);
    timers.current = {};
  }, [cal]);

  const map = pending.cal === cal ? pending.map : {};
  const setP = useCallback(
    (k: string, v: Placement | null | undefined) =>
      setPending((prev) => {
        const next = { ...(prev.cal === cal ? prev.map : {}) };
        if (v === undefined) delete next[k];
        else next[k] = v;
        return { cal, map: next };
      }),
    [cal],
  );
  // Drops the overlay entry only if nothing newer replaced it.
  const settle = useCallback(
    (k: string, v: Placement | null) =>
      setPending((prev) => {
        if (prev.cal !== cal || prev.map[k] !== v) return prev;
        const next = { ...prev.map };
        delete next[k];
        return { cal, map: next };
      }),
    [cal],
  );

  const placements = useMemo(() => {
    const byKey = new Map<string, Placement>();
    for (const p of q.data ?? []) byKey.set(key(p.reviewer, p.employee), p);
    for (const [k, v] of Object.entries(map)) {
      if (v) byKey.set(k, v);
      else byKey.delete(k);
    }
    return [...byKey.values()].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  }, [q.data, map]);

  const refresh = useCallback(async () => {
    await qc.refetchQueries({ queryKey: ["placements", cal] });
    qc.invalidateQueries({ queryKey: ["calibrations"] });
  }, [qc, cal]);

  const write = useCallback(
    async (k: string, v: Placement | null, run: () => Promise<unknown>, fail: string, ok = "Saved") => {
      clearTimeout(timers.current[k]);
      setP(k, v);
      try {
        await run();
        await refresh();
        settle(k, v);
        setStatus(ok);
      } catch (e) {
        settle(k, v);
        setStatus(errText(e, fail), true);
      }
    },
    [refresh, setP, settle, setStatus],
  );

  const place = useCallback(
    (reviewer: string, employee: string, spot: Spot) => {
      const v = toPlacement(reviewer, employee, spot);
      return write(key(reviewer, employee), v, () => api.place(cal, v), "Couldn't save that move. Try again.");
    },
    [cal, write],
  );

  const unplace = useCallback(
    (reviewer: string, employee: string) =>
      write(key(reviewer, employee), null, () => api.unplace(cal, reviewer, employee), "Couldn't clear that placement. Try again.", "Removed from the grid"),
    [cal, write],
  );

  /** Arrow-key moves: shown at once, saved after a short pause so a run of key presses is one write. */
  const nudge = useCallback(
    (p: Placement, spot: Spot) => {
      const k = key(p.reviewer, p.employee);
      const v = toPlacement(p.reviewer, p.employee, spot);
      setP(k, v);
      clearTimeout(timers.current[k]);
      timers.current[k] = setTimeout(async () => {
        try {
          await api.place(cal, v);
          await refresh();
          settle(k, v);
          setStatus("Saved");
        } catch (e) {
          settle(k, v);
          setStatus(errText(e, "Couldn't save that nudge. Try again."), true);
        }
      }, 450);
    },
    [cal, refresh, setP, settle, setStatus],
  );

  const clearReviewer = useCallback(
    async (reviewer: string) => {
      const mine = placements.filter((p) => p.reviewer === reviewer);
      mine.forEach((p) => {
        clearTimeout(timers.current[key(reviewer, p.employee)]);
        setP(key(reviewer, p.employee), null);
      });
      try {
        await api.clearReviewer(cal, reviewer);
        await refresh();
        setStatus(`Cleared all of ${reviewer}'s placements`);
      } catch (e) {
        setStatus(errText(e, `Couldn't clear all of ${reviewer}'s placements. Try again.`), true);
      } finally {
        mine.forEach((p) => settle(key(reviewer, p.employee), null));
      }
    },
    [cal, placements, refresh, setP, settle, setStatus],
  );

  return { query: q, placements, place, unplace, nudge, clearReviewer };
}

export type PlacementStore = ReturnType<typeof usePlacements>;

export function useSetManager(setStatus: SetStatus) {
  const qc = useQueryClient();
  return useCallback(
    async (employee: string, manager: string) => {
      const prev = qc.getQueryData<AppConfig>(["config"]);
      if (prev) {
        qc.setQueryData<AppConfig>(["config"], {
          ...prev,
          employees: prev.employees.map((e) => (e.name === employee ? { ...e, manager } : e)),
        });
      }
      try {
        await api.setManager(employee, manager);
        setStatus(manager ? `${employee}'s manager is now ${manager}` : `${employee} has no manager assigned`);
      } catch (e) {
        if (prev) qc.setQueryData(["config"], prev);
        setStatus(errText(e, `Couldn't save ${employee}'s manager. Try again.`), true);
      }
      qc.invalidateQueries({ queryKey: ["config"] });
    },
    [qc, setStatus],
  );
}

export function useDeleteCalibration(setStatus: SetStatus) {
  const qc = useQueryClient();
  return useCallback(
    async (cal: string, label: string) => {
      const prev = qc.getQueryData<Calibration[]>(["calibrations"]);
      if (prev) qc.setQueryData<Calibration[]>(["calibrations"], prev.filter((c) => c.id !== cal));
      try {
        await api.deleteCalibration(cal);
        setStatus(`Deleted the ${label} calibration`);
      } catch (e) {
        if (prev) qc.setQueryData(["calibrations"], prev);
        setStatus(errText(e, `Couldn't delete ${label}. Try again.`), true);
      }
      qc.invalidateQueries({ queryKey: ["calibrations"] });
      qc.invalidateQueries({ queryKey: ["placements", cal] });
    },
    [qc, setStatus],
  );
}
