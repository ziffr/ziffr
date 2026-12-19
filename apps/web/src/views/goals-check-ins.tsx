// The Check-in status view (GLOSSARY: Check-in status, Check-in, Goal; spec 0124 section 6): a progress line, then each Goal as a row of at least 44 px that opens
// the Metric page, with who is expected and the state in words ("Done Tue", "Due today", "3 days late"); on a phone the words sit under the name. State is never
// colour alone, and every word is drawn as text (names are untrusted). On a live dashboard the server decides which Goals and which people this person sees. A
// Snapshot or deck draws counts only (checkInCounts): it carries no schedule and must not say who is late.
"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { checkInCounts, progressLine, type CheckInFacts } from "@ziffr/core/check-in-words";

/** Who is expected, as one line: the names this viewer may see, then "+N". Empty when none may be named. */
export const whoLine = (who: string[], more: number): string => (who.length ? `${who.join(", ")}${more > 0 ? ` +${more}` : ""}` : "");

/** The Check-in status drawn from facts already read for this person. */
export function CheckInFactsView({ facts }: { facts: CheckInFacts }) {
  if (!facts.rows.length) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="goals-check-ins">No Goals to show yet.</p>;
  return (
    <div className="flex h-full min-w-0 flex-col gap-2 overflow-y-auto p-3 widget-text-sm" data-testid="goals-check-ins">
      <p className="font-medium" data-testid="goals-check-ins-progress">{progressLine(facts.done, facts.total)}</p>
      <ul className="flex flex-col">
        {facts.rows.map((r) => {
          const who = whoLine(r.who, r.whoMore);
          return (
            <li key={r.id}>
              <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className="flex min-h-11 flex-col justify-center gap-0.5 rounded-[var(--radius-control)] px-1 py-1 hover:bg-muted/50 sm:flex-row sm:items-center sm:gap-2">
                <span className="min-w-0 flex-1 break-words">
                  {r.name}
                  {who && <span className="block widget-text-xs text-muted-foreground">{who}</span>}
                </span>
                <span className={`break-words widget-text-xs sm:max-w-[45%] sm:shrink-0 sm:text-right sm:text-sm ${r.state === "late" ? "font-semibold text-foreground" : "text-muted-foreground"}`} data-state={r.state}>{r.words}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {facts.more > 0 && <p className="widget-text-xs text-muted-foreground">{facts.more} more Goals you can see are not shown here.</p>}
    </div>
  );
}

/** What a Snapshot or deck draws: the count alone, no Goal's name, no person. */
export function CheckInCountsView({ done, total }: { done: number; total: number }) {
  return <p className="p-3 widget-text-sm font-medium" data-testid="goals-check-ins-counts">{total ? `${done} of ${total} checked in` : "No Goals to count yet."}</p>;
}

/** The Check-in status widget: asked of the server on a live dashboard; counts only elsewhere. */
export function GoalsCheckIns({ widget, data, forPerson }: { widget: Pick<Widget, "metric_ids" | "settings">; data: CanvasData; forPerson?: boolean }) {
  const all = widget.settings.ratingSource === "all";
  const key = all ? "all=1" : `ids=${widget.metric_ids.join(",")}`;
  const [asked, setAsked] = useState<{ key: string; facts: CheckInFacts } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!forPerson) return;
    let live = true;
    setFailed(false);
    fetch(`/api/canvas/goals-check-ins?${key}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("refused"))))
      .then((facts: CheckInFacts) => { if (live) setAsked({ key, facts }); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [forPerson, key]);
  const counts = useMemo(() => {
    const ratings = data.metrics.filter((m: Metric) => m.kind === "rating" && !m.archived_at && (all ? !m.hidden_from_lists : widget.metric_ids.includes(m.id)));
    return checkInCounts(ratings, data.series);
  }, [data, all, widget.metric_ids]);
  if (!forPerson) return <CheckInCountsView {...counts} />;
  if (failed) return <p className="p-3 widget-text-sm text-muted-foreground">The check-ins could not be loaded. Try again in a moment.</p>;
  if (!asked || asked.key !== key) return <div aria-busy="true" aria-label="Loading check-ins" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
  return <CheckInFactsView facts={asked.facts} />;
}
