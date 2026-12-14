"use client";
// The funnel mark of a View Design (GLOSSARY: Funnel, View Design; spec 0117, chart 5): the Metrics of the Slots, in the order the person
// picked them, as one bar under the other. The steps, the drops and every word are worked out by the core (funnel-figures.ts,
// funnel-words.ts); this file only turns them into boxes from Theme tokens, so a widget, a Snapshot and a View Link show the same bars.
// Bars start at 0 and share one scale. Nothing is told by colour alone: every value, share and drop is written beside its bar and a
// step larger than the one before says so in words. Nothing is only on hover and nothing is tapped, so there is no tap target to size.
// VISIBILITY: a step is drawn only for a Metric the core gave this viewer (`v.metrics`); a step they may not see is a plain "not
// available to you" row with no name, no value and no id, and no drop is drawn to or from it.
import { formatValue } from "@ziffr/core/format";
import { funnelFigures, type FunnelStepInput } from "@ziffr/core/funnel-figures";
import { funnelWords } from "@ziffr/core/funnel-words";
import { periodLabel } from "@ziffr/core/periods";
import type { DesignValues } from "./design-view";

/** The widget's steps in its own order, each a Metric the viewer sees or `null`. */
function stepsOf(v: DesignValues): FunnelStepInput[] {
  const ids = v.widgetIds ?? v.metrics.map((m) => m.id);
  return ids.map((id) => {
    const metric = v.metrics.find((m) => m.id === id);
    return metric ? { metric, points: v.data.series[metric.slug] ?? [] } : null;
  });
}

/** The Metrics as steps of a funnel, or the plain lines saying why there is no chart. */
export function FunnelMark({ v }: { v: DesignValues }) {
  const figures = funnelFigures(stepsOf(v));
  const m = v.m;
  const write = (x: number) => formatValue(figures.ok ? figures.unit : m, x, v.data.numberStyle);
  const words = funnelWords(figures, write, figures.ok ? periodLabel(figures.period, figures.unit.period, v.data.yearStart, true) : "");
  if (!figures.ok || !words.ok) {
    return (
      <div className="widget-text-xs mt-0.5 flex flex-col gap-0.5 text-muted-foreground">
        {(words.ok ? [] : words.lines).map((l) => <p key={l}>{l}</p>)}
        <p>{words.needs}</p>
      </div>
    );
  }
  return (
    // One picture with its text alternative: every step, value and drop is in it, in order. The list scrolls the page, so a phone
    // shows one row under the other and never a sideways scroll.
    <div className="flex min-h-0 w-full flex-1 flex-col gap-[0.5em]">
      <div role="img" aria-label={words.alt} className="flex min-h-0 w-full flex-col gap-[0.7em]">
        {figures.rows.map((r, i) => {
          const w = words.rows[i];
          return (
            <div key={r.index} data-funnel-step={r.state}>
              <div className="widget-text-xs flex flex-wrap items-baseline justify-between gap-x-[0.75em]">
                <span className="min-w-0 break-words font-medium">{w.name}</span>
                <span className="fig ml-auto">{w.value}</span>
              </div>
              <div className="relative mt-[0.3em] h-[1.1em] min-h-3 w-full rounded-sm bg-[var(--accent)]">
                {r.fill !== null && <span data-part="bar" className={`absolute inset-y-0 left-0 rounded-sm ${r.largerThan ? "border-2 border-dashed border-[var(--foreground)]" : ""}`} style={{ width: `${Math.max(0, Math.min(1, r.fill)) * 100}%`, background: r.largerThan ? "transparent" : "var(--chart-1)" }} />}
                {r.state === "hidden" && <span data-part="hidden" className="absolute inset-0 rounded-sm border border-dashed border-[var(--muted-foreground)]" />}
              </div>
              <div className="widget-text-xs mt-[0.25em] flex flex-col gap-[0.1em] text-muted-foreground">
                {w.share && <span>{w.share}</span>}
                {w.drop && <span className="font-medium text-foreground">{`▼ ${w.drop}`}</span>}
                {w.note && <span>{w.note}</span>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="widget-text-xs flex flex-col gap-0.5 text-muted-foreground">
        <p>{`Values for ${words.period}, the latest period every step has.`}</p>
        {words.hidden && <p>{words.hidden}</p>}
        <p>{words.needs}</p>
      </div>
    </div>
  );
}
