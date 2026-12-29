// The three steps of "Connect your GitHub repository" (spec 0144; GLOSSARY: Workspace, Metric, Feed Key). The server
// enforces the Workspace Limit and every permission; this only shows them.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { GithubConnectState } from "@ziffr/core/github-connect";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { connect, makeNumbers, newKey } from "./actions";

/** The numbers ticked before a person picks (the same list as the core's). */
const PRESELECTED = ["stars", "forks", "downloads", "commits", "active-contributors", "issues-open", "issues-closed", "prs-merged", "prs-merge-hours", "failed-run-share"];
/** The numbers that need the second GitHub token (the same list as the core's). */
const VISITORS = ["views", "unique-visitors", "clones", "unique-cloners", "top-referrers", "top-pages"];
const TAP = "max-sm:min-h-11";

function Step({ n, title, aside, children }: { n: number; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>
          <h2>{n}. {title}</h2>
        </CardTitle>
        {aside}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button type="button" variant="outline" className={TAP} onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}>
      {copied ? "Copied" : label}
    </Button>
  );
}

function Out({ href, primary, children }: { href: string; primary?: boolean; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={buttonVariants({ variant: primary ? "default" : "outline", className: TAP })}>
      {children}
    </a>
  );
}

/** The page's three steps. */
export function ConnectGithub({ workspaceId, state }: { workspaceId: string; state: GithubConnectState }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [repository, setRepository] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const numbers = state.groups.flatMap((g) => g.numbers);
  const made = numbers.filter((n) => n.made).length;
  const left = state.room?.left ?? null;
  const [ticked, setTicked] = useState<string[]>(() => (made ? [] : PRESELECTED.filter((k) => numbers.some((n) => n.key === k)).slice(0, left ?? numbers.length)));
  const full = left !== null && ticked.length >= left;
  const { connected, room } = state;
  const plan = room?.facts.planName ?? room?.label;
  const counter = room && room.limit !== null ? `${room.count + ticked.length} of ${room.limit} Metrics${plan ? ` on the ${plan} plan` : ""}` : `${made + ticked.length} chosen`;
  const visitorName = numbers.find((n) => n.made && VISITORS.includes(n.key))?.name;
  const waiting = !!connected && !connected.arrived;

  useEffect(() => {
    if (!waiting) return;
    const every = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(every);
  }, [waiting, router]);

  const run = (work: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      const r = await work();
      if (r && typeof r === "object" && "error" in r) setError(String(r.error));
      else if (r && typeof r === "object" && "secret" in r) setSecret(String(r.secret));
    });

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {connected?.notice && (
        <Alert>
          <AlertTitle>{connected.notice === "add" ? "Add your GitHub token" : "Renew your GitHub token"}</AlertTitle>
          <AlertDescription>The visitor numbers are not arriving. Follow “Let GitHub show your visitor numbers” in step 3. GitHub keeps them only 14 days, so days older than that are lost.</AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            {error} {/plan|room/i.test(error) && <Link href="/settings/plan" className="underline">See plans</Link>}
          </AlertDescription>
        </Alert>
      )}

      <Step n={1} title="Which repository?">
        {state.repository ? (
          <p className="break-words">
            <strong>{state.repository}</strong> has its own Workspace. <Link href="/connect-github?new=1" className="underline">Connect another repository</Link>
          </p>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); run(() => connect(workspaceId, repository, false)); }}>
            <label className="flex flex-col gap-1 text-sm">
              Repository, as owner/name
              <Input value={repository} onChange={(e) => setRepository(e.target.value)} placeholder="acme/webshop" className={`text-base ${TAP}`} required maxLength={300} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            </label>
            <p className="text-sm text-muted-foreground">We’ll create a Workspace named {repository.trim() || "owner/name"} for it. One Workspace per repository.</p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" className={TAP} disabled={busy}>Continue</Button>
              {error && <Button type="button" variant="outline" className={TAP} disabled={busy} onClick={() => run(() => connect(workspaceId, repository, true))}>Use the Workspace I am in instead</Button>}
            </div>
          </form>
        )}
      </Step>

      {state.repository && (
        <Step n={2} title="Which numbers?" aside={<Badge variant="secondary" aria-live="polite">{counter}</Badge>}>
          {!made && <p className="text-sm text-muted-foreground">We picked ten. Untick any and pick others.</p>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {state.groups.map((g) => (
            <fieldset key={g.title} className="flex min-w-0 flex-col">
              <legend className="mb-1 font-medium">{g.title}{g.title === "Visitors" && <span className="font-normal text-muted-foreground"> · needs one more GitHub token</span>}</legend>
              <div className="flex flex-col">
                {g.numbers.map((n) => (
                  <label key={n.key} className="flex min-h-11 items-center gap-3 text-sm sm:min-h-8">
                    <Checkbox
                      checked={n.made || ticked.includes(n.key)}
                      disabled={n.made || busy || (full && !ticked.includes(n.key))}
                      onCheckedChange={(on) => setTicked((t) => (on ? [...t, n.key] : t.filter((k) => k !== n.key)))}
                    />
                    {n.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          </div>
          {state.room && state.room.limit !== null && (
            <p className="text-sm text-muted-foreground">
              Want more Metrics? <Link href="/settings/plan" className="inline-flex items-center underline max-sm:min-h-11">See plans</Link>
            </p>
          )}
          <div>
            <Button type="button" className={TAP} disabled={busy || !ticked.length} onClick={() => run(async () => { const r = await makeNumbers(workspaceId, ticked); if (!r) setTicked([]); return r; })}>
              {made ? "Add these numbers" : "Create these numbers"}
            </Button>
          </div>
        </Step>
      )}

      {connected && (
        <Step n={3} title="Connect GitHub">
          <h3 className="font-medium">Feed Key</h3>
          <p className="text-sm">Add a repository secret with this name and the key as its value. The key is shown only once.</p>
          <div className="flex flex-wrap gap-2">
            <CopyButton text="ZIFFR_FEED_KEY" label="Copy name" />
            {secret ? <CopyButton text={secret} label="Copy key" /> : <Button type="button" variant="outline" className={TAP} disabled={busy} onClick={() => run(() => newKey(workspaceId))}>Create key</Button>}
            <Out href={connected.links.secret}>Open GitHub</Out>
          </div>
          {secret && <Input readOnly value={secret} aria-label="Feed Key" className={`font-mono text-base ${TAP}`} onFocus={(e) => e.target.select()} />}

          {connected.visitors && (
            <>
              <h3 className="mt-2 flex flex-wrap items-center gap-2 font-medium">Let GitHub show your visitor numbers {visitorName && <Badge variant="good">because you ticked {visitorName}</Badge>}</h3>
              <p className="text-sm">
                Views, visitors and clones need a GitHub token. On GitHub’s form, choose “Only select repositories” and pick {state.repository} by hand, then “Generate token”. The token lasts one year, can only read, stays in GitHub, and Ziffr never sees it. You need admin rights on the repository, and your organisation may have to approve it. Save it as a second repository secret. You can skip this: everything else still arrives.
              </p>
              <div className="flex flex-wrap gap-2">
                <Out href={connected.links.token}>Create the token</Out>
                <CopyButton text="ZIFFR_TRAFFIC_TOKEN" label="Copy name" />
                <Out href={connected.links.secret}>Open GitHub</Out>
              </div>
              <p className="text-sm text-muted-foreground">GitHub keeps visitor numbers only 14 days.</p>
            </>
          )}

          <h3 className="mt-2 font-medium">Workflow file</h3>
          {connected.links.file ? (
            <>
              <p className="text-sm">GitHub opens with everything filled in. Add the key first, then press “Commit changes”. That starts the first run, which sends the history GitHub still has. The first numbers arrive in a few minutes.</p>
              <div><Out href={connected.links.file} primary>Add file on GitHub</Out></div>
            </>
          ) : (
            <p className="text-sm">This Ziffr needs an https address before the file can be written. Ask your Installation Admin.</p>
          )}
        </Step>
      )}

      {connected && (
        <p role="status" className="text-sm">
          {connected.arrived ? <>The first numbers have arrived. <Link href="/dashboards" className="underline">See your dashboards</Link></> : "Waiting for the first numbers. This page changes when they arrive."}
        </p>
      )}
    </div>
  );
}
