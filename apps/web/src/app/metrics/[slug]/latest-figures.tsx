// The three numbers that lead a Metric's Overview (GLOSSARY: Observation, Target Series, Attainment). It only words
// what the page passes: the page has checked that this person sees the Metric.
import { attainmentMethodNote, type AttainmentMethod } from "@ziffr/core/attainment-method";
import { attainmentShown, attainmentText, gapText, limitText, summary, type resolverFrom } from "@ziffr/core/compare";
import { formatValue, POLARITY_LABEL, targetStatus } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import Link from "next/link";
import { periodLabel } from "@ziffr/core/periods";
import type { Metric, YearStart } from "@ziffr/core/types";
import { StickyNote } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Change, TargetChip } from "@/components/target-chip";
import { cn } from "@/lib/utils";
import { targetNote, type aboutKind } from "./about-total";

/** The latest value, its change against the period before and the target it is judged by, with its Attainment. */
export function LatestFigures({ addNote, canSetTarget, metric, shown, values, kind, resolve, mark, yearStart, numberStyle, attainmentMethod }: {
  /** The way to add a note on the latest period, drawn quietly in the Latest cell; null where this person may not write one or there is one already. */
  addNote?: { href: string; label: string } | null;
  /** Whether this person may set a target: the tile then offers it where there is none. */
  canSetTarget: boolean;
  metric: Metric;
  /** The Metric as it may go to the browser: a formula names only what this person sees. */
  shown: Metric;
  /** Its values, oldest first. */
  values: { period: string; value: number }[];
  kind: Awaited<ReturnType<typeof aboutKind>>;
  resolve: ReturnType<typeof resolverFrom>;
  /** The mark of a period whose value is not approved yet. */
  mark: (period: string) => React.ReactNode;
  yearStart: YearStart;
  numberStyle: NumberStyle;
  attainmentMethod: AttainmentMethod;
}) {
  const { targets, now } = kind;
  const last = values[values.length - 1];
  const prev = values[values.length - 2];
  const change = last && prev && prev.value !== 0 ? (last.value - prev.value) / Math.abs(prev.value) : null;
  // Attainment of the latest value, worked out as the Comparisons do.
  const judged = summary(metric, resolve, targets, { keys: [], yearStart, attainmentMethod });
  // A total with no target of its own for this period has nothing to be judged by.
  const noTarget = kind.addedUp && !now.fromSeries;
  const limit = !noTarget && judged.target && judged.value !== undefined ? limitText(metric, judged.value, judged.target, numberStyle, 1) : null;
  const attainment = noTarget ? null : limit ?? (attainmentShown(judged.attainment) ? `${attainmentText(judged.attainment, numberStyle, 1)} of target` : judged.gap !== null ? gapText(metric, judged.gap, numberStyle) : null);
  const judgedBy = { ...shown, target_min: now.min, target_max: now.max };
  const unapproved = Boolean(last) && kind.unapproved.includes(last.period);
  const explain = targetNote(metric, now.fromSeries ? now.period : undefined, targets.length > 0, yearStart, numberStyle);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {/* One strip, three equal cells with equal hairlines: side by side from 640 px, stacked on a phone. */}
      <div role="group" aria-label="The latest numbers" className="border-y border-border">
        <dl className="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Cell label={last ? `Latest, ${periodLabel(last.period, metric.period, yearStart)}` : "Latest"}
            note={last && (unapproved || targetStatus(judgedBy, last.value)) ? <>{unapproved && mark(last.period)}<TargetChip numberStyle={numberStyle} metric={judgedBy} value={last.value} /></> : undefined}
            foot={addNote && <Link href={addNote.href} className={cn(buttonVariants({ variant: "link", size: "sm" }), "-ml-2.5 min-h-11 md:min-h-8")}><StickyNote aria-hidden /> Add note on {addNote.label}</Link>}>
            {last ? formatValue(metric, last.value, numberStyle) : "–"}
          </Cell>
          <Cell label={prev ? `Change vs. ${periodLabel(prev.period, metric.period, yearStart)}` : "Change vs. previous period"} note={prev && <span className="fig">{last.value > prev.value ? "+" : ""}{formatValue(metric, last.value - prev.value, numberStyle)}</span>}>
            {prev ? <Change numberStyle={numberStyle} pct={change} size="size-6" /> : <span className="text-sm font-normal text-muted-foreground">Shows from the second value.</span>}
          </Cell>
          <Cell label={`Target, ${POLARITY_LABEL[metric.polarity].toLowerCase()}`} note={attainment && <span title={limit === null ? attainmentMethodNote(judged.method) : undefined} className={cn("fig font-medium", judged.onTarget !== null && (judged.onTarget ? "text-good" : "text-destructive"))}>{attainment}</span>}>
            {noTarget || now.words === "No target" ? (canSetTarget ? <Link href="?tab=targets" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline md:min-h-0">Set a target</Link> : <span className="text-sm font-normal text-muted-foreground">No target</span>) : now.words}
          </Cell>
        </dl>
      </div>
      {/* Where the target comes from: one quiet line under the strip, not inside the Target cell. */}
      {explain && <p className="px-1 text-xs text-muted-foreground">{explain}</p>}
    </div>
  );
}

/** One cell of the strip: a small label, the big value, one line that judges it, and an optional quiet action at the foot. */
function Cell({ label, note, foot, children }: { label: React.ReactNode; note?: React.ReactNode; foot?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 py-4 sm:px-4 sm:first:pl-0 sm:last:pr-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd data-figure className="text-2xl leading-tight font-bold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-3xl">{children}</dd>
      {note && <dd className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">{note}</dd>}
      {foot && <dd className="mt-auto">{foot}</dd>}
    </div>
  );
}
