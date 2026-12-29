"use client";
// The Paste values screen (spec 0026; GLOSSARY: Observation, Import, Approval): a labelled text box that takes a paste
// or typing, Ctrl+V anywhere on the page into it, the preview with what each value would do, leaving out cells,
// Record as history, and the result. The browser reads nothing itself: it sends the text and the person's choices,
// and the core reads and checks every value on the server.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { MetricPicker } from "./metric-picker";
import { HistoryChoice } from "./history-choice";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isActionError } from "@/lib/action-error";
import { PASTE_LIMITS } from "@ziffr/core/paste-reader";
import type { PasteLayout } from "@ziffr/core/paste-reader";
import type { PasteOutcome, PasteReport, PasteRow } from "@ziffr/core/paste-values";
import { previewPaste, recordPaste } from "@/app/paste-actions";
import { readFile } from "./read-file";
import { NewNumbers, ZiffrTabHelp } from "./ziffr-tab";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { PasteSent } from "@ziffr/core/paste-create";
import type { Period } from "@ziffr/core/types";
import { TemplateDownload } from "./template-download";
import { cn } from "@/lib/utils";
import { PHONE_BUTTON, PHONE_LINK_BUTTON } from "@/app/setup/phone";

/** A Metric the person submits for, to pick for a two-column paste. */
export type PasteChoice = { id: number; name: string };

const OUTCOME_WORD: Record<PasteOutcome, string> = {
  recorded: "recorded", history: "as history", replaces: "changed", adds_up: "adds up", kept_beside: "kept beside", unchanged: "unchanged",
  locked: "locked", duplicate: "duplicate", skipped: "skipped", refused: "refused",
};
// The colour only stands beside the word, never instead of it.
const OUTCOME_TONE: Record<PasteOutcome, string> = {
  recorded: "bg-good", history: "bg-good", replaces: "bg-foreground", adds_up: "bg-foreground",
  kept_beside: "bg-foreground", unchanged: "bg-muted-foreground", locked: "bg-ring", duplicate: "bg-bad", skipped: "bg-muted-foreground", refused: "bg-bad",
};
const LAYOUT_WORDS: Record<PasteLayout, string> = {
  wide: "Metrics as rows, periods as columns",
  wide_transposed: "Periods as rows, Metrics as columns",
  long: "One value per row, with its Metric and period",
  one_metric: "Two columns, period and value",
};
const SENT: readonly PasteOutcome[] = ["recorded", "history", "replaces", "adds_up", "kept_beside", "locked"];

/** The word for a row's outcome: an Unusual Value, or one that waits for Approval, says so; "recorded" only once it is. */
function outcomeWord(r: PasteRow, done: boolean): string {
  if (r.leftOut) return "left out";
  if (r.approval && r.outcome !== "history") return r.approval.reasons.length ? "unusual" : "needs approval";
  if (r.outcome === "recorded" && !done) return "new";
  return OUTCOME_WORD[r.outcome];
}

/** "118 new (4 of them unusual), 3 changed, 2 locked, 6 refused": the preview's summary, in words; after recording,
 * "118 recorded". */
function summary(rep: PasteReport, done: boolean): string {
  const c = rep.counts;
  const unusual = rep.rows.filter((r) => !r.leftOut && r.outcome !== "history" && r.approval?.reasons.length).length;
  const n = (x: number) => x.toLocaleString("en");
  const recorded = c.recorded + c.adds_up + c.kept_beside;
  const parts = [
    recorded ? `${n(recorded)} ${done ? "recorded" : "new"}${unusual ? ` (${unusual === recorded ? (recorded === 1 ? "unusual" : "all unusual") : `${n(unusual)} of them unusual`})` : ""}` : "",
    c.replaces ? `${n(c.replaces)} changed` : "",
    c.history ? `${n(c.history)} as history` : "",
    c.unchanged ? `${n(c.unchanged)} unchanged` : "",
    c.locked ? `${n(c.locked)} locked` : "",
    c.duplicate ? `${n(c.duplicate)} duplicate` : "",
    c.skipped ? `${n(c.skipped)} skipped as ${c.skipped === 1 ? "a total" : "totals"}` : "",
    c.refused ? `${n(c.refused)} refused` : "",
  ].filter(Boolean);
  return parts.join(", ") || (done ? "Nothing was sent" : "Nothing to send");
}

/** "14 values would ask Ana for Approval." */
function approvalWords(rep: PasteReport, done: boolean): string[] {
  const would = done ? "" : "would ";
  return rep.approvals.map((a) => {
    const n = `${a.count.toLocaleString("en")} value${a.count === 1 ? "" : "s"}`;
    return a.name ? `${n} ${would}${done ? "asked" : "ask"} ${a.name.split(" ")[0]} for Approval.` : `${n} ${would}wait${done || a.count !== 1 ? "" : "s"} for Approval: nobody but you can approve ${a.count === 1 ? "it" : "them"}.`;
  });
}

/** The Paste values screen. `metricId` is the Metric the page was opened for (Paste history). */
export function PasteScreen({ metrics, metricId: opened, numberStyle, workspace }: { metrics: PasteChoice[]; metricId: number | null; numberStyle: NumberStyle; workspace: { id: string; name: string | null } }) {
  const [text, setText] = useState("");
  const [metricId, setMetricId] = useState<number | null>(opened);
  // The picker stays out of the way until asked for, and open once a Metric is chosen or the page was opened for one.
  const [picking, setPicking] = useState(opened !== null);
  const [layout, setLayout] = useState<PasteLayout | null>(null);
  const [leaveOut, setLeaveOut] = useState<Set<string>>(new Set());
  const [asHistory, setAsHistory] = useState<Set<number>>(new Set());
  const [preview, setPreview] = useState<PasteReport | null>(null);
  const [result, setResult] = useState<PasteSent | null>(null);
  // Of the new names: those not to create, and the periods the person changed.
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [periods, setPeriods] = useState<Record<string, Period>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);
  // The file the text came from, and its workbook's sheets, to pick another one.
  const [file, setFile] = useState<{ file: File; sheets: string[]; sheet: string | null; ziffrTab?: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  const read = useCallback((next: { text?: string; metricId?: number | null; layout?: PasteLayout | null; leaveOut?: Set<string>; asHistory?: Set<number> } = {}) => {
    const t = next.text ?? text;
    setResult(null);
    if (!t.trim()) { setPreview(null); setError(null); return; }
    // Said before sending, too: the server refuses more, never cuts it.
    if (new Blob([t]).size > PASTE_LIMITS.bytes) { setPreview(null); setError("That is more than 256 KB of text. Paste fewer cells at a time."); return; }
    start(async () => {
      const r = await previewPaste({
        text: t, workspaceId: workspace.id, metricId: next.metricId === undefined ? metricId : next.metricId, layout: next.layout === undefined ? layout : next.layout,
        leaveOut: [...(next.leaveOut ?? leaveOut)], asHistory: [...(next.asHistory ?? asHistory)],
      });
      if (isActionError(r)) { setPreview(null); setError(r.error); return; }
      if (!r.ok) { setPreview(null); setError(r.detail); return; }
      setError(null);
      setPreview(r);
    });
  }, [text, metricId, layout, leaveOut, asHistory, workspace.id]);

  // Ctrl+V (⌘V) anywhere on the page puts the paste into the text box; a paste into another field stays there.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])"))) return;
      const pasted = e.clipboardData?.getData("text/plain");
      if (!pasted) return;
      e.preventDefault();
      setText(pasted);
      setLeaveOut(new Set());
      box.current?.focus();
      read({ text: pasted, leaveOut: new Set() });
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [read]);

  // A dropped or picked file becomes the same text a paste is, read in the browser, and goes the same way.
  const takeFile = async (f: File, sheet?: string | null) => {
    const r = await readFile(f, sheet, { style: numberStyle });
    if (!r.ok) { setError(r.error); setPreview(null); return; }
    setFile({ file: f, sheets: r.sheets, sheet: r.sheet, ziffrTab: r.ziffrTab });
    setText(r.text);
    setLeaveOut(new Set());
    if (r.choose) setError(null);
    read({ text: r.text, leaveOut: new Set() });
  };

  const toggle = (places: string[], out: boolean) => {
    const next = new Set(leaveOut);
    for (const p of places) if (out) next.add(p); else next.delete(p);
    setLeaveOut(next);
    read({ leaveOut: next });
  };
  const chooseHistory = (next: Set<number>) => {
    setAsHistory(next);
    read({ asHistory: next });
  };
  const record = () => {
    if (!preview) return;
    const expected = Object.fromEntries(preview.rows.filter((r) => !r.leftOut).map((r) => [r.place, r.outcome]));
    start(async () => {
      const r = await recordPaste({ text, workspaceId: workspace.id, metricId, layout: preview.layout, leaveOut: [...leaveOut], asHistory: [...asHistory], expected, create: creating.map((n) => ({ name: n.name, period: periods[n.name] ?? n.period })) });
      if (isActionError(r)) { setError(r.error); return; }
      if (!r.ok) { setError(r.detail); return; }
      setError(null);
      setResult(r);
      setPreview(null);
    });
  };
  const restart = () => { setFile(null); setText(""); setPreview(null); setResult(null); setLeaveOut(new Set()); setAsHistory(new Set()); setSkipped(new Set()); setPeriods({}); setLayout(null); setError(null); box.current?.focus(); };

  const shown = result ?? preview;
  // The cells of new names have their own list above the table.
  const unknown = (result ?? preview)?.unknown ?? [];
  const creating = preview && !preview.mayNotCreate ? unknown.filter((n) => n.values.length && !skipped.has(n.name)) : [];
  const newNames = new Set(unknown.map((n) => n.name.toLowerCase()));
  const isNewName = (r: PasteRow) => !!r.name && newNames.has(r.name.toLowerCase());
  const report = result ?? preview;
  const counted: PasteReport | null = !report ? null : { ...report, rows: report.rows.filter((r) => !isNewName(r)), counts: { ...report.counts, refused: report.counts.refused - report.rows.filter((r) => isNewName(r) && r.outcome === "refused").length } };
  const newValues = result ? 0 : creating.reduce((n, x) => n + x.values.length, 0);
  const toSend = (preview ? preview.rows.filter((r) => !r.leftOut && SENT.includes(r.outcome)).length : 0) + newValues;
  const known = counted && counted.rows.length > 0 ? summary(counted, !!result) : "";
  const headline = [newValues > 0 ? `${newValues.toLocaleString("en")} new, in numbers to create` : "", known].filter(Boolean).join(", ") || (result ? "Nothing was sent" : "Nothing to send");

  return (
    <div className="space-y-6">
      {!result && (
        <section
          className={cn("stock space-y-3 rounded-[var(--radius-card)] p-5", dragging && "outline-2 outline-dashed outline-[var(--foreground)]")}
          onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragging(true); } }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { const f = e.dataTransfer.files[0]; if (!f) return; e.preventDefault(); setDragging(false); void takeFile(f); }}
        >
          <label htmlFor="paste-text" className="block font-medium">Cells from your spreadsheet</label>
          <p id="paste-help" className="text-sm text-muted-foreground">
            Copy the cells in Excel, Google Sheets, LibreOffice or Numbers and press Ctrl+V (⌘V) here. Metrics as rows and periods as columns (or the other way round), or one value per row with its Metric and period. At most {PASTE_LIMITS.values.toLocaleString("en")} values at a time.
          </p>
          <Textarea
            id="paste-text" ref={box} aria-describedby="paste-help" rows={6} spellCheck={false} className="font-mono text-base md:text-xs"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => { const pasted = e.clipboardData.getData("text/plain"); if (!pasted) return; e.preventDefault(); setText(pasted); setLeaveOut(new Set()); read({ text: pasted, leaveOut: new Set() }); }}
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            {picking ? (
              <div className="flex min-w-0 flex-col gap-1 text-sm sm:flex-row sm:items-center sm:gap-2">
                <span>Only a period and a value? They are for</span>
                <MetricPicker metrics={metrics} value={metricId} onChange={(id) => { setMetricId(id); read({ metricId: id }); }} />
              </div>
            ) : (
              <Button variant="link" className="h-auto justify-start px-0 text-left whitespace-normal max-sm:min-h-11" onClick={() => setPicking(true)}>Only a period and a value? Choose the Metric</Button>
            )}
            <Button variant="outline" className={PHONE_BUTTON} disabled={pending || !text.trim()} onClick={() => read()}>Read the paste</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="inline-flex min-h-11 cursor-pointer items-center underline sm:min-h-0">
              Or choose a file
              <Input type="file" className="sr-only h-px w-px" accept=".csv,.tsv,.txt,.xlsx,.xlsm,.xls,.ods,text/csv" disabled={pending} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void takeFile(f); }} />
            </label>
            <span className="text-muted-foreground">(CSV, Excel or OpenDocument), or drop one here. It is read in your browser; only its cells are sent.</span>
          </div>
          {opened === null && <ZiffrTabHelp />}
          <TemplateDownload metrics={metrics} metricId={metricId} />
          {file && (
            <p className="text-sm text-muted-foreground">
              {file.ziffrTab ? "Found your Ziffr tab. Only that tab is sent. " : ""}Read from {file.file.name}
              {file.sheets.length > 1 && (
                <label className="ml-2">
                  , sheet{" "}
                  <NativeSelect className="min-w-0 w-auto text-base sm:text-sm" value={file.sheet ?? ""} disabled={pending} onChange={(e) => void takeFile(file.file, e.target.value)}>
                    {file.sheet === null && <option value="" disabled>Choose a sheet</option>}
                    {file.sheets.map((n) => <option key={n} value={n}>{n}</option>)}
                  </NativeSelect>
                </label>
              )}
              {file.sheets.length === 1 && file.sheet ? `, sheet ${file.sheet}` : ""}.
              {file.sheet === null && <span className="block font-medium text-foreground" role="status">Which sheet holds your numbers? Nothing is sent until you choose.</span>}
            </p>
          )}
        </section>
      )}

      <p role="status" aria-live="polite" className={cn("text-sm", error ? "text-destructive" : "sr-only")}>
        {error ?? (pending ? "Reading…" : shown ? `${result ? "Done: " : ""}${headline}.` : "")}
      </p>

      {shown && (
        <section className="space-y-4">
          <div className="space-y-1">
            <p className="text-sm">
              <span className="font-medium">{LAYOUT_WORDS[shown.layout]}</span>
              {shown.layout === "one_metric" ? `: ${shown.periods} periods.` : `: ${shown.metrics} Metric${shown.metrics === 1 ? "" : "s"} × ${shown.periods} period${shown.periods === 1 ? "" : "s"}.`}
              {!result && shown.alternatives.map((alt) => (
                <Button key={alt} variant="link" size="sm" className="h-auto max-w-full justify-start text-left whitespace-normal max-sm:px-0" disabled={pending} onClick={() => { setLayout(alt); read({ layout: alt }); }}>Read it as: {LAYOUT_WORDS[alt]}</Button>
              ))}
            </p>
            <p className="text-lg font-medium" aria-hidden>{result ? "Done: " : ""}{headline}</p>
            {approvalWords(shown, !!result).map((w) => <p key={w} className="text-sm text-muted-foreground">{w}</p>)}
            {result && <p className="text-sm text-muted-foreground">{result.leftToday.toLocaleString("en")} more values may be pasted today.</p>}
          </div>

          {!result && preview && preview.historyMetrics.length > 0 && (
            <HistoryChoice metrics={preview.historyMetrics} chosen={asHistory} disabled={pending} onChange={chooseHistory} />
          )}

          {!result && preview && (
            <NewNumbers numbers={unknown} skipped={skipped} periods={periods} mayNotCreate={preview.mayNotCreate} disabled={pending}
              onSkip={(name, skip) => setSkipped((s) => { const next = new Set(s); if (skip) next.add(name); else next.delete(name); return next; })}
              onPeriod={(name, period) => setPeriods((p) => ({ ...p, [name]: period }))} />
          )}
          {result && unknown.flatMap((n) => n.refused.map((x) => <p key={`${n.name}-${x.place}`} className="text-sm text-destructive">{n.name}: cell {x.place} was not sent. {x.why}</p>))}
          {result && result.created.length > 0 && <p className="text-sm">Created: {result.created.join(", ")}.</p>}
          {result && result.notMade.length > 0 && (
            <ul className="text-sm text-destructive">{result.notMade.map((x) => <li key={x.name}>{x.name} was not created. {x.why}</li>)}</ul>
          )}

          {(counted?.rows.length ?? 0) > 0 && <Rows report={counted!} done={!!result} pending={pending} onToggle={toggle} />}

          <div className="flex flex-wrap gap-2">
            {!result && <Button className={PHONE_BUTTON} disabled={pending || toSend === 0} onClick={record}>Yes, send these</Button>}
            {!result && workspace.name && <span className="self-center text-sm text-muted-foreground">to {workspace.name}</span>}
            {result && <Link className={PHONE_LINK_BUTTON} href={result.dashboardId ? `/dashboards/${result.dashboardId}` : "/dashboards"}>{result.dashboardId ? "Open your dashboard" : "See your dashboards"}</Link>}
            {result && <Button variant="outline" className={PHONE_BUTTON} onClick={restart}>Paste more</Button>}
          </div>
        </section>
      )}
    </div>
  );
}

/** The preview's or result's table, grouped by Metric, with a checkbox per value and per Metric to leave it out. */
function Rows({ report, done, pending, onToggle }: { report: PasteReport; done: boolean; pending: boolean; onToggle: (places: string[], out: boolean) => void }) {
  const groups = useMemo(() => {
    const out = new Map<string, { metric: PasteRow["metric"]; rows: PasteRow[] }>();
    for (const r of report.rows) {
      const k = r.metric ? String(r.metric.id) : "none";
      out.set(k, { metric: r.metric, rows: [...(out.get(k)?.rows ?? []), r] });
    }
    return [...out.values()];
  }, [report]);
  const choosable = (r: PasteRow) => !done && (r.leftOut || SENT.includes(r.outcome));
  return (
    <div className="stock overflow-x-auto rounded-[var(--radius-card)]">
      <Table>
        <TableCaption className="sr-only">{done ? "What became of each value" : "What each value would do"}, grouped by Metric</TableCaption>
        <TableHeader>
          <TableRow className="border-b text-left text-xs text-muted-foreground">
            {!done && <TableHead scope="col" className="w-8 px-2 py-2 sm:px-3 font-medium"><span className="sr-only">Record</span></TableHead>}
            <TableHead scope="col" className="hidden px-2 py-2 sm:px-3 font-medium sm:table-cell">Cell</TableHead>
            <TableHead scope="col" className="px-2 py-2 sm:px-3 font-medium">Period</TableHead>
            <TableHead scope="col" className="px-2 py-2 sm:px-3 text-right font-medium">Value</TableHead>
            <TableHead scope="col" className="px-2 py-2 sm:px-3 font-medium">Outcome</TableHead>
            <TableHead scope="col" className="px-2 py-2 sm:px-3 font-medium">Why</TableHead>
          </TableRow>
        </TableHeader>
        {groups.map((g) => {
          const places = g.rows.filter(choosable).map((r) => r.place);
          const allOut = places.length > 0 && g.rows.filter(choosable).every((r) => r.leftOut);
          const totals = !g.metric && g.rows.every((r) => r.outcome === "skipped");
          const name = g.metric?.name ?? (totals ? "Totals" : "Not a Metric you can see here");
          return (
            <TableBody key={g.metric?.id ?? "none"}>
              <TableRow className="border-b bg-[var(--muted)]">
                {!done && (
                  <TableCell className="px-2 py-2 sm:px-3">
                    {places.length > 0 && <NativeCheckbox aria-label={`Record ${name}`} checked={!allOut} disabled={pending} onChange={(e) => onToggle(places, !e.target.checked)} />}
                  </TableCell>
                )}
                <TableHead scope="rowgroup" colSpan={5} className="px-2 py-2 sm:px-3 text-left font-medium">
                  {g.metric ? <Link href={`/metrics/${g.metric.slug}`}>{g.metric.name}</Link> : name}
                </TableHead>
              </TableRow>
              {g.rows.map((r) => (
                <TableRow key={r.place} className={cn("border-b last:border-0", r.leftOut && "text-muted-foreground")}>
                  {!done && (
                    <TableCell className="px-2 py-2 sm:px-3">
                      {choosable(r) && <NativeCheckbox aria-label={`Record ${r.place}, ${name}`} checked={!r.leftOut} disabled={pending} onChange={(e) => onToggle([r.place], !e.target.checked)} />}
                    </TableCell>
                  )}
                  <TableCell className="fig hidden px-2 py-2 sm:px-3 sm:table-cell">{r.place}</TableCell>
                  <TableCell className="px-2 py-2 sm:px-3">{r.periodLabel ?? "–"}</TableCell>
                  <TableCell className="fig px-2 py-2 sm:px-3 text-right">{r.valueText ?? r.text}{r.before && r.outcome !== "unchanged" && <span className="block text-xs text-muted-foreground">{r.outcome === "replaces" ? "was" : "there now:"} {r.before}</span>}</TableCell>
                  <TableCell className="whitespace-nowrap px-2 py-2 sm:px-3">
                    <span aria-hidden className={cn("mr-1.5 inline-block size-2 rounded-full", r.leftOut ? "bg-muted-foreground" : OUTCOME_TONE[r.outcome])} />
                    {outcomeWord(r, done)}
                    {r.changed && <span className="block text-xs text-muted-foreground">changed since the preview</span>}
                  </TableCell>
                  <TableCell className="px-2 py-2 sm:px-3 text-xs text-muted-foreground">
                    {r.leftOut ? "Left out." : r.detail}
                    {r.approval?.reasons.length ? <span className="block">{r.approval.reasons.join("; ")}</span> : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          );
        })}
      </Table>
    </div>
  );
}
