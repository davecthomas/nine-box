import { Hono } from "hono";
import { z } from "zod";
import { isBoxId, type BoxId } from "../shared/boxes.js";
import { isCalibrationId } from "../shared/dates.js";
import { POS_MAX, POS_MIN } from "../shared/geometry.js";
import { NOTE_MAX, type AppConfig, type Calibration, type Note, type Placement } from "../shared/types.js";
import { mountAuth, requireUser } from "./auth.js";
import { ConfigError, loadConfig } from "./config.js";
import { getStore } from "./store.js";

// Fractions of the box's field. A name over a title or across a box line falls a little outside 0-1.
const fraction = z.number().finite().min(POS_MIN).max(POS_MAX);
const boxId = z.string().refine(isBoxId, "unknown box");
const PlaceBody = z
  .object({ box: boxId, x: fraction, y: fraction, also: z.array(boxId).max(3).optional() })
  .refine((b) => !b.also || (new Set(b.also).size === b.also.length && !b.also.includes(b.box)), "also must list other boxes, once each");
const ManagerBody = z.object({ manager: z.string() });
const NoteBody = z.object({ text: z.string().max(NOTE_MAX) });

export const app = new Hono().basePath("/api");

app.use(async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});

app.use(requireUser);
mountAuth(app);

app.onError((err, c) => {
  if (err instanceof ConfigError) return c.json({ error: err.message }, 500);
  console.error(err);
  return c.json({ error: "Server error" }, 500);
});

const bad = (msg: string) => Response.json({ error: msg }, { status: 400 });

function check(cal?: string, reviewer?: string, employee?: string): Response | null {
  const cfg = loadConfig();
  if (cal !== undefined && !isCalibrationId(cal)) return bad("Invalid calibration date");
  if (reviewer !== undefined && !cfg.reviewers.some((r) => r.name === reviewer)) return bad("Unknown reviewer");
  if (employee !== undefined && !cfg.employees.some((e) => e.name === employee)) return bad("Unknown person");
  return null;
}

app.get("/health", (c) => c.json({ ok: true }));

app.get("/config", async (c) => {
  const cfg = loadConfig();
  const rows = await (await getStore()).managerOverrides();
  const managers = new Set(cfg.reviewers.filter((r) => r.manager).map((r) => r.name));
  const override = new Map(rows.filter((r) => r.manager === "" || managers.has(r.manager)).map((r) => [r.employee, r.manager]));
  const body: AppConfig = {
    reviewers: cfg.reviewers,
    employees: cfg.employees
      .map((e) => ({ name: e.name, manager: override.get(e.name) ?? e.manager }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
  return c.json(body);
});

app.put("/managers/:employee", async (c) => {
  const employee = c.req.param("employee");
  const invalid = check(undefined, undefined, employee);
  if (invalid) return invalid;
  const parsed = ManagerBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return bad("Expected { manager }");
  const { manager } = parsed.data;
  const cfg = loadConfig();
  if (manager !== "" && !cfg.reviewers.some((r) => r.manager && r.name === manager)) return bad("Not a dev manager");
  await (await getStore()).setManager(employee, manager);
  return c.json({ employee, manager });
});

app.get("/calibrations", async (c) => {
  const body: Calibration[] = await (await getStore()).calibrations();
  return c.json(body);
});

app.delete("/calibrations/:cal", async (c) => {
  const cal = c.req.param("cal");
  const invalid = check(cal);
  if (invalid) return invalid;
  await (await getStore()).deleteCalibration(cal);
  return c.body(null, 204);
});

app.get("/calibrations/:cal/placements", async (c) => {
  const cal = c.req.param("cal");
  const invalid = check(cal);
  if (invalid) return invalid;
  const cfg = loadConfig();
  const reviewers = new Set(cfg.reviewers.map((r) => r.name));
  const employees = new Set(cfg.employees.map((e) => e.name));
  const rows = await (await getStore()).placements(cal);
  const body: Placement[] = rows
    .filter((r) => reviewers.has(r.reviewer) && employees.has(r.employee) && isBoxId(r.box))
    .map((r) => {
      const also = (r.also ?? []).filter((b): b is BoxId => isBoxId(b) && b !== r.box);
      return { ...r, box: r.box as BoxId, also: also.length ? also : undefined };
    });
  return c.json(body);
});

app.put("/calibrations/:cal/placements/:reviewer/:employee", async (c) => {
  const { cal, reviewer, employee } = c.req.param();
  const invalid = check(cal, reviewer, employee);
  if (invalid) return invalid;
  const parsed = PlaceBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return bad(`Expected { box, x, y, also? } with x and y between ${POS_MIN} and ${POS_MAX}`);
  const { box, x, y } = parsed.data;
  const also = parsed.data.also?.length ? (parsed.data.also as BoxId[]) : undefined;
  const updatedAt = await (await getStore()).place(cal, { reviewer, employee, box, x, y, also });
  const body: Placement = { reviewer, employee, box: box as BoxId, x, y, also, updatedAt };
  return c.json(body);
});

app.delete("/calibrations/:cal/placements/:reviewer/:employee", async (c) => {
  const { cal, reviewer, employee } = c.req.param();
  const invalid = check(cal, reviewer, employee);
  if (invalid) return invalid;
  await (await getStore()).unplace(cal, reviewer, employee);
  return c.body(null, 204);
});

app.delete("/calibrations/:cal/placements/:reviewer", async (c) => {
  const { cal, reviewer } = c.req.param();
  const invalid = check(cal, reviewer);
  if (invalid) return invalid;
  await (await getStore()).clearReviewer(cal, reviewer);
  return c.body(null, 204);
});

app.get("/calibrations/:cal/notes", async (c) => {
  const cal = c.req.param("cal");
  const invalid = check(cal);
  if (invalid) return invalid;
  const employees = new Set(loadConfig().employees.map((e) => e.name));
  const body: Note[] = (await (await getStore()).notes(cal)).filter((n) => employees.has(n.employee));
  return c.json(body);
});

app.put("/calibrations/:cal/notes/:employee", async (c) => {
  const { cal, employee } = c.req.param();
  const invalid = check(cal, undefined, employee);
  if (invalid) return invalid;
  const parsed = NoteBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return bad(`Expected { text } of at most ${NOTE_MAX} characters`);
  const updatedAt = await (await getStore()).setNote(cal, employee, parsed.data.text);
  const body: Note = { employee, text: parsed.data.text.trim() ? parsed.data.text : "", updatedAt };
  return c.json(body);
});

app.notFound((c) => c.json({ error: "Not found" }, 404));
