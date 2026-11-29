import { isCalibrationId } from "./dates.js";

// Reviewer links open straight into one reviewer's grid, plus the Final call tab (the managers'
// placements), and show nothing else: no other reviewers, no Compare tab, no Saved calibrations, and
// no sign of how other reviewers placed people. They are a
// convenience, not access control: anyone signed in can open the plain link and see everything.
//
// The web app uses ?reviewer=Avery&date=2026-11-20. It also reads the Claude artifact's form,
// #Avery or #Avery-2026-11-20 (claude.ai drops a link's query string and any fragment with "=" or "/").

export type ReviewerLink = { reviewer: string | null; date: string | null };

export function parseReviewerLink(search: string, hash: string): ReviewerLink {
  const q = new URLSearchParams(search);
  let reviewer = q.get("reviewer")?.trim() || null;
  let date = q.get("date")?.trim() || null;
  if (!reviewer && hash.length > 1) {
    let raw = "";
    try {
      raw = decodeURIComponent(hash.slice(1));
    } catch {
      raw = "";
    }
    const m = raw.match(/^(.+?)(?:-(\d{4}-\d{2}-\d{2}))?$/);
    if (m) {
      reviewer = m[1].trim() || null;
      date = date ?? m[2] ?? null;
    }
  }
  return { reviewer, date: date && isCalibrationId(date) ? date : null };
}

export const reviewerLinkUrl = (origin: string, reviewer: string, date?: string | null) =>
  `${origin}/?reviewer=${encodeURIComponent(reviewer)}${date ? `&date=${date}` : ""}`;
