"use client";
// Microsoft Teams on the Connectors page (spec 0076, tickets #1508, #1509; GLOSSARY: Connector). Owners and Admins
// download the app file for their Teams administrator, connect the organisation with a one-time code sent to the bot,
// and disconnect it. Every member links or forgets their own account only. It gets who connected and when and whether
// the viewer is linked, never the organisation's id, a Teams id or the bot's secret.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UsersRound } from "lucide-react";
import type { TeamsConnectionView } from "@ziffr/core/teams-connection";
import { formatDate } from "@ziffr/core/format";
import { shown, unwrap } from "@/lib/action-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";
import { disconnectTeams, teamsConnectCode, teamsLinkCode, teamsOptBackIn, unlinkTeams } from "@/app/connector-actions";

/** Connecting the organisation (`connection`, for Owners and Admins), the viewer's own link (`link`, once one is
 * connected) and, when they `stopped` these messages, turning them on again. */
export function TeamsPanel({ connection, link, stopped }: { connection: TeamsConnectionView | null; link: { linked: "email" | "code" | null } | null; stopped: boolean }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const router = useRouter();
  const [code, setCode] = useState<{ code: string; minutes: number } | null>(null);
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  const [mine, setMine] = useState<{ code: string; minutes: number } | null>(null);
  const connected = connection?.connection;
  return (
    <section aria-labelledby="teams-h" className="stock mb-12 rounded-[var(--radius-card)] p-4 text-sm">
      {dialog}
      <h2 id="teams-h" className="flex items-center gap-2 text-[length:var(--text-lg)]"><UsersRound aria-hidden className="size-4" /> Microsoft Teams</h2>
      <p className="mt-2 text-muted-foreground">A preview. Requests for numbers and reminders can come to your private chat with the Ziffr app in Teams, and you answer them there.</p>
      {connection && (<>
        {connected ? (
          <p className="mt-2 text-muted-foreground">
            A Teams organisation is connected{connected.connectedBy ? <> by <span className="font-medium text-foreground">{connected.connectedBy}</span></> : null} on <time dateTime={connected.connectedAt} suppressHydrationWarning>{formatDate(new Date(connected.connectedAt))}</time>.
          </p>
        ) : (
          <p className="mt-2 text-muted-foreground">Not connected.</p>
        )}
        <ol className="mt-3 list-decimal space-y-1 pl-5">
          <li>Download the app file.</li>
          <li>Ask your Teams administrator to upload it in the Teams admin center (Teams apps, then Manage apps) and to install it for the people concerned. It can take some minutes to appear in Teams.</li>
          <li>Make a code here and send it to the Ziffr app in Teams.</li>
        </ol>
        <p className="mt-2 text-muted-foreground">App file version {connection.appVersion}. Your administrator uploads it again only when this number changes.</p>
        {code && (
          <p role="status" className="mt-3">Send the Ziffr app in Teams this message within {code.minutes} minutes: <code className="rounded bg-[var(--muted)] px-1.5 py-0.5 break-all select-all">connect {code.code}</code></p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/connectors/teams/app" download className={buttonVariants({ variant: "outline" })}>Download the app file</a>
          {code ? (
            <Button variant="outline" disabled={pending} onClick={() => { setCode(null); router.refresh(); }}>I have sent it</Button>
          ) : (
            <Button disabled={pending} onClick={() => run(async () => setCode(unwrap(await teamsConnectCode())))}>{connected ? "Connect a different organisation" : "Make a code"}</Button>
          )}
          {connected && <Button variant="ghost" disabled={pending} onClick={async () => { if (await confirm({ title: "Disconnect Microsoft Teams?", description: "This Workspace forgets the organisation, and a code still waiting stops working. The app stays installed in Teams until your administrator removes it.", confirmLabel: "Disconnect Teams" })) run(() => disconnectTeams(), "Teams is disconnected"); }}>Disconnect Teams</Button>}
        </div>
      </>)}
      {link && (
        <div className={connection ? "mt-4 border-t pt-3" : "mt-2"}>
          <h3 className="font-medium">Your Teams account</h3>
          <p className="mt-1 text-muted-foreground">
            {link.linked === "code" ? "Linked with your code." : link.linked === "email" ? "Found by your email address." : "Not linked. Ziffr looks for you by your sign-in email address among the people who have the Ziffr app. If your address in Teams differs, link your account."}
          </p>
          {mine && (
            <p role="status" className="mt-3">Send the Ziffr app in Teams this message from your own account within {mine.minutes} minutes: <code className="rounded bg-[var(--muted)] px-1.5 py-0.5 break-all select-all">link {mine.code}</code></p>
          )}
          {stopped && <p className="mt-2">You stopped requests for numbers and reminders in Teams from this workspace.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {stopped && <Button className="max-sm:h-11" disabled={pending} onClick={() => run(() => teamsOptBackIn(), "Requests and reminders in Teams are on again")}>Turn them on again</Button>}
            {mine ? (
              <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => { setMine(null); router.refresh(); }}>I have sent my code</Button>
            ) : (
              <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => run(async () => setMine(unwrap(await teamsLinkCode())))}>Link my Teams account</Button>
            )}
            {link.linked && <Button variant="ghost" className="max-sm:h-11" disabled={pending} onClick={() => run(() => unlinkTeams(), "Teams forgot you here")}>Forget me on Teams</Button>}
          </div>
        </div>
      )}
    </section>
  );
}
