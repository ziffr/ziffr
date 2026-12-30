// Variance table (GLOSSARY: Variance table, Target, Polarity; spec 0126): one row per chosen Metric for one finished period: Actual, Target, variance and the period before. Every figure is the
// core's (variance-table.ts), worked out from the data this widget already holds for this viewer: only Metrics they may see are in it, so a hidden Metric leaves no row, no name and no gap; final
// values only (a value awaiting Approval and the period under way are left out); "today" is the data's own day, so a Snapshot or frozen View Link keeps its date. The verdict is a sign, a word and a
// tone, never colour alone; no Target says "no target" and an empty period "no value", never 0. A row opens the Metric. Phone: two lines per row (name and variance, then "Actual of Target · last
// period"); a wide card gets columns. Names are untrusted: drawn as text.
"use client";
import Link from "next/link";
import { useMemo, type CSSProperties } from "react";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { gapText } from "@ziffr/core/compare";
import { formatValue } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import { periodLabel, periodStart, type Span } from "@ziffr/core/periods";
import { VARIANCE_COLUMNS, VARIANCE_MAX, varianceRow, type Standing, type VarianceColumn, type VarianceRow } from "@ziffr/core/variance-table";

const STANDING: Record<Standing, { word: string; tone: string }> = {
  better: { word: "better", tone: "text-good" },
  on: { word: "on target", tone: "text-good" },
  worse: { word: "worse", tone: "text-bad" },
  none: { word: "", tone: "text-muted-foreground" },
};

/** The Target as words: a value, "5 to 7" for a range, "no target" for none. */
function targetText(m: Metric, r: VarianceRow, style: NumberStyle): string {
  if (!r.target) return "no target";
  const { min, max } = r.target;
  if (min !== null && max !== null) return `${formatValue(m, min, style)} to ${formatValue(m, max, style)}`;
  return formatValue(m, min ?? max, style);
}

/** The variance as words with a sign: "− 6.5 pts below target (worse)", "no target", "no value". */
function varianceText(m: Metric, r: VarianceRow, style: NumberStyle): string {
  if (r.actual === null) return "no value";
  if (r.gap === null) return "no target";
  const sign = r.gap > 0 ? "+ " : r.gap < 0 ? "− " : "";
  const verdict = r.standing === "on" ? "" : ` (${STANDING[r.standing].word})`;
  return `${sign}${gapText(m, r.gap, style)}${verdict}${r.range && r.gap !== 0 ? ", to the nearest bound" : ""}`;
}

/** The period before as words: its value and the sign of the change, or "no value". */
function previousText(m: Metric, r: VarianceRow, style: NumberStyle): string {
  if (r.previous === null) return "no value";
  const v = formatValue(m, r.previous, style);
  return r.change === null || r.change === 0 ? v : `${v}, now ${r.change > 0 ? "up" : "down"}`;
}

/** The Variance table of Metrics, drawn from the page's own data. */
export function VarianceTable({ widget, data }: { widget: Pick<Widget, "metric_ids" | "settings">; data: CanvasData }) {
  const cols: readonly VarianceColumn[] = widget.settings.varianceColumns ?? VARIANCE_COLUMNS;
  const back = widget.settings.varianceBack ?? 0;
  const all = useMemo(() => {
    // Final values of finished periods only; "today" is the data's own day (the Workspace's on a live page, a Snapshot's or frozen View Link's own), never the browser's UTC day. Without one
    // the latest period that has a value is treated as under way, so a value that may not be final is never read.
    return widget.metric_ids
      .map((id) => data.metrics.find((m) => m.id === id))
      .filter((m): m is Metric => !!m && m.kind !== "rating" && !m.archived_at && !m.inputs_withheld)
      .map((m) => {
        const points = data.series[m.slug] ?? [];
        const latest = points.reduce((a, p) => (p.period > a ? p.period : a), "");
        const today = data.today ?? (latest || "1970-01-01");
        const running = periodStart(today, m.period as Span, data.yearStart);
        const waiting = new Set(data.pending?.[m.id] ?? []);
        const finished = points.filter((p) => !waiting.has(p.period) && p.period < running);
        return { m, r: varianceRow(m, finished, data.targets[m.id], { today, yearStart: data.yearStart, back }) };
      });
  }, [data, widget.metric_ids, back]);
  // The cut comes after filtering to what this viewer may see, and the card says how many it leaves out: the viewer's own count.
  const rows = all.slice(0, VARIANCE_MAX);
  const more = all.length - rows.length;
  if (!rows.length) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="variance-table">There is no Metric here that you may see.</p>;
  const style = data.numberStyle;
  const has = (c: VarianceColumn) => cols.includes(c);
  // The number of columns is a CSS variable: Tailwind only makes classes it can read whole in the source, so a number spliced into the class name draws no columns at all.
  const wide = "@min-[34rem]:grid-cols-[minmax(0,1.6fr)_repeat(var(--variance-cols),minmax(0,1fr))]";
  const columns = { "--variance-cols": 1 + cols.length } as CSSProperties;
  return (
    <div className="flex h-full min-w-0 flex-col overflow-y-auto p-3 widget-text-sm" data-testid="variance-table">
      <div role="row" aria-hidden style={columns} className={`hidden gap-2 border-b border-border pb-1 widget-text-xs text-muted-foreground @min-[34rem]:grid ${wide}`}>
        <span>Metric</span><span>Actual</span>{has("target") && <span>Target</span>}{has("variance") && <span>Variance</span>}{has("previous") && <span>Period before</span>}
      </div>
      <ul className="flex flex-col">
        {rows.map(({ m, r }) => {
          const tone = STANDING[r.standing].tone;
          const actual = r.actual === null ? "no value" : formatValue(m, r.actual, style);
          const when = periodLabel(r.period, m.period as Span, data.yearStart);
          return (
            <li key={m.id} className="border-t border-border first:border-t-0" data-standing={r.standing}>
              <Link href={`/metrics/${encodeURIComponent(m.slug)}`} className="block min-h-11 rounded-[var(--radius-control)] px-1 py-2 hover:bg-muted/50">
                {/* Phone and narrow card: two lines. */}
                <span className="block @min-[34rem]:hidden">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 break-words font-medium text-foreground">{m.name}</span>
                    {has("variance") && <span className={`shrink-0 text-right font-medium ${tone}`}>{varianceText(m, r, style)}</span>}
                  </span>
                  <span className="block break-words widget-text-xs text-muted-foreground">
                    {[`${actual}${has("target") ? ` of ${targetText(m, r, style)}` : ""}`, has("previous") ? `last period ${previousText(m, r, style)}` : null, when].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {/* Wide card: columns. */}
                <span style={columns} className={`hidden items-baseline gap-2 @min-[34rem]:grid ${wide}`}>
                  <span className="min-w-0 break-words font-medium text-foreground">{m.name}<span className="block font-normal widget-text-xs text-muted-foreground">{when}</span></span>
                  <span className="tabular-nums">{actual}</span>
                  {has("target") && <span className="tabular-nums">{targetText(m, r, style)}</span>}
                  {has("variance") && <span className={`font-medium ${tone}`}>{varianceText(m, r, style)}</span>}
                  {has("previous") && <span className="tabular-nums text-muted-foreground">{previousText(m, r, style)}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {more > 0 && <p className="border-t border-border pt-2 widget-text-xs text-muted-foreground" data-testid="variance-more">and {more} more not shown here</p>}
    </div>
  );
}
