"use client";
// Draws a Widget (GLOSSARY: Widget, View): the Views for Metrics and Analyses are View Designs drawn by one renderer
// (design-view.tsx); Findings, the Note Widget and the free layout are drawn by their own code.
import { BUILT_IN_DESIGNS, isDesignedView } from "@ziffr/core/built-in-designs";
import { inputsProblem, targetProblem } from "@ziffr/core/formula";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { fillSettings } from "@ziffr/core/placeholders";
import dynamic from "next/dynamic";
import { NoteBody } from "./note-view";
import { OfferedTileBody } from "./offered-tile";
import { useSeriesReady } from "@/canvas/series-store";
import { widgetMetricIds } from "@ziffr/core/widget-metrics";
import { dataAsOf } from "@ziffr/core/snapshot-periods";
import { useEffect, useState, type ComponentProps } from "react";
import { WhenSeen } from "@/components/when-seen";
import { DesignView } from "./design-view";
import { DesignBoundary } from "./design-boundary";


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

/** A widget's body, drawn by its View. */
export function WidgetBody({ widget, data: live, onPointContext, onRowContext, lazy }: Props) {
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
  // A widget of "all Metrics tagged X" with nothing this viewer may see says so, and nothing about what they may not (spec 0038).
  if (widget.settings.tagSource && widget.metric_ids.length === 0) return <TagEmpty view={widget.settings.tagView} />;
  if (!ready) return <div aria-busy="true" aria-label="Loading values" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
  if (widget.template === "canvas") return <p className="p-3 text-sm text-muted-foreground">Ziffr no longer draws free layouts. This one is kept as it is.</p>;
  // A Slide Element draws on a slide only (decks/elements); nothing else places one.
  if (widget.template === "slide") return null;
  // An Offered Metric has its own block of data (never the Workspace's Metrics), drawn as a plain tile, one per Widget.
  const offeredId = widget.metric_ids.find((id) => data.offered?.[id]);
  if (offeredId !== undefined && data.offered) return <OfferedTileBody tile={data.offered[offeredId]} numberStyle={data.numberStyle} />;
  if (ms.length < widget.metric_ids.length) {
    return <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">No access to this metric. Ask its owner to share it.</div>;
  }
  const m = ms[0];
  // A Derived Metric whose inputs are counted by different periods has no value in any period: it says why. So does one
  // without values because a Metric it reads the target of has none to read.
  const broken = inputsProblem(m, data.metrics) ?? (data.series[m.slug]?.length ? null : targetProblem(m, data.metrics, data.targets));
  if (broken) return <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">{broken}</div>;
  if (isDesignedView(widget.template)) return later(<Design design={BUILT_IN_DESIGNS[widget.template]} widget={widget} metrics={ms} data={data} onPointContext={onPointContext} />);
  // A Workspace's View Design: the widget's own checked copy (the core checks it on every save).
  if (widget.template === "design") return widget.settings.design ? later(<DesignBoundary><Design design={widget.settings.design.body} widget={widget} metrics={ms} data={data} onPointContext={onPointContext} /></DesignBoundary>) : <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">This widget has no View Design.</div>;
  return later(<Story widget={{ ...widget, settings: fillSettings(widget, data) }} data={data} m={m} onRowContext={onRowContext ? (l, p) => onRowContext(m.id, l, p) : undefined} />);
}
