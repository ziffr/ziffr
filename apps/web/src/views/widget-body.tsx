"use client";
// Draws a Widget (GLOSSARY: Widget, View): the Views for Metrics and Analyses are View Designs drawn by one renderer
// (design-view.tsx); Findings, the Note Widget and the free layout are drawn by their own code.
import { isRecipeOf, missingQuestion } from "@ziffr/core/analyses-design";
import { readRecipe } from "@ziffr/core/pinned-analysis";
import { BUILT_IN_DESIGNS, isDesignedView } from "@ziffr/core/built-in-designs";
import { inputsProblem, targetProblem } from "@ziffr/core/formula";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { fillSettings } from "@ziffr/core/placeholders";
import dynamic from "next/dynamic";
import { NoteBody } from "./note-view";
import { ProvisionalNote } from "./provisional-note";
import { AnalysisBody } from "./analysis-body";
import { OfferedTileBody } from "./offered-tile";
import { drawsOffered } from "@ziffr/core/offered-limits";
import { overlayData } from "@ziffr/core/offered-overlay";
import { CompareStrip, DEFAULT_COMPARE } from "@/components/compare-strip";
import { templateOf } from "./templates";
import { useSeriesReady } from "@/canvas/series-store";
import { widgetMetricIds } from "@ziffr/core/widget-metrics";
import { holdsManyRatings } from "@ziffr/core/rating-widget-kinds";
import { dataAsOf } from "@ziffr/core/snapshot-periods";
import { useEffect, useState, type ComponentProps } from "react";
import { WhenSeen } from "@/components/when-seen";
import { DesignView } from "./design-view";
import { ANALYSIS_NOT_INCLUDED, TEMPLATE_QUESTION } from "@ziffr/core/analyses-list";
import { isCalmNumber } from "./calm-number";
import { DesignBoundary } from "./design-boundary";
import { GoalsHeatmap } from "./goals-heatmap";
import { GoalsOverview } from "./goals-overview";
import { GoalsThenNow } from "./goals-then-now";
import { GoalsChanges } from "./goals-changes";
import { WhatChanged } from "./what-changed";
import { Streak } from "./streak";
import { VarianceTable } from "./variance-table";
import { OverdueBoard } from "./overdue-board";
import { GoalsCheckIns } from "./goals-check-ins";
import { GoalsBelowTarget } from "./goals-below-target";
import { GoalTile } from "./goal-tile";
import { RatingPlaceholder } from "./rating-placeholder";


// Observable Plot is only needed by stories: their code loads with the first story shown (still rendered on the server).
const StoryBody = dynamic(() => import("./story").then((m) => m.StoryBody));

// A dashboard draws its charts as they come into view (`lazy`): only there are the chart code chunks loaded on demand, and they
// are fetched when the page is idle, so a print or export finds them loaded. Every other page (decks, View Links, Snapshots,
// present, print) imports them plainly, so its charts are in the server-rendered HTML.
type DesignMod = typeof import("./design-view");
type StoryMod = typeof import("./story");
let designMod: DesignMod | null = null;
let storyMod: StoryMod | null = null;
const loadDesign = () => import("./design-view").then((m) => (designMod = m));
const loadStory = () => import("./story").then((m) => (storyMod = m));
function LazyDesignView(props: ComponentProps<typeof DesignView>) {
  const [mod, setMod] = useState(designMod);
  useEffect(() => { if (!mod) void loadDesign().then(setMod); }, [mod]);
  return mod ? <mod.DesignView {...props} /> : <ChartSkeleton />;
}
function LazyStoryBody(props: ComponentProps<typeof StoryBody>) {
  const [mod, setMod] = useState(storyMod);
  useEffect(() => { if (!mod) void loadStory().then(setMod); }, [mod]);
  return mod ? <mod.StoryBody {...props} /> : <ChartSkeleton />;
}

// Only a line or columns Widget marks its points with notes; no other view of the same Metric does.
const withoutNotes = (data: CanvasData): CanvasData => (data.chartNotes ? { ...data, chartNotes: undefined } : data);

/** The quiet box that stands where a chart will be: it fills the widget, so nothing moves when the chart arrives. */
function ChartSkeleton() {
  return <div aria-busy="true" aria-label="Loading values" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
}

type Props = {
  /** The title is read only by a Note Widget, whose heading it is. */
  widget: Pick<Widget, "template" | "metric_ids" | "settings"> & Partial<Pick<Widget, "title">>;
  data: CanvasData;
  onPointContext?: (metricId: number, period: string) => void;
  /** Right-click on one row of a breakdown. */
  onRowContext?: (metricId: number, label: string, period: string) => void;
  /** Draw the chart only when the widget is near the screen (a dashboard of many widgets); its box is there at once. */
  lazy?: boolean;
  /** True only where a signed-in person has this widget on their own screen (a dashboard frame): a pinned standing is asked of the server for them. A link, a slide or a preview leaves it off. */
  forPerson?: boolean;
};

/** The widget's Metrics that the viewer may see, in its order. */
export function widgetMetrics(widget: Pick<Widget, "metric_ids">, data: CanvasData) {
  return widget.metric_ids.map((id) => data.metrics.find((m) => m.id === id)).filter((m): m is Metric => !!m);
}

/** What a Tag widget says when it has no Metric to draw: the same words whether the Tag has none, or only Metrics the viewer may not see. */
function TagEmpty({ view }: { view?: Widget["settings"]["tagView"] }) {
  const words = view?.removed ? "This Tag was removed. Pick another Tag for this widget." : view?.name ? `No Metric tagged ${view.name} that you can see.` : "No Metric with this Tag that you can see.";
  return <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">{words}</div>;
}

/** A widget's body, drawn by its View, with the line that marks a Provisional value under it. */
export function WidgetBody(props: Props) {
  const { widget, data } = props;
  // In words under every View, so no kind of Widget can drop a number because it cannot draw a mark (spec 0149).
  // A widget of a kept period (`asOf`) shows completed values only.
  // A Goals Widget set to all Ratings keeps no ids: its caption names those of the Ratings it reads.
  const allRatings = holdsManyRatings(widget.template) && (widget.settings as { ratingSource?: unknown }).ratingSource === "all";
  const marked = widget.template === "note" || widget.settings.asOf ? []
    : allRatings ? data.metrics.filter((m) => m.kind === "rating" && !m.archived_at && !m.hidden_from_lists).map((m) => m.id)
    : widgetMetricIds(widget.metric_ids, widget.settings);
  if (!marked.some((id) => data.provisional?.[id])) return <Body {...props} />;
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="min-h-0 flex-1 overflow-auto"><Body {...props} /></div>
      <ProvisionalNote data={data} metricIds={marked} named={marked.length > 1 || !!widget.title} className="max-h-[45%] shrink-0 overflow-y-auto px-3 pb-1" />
    </div>
  );
}

function Body({ widget, data: live, onPointContext, onRowContext, lazy, forPerson }: Props) {
  const Design = lazy ? LazyDesignView : DesignView;
  const Story = lazy ? LazyStoryBody : StoryBody;
  const later = (node: React.ReactNode) => (lazy ? <WhenSeen fallback={<ChartSkeleton />}>{node}</WhenSeen> : node);
  // A widget of a deck made from a Snapshot draws the values of that period only (spec 0013).
  const data = widget.settings.asOf ? dataAsOf(live, widget.settings.asOf) : live;
  const ms = widgetMetrics(widget, data);
  // A page sends only the series it draws; one placed or picked since is fetched, with a quiet placeholder meanwhile.
  const ready = useSeriesReady(widgetMetricIds(widget.metric_ids, widget.settings), data);
  // On a dashboard the chart code loads when the browser is idle, before anyone prints it (see LazyDesignView).
  useEffect(() => {
    if (!lazy) return;
    const warm = () => { void loadDesign(); void loadStory(); };
    const id = typeof requestIdleCallback === "function" ? requestIdleCallback(warm) : (setTimeout(warm, 200) as unknown as number);
    return () => { if (typeof cancelIdleCallback === "function") cancelIdleCallback(id); else clearTimeout(id); };
  }, [lazy]);
  // A Note Widget draws its own words and no Metric.
  if (widget.template === "note") return <NoteBody settings={widget.settings} heading={widget.title} />;
  // A Goals overview reads its own Ratings (for the viewer, or from the page's data): before the series check, because "all" holds no Metric ids (goals-overview.tsx).
  if (widget.template === "goals-below-target") return <GoalsBelowTarget widget={widget} data={data} forPerson={forPerson} />;
  if (widget.template === "goals-overview") return <GoalsOverview widget={widget} data={data} forPerson={forPerson} />;
  if (widget.template === "goals-then-now") return <GoalsThenNow widget={widget} data={data} forPerson={forPerson} />;
  if (widget.template === "overdue-board") return <OverdueBoard widget={widget} data={data} forPerson={forPerson} />;
  if (widget.template === "what-changed") return <WhatChanged widget={widget} data={data} forPerson={forPerson} />;
  if (widget.template === "goals-changes") return <GoalsChanges widget={widget} data={data} forPerson={forPerson} />;
  // The Check-in status names people: asked of the server for this person on a live dashboard; a Snapshot or deck draws only counts (goals-check-ins.tsx).
  if (widget.template === "goals-check-ins") return <GoalsCheckIns widget={widget} data={data} forPerson={forPerson} />;
  if (widget.template === "goals-heatmap") return <GoalsHeatmap widget={widget} data={data} forPerson={forPerson} />;
  // A widget of "all Metrics tagged X" with nothing this viewer may see says so, and nothing about what they may not (spec 0038).
  if (widget.settings.tagSource && widget.metric_ids.length === 0) return <TagEmpty view={widget.settings.tagView} />;
  if (!ready) return <div aria-busy="true" aria-label="Loading values" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
  // A Streak judges final values against the Targets the page already holds: after the series check, so it waits for them.
  if (widget.template === "streak") return <Streak widget={widget} data={data} />;
  // A Variance table reads final values and the Targets the page already holds: after the series check, so it waits for them.
  if (widget.template === "variance-table") return <VarianceTable widget={widget} data={data} />;
  // The Goal tile is the one widget that draws a Rating: its Steps with their tone, the note extract and a small trend (goal-tile.tsx).
  if (widget.template === "goal") {
    const m = widget.metric_ids.map((id) => data.metrics.find((x) => x.id === id)).find((x) => x?.kind === "rating");
    return m ? <GoalTile metric={m} data={data} nameInFrame={!widget.title || widget.title.trim() === m.name} /> : <p className="p-3 text-sm text-muted-foreground">This Rating is not shown to you.</p>;
  }
  // A Rating's values are Steps, not figures: a widget made before Ratings were kept out of widgets draws no axis for it (rating-placeholder.tsx).
  const rated = widgetMetricIds(widget.metric_ids, widget.settings).map((id) => data.metrics.find((x) => x.id === id)).filter((x): x is Metric => x?.kind === "rating");
  // Progress against target is the other widget that draws a Rating: its latest Step against its Target, worked out in the core (progress-bars.ts).
  if (rated.length && widget.template !== "progress") return <RatingPlaceholder metrics={rated} series={data.series} />;
  if (widget.template === "canvas") return <p className="p-3 text-sm text-muted-foreground">Ziffr no longer draws free layouts. This one is kept as it is.</p>;
  // A Slide Element draws on a slide only (decks/elements); nothing else places one.
  if (widget.template === "slide") return null;
  // Forecast, correlation, drivers and matrix work their question out on every read: only where the Workspace's plan includes it (spec 0116).
  const question = TEMPLATE_QUESTION[widget.template];
  // Where the plan lacks the question, a result this widget kept for this person is shown as saved; else the plan sentence.
  if (question && missingQuestion([question], data.plan)) {
    if (isRecipeOf(readRecipe(widget.settings.analysis), widget.template, widget.metric_ids)) return later(<AnalysisBody widget={widget} data={data} forPerson={forPerson} />);
    return <p className="flex h-full items-center justify-center p-4 text-center widget-text-xs text-muted-foreground">{ANALYSIS_NOT_INCLUDED}</p>;
  }
  if (widget.template === "analysis") return later(<AnalysisBody widget={widget} data={data} forPerson={forPerson} />);
  // An Offered Metric has its own block of data (never the Workspace's Metrics). It is laid over a copy of the data scoped to this
  // Widget only (spec 0100 decision 3), so the Metric list, search and every other reader still see nothing offered.
  const offeredIds = widgetMetricIds(widget.metric_ids, widget.settings).filter((id) => data.offered?.[id]);
  const over = offeredIds.length ? overlayData(data, offeredIds) : null;
  if (over && (over.problem || !drawsOffered(widget.template) || !over.shown.length)) {
    const tile = data.offered![offeredIds[0]];
    if (over.problem) return <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">{over.problem}</div>;
    // A View that does not draw an Offered Metric as a series (a saved forecast or correlation, say) keeps what it always showed: one tile.
    // Where the Offer is gone the tile says so in its own words ("Not available", "No longer available").
    return <OfferedTileBody tile={drawsOffered(widget.template) && tile.state === "available" ? { state: "not_available" } : tile} numberStyle={data.numberStyle} />;
  }
  const d = over ? over.data : data;
  const mm = over ? widget.metric_ids.map((id) => d.metrics.find((x) => x.id === id)).filter((x): x is Metric => !!x) : ms;
  // A Funnel is the one multi-Metric View that keeps going: a step this viewer may not see is drawn as "not available to you" (no name, no value), the rest as usual.
  if (widget.template === "funnel" && mm.length === 0) return <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">No step of this funnel is available to you.</div>;
  if (widget.template !== "funnel" && mm.length + (over?.unavailable ?? 0) < widgetMetricIds(widget.metric_ids, widget.settings).length) {
    return <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">No access to this metric. Ask its owner to share it.</div>;
  }
  // Every tile that draws an offered number names its source; a count (never a name) says how many were not served.
  // A Widget of one Offered Metric gets the compare strip an own card has, worked out from the series already served (no read);
  // several series show their newest values in the list instead, since a strip under many names would belong to none of them.
  const stripOf = over && !isCalmNumber(widget) && over.shown.length === 1 && templateOf(widget).kind === "metric" && (d.series[over.shown[0].slug]?.length ?? 0) > 1 ? over.shown[0] : null;
  const framed = (node: React.ReactNode) => over ? (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="min-h-0 flex-1">{node}</div>
      {stripOf && <div className="shrink-0 px-3 pb-1"><CompareStrip metric={stripOf} data={d} keys={widget.settings.compare ?? DEFAULT_COMPARE} target full={widget.settings.fullPeriods} /></div>}
      <p className="shrink-0 break-words px-3 pb-1 text-[11px] text-muted-foreground print:hidden">Offered by {over.sources.join(", ")}{over.unavailable ? `. ${over.unavailable} not available` : ""}</p>
    </div>
  ) : node;
  const m = mm[0];
  // Several Offered Metrics in one View are drawn by the real View, like several own Metrics: its Target and polarity come from the Offer,
  // and a repeated name is already the source's name in `shown` (core/offered-overlay.ts).
  // A Derived Metric whose inputs are counted by different periods has no value in any period: it says why. So does one
  // without values because a Metric it reads the target of has none to read.
  const broken = inputsProblem(m, d.metrics) ?? (d.series[m.slug]?.length ? null : targetProblem(m, d.metrics, d.targets));
  if (broken) return <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">{broken}</div>;
  if (isDesignedView(widget.template)) return framed(later(<Design design={BUILT_IN_DESIGNS[widget.template]} widget={widget} metrics={mm} data={widget.template === "line" || widget.template === "bars" ? d : withoutNotes(d)} onPointContext={onPointContext} />));
  // A Workspace's View Design: the widget's own checked copy (the core checks it on every save).
  if (widget.template === "design") return widget.settings.design ? later(<DesignBoundary><Design design={widget.settings.design.body} widget={widget} metrics={ms} data={withoutNotes(data)} onPointContext={onPointContext} /></DesignBoundary>) : <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">This widget has no View Design.</div>;
  return framed(later(<Story widget={{ ...widget, settings: fillSettings(widget, d) }} data={d} m={m} onRowContext={onRowContext ? (l, p) => onRowContext(m.id, l, p) : undefined} />));
}
