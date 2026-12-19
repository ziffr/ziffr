// The Goals overview (GLOSSARY: Goals overview, Goal tile, Rating, Step; spec 0124 section 2): many Ratings in one glance. A bar split by tone with the counts,
// a legend that wraps, then the Goals worst first, each a row of at least 44 px with a tone dot and the Step in words that opens the Rating's Metric page.
// Not applicable and "no check-in yet" are left out of the counts and said so in one line. Every word is drawn as text (names are untrusted); colours come
// from the tone only, through the Design Tokens (scale-bar.tsx). On a live dashboard the roll-up is asked of the server for this person (the core decides
// which Ratings they may see, even for "all"); a View Link, Snapshot or deck draws the Ratings it was given with the same pure roll-up.
"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { rollUpGoals, type GoalsOverviewFacts } from "@ziffr/core/goals-rollup";
import { TONE_FILL } from "@/components/scale-bar";

const TONES = ["good", "middling", "bad"] as const;
const TONE_WORDS: Record<(typeof TONES)[number], string> = { good: "good", middling: "middling", bad: "bad" };

/** The line about what is left out of the counts, or null when nothing is. */
export function leftOutLine(left: GoalsOverviewFacts["left"]): string | null {
  const parts = [left.notApplicable ? `${left.notApplicable} not applicable` : "", left.noCheckIn ? `${left.noCheckIn} with no check-in yet` : ""].filter(Boolean);
  return parts.length ? `Not counted: ${parts.join(", ")}.` : null;
}

/** The roll-up drawn from facts already read for this person. */
export function GoalsOverviewFactsView({ facts }: { facts: GoalsOverviewFacts }) {
  const counted = TONES.reduce((n, t) => n + facts.counts[t], 0);
  const note = leftOutLine(facts.left);
  if (!facts.rows.length) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="goals-overview">No Goals to show yet.</p>;
  return (
    <div className="flex h-full min-w-0 flex-col gap-2 overflow-y-auto p-3 widget-text-sm" data-testid="goals-overview">
      {counted > 0 && (
        <div className="space-y-1.5">
          <div role="img" aria-label={TONES.map((t) => `${facts.counts[t]} ${TONE_WORDS[t]}`).join(", ")} className="flex h-2.5 gap-0.5" data-testid="goals-overview-bar">
            {TONES.filter((t) => facts.counts[t] > 0).map((t) => <span key={t} data-tone={t} style={{ flexGrow: facts.counts[t] }} className={`min-w-0 basis-0 rounded-[3px] ${TONE_FILL[t]}`} />)}
          </div>
          <ul className="flex flex-wrap gap-x-3 gap-y-0.5 widget-text-xs text-muted-foreground" data-testid="goals-overview-legend">
            {TONES.map((t) => <li key={t} className="flex items-center gap-1"><span aria-hidden className={`size-2 rounded-full ${TONE_FILL[t]}`} />{facts.counts[t]} {TONE_WORDS[t]}</li>)}
          </ul>
        </div>
      )}
      {note && <p className="widget-text-xs text-muted-foreground" data-testid="goals-overview-left-out">{note}</p>}
      <ul className="flex flex-col">
        {facts.rows.map((r) => (
          <li key={r.id}>
            <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className="flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-1 py-1 hover:bg-muted/50">
              <span aria-hidden className={`size-[calc(0.625rem*var(--widget-scale,1))] shrink-0 rounded-full ${TONE_FILL[r.tone]}`} />
              <span className="min-w-0 flex-1 break-words">{r.name}</span>
              <span className="max-w-[45%] shrink-0 break-words text-right font-medium text-foreground">{r.words}</span>
            </Link>
          </li>
        ))}
      </ul>
      {facts.more > 0 && <p className="widget-text-xs text-muted-foreground">{facts.more} more Goals you can see are not shown here.</p>}
    </div>
  );
}

/** The Goals overview widget: asked of the server on a live dashboard, drawn from the page's own data elsewhere. */
export function GoalsOverview({ widget, data, forPerson }: { widget: Pick<Widget, "metric_ids" | "settings">; data: CanvasData; forPerson?: boolean }) {
  const all = widget.settings.ratingSource === "all";
  const key = all ? "all=1" : `ids=${widget.metric_ids.join(",")}`;
  const [asked, setAsked] = useState<{ key: string; facts: GoalsOverviewFacts } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!forPerson) return;
    let live = true;
    setFailed(false);
    fetch(`/api/canvas/goals-overview?${key}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("refused"))))
      .then((facts: GoalsOverviewFacts) => { if (live) setAsked({ key, facts }); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [forPerson, key]);
  const local = useMemo(() => {
    const ratings = data.metrics.filter((m: Metric) => m.kind === "rating" && !m.archived_at && (all ? !m.hidden_from_lists : widget.metric_ids.includes(m.id)));
    return rollUpGoals(ratings, data.series);
  }, [data, all, widget.metric_ids]);
  if (!forPerson) return <GoalsOverviewFactsView facts={local} />;
  if (failed) return <p className="p-3 widget-text-sm text-muted-foreground">The Goals could not be loaded. Try again in a moment.</p>;
  if (!asked || asked.key !== key) return <div aria-busy="true" aria-label="Loading Goals" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
  return <GoalsOverviewFactsView facts={asked.facts} />;
}
