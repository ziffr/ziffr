// "Connect your Excel workbook" and "Connect your Google Sheet" (spec 0145; GLOSSARY: Metric, Feed Key, Automation
// Template): click the numbers, paste the file's link, download the workflow, follow the steps in n8n. The server checks
// every cell address, the link, the Workspace's room and every permission; this only shows them.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import type { SheetConnectState, SheetTool } from "@ziffr/core/sheet-connect";
import { CellPicker } from "@/components/cell-picker";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Pick, Place } from "@/lib/cell-pick";
import { save } from "@/lib/save-file";
import { downloadWorkflow } from "./actions";

const TAP = "max-sm:min-h-11";
const PERIODS = [["day", "every day"], ["week", "every week"], ["month", "every month"], ["quarter", "every quarter"], ["year", "every year"]] as const;
const FEEDS = "/connectors/coming-in/feeds";

// The words that differ between the two spreadsheets. The box names are those in the downloaded file.
const WORDS = {
  excel: { account: "Microsoft", who: "your Microsoft work account", box: "Read my Excel file", button: "Microsoft Excel", json: "ziffr-excel.json", copy: "Drop a copy of your workbook. It stays on your computer.", link: "Paste its link from Excel, OneDrive or SharePoint", example: "https://contoso.sharepoint.com/:x:/s/..." },
  google: { account: "Google", who: "your Google account", box: "Read my Google Sheet", button: "Google Sheets", json: "ziffr-google-sheet.json", copy: "In Google Sheets choose File, Download, Microsoft Excel (.xlsx). Drop that copy here. It stays on your computer.", link: "Paste your sheet’s link from the address bar", example: "https://docs.google.com/spreadsheets/d/..." },
} as const;

type Line = { key: string; id: string; name: string; period: string; place: Place; history: Pick["history"]; cell: string };

const linesOf = (state: SheetConnectState): Line[] =>
  state.numbers.filter((n) => n.sending).map((n) => ({ key: n.id, id: n.id, name: n.name, period: "month", place: n.cells, history: null, cell: n.cells.cell ?? "" }));

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function Numbers({ lines, offered, onChange }: { lines: Line[]; offered: SheetConnectState["numbers"]; onChange: (lines: Line[]) => void }) {
  const set = (key: string, patch: Partial<Line>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  if (!lines.length) return null;
  return (
    <ul className="flex flex-col gap-3" aria-label="Your numbers">
      {lines.map((l) => (
        <li key={l.key} className="flex min-w-0 flex-col gap-2 border-t pt-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {l.id === "new" ? (
              <>
                <Input value={l.name} onChange={(e) => set(l.key, { name: e.target.value })} aria-label="Name of the number" className={`min-w-0 flex-1 text-base ${TAP}`} maxLength={80} />
                <NativeSelect value={l.period} onChange={(e) => set(l.key, { period: e.target.value })} aria-label={`How often ${l.name} comes`} className={TAP}>
                  {PERIODS.map(([value, words]) => <NativeSelectOption key={value} value={value}>{words}</NativeSelectOption>)}
                </NativeSelect>
              </>
            ) : (
              <span className="min-w-0 flex-1 font-medium break-words">{l.name}</span>
            )}
            <Button type="button" variant="outline" className={TAP} aria-label={`Remove ${l.name}`} onClick={() => onChange(lines.filter((x) => x.key !== l.key))}>Remove</Button>
          </div>
          {!!offered.length && (
            <label className="flex flex-wrap items-center gap-2 text-sm">
              <span>Is it one of these?</span>
              <NativeSelect
                value={l.id}
                className={TAP}
                onChange={(e) => {
                  const n = offered.find((o) => o.id === e.target.value);
                  set(l.key, n ? { id: n.id, name: n.name } : { id: "new" });
                }}
              >
                <NativeSelectOption value="new">No, a new number</NativeSelectOption>
                {offered.filter((o) => o.id === l.id || !lines.some((x) => x.id === o.id)).map((o) => <NativeSelectOption key={o.id} value={o.id}>{o.name}</NativeSelectOption>)}
              </NativeSelect>
            </label>
          )}
          {l.history && (
            <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
              <NativeCheckbox checked={!!l.place.values} onChange={(e) => set(l.key, { place: e.target.checked ? { dates: l.history!.dates, values: l.history!.values } : { cell: l.cell } })} />
              Send the whole row, with its history
            </label>
          )}
          <p className="text-sm text-muted-foreground break-all">{l.place.values ? `Row ${l.place.values}` : `Cell ${l.place.cell ?? ""}`}</p>
        </li>
      ))}
    </ul>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">{n}</span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <h3 className="font-medium">{title}</h3>
        {children}
      </div>
    </li>
  );
}

/** The page: the numbers, the link, the download, the steps in n8n and the waiting line. */
export function ConnectSheet({ tool, workspaceId, state, automationUrl }: { tool: SheetTool; workspaceId: string; state: SheetConnectState; automationUrl: string | null }) {
  const router = useRouter();
  const words = WORDS[tool];
  const { connected } = state;
  const [lines, setLines] = useState(() => linesOf(state));
  const [link, setLink] = useState("");
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ fileName: string; workflow: string; keyExpiresOn: string | null } | null>(null);
  const waiting = !!connected && !connected.arrived;

  useEffect(() => {
    if (!waiting) return;
    const every = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(every);
  }, [waiting, router]);

  // A second click on a picked cell takes it away again.
  const pick = (p: Pick) => {
    setMade(null);
    setLines((all) => {
      const had = all.find((l) => l.cell === p.cell || (p.history && l.place.values === p.history.values));
      if (had) return all.filter((l) => l !== had);
      const offer = state.numbers.find((n) => same(n.name, p.name) && !all.some((l) => l.id === n.id));
      const place: Place = p.history ? { dates: p.history.dates, values: p.history.values } : { cell: p.cell };
      return [...all, { key: p.cell, id: offer?.id ?? "new", name: offer?.name ?? p.name, period: p.history?.period ?? "month", place, history: p.history, cell: p.cell }];
    });
  };

  const download = () =>
    start(async () => {
      setError(null);
      const r = await downloadWorkflow(workspaceId, tool, state.kit?.install ?? null, lines.map((l) => ({ id: l.id, ...(l.id === "new" ? { name: l.name, period: l.period } : {}), cells: l.place })), link);
      if ("error" in r) return setError(String(r.error));
      setMade(r);
      save(r.fileName, r.workflow, "application/json");
      router.refresh();
    });

  // A new number has its id once the save has come back from the server.
  const saved = state.numbers.filter((n) => n.sending).map((n) => n.id).join();
  const [seen, setSeen] = useState(saved);
  if (saved !== seen) {
    setSeen(saved);
    setLines((all) => all.map((l) => {
      const now = l.id.startsWith("m:") ? undefined : state.numbers.find((n) => n.sending && same(n.name, l.name));
      return now ? { ...l, id: now.id } : l;
    }));
  }
  const ready = !!lines.length && !!link.trim();

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Card>
        <CardHeader><CardTitle><h2>In Ziffr: click your numbers</h2></CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">{words.copy}{state.kit ? ` ${state.kit.name} is waiting for its numbers.` : ""}</p>
          <CellPicker picked={lines.map((l) => l.place)} onPick={pick} />
          <Numbers lines={lines} offered={state.numbers} onChange={(next) => { setMade(null); setLines(next); }} />
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Where is the real file?</span>
            <span className="text-muted-foreground">{words.link}. n8n reads the numbers from there.</span>
            <Input value={link} onChange={(e) => { setMade(null); setLink(e.target.value); }} type="url" inputMode="url" placeholder={words.example} className={`text-base ${TAP}`} maxLength={900} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </label>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle><h2>Send them with n8n</h2></CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm">n8n is a separate tool that fetches your numbers every day. You need it: n8n Cloud, or your company’s n8n, where IT sets up the {words.account} sign-in once. Ziffr never sees your {words.account} password.</p>
          <ol className="flex flex-col gap-4 text-sm">
            <Step n={1} title="Download your workflow">
              <p>It is saved in your Downloads folder as {words.json}. Keep it to yourself: it contains your Ziffr key, which can send these numbers. To cancel the key, open <Link href={connected ? `${FEEDS}?feed=${encodeURIComponent(connected.feedId)}` : FEEDS} className="underline">this Feed in Ziffr</Link> and revoke it.</p>
              <Button type="button" className={TAP} disabled={busy || !ready} onClick={download}>{busy ? "Making your file..." : "Download my workflow"}</Button>
              {!ready && <p className="text-muted-foreground">First click your numbers and paste the link above.</p>}
              {error && (
                <Alert variant="destructive" role="alert">
                  <AlertDescription>{error} {/plan|room/i.test(error) && <Link href="/settings/plan" className="underline">See plans</Link>}</AlertDescription>
                </Alert>
              )}
              {made && (
                <p role="status">
                  Saved as {made.fileName}{made.keyExpiresOn ? `. Its key works until ${made.keyExpiresOn}` : ""}. <Button type="button" variant="link" className={`h-auto p-0 underline ${TAP}`} onClick={() => save(made.fileName, made.workflow, "application/json")}>Save it again</Button>
                </p>
              )}
            </Step>
            <Step n={2} title="Open n8n and start a new workflow">
              <p>Press Create workflow (on a brand new n8n: Build a workflow). You see an empty page.</p>
              {automationUrl && <a href={automationUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", className: TAP })}>Open n8n</a>}
            </Step>
            <Step n={3} title="Bring the file in">
              <p>At the top, next to the workflow’s name, press ···, then Import JSON. Choose {words.json}. If n8n asks about AI tools, press Skip. Boxes joined by lines appear.</p>
            </Step>
            <Step n={4} title={`Sign in to ${words.account}`}>
              <p>Double-click the box <strong>{words.box}</strong>. Press Connect to {words.button} and sign in with {words.who}, or pick the sign-in your IT set up. If it asks for a Client ID, that part is for your IT. Close the box with the X.</p>
            </Step>
            <Step n={5} title="Try it">
              <p>At the bottom, press the black Execute button (on some versions: Execute workflow). Every box that ran gets a green tick.</p>
            </Step>
            <Step n={6} title="Switch it on">
              <p>Top right, press Publish, and Publish again in the small window (older versions: the Active switch). n8n then sends your numbers every day.</p>
            </Step>
          </ol>
          <div role="status" className="border-t pt-4 text-sm">
            {connected?.arrived ? (
              <div className="flex flex-col gap-2">
                <p className="font-medium">First numbers arrived</p>
                <ul className="grid gap-2 sm:grid-cols-3">
                  {connected.values.map((v) => (
                    <li key={v.id} className="rounded-[var(--radius-control)] border p-3">
                      <span className="block break-words text-muted-foreground">{v.name}</span>
                      <span className="text-xl font-semibold tabular-nums">{v.value.toLocaleString("en-US")}</span>
                    </li>
                  ))}
                </ul>
                <p>Sent every day by n8n. <Link href="/dashboards" className="underline">See your dashboards</Link></p>
              </div>
            ) : connected?.refused ? (
              <p>The last send was refused. <Link href={`${FEEDS}?feed=${encodeURIComponent(connected.feedId)}`} className="underline">See what Ziffr answered</Link></p>
            ) : connected ? (
              <p>Waiting for your first numbers. This page changes by itself when they arrive.</p>
            ) : (
              <p className="text-muted-foreground">Your first numbers show here once n8n has sent them.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
