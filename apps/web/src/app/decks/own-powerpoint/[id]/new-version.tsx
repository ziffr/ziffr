"use client";
// Uploading a new version of one of the person's own PowerPoint files (spec 0118, ticket 9; GLOSSARY: Own PowerPoint,
// Fill Spot): the server keeps the choices whose place still matches and says which numbers changed there, which
// choices were dropped and which places are new. All names come from the person's own file and are shown as text.
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { NewVersionReport } from "@ziffr/ee-own-powerpoint";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

function Listed({ title, names, count }: { title: string; names: string[]; count: number }) {
  if (!count) return null;
  return (
    <details className="mt-2">
      <summary className="cursor-pointer">{title}: {count}</summary>
      <ul className="mt-1 list-disc pl-5">
        {names.map((n, i) => <li key={i} className="[overflow-wrap:anywhere]">{n}</li>)}
        {count > names.length && <li>And {count - names.length} more.</li>}
      </ul>
    </details>
  );
}

export function NewVersion({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [report, setReport] = useState<NewVersionReport | null>(null);

  async function upload(file: globalThis.File) {
    setBusy(true);
    setProblem("");
    setReport(null);
    try {
      const res = await fetch("/api/own-powerpoint", { method: "POST", headers: { "x-ziffr-upload": "1", "x-ziffr-name": encodeURIComponent(file.name), "x-ziffr-replace": id }, body: file });
      const answer = (await res.json().catch(() => ({}))) as { report?: NewVersionReport; error?: string };
      if (!res.ok || !answer.report) setProblem(answer.error ?? "The file could not be uploaded. Try again.");
      else {
        setReport(answer.report);
        router.refresh();
      }
    } catch {
      setProblem("The upload was cut off. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-6 max-w-4xl">
      <Field className="stock rounded-[var(--radius-card)] p-4">
        <FieldLabel htmlFor="new-version">Upload a new version (.pptx, up to 10 MB)</FieldLabel>
        <p className="text-sm text-muted-foreground">It replaces this file. Choices are kept where the place is still the same, also when only its number changed. Choices you have not saved are lost.</p>
        <Input id="new-version" type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" disabled={busy}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
        {busy && <p role="status" className="text-sm text-muted-foreground">Uploading…</p>}
      </Field>
      <p role="alert" className="mt-2 text-sm text-destructive empty:hidden">{problem}</p>
      {report && (
        <div role="status" className="stock mt-2 rounded-[var(--radius-card)] p-4 text-sm">
          <p>New version saved. Choices kept: {report.kept}. Choices dropped: {report.droppedCount}.</p>
          <Listed title="Number changed, choice kept" names={report.changed} count={report.changedCount} />
          <Listed title="Dropped, choose again" names={report.dropped} count={report.droppedCount} />
          <Listed title="New places" names={report.added} count={report.addedCount} />
        </div>
      )}
    </div>
  );
}
