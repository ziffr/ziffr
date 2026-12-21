"use client";
// Target Series and Projections on a metric's page (GLOSSARY: Target Series, Projection), as two separate sections, "Targets for
// single periods" and "Planned values": each a table its owner edits row by row or fills by pasting two spreadsheet
// columns, with a preview before anything changes. Others read them.
import { FoldGroup } from "@/components/fold-group";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NativeSelect } from "@/components/ui/native-select";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardPaste, Plus, X } from "lucide-react";
import { parseISO } from "date-fns";
import { removeSeriesRows, saveSeriesRows } from "@/app/series-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatValue } from "@ziffr/core/format";
import { NUMBER_STYLE_MARKS, type NumberStyle } from "@ziffr/core/number-style";
import { readNumber } from "@ziffr/core/numbers";
import { parseSeriesText } from "@ziffr/core/series-lines";
import type { Metric, Point } from "@ziffr/core/types";
import { cn } from "@/lib/utils";
import { periodLabel, periodStart, periodStartsIn, shiftPeriod, type YearStart } from "@ziffr/core/periods";

type Kind = "target" | "projection";
type Row = { key: string; period: string; value: string; saved?: number };
type M = Pick<Metric, "id" | "period" | "format" | "decimals" | "unit" | "unit_position">;

// A value in a cell is written with the Number Style's decimal mark, so it reads back as the same number ("1.234" is
// 1234 in a Workspace that writes 1.234,5; "1,234" is 1.234 there).
const cell = (v: number, style: NumberStyle) => String(v).replace(".", NUMBER_STYLE_MARKS[style].decimal);
const toRows = (pts: Point[], style: NumberStyle): Row[] => [...pts].sort((a, b) => a.period.localeCompare(b.period)).map((p) => ({ key: p.period, period: p.period, value: cell(p.value, style), saved: p.value }));

/** What each section is called and when to use it, in the words the screen uses. */
const WORDS: Record<Kind, { title: string; use: string; empty: string; one: string; many: string; column: string; noun: string }> = {
  target: { title: "Targets for single periods", use: "Use this when a period has a target of its own, such as a monthly budget. It replaces the Metric's Target from and Up to for that period, and decides green and red.", empty: "No targets for single periods yet.", one: "target", many: "targets", column: "Target", noun: "target" },
  projection: { title: "Planned values", use: "Use this for numbers you expect for future periods, such as a plan or a forecast from elsewhere. They are drawn as a dashed line after the last value, and never judged green or red.", empty: "No planned values yet.", one: "planned value", many: "planned values", column: "Planned value", noun: "planned value" },
};

/** The two sections of the Targets tab, one under the other, so a plan is never read as a target. Typed and pasted
 * numbers are read in the Workspace's Number Style, by the core's one reader. */
export function TargetsEditor(props: { metric: M; targets: Point[]; projections: Point[]; canEdit: boolean; yearStart: YearStart; today: string; numberStyle: NumberStyle }) {
  const { targets, projections, ...rest } = props;
  return (
    <div className="space-y-4">
      <SeriesSection kind="target" points={targets} {...rest} />
      <SeriesSection kind="projection" points={projections} {...rest} />
    </div>
  );
}

function SeriesSection({ kind, metric, points, canEdit, yearStart, today, numberStyle }: { kind: Kind; metric: M; points: Point[]; canEdit: boolean; yearStart: YearStart; today: string; numberStyle: NumberStyle }) {
  const w = WORDS[kind];
  const read = (s: string) => readNumber(s, numberStyle);
  const [list, setRows] = useState<Row[]>(toRows(points, numberStyle));
  const [paste, setPaste] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const setList = (f: (r: Row[]) => Row[]) => setRows(f);
  const month = metric.period === "month";
  // A quarter or year is picked from a list by its name ("Q3 2026", "FY 2026/27"): ten years back, ten ahead.
  const long = metric.period === "quarter" || metric.period === "year";
  const current = periodStart(today, metric.period, yearStart);
  const choices = useMemo(() => (long ? periodStartsIn(metric.period, shiftPeriod(current, "year", -10), shiftPeriod(current, "year", 11), yearStart) : []), [long, metric.period, current, yearStart]);
  const changed = list.filter((r) => r.period && read(r.value) !== null && read(r.value) !== r.saved);
  const invalid = list.filter((r) => !r.period || read(r.value) === null);
  const preview = useMemo(() => (paste ? parseSeriesText(paste, metric.period, yearStart, numberStyle) : null), [paste, metric.period, yearStart, numberStyle]);
  const word = w.noun;

  const nextPeriod = () => {
    const last = [...list].map((r) => r.period).filter(Boolean).sort().pop();
    if (!last) return periodStart(today, metric.period, yearStart);
    return shiftPeriod(last, metric.period, 1);
  };
  const merge = (incoming: { period: string; value: number }[]) => setList((r) => {
    const by = new Map(r.map((x) => [x.period, x]));
    for (const p of incoming) by.set(p.period, { ...(by.get(p.period) ?? { key: `n${p.period}` }), period: p.period, value: cell(p.value, numberStyle) });
    return [...by.values()].sort((a, b) => a.period.localeCompare(b.period));
  });
  const save = () => start(async () => {
    try {
      const r = await saveSeriesRows(metric.id, kind, changed.map((x) => ({ period: x.period, value: read(x.value)! })), "");
      if (isActionError(r)) { toast.error("Not saved", { description: r.error }); return; }
      toast.success(`${r.saved} ${r.saved === 1 ? w.one : w.many} saved`);
      setList((all) => all.map((x) => (read(x.value) !== null && x.period ? { ...x, saved: read(x.value)! } : x)));
      router.refresh();
    } catch {
      toast.error("Not saved", { description: UNEXPECTED });
    }
  });

  // A saved row goes from the database right away, after asking; an unsaved one only leaves the table.
  const removeSaved = async (r: Row) => {
    const label = periodLabel(r.period, metric.period, yearStart);
    if (!(await confirm({ title: `Remove the ${word} for ${label}?`, description: `The chart and the target box no longer use it. You can add it again later.`, confirmLabel: `Remove ${word}` }))) return;
    start(async () => {
      try {
        const done = await removeSeriesRows(metric.id, kind, [r.period]);
        if (isActionError(done)) { toast.error("Not removed", { description: done.error }); return; }
        setList((all) => all.filter((x) => x.key !== r.key));
        toast.success(`${label} removed`);
        router.refresh();
      } catch {
        toast.error("Not removed", { description: UNEXPECTED });
      }
    });
  };

  // Folded by default only when there is nothing to show; the content stays mounted so unsaved edits survive folding.
  const summary = points.length === 0 ? "None yet" : `${points.length} ${points.length === 1 ? "period" : "periods"}`;
  const isOpen = points.length > 0 || (kind === "target" && canEdit);
  const heading = <p className="text-sm text-muted-foreground">{w.use}</p>;
  if (!canEdit) {
    return (
      <FoldGroup title={w.title} summary={summary} open={isOpen}>
       <section className="space-y-2" aria-label={w.title}>
        {heading}
        {points.length === 0 ? <p className="text-sm text-muted-foreground">{w.empty}</p> : (
          <Table className="w-full text-sm">
            <TableHeader className="text-left text-xs text-muted-foreground"><TableRow><TableHead className="pb-1.5 font-normal">Period</TableHead><TableHead className="pb-1.5 text-right font-normal">{w.column}</TableHead></TableRow></TableHeader>
            <TableBody>
              {[...points].sort((a, b) => a.period.localeCompare(b.period)).map((p) => (
                <TableRow key={p.period} className="border-t border-border">
                  <TableCell className="py-1.5">{periodLabel(p.period, metric.period, yearStart)}</TableCell>
                  <TableCell className="fig py-1.5 text-right">{formatValue(metric, p.value, numberStyle)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
       </section>
      </FoldGroup>
    );
  }

  return (
    <FoldGroup title={w.title} summary={summary} open={isOpen}>
    <section className="space-y-3" aria-label={w.title}>
      {dialog}
      {heading}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setList((r) => [...r, { key: `n${Date.now()}`, period: nextPeriod(), value: "" }])} className="max-md:min-h-11"><Plus aria-hidden /> Add row</Button>
        <Button type="button" variant="outline" size="sm" aria-expanded={paste !== null} onClick={() => setPaste(paste === null ? "" : null)} className="max-md:min-h-11"><ClipboardPaste aria-hidden /> Paste from a spreadsheet</Button>
        <Button type="button" size="sm" disabled={pending || changed.length === 0} onClick={save} className="ml-auto max-md:min-h-11">{changed.length ? `Save ${changed.length} change${changed.length === 1 ? "" : "s"}` : "Saved"}</Button>
      </div>
      {invalid.length > 0 && <p className="text-xs text-destructive">{invalid.length} row{invalid.length === 1 ? " needs" : "s need"} a period and a number; {invalid.length === 1 ? "it is" : "they are"} not saved.</p>}
      {paste !== null && (
        <div className="space-y-2 rounded-[var(--radius-card)] border border-border p-3">
          <label className="block text-xs font-medium" htmlFor={`series-paste-${kind}`}>Copy two columns, period and value, and paste them here</label>
          <Textarea id={`series-paste-${kind}`} rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={month ? "2026-12\t140000\n2027-01\t112000" : long ? [current, shiftPeriod(current, metric.period, 1)].map((p, i) => `${p.slice(0, 7)}\t${140000 + 12000 * i}`).join("\n") : "2026-12-07\t140000"} className="fig" />
          {preview && (preview.rows.length > 0 || preview.skipped.length > 0) && (
            <div className="text-sm">
              <p className="text-xs text-muted-foreground">{preview.rows.length} row{preview.rows.length === 1 ? "" : "s"} read{preview.skipped.length ? `, ${preview.skipped.length} line${preview.skipped.length === 1 ? "" : "s"} skipped` : ""}. Rows for a period already in the table replace it there.</p>
              {preview.rows.length > 0 && (
                <ul className="mt-1 max-h-40 overflow-y-auto text-xs">
                  {preview.rows.map((p) => <li key={p.period} className="flex justify-between border-t border-border py-1"><span>{periodLabel(p.period, metric.period, yearStart)}</span><span className="fig">{formatValue(metric, p.value, numberStyle)}</span></li>)}
                </ul>
              )}
              {preview.skipped.length > 0 && <p className="mt-1 text-xs text-destructive">Skipped: {preview.skipped.slice(0, 3).map((s) => `“${s}”`).join(", ")}{preview.skipped.length > 3 ? " …" : ""}</p>}
              <Button type="button" size="sm" className="mt-2" disabled={!preview.rows.length} onClick={() => { merge(preview.rows); setPaste(null); }}>Add {preview.rows.length} to the table</Button>
            </div>
          )}
        </div>
      )}
      <Table className="w-full text-sm">
        <TableHeader className="text-left text-xs text-muted-foreground">
          <TableRow><TableHead className="pb-1.5 font-normal">Period</TableHead><TableHead className="pb-1.5 font-normal">{w.column}</TableHead><TableHead className="w-9"><span className="sr-only">Remove</span></TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {list.length === 0 && <TableRow><TableCell colSpan={3} className="py-3 text-muted-foreground">{w.empty} Add a row, or paste two columns from a spreadsheet.</TableCell></TableRow>}
          {list.map((r, i) => {
            const bad = !r.period || read(r.value) === null;
            return (
              <TableRow key={r.key} className="border-t border-border">
                <TableCell className="py-1.5 pr-2">
                  {r.saved !== undefined ? <span>{periodLabel(r.period, metric.period, yearStart)}</span> : long ? (
                    <NativeSelect
                      aria-label={`Period of row ${i + 1}`}
                      value={r.period}
                      onChange={(e) => { const v = e.target.value; setList((all) => all.map((x) => (x.key === r.key ? { ...x, period: v } : x))); }} className="w-full">
                      {(choices.includes(r.period) || !r.period ? choices : [r.period, ...choices]).map((p) => <option key={p} value={p}>{periodLabel(p, metric.period, yearStart)}</option>)}
                    </NativeSelect>
                  ) : (
                    <Input
                      type={month ? "month" : "date"}
                      lang="en-GB"
                      aria-label={`Period of row ${i + 1}`}
                      value={month ? r.period.slice(0, 7) : r.period}
                      onChange={(e) => { const v = e.target.value; setList((all) => all.map((x) => (x.key === r.key ? { ...x, period: v ? (month ? `${v}-01` : periodStart(parseISO(v), metric.period, yearStart)) : "" } : x))); }}
                      className="h-8 w-28 sm:w-44"
                    />
                  )}
                </TableCell>
                <TableCell className="py-1.5 pr-2">
                  <Input
                    inputMode="decimal"
                    aria-label={`${w.column} for ${r.period ? periodLabel(r.period, metric.period, yearStart) : `row ${i + 1}`}`}
                    aria-invalid={bad && r.value !== "" ? true : undefined}
                    value={r.value}
                    onChange={(e) => { const v = e.target.value; setList((all) => all.map((x) => (x.key === r.key ? { ...x, value: v } : x))); }}
                    className={cn("fig h-8 w-32 text-right sm:w-40", read(r.value) !== r.saved && !bad && "border-[var(--ring)]")}
                  />
                </TableCell>
                <TableCell className="py-1.5 text-right">
                  <Button type="button" variant="ghost" size="icon-sm" disabled={pending} aria-label={r.saved === undefined ? "Remove this row" : `Remove the ${word} for ${periodLabel(r.period, metric.period, yearStart)}`} title="Remove this row" onClick={() => (r.saved === undefined ? setList((all) => all.filter((x) => x.key !== r.key)) : removeSaved(r))}className="text-muted-foreground max-md:size-11"><X aria-hidden /></Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
    </FoldGroup>
  );
}
