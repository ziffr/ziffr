"use client";
// Microsoft Teams on the Connectors page (spec 0076, tickets #1508, #1509, #2170; GLOSSARY: Connector). Owners and
// Admins set Teams up for the Workspace: download the app file, then one button opens Teams with the one-time `connect`
// message typed; they can also disconnect. Every member links or forgets their own account only. The page asks again by
// itself while a code waits. It gets who connected and when and the viewer's own linked account, never anyone else's,
// the organisation's id, a Teams id or the bot's secret.
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, UsersRound } from "lucide-react";
import type { TeamsConnectionView } from "@ziffr/core/teams-connection";
import type { MyTeamsLink } from "@ziffr/core/teams-people";
import { formatDate } from "@ziffr/core/format";
import { shown, unwrap } from "@/lib/action-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";
import { disconnectTeams, teamsConnectCode, teamsLinkCode, teamsOptBackIn, unlinkTeams } from "@/app/connector-actions";

type Kind = "connect" | "link";
/** A code that is waiting to be sent; `since` is what the page showed when it was made. */
type Waiting = { kind: Kind; code: string; minutes: number; open: string; since: string | null; until: number };

/** Connecting the organisation (`connection`, for Owners and Admins), the viewer's own link (`link`, once one is
 * connected) and, when they `stopped` these messages, turning them on again. */
export function TeamsPanel({ connection, link, stopped }: { connection: TeamsConnectionView | null; link: MyTeamsLink | null; stopped: boolean }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const router = useRouter();
  const [made, setMade] = useState<Waiting | null>(null);
  const [expired, setExpired] = useState(false);
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  const connected = connection?.connection;
  const now: Record<Kind, string | null> = { connect: connected?.connectedAt ?? null, link: link?.linkedAt ?? null };
  const waiting = made && now[made.kind] === made.since ? made : null;

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      if (Date.now() > waiting.until) setExpired(true);
      else router.refresh();
    }, 3000);
    return () => clearInterval(timer);
  }, [waiting, router]);

  // The tab is opened with the click, before the code is made: a browser blocks one opened later.
  const open = (kind: Kind) => {
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    run(async () => {
      try {
        const code = unwrap(await (kind === "connect" ? teamsConnectCode() : teamsLinkCode()));
        setExpired(false);
        setMade({ ...code, kind, since: now[kind], until: Date.now() + code.minutes * 60_000 });
        if (tab) tab.location.href = code.open;
      } catch (err) {
        tab?.close();
        throw err;
      }
    });
  };

  const send = (kind: Kind, label: string, variant: "default" | "outline" = "default") => {
    if (waiting?.kind !== kind || expired) {
      return <Button variant={variant} className="max-sm:h-11" disabled={pending} onClick={() => open(kind)}>{label}</Button>;
    }
    const message = `${kind} ${waiting.code}`;
    return (
      <div className="w-full">
        <a href={waiting.open} target="_blank" rel="noreferrer" className={buttonVariants({ variant, className: "max-sm:h-11" })}>Open Teams and send</a>
        <p role="status" className="mt-2 text-muted-foreground">Waiting for your message. This page updates by itself.</p>
        <details className="mt-1">
          <summary className="cursor-pointer py-2 text-muted-foreground underline max-sm:py-3">Teams didn’t open?</summary>
          <p>Within {waiting.minutes} minutes, send the Ziffr app in Teams this message{kind === "link" ? " from your own account" : ""}:</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="rounded bg-[var(--muted)] px-1.5 py-0.5 break-all select-all">{message}</code>
            <Button variant="outline" className="max-sm:h-11" onClick={() => { void navigator.clipboard?.writeText(message).then(() => toast.success("Copied"), () => toast.error("Not copied", { description: "Select it and copy by hand." })); }}><Copy aria-hidden /> Copy</Button>
          </div>
        </details>
      </div>
    );
  };

  const download = connection && (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <a href="/connectors/teams/app" download className={buttonVariants({ variant: "outline", className: "max-sm:h-11" })}>Download the app file</a>
      <span className="text-muted-foreground">Version {connection.appVersion}. Upload it again only when this number changes.</span>
    </div>
  );

  const upload = <p className="mt-1 text-muted-foreground">In Teams: Apps, Manage your apps, Upload an app. If Teams does not let you, your Teams administrator uploads it in the Teams admin center (Teams apps, then Manage apps) and installs it for the people concerned. It can take some minutes to appear.</p>;

  return (
    <section aria-labelledby="teams-h" className="stock mb-12 rounded-[var(--radius-card)] p-4 text-sm">
      {dialog}
      <h2 id="teams-h" className="flex flex-wrap items-center gap-2 text-[length:var(--text-lg)]">
        <UsersRound aria-hidden className="size-4" /> Microsoft Teams
        {(connected || link) && <span className="rounded-full border px-2 py-0.5 text-xs font-medium">Connected</span>}
      </h2>
      <p className="mt-2 text-muted-foreground">A preview. Requests for numbers and reminders can come to your private chat with the Ziffr app in Teams, and you answer them there.</p>

      {connection && !connected && (
        <div className="mt-4">
          <h3 className="font-medium">Set up Teams for your workspace</h3>
          <ol className="mt-3 list-decimal space-y-4 pl-5">
            <li>
              <span className="font-medium">Add Ziffr to Teams</span>
              {upload}
              {download}
            </li>
            <li>
              <span className="font-medium">Connect it</span>
              <p className="mt-1 mb-2 text-muted-foreground">Teams opens with the message ready. Just press send. Your own account is linked too if Teams knows you by the email address you sign in with.</p>
              {send("connect", "Open Teams and send")}
            </li>
          </ol>
        </div>
      )}

      {link && (
        <div className="mt-4 border-t pt-3">
          <h3 className="font-medium">Your Teams</h3>
          {link.linked ? (
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 break-words">
                {link.account ? <><span className="font-medium">{link.account.name}</span>{link.account.address ? ` (${link.account.address})` : ""}</> : "Your account is linked."}
                <span className="block text-muted-foreground">{link.linked === "code" ? "Linked with your code." : "Found by your email address."}</span>
              </p>
              <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => run(() => unlinkTeams(), "Teams forgot you here")}>Not me</Button>
            </div>
          ) : (
            <p className="mt-1 text-muted-foreground">Ziffr has not found you by your email address yet.</p>
          )}
          {stopped && <p className="mt-2">You stopped requests for numbers and reminders in Teams from this workspace.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {stopped && <Button className="max-sm:h-11" disabled={pending} onClick={() => run(() => teamsOptBackIn(), "Requests and reminders in Teams are on again")}>Turn them on again</Button>}
            {!link.linked && send("link", "Open Teams and send")}
            {link.linked === "email" && send("link", "Link my Teams account", "outline")}
          </div>
          <p className="mt-3 text-muted-foreground">Your colleagues with the same email address in Teams are found automatically.</p>
        </div>
      )}

      {connection && connected && (
        <details className="mt-4 border-t pt-1" open={waiting?.kind === "connect" || undefined}>
          <summary className="cursor-pointer py-3 font-medium">Teams setup for your workspace</summary>
          <p className="text-muted-foreground">
            A Teams organisation is connected{connected.connectedBy ? <> by <span className="font-medium text-foreground">{connected.connectedBy}</span></> : null} on <time dateTime={connected.connectedAt} suppressHydrationWarning>{formatDate(new Date(connected.connectedAt))}</time>.
          </p>
          {upload}
          {download}
          <div className="mt-3 flex flex-wrap gap-2">
            {send("connect", "Connect a different organisation", "outline")}
            <Button variant="ghost" className="max-sm:h-11" disabled={pending} onClick={async () => { if (await confirm({ title: "Disconnect Microsoft Teams?", description: "This Workspace forgets the organisation, and a code still waiting stops working. The app stays installed in Teams until your administrator removes it.", confirmLabel: "Disconnect Teams" })) run(() => disconnectTeams(), "Teams is disconnected"); }}>Disconnect Teams</Button>
          </div>
        </details>
      )}
    </section>
  );
}
