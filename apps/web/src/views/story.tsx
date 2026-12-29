"use client";
// Findings (GLOSSARY: Finding): an editorial graphic, one finding per widget.
// Ranked bars, part-to-whole and pictogram read one period's Breakdown; the annotated line reads the series.
import { useEffect, useRef } from "react";
import * as Plot from "@observablehq/plot";
import { User } from "lucide-react";
import { compactValue, formatChange, formatPercent, formatValue, SOURCE_LABEL } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import { countryCode } from "@/lib/countries";
import type { BreakdownRow, CanvasData, Metric, Panel, Widget } from "@ziffr/core/types";
import { Bridge, bridgeSteps, measureSeries, MEASURE_LABEL, PanelView, PeriodBars, resolveAnchor } from "./story-panels";
import type { Annotation } from "@ziffr/core/types";
import { cn } from "@/lib/utils";
import { periodLabel } from "@ziffr/core/periods";
import { useWidgetScale } from "./widget-scale";
import { fitRows, splitLabel, useLineRoom } from "./row-fit";
import { hasNoValues, NoValuesNote } from "./no-values-note";

type W = Pick<Widget, "template" | "metric_ids" | "settings">;

export function storyBreakdown(widget: W, data: CanvasData, m: Metric) {
  const byPeriod = data.breakdowns[m.id] ?? {};
  const periods = Object.keys(byPeriod).sort();
  const period = widget.settings.period && byPeriod[widget.settings.period] ? widget.settings.period : periods[periods.length - 1];
  const rows = period ? [...byPeriod[period]].sort((a, b) => b.value - a.value) : [];
  const sum = rows.reduce((a, r) => a + r.value, 0);
  const total = (data.series[m.slug] ?? []).find((p) => p.period === period)?.value ?? null;
  // Shares only make sense when the rows split the total; rates (return rate by category) do not.
  const additive = total !== null && sum > 0 && Math.abs(sum - total) <= Math.abs(total) * 0.02;
  const highlight = rows.find((r) => r.label === widget.settings.highlight) ?? rows[0] ?? null;
  return { period, periods, rows, sum, total, additive, highlight };
}

const pct = (v: number, of: number) => (of ? Math.round((v / of) * 100) : 0);

/** Text drawn from the data, used wherever the author left a field empty. */
export function storyDefaults(widget: W, data: CanvasData, m: Metric) {
  const name = m.name.toLowerCase();
  const b = storyBreakdown(widget, data, m);
  const when = b.period ? periodLabel(b.period, m.period, data.yearStart) : "";
  const via = m.sources.filter((s) => s !== "teams" || data.teamsOffered).map((s) => SOURCE_LABEL[s]).join(" and ") || (m.formula ? "derived from other metrics" : "");
  // A Metric with no Source that is not calculated names no way.
  const reported = `Source: ${m.name} in Ziffr${via ? `, reported via ${via}` : ""}`;
  const source = `${reported}${when ? `, ${when}` : ""}`;
  const h = b.highlight;
  switch (widget.template) {
    case "story": {
      const panel = widget.settings.panels?.[0];
      const pm = panel ? data.metrics.find((x) => x.id === panel.metricIds[0]) : undefined;
      if (!panel || !pm) return { headline: "Add a panel to tell this story", subline: "", source };
      const names = panel.metricIds.map((id) => data.metrics.find((x) => x.id === id)?.name).filter(Boolean).join(", ");
      const pSource = `Source: ${names} in Ziffr`;
      if (panel.type === "bridge") {
        const { steps } = bridgeSteps(pm, data, panel);
        const first = steps[0], end = steps[steps.length - 1];
        const driver = steps.filter((x) => x.kind !== "total").sort((a, b) => Math.abs(b.end - b.start) - Math.abs(a.end - a.start))[0];
        return {
          headline: first && end ? `${pm.name}: ${compactValue(pm, first.end, data.numberStyle)} to ${compactValue(pm, end.end, data.numberStyle)}${driver ? `, most of it from ${driver.label}` : ""}` : `${pm.name} has no breakdown yet`,
          subline: panel.bridge?.mode === "variance" ? `Change in ${pm.name.toLowerCase()} by row` : `${pm.name}, from ${first?.label ?? "start"} to ${end?.label ?? "end"}`,
          source: pSource,
        };
      }
      const rows = measureSeries(pm, data, panel);
      const lastRow = rows.filter((r) => !r.projected).at(-1);
      const measure = panel.measure ?? "value";
      const how = measure === "value" ? "" : ` ${MEASURE_LABEL[measure].toLowerCase()}`;
      return {
        headline: lastRow ? (measure === "value" ? `${pm.name}: ${compactValue(pm, lastRow.value, data.numberStyle)} in ${lastRow.label}` : `${pm.name} ${lastRow.value >= 0 ? "up" : "down"} ${formatChange(lastRow.value, data.numberStyle, { signed: false })}${measure === "pct-yoy" ? " on the previous year" : measure === "pct-prev" ? " on the previous period" : ""} in ${lastRow.label}`) : `${names}`,
        subline: `${panel.metricIds.length > 1 ? names : pm.name}${how}`,
        source: pSource,
      };
    }
    case "ranked":
      return {
        headline: h ? (b.additive ? `${h.label} brings in ${pct(h.value, b.sum)} % of ${name}` : `${h.label} has the highest ${name}`) : `${m.name} has no breakdown yet`,
        subline: `${m.name}, ${when}`,
        source,
      };
    case "share":
      return { headline: h ? `${h.label} makes up ${pct(h.value, b.sum)} % of ${name}` : `${m.name} has no breakdown yet`, subline: `Share of ${name}, ${when}`, source };
    case "pictogram": {
      const n = h ? Math.round((h.value / (b.sum || 1)) * 10) : 0;
      return { headline: h ? `${n} in 10: ${h.label}` : `${m.name} has no breakdown yet`, subline: `Share of ${name}, ${when}`, source };
    }
    default: {
      const pts = (data.series[m.slug] ?? []).slice(-(widget.settings.window ?? 12));
      const first = pts[0], last = pts[pts.length - 1];
      const ch = first && last && first.value ? ((last.value - first.value) / Math.abs(first.value)) * 100 : 0;
      const span = pts.length > 1 ? `${pts.length - 1} ${m.period}s` : "";
      return {
        headline: last ? `${m.name} ${ch >= 0 ? "rose" : "fell"} ${formatPercent(Math.abs(ch), data.numberStyle, 0)} in ${span}` : `${m.name} has no values yet`,
        subline: last ? `${m.name}, ${periodLabel(first.period, m.period, data.yearStart, true)} to ${periodLabel(last.period, m.period, data.yearStart, true)}` : "",
        source: reported,
      };
    }
  }
}

export function StoryBody({ widget, data, m, onRowContext }: { widget: W; data: CanvasData; m: Metric; onRowContext?: (label: string, period: string) => void }) {
  const d = storyDefaults(widget, data, m);
  const s = widget.settings;
  const b = storyBreakdown(widget, data, m);
  const headline = s.headline || d.headline;
  const subline = s.subline || d.subline;
  const source = s.source || d.source;
  const empty = widget.template !== "story-line" && widget.template !== "story" && b.rows.length === 0;
  if (widget.template === "story") return <ComposedStory widget={widget} data={data} headline={headline} subline={subline} source={source} />;
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div title={headline} className="line-clamp-3 shrink-0 [overflow-wrap:anywhere] text-[length:clamp(var(--text-lg),3.4cqw,calc(2.8rem*var(--widget-scale,1)))] leading-tight font-semibold tracking-[-0.02em] text-[var(--card-foreground)] font-[family-name:var(--font-heading)]">{headline}</div>
      {subline && <div title={subline} className="mt-1 line-clamp-2 shrink-0 text-[length:clamp(0.75rem,1.5cqw,calc(1.2rem*var(--widget-scale,1)))] text-muted-foreground">{subline}</div>}
      <div className="mt-3 min-h-0 flex-1 overflow-hidden">
        {empty ? (
          <div className="flex h-full items-center justify-center text-center widget-text-xs text-muted-foreground">Upload a breakdown with this metric’s next value: paste rows on its web form, or send label and value lines.</div>
        ) : widget.template === "ranked" ? (
          <Ranked numberStyle={data.numberStyle} rows={b.rows} m={m} highlight={b.highlight?.label} sum={b.additive ? b.sum : null} onRowContext={onRowContext && b.period ? (l) => onRowContext(l, b.period!) : undefined} />
        ) : widget.template === "share" ? (
          <Share numberStyle={data.numberStyle} rows={b.rows} m={m} highlight={b.highlight?.label} sum={b.sum} onRowContext={onRowContext && b.period ? (l) => onRowContext(l, b.period!) : undefined} />
        ) : widget.template === "pictogram" ? (
          <Pictogram rows={b.rows} highlight={b.highlight} sum={b.sum} />
        ) : hasNoValues([m], data) ? (
          <NoValuesNote metrics={[m]} template="line" past={Boolean(s.asOf)} />
        ) : (
          <StoryLine widget={widget} data={data} m={m} />
        )}
      </div>
      <div title={source} className="mt-2 shrink-0 truncate text-[length:clamp(11px,1.1cqw,calc(15px*var(--widget-scale,1)))] leading-snug text-muted-foreground">{source}</div>
    </div>
  );
}

function Flag({ label }: { label: string }) {
  const code = countryCode(label);
  if (!code) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/flags/${code}.svg`} alt="" className="h-3 w-4 shrink-0 rounded-[2px] object-cover shadow-[0_0_0_0.5px_var(--border)]" />;
}

/** A row's label: cut in the middle when it does not fit, the whole text in its title. */
function Label({ text }: { text: string }) {
  const [head, tail] = splitLabel(text);
  return (
    <span className="flex min-w-0 whitespace-pre" title={text}>
      <span className="min-w-0 truncate">{head}</span>
      {tail && <span className="flex max-w-[75%] shrink-0 justify-end overflow-hidden">{tail}</span>}
    </span>
  );
}

/** The last row of a list that does not hold every row: how many more, their sum where the rows add up, and their names in the title. */
function MoreRow({ rest, none, m, sum, numberStyle, className }: { rest: BreakdownRow[]; none: boolean; m: Metric; sum: number | null; numberStyle: NumberStyle; className?: string }) {
  const total = rest.reduce((a, r) => a + r.value, 0);
  const all = rest.map((r) => `${r.label}: ${formatValue(m, r.value, numberStyle)}`);
  return (
    <li data-line className={cn("flex min-w-0 items-center justify-between gap-2 text-muted-foreground", className)} title={all.join("\n")}>
      <span className="truncate">{rest.length} {none ? "rows" : "more"}</span>
      {sum ? <span className="fig shrink-0">{compactValue(m, total, numberStyle)}<span className="ml-1.5">{pct(total, sum)}%</span></span> : null}
      <span className="sr-only">: {all.join(", ")}</span>
    </li>
  );
}

function Ranked({ rows, m, highlight, sum, onRowContext, annotations, numberStyle }: { numberStyle: NumberStyle; rows: BreakdownRow[]; m: Metric; highlight?: string; sum: number | null; onRowContext?: (label: string) => void; annotations?: Annotation[] }) {
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;
  // Annotations attach to rows: a ring outlines the row, a callout or note follows its value.
  const marks = new Map<string, Annotation[]>();
  for (const a of annotations ?? []) {
    const t = resolveAnchor(rows, a.anchor);
    if (t) marks.set(t.label, [...(marks.get(t.label) ?? []), a]);
  }
  const words = (label: string) => marks.get(label)?.filter((a) => a.text && a.kind !== "ring") ?? [];
  const [list, room] = useLineRoom<HTMLOListElement>();
  const { shown, rest } = fitRows(rows, room.lines, { max: 12, keep: (r) => r.label === highlight || marks.has(r.label), cost: (r) => 1 + words(r.label).length });
  // Long labels (paths, product names) get a wider column, the same on every row so the bars line up.
  const long = rows.some((r) => r.label.length > 16);
  return (
    <ol ref={list} className="flex h-full min-h-0 flex-col gap-[0.5em] overflow-hidden p-1 [justify-content:safe_center] widget-text-xs" aria-label={`${m.name}, largest first`}>
      {shown.map((r) => {
        const on = r.label === highlight;
        return (
          <li key={r.label} className={cn("grid shrink-0 items-center gap-x-[0.67em] gap-y-[0.5em] rounded-[4px] widget-text-xs", long ? "grid-cols-[minmax(0,max(9.33em,40%))_minmax(2em,1fr)_auto]" : "grid-cols-[minmax(0,9.33em)_minmax(4em,1fr)_auto]", marks.get(r.label)?.some((a) => a.kind === "ring") && "outline-2 outline-offset-2 outline-[var(--ring)]")} onContextMenu={onRowContext ? () => onRowContext(r.label) : undefined}>
            <span data-line className={cn("flex min-w-0 items-center gap-1.5", on && "font-semibold")}><Flag label={r.label} /><Label text={r.label} /></span>
            <span className="h-[1.33em] rounded-r-[3px]" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: on ? "var(--chart-1)" : "var(--border)" }} />
            <span className={cn("fig text-right whitespace-nowrap", on && "font-semibold")}>
              {compactValue(m, r.value, numberStyle)}
              {sum ? <span className="ml-1.5 text-muted-foreground">{pct(r.value, sum)}%</span> : null}
            </span>
            {words(r.label).map((a, i) => (
              <span key={i} title={a.text} className={cn("col-span-3 truncate pl-[10em] widget-text-xs", a.kind === "callout" ? "font-semibold text-[var(--ring)]" : "text-muted-foreground")}>{a.kind === "callout" && a.arrow !== false ? "↑ " : ""}{a.text}</span>
            ))}
          </li>
        );
      })}
      {rest.length > 0 && <MoreRow rest={rest} none={!shown.length} m={m} sum={sum} numberStyle={numberStyle} className={cn("shrink-0", room.lines === 0 && "invisible")} />}
    </ol>
  );
}

function Share({ rows, m, highlight, sum, onRowContext, numberStyle }: { numberStyle: NumberStyle; rows: BreakdownRow[]; m: Metric; highlight?: string; sum: number; onRowContext?: (label: string) => void }) {
  const tones = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
  const ordered = [...rows].sort((a, b) => (a.label === highlight ? -1 : b.label === highlight ? 1 : b.value - a.value));
  const [list, room] = useLineRoom<HTMLUListElement>();
  // The legend fills its columns row by row; the rest's row takes a whole line of its own.
  const { shown, rest } = fitRows(ordered, room.lines === Infinity ? Infinity : ordered.length <= room.lines * room.cols ? ordered.length : Math.max(0, room.lines - 1) * room.cols + 1);
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-hidden">
      <div className="flex h-[calc(2rem*var(--widget-scale,1))] w-full shrink-0 overflow-hidden rounded-[4px]" role="img" aria-label={ordered.map((r) => `${r.label} ${pct(r.value, sum)} %`).join(", ")}>
        {ordered.map((r, i) => <div key={r.label} style={{ width: `${(r.value / (sum || 1)) * 100}%`, background: tones[Math.min(i, tones.length - 1)] }} />)}
      </div>
      <ul ref={list} className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(min(100%,13em),1fr))] gap-x-4 gap-y-1.5 overflow-hidden [align-content:safe_center] widget-text-xs">
        {shown.map((r, i) => (
          <li key={r.label} data-line className={cn("flex min-w-0 items-center gap-1.5", r.label === highlight && "font-semibold")} onContextMenu={onRowContext ? () => onRowContext(r.label) : undefined}>
            <span aria-hidden className="size-[0.83em] shrink-0 rounded-[2px]" style={{ background: tones[Math.min(i, tones.length - 1)] }} />
            <Flag label={r.label} />
            <Label text={r.label} />
            <span className="fig ml-auto shrink-0 whitespace-nowrap">{pct(r.value, sum)} %</span>
          </li>
        ))}
        {rest.length > 0 && <MoreRow rest={rest} none={!shown.length} m={m} sum={sum} numberStyle={numberStyle} className={cn("col-span-full", room.lines === 0 && "invisible")} />}
      </ul>
      <p className="sr-only">{m.name} total {formatValue(m, sum, numberStyle)}</p>
    </div>
  );
}

function Pictogram({ rows, highlight, sum }: { rows: BreakdownRow[]; highlight: BreakdownRow | null; sum: number }) {
  const n = highlight ? Math.round((highlight.value / (sum || 1)) * 10) : 0;
  return (
    <div className="flex h-full min-h-0 flex-col items-center justify-center gap-3 overflow-hidden [container-type:size]">
      <div className="grid shrink-0 grid-cols-5 gap-x-2 gap-y-1" role="img" aria-label={`${n} in 10`}>
        {Array.from({ length: 10 }, (_, i) => (
          <User key={i} aria-hidden className="size-[min(calc(2rem*var(--widget-scale,1)),28cqh,12cqw)]" strokeWidth={1.75} style={{ color: i < n ? "var(--chart-1)" : "var(--border)", fill: i < n ? "var(--chart-1)" : "none" }} />
        ))}
      </div>
      <div className="line-clamp-2 max-w-full text-center [overflow-wrap:anywhere] widget-text-xs text-muted-foreground [@container(max-height:5.5rem)]:hidden" title={highlight?.label}>
        {highlight?.label} <span className="fig text-foreground">{pct(highlight?.value ?? 0, sum)} %</span>, the rest {rows.length - 1} others
      </div>
    </div>
  );
}

/** The trend, drawn with Observable Plot, with callouts at chosen periods. */
function StoryLine({ widget, data, m }: { widget: W; data: CanvasData; m: Metric }) {
  const box = useRef<HTMLDivElement>(null);
  // The line, its dots and margins grow with the card, so a presented story is not drawn in hairlines (#778).
  const s = useWidgetScale();
  const pts = (data.series[m.slug] ?? []).slice(-(widget.settings.window ?? 12)).map((p) => ({ date: new Date(p.period), value: p.value, period: p.period }));
  // A callout from a template follows a rule (highest, latest, …) instead of a fixed period.
  const items = pts.map((p, i) => ({ ...p, label: p.period, delta: i ? p.value - pts[i - 1].value : undefined }));
  const callouts = (widget.settings.callouts ?? [])
    .map((c) => ({ ...c, point: c.rule ? resolveAnchor(items, { type: "rule", rule: c.rule }) : pts.find((p) => p.period === c.period) }))
    .filter((c) => c.point);
  useEffect(() => {
    const el = box.current;
    if (!el || pts.length < 2) return;
    const draw = () => {
      const { width, height } = el.getBoundingClientRect();
      // Too small to draw: an earlier, larger drawing must not stay and run over what is around it.
      if (width < 40 || height < 40) return el.replaceChildren();
      const last = pts[pts.length - 1];
      const chart = Plot.plot({
        width,
        height,
        marginLeft: 8 * s,
        marginRight: 56 * s,
        marginTop: 24 * s,
        marginBottom: 24 * s,
        style: { fontFamily: "var(--font-sans)", fontSize: "clamp(11px, 1.2cqw, calc(17px * var(--widget-scale, 1)))", color: "var(--muted-foreground)", background: "transparent" },
        x: { type: "utc", ticks: 4, tickFormat: (d: Date) => periodLabel(d.toISOString().slice(0, 10), m.period, data.yearStart, true), label: null },
        y: { axis: null, nice: true, zero: false },
        marks: [
          Plot.ruleY([Math.min(...pts.map((p) => p.value))], { stroke: "var(--border)" }),
          Plot.lineY(pts, { x: "date", y: "value", stroke: "var(--chart-1)", strokeWidth: 2 * s, curve: "monotone-x" }),
          Plot.dot([last], { x: "date", y: "value", fill: "var(--chart-1)", r: 3.5 * s }),
          Plot.text([last], { x: "date", y: "value", text: (d) => compactValue(m, d.value, data.numberStyle), dx: 8 * s, textAnchor: "start", fill: "var(--card-foreground)", fontWeight: 600 }),
          Plot.ruleX(callouts, { x: (c) => c.point!.date, stroke: "var(--muted-foreground)", strokeDasharray: "2 3" }),
          Plot.dot(callouts, { x: (c) => c.point!.date, y: (c) => c.point!.value, r: 4 * s, strokeWidth: 1.5 * s, fill: "var(--card)", stroke: "var(--chart-1)" }),
          Plot.text(callouts, { x: (c) => c.point!.date, frameAnchor: "top", text: "text", dy: -14 * s, lineWidth: 14, fill: "var(--card-foreground)", fontWeight: 500 }),
        ],
      });
      el.replaceChildren(chart);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [JSON.stringify(pts.map((p) => [p.period, p.value])), JSON.stringify(callouts.map((c) => [c.point?.period, c.text])), m.id, s]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={box} className="h-full min-h-0 w-full overflow-hidden" role="img" aria-label={`${m.name} over time${callouts.length ? `, ${callouts.map((c) => c.text).join("; ")}` : ""}`} />;
}

/** A composed story: kicker, headline, subline, the panels, footnotes and source (GLOSSARY: Finding, Panel). */
function ComposedStory({ widget, data, headline, subline, source }: { widget: W; data: CanvasData; headline: string; subline: string; source: string }) {
  const s = widget.settings;
  const panels = s.panels ?? [];
  const single = (panel: Panel, m: Metric) => {
    // On a line, annotations become callouts at the periods their anchors resolve to.
    const pts = (data.series[m.slug] ?? []).slice(-(panel.periods ?? s.window ?? 12)).map((p) => ({ label: p.period, period: p.period, value: p.value }));
    const lineCallouts = (panel.annotations ?? []).flatMap((a) => { const t = resolveAnchor(pts, a.anchor); return t && a.text ? [{ period: t.period, text: a.text }] : []; });
    return { template: (panel.type === "line" ? "story-line" : panel.type) as W["template"], metric_ids: [m.id], settings: { ...s, panels: undefined, period: panel.bridge?.period ?? s.period, window: panel.periods ?? s.window, callouts: [...(s.callouts ?? []), ...lineCallouts] } };
  };
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {s.kicker && <div className="mb-1 text-[length:clamp(0.75rem,1.3cqw,calc(1.05rem*var(--widget-scale,1)))] font-medium text-[var(--ring)]">{s.kicker}</div>}
      <div title={headline} className="line-clamp-3 shrink-0 [overflow-wrap:anywhere] text-[length:clamp(var(--text-xl),3.6cqw,calc(3.2rem*var(--widget-scale,1)))] leading-tight font-semibold tracking-[-0.02em] text-[var(--card-foreground)] font-[family-name:var(--font-heading)]">{headline}</div>
      {subline && <div title={subline} className="mt-1 line-clamp-2 shrink-0 text-[length:clamp(0.875rem,1.6cqw,calc(1.3rem*var(--widget-scale,1)))] text-muted-foreground">{subline}</div>}
      <div className="mt-3 flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
        {panels.length === 0 && <p className="m-auto widget-text-xs text-muted-foreground">Edit the story to add a panel: period bars, a bridge, ranked bars or a line.</p>}
        {panels.map((panel, i) => (
          <div key={i} className="min-h-0 flex-1">
            <PanelView
              panel={panel}
              data={data}
              render={(m, domain) =>
                // Projections alone still make period bars; anything else with no value says so instead of drawing nothing.
                hasNoValues([m], data) && !(panel.type === "period-bars" && measureSeries(m, data, panel).length) ? <NoValuesNote metrics={[m]} template={panel.type === "line" ? "line" : panel.type === "period-bars" ? "bars" : ""} past={Boolean(s.asOf)} />
                : panel.type === "period-bars" ? <PeriodBars m={m} data={data} panel={panel} domain={domain} />
                : panel.type === "bridge" ? <Bridge m={m} data={data} panel={panel} />
                : panel.type === "ranked" ? <Ranked numberStyle={data.numberStyle} rows={storyBreakdown(single(panel, m), data, m).rows} m={m} highlight={storyBreakdown(single(panel, m), data, m).highlight?.label} sum={storyBreakdown(single(panel, m), data, m).additive ? storyBreakdown(single(panel, m), data, m).sum : null} annotations={panel.annotations} />
                : panel.type === "share" ? <Share numberStyle={data.numberStyle} rows={storyBreakdown(single(panel, m), data, m).rows} m={m} highlight={storyBreakdown(single(panel, m), data, m).highlight?.label} sum={storyBreakdown(single(panel, m), data, m).sum} />
                : panel.type === "pictogram" ? <Pictogram rows={storyBreakdown(single(panel, m), data, m).rows} highlight={storyBreakdown(single(panel, m), data, m).highlight} sum={storyBreakdown(single(panel, m), data, m).sum} />
                : <StoryLine widget={single(panel, m)} data={data} m={m} />
              }
            />
          </div>
        ))}
      </div>
      <div className="mt-3 flex shrink-0 flex-wrap items-end justify-between gap-x-4 gap-y-1 border-t border-border pt-2 text-[length:clamp(11px,1.1cqw,calc(15px*var(--widget-scale,1)))] leading-snug text-muted-foreground">
        {s.footnote && <span className="max-w-[70%]">{s.footnote}</span>}
        <span className="ml-auto">{source}</span>
      </div>
    </div>
  );
}
