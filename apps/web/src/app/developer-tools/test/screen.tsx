"use client";
// The two steps of Developer, Test (GLOSSARY: Developer tools): check a draft or a file, which writes nothing; then try
// it in a new Workspace with the ordinary screens.
// Security: the texts of a checked file are a stranger's. Each is a React text node; nothing of it is read as markup.
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { PACK_LIMITS } from "@ziffr/core/pack";
import type { PackFileCheck } from "@ziffr/core/pack-check";
import { checkStarterKit } from "@/app/developer-actions";
import { PackNumbersView } from "@/components/pack-numbers";
import { Button, buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { shown, unwrap } from "@/lib/action-error";

/** The Test tab. `drafts` are your own; `picked` is the one to start with; without `draftsOn` nothing speaks of drafts. */
export function TestScreen({ drafts, picked, draftsOn }: { drafts: { id: string; name: string; version: string }[]; picked: string; draftsOn: boolean }) {
  const [draft, setDraft] = useState(drafts.some((d) => d.id === picked) ? picked : "");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [result, setResult] = useState<PackFileCheck | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const choose = async (chosen: File | undefined) => {
    if (!chosen) return;
    if (chosen.size > PACK_LIMITS.bytes) return void toast.error("The file is too large.");
    setFile({ name: chosen.name, text: await chosen.text() });
    setDraft("");
    setResult(null);
  };
  const run = () => start(async () => {
    setResult(null);
    try {
      setResult(unwrap(await checkStarterKit(draft ? { draft } : { text: file?.text })));
    } catch (e) {
      toast.error("It could not be checked", { description: shown(e) });
    }
  });
  return (
    <div className="space-y-6">
      <section aria-labelledby="test-check" className="stock space-y-3 rounded-[var(--radius-card)] p-4">
        <h2 id="test-check" className="font-medium">1. Check</h2>
        <p className="text-sm text-muted-foreground">See the mistakes in a Starter Kit file and what it brings. Nothing is saved or changed.</p>
        {drafts.length > 0 && (
          <NativeSelect aria-label="Your Starter Kit" className="h-11 w-full max-w-md text-base" value={draft} onChange={(e) => { setDraft(e.target.value); setFile(null); setResult(null); }}>
            <option value="">Pick one of yours</option>
            {drafts.map((d) => <option key={d.id} value={d.id}>{d.name} {d.version}</option>)}
          </NativeSelect>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <input ref={input} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label="Starter Kit file" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
          <Button variant="outline" className="h-11" onClick={() => input.current?.click()}>Upload a file</Button>
          {file && <span className="min-w-0 text-sm [overflow-wrap:anywhere]">{file.name}</span>}
        </div>
        <Button className="h-11" disabled={pending || (!draft && !file)} onClick={run}>{pending ? "Checking..." : "Check"}</Button>
      </section>
      {result && (
        <section aria-label="Result" aria-live="polite" className="stock space-y-3 rounded-[var(--radius-card)] p-4 text-sm [overflow-wrap:anywhere]">
          <h2 className="text-base font-medium">{result.problems.length ? "Mistakes to fix" : "No mistakes"}</h2>
          {result.problems.length > 0 && <ul className="list-disc space-y-1 pl-5">{result.problems.map((line, i) => <li key={i}>{line}</li>)}</ul>}
          {result.overview && <p><b className="font-medium">{result.name}</b> <span className="fig text-muted-foreground">{result.version}</span></p>}
          {result.priced && <p>It has a price, so adding it starts a Kit Trial.</p>}
          {result.overview && <PackNumbersView overview={result.overview} />}
          {result.hierarchies.length > 0 && <p>Hierarchies: {result.hierarchies.join(", ")}</p>}
          {result.assistantTexts.length > 0 && (
            <div className="space-y-1">
              <h3 className="font-medium">Texts for assistants in this file</h3>
              <p className="text-muted-foreground">An AI assistant may read these. Check that they say only what you mean.</p>
              <ul className="space-y-2">{result.assistantTexts.map((t) => <li key={t.path}><span className="fig text-muted-foreground">{t.path}</span><br /><span className="whitespace-pre-wrap">{t.text}</span></li>)}</ul>
            </div>
          )}
        </section>
      )}
      <section aria-labelledby="test-try" className="stock space-y-3 rounded-[var(--radius-card)] p-4 text-sm">
        <h2 id="test-try" className="text-base font-medium">2. Try it</h2>
        <p>Add the kit to a new Workspace, the same way anyone would. It is a regular Workspace: it can send real messages to the people you ask, and it counts towards your plan. Delete it when you are done.</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Make a new Workspace.</li>
          <li>With the new Workspace open, go to Starter Kits and choose <b className="font-medium">Import from file</b>.{draftsOn && <> For one of your drafts, download its file first under <Link href="/developer-tools/packs" className="underline underline-offset-2">Developer, Starter Kits</Link>.</>}</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <a href="/first-steps?another=1" className={buttonVariants({ variant: "outline", className: "h-11" })}>New Workspace</a>
          <Link href="/settings/starter-kits" className={buttonVariants({ variant: "outline", className: "h-11" })}>Open Starter Kits</Link>
        </div>
      </section>
    </div>
  );
}
