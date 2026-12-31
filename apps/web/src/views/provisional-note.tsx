// The words that mark Provisional values on screen (GLOSSARY: Provisional value; spec 0149): the number, "Provisional"
// and the day. Plain text, so it prints and is read aloud; never colour or line style alone.
import Link from "next/link";
import { formatValue, type ValueUnit } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import { asOfDay, provisionalMark, type ShownProvisional } from "@ziffr/core/provisional-words";
import type { CanvasData } from "@ziffr/core/types";

/** One line per Metric here that has a Provisional value; nothing when none has. `named` false leaves the Metric's
 * name out where the line stands beside that Metric's own title. */
export function ProvisionalNote({ data, metricIds, named = true, className = "" }: { data: Pick<CanvasData, "metrics" | "provisional" | "numberStyle">; metricIds: readonly number[]; named?: boolean; className?: string }) {
  const lines = [...new Set(metricIds)].flatMap((id) => {
    const p = data.provisional?.[id];
    const m = data.metrics.find((x) => x.id === id);
    return p && m ? [{ m, p }] : [];
  });
  if (!lines.length) return null;
  return (
    <ul className={`text-xs text-muted-foreground ${className}`} data-provisional>
      {lines.map(({ m, p }) => (
        <li key={m.id} className="break-words">
          <span className="font-medium text-foreground">{named ? `${m.name}: ` : ""}{formatValue(m, p.value, data.numberStyle)}</span> {provisionalMark(p.asOf)}
        </li>
      ))}
    </ul>
  );
}

/** The line under a dashboard's title: how many of its Metrics include a Provisional value, and the final-only switch. */
export function ProvisionalLine({ line, dashboardId }: { line?: { count: number; of: number; asOf: string; final: boolean }; dashboardId: number }) {
  if (!line) return null;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm" data-provisional>
      <span>{line.final ? "Showing final numbers only." : `Includes provisional numbers: ${line.count} of ${line.of}, as of ${asOfDay(line.asOf)}`}</span>
      <Link href={`/dashboards/${dashboardId}${line.final ? "" : "?numbers=final"}`} className="underline underline-offset-2 max-md:inline-flex max-md:min-h-11 max-md:items-center print:hidden">{line.final ? "Show provisional numbers" : "Show final numbers only"}</Link>
    </p>
  );
}

/** The Provisional value beside a Metric's own title, marked. */
export function ProvisionalValue({ metric, value, numberStyle }: { metric: ValueUnit; value?: ShownProvisional; numberStyle: NumberStyle }) {
  if (!value) return null;
  return (
    <p className="text-sm" data-provisional>
      <span className="fig font-semibold">{formatValue(metric, value.value, numberStyle)}</span> <span className="text-muted-foreground">{provisionalMark(value.asOf)}</span>
    </p>
  );
}
