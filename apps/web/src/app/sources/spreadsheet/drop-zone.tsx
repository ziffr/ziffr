// The first step of reading a spreadsheet file (spec 0147; GLOSSARY: Spreadsheet Source): drop it or choose it. The file stays in
// the browser.
import Link from "next/link";
import { useState } from "react";
import type { ReadRefusal } from "@ziffr/core/spreadsheet-source";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DraftMetric } from "./spreadsheet-screen";

const REFUSALS: Record<ReadRefusal, string> = {
  too_large: "This file is too big. Try a smaller one.",
  unpacked_too_large: "This file holds far more than it looks like, so we did not open it.",
  too_many_tabs: "This file has too many tabs.",
  too_many_rows: "This file has too many rows.",
  too_many_columns: "This file has too many columns.",
  password_protected: "This file is locked with a password. Save a copy without one and try again.",
  unreadable: "We could not read this file. Is it a spreadsheet (.xlsx, .xls, .ods or .csv)?",
  too_involved: "This file took too much to read, so we stopped. Use a smaller file that holds your numbers.",
};

/** The drop area, with the ways out of New metric or back to the Metric's page below it. */
export function DropZone({ busy, refusal, onChoose, onDrop, draft, created, slug, onLeave }: {
  busy: boolean; refusal: ReadRefusal | null; onChoose: () => void; onDrop: (files: File[]) => void; draft?: DraftMetric; created: { slug: string; partly?: boolean } | null; slug?: string; onLeave: () => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <>
      <div
        className={cn("flex min-w-0 flex-col items-center gap-2 rounded-[var(--radius-card)] border-2 border-dashed border-border bg-card px-4 py-10 text-center", over && "border-foreground bg-muted")}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); onDrop([...e.dataTransfer.files]); }}
      >
        <p className="font-medium">Drop your spreadsheet here</p>
        <p className="text-sm text-muted-foreground">or</p>
        <Button type="button" className="h-11" disabled={busy} onClick={onChoose}>Choose a file</Button>
        <p className="text-sm text-muted-foreground">Excel, CSV or OpenDocument. The file stays on your computer; only the values you confirm are sent.</p>
        {busy && <p role="status">Working…</p>}
        {refusal && <p role="alert" className="text-destructive" data-testid="spreadsheet-refusal" data-code={refusal}>{REFUSALS[refusal]}</p>}
      </div>
      {(draft || slug) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {draft ? <Button type="button" variant="outline" className="h-11" onClick={onLeave}>Back</Button> : <Link href={`/metrics/${slug}`} className={cn(buttonVariants({ variant: "outline" }), "h-11")}>Back</Link>}
          {draft && <Button type="button" variant="link" className="h-auto min-h-11 p-0 align-baseline text-sm font-normal text-inherit underline" onClick={() => draft.later(created)}>{created ? "Go to the metric and add the file later" : "No file yet? Save the metric and add the file later"}</Button>}
          {draft?.google && <Button type="button" variant="link" className="h-auto min-h-11 p-0 align-baseline text-sm font-normal text-inherit underline" onClick={() => draft.google?.(created)}>Use a live Google Sheet instead</Button>}
        </div>
      )}
    </>
  );
}
