// The three numbers that lead a Metric's Overview (GLOSSARY: Observation, Target Series, Attainment). It only words
// what the page passes: the page has checked that this person sees the Metric.
import { attainmentMethodNote, type AttainmentMethod } from "@ziffr/core/attainment-method";
import { attainmentShown, attainmentText, gapText, limitText, summary, type resolverFrom } from "@ziffr/core/compare";
import { formatValue, POLARITY_LABEL, targetStatus } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import Link from "next/link";
import { periodLabel } from "@ziffr/core/periods";
import type { Metric, YearStart } from "@ziffr/core/types";
import { Figure, Figures } from "@/components/page-templates";
import { Change, TargetChip } from "@/components/target-chip";
import { cn } from "@/lib/utils";
import { targetNote, type aboutKind } from "./about-total";

/** The latest value, its change against the period before and the target it is judged by, with its Attainment. */
export function LatestFigures({ canSetTarget, metric, shown, values, kind, resolve, mark, yearStart, numberStyle, attainmentMethod }: {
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
  return (
    <Figures label="The latest numbers">
      <Figure label={last ? `Latest, ${periodLabel(last.period, metric.period, yearStart)}` : "Latest"}
        note={last && (unapproved || targetStatus(judgedBy, last.value)) ? <>{unapproved && mark(last.period)}<TargetChip numberStyle={numberStyle} metric={judgedBy} value={last.value} /></> : undefined}>
        {last ? formatValue(metric, last.value, numberStyle) : "–"}
      </Figure>
      <Figure label={prev ? `Change vs. ${periodLabel(prev.period, metric.period, yearStart)}` : "Change vs. previous period"} note={prev && <span className="fig">{last.value > prev.value ? "+" : ""}{formatValue(metric, last.value - prev.value, numberStyle)}</span>}>
        {prev ? <Change numberStyle={numberStyle} pct={change} size="size-6" /> : <span className="text-sm font-normal text-muted-foreground">Shows from the second value.</span>}
      </Figure>
      <Figure label={`Target, ${POLARITY_LABEL[metric.polarity].toLowerCase()}`} note={<>
        {attainment && <span title={limit === null ? attainmentMethodNote(judged.method) : undefined} className={cn("fig font-medium", judged.onTarget !== null && (judged.onTarget ? "text-good" : "text-destructive"))}>{attainment}</span>}
        <span>{targetNote(metric, now.fromSeries ? now.period : undefined, targets.length > 0, yearStart, numberStyle)}</span>
      </>}>
        {noTarget || now.words === "No target" ? (canSetTarget ? <Link href="?tab=targets" className="text-sm font-medium text-primary underline-offset-4 hover:underline">Set a target</Link> : <span className="text-sm font-normal text-muted-foreground">No target</span>) : now.words}
      </Figure>
    </Figures>
  );
}
