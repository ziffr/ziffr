// The words that mark Provisional values on screen (GLOSSARY: Provisional value; spec 0149): the number, "Provisional"
// and the day. Plain text, so it prints and is read aloud; never colour or line style alone.
import { formatValue } from "@ziffr/core/format";
import { provisionalMark } from "@ziffr/core/provisional-words";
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
