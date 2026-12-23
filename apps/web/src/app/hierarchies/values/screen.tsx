"use client";
// The value file of a Hierarchy (spec 0131; GLOSSARY: Hierarchy cell): pick a file, preview each row, record. One card
// per row, so nothing scrolls sideways on a phone.
import { Download } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PHONE_ACTIONS, PHONE_BUTTON, PHONE_BUTTON_SM } from "@/app/setup/phone";
import { readFile } from "@/app/paste-values/read-file";
import { previewValues, recordValues, templateFile } from "@/app/hierarchy-values-actions";
import { isActionError } from "@/lib/action-error";
import type { ValueFileReport, ValueFileRow } from "@ziffr/ee-hierarchies";

const WORDS: Record<ValueFileRow["outcome"], [string, string]> = {
  recorded: ["Will be recorded", "Recorded"],
  history: ["Recorded as history", "Recorded as history"],
  replaces: ["Replaces the value there", "Replaced"],
  adds_up: ["Adds to the value there", "Added"],
  kept_beside: ["Kept beside the value there", "Kept beside"],
  unchanged: ["Unchanged", "Unchanged"],
  locked: ["Locked: sends a Correction", "Correction sent"],
  duplicate: ["Twice in the file", "Twice in the file"],
  skipped: ["Skipped, it is a total", "Skipped, it was a total"],
  refused: ["Not recorded", "Not recorded"],
};
const GOES: ValueFileRow["outcome"][] = ["recorded", "history", "replaces", "adds_up", "kept_beside", "locked"];

export function ValueFileScreen({ hierarchyId, canName }: { hierarchyId: string; canName: boolean }) {
  const [file, setFile] = useState<string | null>(null);
  const [report, setReport] = useState<ValueFileReport | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const choose = (chosen: File | undefined) => {
    setFile(null); setReport(null); setDone(false); setError(null);
    if (!chosen) return;
    start(async () => {
      const read = await readFile(chosen);
      if (!read.ok) return setError(read.error);
      const answer = await previewValues({ hierarchyId, file: read.text });
      if (isActionError(answer)) return setError(answer.error);
      setFile(read.text);
      setReport(answer as ValueFileReport);
    });
  };

  const record = () => start(async () => {
    if (!file || !report) return;
    const answer = await recordValues({ hierarchyId, file, expected: report.expected });
    if (isActionError(answer)) return setError(answer.error);
    setReport(answer as ValueFileReport);
    setDone(true);
  });

  const template = () => start(async () => {
    setError(null);
    const answer = await templateFile(hierarchyId);
    if (isActionError(answer)) return setError(answer.error);
    const url = URL.createObjectURL(new Blob([(answer as { csv: string }).csv], { type: "text/csv;charset=utf-8" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: "values.csv" });
    link.click();
    URL.revokeObjectURL(url);
  });

  const going = report?.rows.filter((r) => GOES.includes(r.outcome)).length ?? 0;
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-4">
          <p className="text-sm">One row per item and number, with the columns Item, Number, Period and Value. You can send values for the items you are named to send them for.</p>
          {canName && <p className="text-sm"><Link href={`/hierarchies/${hierarchyId}#who-submits`} className="inline-flex min-h-11 items-center underline underline-offset-4">Name yourself or others on many items at once</Link></p>}
          <Button type="button" variant="outline" className={PHONE_BUTTON_SM} disabled={pending} onClick={template}><Download aria-hidden /> Download a file to fill in</Button>
          <div className="space-y-1">
            <Label htmlFor="values-file">File (CSV or workbook)</Label>
            <Input id="values-file" type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.ods" className="h-11 py-2 text-base sm:text-sm" onChange={(e) => choose(e.target.files?.[0])} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {pending && <p role="status" className="text-sm text-muted-foreground">Working…</p>}
        </CardContent>
      </Card>
      {report && (
        <Card>
          <CardContent className="space-y-3">
            <p role="status" className="text-sm font-medium">
              {done ? `${going} of ${report.rows.length} recorded.` : `${going} of ${report.rows.length} can be recorded.`}
              {report.empty > 0 && ` ${report.empty} without a value left out.`}
            </p>
            <ul className="divide-y text-sm">
              {report.rows.map((r) => (
                <li key={r.line} className="space-y-0.5 py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="min-w-0 break-words font-medium">{r.item} · {r.number}</span>
                    <span className="break-words tabular-nums">{r.period}: {r.value}</span>
                  </div>
                  <p className={GOES.includes(r.outcome) ? "text-muted-foreground" : "text-destructive"}>
                    Row {r.line}: {r.outcome === "refused" ? `${WORDS.refused[0]}. ${r.detail}` : r.detail || WORDS[r.outcome][done ? 1 : 0]}{r.approval ? " Waits for Approval." : ""}
                  </p>
                </li>
              ))}
            </ul>
            {!done && going > 0 && <div className={PHONE_ACTIONS}><Button type="button" className={PHONE_BUTTON} disabled={pending} onClick={record}>Record {going} {going === 1 ? "value" : "values"}</Button></div>}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
