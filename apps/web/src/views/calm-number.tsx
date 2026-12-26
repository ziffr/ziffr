"use client";
// The Calm look of a Number widget (GLOSSARY: Widget, Target Range, Comparison, Polarity): the value, then one short line.
// With a Target it names the Target and says by colour, mark and word whether the value is on it; without one it says
// the change since the period before. It reads only the series and targets the card already holds for this viewer.
import { Check, X } from "lucide-react";
import { compare, resolverFrom, targetFor } from "@ziffr/core/compare";
import { seriesBy, type DisplayPeriod, type DisplayPoint } from "@ziffr/core/display-periods";
import { changesInPoints, compactValue, formatPoints, formatValue, targetLabel, targetStatus, targetText } from "@ziffr/core/format";
import { shiftPeriod } from "@ziffr/core/periods";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";

/** Whether a widget is a Number + sparkline set to the Calm look: no trend line, period or comparison strip. */
export const isCalmNumber = (w: { template?: Widget["template"]; settings: Widget["settings"] }) => w.template === "number" && w.settings.numberLook === "calm";

/** The change from the period before to the latest one, to date like for like where the period shown is a longer one. */
function change(m: Metric, data: CanvasData, by: DisplayPeriod | Metric["period"]): number | null {
  const resolve = resolverFrom(data.metrics, data.series, data);
  if (by === m.period) {
    const c = compare(m, resolve, { keys: ["prev"], yearStart: data.yearStart })[0];
    return c.available ? c.abs! : null;
  }
  const latest = [...(resolve(m.slug)?.points ?? [])].map((p) => p.period).sort().pop();
  if (!latest) return null;
  const r = seriesBy(m, resolve, by as DisplayPeriod, { yearStart: data.yearStart, alignTo: latest });
  if (!r.ok || r.points.length < 2) return null;
  const now = r.points[r.points.length - 1];
  const before = r.points.find((p) => p.period === shiftPeriod(now.period, by, -1));
  return before ? now.value - before.value : null;
}

/** The one line under a Calm number, or nothing where there is neither a Target nor an earlier value. */
export function CalmLine({ metric: m, data, by, last, goal }: {
  metric: Metric;
  data: CanvasData;
  by: DisplayPeriod | Metric["period"];
  last: DisplayPoint | undefined;
  /** The range the value of a longer period shown is judged against; the Metric's own period reads its Target Series too. */
  goal: { target_min: number | null; target_max: number | null };
}) {
  if (!last) return null;
  const style = data.numberStyle;
  const own = by === m.period ? targetFor(m, last.period, data.targets[m.id]) : null;
  const t = { ...m, target_min: own ? own.min : goal.target_min, target_max: own ? own.max : goal.target_max };
  const status = targetStatus(t, last.value);
  if (status) {
    const on = status === "on";
    const only = t.target_min === null || t.target_min === t.target_max ? t.target_max : t.target_max === null ? t.target_min : null;
    const words = targetLabel(m.polarity, status);
    const Mark = on ? Check : X;
    return (
      <span className={`inline-flex items-center gap-[0.25em] font-medium ${on ? "text-[var(--good)]" : "text-destructive"}`} title={words}>
        <Mark aria-hidden className="size-[1em] shrink-0" />
        <span>Target <span className="fig">{only === null ? targetText(t, style) : formatValue(m, Number(only), style)}</span></span>
        <span className="sr-only">, {words}</span>
      </span>
    );
  }
  const abs = change(m, data, by);
  if (abs === null) return null;
  const good = m.polarity === "target" || abs === 0 ? null : (abs > 0) === (m.polarity === "higher");
  const size = changesInPoints(m) ? formatPoints(Math.abs(abs), m.decimals, style).replace(/^[+±]/, "") : compactValue(m, Math.abs(abs), style);
  return (
    <span className={`inline-flex items-center gap-[0.25em] font-medium ${good === null ? "text-foreground" : good ? "text-[var(--good)]" : "text-destructive"}`}>
      <span aria-hidden>{abs > 0 ? "▲" : abs < 0 ? "▼" : "●"}</span>
      <span className="sr-only">{abs > 0 ? "Up" : abs < 0 ? "Down" : "No change,"}</span>
      <span className="fig">{size}</span>
    </span>
  );
}
