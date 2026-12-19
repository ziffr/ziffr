// What changed (GLOSSARY: What changed, Goal tile, Rating, Step; spec 0124 section 4): the Goals whose latest Step moved since the previous check-in, down first, then
// up. Each row is at least 44 px, opens the Rating's Metric page, and says "<from> to <to>" in Step words with an arrow AND a word ("down", "up"), so colour and
// arrow are never the only signal; under it the first sentence of the latest Value Note. A change from or to Not applicable or from no check-in is told in words.
// "n unchanged" is a count only. Every word is drawn as text (names and notes are untrusted). On a live dashboard the facts are asked of the server for this person
// (the core decides which Ratings and notes they may see, even for "all"); a View Link, Snapshot or deck draws the Ratings it was given with the same pure roll-up.
"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { rollUpChanges, type ChangeKind, type ChangeRow, type GoalsChangesFacts } from "@ziffr/core/goals-changes-rollup";

const MARK: Record<ChangeKind, { arrow: string; word: string; color: string }> = {
  down: { arrow: "↓", word: "down", color: "text-bad" },
  up: { arrow: "↑", word: "up", color: "text-good" },
  new: { arrow: "•", word: "new", color: "text-muted-foreground" },
  na: { arrow: "•", word: "now not applicable", color: "text-muted-foreground" },
};

/** What a row says of the move: "On track to At risk", "new: At risk", "At risk, now not applicable". Plain words, drawn as text. */
export function moveWords(r: Pick<ChangeRow, "kind" | "from" | "to">): string {
  if (r.kind === "new") return `new: ${r.to}`;
  if (r.kind === "na") return `${r.from}, now not applicable`;
  return `${r.from} to ${r.to}`;
}

/** What changed, drawn from facts already read for this person. */
export function GoalsChangesFactsView({ facts }: { facts: GoalsChangesFacts }) {
  const unchanged = facts.unchanged > 0 ? `${facts.unchanged} unchanged` : null;
  if (!facts.rows.length && !unchanged) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="goals-changes">No Goals have moved yet.</p>;
  return (
    <div className="flex h-full min-w-0 flex-col gap-1 overflow-y-auto p-3 widget-text-sm" data-testid="goals-changes">
      {!facts.rows.length && <p className="widget-text-xs text-muted-foreground">No Goal has moved since the last check-in.</p>}
      <ul className="flex flex-col">
        {facts.rows.map((r) => {
          const mark = MARK[r.kind];
          return (
            <li key={r.id} className="border-t border-border first:border-t-0">
              <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className="flex min-h-11 items-start gap-2 rounded-[var(--radius-control)] px-1 py-2 hover:bg-muted/50" data-kind={r.kind}>
                <span aria-hidden className={`w-5 shrink-0 text-lg font-bold leading-tight ${mark.color}`}>{mark.arrow}</span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words"><span className="font-medium text-foreground">{r.name}</span> <span className="text-muted-foreground">{moveWords(r)}</span></span>
                  <span className={`block widget-text-xs font-medium ${mark.color}`}>{mark.word}</span>
                  {r.note && <span className="block break-words widget-text-xs text-muted-foreground">{r.note}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {facts.more > 0 && <p className="widget-text-xs text-muted-foreground">{facts.more} more Goals you can see have moved and are not shown here.</p>}
      {unchanged && <p className="border-t border-border pt-2 widget-text-xs text-muted-foreground" data-testid="goals-changes-unchanged">{unchanged}</p>}
    </div>
  );
}

/** The What changed widget: asked of the server on a live dashboard, drawn from the page's own data elsewhere. */
export function GoalsChanges({ widget, data, forPerson }: { widget: Pick<Widget, "metric_ids" | "settings">; data: CanvasData; forPerson?: boolean }) {
  const all = widget.settings.ratingSource === "all";
  const key = all ? "all=1" : `ids=${widget.metric_ids.join(",")}`;
  const [asked, setAsked] = useState<{ key: string; facts: GoalsChangesFacts } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!forPerson) return;
    let live = true;
    setFailed(false);
    fetch(`/api/canvas/goals-changes?${key}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("refused"))))
      .then((facts: GoalsChangesFacts) => { if (live) setAsked({ key, facts }); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [forPerson, key]);
  const local = useMemo(() => {
    const ratings = data.metrics.filter((m: Metric) => m.kind === "rating" && !m.archived_at && (all ? !m.hidden_from_lists : widget.metric_ids.includes(m.id)));
    // The page's own series leave Not applicable out, so a change to or from it is not seen here; the note is the one the page was given.
    return rollUpChanges(ratings, data.series, Object.fromEntries(ratings.map((m) => [m.id, data.goals?.[m.id]?.note ?? null])));
  }, [data, all, widget.metric_ids]);
  if (!forPerson) return <GoalsChangesFactsView facts={local} />;
  if (failed) return <p className="p-3 widget-text-sm text-muted-foreground">What changed could not be loaded. Try again in a moment.</p>;
  if (!asked || asked.key !== key) return <div aria-busy="true" aria-label="Loading what changed" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
  return <GoalsChangesFactsView facts={asked.facts} />;
}
