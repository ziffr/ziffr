// Streak (GLOSSARY: Streak, Target, Attainment; spec 0126): per Metric with a Target, the last 12 finished periods as marks (on target, close, off target, or an empty ring where there is no
// value or no Target), the run of periods on target and the longest run with its year. Every verdict is the core's (streak.ts), worked out from the data this widget already holds for this
// viewer: only Metrics they may see are in it, so a hidden Metric leaves no row, no name and no gap; final values only (a value awaiting Approval and the period under way are left out);
// "today" is the data's own day, so a Snapshot or frozen View Link keeps its date. A mark is a glyph AND a word for a screen reader, never colour alone. Names are untrusted: drawn as text.
"use client";
import Link from "next/link";
import { useMemo } from "react";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { periodLabel, periodStart, type Span } from "@ziffr/core/periods";
import { hasTarget, STREAK_MAX, streakOf, type Run, type StreakFacts, type StreakMark, type Verdict } from "@ziffr/core/streak";

const MARK: Record<Verdict, { glyph: string; word: string; tone: string }> = {
  met: { glyph: "✓", word: "on target", tone: "text-good" },
  close: { glyph: "–", word: "close to target", tone: "text-muted-foreground" },
  missed: { glyph: "✕", word: "off target", tone: "text-bad" },
  none: { glyph: "○", word: "no verdict", tone: "text-muted-foreground" },
};

const times = (n: number) => `${n} in a row`;

/** The words for the run of periods on target now. */
const currentWords = (f: StreakFacts): string => (f.current ? `${times(f.current.length)} on target` : f.marks.every((m) => m.verdict === "none") ? "Nothing to judge yet" : "Not on target in the latest period");

/** The words for the longest run, with the year it ended in. */
const longestWords = (r: Run | null): string | null => (r ? `Longest: ${times(r.length)}, ending in ${r.to.slice(0, 4)}` : null);

/** One mark: a glyph with its words for a screen reader and for a pointer. */
function Mark({ mark, span, yearStart }: { mark: StreakMark; span: Span; yearStart: CanvasData["yearStart"] }) {
  const m = MARK[mark.verdict];
  const words = `${periodLabel(mark.period, span, yearStart)}: ${mark.why ?? m.word}`;
  return (
    <li role="img" aria-label={words} title={words} data-verdict={mark.verdict} className={`flex h-8 items-center justify-center text-lg font-bold leading-none ${m.tone}`}>
      <span aria-hidden>{m.glyph}</span>
    </li>
  );
}

/** The Streak of Metrics, drawn from the page's own data. */
export function Streak({ widget, data }: { widget: Pick<Widget, "metric_ids">; data: CanvasData }) {
  const rows = useMemo(() => {
    // Final values of finished periods only; "today" is the data's own day (a Snapshot's, a frozen View Link's or the live page's Workspace day), never the browser's UTC day: with no day the latest period counts as under way.
    const today = data.today;
    return widget.metric_ids
      .map((id) => data.metrics.find((m) => m.id === id))
      .filter((m): m is Metric => !!m && m.kind !== "rating" && !m.archived_at && !m.inputs_withheld)
      .slice(0, STREAK_MAX)
      .map((m) => {
        const targets = data.targets[m.id];
        if (!hasTarget(m, targets)) return { m, facts: null };
        // No day: a day far ahead would count every period finished, so use the latest period with a value as the one under way.
        const points = data.series[m.slug] ?? [];
        const running = today ? periodStart(today, m.period as Span, data.yearStart) : points.reduce((late, p) => (p.period > late ? p.period : late), "");
        const waiting = new Set(data.pending?.[m.id] ?? []);
        const finished = points.filter((p) => !waiting.has(p.period) && p.period < running);
        return { m, facts: streakOf(m, finished, targets, { today: today ?? running, yearStart: data.yearStart, method: data.attainmentMethod }) };
      });
  }, [data, widget.metric_ids]);
  if (!rows.length) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="streak">There is no Metric here that you may see.</p>;
  return (
    <ul className="flex h-full min-w-0 flex-col gap-3 overflow-y-auto p-3 widget-text-sm" data-testid="streak">
      {rows.map(({ m, facts }) => (
        <li key={m.id} className="min-w-0 border-t border-border pt-2 first:border-t-0 first:pt-0">
          <Link href={`/metrics/${encodeURIComponent(m.slug)}`} className="flex min-h-11 flex-col justify-center rounded-[var(--radius-control)] px-1 hover:bg-muted/50">
            <span className="block break-words font-medium text-foreground">{m.name}</span>
            <span className="block break-words widget-text-xs text-muted-foreground">{facts ? currentWords(facts) : "No Target is set, so there is nothing to count."}</span>
          </Link>
          {facts && (
            <>
              {/* Two rows of six on a phone and a narrow card, one row of twelve once the card has room. */}
              <ol className="grid grid-cols-6 @min-[30rem]:grid-cols-12" aria-label={`Last ${facts.marks.length} periods, oldest first`}>
                {facts.marks.map((mark) => <Mark key={mark.period} mark={mark} span={m.period as Span} yearStart={data.yearStart} />)}
              </ol>
              <p className="widget-text-xs text-muted-foreground">
                {[longestWords(facts.longest), facts.empty > 0 ? `${facts.empty} without a value or Target, not counted as misses` : null].filter(Boolean).join(". ")}
              </p>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
