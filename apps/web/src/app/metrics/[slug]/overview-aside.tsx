// What stands beside a Metric's Overview (GLOSSARY: Action, Breakdown, Observation): what waits on someone, how the
// latest total splits, and the last values. It shows only what the page passes: Actions this person may read and
// values of a Metric they see.
import Link from "next/link";
import { approvalQuestionForWeb } from "@ziffr/core/approval-question";
import { formatNumber, formatPercent, formatValue } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import { periodLabel } from "@ziffr/core/periods";
import type { Metric, YearStart } from "@ziffr/core/types";
import { CardMore, PageCard } from "@/components/page-templates";
import { SegmentLinks } from "@/components/segment-links";
import { countryCode } from "@/lib/countries";
import { periodRecordUrl } from "@/lib/period-record-url";
import type { readableActions } from "@/lib/access";

/** The Breakdown the page shows: the period asked for in `bp` if it has one, else the latest, and whether its rows add up. */
export function breakdownShown(byPeriod: Record<string, { label: string; value: number }[]>, bp: string | undefined, all: { period: string; value: number }[]) {
  const periods = Object.keys(byPeriod).sort();
  const period = bp && byPeriod[bp] ? bp : periods[periods.length - 1];
  const rows = period ? [...byPeriod[period]].sort((a, b) => b.value - a.value) : [];
  const sum = rows.reduce((a, r) => a + r.value, 0);
  const total = all.find((p) => p.period === period)?.value ?? null;
  // Rows that add up to nothing have no shares: 0 of 0 would show as "NaN %".
  const adds = total !== null && sum !== 0 && Math.abs(sum - total) <= Math.abs(total) * 0.02;
  return { periods, period, rows, sum, total, adds };
}

type Action = Awaited<ReturnType<typeof readableActions>>[number];

/**
 * The open Actions about a Metric, three at most; nothing when none is open. The page places it twice, each copy hidden
 * (`display: none`, so from screen readers too) where the other shows: reading order stays what is seen.
 */
export function OpenQuestions({ metric, open, people, yearStart, className }: {
  metric: Metric;
  /** The open Actions this person may read, newest period first. */
  open: Action[];
  people: Record<string, { name: string }>;
  yearStart: YearStart;
  /** Says at which width this copy is hidden. */
  className: string;
}) {
  if (open.length === 0) return null;
  return (
    <PageCard title="Open questions and tasks" className={className} cardClassName="bg-ring/8">
      <ul className="flex flex-col divide-y divide-border">
        {open.slice(0, 3).map((a) => (
          <li key={a.id}>
            <Link href={`/actions/${a.id}`} className="flex min-h-11 flex-col justify-center py-1.5 text-sm no-underline hover:underline">
              <span className="font-medium">{approvalQuestionForWeb(a.question)}</span>
              <span className="text-xs text-muted-foreground">{periodLabel(a.period_start, metric.period, yearStart, true)}{a.breakdown_label ? `, on ${a.breakdown_label}` : ""} · Assigned to {people[a.assignee_id]?.name ?? "someone"}</span>
            </Link>
          </li>
        ))}
      </ul>
      <CardMore href="?tab=history">All questions and tasks</CardMore>
    </PageCard>
  );
}

/** The cards beside the Overview, each only where it has something to show. */
export function OverviewAside({ metric, open, people, breakdown, setup, latest, yearStart, numberStyle }: {
  metric: Metric;
  /** The open Actions, newest period first. */
  open: Action[];
  people: Record<string, { name: string }>;
  /** The Breakdown card, null for a Metric that has none; it comes as an element so the page can stream it after the headline. */
  breakdown: React.ReactNode;
  /** The "How this Metric works" card, last in the aside; it hides itself on a phone, where the page shows it under the figures. */
  setup?: React.ReactNode;
  /** The values, oldest first, with the periods not approved yet. Null where there is nothing to list. */
  latest: { values: { period: string; value: number }[]; pending: string[]; mark: (period: string) => React.ReactNode } | null;
  yearStart: YearStart;
  numberStyle: NumberStyle;
}) {
  return (
    <>
      {/* From 768 px the questions stand here; on a phone the page shows them under the chart instead. */}
      <OpenQuestions metric={metric} open={open} people={people} yearStart={yearStart} className="max-md:hidden" />
      {breakdown}
      {latest && (
        <PageCard title="Latest values">
          {/* Reads like the chart: oldest on top, newest at the bottom. */}
          <ul className="flex flex-col divide-y divide-border text-sm">
            {latest.values.slice(-5).map((p) => (
              <li key={p.period} className="flex items-center justify-between gap-3 py-1.5 max-md:py-0">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2"><Link href={periodRecordUrl(metric.slug, p.period)} className="hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center">{periodLabel(p.period, metric.period, yearStart)}</Link>{latest.pending.includes(p.period) && latest.mark(p.period)}</span>
                <span className="fig shrink-0 whitespace-nowrap">{formatValue(metric, p.value, numberStyle)}</span>
              </li>
            ))}
          </ul>
          <CardMore href="?tab=history">All history</CardMore>
        </PageCard>
      )}
      {setup}
    </>
  );
}

/** The Breakdown card beside the Overview: one period's rows, largest first, and the periods to switch to. */
export function BreakdownCard({ metric, breakdown, yearStart, numberStyle }: {
  metric: Metric;
  breakdown: ReturnType<typeof breakdownShown> & { href: (period: string) => string };
  yearStart: YearStart;
  numberStyle: NumberStyle;
}) {
  return (
    <PageCard title="Breakdown" action={breakdown.periods.length > 0 && <SegmentLinks label="Breakdown period" items={breakdown.periods.slice(-6).map((p) => ({ label: periodLabel(p, metric.period, yearStart, true), href: breakdown.href(p), on: p === breakdown.period }))} />}>
      {breakdown.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No breakdown yet. Add rows with the next value on the form, or send one line per row, such as <code className="fig">Germany {formatNumber(61200, 0, numberStyle)}</code>.</p>
      ) : (
        <BreakdownBars rows={breakdown.rows.map((r) => ({ label: r.label, value: r.value, words: formatValue(metric, r.value, numberStyle), share: breakdown.adds ? formatPercent((r.value / breakdown.sum) * 100, numberStyle) : null }))} />
      )}
      {breakdown.rows.length > 0 && breakdown.total !== null && !breakdown.adds && (
        <p className="mt-3 text-xs text-muted-foreground">
          These rows don’t add up to the total ({formatValue(metric, breakdown.total, numberStyle)}); the total stays the metric’s value{metric.format === "percent" ? ", as rates don’t add up" : ""}.
        </p>
      )}
    </PageCard>
  );
}

/** A Breakdown's rows (GLOSSARY: Breakdown), largest first, each with a bar against the largest. */
function BreakdownBars({ rows }: { rows: { label: string; value: number; words: string; share: string | null }[] }) {
  const largest = Math.max(...rows.map((r) => Math.abs(r.value)));
  return (
    <ul className="flex flex-col gap-2.5 text-sm">
      {rows.map((r) => {
        const code = countryCode(r.label);
        return (
          <li key={r.label}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {code && <img src={`/flags/${code}.svg`} alt="" className="h-3 w-4 shrink-0 rounded-[2px] object-cover" />}
                {r.label}
              </span>
              <span className="fig text-right whitespace-nowrap">{r.words}{r.share && <span className="text-muted-foreground"> · {r.share}</span>}</span>
            </div>
            {largest > 0 && <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-chart-1" style={{ width: `${(Math.abs(r.value) / largest) * 100}%` }} /></div>}
          </li>
        );
      })}
    </ul>
  );
}
