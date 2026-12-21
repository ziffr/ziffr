// The Goal tile (GLOSSARY: Goal tile, Rating, Step, Polarity; spec 0122, slice 3): one Rating as a title, its Owner, the latest Step with a colour dot,
// the Scale as a bar with the current Step ringed and the words at both ends, the Step before, the first sentence of the latest note and a small trend.
// Every word is drawn as text (labels and notes are untrusted). The bar is drawn from the Scale held in the Metric the tile is given: a View Link or
// Snapshot holds the Metric as it was, with its Steps, so the bar is the same there and no live data is read into a copy. No meaning line: the tile is a glance.
import type { CanvasData, Metric } from "@ziffr/core/types";
import { goalTileFacts } from "@ziffr/core/goal-tile";
import { isNotApplicable, ratedValues } from "@ziffr/core/rating-reader";
import { periodLabel } from "@ziffr/core/periods";
import { scaleView, stepWords } from "@ziffr/core/scale-view";
import { judgeRatingTarget, ratingTargetStep, ratingTargetWords, RATING_TARGET_VERDICT_TONE, RATING_TARGET_VERDICT_WORDS } from "@ziffr/core/rating-target";
import { ScaleBar, TONE_FILL } from "@/components/scale-bar";

/** A period in short words; a period the Metric's own span cannot name is shown as it is stored. */
function said(period: string, metric: Metric, data: CanvasData): string {
  try { return periodLabel(period, metric.period, data.yearStart, true) || period; } catch { return period; }
}

/** The tile of one Rating Metric, from the data the page holds (a View Link or Snapshot holds only the owner name, the Steps and the note extract). */
export function GoalTile({ metric, data, nameInFrame = false }: { metric: Metric; data: CanvasData; /** The widget frame header already says the Rating's name (no title of its own, or the same words): the tile leaves its own name line out and keeps the name as its accessible name. */ nameInFrame?: boolean }) {
  const points = data.series[metric.slug] ?? [];
  const facts = goalTileFacts(metric, points);
  const view = scaleView(metric.scale, metric.polarity);
  const owner = data.people.find((p) => p.id === metric.owner_id)?.name;
  const note = data.goals?.[metric.id]?.note ?? null;
  // The latest period's answer: Not applicable (no Step to ring) or the latest Step. The series leave that answer out, so the page says it in `goals[id].na`
  // (only for a Rating the viewer sees; a View Link or Snapshot holds just that flag).
  const naNow = data.goals?.[metric.id]?.na === true || isNotApplicable(points.at(-1)?.value);
  const current = naNow ? null : (ratedValues(points).at(-1)?.value ?? null);
  const step = current === null ? undefined : view.steps.find((s) => s.value === current);
  const words = naNow ? (view.notApplicable?.label ?? "Not applicable") : step ? stepWords(view, step) : facts.label;
  const before = naNow ? facts.trend.at(-1) : facts.trend.at(-2);
  const beforeStep = before && view.steps.find((s) => s.label === before.label);
  // The Target is read from the Metric the tile is given, so a Snapshot or frozen View Link shows the Step it had when it was made, never the live one.
  const targetStep = ratingTargetStep(metric);
  const targetWords = ratingTargetWords(metric);
  const target = targetStep !== null && targetWords !== null && view.steps.some((s) => s.value === targetStep) ? { step: targetStep, words: targetWords } : null;
  const verdict = target && !naNow ? judgeRatingTarget(metric, points.at(-1)?.value) : null;
  const targetLine = target && (
    <span data-testid="goal-target" className="break-words widget-text-xs text-muted-foreground">
      Target: {target.words}
      {verdict && <> · <span className="inline-flex items-center gap-1 font-medium text-foreground"><span aria-hidden="true" className={`size-[calc(0.5rem*var(--widget-scale,1))] rounded-full ${TONE_FILL[RATING_TARGET_VERDICT_TONE[verdict]]}`} />{RATING_TARGET_VERDICT_WORDS[verdict]}</span></>}
    </span>
  );
  const beforeLine = before && <span className="break-words widget-text-xs text-muted-foreground">Last {said(before.period, metric, data)}: {beforeStep ? stepWords(view, beforeStep) : before.label}</span>;
  return (
    <div className={`flex h-full min-w-0 flex-col justify-center @[40rem]:items-center @[40rem]:text-center widget-text-sm gap-1.5 p-3 in-data-compact:justify-start in-data-compact:pt-1`} data-testid="goal-tile" {...(nameInFrame ? { role: "group", "aria-label": metric.name } : {})}>
      <div className={`flex min-w-0 items-center gap-2 ${nameInFrame && !words ? "hidden" : ""}`}>
        {nameInFrame ? null : <span className="min-w-0 flex-1 break-words font-semibold text-foreground">{metric.name}</span>}
        {words && (
          <span className="ml-auto flex shrink-0 items-center gap-1.5 text-foreground">
            <span aria-hidden="true" className={`size-[calc(0.625rem*var(--widget-scale,1))] shrink-0 rounded-full ${TONE_FILL[naNow ? "neutral" : facts.tone]}`} data-tone={naNow ? "neutral" : facts.tone} />
            <span>{words}</span>
          </span>
        )}
      </div>
      {owner && <span className="break-words widget-text-xs text-muted-foreground">{owner}</span>}
      <ScaleBar view={view} current={current} now={words ?? undefined} target={target} className="@[40rem]:w-full @[40rem]:max-w-3xl" />
      {targetLine}
      {!words && <span className="widget-text-xs text-muted-foreground">No check-in yet</span>}
      {beforeLine}
      {note && <p className="line-clamp-2 break-words widget-text-xs text-muted-foreground">{note}</p>}
      {facts.trend.length > 1 && (
        <div className="flex items-center gap-[calc(0.25rem*var(--widget-scale,1))]" role="img" aria-label={`Last ${facts.trend.length} periods: ${facts.trend.map((t) => t.label).join(", ")}`}>
          {facts.trend.map((t) => <span key={t.period} aria-hidden="true" className={`size-[calc(0.5rem*var(--widget-scale,1))] rounded-full ${TONE_FILL[t.tone]}`} />)}
        </div>
      )}
    </div>
  );
}
