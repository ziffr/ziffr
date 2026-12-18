// A Rating's check-ins over time (GLOSSARY: Rating, Scale, Step, Check-in; spec 0122): one column per period, the last twelve, with a dot at the height of the Step in
// the Step's tone. It replaces the number chart a figure gets, which would draw a Step as a plain number and Not applicable (-1) as a point below every Step.
// Not applicable is a hollow marker on its own row (never a height), a period with no check-in is a gap. Every word is drawn as text (Step labels are untrusted); the
// whole picture has one spoken line that lists the periods and Steps in words. Reads values only through the shared reader (rating-reader.ts). Pure; server only.
import { isNotApplicable } from "@ziffr/core/rating-reader";
import { periodsBetween, shiftPeriod } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";
import { stepWords, type ScaleStepView, type ScaleView } from "@ziffr/core/scale-view";
import { TONE_FILL } from "@/components/scale-bar";
import { PageCard } from "@/components/page-templates";
import { cn } from "@/lib/utils";

/** How many periods the timeline shows at most. */
const TIMELINE_PERIODS = 12;

/** One period of the timeline: a Step (with its height among the Steps, 0 worst to 1 best), Not applicable, or no check-in. `at` is null unless the period holds a Step. */
export type TimelineColumn = { period: string; label: string; state: "step" | "na" | "none"; step: ScaleStepView | null; at: number | null; words: string };

/** The columns of the last periods ending at the latest check-in, oldest first. A value that is Not applicable gets no height, so it can never be plotted as -1; a
 * value that is no Step of the Scale and a period without a check-in are gaps. `short` words a period for the axis, `long` for the tooltip and the spoken line. */
export function timelineColumns(view: ScaleView, values: readonly { period: string; value: number }[], span: Period, words: { short: (p: string) => string; long: (p: string) => string }, most = TIMELINE_PERIODS): TimelineColumn[] {
  if (values.length === 0) return [];
  const byPeriod = new Map(values.map((v) => [v.period, v.value]));
  const periods = values.map((v) => v.period).sort();
  const last = periods.at(-1)!;
  const count = Math.min(most, periodsBetween(periods[0]!, last, span) + 1);
  const n = view.steps.length;
  return Array.from({ length: count }, (_, i) => {
    const period = shiftPeriod(last, span, i - (count - 1));
    const value = byPeriod.get(period);
    const label = words.short(period);
    const named = words.long(period);
    if (value === undefined) return { period, label, state: "none", step: null, at: null, words: `${named}: no check-in` };
    if (isNotApplicable(value)) return { period, label, state: "na", step: null, at: null, words: `${named}: ${view.notApplicable?.label ?? "Not applicable"}` };
    const index = view.steps.findIndex((s) => s.value === value);
    const step = index < 0 ? null : view.steps[index]!;
    if (!step) return { period, label, state: "none", step: null, at: null, words: `${named}: no check-in` };
    return { period, label, state: "step", step, at: n === 1 ? 0.5 : index / (n - 1), words: `${named}: ${stepWords(view, step)}` };
  });
}

/** The picture: Step names (or the two end words of a long Scale) on the left, a dot per period, Not applicable as a hollow circle on its own row beneath. */
export function RatingTimeline({ view, columns, target = null }: { view: ScaleView; columns: TimelineColumn[]; /** The Rating's Target (spec 0122): its Step's height (0 worst to 1 best) and words, drawn as a faint band from that Step up and a line at it. */ target?: { at: number; words: string } | null }) {
  if (columns.length === 0 || view.steps.length === 0) return null;
  const hasNa = columns.some((c) => c.state === "na");
  const spoken = `Check-ins over time, oldest first. ${columns.map((c) => c.words).join("; ")}.${target ? ` Target: ${target.words}.` : ""}`;
  const axis = view.many
    ? [{ key: "best", at: 1, text: view.ends.best }, { key: "worst", at: 0, text: view.ends.worst }]
    : view.steps.map((s, i) => ({ key: String(s.value), at: view.steps.length === 1 ? 0.5 : i / (view.steps.length - 1), text: s.label }));
  return (
    <PageCard title="Over time">
      <div role="img" aria-label={spoken} data-testid="rating-timeline" className="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2 text-[11px] text-muted-foreground">
        <div aria-hidden="true" className="relative h-28">
          {axis.map((a) => <span key={a.key} className="absolute right-0 max-w-full translate-y-1/2 truncate text-right leading-none" style={{ bottom: `calc(0.375rem + (100% - 0.75rem) * ${a.at})` }} title={a.text}>{a.text}</span>)}
        </div>
        <div aria-hidden="true" className="relative flex h-28 min-w-0 gap-0.5 border-b border-border">
          {target && (
            <div data-testid="timeline-target" className="pointer-events-none absolute inset-x-0 top-0 border-b border-dashed border-foreground/40 bg-good/10" style={{ bottom: `calc(0.375rem + (100% - 0.75rem) * ${target.at})` }} />
          )}
          {columns.map((c) => (
            <div key={c.period} title={c.words} data-state={c.state} className="relative min-w-0 flex-1">
              {c.step && c.at !== null && (
                <span data-tone={c.step.tone} className={cn("absolute left-1/2 size-3 -translate-x-1/2 translate-y-1/2 rounded-full", TONE_FILL[c.step.tone])} style={{ bottom: `calc(0.375rem + (100% - 0.75rem) * ${c.at})` }} />
              )}
            </div>
          ))}
        </div>
        {hasNa && (
          <>
            <div aria-hidden="true" className="flex h-5 items-center justify-end leading-none">N/A</div>
            <div aria-hidden="true" className="flex h-5 min-w-0 gap-0.5">
              {columns.map((c) => (
                <div key={c.period} title={c.words} className="flex min-w-0 flex-1 items-center justify-center">
                  {c.state === "na" && <span data-testid="timeline-na" className="size-2.5 rounded-full border-2 border-muted-foreground bg-transparent" />}
                </div>
              ))}
            </div>
          </>
        )}
        <div aria-hidden="true" />
        <div aria-hidden="true" className="mt-1 flex justify-between gap-2">
          <span>{columns[0]!.label}</span>
          {columns.length > 1 && <span className="text-right">{columns.at(-1)!.label}</span>}
        </div>
      </div>
    </PageCard>
  );
}
