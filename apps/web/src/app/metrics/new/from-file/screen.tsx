"use client";
// Create Metrics from a file, the screen (spec 0115; GLOSSARY: Metric File): choose a CSV, read it here in the browser, look at
// what each row would do, press the one button. The file's text lives only in this component's state between the preview and the
// run: never in the address, local storage, a cookie or the console, and it is dropped as soon as the run is done.
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { ChevronDown, Download, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createMetricsFromMetricFile, previewMetricFile } from "@/app/metric-file-actions";
import { readFile } from "@/app/paste-values/read-file";
import { PHONE_BUTTON, PHONE_BUTTON_SM } from "@/app/setup/phone";
import { isActionError } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { COLUMN_WORDS, countLine, previewStateWords, resultStateWords, roomLine, willBeMade, type Preview, type Result } from "./words";

/** Looks at the text again only through the core: the screen never decides what a row will do. */
export function MetricFileScreen() {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [preview, setPreview] = useState<Extract<Preview, { ok: true }> | null>(null);
  const [result, setResult] = useState<Extract<Result, { ok: true }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const reset = () => { setText(null); setPreview(null); setResult(null); setError(null); if (input.current) input.current.value = ""; };

  const choose = (file: File | undefined) => {
    setPreview(null); setResult(null); setError(null); setText(null);
    if (!file) return;
    if (!/\.(csv|txt)$/i.test(file.name) && !file.type.startsWith("text/")) { setError("Choose a CSV file. Save your spreadsheet as CSV first."); return; }
    start(async () => {
      const read = await readFile(file);
      if (!read.ok) { setError(read.error); return; }
      const answer = (await previewMetricFile(read.text)) as Preview | { error: string };
      if (isActionError(answer)) { setError(answer.error); return; }
      if (!answer.ok) { setError(answer.message); return; }
      setText(read.text); setPreview(answer);
    });
  };

  const run = () => {
    if (text === null || !preview) return;
    start(async () => {
      const answer = (await createMetricsFromMetricFile(text, preview.previewKey)) as Result | { error: string };
      if (isActionError(answer)) { setError(answer.error); return; }
      if (!answer.ok) { setError(answer.message); return; }
      // The file is dropped now: what is left is the list of what happened.
      setText(null); setPreview(null); setError(null); setResult(answer);
    });
  };

  const make = preview ? willBeMade(preview) : 0;
  return (
    <div className="space-y-4">
      {!result && (
        <>
          <Card>
            <CardHeader><CardTitle>Create Metrics from a file</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <ol className="space-y-4">
                <li className="space-y-2">
                  <p><span className="font-medium">1.</span> Fill in a template, one row per Metric. It comes with an example row and a row of help; the help row is skipped.</p>
                  <a href="/metrics/new/from-file/template" download className={cn(buttonVariants({ variant: "outline" }), PHONE_BUTTON_SM)}><Download aria-hidden /> Download a template</a>
                </li>
                <li className="space-y-2">
                  <p><span className="font-medium">2.</span> Save it as CSV and bring it back here.</p>
                  <input ref={input} id="metric-file" type="file" accept=".csv,text/csv,text/plain" className="sr-only" disabled={pending} onChange={(e) => choose(e.target.files?.[0])} />
                  <Button type="button" variant="outline" className={PHONE_BUTTON_SM} disabled={pending} onClick={() => input.current?.click()}><Upload aria-hidden /> Choose your file</Button>
                </li>
              </ol>
              <p className="text-muted-foreground">Up to 200 rows, 256 KB. Nothing is stored from the file itself, only the Metrics you confirm.</p>
              {pending && !preview && <p role="status">Reading your file…</p>}
              {error && <p role="alert" className="text-destructive">{error}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-base font-semibold">What each column means<ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" /></summary>
                <dl className="mt-2 space-y-3 text-sm">
                  {COLUMN_WORDS.map(([name, words]) => <div key={name}><dt className="font-medium">{name}</dt><dd className="text-muted-foreground">{words}</dd></div>)}
                </dl>
                <p className="mt-3 text-sm text-muted-foreground">Workflows, Approvers and Shares are set in the app afterwards.</p>
              </details>
            </CardContent>
          </Card>
        </>
      )}

      {preview && !result && (
        <section aria-labelledby="preview-title" className="space-y-3 pb-24 sm:pb-0">
          <h2 id="preview-title" className="text-base font-semibold">What would happen</h2>
          <p role="status">{countLine(preview)}</p>
          {roomLine(preview, make) && <p className="text-sm text-muted-foreground">{roomLine(preview, make)}</p>}
          {preview.unknownColumns.length > 0 && <p className="text-sm text-muted-foreground">Not read, because Ziffr has no column of that name: {preview.unknownColumns.join(", ")}.</p>}
          <ul className="space-y-2 max-sm:pb-40">
            {preview.rows.map((r) => {
              const w = previewStateWords(r.state, r.waits);
              return (
                <li key={r.row} className="min-w-0 rounded-[var(--radius-control)] border p-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="min-w-0 break-words font-medium">{r.name || `Row ${r.row}`}</span>
                    <Badge variant={w.tone}>{w.label}</Badge>
                  </div>
                  <p className="mt-1 break-words text-muted-foreground">Row {r.row}. {r.message}</p>
                  {r.notes.map((n, i) => <p key={i} className="break-words text-muted-foreground">{n}</p>)}
                </li>
              );
            })}
          </ul>
          <div className="max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-20 max-sm:[body:has(nav[aria-label=Tabs])_&]:bottom-[calc(3.25rem+1px+env(safe-area-inset-bottom))] max-sm:border-t max-sm:bg-background max-sm:p-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex sm:gap-2">
            <Button type="button" className={PHONE_BUTTON} disabled={pending || make === 0} onClick={run}>{pending ? "Creating…" : `Create ${make} Metric${make === 1 ? "" : "s"}`}</Button>
            <Button type="button" variant="ghost" className={cn(PHONE_BUTTON, "max-sm:hidden")} disabled={pending} onClick={reset}>Choose another file</Button>
          </div>
        </section>
      )}

      {result && (
        <section aria-labelledby="result-title" className="space-y-3">
          <h2 id="result-title" className="text-base font-semibold">What happened</h2>
          <p role="status">{result.made} made{result.skipped ? `, ${result.skipped} skipped` : ""}{result.failed ? `, ${result.failed} not made` : ""}.{result.stoppedAtLimit ? " The Plan has no room for more Metrics, so the rest wait." : ""} No requests were sent; the first one goes out in the usual round.</p>
          {result.needOwnerMetrics.length > 0 && (
            <Card>
              <CardHeader><CardTitle>These Metrics need an owner</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="text-muted-foreground">You own them for now. Hand each over on its page.</p>
                <ul className="space-y-1">
                  {result.needOwnerMetrics.map((m) => <li key={m.metricId}><Link href={`/metrics/${m.slug}`} className="inline-flex min-h-11 items-center break-words underline sm:min-h-0">{m.name}</Link></li>)}
                </ul>
              </CardContent>
            </Card>
          )}
          <ul className="space-y-2">
            {result.results.map((r) => {
              const w = resultStateWords(r.state);
              return (
                <li key={r.row} className="min-w-0 rounded-[var(--radius-control)] border p-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="min-w-0 break-words font-medium">{r.name || `Row ${r.row}`}</span>
                    <Badge variant={w.tone}>{w.label}</Badge>
                  </div>
                  {!r.ok || r.notes.length > 0 ? <p className="mt-1 break-words text-muted-foreground">Row {r.row}. {r.message}</p> : null}
                  {r.notes.map((n, i) => <p key={i} className="break-words text-muted-foreground">{n}</p>)}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href="/metrics" className={cn(buttonVariants(), PHONE_BUTTON)}>Go to Metrics</Link>
            <Button type="button" variant="outline" className={PHONE_BUTTON} onClick={reset}>Choose another file</Button>
          </div>
        </section>
      )}
    </div>
  );
}
