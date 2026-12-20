"use client";
// Microsoft Teams on the Connections page (spec 0076, tickets #1508, #1509, #2170; GLOSSARY: Connection). Owners and
// Admins set Teams up for the Workspace: download the app file, then one button opens Teams with the one-time `connect`
// message typed; they can also disconnect. Every member links or forgets their own account only. The page asks again by
// itself while a code waits. It gets who connected and when and the viewer's own linked account, never anyone else's,
// the organisation's id, a Teams id or the bot's secret.
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import type { TeamsConnectionView } from "@ziffr/core/teams-connection";
import type { MyTeamsLink } from "@ziffr/core/teams-people";
import { formatDate } from "@ziffr/core/format";
import { shown, unwrap } from "@/lib/action-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";
import { disconnectTeams, teamsConnectCode, teamsLinkCode, teamsOptBackIn, unlinkTeams } from "@/app/connector-actions";
import { ChannelRow, QUIET, TAP, type ChannelHead } from "./channel-row";
import { SetupGuide } from "./channels";

type Kind = "connect" | "link";
/** A code that is waiting to be sent; `since` is what the page showed when it was made. */
type Waiting = { kind: Kind; code: string; minutes: number; open: string; since: string | null; until: number };

/** Connecting the organisation (`connection`, for Owners and Admins), the viewer's own link (`link`, once one is
 * connected) and, when they `stopped` these messages, turning them on again. */
export function TeamsPanel({ connection, link, stopped, head }: { connection: TeamsConnectionView | null; link: MyTeamsLink | null; stopped: boolean; head: ChannelHead }) {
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

  const send = (kind: Kind, label: string, variant: "default" | "outline" | "ghost" = "default") => {
    const look = variant === "ghost" ? QUIET : TAP;
    if (waiting?.kind !== kind || expired) {
      return <Button size="sm" variant={variant} className={look} disabled={pending} onClick={() => open(kind)}>{label}</Button>;
    }
    const message = `${kind} ${waiting.code}`;
    return (
      <div className="w-full">
        <a href={waiting.open} target="_blank" rel="noreferrer" className={buttonVariants({ variant: variant === "ghost" ? "outline" : variant, size: "sm", className: TAP })}>Open Teams and send</a>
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
      <a href="/connectors/teams/app" download className={buttonVariants({ variant: "outline", size: "sm", className: TAP })}>Download the app file</a>
      <span className="text-muted-foreground">Version {connection.appVersion}. Upload it again only when this number changes.</span>
    </div>
  );

  const upload = <p className="mt-1 text-muted-foreground">In Teams: Apps, Manage your apps, Upload an app. If Teams does not let you, your Teams administrator uploads it in the Teams admin center (Teams apps, then Manage apps) and installs it for the people concerned. It can take some minutes to appear.</p>;

  const workspace = connection && !connected ? (
    <>
      <details open={waiting?.kind === "connect" || undefined}>
        <summary className={buttonVariants({ className: `cursor-pointer list-none [&::-webkit-details-marker]:hidden ${TAP}` })}>Set up Teams</summary>
        <ol className="mt-3 list-decimal space-y-3 pl-5">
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
      </details>
      <SetupGuide id="teams" label="Teams" />
    </>
  ) : connection && connected ? (
    <>
      <p>
        Organisation connected{connected.connectedBy ? <> by <span className="font-medium">{connected.connectedBy}</span></> : null} on <time dateTime={connected.connectedAt} suppressHydrationWarning>{formatDate(new Date(connected.connectedAt))}</time>.
      </p>
      <details open={waiting?.kind === "connect" || undefined}>
        <summary className="flex min-h-8 cursor-pointer items-center text-muted-foreground underline max-md:min-h-11 pointer-coarse:min-h-11">Teams setup</summary>
        <p className="mt-1 text-muted-foreground">Colleagues with the same email address in Teams are found automatically.</p>
        {upload}
        {download}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {send("connect", "Connect a different organisation", "outline")}
          <Button size="sm" variant="ghost" className={QUIET} disabled={pending} onClick={async () => { if (await confirm({ title: "Disconnect Microsoft Teams?", description: "This Workspace forgets the organisation, and a code still waiting stops working. The app stays installed in Teams until your administrator removes it.", confirmLabel: "Disconnect Teams" })) run(() => disconnectTeams(), "Teams is disconnected"); }}>Disconnect Teams</Button>
        </div>
      </details>
    </>
  ) : null;

  const you = (link || stopped) && (
    <>
      {link && (link.linked ? (
        <p>
          {link.account ? <><span className="font-medium">{link.account.name}</span>{link.account.address ? ` (${link.account.address})` : ""}. </> : "Your account is linked. "}
          {link.linked !== "code" ? "Found by your email address." : link.account ? "Linked with your code." : null}
        </p>
      ) : (
        <p>Ziffr has not found you by your email address yet.</p>
      ))}
      {stopped && (
        <p role="status" className="flex flex-wrap items-center gap-2">
          You stopped requests for numbers and reminders in Teams.
          <Button size="sm" variant="outline" className={TAP} disabled={pending} onClick={() => run(() => teamsOptBackIn(), "Requests and reminders in Teams are on again")}>Turn them on again</Button>
        </p>
      )}
      {link && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {!link.linked && send("link", "Open Teams and send", "outline")}
          {link.linked === "email" && send("link", "Link another account", "ghost")}
          {link.linked && <Button size="sm" variant="ghost" className={QUIET} disabled={pending} onClick={() => run(() => unlinkTeams(), "Teams forgot you here")}>Not me</Button>}
        </div>
      )}
    </>
  );

  return (
    <ChannelRow id="teams" {...head} workspace={workspace ?? <p>Organisation connected.</p>} you={you || undefined}>
      {dialog}
    </ChannelRow>
  );
}
