// Every comparison for a metric, with spans, values and changes (GLOSSARY: Comparison, Attainment).
import { formatChange, formatValue } from "@ziffr/core/format";
import { attainmentShown, attainmentText, comparisonsFor, gapText, limitText, summary, type Resolver } from "@ziffr/core/compare";
import type { NumberStyle } from "@ziffr/core/number-style";
import { attainmentMethodNote, type AttainmentMethod } from "@ziffr/core/attainment-method";
import type { Metric, Point } from "@ziffr/core/types";
import { cn } from "@/lib/utils";
import { periodLabel, type YearStart } from "@ziffr/core/periods";
import { noValuesWords } from "@ziffr/core/total-rules";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** The comparisons in words, for a phone (half-years are left out there). */
const WORDS: Record<string, string> = { prev: "vs previous period", dod: "vs yesterday", wow: "vs last week", mom: "vs last month", qoq: "vs last quarter", yoy: "vs last year" };

/** A metric's latest value, its target and attainment, and every comparison that fits its period. `figures={false}`
 * leaves out the first three where the screen already shows them above (a Metric's page). */
export function CompareTable({ metric, resolve, targets, full, compact, figures = true, yearStart, numberStyle: style, attainmentMethod }: { metric: Metric; resolve: Resolver; targets?: Point[]; full?: boolean; compact?: boolean; figures?: boolean; yearStart: YearStart; numberStyle: NumberStyle; attainmentMethod: AttainmentMethod }) {
  const s = summary(metric, resolve, targets, { keys: comparisonsFor(metric.period), full, yearStart, attainmentMethod });
  if (s.value === undefined) return <p className="text-sm text-muted-foreground">{metric.total || metric.reads_total ? noValuesWords(metric) : "No values yet."}</p>;
  // Changes carry a sign, not a colour: colour is kept for on or off target (see target-chip).
  const sign = (n: number) => (n > 0 ? "+" : "");
  const limit = s.target ? limitText(metric, s.value, s.target, style, 1) : null;
  return (
    <div className={compact ? "text-xs" : "text-sm"}>
      {figures && (
        <dl className="mb-3 grid grid-cols-3 gap-3">
          <div><dt className="text-xs text-muted-foreground">Value, {periodLabel(s.period!, metric.period, yearStart, true)}</dt><dd className="fig font-medium">{formatValue(metric, s.value, style)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Target{s.target?.fromSeries ? " (series)" : ""}</dt><dd className="fig">{s.target?.value !== null && s.target?.value !== undefined ? formatValue(metric, s.target.value, style) : "–"}</dd></div>
          <div title={limit === null ? attainmentMethodNote(s.method) : undefined}><dt className="text-xs text-muted-foreground">Of target</dt><dd className={cn("fig font-medium", s.onTarget !== null && (s.onTarget ? "text-good" : "text-destructive"))}>{limit ?? (attainmentShown(s.attainment) ? attainmentText(s.attainment, style, 1) : s.gap !== null ? gapText(metric, s.gap, style) : "–")}</dd></div>
        </dl>
      )}
      {/* On a phone each comparison takes its own block (name and change, then its two spans), so nothing scrolls away. */}
      <Table className={cn(compact && "text-xs", "max-sm:block max-sm:[&_tbody]:block")}>
        <TableHeader className="max-sm:sr-only">
          <TableRow><TableHead>Comparison</TableHead><TableHead>Periods compared</TableHead><TableHead className="text-right">Change</TableHead><TableHead className="text-right">%</TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {s.comparisons.map((c) => (
            <TableRow key={c.key} className={cn("align-top max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto_auto] max-sm:gap-x-3 max-sm:py-2", c.key === "hoh" && "max-sm:hidden")}>
              <TableCell className="font-medium max-sm:min-w-0 max-sm:whitespace-normal max-sm:break-words max-sm:p-0"><span className="max-sm:hidden">{c.label}</span><span className="sm:hidden">{WORDS[c.key] ?? c.label}</span></TableCell>
              <TableCell className="whitespace-normal text-muted-foreground max-sm:order-last max-sm:col-span-3 max-sm:p-0">
                {c.available ? <><span className="mr-2 inline-block">{c.currentSpan} <span className="fig whitespace-nowrap text-foreground">{formatValue(metric, c.current, style)}</span></span><span className="inline-block">vs {c.previousSpan} <span className="fig whitespace-nowrap text-foreground">{formatValue(metric, c.previous, style)}</span></span></> : c.reason}
              </TableCell>
              <TableCell className="fig text-right max-sm:p-0">{c.available ? `${sign(c.abs!)}${formatValue(metric, c.abs, style)}` : "–"}</TableCell>
              <TableCell className="fig text-right font-medium max-sm:p-0">{c.available ? formatChange(c.pct, style) : "–"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="mt-2 text-xs text-muted-foreground">{full ? "Full periods: the last complete period against the one before." : "To date: the current period so far against the same stretch before. Last year compares the same period a year earlier."}</p>
    </div>
  );
}
