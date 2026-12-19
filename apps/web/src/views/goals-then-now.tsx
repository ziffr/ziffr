// Then and now (GLOSSARY: Then and now, Goal tile, Rating, Scale, Step; spec 0124 section 7): a slope chart of Ratings that share ONE Scale, the start of the quarter on the
// left and now on the right, one line per Goal in the tone of where it ended, with a dot at each end. Under it a list says the same in words ("from Step to Step"), and the
// Goals that cannot be drawn (one answer, Not applicable) are told in words, so colour and lines are never the only signal. Every word is drawn as text (names and Step
// labels are untrusted); tones come from the core, never from a second rule here. On a live dashboard the facts are asked of the server for this person (the core decides
// which Ratings they may see, even for "all"); a View Link, Snapshot or deck draws the Ratings it was given with the same pure roll-up.
"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { rollUpThenNow, type ThenNowFacts } from "@ziffr/core/goals-then-now-rollup";
import { periodStart } from "@ziffr/core/periods";
import type { GoalTone } from "@ziffr/core/goal-tile";
import { TONE_FILL } from "@/components/scale-bar";

/** The Design Token colour of a tone, for a line (a dot takes the same tone as a class). */
const TONE_STROKE: Record<GoalTone, string> = { good: "var(--good)", bad: "var(--bad)", middling: "var(--warn)", neutral: "var(--muted-foreground)" };
const ROW = 26; // px per Step of height, so a long Scale still reads
const TOP = 8; // percent of the plot kept free above and below, so a dot is never cut off

/** The height of the plot and the place of a Step (percent from the top) by its position on the Scale, worst at the bottom. */
const placeOf = (index: number, n: number): number => TOP + (1 - index / Math.max(1, n - 1)) * (100 - 2 * TOP);

/** The chart and the lists, drawn from facts already read for this person. */
function GoalsThenNowFactsView({ facts }: { facts: ThenNowFacts }) {
  if (!facts.steps) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="goals-then-now">No Goals on this Scale to show yet.</p>;
  const steps = facts.steps;
  const index = new Map(steps.map((s, i) => [s.value, i]));
  const height = Math.max(120, steps.length * ROW);
  const sentence = facts.drawn.map((r) => `${r.name}: ${r.from.words} to ${r.to.words}`).join("; ");
  return (
    <div className="flex h-full min-w-0 flex-col gap-2 overflow-y-auto p-3 widget-text-sm" data-testid="goals-then-now">
      {facts.drawn.length > 0 && (
        <div className="flex gap-2">
          {/* The Step words down the side; at the narrowest phones they are dropped and the list below carries the meaning. */}
          <div aria-hidden className="relative hidden w-20 shrink-0 min-[360px]:block" style={{ height }} data-testid="goals-then-now-axis">
            {steps.map((s, i) => <span key={s.value} className="absolute right-0 max-w-full -translate-y-1/2 break-words text-right text-[11px] leading-tight text-muted-foreground" style={{ top: `${placeOf(i, steps.length)}%` }}>{s.words}</span>)}
          </div>
          <div className="min-w-0 flex-1">
            <div aria-hidden className="flex justify-between px-1 pb-1 widget-text-xs text-muted-foreground"><span>Start of quarter</span><span>Now</span></div>
            <div role="img" aria-label={`Slope chart of ${facts.drawn.length} Goals from the start of the quarter to now. ${sentence}`} className="relative w-full" style={{ height }} data-testid="goals-then-now-chart">
              <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
                {steps.map((s, i) => <line key={s.value} x1="0" x2="100" y1={placeOf(i, steps.length)} y2={placeOf(i, steps.length)} stroke="var(--border)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
                {facts.drawn.map((r) => <line key={r.id} x1="12" x2="88" y1={placeOf(index.get(r.from.value) ?? 0, steps.length)} y2={placeOf(index.get(r.to.value) ?? 0, steps.length)} stroke={TONE_STROKE[r.tone]} strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" data-tone={r.tone} />)}
              </svg>
              {facts.drawn.flatMap((r) => [{ r, end: "from", left: "12%", value: r.from.value }, { r, end: "to", left: "88%", value: r.to.value }]).map(({ r, end, left, value }) => (
                <span key={`${r.id}-${end}`} aria-hidden className={`absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background ${TONE_FILL[r.tone]}`} style={{ left, top: `${placeOf(index.get(value) ?? 0, steps.length)}%` }} />
              ))}
            </div>
          </div>
        </div>
      )}
      {facts.drawn.length === 0 && <p className="text-muted-foreground">No Goal on this Scale has two different answers to compare yet.</p>}
      <ul className="flex flex-col" data-testid="goals-then-now-list">
        {facts.drawn.map((r) => (
          <li key={r.id}>
            <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className="flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-1 py-1 hover:bg-muted/50">
              <span aria-hidden className={`size-[calc(0.625rem*var(--widget-scale,1))] shrink-0 rounded-full ${TONE_FILL[r.tone]}`} />
              <span className="min-w-0 flex-1 break-words"><span className="font-medium text-foreground">{r.name}</span>: {r.from.words} to {r.to.words}{r.startedLater ? " (the first answer after the quarter began)" : ""}</span>
            </Link>
          </li>
        ))}
        {facts.leftOut.map((r) => (
          <li key={r.id}>
            <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className="flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-1 py-1 text-muted-foreground hover:bg-muted/50">
              <span aria-hidden className={`size-[calc(0.625rem*var(--widget-scale,1))] shrink-0 rounded-full ${TONE_FILL.neutral}`} />
              <span className="min-w-0 flex-1 break-words"><span className="font-medium text-foreground">{r.name}</span>: not drawn. {r.words}</span>
            </Link>
          </li>
        ))}
      </ul>
      {facts.more > 0 && <p className="widget-text-xs text-muted-foreground">{facts.more} more Goals on this Scale that you can see are not shown here.</p>}
    </div>
  );
}

/** The Then and now widget: asked of the server on a live dashboard, drawn from the page's own data elsewhere. */
export function GoalsThenNow({ widget, data, forPerson }: { widget: Pick<Widget, "metric_ids" | "settings">; data: CanvasData; forPerson?: boolean }) {
  const all = widget.settings.ratingSource === "all";
  const scale = typeof widget.settings.thenNowScale === "string" ? widget.settings.thenNowScale : "";
  const key = `${all ? "all=1" : `ids=${widget.metric_ids.join(",")}`}&scale=${encodeURIComponent(scale)}`;
  const [asked, setAsked] = useState<{ key: string; facts: ThenNowFacts } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!forPerson) return;
    let live = true;
    setFailed(false);
    fetch(`/api/canvas/goals-then-now?${key}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("refused"))))
      .then((facts: ThenNowFacts) => { if (live) setAsked({ key, facts }); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [forPerson, key]);
  const local = useMemo(() => {
    const ratings = data.metrics.filter((m: Metric) => m.kind === "rating" && !m.archived_at && (all ? !m.hidden_from_lists : widget.metric_ids.includes(m.id)));
    // A copy has no "today": its quarter is the one its latest answer is in.
    const latest = ratings.map((m) => data.series[m.slug]?.at(-1)?.period ?? "").sort().at(-1) ?? "";
    return rollUpThenNow(ratings, data.series, scale || null, latest ? periodStart(latest, "quarter", data.yearStart) : "", 24);
  }, [data, all, widget.metric_ids, scale]);
  if (!forPerson) return <GoalsThenNowFactsView facts={local} />;
  if (failed) return <p className="p-3 widget-text-sm text-muted-foreground">The Goals could not be loaded. Try again in a moment.</p>;
  if (!asked || asked.key !== key) return <div aria-busy="true" aria-label="Loading Goals" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
  return <GoalsThenNowFactsView facts={asked.facts} />;
}
