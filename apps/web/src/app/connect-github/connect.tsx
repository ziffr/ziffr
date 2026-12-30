// "Connect your GitHub repository" (spec 0144; GLOSSARY: Workspace, Metric, Feed): paste the address, add one file on
// GitHub, and the page fills itself. Written for a beginner. The server enforces the Workspace Limit and every
// permission; this only shows them.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import type { GithubConnectState } from "@ziffr/core/github-connect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { connect, makeNumbers, prepare, useBranch as saveBranch } from "./actions";

const TAP = "max-sm:min-h-11";
const BIG = "h-auto min-h-11 whitespace-normal py-3 text-base";
const QUIET = "inline-flex min-h-11 items-center self-start text-sm underline";

/** Whether Ziffr runs as the installed app. A window it opens stays inside the app, with cookies of its own, so GitHub
 * there is not signed in and shows a private repository as 404. iOS says so in its own property. */
const installed = () => window.matchMedia("(display-mode: standalone)").matches || !!(navigator as Navigator & { standalone?: boolean }).standalone;
const unchanging = () => () => {};

function Step({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className={`flex items-center gap-1 ${done ? "" : "text-muted-foreground"}`}>
      <span aria-hidden>{done ? "✓" : "○"}</span>
      {children}
      <span className="sr-only">{done ? ": done" : ": not yet"}</span>
    </li>
  );
}

/** The page: the question, then the two presses, then the numbers. */
export function ConnectGithub({ workspaceId, state }: { workspaceId: string; state: GithubConnectState }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const { repository, links, ran, arrived, tiles, room } = state;
  const inApp = useSyncExternalStore(unchanging, installed, () => false);
  const full = !!room && room.left !== null && ticked.length >= room.left;
  const waiting = !!links && !arrived;

  useEffect(() => {
    if (!waiting) return;
    const every = setInterval(() => router.refresh(), 10_000);
    return () => clearInterval(every);
  }, [waiting, router]);

  const run = (work: () => Promise<unknown>, after?: (answer: unknown) => void) =>
    start(async () => {
      setError(null);
      const r = await work();
      const failed = !!r && typeof r === "object" && "error" in r;
      if (failed) setError(String(r.error));
      after?.(failed ? null : r);
    });

  // The tab is opened by the press itself, before the answer is there: a browser blocks one opened later. The installed
  // app opens none: the next screen has a link, which the device's own browser opens.
  const add = (useCurrent: boolean) => {
    const own = installed();
    const tab = own ? null : window.open("", "_blank");
    if (tab) tab.opener = null;
    run(() => connect(workspaceId, address, useCurrent), (r) => {
      const url = r && typeof r === "object" && "open" in r ? r.open : null;
      if (typeof url === "string") tab?.location.replace(url);
      else tab?.close();
      // Also leaves "?new=1", which would keep the question up instead of the link.
      if (own && r !== null) router.replace("/connect-github");
    });
  };

  const problem = error && (
    <Alert variant="destructive" role="alert">
      <AlertDescription>
        {error} {/plan|room/i.test(error) && <Link href="/settings/plan" className="underline">See plans</Link>}
      </AlertDescription>
    </Alert>
  );

  if (!repository) {
    return (
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle><h2>Which repository?</h2></CardTitle>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); add(false); }}>
            <label className="flex flex-col gap-2 text-sm text-muted-foreground">
              Copy the address from your browser.
              <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="https://github.com/you/webshop" className={`text-base text-foreground ${TAP}`} required maxLength={300} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            </label>
            {problem}
            <Button type="submit" className={BIG} disabled={busy}>{busy ? "Getting your file ready…" : inApp ? "Get your file ready" : "1 · Add the file on GitHub"}</Button>
            <p className="text-sm text-muted-foreground">{inApp ? "Next, you press a link to open GitHub." : "GitHub opens with the file already written. Come back here afterwards."}</p>
            {error && <Button type="button" variant="outline" className={BIG} disabled={busy} onClick={() => add(true)}>Use the Workspace I am in instead</Button>}
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex w-full max-w-lg min-w-0 flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle><h2 className="break-words">{repository}</h2></CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {problem}
          {!links ? (
            <>
              <p className="text-sm">{state.stopped ? "Sending was switched off for this repository. Ziffr takes no numbers from it until you allow it again." : "Setting up is not finished."}</p>
              <Button type="button" className={BIG} disabled={busy} onClick={() => run(() => prepare(workspaceId))}>{state.stopped ? "Allow it to send again" : "Finish setting up"}</Button>
            </>
          ) : (
            <>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" role="status">
                <Step done={ran || arrived}>File added</Step>
                <Step done={ran || arrived}>First run</Step>
                <Step done={arrived}>Numbers arrived</Step>
              </ul>

              {!ran && !arrived && (
                <>
                  <a href={links.add} target="_blank" rel="noreferrer" onClick={() => run(() => saveBranch(workspaceId, "main"))} className={buttonVariants({ className: BIG })}>1 · Add the file on GitHub</a>
                  <p className="text-sm text-muted-foreground">If GitHub shows “404”, sign in to GitHub with the account that can see the repository, or open Ziffr in your browser for this step.</p>
                  <p className="text-sm">On GitHub, press the green button <strong>2 · Commit changes…</strong> at the top right. GitHub asks once more: press <strong>Commit changes</strong>. There is nothing to type or change.</p>
                  <a href={links.addOnMaster} target="_blank" rel="noreferrer" onClick={() => run(() => saveBranch(workspaceId, "master"))} className={QUIET}>My branch is called master</a>
                </>
              )}
              {ran && !arrived && (
                <>
                  <p className="text-sm">Your repository is sending. The first numbers take a few minutes, and your dashboard is empty until then. This page changes by itself.</p>
                  <a href={`https://github.com/${repository}/actions`} target="_blank" rel="noreferrer" className={QUIET}>Nothing after ten minutes? See what GitHub says</a>
                </>
              )}
              {!ran && !arrived && <p className="text-sm">After you have added the file, the first numbers take a few minutes. Your dashboard is empty until then. Stay here: this page changes by itself.</p>}

              {!ran && arrived && (
                <Button type="button" variant="link" className="h-auto min-h-11 self-start px-0 underline" disabled={busy} onClick={() => run(() => saveBranch(workspaceId, "master"))}>My branch is called master</Button>
              )}

              {arrived && (
                <>
                  <ul className="grid grid-cols-2 gap-2">
                    {tiles.map((t) => (
                      <li key={t.name} className="min-w-0 rounded-lg border p-3">
                        <span className="block text-sm">{t.name}</span>
                        <span className="block text-2xl font-semibold break-words tabular-nums">{t.value}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-sm text-muted-foreground">Sent every day by your repository.</p>
                  <Link href="/dashboards" className={buttonVariants({ className: BIG })}>See your dashboard</Link>
                </>
              )}
              <Button type="button" variant="outline" className={BIG} aria-expanded={choosing} onClick={() => setChoosing((c) => !c)}>Choose other numbers</Button>
            </>
          )}
        </CardContent>
      </Card>

      {choosing && links && (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">Ticked numbers are already there. Tick more to add them. They arrive with the next daily run.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {state.groups.map((g) => (
                <fieldset key={g.title} className="flex min-w-0 flex-col">
                  <legend className="mb-1 font-medium">{g.title}</legend>
                  {g.numbers.map((n) => (
                    <label key={n.key} className="flex min-h-11 items-center gap-3 text-sm sm:min-h-8">
                      <Checkbox checked={n.made || ticked.includes(n.key)} disabled={n.made || busy || (full && !ticked.includes(n.key))} onCheckedChange={(on) => setTicked((t) => (on ? [...t, n.key] : t.filter((k) => k !== n.key)))} />
                      {n.name}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            {full && <p className="text-sm">There is no room for more. <Link href="/settings/plan" className="underline">See plans</Link></p>}
            <Button type="button" className={BIG} disabled={busy || !ticked.length} onClick={() => run(() => makeNumbers(workspaceId, ticked), (r) => { if (r !== null) setTicked([]); })}>Add these numbers</Button>
          </CardContent>
        </Card>
      )}

      <Link href="/connect-github?new=1" className={QUIET}>Connect another repository</Link>
    </div>
  );
}
