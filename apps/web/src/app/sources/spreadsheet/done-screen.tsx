// The last screen after values from a spreadsheet file were recorded (spec 0147; GLOSSARY: Spreadsheet Source): what was
// saved and what to do next time.
import Link from "next/link";
import { Check } from "lucide-react";
import { formatValue } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { Place } from "@ziffr/core/spreadsheet-source";
import type { SpreadsheetRecordResult } from "@ziffr/core/spreadsheet-sources";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CARD, periodText, periodWord, type ScreenMetric } from "./shared";
import type { DraftMetric } from "./spreadsheet-screen";

/** The newest value that was read, and the span of periods it ends. */
export type LastSent = { value: number; first: string; to: string; shape: Place["shape"] };

/** "Saved", the values by period, and the way to the Metric. `one` is set when the screen was for one Metric. */
export function DoneScreen({ sent, last, one, metrics, numberStyle, draft, usedPage, sourceId, partly }: {
  sent: { recorded: number; results: SpreadsheetRecordResult[] }; last: LastSent | null; one: ScreenMetric | null; metrics: ScreenMetric[];
  numberStyle: NumberStyle; draft?: DraftMetric; usedPage?: string; sourceId: number | null;
  /** Set where New metric could not save everything chosen for the Metric. */
  partly?: boolean;
}) {
  const length = one?.period ?? "month";
  const span = !last ? "" : last.first === last.to ? periodText(last.to, length) : `${periodText(last.first, length)} to ${periodText(last.to, length)}`;
  const metricOf = (id: number) => metrics.find((m) => m.id === id);
  return (
    <div className={cn(CARD, "items-start py-6")} data-testid="spreadsheet-sent" data-recorded={sent.recorded} role="status">
      <span className="flex size-12 items-center justify-center rounded-full bg-sheet text-sheet-ink"><Check aria-hidden /></span>
      <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{one ? `Saved. ${one.name} is in your metrics.` : "Saved."}</h2>
      <p>{sent.recorded === 1 ? "1 value" : `${sent.recorded} values`} recorded{one && span ? `: ${span}` : ""}.{last && one ? <> Latest: <strong>{formatValue(one, last.value, numberStyle)}</strong>.</> : null}</p>
      <p className="text-sm"><strong>Next {one ? periodWord(one.period) : "time"}:</strong> {one ? `open ${one.name} and drop the new file. Ziffr finds the ${last?.shape === "single" ? "cell" : last?.shape === "down" ? "column" : "row"} again by itself.` : "choose the new file here and Ziffr finds the numbers again."}</p>
      {partly && <p className="text-sm text-destructive">Not everything chosen could be saved, such as some of the people you named. Look over the settings on its page.</p>}
      <ul className="flex flex-col gap-1 text-sm">
        {sent.results.filter((r) => !r.ok || r.outcome !== "recorded").map((r) => (
          <li key={`${r.metricId}|${r.period}`} className="[overflow-wrap:anywhere]">{metricOf(r.metricId)?.name ?? "A number"}, {periodText(r.period, metricOf(r.metricId)?.period ?? "month")}: {r.detail}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {draft?.next ? <Button type="button" className="h-11" onClick={() => window.location.assign(draft.next!)}>Go on</Button> : <>
        {one && usedPage && <Link href={`/metrics/${usedPage}`} className={cn(buttonVariants(), "h-11")}>Open {one.name}</Link>}
        {one ? <Link href="/metrics" className={cn(buttonVariants({ variant: "outline" }), "h-11")}>All metrics</Link> : sourceId !== null && <Link href={`/sources/spreadsheet/${sourceId}`} className="inline-flex min-h-11 items-center underline">See this spreadsheet</Link>}
        </>}
      </div>
    </div>
  );
}
