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
import { ScaleGauge } from "@/components/scale-gauge";

/** A period in short words; a period the Metric's own span cannot name is shown as it is stored. */
function said(period: string, metric: Metric, data: CanvasData): string {
  try { return periodLabel(period, metric.period, data.yearStart, true) || period; } catch { return period; }
}

/** The tile of one Rating Metric, from the data the page holds (a View Link or Snapshot holds only the owner name, the Steps and the note extract). */
export function GoalTile({ metric, data, scaleAs = "bar", nameInFrame = false }: { metric: Metric; data: CanvasData; /** How the Scale is drawn (widget setting, spec 0124); the gauge only from three Steps up. */ scaleAs?: "bar" | "gauge"; /** The widget frame header already says the Rating's name (no title of its own, or the same words): the tile leaves its own name line out and keeps the name as its accessible name. */ nameInFrame?: boolean }) {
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
  // The gauge replaces only the Scale bar, and only for a Scale of three Steps or more (a Yes/No Rating keeps the bar). Its words stand under the needle:
  // the Step in words, "4 of 5" where the Scale has no words of its own, "No check-in yet" or "Not applicable" without a Step.
  const gauge = scaleAs === "gauge" && view.steps.length >= 3;
  const gaugeWords = naNow ? words : step ? (step.label.trim() === "" || /^\d+$/.test(step.label.trim()) ? `${step.label.trim() || step.value} of ${view.steps.length}` : words) : "No check-in yet";
  // The target and the period before are lines of their own under a bar; beside a gauge they stand under the words, as in the approved mock-up.
  const targetLine = target && (
    <span data-testid="goal-target" className="break-words widget-text-xs text-muted-foreground">
      Target: {target.words}
      {verdict && <> · <span className="inline-flex items-center gap-1 font-medium text-foreground"><span aria-hidden="true" className={`size-[calc(0.5rem*var(--widget-scale,1))] rounded-full ${TONE_FILL[RATING_TARGET_VERDICT_TONE[verdict]]}`} />{RATING_TARGET_VERDICT_WORDS[verdict]}</span></>}
    </span>
  );
  const beforeLine = before && <span className="break-words widget-text-xs text-muted-foreground">Last {said(before.period, metric, data)}: {beforeStep ? stepWords(view, beforeStep) : before.label}</span>;
  return (
    <div className={`flex h-full min-w-0 flex-col justify-center @[40rem]:items-center @[40rem]:text-center widget-text-sm ${gauge ? "gap-1 p-2 @[22rem]:gap-1.5 @[22rem]:p-3" : "gap-1.5 p-3"}`} data-testid="goal-tile" {...(nameInFrame ? { role: "group", "aria-label": metric.name } : {})}>
      <div className={`flex min-w-0 items-center gap-2 ${nameInFrame && (!words || gauge) ? "hidden" : ""}`}>
        {nameInFrame ? null : <span className="min-w-0 flex-1 break-words font-semibold text-foreground">{metric.name}</span>}
        {words && !gauge && (
          <span className="ml-auto flex shrink-0 items-center gap-1.5 text-foreground">
            <span aria-hidden="true" className={`size-[calc(0.625rem*var(--widget-scale,1))] shrink-0 rounded-full ${TONE_FILL[naNow ? "neutral" : facts.tone]}`} data-tone={naNow ? "neutral" : facts.tone} />
            <span>{words}</span>
          </span>
        )}
      </div>
      {owner && <span className="break-words widget-text-xs text-muted-foreground">{owner}</span>}
      {gauge ? (
        // The arc sits beside the facts on a narrow card (about 110 px at 320 wide) and grows with the card; the ends' words only where there is room.
        <div className="@container w-full min-w-0">
          <div className="flex min-w-0 items-center gap-3 @[40rem]:justify-center">
            <div className="w-[100px] shrink-0 @[22rem]:w-[calc(9rem*var(--widget-scale,1))]">
              <ScaleGauge view={view} current={current} now={words ?? undefined} target={target?.step ?? null} />
              <div aria-hidden="true" className="hidden justify-between gap-2 widget-text-xs text-muted-foreground @[22rem]:flex">
                <span className="min-w-0 break-words">{view.ends.worst}</span>
                <span className="min-w-0 break-words text-right">{view.ends.best}</span>
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-0.5 break-words @[40rem]:text-left" data-testid="goal-gauge-words">
              <div className="text-[length:calc(1.125rem*var(--widget-scale,1))] font-bold leading-tight text-foreground">{gaugeWords}</div>
              {beforeLine && <div className="hidden @[22rem]:block">{beforeLine}</div>}
              {targetLine && <div>{targetLine}</div>}
            </div>
          </div>
        </div>
      ) : (
        <ScaleBar view={view} current={current} now={words ?? undefined} target={target} className="@[40rem]:w-full @[40rem]:max-w-3xl" />
      )}
      {!gauge && targetLine}
      {!words && !gauge && <span className="widget-text-xs text-muted-foreground">No check-in yet</span>}
      {!gauge && beforeLine}
      {note && <p className="line-clamp-2 break-words widget-text-xs text-muted-foreground">{note}</p>}
      {facts.trend.length > 1 && (
        <div className="flex items-center gap-[calc(0.25rem*var(--widget-scale,1))]" role="img" aria-label={`Last ${facts.trend.length} periods: ${facts.trend.map((t) => t.label).join(", ")}`}>
          {facts.trend.map((t) => <span key={t.period} aria-hidden="true" className={`size-[calc(0.5rem*var(--widget-scale,1))] rounded-full ${TONE_FILL[t.tone]}`} />)}
        </div>
      )}
    </div>
  );
}
