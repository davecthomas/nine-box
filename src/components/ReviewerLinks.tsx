import { useState } from "react";
import { idLabel } from "../../shared/dates";
import { reviewerLinkUrl } from "../../shared/links";
import type { Reviewer } from "../../shared/types";
import { reviewerColors } from "../lib/palette";
import type { SetStatus } from "../lib/store";

type Props = { reviewers: Reviewer[]; cal: string; setStatus: SetStatus };

/** One link per reviewer that opens only their grid, optionally on the date being viewed. */
export function ReviewerLinks({ reviewers, cal, setStatus }: Props) {
  const [withDate, setWithDate] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const colors = reviewerColors(reviewers.map((r) => r.name));
  const fullView = reviewers.filter((r) => r.fullView).map((r) => r.name);

  const copy = async (name: string, url: string, input: HTMLInputElement | null) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(name);
      setTimeout(() => setCopied((c) => (c === name ? null : c)), 1600);
      setStatus(`Copied ${name}'s link`);
    } catch {
      input?.focus();
      input?.select();
      setStatus("This browser blocked copying. The link is selected: press ⌘C or Ctrl+C.", true);
    }
  };

  return (
    <section className="card flex flex-col gap-3">
      <h2 className="font-display text-base font-semibold">Reviewer links</h2>
      <p className="hint">
        Each link opens straight into that reviewer's grid. It also shows the Final call tab, with each person where their manager placed them, but nothing else: no
        other reviewers, no Compare tab, and no sign of how other reviewers placed people.
        {fullView.length > 0 && ` ${fullView.join(" and ")}'s ${fullView.length > 1 ? "links open" : "link opens"} the full view, with their name picked. `}
        Anyone signed in can still open the plain link and see everything, so treat these as a convenience, not access control.
      </p>
      <label className="hint flex items-center gap-1.5">
        <input type="checkbox" checked={withDate} onChange={(e) => setWithDate(e.target.checked)} />
        Open the links on {idLabel(cal)}
      </label>
      <div className="flex flex-col gap-2">
        {reviewers.map((r) => {
          const url = reviewerLinkUrl(location.origin, r.name, withDate ? cal : null);
          let input: HTMLInputElement | null = null;
          return (
            <div key={r.name} className="grid grid-cols-[150px_minmax(0,1fr)_auto] items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <span className="vbadge" style={{ background: colors[r.name].bg, color: colors[r.name].ink }} aria-hidden>
                  {r.name[0]}
                </span>
                {r.name}
                {r.fullView && <span className="text-[11px] font-medium text-muted">full view</span>}
              </span>
              <input
                ref={(el) => {
                  input = el;
                }}
                readOnly
                value={url}
                aria-label={`Link for ${r.name}`}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-md border border-line bg-bg px-2 py-1 text-xs"
              />
              <button type="button" className="btn btn-sm" aria-label={`Copy ${r.name}'s link`} onClick={() => copy(r.name, url, input)}>
                {copied === r.name ? "Copied" : "Copy"}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
