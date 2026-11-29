import type { AppConfig, Calibration, Note, Placement } from "../../shared/types";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const msg = await res.json().then((j: { error?: string }) => j.error, () => undefined);
    throw new ApiError(msg ?? `Request failed (${res.status})`, res.status);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const e = encodeURIComponent;

export type Me = { authEnabled: boolean; user?: { email: string; name: string } | null };

export const api = {
  me: async (): Promise<Me> => {
    const res = await fetch("/api/auth/me");
    if (res.status === 401) return { authEnabled: true, user: null };
    if (!res.ok) throw new ApiError(`Request failed (${res.status})`, res.status);
    return res.json();
  },
  logout: () => call<void>("POST", "/auth/logout"),
  config: () => call<AppConfig>("GET", "/config"),
  calibrations: () => call<Calibration[]>("GET", "/calibrations"),
  deleteCalibration: (cal: string) => call<void>("DELETE", `/calibrations/${e(cal)}`),
  notes: (cal: string) => call<Note[]>("GET", `/calibrations/${e(cal)}/notes`),
  setNote: (cal: string, employee: string, text: string) => call<Note>("PUT", `/calibrations/${e(cal)}/notes/${e(employee)}`, { text }),
  placements: (cal: string) => call<Placement[]>("GET", `/calibrations/${e(cal)}/placements`),
  place: (cal: string, p: Pick<Placement, "reviewer" | "employee" | "box" | "x" | "y" | "also">) =>
    call<Placement>("PUT", `/calibrations/${e(cal)}/placements/${e(p.reviewer)}/${e(p.employee)}`, {
      box: p.box, x: p.x, y: p.y, ...(p.also?.length ? { also: p.also } : {}),
    }),
  unplace: (cal: string, reviewer: string, employee: string) =>
    call<void>("DELETE", `/calibrations/${e(cal)}/placements/${e(reviewer)}/${e(employee)}`),
  clearReviewer: (cal: string, reviewer: string) => call<void>("DELETE", `/calibrations/${e(cal)}/placements/${e(reviewer)}`),
  setManager: (employee: string, manager: string) => call<{ employee: string; manager: string }>("PUT", `/managers/${e(employee)}`, { manager }),
};
