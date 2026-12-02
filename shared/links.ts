import { isCalibrationId } from "./dates.js";

// Reviewer links open straight into one reviewer's grid, plus the Final call tab (the managers'
// placements), and show nothing else: no other reviewers, no Compare tab, no Saved calibrations, and
// no sign of how other reviewers placed people. They are a
// convenience, not access control: anyone signed in can open the plain link and see everything.
//
// Calibration links open one date, optionally on one tab: ?date=2026-11-17&tab=final. A bare date opens
// Compare input, like Open in Saved calibrations.
//
// The web app uses ?reviewer=Avery&date=2026-11-20&tab=final. It also reads the Claude artifact's form,
// #Avery, #Avery-2026-11-20, #2026-11-17 or #2026-11-17-final (claude.ai drops a link's query string and
// any fragment with "=" or "/").

export const LINK_TABS = ["grid", "compare", "final"] as const;
export type LinkTab = (typeof LINK_TABS)[number];
export type ReviewerLink = { reviewer: string | null; date: string | null; tab: LinkTab | null };

const asTab = (s: string | null | undefined): LinkTab | null => {
  const t = s?.trim().toLowerCase();
  return (LINK_TABS as readonly string[]).includes(t ?? "") ? (t as LinkTab) : null;
};

export function parseReviewerLink(search: string, hash: string): ReviewerLink {
  const q = new URLSearchParams(search);
  let reviewer = q.get("reviewer")?.trim() || null;
  let date = q.get("date")?.trim() || null;
  let tab = asTab(q.get("tab"));
  if (!reviewer && !date && !tab && hash.length > 1) {
    let rest = "";
    try {
      rest = decodeURIComponent(hash.slice(1)).trim();
    } catch {
      rest = "";
    }
    const t = rest.match(/(?:^|-)(grid|compare|final)$/i);
    if (t) {
      tab = asTab(t[1]);
      rest = rest.slice(0, rest.length - t[0].length);
    }
    const d = rest.match(/(?:^|-)(\d{4}-\d{2}-\d{2})$/);
    if (d) {
      date = d[1];
      rest = rest.slice(0, rest.length - d[0].length);
    }
    reviewer = rest.trim() || null;
  }
  return { reviewer, date: date && isCalibrationId(date) ? date : null, tab };
}

export const reviewerLinkUrl = (origin: string, reviewer: string, date?: string | null) =>
  `${origin}/?reviewer=${encodeURIComponent(reviewer)}${date ? `&date=${date}` : ""}`;

export const calibrationLinkUrl = (origin: string, date: string, tab: LinkTab) => `${origin}/?date=${date}&tab=${tab}`;
