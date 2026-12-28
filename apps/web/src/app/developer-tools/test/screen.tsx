"use client";
// The two steps of Developer, Test (GLOSSARY: Developer tools): pick a draft or a file, install and check; then open the
// Nordwind Workspace or remove the test copy.
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { PACK_LIMITS } from "@ziffr/core/pack";
import type { PackTestCopy, PackTestResult } from "@ziffr/core/pack-test";
import { switchWorkspace } from "@/app/auth-actions";
import { removeStarterKitTestCopy, testStarterKit } from "@/app/developer-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { shown, unwrap } from "@/lib/action-error";

const counted = (c: PackTestCopy) => ([["Metric", c.metrics], ["Dashboard", c.dashboards], ["Deck", c.decks], ["Workflow", c.workflows]] as const)
  .filter(([, n]) => n > 0).map(([word, n]) => `${n} ${word}${n === 1 ? "" : "s"}`).join(", ") || "nothing";

/** The Test tab. `drafts` are your own; `copies` are the test copies already in your Nordwind Workspace. */
export function TestScreen({ drafts, picked, workspaceId, copies }: { drafts: { id: string; name: string; version: string }[]; picked: string; workspaceId: string | null; copies: PackTestCopy[] }) {
  const [draft, setDraft] = useState(drafts.some((d) => d.id === picked) ? picked : "");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [result, setResult] = useState<PackTestResult | null>(null);
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const input = useRef<HTMLInputElement>(null);
  const choose = async (chosen: File | undefined) => {
    if (!chosen) return;
    if (chosen.size > PACK_LIMITS.bytes) return void toast.error("The file is too large.");
    setFile({ name: chosen.name, text: await chosen.text() });
    setDraft("");
  };
  const run = () => start(async () => {
    setResult(null);
    try {
      setResult(unwrap(await testStarterKit(draft ? { draft } : { text: file?.text })));
    } catch (e) {
      toast.error("It could not be tested", { description: shown(e) });
    }
  });
  const remove = async (c: PackTestCopy) => {
    if (!(await confirm({ title: `Remove the test copy of ${c.name}?`, description: "Its Metrics, numbers, dashboards, decks and Workflows leave your Nordwind Workspace. Your own Workspace is not touched.", confirmLabel: "Remove the test copy" }))) return;
    start(async () => {
      try {
        unwrap(await removeStarterKitTestCopy(c.installId));
        setResult(null);
      } catch (e) {
        toast.error("The test copy could not be removed", { description: shown(e) });
      }
    });
  };
  const open = (id: string) => start(async () => {
    try {
      unwrap(await switchWorkspace(id));
    } catch (e) {
      toast.error("It could not be opened", { description: shown(e) });
    }
  });
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">Try a Starter Kit in your Nordwind Workspace with made-up numbers. Your real Workspace is not changed, and nothing is sent to anyone.</p>
      <section aria-labelledby="test-choose" className="stock space-y-3 rounded-[var(--radius-card)] p-4">
        <h2 id="test-choose" className="font-medium">1. Choose a Starter Kit</h2>
        {drafts.length > 0 && (
          <NativeSelect aria-label="Your Starter Kit" className="h-11 w-full max-w-md text-base" value={draft} onChange={(e) => { setDraft(e.target.value); setFile(null); }}>
            <option value="">Pick one of yours</option>
            {drafts.map((d) => <option key={d.id} value={d.id}>{d.name} {d.version}</option>)}
          </NativeSelect>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <input ref={input} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label="Starter Kit file" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
          <Button variant="outline" className="h-11" onClick={() => input.current?.click()}>Upload a file</Button>
          {file && <span className="min-w-0 text-sm [overflow-wrap:anywhere]">{file.name}</span>}
        </div>
        <Button className="h-11" disabled={pending || (!draft && !file)} onClick={run}>{pending ? "Working..." : "Install and check"}</Button>
      </section>
      {result && (
        <section aria-label="Result" aria-live="polite" className="stock space-y-2 rounded-[var(--radius-card)] p-4 text-sm">
          <h2 className="text-base font-medium">{result.problems.length ? "Not installed" : result.notes.length ? "Installed, with things to look at" : "Installed, no mistakes"}</h2>
          {result.copy && <p>Installed: {counted(result.copy)}.</p>}
          <ul className="list-disc space-y-1 pl-5 [overflow-wrap:anywhere]">{[...result.problems, ...result.notes].map((line, i) => <li key={i}>{line}</li>)}</ul>
          {result.assistantTexts.length > 0 && (
            <div className="space-y-1 pt-2">
              <h3 className="font-medium">Texts for assistants in this file</h3>
              <p className="text-muted-foreground">An AI assistant may read these. Check that they say only what you mean.</p>
              <ul className="space-y-2 [overflow-wrap:anywhere]">{result.assistantTexts.map((t) => <li key={t.path}><span className="fig text-muted-foreground">{t.path}</span><br /><span className="whitespace-pre-wrap">{t.text}</span></li>)}</ul>
            </div>
          )}
        </section>
      )}
      {copies.length > 0 && workspaceId && (
        <section aria-labelledby="test-copies" className="space-y-2">
          <h2 id="test-copies" className="font-medium">2. Done testing?</h2>
          <ul className="stock divide-y divide-[var(--border)] rounded-[var(--radius-card)]">
            {copies.map((c) => (
              <li key={c.installId} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <span className="min-w-0 flex-1 basis-52 [overflow-wrap:anywhere]"><b className="font-medium">{c.name}</b> <span className="fig text-muted-foreground">{c.version}</span><br /><span className="text-muted-foreground">{counted(c)}</span></span>
                <span className="flex flex-wrap gap-2">
                  <Button variant="outline" className="h-11" disabled={pending} onClick={() => open(workspaceId)}>Open it</Button>
                  <Button variant="ghost" className="h-11 text-destructive" disabled={pending} onClick={() => void remove(c)}>Remove the test copy</Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dialog}
    </div>
  );
}
