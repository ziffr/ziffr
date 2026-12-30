"use client";
// The one renderer for View Designs (GLOSSARY: View Design): it draws any design, the built-in Views included. Every
// number comes from the core's verified functions (shownSeries, the forecast, correlate, formatValue in the Number
// Style), worked out once in `designValues`; the design only says which of them each mark shows and how it looks.
// Security: a design is data. Its words are drawn as React text, never as markup, and it reaches no Metric outside
// the widget's own.
import { noValuesWords } from "@ziffr/core/total-rules";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useTakeawayHost } from "./takeaway-host";
import { compactValue, formatNumber, formatValue, health, longUnit, MINUS, tickUnit } from "@ziffr/core/format";
import { basisLabel, commonPeriod, comparedBy, correlate, periodCountLabel, periodWord, rankCorrelations, strength, type BasisChoice, type Correlation } from "@ziffr/core/correlation";
import { correlationTakeaway, driversTakeaway, sayIn } from "@ziffr/core/takeaways/takeaway";
import { TakeawayView } from "@/components/takeaway-view";
import { JudgementLine } from "@/components/judgement-line";
import { judgedAgainst, resolverFrom } from "@ziffr/core/compare";
import { dayAfter, heldText, isPartial, pointName, shownSeries, type DisplayPoint } from "@ziffr/core/display-periods";
import { periodLabel, shiftPeriod } from "@ziffr/core/periods";
import { HORIZON } from "@ziffr/core/forecast";
import { fillWidgetText } from "@ziffr/core/placeholders";
import type { Flag, Part, Piece, TextShow, TextStyle, ViewDesign } from "@ziffr/core/view-design";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { bestForecast, forecastTooWide, NO_FORECAST_WIDE, withTakeawayBand } from "@ziffr/core/methods/forecast-choice";
import { SEASON_LENGTH } from "@ziffr/core/suitability";
import { forecastTakeaway, endsOf } from "@ziffr/core/takeaways/forecast";
import { chargedOnce, drawRecipe, formatOutput, newRecipeBudget, type RecipeBudget, type TableFigures } from "@ziffr/core/design-analysis";
import { onPage, RANK_BUDGET } from "@ziffr/core/work-bound";
import { useRecipeBudget } from "./recipe-budget";
import type { RecipeResults } from "@ziffr/core/recipe-run";
import { drawnOutputs } from "@ziffr/core/analysis-recipe";
import { StatusChip } from "./header-status";
import { CalmLine, isCalmNumber } from "./calm-number";
import { hasNoValues, NoValuesNote } from "./no-values-note";
import { cn } from "@/lib/utils";
import { ApprovalMark } from "./approval-mark";
import { DesignPlot } from "./design-plot";
import { DesignBridge } from "./design-bridge";
import { DesignRange } from "./design-range";
import { ParetoMark } from "./design-pareto";
import { CumulativeMark } from "./design-cumulative";
import { BumpMark } from "./design-bump";
import { BulletMark } from "./design-bullet";
import { HeatmapMark } from "./design-heatmap";
import { ControlMark } from "./design-control";
import { FunnelMark } from "./design-funnel";
import { CohortMark } from "./design-cohort";
import { HistogramMark } from "./design-histogram";
import { PolarMark, RadarMark } from "./design-polar";
import { TreeMark } from "./design-tree";
import { ProgressMark } from "./design-progress";
import { ScoreboardMark } from "./design-scoreboard";
import { StackedMark } from "./design-stacked";
import { SlopeMark } from "./design-slope";
import { useWidgetScale } from "./widget-scale";

type Props = {
  design: ViewDesign;
  widget: Pick<Widget, "metric_ids" | "settings"> & Partial<Pick<Widget, "template">>;
  /** The widget's Metrics, in Slot order, as the person may see them. */
  metrics: Metric[];
  data: CanvasData;
  onPointContext?: (metricId: number, period: string) => void;
};

/** Everything a design can show, worked out by the core for one widget. Only what the design uses is computed. */
export type DesignValues = ReturnType<typeof designValues> & {
  setBasis: (basis: BasisChoice) => void;
  /** What the range and bridge marks draw of the recipe's tables, by step: written once by the core, so every surface reads the same text. */
  figures: TableFigures;
  /** The widget has more room than a usual one (its widget scale is above 1): its parts share the space (#778). */
  roomy: boolean;
  /** The Takeaway words are not drawn under the chart: a card hides them, or opens them from its ⋯ menu. */
  behind: boolean;
  /** The widget's own Metric ids in slot order, so a Placeholder in a text follows the slot even if a Metric is not in `metrics`. */
  widgetIds?: number[];
};

/** The numbers and words a design draws for a widget, each from the core's functions. */
/** What a widget's correlation work comes to: the pair, the ranking and the matrix, each only where the design uses it. Under the page's share of exact work (`page`,
 * charged in the order the widgets are drawn): where that is spent, the ranking says so for the Metrics it did not compare and a pair or a matrix cell says so in words. */
function correlationWork(design: ViewDesign, metrics: Metric[], data: CanvasData, basis: BasisChoice, page: RecipeBudget) {
  const uses = usage(design);
  const m = metrics[0];
  const resolve = resolverFrom(data.metrics, data.series, data);
  const opts = { yearStart: data.yearStart, basis };
  const tooMuch = (a: Metric, b: Metric): Correlation => ({ ok: false, period: commonPeriod(a.period, b.period), n: 0, why: "too-much", reason: sayIn("recipe-page-too-much", {}, { style: data.numberStyle, yearStart: data.yearStart }) });
  const one = (a: Metric, b: Metric) => onPage(page, RANK_BUDGET, () => correlate(a, b, resolve, opts)) ?? tooMuch(a, b);
  const correlation: Correlation | null = uses.pairs && metrics[1] ? one(m, metrics[1]) : null;
  const drivers = uses.drivers ? rankCorrelations(m, metrics.slice(1), resolve, { ...opts, page }) : null;
  const matrix = uses.matrix ? metrics.map((a) => metrics.map((b) => (a.id === b.id ? null : one(a, b)))) : null;
  return { correlation, drivers, matrix };
}

function designValues(design: ViewDesign, widget: Pick<Widget, "settings">, metrics: Metric[], data: CanvasData, basis: BasisChoice, recipe: RecipeResults | null, work: ReturnType<typeof correlationWork>) {
  const uses = usage(design);
  const m = metrics[0];
  const s = widget.settings;
  // Show by (spec 0018) only for a design that offers it; a Snapshot's deck counts "to date" as of its own day.
  const shown = shownSeries(m, data, design.options?.display ? s.display : undefined, { today: s.asOf ? dayAfter(s.asOf) : undefined });
  const by = shown.by;
  const all = shown.points;
  const combined = shown.combined;
  const win = s.window ?? design.options?.window?.default ?? 12;
  const pts = all.slice(-win);
  const last: DisplayPoint | undefined = all[all.length - 1];
  const targets = shown.targets;
  const option = (k: "showTarget" | "showForecast") => s[k] ?? design.options?.[k]?.default ?? k === "showTarget";
  // The target a value is judged against: a span's own when combined or condensed (the planned figures of its periods
  // together), else the period's Target Series value, else the Target Range.
  const goal = (p: DisplayPoint | undefined): Pick<Metric, "target_min" | "target_max" | "total"> => {
    if (combined || p?.condensed) return { target_min: targets?.at[p?.period ?? ""]?.min ?? null, target_max: targets?.at[p?.period ?? ""]?.max ?? null, total: undefined };
    const { target_min, target_max, total } = judgedAgainst(m, p?.period ?? "", data.targets[m.id]);
    return { target_min, target_max, total };
  };
  const name = (p: DisplayPoint, short = false) => pointName(p, by, m.period, data.yearStart, short);
  // The words under the widget: why a setting was not followed, else the target's and the Condensed Values' (spec 0033).
  // A span still running would read as a drop: the forecast starts from the last complete one.
  // The whole history is used (the latest 120 periods at most), not the window drawn, so the chart and the Takeaway say the same.
  const ahead = last?.toDate ? all.slice(0, -1) : all;
  // Values too fine or too wide to work out exactly have no forecast, which is said (never a quiet gap).
  const noForecast = uses.forecast({ showTarget: false, showForecast: option("showForecast"), hasForecast: false, hasNote: false, manyValues: false }) && forecastTooWide(ahead) ? NO_FORECAST_WIDE : null;
  const note = shown.reason ?? ([combined ? targets?.note : null, shown.note, noForecast].filter(Boolean).join(" ") || null);
  const flags: Record<Flag, boolean> = { showTarget: option("showTarget"), showForecast: option("showForecast"), hasForecast: false, hasNote: !!note, manyValues: pts.length > 1 };
  const projection = uses.forecast(flags) ? bestForecast(ahead, by, SEASON_LENGTH[by]) : null;
  // The band drawn is the range the Takeaway writes for the same period (withTakeawayBand).
  const fc = projection ? withTakeawayBand(projection.points) : null;
  flags.hasForecast = !!fc?.length;
  const { correlation, drivers, matrix } = work;
  // The Takeaways (spec 0041): what the results say in words, after the suitability checks, from the one writer in the core.
  const tctx = { style: data.numberStyle, yearStart: data.yearStart };
  const correlationTake = correlation && metrics[1] ? correlationTakeaway(m, metrics[1], correlation, tctx) : null;
  const driversTake = drivers ? driversTakeaway(m, drivers.ranked, tctx, drivers.leftOut.some((l) => l.why === "too-much")) : null;
  // A forecast says which Method it used and how that did on the past; with a Target, how likely it is to be reached. It is
  // worked out in the Metric's own period, so a widget shown by a longer period (Show by) leaves it out rather than say it in other periods.
  // The Target of the period the forecast is read at: its planned figure where it has one.
  const reachBy = ahead.length ? shiftPeriod(ahead[ahead.length - 1].period, m.period, HORIZON[m.period]) : "";
  const ends = endsOf(judgedAgainst(m, reachBy, data.targets[m.id]));
  const forecastTake = projection && !combined ? forecastTakeaway(m, ahead, tctx, flags.showTarget && (ends.min !== null || ends.max !== null) ? { ends } : {}) : null;
  // The target band shows when there is a range, and, for a combined series, when its spans have one.
  const band = (!combined || !!targets?.range) && (m.target_min !== null || m.target_max !== null);
  // The design's Analysis Recipe, on the series the widget shows of its own Metrics, by the library's functions.
  return { basis, m, metrics, by, all, pts, last, combined, targets, note, flags, fc, correlation, correlationTake, forecastTake, drivers, driversTake, matrix, band, goal, name, data, settings: s, recipe, analysis: design.analysis ?? null, offersDisplay: !!design.options?.display, win };
}

/** Which of the core's results a design needs, so a number widget never runs a correlation. */
function usage(d: ViewDesign) {
  const shows = new Set<string>();
  const whens: { show: string; when?: Flag[] }[] = [];
  const walk = (parts: Part[]) =>
    parts.forEach((p) => {
      if (p.mark === "group") walk(p.parts);
      else if (p.mark === "plot") p.marks.forEach((k) => (shows.add(k.show), whens.push({ show: k.show, when: [...(p.when ?? []), ...(k.when ?? [])] })));
      else if (p.mark === "text") p.content.forEach((c) => typeof c !== "string" && (shows.add(c.show), whens.push({ show: c.show, when: p.when })));
      else shows.add(p.show);
    });
  walk(d.parts);
  const has = (prefix: string) => [...shows].some((x) => x === prefix || x.startsWith(`${prefix}.`));
  return {
    // The forecast is worked out only when a mark that shows it is drawn: a line with its forecast switched off
    // draws exactly what it did before forecasts existed.
    forecast: (flags: Record<Flag, boolean>) => whens.some((w) => (w.show === "forecast" || w.show.startsWith("forecast.")) && (w.when ?? []).every((f) => f === "hasForecast" || flags[f])),
    pairs: shows.has("pairs") || has("correlation"),
    drivers: has("drivers") || shows.has("correlations"),
    matrix: shows.has("matrix"),
  };
}

/** Marks that draw words, not an empty drawing, when there is nothing: a row per Metric, or why there is no tree. */
const SAYS_ITSELF: Part["mark"][] = ["scoreboard", "progress", "bullet", "tree"];

/** A widget drawn from its View Design. */
export function DesignView({ design, widget, metrics, data, onPointContext }: Props) {
  // Show the numbers: "values" is the older comparison on the values as they are, never growth removed.
  const [basis, setBasis] = useState<BasisChoice>("auto");
  const roomy = useWidgetScale() > 1;
  const host = useTakeawayHost();
  // The recipe is worked out once for its real inputs, not again whenever Show the numbers is toggled.
  const budget = useRecipeBudget();
  // What a widget's work depends on besides the page's data: its design, its Metrics and its settings. The page's budget remembers the answer for this key (`chargedOnce`),
  // so a widget drawn again (the parent re-rendered, a development build drew it twice) neither charges the page again nor gets another answer.
  const ids = metrics.map((x) => x.id).join(",");
  const key = useMemo(() => JSON.stringify([design, ids, widget.settings]), [design, ids, widget.settings]);
  const drawn = useMemo(() => {
    const page = budget ?? newRecipeBudget();
    return chargedOnce(page, `recipe:${key}`, () => drawRecipe(design, metrics, data, widget.settings, page));
  }, [design, metrics, data, widget.settings, budget, key]);
  const recipe = drawn.results;
  const work = useMemo(() => {
    const page = budget ?? newRecipeBudget();
    return chargedOnce(page, `correlation:${key}:${basis}`, () => correlationWork(design, metrics, data, basis, page));
  }, [design, metrics, data, basis, budget, key]);
  const v: DesignValues = { ...designValues(design, widget, metrics, data, basis, recipe, work), figures: drawn.figures, setBasis, roomy, behind: host !== null, widgetIds: widget.metric_ids };
  const { m } = v;
  // The page has spent its share of work on recipes: the words say so and no number is shown.
  if (drawn.refusal) return <Empty>{drawn.refusal}</Empty>;
  // What the design needs and does not have says why, in the core's words where it has them.
  if (v.matrix && metrics.length < 2) return <Empty>{design.empty ?? "Needs at least two Metrics."}</Empty>;
  if (usage(design).pairs && !metrics[1]) return <Empty>{design.empty ?? "Needs two Metrics."}</Empty>;
  // Nothing to draw: plain words in place of bare axes and dashes, unless the design's mark says in words why itself.
  if (hasNoValues(metrics, data) && !design.parts.some((p) => SAYS_ITSELF.includes(p.mark))) return <NoValuesNote metrics={metrics} template={widget.template ?? ""} past={Boolean(widget.settings.asOf)} />;
  if (v.correlation && !v.correlation.ok) return <Empty>{v.correlation.reason}</Empty>;
  // Where the checks refuse (too few different values, too many gaps), the words say so and no number is shown.
  if (v.correlationTake?.kind === "refusal") return <Empty>{v.correlationTake.refusal}</Empty>;
  if (v.drivers && !v.drivers.ranked.length)
    return (
      <div className="flex h-full flex-col items-center justify-center p-4 text-center">
        <p className="widget-text-xs text-muted-foreground">No other metric with enough periods in common with {m.name}.</p>
        <NotCombined reasons={leftOutReasons(v)} />
      </div>
    );
  // A point of a combined series is a span, not one of the Metric's periods: there is no single value to ask about.
  const ctx = onPointContext && !v.combined ? (p: string) => onPointContext(m.id, p) : undefined;
  // The Calm look of a Number widget: the value and one line, keeping what says the value is not final (approval, a span not yet whole).
  if (isCalmNumber(widget)) {
    const { last } = v;
    return (
      <div className={cn("flex h-full flex-col", v.roomy && "items-center justify-center text-center")}>
        <TextView style="headline" pieces={[{ show: "latest.value" }]} v={v} />
        <div className={STYLE.caption} title={v.note ?? undefined}>
          <CalmLine metric={m} data={data} by={v.by} last={last} goal={v.goal(last)} />
          {last && (last.toDate || isPartial(last)) && <span>{heldText(last, m.period)}</span>}
          {textValue("latest.approval", v)}
        </div>
      </div>
    );
  }
  return (
    // With room to spare, what does not grow is centred rather than pinned to the top (#778).
    // A design with nothing that grows (a number without its sparkline) is centred both ways (#789).
    <div className={cn("flex h-full flex-col", design.kind === "analysis" && "gap-2", v.roomy && "justify-center", v.roomy && !growing(design.parts, v) && "items-center text-center")}>
      {/* A compact card (Home) says the latest value above bars and the usual range, as other value widgets do. */}
      {headed(design.parts) && <div className={cn(STYLE.value, "mt-0 hidden in-data-compact:block")} data-testid="compact-value">{textValue("latest.value", v)}</div>}
      {design.parts.map((p, i) => <PartView key={i} part={p} v={v} ctx={ctx} />)}
      {!v.behind && <TakeawayWords v={v} drivers={false} />}
      {host?.mode === "panel" && <TakeawayPanel v={v} host={host} title={m.name} />}
    </div>
  );
}

/** The words an analysis says about its result, in the order they were always drawn; `drivers` picks the drivers' (drawn under their rows). */
function TakeawayWords({ v, drivers }: { v: DesignValues; drivers: boolean }) {
  if (drivers) {
    return (
      <>
        {(v.driversTake?.rows ?? []).filter((r) => r.takeaway.kind === "refusal").map((r) => <p key={r.metric.id} className="widget-text-xs mt-1 text-muted-foreground">{r.metric.name}: {r.takeaway.refusal}</p>)}
        {v.driversTake && <TakeawayView takeaway={v.driversTake}><BasisButton v={v} /></TakeawayView>}
      </>
    );
  }
  return (
    <>
      {v.correlationTake && <TakeawayView takeaway={v.correlationTake}><BasisButton v={v} /></TakeawayView>}
      {v.forecastTake?.kind === "answer" && <TakeawayView takeaway={v.forecastTake} />}
    </>
  );
}

/** Whether the design has any Takeaway words to show. */
const hasTakeaway = (v: DesignValues) => !!(v.correlationTake || v.forecastTake?.kind === "answer" || v.driversTake);

/** All of the Takeaway words in one panel, opened from the card's ⋯ menu: the sentence stays with its honesty lines. */
function TakeawayPanel({ v, host, title }: { v: DesignValues; host: Extract<NonNullable<ReturnType<typeof useTakeawayHost>>, { mode: "panel" }>; title: string }) {
  const has = hasTakeaway(v);
  const { setHas } = host;
  useEffect(() => {
    setHas(has);
    return () => setHas(false);
  }, [has, setHas]);
  if (!has) return null;
  return (
    <Dialog open={host.open} onOpenChange={host.setOpen}>
      <DialogContent size="lg">
        <DialogTitle>Takeaway: {title}</DialogTitle>
        <DialogDescription className="sr-only">What this Widget shows, in words, with how it was worked out.</DialogDescription>
        <div className="text-sm">
          <TakeawayWords v={v} drivers={false} />
          <TakeawayWords v={v} drivers />
        </div>
        <JudgementLine />
      </DialogContent>
    </Dialog>
  );
}

const drawn = (when: Flag[] | undefined, v: DesignValues) => (when ?? []).every((f) => v.flags[f]);

/** Whether any part drawn takes the free space: a plot, a gauge, a polar plot, a radar, a tree or rows. */
const growing = (parts: Part[], v: DesignValues): boolean => parts.some((p) => drawn(p.when, v) && (p.mark === "group" ? growing(p.parts, v) : p.mark === "plot" || p.mark === "gauge" || p.mark === "rows" || p.mark === "polar" || p.mark === "radar" || p.mark === "tree" || p.mark === "scoreboard" || p.mark === "range" || p.mark === "bridge" || p.mark === "progress" || p.mark === "bullet" || p.mark === "stacked" || p.mark === "pareto" || p.mark === "slope" || p.mark === "cumulative" || p.mark === "bump" || p.mark === "heatmap" || p.mark === "histogram" || p.mark === "control" || p.mark === "funnel" || p.mark === "cohort"));

/** Whether a design draws bars or the usual range: those show no value of their own. */
const headed = (parts: Part[]): boolean => parts.some((p) => p.mark === "control" || (p.mark === "plot" && p.marks.some((x) => x.mark === "bar")));

function PartView({ part, v, ctx }: { part: Part; v: DesignValues; ctx?: (period: string) => void }): ReactNode {
  if (!drawn(part.when, v)) return null;
  switch (part.mark) {
    case "text":
      return <TextView style={part.style} pieces={part.content} v={v} />;
    case "group":
      return (
        <div className={cn("flex", part.direction === "row" ? "flex-wrap items-center gap-1.5" : "h-full flex-col", part.align === "center" && "items-center justify-center", part.style && STYLE[part.style])}>
          {part.parts.map((p, i) => <PartView key={i} part={p} v={v} ctx={ctx} />)}
        </div>
      );
    case "plot":
      return (
        // A plot without axes is a sparkline: a fixed, small height, so a tall card on a phone does not stretch small dips
        // into dramatic ones (#16). In a short card it gives way (min-h-0, clipped to its box) rather than drawing over the
        // comparison line under the widget (#568).
        // With room to spare it takes the free height instead (#778), between a strip of 1:12 and one of 1:2.2, so it
        // neither stays a hairline under a large number nor turns into a cliff.
        <div className={part.axes !== "none" ? "min-h-0 flex-1" : v.roomy ? "max-h-[45cqw] min-h-[max(calc(3rem*var(--widget-scale,1)),8cqw)] flex-1 overflow-hidden pt-[1em]" : "mt-auto h-[calc(3rem*var(--widget-scale,1))] min-h-0 shrink overflow-hidden pt-2"}>
          <DesignPlot part={part} v={v} onPointContext={ctx} />
        </div>
      );
    case "range":
    case "bridge":
      return <TableMark part={part} v={v} />;
    case "gauge":
      return <GaugeMark v={v} />;
    case "polar":
      return <PolarMark part={part} v={v} />;
    case "heatmap":
      return <HeatmapMark v={v} />;
    case "control":
      return <ControlMark v={v} />;
    case "funnel":
      return <FunnelMark v={v} />;
    case "cohort":
      return <CohortMark v={v} />;
    case "histogram":
      return <HistogramMark v={v} />;
    case "radar":
      return <RadarMark part={part} v={v} />;
    case "tree":
      return <TreeMark part={part} v={v} />;
    case "bullet":
      return <BulletMark v={v} />;
    case "progress":
      return <ProgressMark v={v} />;
    case "scoreboard":
      return <ScoreboardMark v={v} />;
    case "stacked":
      return <StackedMark v={v} />;
    case "pareto":
      return <ParetoMark v={v} />;
    case "slope":
      return <SlopeMark v={v} />;
    case "cumulative":
      return <CumulativeMark v={v} />;
    case "bump":
      return <BumpMark v={v} />;
    case "rows":
      if (part.show === "values") return <ValueRows v={v} limit={part.limit === "rows" ? v.settings.rows ?? 6 : part.limit ?? 6} ctx={ctx} />;
      if (part.show === "matrix") return <MatrixRows v={v} />;
      if (part.show === "correlations") return <DriverRows v={v} />;
      return <NotCombined reasons={v.drivers ? leftOutReasons(v) : matrixReasons(v)} />;
  }
}

/** A range or a bridge: the figures of its recipe table, with the output's label as a small caption apart from them. */
function TableMark({ part, v }: { part: Extract<Part, { mark: "range" | "bridge" }>; v: DesignValues }) {
  const step = part.show.slice("recipe.".length);
  const figures = v.figures[step];
  const caption = v.analysis?.outputs.find((o) => o.step === step)?.label;
  if (part.mark === "bridge") return <DesignBridge figures={figures?.mark === "bridge" ? figures : undefined} caption={caption} />;
  return <DesignRange figures={figures?.mark === "range" ? figures : undefined} tone={part.tone} caption={caption} />;
}

// The Theme's type scale: a design picks a step, never a size, colour or font of its own. Each step grows with the
// card (widget-text-*, #763); the headline also with the card's width, up to a cap that grows the same way.
const STYLE: Record<TextStyle, string> = {
  headline: "text-[length:clamp(var(--text-3xl),13cqw,calc(5rem*var(--widget-scale,1)))] leading-none font-semibold tracking-[-0.03em]",
  value: "widget-text-xl -mt-1 font-semibold tracking-[-0.02em]",
  caption: "widget-text-xs mt-1 flex flex-wrap items-center gap-[0.5em] text-muted-foreground",
  body: "widget-text-xs mb-1 text-muted-foreground",
  note: "widget-text-xs mt-0.5 text-muted-foreground",
};

const ROOMY_VALUE = "text-[length:clamp(calc(var(--text-xl)*var(--widget-scale,1)),6cqw,calc(var(--text-xl)*var(--widget-scale,1)*2.2))]";

/** A design's words with their Placeholders filled in, by the widget's Metric slots (a Metric the viewer may not see is empty). */
const say = (text: string | undefined, v: DesignValues) => fillWidgetText(text, { metric_ids: v.widgetIds ?? v.metrics.map((m) => m.id), settings: v.settings }, v.data);

function TextView({ style, pieces, v }: { style?: TextStyle; pieces: Piece[]; v: DesignValues }) {
  // Words are React text: markup in them is shown as the characters it is made of, never run.
  const body = pieces.map((p, i) => {
    if (typeof p === "string") return <span key={i}>{say(p, v)}</span>;
    const value = style === "headline" && (p.show === "latest.value" || p.show === "forecast.value") && longUnit(v.m) ? headlineValue(p.show, v) : textValue(p.show, v);
    if (value === null || value === "") return null;
    return (
      <span key={i}>
        {say(p.before, v)}
        {p.style === "strong" ? <span className="font-medium text-foreground">{value}</span> : value}
        {say(p.after, v)}
      </span>
    );
  });
  if (style === "headline") return <div className="flex items-baseline gap-2"><span className={STYLE.headline}>{body}</span></div>;
  // A compact card leaves a design's footnote to the Metric page.
  if (style === "body" || style === "note") return <p className={cn(STYLE[style], style === "note" && "in-data-compact:hidden")}>{body}</p>;
  // A value under a gauge that fills a large card grows with the card's width, so it stays in proportion (#778).
  if (style === "value" && v.roomy) return <div className={cn(STYLE.value, ROOMY_VALUE)}>{body}</div>;
  return <div className={style ? STYLE[style] : undefined}>{body}</div>;
}

/** A headline figure whose unit is long: the unit small beside the number, on a line of its own where there is no room,
 * so the figure never wraps over what stands under it (#2196). Read as the one text it always was. */
function headlineValue(show: "latest.value" | "forecast.value", v: DesignValues): ReactNode {
  const value = show === "latest.value" ? v.last?.value : v.fc?.[v.fc.length - 1]?.value;
  if (value === undefined) return textValue(show, v);
  const number = formatValue(tickUnit(v.m), value, v.data.numberStyle);
  const unit = <span className="inline-block text-[length:max(0.35em,var(--text-sm))] leading-tight tracking-normal">{longUnit(v.m)}</span>;
  if (v.m.unit_position !== "before") return <>{number} {unit}</>;
  const sign = number.startsWith(MINUS) ? MINUS : "";
  return <>{sign}{unit} {number.slice(sign.length)}</>;
}

/** A value a text shows, written by the core: formatValue in the Number Style, pointName, the correlation's words. */
function textValue(show: TextShow, v: DesignValues): ReactNode {
  if (show.startsWith("recipe.")) return recipeText(show.slice("recipe.".length), v);
  const { m, last, data, fc, correlation: c, drivers } = v;
  const ns = data.numberStyle;
  const top = drivers?.ranked[0];
  const end = fc?.[fc.length - 1];
  switch (show) {
    case "metric.name":
      return m.name;
    case "latest.value":
      return formatValue(m, last?.value, ns);
    case "latest.period":
      // "Q4 26, 2 of 3 months" fits a small card; the tooltip says "to date" in full.
      if (!last) return noValuesWords(m);
      return last.toDate || isPartial(last) ? <span title={v.name(last)}>{periodLabel(last.period, v.by, data.yearStart, true)}, {heldText(last, m.period)}</span> : v.name(last);
    case "latest.status":
      // The headline stays neutral; the chip says on or off target (one colour rule, see target-chip).
      return <StatusChip metric={{ ...m, ...v.goal(last) }} value={last?.value} note={v.note} numberStyle={ns} />;
    case "latest.approval":
      return last ? <ApprovalMark data={data} metricId={m.id} period={last.period} through={v.combined ? last.through : undefined} /> : null;
    case "target.note":
      return v.note;
    case "forecast.value":
      return end ? formatValue(m, end.value, ns) : null;
    case "forecast.period":
      return end ? periodLabel(end.period, v.by, data.yearStart) : null;
    case "forecast.low":
      return end ? compactValue(m, end.lo, ns) : null;
    case "forecast.high":
      return end ? compactValue(m, end.hi, ns) : null;
    case "correlation.strength":
      return c?.ok ? strength(c.r) : null;
    case "correlation.r":
      return c?.ok ? <span className="fig">{formatNumber(c.r, 2, ns)}</span> : null;
    case "correlation.over":
      return c?.ok ? `· ${basisLabel(c)}, ${comparedBy(c) ?? `over ${periodCountLabel(c.period, c.n)}`}` : null;
    case "drivers.name":
      return top?.metric.name ?? null;
    case "drivers.strength":
      return top ? strength(top.result.r) : null;
    case "drivers.over":
      return top ? [basisLabel(top.result), comparedBy(top.result)].filter(Boolean).join(", ") : null;
  }
}

/** A recipe output as text: its one value, or a series' latest, in the output's unit (formatOutput). */
function recipeText(step: string, v: DesignValues): string | null {
  const out = drawnOutputs(v.analysis).find((o) => o.step === step);
  const res = v.recipe?.[step];
  if (!out || !res) return null;
  const value = res.kind === "value" ? res.value : res.points[res.points.length - 1]?.value;
  return value === null || value === undefined ? null : formatOutput(out.unit, v.m, value, v.data.numberStyle);
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="widget-text-xs flex h-full items-center justify-center p-4 text-center text-muted-foreground">{children}</div>;
}

/** Semicircle gauge: the target band in green, the needle at the latest value. It fills the space its card leaves it,
 * keeping its shape, from a small Widget to a presented one (#763); never smaller than 4rem high. */
function GaugeMark({ v }: { v: DesignValues }) {
  const { m, last } = v;
  const value = last?.value;
  const goal = v.goal(last);
  const all = [...v.pts.map((p) => p.value), goal.target_min, goal.target_max].filter((x): x is number => x !== null && x !== undefined);
  const lo = Math.min(...all) * 0.9;
  const hi = Math.max(...all) * 1.1;
  const t = (x: number) => Math.min(1, Math.max(0, (x - lo) / (hi - lo || 1)));
  const pt = (f: number, r: number) => [60 - r * Math.cos(Math.PI * f), 60 - r * Math.sin(Math.PI * f)] as const;
  const arc = (a: number, b: number, r: number) => {
    const [x1, y1] = pt(a, r);
    const [x2, y2] = pt(b, r);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
  };
  // Without a target there is nothing to call good or bad: a plain dial, no green band.
  const aimed = goal.target_min !== null || goal.target_max !== null;
  const tMin = goal.target_min !== null ? t(goal.target_min) : 0;
  const tMax = goal.target_max !== null ? t(goal.target_max) : 1;
  const ok = value !== undefined && health(goal, value) !== "bad";
  const [nx, ny] = pt(value === undefined ? 0 : t(value), 40);
  return (
    <div className="relative min-h-16 w-full flex-1">
    <svg viewBox="0 0 120 68" className="absolute inset-0 size-full" role="img" aria-label={`${m.name} ${formatValue(m, value, v.data.numberStyle)}${aimed ? " against target" : ""}`}>
      <path d={arc(0, 1, 46)} stroke="var(--accent)" strokeWidth={10} fill="none" />
      {aimed && <path d={arc(tMin, tMax, 46)} stroke="var(--good)" strokeOpacity={0.45} strokeWidth={10} fill="none" />}
      {value !== undefined && <line x1={60} y1={60} x2={nx} y2={ny} stroke={ok ? "var(--foreground)" : "var(--bad)"} strokeWidth={2.5} strokeLinecap="round" />}
      <circle cx={60} cy={60} r={3.5} fill="var(--foreground)" />
    </svg>
    </div>
  );
}

function ValueRows({ v, limit, ctx }: { v: DesignValues; limit: number; ctx?: (period: string) => void }) {
  const { m, data } = v;
  const rows = v.all.slice(-limit).reverse();
  // With room to spare the rows share the free height, each at most 3em, and the table is centred (#778).
  const table = (
    <table className="widget-text-sm w-full" style={v.roomy ? { height: `min(100%, ${rows.length * 3}em)` } : undefined}>
      <tbody>
        {rows.map((r) => (
          <tr key={r.period} className="border-b border-border last:border-0" onContextMenu={ctx ? () => ctx(r.period) : undefined}>
            <td className="py-[0.43em] text-muted-foreground"><span className="flex items-center gap-1" title={r.toDate || isPartial(r) ? v.name(r) : undefined}>{v.name(r, true)}<ApprovalMark data={data} metricId={m.id} period={r.period} through={v.combined ? r.through : undefined} short /></span></td>
            <td className={cn("fig py-[0.43em] text-right", health(v.goal(r), r.value) === "bad" && "text-destructive")}>{formatValue(m, r.value, data.numberStyle)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return v.roomy ? <div className="flex min-h-0 flex-1 flex-col justify-center">{table}</div> : table;
}

/** Why Metrics are kept to their own period, once each (Aggregation none), so a missing pair is never silent. */
function NotCombined({ reasons }: { reasons: string[] }) {
  const unique = [...new Set(reasons)];
  if (!unique.length) return null;
  return <ul className="widget-text-xs mt-1 space-y-0.5 text-muted-foreground">{unique.map((r) => <li key={r}>{r}</li>)}</ul>;
}

const leftOutReasons = (v: DesignValues) => [...new Set((v.drivers?.leftOut ?? []).map((l) => (l.why === "not-combined" || l.why === "too-much" ? l.reason : `${l.metric.name}: ${l.reason}`)))];
const matrixReasons = (v: DesignValues) => (v.matrix ?? []).flat().flatMap((c) => (c && !c.ok && c.why === "not-combined" ? [c.reason] : []));

function MatrixRows({ v }: { v: DesignValues }) {
  const { metrics, matrix, data } = v;
  const ns = data.numberStyle;
  // Each pair on its common period: the longer of the two, the shorter combined by its Aggregation.
  return (
    // With room to spare the matrix sits in the middle of the card, not in its top-left corner (#778).
    <div className={cn("h-full overflow-auto", v.roomy && "flex flex-col items-center justify-center")}>
      <table className="widget-text-xs">
        <thead>
          <tr>
            <th />
            {metrics.map((m) => <th key={m.id} className="max-w-20 rotate-180 px-1 pb-1 text-left font-medium [writing-mode:vertical-rl]">{m.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {metrics.map((a, i) => (
            <tr key={a.id}>
              <th className="pr-2 text-right font-medium whitespace-nowrap">{a.name}</th>
              {metrics.map((b, j) => {
                const c = matrix?.[i][j];
                const r = a.id === b.id ? 1 : c?.ok ? c.r : null;
                const title = a.id === b.id ? undefined : !c ? undefined : c.ok ? [`r = ${formatNumber(c.r, 2, ns)}`, basisLabel(c), comparedBy(c) ?? `over ${periodCountLabel(c.period, c.n)}`].join(", ") : c.reason;
                const bg = r === null ? "var(--muted)" : r >= 0 ? `color-mix(in oklch, var(--chart-1) ${Math.abs(r) * 55}%, var(--card))` : `color-mix(in oklch, var(--bad) ${Math.abs(r) * 55}%, var(--card))`;
                return (
                  <td key={b.id} title={title} className={cn("fig size-[calc(2.75rem*var(--widget-scale,1))] text-center", r !== null && Math.abs(r) > 0.6 && "text-[var(--primary-foreground)]")} style={{ background: bg }}>
                    {r === null ? "–" : formatNumber(r, 2, ns)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <BasisNote v={v} results={(matrix ?? []).flat().flatMap((c) => (c?.ok ? [c] : []))} />
    </div>
  );
}

/** The choice of what a comparison is made on: growth removed, or the values as they are; it goes inside Show the numbers. */
function BasisButton({ v }: { v: DesignValues }) {
  return (
    <p className="mt-1">
      Two Metrics that both grow look related even when nothing links them, so by default growth is removed. {v.basis === "values" ? "Now compared on the values as they are. " : ""}
      <button type="button" className="underline" onClick={() => v.setBasis(v.basis === "values" ? "auto" : "values")}>
        {v.basis === "values" ? "Remove growth again" : "Compare on the values as they are"}
      </button>
    </p>
  );
}

/** Which basis the comparisons were made on, in words, and Show the numbers: the older comparison on the values as they are. */
function BasisNote({ v, results }: { v: DesignValues; results: Extract<Correlation, { ok: true }>[] }) {
  const words = [...new Set(results.map((r) => basisLabel(r)))];
  return (
    <div className="widget-text-xs mt-1 text-muted-foreground">
      {words.length > 0 && <p>{words.length === 1 ? words[0] : "Compared by change where both grow, by value otherwise"}.</p>}
      <details>
        <summary className="cursor-pointer">Show the numbers</summary>
        <BasisButton v={v} />
      </details>
    </div>
  );
}

function DriverRows({ v }: { v: DesignValues }) {
  const ns = v.data.numberStyle;
  return (
    <>
    <ul className="space-y-1">
      {(v.drivers?.ranked ?? []).filter((_, i) => v.driversTake?.rows[i].takeaway.kind !== "refusal").map(({ metric: o, result: res }) => (
        <li key={o.id} title={[basisLabel(res), comparedBy(res)].filter(Boolean).join(", ")} className="widget-text-xs grid grid-cols-[minmax(0,10.67em)_1fr_4em] items-center gap-[0.67em]">
          <span className="truncate">{o.name}{res.combined && <span className="text-muted-foreground"> · by {periodWord(res.period)}</span>}</span>
          <span className="h-[0.67em] rounded-full bg-[var(--accent)]">
            <span className="block h-[0.67em] rounded-full" style={{ width: `${Math.abs(res.r) * 100}%`, background: res.r >= 0 ? "var(--chart-1)" : "var(--bad)" }} />
          </span>
          <span className="fig text-right">{formatNumber(res.r, 2, ns)}</span>
        </li>
      ))}
    </ul>
    {!v.behind && <TakeawayWords v={v} drivers />}
    </>
  );
}
