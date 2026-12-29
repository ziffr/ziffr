// The two steps of the spreadsheet pages (spec 0145; GLOSSARY: Metric, Feed Key, Automation Template). The server checks
// every cell address, the Workspace's room and every permission; this only shows them.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { SheetConnectState, SheetTool } from "@ziffr/core/sheet-connect";
import type { TemplateSteps } from "@ziffr/core/template-steps";
import { TemplateNextSteps } from "@/components/template-next-steps";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { save } from "@/lib/save-file";
import { downloadExcelWorkflow, newSheetKey, saveNumbers } from "./actions";

const TAP = "max-sm:min-h-11";
const PERIODS = [["day", "every day"], ["week", "every week"], ["month", "every month"], ["quarter", "every quarter"], ["year", "every year"]] as const;
const GRID = "grid gap-2 md:grid-cols-[minmax(12rem,1.4fr)_minmax(8rem,1fr)_minmax(8rem,1fr)_minmax(8rem,1fr)] md:items-center";

type Line = { key: string; id: string; name: string; period: string; on: boolean; cell: string; dates: string; values: string };
type Run = (work: () => Promise<unknown>, done?: (result: unknown) => void) => void;

function useRun() {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run: Run = (work, done) =>
    start(async () => {
      setError(null);
      const r = await work();
      if (r && typeof r === "object" && "error" in r) setError(String(r.error));
      else done?.(r);
    });
  return { busy, error, run };
}

function Problem({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Alert variant="destructive" role="alert">
      <AlertDescription>
        {error} {/plan|room/i.test(error) && <Link href="/settings/plan" className="underline">See plans</Link>}
      </AlertDescription>
    </Alert>
  );
}

function CopyButton({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button type="button" variant={primary ? "default" : "outline"} className={TAP} onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}>
      {copied ? "Copied" : label}
    </Button>
  );
}

const linesOf = (state: SheetConnectState): Line[] => {
  // Before the first save the Starter Kit's numbers are ticked, as far as there is room.
  let room = state.room?.left ?? Infinity;
  const first = !state.connected;
  return state.numbers.map((n) => {
    const on = n.sending || (first && (n.id.startsWith("m:") || room-- > 0));
    return { key: n.id, id: n.id, name: n.name, period: "month", on, cell: n.cells.cell ?? "", dates: n.cells.dates ?? "", values: n.cells.values ?? "" };
  });
};

function Numbers({ tool, workspaceId, state, onSaved }: { tool: SheetTool; workspaceId: string; state: SheetConnectState; onSaved: () => void }) {
  const { busy, error, run } = useRun();
  const [lines, setLines] = useState(() => linesOf(state));
  const [changed, setChanged] = useState(false);
  const [added, setAdded] = useState(0);
  const set = (key: string, patch: Partial<Line>) => {
    setChanged(true);
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };
  const add = () => {
    setAdded((n) => n + 1);
    setLines((all) => [...all, { key: `new-${added}`, id: "new", name: "", period: "month", on: true, cell: "", dates: "", values: "" }]);
  };
  const ticked = lines.filter((l) => l.on);
  const send = () =>
    run(
      () =>
        saveNumbers(workspaceId, tool, state.kit?.install ?? null, ticked.map((l) => ({
          id: l.id,
          ...(l.id === "new" ? { name: l.name, period: l.period } : {}),
          cells: { ...(l.cell.trim() ? { cell: l.cell } : {}), ...(l.dates.trim() ? { dates: l.dates } : {}), ...(l.values.trim() ? { values: l.values } : {}) },
        }))),
      onSaved,
    );
  const place = (l: Line, field: "cell" | "dates" | "values", label: string, example: string) => (
    <label className="flex min-w-0 flex-col gap-1 text-sm">
      <span className="md:sr-only">{label}</span>
      <Input value={l[field]} onChange={(e) => set(l.key, { [field]: e.target.value })} placeholder={example} disabled={!l.on} aria-label={`${label} for ${l.name || "the new number"}`} className={`font-mono text-base ${TAP}`} maxLength={200} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
    </label>
  );

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle><h2>1. Where does each number stand?</h2></CardTitle>
        <Button type="button" variant="outline" className={TAP} onClick={add}>+ Add a number</Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {state.kit ? `From ${state.kit.name}: untick any, or add your own. ` : "Add the numbers your sheet holds. "}Give one cell for today’s number, or dates and values for history. Write a place with its tab, as Summary!F17.
        </p>
        {!!lines.length && (
          <div className={`${GRID} hidden text-xs font-medium uppercase text-muted-foreground md:grid`} aria-hidden>
            <span>Number</span><span>One cell</span><span>Or: dates</span><span>And values</span>
          </div>
        )}
        {lines.map((l) => (
          <div key={l.key} className={`${GRID} border-t pt-3 md:border-t-0 md:pt-0`}>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <label className="flex min-h-11 min-w-0 items-center gap-3 text-sm md:min-h-8">
                <Checkbox checked={l.on} onCheckedChange={(on) => set(l.key, { on: on === true })} aria-label={l.name || "The new number"} />
                {l.id !== "new" && <span className="break-words">{l.name}</span>}
              </label>
              {l.id === "new" && (
                <>
                  <Input value={l.name} onChange={(e) => set(l.key, { name: e.target.value })} placeholder="Name of the number" aria-label="Name of the number" className={`min-w-0 flex-1 text-base ${TAP}`} maxLength={200} />
                  <NativeSelect value={l.period} onChange={(e) => set(l.key, { period: e.target.value })} aria-label="How often" className={TAP}>
                    {PERIODS.map(([value, words]) => <NativeSelectOption key={value} value={value}>{words}</NativeSelectOption>)}
                  </NativeSelect>
                </>
              )}
            </div>
            {place(l, "cell", "One cell", "Summary!F17")}
            {place(l, "dates", "Or: dates", "Plan!B3:M3")}
            {place(l, "values", "And values", "Plan!B7:M7")}
          </div>
        ))}
        <Problem error={error} />
        <div>
          <Button type="button" className={TAP} disabled={busy || !ticked.length || (!!state.connected && !changed)} onClick={send}>
            {state.connected ? "Save changes" : "Save and go on"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Google({ workspaceId, script }: { workspaceId: string; script: string | null }) {
  const { busy, error, run } = useRun();
  const [secret, setSecret] = useState<string | null>(null);
  if (!script) return <p className="text-sm">This Ziffr needs an https address before the script can be written. Ask your Installation Admin.</p>;
  return (
    <>
      <h3 className="font-medium">Copy the script</h3>
      <p className="text-sm">In your sheet: Extensions, then Apps Script. Replace what is there and save. Your cells are already in it.</p>
      <div><CopyButton key={script} text={script} label="Copy script" primary /></div>
      <details className="text-sm">
        <summary className={`cursor-pointer ${TAP} max-sm:flex max-sm:items-center`}>Read the script</summary>
        <pre tabIndex={0} className="mt-2 max-h-72 overflow-auto rounded-[var(--radius-control)] bg-muted p-2 text-xs">{script}</pre>
      </details>
      <h3 className="mt-2 font-medium">Add your key</h3>
      <p className="text-sm">In Apps Script: Project Settings, Script properties. Name and value:</p>
      <div className="flex flex-wrap gap-2">
        <CopyButton text="ZIFFR_FEED_KEY" label="Copy name" />
        {secret ? <CopyButton text={secret} label="Copy key" /> : <Button type="button" variant="outline" className={TAP} disabled={busy} onClick={() => run(() => newSheetKey(workspaceId), (r) => setSecret((r as { secret: string }).secret))}>Create key</Button>}
      </div>
      {secret && <Input readOnly value={secret} aria-label="Feed Key" className={`font-mono text-base ${TAP}`} onFocus={(e) => e.target.select()} />}
      {secret && <p className="text-sm text-muted-foreground">The key is shown only once.</p>}
      <Problem error={error} />
      <h3 className="mt-2 font-medium">Run it once</h3>
      <p className="text-sm">Choose “setUp” and press Run. Google asks you to allow it. It sends your numbers and then runs every day.</p>
      <p className="text-sm text-muted-foreground">The script adds a tab named Ziffr that lists your cells. A cell that moved later is changed there. A number added later: copy the script again and run “setUp” once more.</p>
    </>
  );
}

type Made = { fileName: string; workflow: string; key?: { secret: string; expiresOn: string } | null; next: TemplateSteps; automationUrl: string | null; metrics: { id: number }[]; feed: { id: string } };

function Excel({ workspaceId }: { workspaceId: string }) {
  const { busy, error, run } = useRun();
  const [made, setMade] = useState<Made | null>(null);
  const download = () =>
    run(() => downloadExcelWorkflow(workspaceId), (r) => {
      const file = r as Made;
      setMade(file);
      save(file.fileName, file.workflow, "application/json");
    });
  return (
    <>
      <h3 className="font-medium">Download your n8n workflow</h3>
      <p className="text-sm">Your cells, this Ziffr’s address and a new Feed Key are already in it. Keep the file to yourself: whoever has it can send these numbers. Ziffr never sees your Microsoft login.</p>
      <div>
        {made ? (
          <Button type="button" variant="outline" className={TAP} onClick={() => save(made.fileName, made.workflow, "application/json")}>Download the workflow again</Button>
        ) : (
          <Button type="button" className={TAP} disabled={busy} onClick={download}>Download workflow</Button>
        )}
      </div>
      <Problem error={error} />
      <h3 className="mt-2 font-medium">Set it up in n8n</h3>
      {made ? (
        <>
          {made.automationUrl && <div><a href={made.automationUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", className: TAP })}>Open n8n</a></div>}
          {made.key && <p className="text-sm text-muted-foreground">The Feed Key in the file works until {made.key.expiresOn}.</p>}
          <TemplateNextSteps next={made.next} mail={{ tool: "n8n", template: "excel", metrics: made.metrics.map((m) => m.id), feedId: made.feed.id, keyInFile: !!made.key }} />
        </>
      ) : (
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Import the file in n8n.</li>
          <li>Sign in to Microsoft in the Excel step and pick your workbook.</li>
          <li>Run it once, then switch it on. It then runs by itself.</li>
        </ol>
      )}
    </>
  );
}

/** The page's two steps and the waiting line. */
export function ConnectSheet({ tool, workspaceId, state }: { tool: SheetTool; workspaceId: string; state: SheetConnectState }) {
  const router = useRouter();
  const [version, setVersion] = useState(0);
  const { connected } = state;
  const waiting = !!connected && !connected.arrived;
  // The lines start over once a save has come back from the server: new numbers then have their ids.
  const signature = `${version}:${state.numbers.map((n) => `${n.id}/${n.sending}`).join()}`;

  useEffect(() => {
    if (!waiting) return;
    const every = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(every);
  }, [waiting, router]);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Numbers key={signature} tool={tool} workspaceId={workspaceId} state={state} onSaved={() => { setVersion((v) => v + 1); router.refresh(); }} />
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle><h2>2. Connect your {tool === "google" ? "sheet" : "workbook"}</h2></CardTitle>
          {!connected && <Badge variant="secondary">after step 1</Badge>}
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {!connected ? <p className="text-sm text-muted-foreground">Save your numbers first.</p> : tool === "google" ? <Google workspaceId={workspaceId} script={connected.script} /> : <Excel workspaceId={workspaceId} />}
        </CardContent>
      </Card>
      {connected && (
        <p role="status" className="text-sm">
          {connected.arrived ? <>The first numbers have arrived. <Link href="/dashboards" className="underline">See your dashboards</Link></>
            : connected.refused ? <>The last send was refused. <Link href="/connectors/coming-in/feeds" className="underline">See what Ziffr answered</Link></>
            : "Waiting for the first numbers. This page changes when they arrive."}
        </p>
      )}
    </div>
  );
}
