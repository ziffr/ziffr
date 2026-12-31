// "Connect your Excel workbook" and "Connect your Google Sheet" (spec 0145; GLOSSARY: Metric, Feed Key, Automation
// Template): tick the numbers, paste the file's link, download the workflow, follow the steps in n8n. The server checks
// the numbers, the link and every permission; this only shows them.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import type { SheetConnectState, SheetTool } from "@ziffr/core/sheet-connect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { save } from "@/lib/save-file";
import { downloadWorkflow } from "./actions";

const TAP = "max-sm:min-h-11";
const FEEDS = "/connectors/coming-in/feeds";

// The words that differ between the two spreadsheets. The box names are those in the downloaded file.
const WORDS = {
  excel: { account: "Microsoft", who: "your Microsoft work account", box: "Read my Excel file", button: "Connect to Microsoft Excel", json: "ziffr-excel.json", link: "Paste your file’s link. In Excel or Teams press “Copy link”.", example: "https://contoso.sharepoint.com/:x:/s/..." },
  google: { account: "Google", who: "your Google account", box: "Read my Google Sheet", button: "Connect to Google Sheets", json: "ziffr-google-sheet.json", link: "Paste your sheet’s link from the address bar.", example: "https://docs.google.com/spreadsheets/d/..." },
} as const;

// A SharePoint or Teams file needs the sign-in that may read sites; the download says which one the file asks for.
const SHAREPOINT_SCOPE = "openid offline_access Files.ReadWrite Sites.Read.All";
const sharepoint = (link: string) => /(\.sharepoint\.com|teams\.(microsoft\.com|cloud\.microsoft))[/:]/i.test(link);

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
export function ConnectSheet({ tool, workspaceId, feedId, state, automationUrl, onRefresh }: { tool: SheetTool; workspaceId: string; feedId?: string; state: SheetConnectState; automationUrl: string | null; /** Where the state was not rendered by the page: how to read it again. */ onRefresh?: () => unknown }) {
  const router = useRouter();
  const words = WORDS[tool];
  const { connected } = state;
  const [ticked, setTicked] = useState(() => new Set(state.numbers.filter((n) => n.ticked).map((n) => n.id)));
  const [link, setLink] = useState("");
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ fileName: string; workflow: string; keyExpiresOn: string | null } | null>(null);
  const waiting = !!connected && !connected.arrived;
  const teams = tool === "excel" && sharepoint(link);

  useEffect(() => {
    if (!waiting) return;
    const every = setInterval(() => void (onRefresh ? onRefresh() : router.refresh()), 15_000);
    return () => clearInterval(every);
  }, [waiting, router, onRefresh]);

  const tick = (id: number, on: boolean) => {
    setMade(null);
    setTicked((all) => {
      const next = new Set(all);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const download = () =>
    start(async () => {
      setError(null);
      const r = await downloadWorkflow(workspaceId, tool, [...ticked], link, feedId);
      if ("error" in r) return setError(String(r.error));
      setMade(r);
      save(r.fileName, r.workflow, "application/json");
      if (onRefresh) onRefresh(); else router.refresh();
    });
  const ready = !!ticked.size && !!link.trim();

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Card>
        <CardHeader><CardTitle><h2>In your file: a tab named Ziffr</h2></CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm">The workflow reads only this tab. Give it the columns Name, Period and Value, one line per number, for example Revenue, Dec 2026, 52,300. Names down the first column with months across work too. Put formulas in the cells so they stay up to date.</p>
          {state.numbers.length ? (
            <fieldset className="flex flex-col gap-1 text-sm">
              <legend className="mb-1 font-medium">Which numbers does it send?</legend>
              <ul className="flex max-h-72 flex-col overflow-y-auto">
                {state.numbers.map((n) => (
                  <li key={n.id}>
                    <label className="flex min-h-11 min-w-0 items-center gap-2 sm:min-h-8">
                      <NativeCheckbox checked={ticked.has(n.id)} onChange={(e) => tick(n.id, e.target.checked)} />
                      <span className="min-w-0 break-words">{n.name}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground">Write each name in the tab exactly as here. A name Ziffr does not know is listed in n8n and not sent.</p>
            </fieldset>
          ) : (
            <p className="text-sm">Ziffr has no numbers yet. <Link href="/paste-values" className="underline">Bring them in once</Link>, then come back.</p>
          )}
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Where is the file?</span>
            <span className="text-muted-foreground">{words.link}</span>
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
              <p>It is saved in your Downloads folder as {words.json}. Keep it to yourself: it contains your Ziffr key, which can send these numbers. Downloading again ends the key of your earlier file: an older workflow stops until you import the new file. To cancel a key, open <Link href={connected || feedId ? `${FEEDS}?feed=${encodeURIComponent(connected?.feedId ?? feedId!)}` : FEEDS} className="underline">this Feed in Ziffr</Link> and revoke it.</p>
              <Button type="button" className={TAP} disabled={busy || !ready} onClick={download}>{busy ? "Making your file..." : "Download my workflow"}</Button>
              {!ready && <p className="text-muted-foreground">First tick your numbers and paste the link above.</p>}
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
              <p>Double-click the box <strong>{words.box}</strong>. {teams ? "Press Connect to Microsoft. A sign-in window opens." : `Press ${words.button} and sign in with ${words.who}, or pick the sign-in your IT set up.`}{teams ? "" : " Close the box with the X."}</p>
              {teams && (
                <>
                  <p>A file in Teams or SharePoint needs one more line. Put this into the field Scope:</p>
                  <code className="max-w-full rounded-[var(--radius-control)] border px-2 py-1 break-all">{SHAREPOINT_SCOPE}</code>
                  <p>IT gives you the Client ID and Client Secret the window asks for, and may have to approve this once. Then press Save and sign in with your Microsoft work account. Close the box with the X.</p>
                </>
              )}
              {!teams && <p>If it asks for a Client ID, that part is for your IT.</p>}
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
