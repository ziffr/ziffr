"use client";
// Microsoft Teams on the Connectors page (spec 0076, ticket #1508; GLOSSARY: Connector). Owners and Admins only:
// they download the app file for their Teams administrator, connect the organisation with a one-time code sent to the
// bot, and disconnect it. It gets who connected and when, never the organisation's id or the bot's secret.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UsersRound } from "lucide-react";
import type { TeamsConnectionView } from "@ziffr/core/teams-connection";
import { formatDate } from "@ziffr/core/format";
import { shown, unwrap } from "@/lib/action-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";
import { disconnectTeams, teamsConnectCode } from "@/app/connector-actions";

/** Download the app file, connect a Teams organisation and disconnect it. */
export function TeamsPanel({ connection }: { connection: TeamsConnectionView }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const router = useRouter();
  const [code, setCode] = useState<{ code: string; minutes: number } | null>(null);
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  const connected = connection.connection;
  return (
    <section aria-labelledby="teams-h" className="stock mb-12 rounded-[var(--radius-card)] p-4 text-sm">
      {dialog}
      <h2 id="teams-h" className="flex items-center gap-2 text-[length:var(--text-lg)]"><UsersRound aria-hidden className="size-4" /> Microsoft Teams</h2>
      {connected ? (
        <p className="mt-2 text-muted-foreground">
          A Teams organisation is connected{connected.connectedBy ? <> by <span className="font-medium text-foreground">{connected.connectedBy}</span></> : null} on <time dateTime={connected.connectedAt} suppressHydrationWarning>{formatDate(new Date(connected.connectedAt))}</time>.
        </p>
      ) : (
        <p className="mt-2 text-muted-foreground">Not connected.</p>
      )}
      <p className="mt-2 text-muted-foreground">A preview: Ziffr does not send requests for numbers by Teams yet.</p>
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
    </section>
  );
}
