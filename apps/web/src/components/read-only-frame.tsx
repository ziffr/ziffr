"use client";
// GLOSSARY: Widget, View Link, Preview. A widget's card and its numbers only: no menus but Maximise and nothing that calls the
// server. Kept apart from WidgetFrame's menus so a View Link or a Preview loads none of their code.
import type { ReactNode } from "react";
import { WidgetBody, widgetMetrics } from "@/views/widget-body";
import { noteCardClass } from "@/views/note-view";
import { templateOf } from "@/views/templates";
import { isCalmNumber } from "@/views/calm-number";
import { CompareStrip, DEFAULT_COMPARE } from "@/components/compare-strip";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { fillWidgetText } from "@ziffr/core/placeholders";
import { dataAsOf } from "@ziffr/core/snapshot-periods";
import { MAX_OFFERED_PER_WIDGET } from "@ziffr/core/offered-limits";
import { offeredTitle, servedOf } from "@ziffr/core/offered-labels";
import { widgetMetricIds } from "@ziffr/core/widget-metrics";
import { isSection } from "@ziffr/core/section-rules";
import { cn } from "@/lib/utils";
import { SectionBar } from "@/components/section-bar";
import { MaximiseMenu } from "@/components/full-screen";
import { TakeawayHostProvider, HIDDEN_TAKEAWAYS } from "@/views/takeaway-host";
import { WidgetCard } from "@/components/widget-card";

/** The parts of a widget its card draws. */
export type FrameWidget = Pick<Widget, "template" | "metric_ids" | "settings" | "title"> & { id?: number; w?: number; h?: number };

const ANALYSIS_TITLE: Record<string, (ms: Metric[]) => string> = {
  forecast: (ms) => `Forecast: ${ms[0]?.name}`,
  correlation: (ms) => `${ms[0]?.name} vs. ${ms[1]?.name}`,
  drivers: (ms) => `Drivers of ${ms[0]?.name}`,
  matrix: (ms) => `Correlation matrix (${ms.length} metrics)`,
};

/** The title on a widget's card: its own, else the metric's name or what the analysis compares. Findings and free
 * layouts carry their own headline, so their header stays quiet; a note's title is its heading. A title's Placeholders ({latest}, {change yoy}) are filled in
 * from the data this viewer has for the widget (as of its Snapshot's day), so a hidden Metric's are empty. */
export function frameTitle(widget: FrameWidget, ms: Metric[], data: CanvasData): string {
  // A note's heading is the person's own words, shown as written: it has no Metric to fill anything in from.
  if (widget.template === "note" || isSection(widget)) return widget.title ?? "";
  if (widget.title) return fillWidgetText(widget.title, widget, widget.settings.asOf ? dataAsOf(data, widget.settings.asOf) : data) ?? "";
  const kind = templateOf(widget).kind;
  if (kind === "story" || kind === "layout") return "";
  // A Workspace's analysis design is titled by its name and what it compares.
  if (kind === "analysis") return ANALYSIS_TITLE[widget.template]?.(ms) ?? `${templateOf(widget).label}: ${ms.map((m) => m.name).join(" vs. ")}`;
  // The View "Against target" says what it compares; the person's own title, above, still wins.
  if (ms[0]) return widget.template === "running-total" ? `${ms[0].name} vs target` : ms[0].name;
  // An Offered Metric is titled from the tiles served (core/offered-labels.ts): its name, the shared name with the number of companies, or "N Metrics". A tile that is not available carries no name, so a Guest's card has none.
  // More than a Widget may hold reads none (see the overlay note in core/offered-labels.ts), so it has no title either.
  const served = servedOf(widgetMetricIds(widget.metric_ids, widget.settings), data.offered);
  return served.length > MAX_OFFERED_PER_WIDGET ? "" : offeredTitle(served);
}

/** A note's heading wraps: it is a sentence the person wrote, not a name to cut short. */
export const NOTE_HEADING = "block whitespace-normal [overflow-wrap:anywhere] line-clamp-3 max-sm:line-clamp-3";

/** A Section drawn by itself: its bar, with no card to say anything about. */
export function SectionAlone({ widget, data, className }: { widget: FrameWidget; data: CanvasData; className?: string }) {
  const section = { x: 0, y: 0, h: 1, ...widget, id: widget.id ?? 0, w: 12 };
  return <SectionBar section={section} widgets={[section]} data={data} className={className} />;
}

/** A widget's card without the Widget menu, as View Links and Previews show it. */
export function ReadOnlyFrame({ widget, data, className, wordsUnder = false, maximise = false, titleInDialog = false, action }: { /** One button at the end of the title line, where the caller has one of its own (Home's card menu). */ action?: ReactNode; /** The big view already says the title above the card: the card leaves its own title line out (a note keeps its heading, it is its content). */ titleInDialog?: boolean; /** A ⋯ menu with Maximise on the card (View Links): off in Previews and deck slides. The big view draws this same card, so it shows what the card shows. */ maximise?: boolean; widget: FrameWidget; data: CanvasData; className?: string; /** Keep the Takeaway words under the chart: the Playground has no menu to open them from. */ wordsUnder?: boolean }) {
  const ms = widgetMetrics(widget, data);
  // A Section on its own (a page draws it with the cards around it, which its line is about).
  if (isSection(widget)) return <SectionAlone widget={widget} data={data} className={className} />;
  const m = ms[0];
  const kind = templateOf(widget).kind;
  const title = frameTitle(widget, ms, data);
  const note = widget.template === "note";
  return (
    <WidgetCard
      frameClass={noteCardClass(widget)}
      className={className}
      title={title}
      titleClass={cn(note && NOTE_HEADING)}
      showHeader={titleInDialog && !note ? false : !!title || !note}
      action={action ?? (maximise && <MaximiseMenu name={title || templateOf(widget).label} className="-mr-1.5 max-md:-my-2.5"><ReadOnlyFrame widget={widget} data={data} titleInDialog /></MaximiseMenu>)}
      bodyClass={cn(note && !title && "pt-3")}
    >
      {/* A View Link, a Preview and a Snapshot show the chart and its footer line; the Takeaway words are for the signed-in card's ⋯ menu. */}
      <TakeawayHostProvider value={wordsUnder ? null : HIDDEN_TAKEAWAYS}>
        <div className="@container min-h-0 flex-1"><WidgetBody widget={widget} data={data} /></div>
        {m && kind === "metric" && !isCalmNumber(widget) && <CompareStrip metric={m} data={data} keys={widget.settings.compare ?? DEFAULT_COMPARE} target={widget.settings.compareTarget} full={widget.settings.fullPeriods} />}
      </TakeawayHostProvider>
    </WidgetCard>
  );
}
