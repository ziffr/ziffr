// The Value Notes a Snapshot or a View Link keeps, listed under the Widget that shows the number (GLOSSARY: Value Note,
// Snapshot, View Link; spec 0064). Core decided which notes this reader gets and how names read; `data.notes` is only
// there for a copy, so a live dashboard draws nothing here.
import { periodLabel } from "@ziffr/core/periods";
import { ValueNoteText } from "@/components/value-note";
import type { CanvasData, Widget } from "@ziffr/core/types";
import { cn } from "@/lib/utils";

/** How many notes of a Widget show before "Earlier notes" is opened. */
const FIRST = 3;

/** Whether any note stands under this Widget, for a layout that must leave room for them. */
export const hasNotes = (widget: Widget, data: CanvasData) => widget.metric_ids.some((id) => Object.values(data.notes?.[id] ?? {}).some((rows) => rows.length));

/** The kept notes of one Widget's Metrics, newest period first. `all` lists every one, as paper has nothing to open. */
export function WidgetNotes({ widget, data, all = false, className }: { widget: Widget; data: CanvasData; all?: boolean; className?: string }) {
  if (!data.notes) return null;
  // Not widgetMetrics from widget-body: that is a client file, and server pages draw this one.
  const shownMetrics = widget.metric_ids.flatMap((id) => data.metrics.find((m) => m.id === id) ?? []);
  const rows = shownMetrics.flatMap((metric) =>
    Object.entries(data.notes?.[metric.id] ?? {}).flatMap(([period, notes]) => notes.map((note) => ({ metric, period, note }))),
  ).sort((a, b) => b.period.localeCompare(a.period));
  if (!rows.length) return null;
  const item = ({ metric, period, note }: (typeof rows)[number], i: number) => (
    <li key={`${metric.id}:${period}:${note.id}:${i}`}>
      <p className="text-xs font-medium [overflow-wrap:anywhere]">{metric.name}, {periodLabel(period, metric.period, data.yearStart)}{note.changed && <span className="font-normal text-muted-foreground">, changed since</span>}</p>
      <ValueNoteText note={note} metric={metric} numberStyle={data.numberStyle} />
    </li>
  );
  const shown = all ? rows : rows.slice(0, FIRST);
  return (
    <div className={cn("mt-2", className)}>
      <ul aria-label="Notes" className="space-y-2">{shown.map(item)}</ul>
      {rows.length > shown.length && (
        <details className="mt-1">
          <summary className="flex min-h-11 cursor-pointer items-center text-xs text-muted-foreground">Earlier notes ({rows.length - shown.length})</summary>
          <ul className="space-y-2">{rows.slice(FIRST).map(item)}</ul>
        </details>
      )}
    </div>
  );
}
