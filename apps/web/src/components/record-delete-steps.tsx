"use client";

/** The two steps shared by every "delete for good" dialog (Metrics, Content): download the record, then type to confirm. */
import { Check, Download } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { UNEXPECTED } from "@/lib/action-error";
import { cn } from "@/lib/utils";

const TALL = "min-h-11 sm:min-h-9";

/** Saves a file the server answered with, under the name it gave. */
async function save(res: Response) {
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "ziffr-record.zip";
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // Some browsers read the file after the click has returned.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Fetches the record from `url` and saves it; true when saved, else the problem goes to `setProblem`. */
export async function downloadRecord(url: string, setProblem: (text: string) => void, setDownloading: (on: boolean) => void): Promise<boolean> {
  setDownloading(true);
  setProblem("");
  try {
    const res = await fetch(url);
    if (!res.ok) { setProblem(res.status < 500 ? await res.text() : UNEXPECTED); return false; }
    await save(res);
    return true;
  } catch {
    setProblem("The record could not be downloaded. Try again.");
    return false;
  } finally {
    setDownloading(false);
  }
}

/** Step 1 (download the record) and step 2 (type the words, delete); the caller owns all state. */
export function RecordDeleteSteps(p: {
  intro: ReactNode;
  inputId: string;
  inputClassName: string;
  confirmWords: string;
  deleteLabel: string;
  downloading: boolean;
  pending: boolean;
  ready: boolean;
  confirmed: boolean;
  typed: string;
  onTyped: (value: string) => void;
  onDownload: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <section aria-label="1. Download the record" className="space-y-1.5">
        <h3 className="font-medium">1. Download the record</h3>
        <p className="text-muted-foreground">{p.intro}</p>
        <Button variant="outline" className={cn(TALL, "w-full sm:w-auto")} disabled={p.downloading || p.pending} onClick={p.onDownload}>
          <Download aria-hidden /> {p.downloading ? "Making the file…" : p.ready ? "Download again" : "Download the record"}
        </Button>
        <p role="status" className="flex items-center gap-1.5">{p.ready && <><Check aria-hidden className="size-4 shrink-0" /> Downloaded.</>}</p>
      </section>
      <form aria-label="2. Delete" className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (p.ready && p.confirmed && !p.pending) p.onDelete(); }}>
        <h3 className="font-medium">2. Delete</h3>
        <Field className="gap-1">
          <FieldLabel htmlFor={p.inputId} className="block font-normal [overflow-wrap:anywhere]">{p.ready ? <>Type <span className="font-medium">{p.confirmWords}</span> to confirm</> : "Download the record first."}</FieldLabel>
          <Input id={p.inputId} value={p.typed} onChange={(e) => p.onTyped(e.target.value)} disabled={!p.ready || p.pending} autoComplete="off" autoCapitalize="none" spellCheck={false} className={p.inputClassName} />
        </Field>
        <Button type="submit" variant="destructive" className={cn(TALL, "h-auto w-full whitespace-normal sm:w-auto")} disabled={!p.ready || !p.confirmed || p.pending}>
          {p.pending ? "Working…" : p.deleteLabel}
        </Button>
      </form>
    </>
  );
}
