import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../server/app.js";
import { setConfigForTests } from "../server/config.js";
import { FirestoreStore, MemoryStore, setStoreForTests } from "../server/store.js";

const cfg = {
  reviewers: [
    { name: "Avery", manager: true, fullView: true },
    { name: "Casey", manager: false },
  ],
  employees: [
    { name: "Person One", manager: "Avery" },
    { name: "Person Two", manager: "" },
  ],
};

const req = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
const e = encodeURIComponent;
const json = async (r: Response | Promise<Response>): Promise<any> => (await r).json();

// `npm run test:firestore` runs these against a real, separate Firestore test database, emptied before and after.
const firestore = process.env.NINEBOX_STORE === "firestore" ? await FirestoreStore.create() : null;

beforeAll(async () => {
  setConfigForTests(cfg);
  await firestore?.resetForTests();
  setStoreForTests(firestore ?? new MemoryStore());
});
afterAll(async () => {
  await firestore?.resetForTests();
});

describe("api", () => {
  it("serves the config with default managers", async () => {
    const res = await req("GET", "/config");
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.employees).toEqual([
      { name: "Person One", manager: "Avery" },
      { name: "Person Two", manager: "" },
    ]);
    // fullView defaults to false when the config leaves it out.
    expect(body.reviewers).toEqual([
      { name: "Avery", manager: true, fullView: true },
      { name: "Casey", manager: false, fullView: false },
    ]);
  });

  it("saves, moves, lists and removes a placement", async () => {
    const path = `/calibrations/2026-11-12/placements/Avery/${e("Person One")}`;
    expect((await req("PUT", path, { box: "star", x: 0.25, y: 0.75 })).status).toBe(200);
    expect((await req("PUT", path, { box: "core-player", x: 0.5, y: 0.5 })).status).toBe(200);
    const list = await json(req("GET", "/calibrations/2026-11-12/placements"));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ reviewer: "Avery", employee: "Person One", box: "core-player", x: 0.5, y: 0.5 });
    const cals = await json(req("GET", "/calibrations"));
    expect(cals).toEqual([expect.objectContaining({ id: "2026-11-12", placements: 1 })]);
    expect((await req("DELETE", path)).status).toBe(204);
    expect(await json(req("GET", "/calibrations/2026-11-12/placements"))).toEqual([]);
  });

  it("rejects unknown reviewers, people, boxes and dates", async () => {
    expect((await req("PUT", `/calibrations/2026-11-12/placements/Nobody/${e("Person One")}`, { box: "star", x: 0.5, y: 0.5 })).status).toBe(400);
    expect((await req("PUT", `/calibrations/2026-11-12/placements/Avery/Nobody`, { box: "star", x: 0.5, y: 0.5 })).status).toBe(400);
    expect((await req("PUT", `/calibrations/2026-11-12/placements/Avery/${e("Person One")}`, { box: "nope", x: 0.5, y: 0.5 })).status).toBe(400);
    expect((await req("PUT", `/calibrations/2026-11-12/placements/Avery/${e("Person One")}`, { box: "star", x: 2, y: 0.5 })).status).toBe(400);
    expect((await req("PUT", `/calibrations/2026-02-30/placements/Avery/${e("Person One")}`, { box: "star", x: 0.5, y: 0.5 })).status).toBe(400);
  });

  it("saves a name over a title or across a box line", async () => {
    const path = `/calibrations/2026-11-14/placements/Avery/${e("Person One")}`;
    const res = await req("PUT", path, { box: "high-performer", x: -0.05, y: -0.1, also: ["core-player"] });
    expect(res.status).toBe(200);
    const [p] = await json(req("GET", "/calibrations/2026-11-14/placements"));
    expect(p).toMatchObject({ box: "high-performer", x: -0.05, y: -0.1, also: ["core-player"] });
    // Moving it back inside one box drops the second box.
    await req("PUT", path, { box: "star", x: 0.5, y: 0.5 });
    const [q] = await json(req("GET", "/calibrations/2026-11-14/placements"));
    expect(q.also).toBeUndefined();
  });

  it("rejects positions off the grid and bad span lists", async () => {
    const path = `/calibrations/2026-11-14/placements/Avery/${e("Person One")}`;
    expect((await req("PUT", path, { box: "star", x: 1.6, y: 0.5 })).status).toBe(400);
    expect((await req("PUT", path, { box: "star", x: 0.5, y: 0.5, also: ["star"] })).status).toBe(400);
    expect((await req("PUT", path, { box: "star", x: 0.5, y: 0.5, also: ["nope"] })).status).toBe(400);
    expect((await req("PUT", path, { box: "star", x: 0.5, y: 0.5, also: ["risk", "risk"] })).status).toBe(400);
  });

  it("clears one reviewer's placements and deletes a calibration", async () => {
    await req("PUT", `/calibrations/2026-11-13/placements/Avery/${e("Person One")}`, { box: "star", x: 0.5, y: 0.5 });
    await req("PUT", `/calibrations/2026-11-13/placements/Casey/${e("Person One")}`, { box: "risk", x: 0.5, y: 0.5 });
    expect((await req("DELETE", "/calibrations/2026-11-13/placements/Avery")).status).toBe(204);
    const left = await json(req("GET", "/calibrations/2026-11-13/placements"));
    expect(left.map((p: { reviewer: string }) => p.reviewer)).toEqual(["Casey"]);
    expect((await req("DELETE", "/calibrations/2026-11-13")).status).toBe(204);
    const cals = await json(req("GET", "/calibrations"));
    expect(cals.some((c: { id: string }) => c.id === "2026-11-13")).toBe(false);
  });

  it("saves, lists, and clears a person's note for a date", async () => {
    const path = `/calibrations/2026-11-15/notes/${e("Person One")}`;
    expect((await req("PUT", path, { text: "Ready for promotion." })).status).toBe(200);
    expect(await json(req("GET", "/calibrations/2026-11-15/notes"))).toEqual([expect.objectContaining({ employee: "Person One", text: "Ready for promotion." })]);
    // A note alone puts the date on the saved list.
    expect((await json(req("GET", "/calibrations"))).some((c: { id: string }) => c.id === "2026-11-15")).toBe(true);
    expect((await req("PUT", path, { text: "  " })).status).toBe(200);
    expect(await json(req("GET", "/calibrations/2026-11-15/notes"))).toEqual([]);
  });

  it("rejects notes for unknown people and overlong notes", async () => {
    expect((await req("PUT", "/calibrations/2026-11-15/notes/Nobody", { text: "x" })).status).toBe(400);
    expect((await req("PUT", `/calibrations/2026-11-15/notes/${e("Person One")}`, { text: "x".repeat(5001) })).status).toBe(400);
  });

  it("overrides a manager, and only to a dev manager", async () => {
    expect((await req("PUT", `/managers/${e("Person Two")}`, { manager: "Casey" })).status).toBe(400);
    expect((await req("PUT", `/managers/${e("Person Two")}`, { manager: "Avery" })).status).toBe(200);
    const body = await json(req("GET", "/config"));
    expect(body.employees[1]).toEqual({ name: "Person Two", manager: "Avery" });
  });
});
