"use client";
// The bullet mark of a View Design (GLOSSARY: Bullet chart, View Design, Target Range): one row per Metric, the name above,
// the bar the full width, the values under it. The latest value is the bar, the Target Range a lighter band behind it (a
// short line for a one-sided target) and the end of the forecast a diamond with its period and value written under the bar.
// Where each shape sits and every word is worked out by the core in bullet-bars.ts; this file only turns them into boxes,
// from Theme tokens, so a widget, a Snapshot, a View Link and a deck's picture show the same numbers. Nothing is told by
// colour alone: on or off target is written, a target is a band or a line, the forecast a diamond with a label. Nothing
// is only on hover and nothing is tapped, so there is no tap target to size. It reaches no Metric outside the widget's own.
import { bulletModel, type BulletRow } from "@ziffr/core/bullet-bars";
import type { DesignValues } from "./design-view";

const pct = (x: number) => `${Math.min(100, Math.max(0, x * 100))}%`;
/** The bar's colour: green on target, red off it, plain without a target. */
const tone = (s: BulletRow["status"]) => (s === null ? "var(--chart-1)" : s === "on" ? "var(--good)" : "var(--bad)");

/** Each Metric's latest value against its Target Range and forecast, one row each, in the order of the Slots. */
export function BulletMark({ v }: { v: DesignValues }) {
  const model = bulletModel(v.metrics, { ...v.data, yearStart: v.data.yearStart });
  if (!model.ok) return <p className="widget-text-xs mt-0.5 text-muted-foreground">{model.reason}</p>;
  return (
    // One picture with its text alternative: every name, value and word is in it, in order. The list scrolls the page, so
    // a phone shows one row under the other and never a sideways scroll.
    <div role="img" aria-label={model.alt} className="flex min-h-0 w-full flex-1 flex-col justify-around gap-[0.9em]">
      {model.rows.map((r) => (
        <div key={r.id} data-bullet-row>
          <div className="widget-text-xs flex flex-wrap items-baseline justify-between gap-x-[0.75em]">
            <span className="min-w-0 truncate font-medium">{r.name}</span>
            <span className="fig ml-auto">{r.value ?? "–"}</span>
          </div>
          <div className="relative mt-[0.35em] h-[1.1em] min-h-3 w-full rounded-sm bg-[var(--accent)]">
            {r.band && <span data-part="band" className="absolute inset-y-0 rounded-sm border border-dashed border-[var(--foreground)] bg-[color-mix(in_oklab,var(--foreground)_14%,transparent)]" style={{ left: pct(r.band.from), width: pct(r.band.to - r.band.from) }} />}
            {r.fill !== null && <span data-part="bar" className="absolute inset-y-[28%] left-0 rounded-sm" style={{ width: pct(r.fill), background: tone(r.status) }} />}
            {r.targetTick !== null && <span data-part="target" className="absolute inset-y-[-12%] w-[2px] -translate-x-1/2 bg-[var(--foreground)]" style={{ left: pct(r.targetTick) }} />}
            {r.forecast && <span data-part="forecast" aria-hidden className="absolute top-1/2 size-[0.8em] -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-[var(--foreground)] bg-[var(--background)]" style={{ left: pct(r.forecast.at) }} />}
          </div>
          <div className="widget-text-xs mt-[0.3em] flex flex-col gap-[0.1em]">
            <span className={r.status && r.status !== "on" ? "text-destructive" : "text-muted-foreground"}>{r.target ? `${r.words} (target ${r.target})` : r.words}</span>
            {r.forecastWords && <span className="text-muted-foreground">{r.forecastWords}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
