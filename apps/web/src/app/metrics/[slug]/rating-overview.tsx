// What a Rating's Metric page leads with (GLOSSARY: Rating, Scale, Step, Check-in; spec 0122): its latest Step as a word with a tone dot, the whole Scale as
// a bar with that Step ringed, and what every Step means; then the last check-ins. A Rating has no figure, Target, Breakdown or sum, so none of those
// is drawn. Tones come from `scaleView` and `TONE_FILL`, never from a second rule. It words what the page passes: the page has checked that this person
// sees the Metric and its notes (the core's note reads decide which notes come here). Server only; nothing here reaches a View Link.
import type { ReactNode } from "react";
import { isNotApplicable } from "@ziffr/core/rating-reader";
import { firstSentence } from "@ziffr/core/goal-tile";
import { judgeRatingTarget, ratingTargetStep, ratingTargetWords, RATING_TARGET_VERDICT_TONE, RATING_TARGET_VERDICT_WORDS, type RatingTargetVerdict } from "@ziffr/core/rating-target";
import { scaleView, stepWords, type ScaleStepView, type ScaleView } from "@ziffr/core/scale-view";
import { ScaleBar, TONE_FILL } from "@/components/scale-bar";
import { Card, CardContent } from "@/components/ui/card";
import { PageCard } from "@/components/page-templates";
import { AddNote } from "./add-note";
import { RatingTimeline, timelineColumns } from "./rating-timeline";
import type { Period } from "@ziffr/core/types";
import { cn } from "@/lib/utils";

/** One check-in as the page words it: the period's name, the stored Step number (-1 is Not applicable) and, where this person may read one, its note. */
export type CheckInRow = { label: string; value: number; note?: string | null };

const NOT_APPLICABLE_WORDS = "Not applicable";

const Dot = ({ step }: { step: ScaleStepView }) => <span aria-hidden="true" data-tone={step.tone} className={cn("size-3 shrink-0 rounded-full", TONE_FILL[step.tone])} />;

/** The words of a stored value on this Scale: its Step's words, "Not applicable" for the reserved value, or the bare number for one that is no Step. */
function wordsOf(view: ScaleView, value: number): { text: string; step: ScaleStepView | null } {
  if (isNotApplicable(value)) return { text: view.notApplicable?.label ?? NOT_APPLICABLE_WORDS, step: null };
  const step = view.steps.find((s) => s.value === value) ?? null;
  return { text: step ? stepWords(view, step) : String(value), step };
}

/** "The Scale": every Step with its meaning and the current one marked; for a long Scale only its two ends. */
function Legend({ view, current, target = null, bare = false }: { view: ScaleView; current: number | null; /** The Target's Step number, marked "target" in the list. */ target?: number | null; /** Without its own heading, where a label already names it (the Settings tab). */ bare?: boolean }) {
  if (view.steps.length === 0) return null;
  const first = view.steps[0]!;
  const last = view.steps.at(-1)!;
  return (
    <div>
      {!bare && <p className="text-xs text-muted-foreground">The Scale</p>}
      {view.many ? (
        <ul className="mt-1.5 grid gap-1.5 text-sm">
          <li><b className="font-medium">{first.value}</b> = {view.ends.worst}</li>
          <li><b className="font-medium">{last.value}</b> = {view.ends.best}</li>
        </ul>
      ) : (
        <ul className="mt-1.5 grid gap-1.5 text-sm" data-testid="scale-legend">
          {view.steps.map((s) => (
            <li key={s.value} data-current={s.value === current ? "true" : undefined} className={cn("grid grid-cols-[0.75rem_1fr] items-start gap-2.5 [overflow-wrap:anywhere]", s.value === current ? "text-foreground" : "text-muted-foreground")}>
              <span className="mt-1"><Dot step={s} /></span>
              <span><b className="font-medium text-foreground">{s.label}</b>{s.meaning && <> · {s.meaning}</>}{s.value === current && <span className="text-muted-foreground"> · now</span>}{s.value === target && <span className="text-muted-foreground"> · target</span>}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The Scale on the Settings tab, read only: every Step with its meaning (a long Scale its two ends). It cannot be changed once the Rating exists. */
export function ScaleSettings({ scale, polarity, target = null }: { scale: unknown; polarity: string; target?: number | null }) {
  return <Legend view={scaleView(scale, polarity)} current={null} target={target} bare />;
}

/** The Rating's own "Latest": the Step (or "Not applicable", or a plain "No check-in yet"), the Scale bar with the Step ringed and the legend.
 * `checkIn` is the Check in button, only given to someone who submits it; `status` is the mark of a value not approved yet. */
export function RatingLatest({ view, latest, before, checkIn, status, target = null, addNote }: { addNote?: { href: string; label: string } | null; view: ScaleView; latest: CheckInRow | null; before: CheckInRow | null; checkIn?: ReactNode; status?: ReactNode; /** The Rating's Target (spec 0122): its Step number, words ("On track or better") and, for the latest check-in, whether it was reached (none for Not applicable). */ target?: { step: number; words: string; verdict: RatingTargetVerdict | null } | null }) {
  const now = latest ? wordsOf(view, latest.value) : null;
  const ringed = now?.step?.value ?? null;
  return (
    <Card role="group" aria-label="The latest check-in">
      <CardContent className="grid min-w-0 gap-4">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{latest ? `Latest, ${latest.label}` : "Latest"}</p>
          {now ? (
            <p data-testid="rating-now" className="mt-1 flex flex-wrap items-center gap-2.5 text-3xl font-bold tracking-tight [overflow-wrap:anywhere]">
              {now.step && <Dot step={now.step} />}{now.text}{status}
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">No check-in yet.</p>
          )}
          {target && (
            <p data-testid="rating-target" className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">
              Target: {target.words}
              {target.verdict && <> · <span data-tone={RATING_TARGET_VERDICT_TONE[target.verdict]} className="inline-flex items-center gap-1.5 font-medium text-foreground"><span aria-hidden="true" className={cn("size-2 rounded-full", TONE_FILL[RATING_TARGET_VERDICT_TONE[target.verdict]])} />{RATING_TARGET_VERDICT_WORDS[target.verdict]}</span></>}
            </p>
          )}
          {before && <p data-testid="rating-before" className="mt-1 text-xs text-muted-foreground">Was {wordsOf(view, before.value).text} in {before.label}</p>}
          {addNote && <AddNote {...addNote} />}
        </div>
        <ScaleBar view={view} current={ringed} now={now?.text} target={target} />
        <Legend view={view} current={ringed} target={target?.step ?? null} />
        {!latest && checkIn}
      </CardContent>
    </Card>
  );
}

/** The last check-ins, newest first: the period, its Step with a tone dot and the first sentence of its note. A short list, so no sideways scroll on a phone. */
export function RatingHistory({ view, rows }: { view: ScaleView; rows: CheckInRow[] }) {
  if (rows.length === 0) return null;
  return (
    <PageCard title="Check-ins">
      <ul className="divide-y divide-border text-sm" data-testid="rating-history">
        {rows.map((r) => {
          const { text, step } = wordsOf(view, r.value);
          const note = firstSentence(r.note);
          return (
            <li key={r.label} className="grid gap-0.5 py-2 first:pt-0 last:pb-0 sm:grid-cols-[9rem_1fr] sm:gap-3">
              <span className="text-muted-foreground">{r.label}</span>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span className="inline-flex items-center gap-2 font-medium">{step && <Dot step={step} />}{text}</span>
                {note && <span className="block text-muted-foreground">{note}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </PageCard>
  );
}

/** How many check-ins a Rating's Overview lists. */
const CHECK_INS_LISTED = 8;

/** What the note read of a Metric's Overview asks for: for a Rating the periods of its listed check-ins (so their notes are read through the same core read the
 * History tab uses), for any other Metric the rows it lists. */
export function noteReadFor(metric: { kind?: string | null }, points: { period: string; value: number }[], rows: { id: number; period_start: string }[], checkIns: { period: string; value: number }[] | null = null) {
  if (metric.kind !== "rating") return { history: false, rows, points };
  const listed = checkIns ?? points; // The check-ins as recorded (Not applicable among them) where the page has read them.
  return { history: true, rows: listed.slice(-CHECK_INS_LISTED).map((p) => ({ id: 0, period_start: p.period })), points: listed };
}

/** The two blocks of a Rating's Overview, drawn from its values (oldest first) and the notes the core gave this person. `mark` is the mark of a value not approved yet;
 * `offer` is the Check in button's offer, only for someone who submits the Rating. */
export function ratingBlocks(metric: { scale?: unknown; polarity: string; period: Period; target_min?: unknown; target_max?: unknown }, words: { period: (start: string) => string; short: (start: string) => string; unapproved: (start: string) => ReactNode }, checkIns: { period: string; value: number }[] | null, notes: Record<string, { words: string }[]> | undefined, button: ReactNode, addNote: { href: string; label: string } | null = null): { latest: ReactNode; history: ReactNode; timeline: ReactNode } {
  const values = checkIns ?? [];
  const view = scaleView(metric.scale, metric.polarity);
  const row = (p: { period: string; value: number } | undefined): CheckInRow | null => (p ? { label: words.period(p.period), value: p.value, note: notes?.[p.period]?.[0]?.words ?? null } : null);
  const last = values.at(-1);
  const step = ratingTargetStep(metric);
  const targetWords = ratingTargetWords(metric);
  const target = step !== null && targetWords !== null && view.steps.some((s) => s.value === step) ? { step, words: targetWords } : null;
  // The Step's height on the timeline: its place among the Steps, worst (0) to best (1), as the dots use.
  const targetAt = target ? view.steps.findIndex((s) => s.value === target.step) / Math.max(1, view.steps.length - 1) : null;
  return {
    latest: <RatingLatest view={view} latest={row(last)} before={row(values.at(-2))} status={last ? words.unapproved(last.period) : undefined} checkIn={button} addNote={addNote} target={target ? { ...target, verdict: judgeRatingTarget(metric, last?.value) } : null} />,
    history: <RatingHistory view={view} rows={values.slice(-CHECK_INS_LISTED).reverse().map((p) => row(p)!)} />,
    // The picture of the check-ins over time: Steps by height, never the number chart (Not applicable is -1 there).
    timeline: <RatingTimeline view={view} columns={timelineColumns(view, values, metric.period, { short: words.short, long: words.period })} target={target && targetAt !== null ? { at: view.steps.length === 1 ? 0.5 : targetAt, words: target.words } : null} />,
  };
}
