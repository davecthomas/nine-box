import { describe, expect, it } from "vitest";
import { calibrationId, idLabel, isCalibrationId } from "../shared/dates.js";
import { BOX_MID, boxLeft, boxTop, centerInStage, coveredBy, DOT_R, fieldLeft, fieldTop, GRID_H, L, type Rect, STAGE_W, spotAt } from "../shared/geometry.js";
import { layoutLabels, needsLeader } from "../shared/labels.js";
import { calibrationLinkUrl, parseReviewerLink, reviewerLinkUrl } from "../shared/links.js";
import { boxesOf, placeKey, scoresOf } from "../shared/scores.js";

describe("dates", () => {
  it("clamps the day to the month", () => {
    expect(calibrationId(2026, 2, 31)).toBe("2026-02-28");
    expect(calibrationId(2028, 2, 31)).toBe("2028-02-29");
  });
  it("labels and validates ids", () => {
    expect(idLabel("2026-11-12")).toBe("November 12, 2026");
    expect(isCalibrationId("2026-11-12")).toBe(true);
    expect(isCalibrationId("2026-02-30")).toBe(false);
    expect(isCalibrationId("2026-11")).toBe(false);
  });
});

describe("spotAt", () => {
  it("maps the center of a box's field to 0.5, 0.5", () => {
    const cx = fieldLeft(2) + L.fieldW / 2, cy = fieldTop(0) + L.fieldH / 2;
    expect(spotAt(cx, cy)).toEqual({ box: "star", x: 0.5, y: 0.5, also: [] });
  });
  it("lets a dot sit on a box's title", () => {
    const spot = spotAt(boxLeft(2) + 150, boxTop(0) + 14)!;
    expect(spot.box).toBe("star");
    expect(spot.y).toBeLessThan(0);
    expect(spot.also).toEqual([]);
  });
  it("records the second box when a dot sits on a line", () => {
    expect(boxesOf(spotAt(boxLeft(2) - 4, boxTop(1) + 120)!)).toEqual(["core-player", "high-performer"]);
    expect(boxesOf(spotAt(boxLeft(2) + 5, boxTop(1) + 120)!)).toEqual(["core-player", "high-performer"]);
  });
  it("records all four boxes at a corner", () => {
    expect(boxesOf(spotAt(boxLeft(2) - 4, boxTop(1) - 4)!)).toEqual(["high-potential", "star", "core-player", "high-performer"]);
  });
  it("ignores a dot clearly inside one box", () => {
    expect(spotAt(boxLeft(2) - 30, boxTop(1) + 120)!.also).toEqual([]);
  });
  it("keeps the dot on the grid", () => {
    const spot = spotAt(L.padL - 10, GRID_H + 10)!;
    const c = centerInStage(spot.box, spot.x, spot.y);
    expect(c.x).toBeCloseTo(L.padL + DOT_R, 1);
    expect(c.y).toBeCloseTo(GRID_H - DOT_R, 1);
  });
  it("returns null well off the grid", () => {
    expect(spotAt(-100, 100)).toBeNull();
  });
});

describe("scoresOf", () => {
  it("scores the middle of the middle box 50 on both axes", () => {
    expect(scoresOf({ box: "core-player", x: BOX_MID.x, y: BOX_MID.y })).toEqual({ perf: 50, pot: 50, score: 50 });
    expect(scoresOf({ box: "core-player" })).toEqual({ perf: 50, pot: 50, score: 50 });
  });
  it("reads 1 and 100 at the farthest spots a dot can reach", () => {
    const far = (x: number, y: number) => scoresOf(spotAt(x, y)!);
    expect(far(L.padL - 10, GRID_H + 20)).toEqual({ perf: 1, pot: 1, score: 1 });
    expect(far(STAGE_W + 20, -20)).toEqual({ perf: 100, pot: 100, score: 100 });
  });
  it("puts the box lines at 33 and 67", () => {
    const at = (x: number) => scoresOf(spotAt(x, boxTop(1) + 140)!).perf;
    expect(at(boxLeft(1) - 4)).toBe(33);
    expect(at(boxLeft(2) - 4)).toBe(67);
  });
  it("treats placements across the same lines as agreeing", () => {
    expect(placeKey({ box: "core-player", also: ["high-performer"] })).toBe(placeKey({ box: "high-performer", also: ["core-player"] }));
  });
});

describe("coveredBy", () => {
  it("reports later rects that overlap earlier ones", () => {
    const a = { l: 0, t: 0, r: 10, b: 10 };
    const b = { l: 5, t: 5, r: 15, b: 15 };
    const c = { l: 20, t: 20, r: 30, b: 30 };
    expect(coveredBy([a, b, c])).toEqual([[1], [], []]);
  });
});

describe("layoutLabels", () => {
  const hit = (a: Rect, b: Rect) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  const mid = { x: fieldLeft(1) + 140, y: fieldTop(1) + 100 };
  it("puts a lone label just right of its dot, with no leader line", () => {
    const [r] = layoutLabels([{ cx: mid.x, cy: mid.y, w: 90, h: 28, box: 4 }]);
    expect(r.l).toBeGreaterThan(mid.x + DOT_R);
    expect(r.l).toBeLessThan(mid.x + DOT_R + 6);
    expect((r.t + r.b) / 2).toBeCloseTo(mid.y, 5);
    expect(needsLeader(mid.x, mid.y, r)).toBe(false);
  });
  it("separates names whose dots sit on the same spot, and keeps every dot uncovered", () => {
    const items = Array.from({ length: 6 }, (_, i) => ({ cx: mid.x + i, cy: mid.y + i, w: 96, h: 28, box: 4 }));
    const out = layoutLabels(items);
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) expect(hit(out[i], out[j])).toBe(false);
      for (const it of items) expect(hit(out[i], { l: it.cx - DOT_R, t: it.cy - DOT_R, r: it.cx + DOT_R, b: it.cy + DOT_R })).toBe(false);
    }
    expect(out.some((r, i) => needsLeader(items[i].cx, items[i].cy, r))).toBe(true);
  });
  it("keeps labels on the grid", () => {
    const [r] = layoutLabels([{ cx: STAGE_W - DOT_R, cy: GRID_H - DOT_R, w: 120, h: 28, box: 8 }]);
    expect(r.r).toBeLessThanOrEqual(STAGE_W);
    expect(r.b).toBeLessThanOrEqual(GRID_H);
  });
  it("gives the same layout for the same input", () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ cx: mid.x + (i % 4) * 9, cy: mid.y + Math.floor(i / 4) * 7, w: 80 + i, h: 28, box: 4 }));
    expect(layoutLabels(items)).toEqual(layoutLabels(items));
  });
});

describe("reviewer links", () => {
  it("reads the web app's query form", () => {
    expect(parseReviewerLink("?reviewer=Avery&date=2026-11-20", "")).toEqual({ reviewer: "Avery", date: "2026-11-20", tab: null });
  });
  it("reads the artifact's fragment form", () => {
    expect(parseReviewerLink("", "#Avery")).toEqual({ reviewer: "Avery", date: null, tab: null });
    expect(parseReviewerLink("", "#Avery-2026-11-20")).toEqual({ reviewer: "Avery", date: "2026-11-20", tab: null });
    expect(parseReviewerLink("", "#Avery-2026-11-20-final")).toEqual({ reviewer: "Avery", date: "2026-11-20", tab: "final" });
  });
  it("drops an invalid date and reads nothing from an empty link", () => {
    expect(parseReviewerLink("?reviewer=Avery&date=2026-02-30", "")).toEqual({ reviewer: "Avery", date: null, tab: null });
    expect(parseReviewerLink("", "")).toEqual({ reviewer: null, date: null, tab: null });
  });
  it("round-trips a link it builds", () => {
    const url = new URL(reviewerLinkUrl("https://example.test", "Avery", "2026-11-20"));
    expect(parseReviewerLink(url.search, url.hash)).toEqual({ reviewer: "Avery", date: "2026-11-20", tab: null });
  });
});

describe("calibration links", () => {
  it("reads a date and tab from the query", () => {
    expect(parseReviewerLink("?date=2026-11-17&tab=final", "")).toEqual({ reviewer: null, date: "2026-11-17", tab: "final" });
    expect(parseReviewerLink("?date=2026-11-17&tab=saved", "")).toEqual({ reviewer: null, date: "2026-11-17", tab: null });
  });
  it("reads the artifact's fragment form", () => {
    expect(parseReviewerLink("", "#2026-11-17")).toEqual({ reviewer: null, date: "2026-11-17", tab: null });
    expect(parseReviewerLink("", "#2026-11-17-final")).toEqual({ reviewer: null, date: "2026-11-17", tab: "final" });
    expect(parseReviewerLink("", "#2026-11-17-Compare")).toEqual({ reviewer: null, date: "2026-11-17", tab: "compare" });
  });
  it("round-trips a link it builds", () => {
    const url = new URL(calibrationLinkUrl("https://example.test", "2026-11-17", "final"));
    expect(parseReviewerLink(url.search, url.hash)).toEqual({ reviewer: null, date: "2026-11-17", tab: "final" });
  });
});
