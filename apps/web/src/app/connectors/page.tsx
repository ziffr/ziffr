// Connections → Channels (specs 0021, 0095; GLOSSARY: Connection, Practice Workspace): one row per channel (Email, Slack,
// Telegram, WhatsApp) with its status; the Workspace's setup and the person's own link are on the page behind the row.
// A Practice Workspace (GLOSSARY: Inbox) has no channels: its page is one line with the way to the Inbox. Which rows exist is decided in apps-data.ts.
import Link from "next/link";
import { redirect } from "next/navigation";
import { emailOptedOut } from "@ziffr/core/email-opt-out";
import { hasInbox } from "@ziffr/core/practice-inbox";
import { isDemo } from "@/lib/auth";
import { appsView } from "./apps-data";
import { APP_LABEL, TAP, type ChannelId } from "./channel-row";
import { OptedOutNote } from "./opted-out";
import { Row, Rows } from "./rows";

export default async function ConnectorsPage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const [{ actor, guest, apps, connected }, demo, { account }] = await Promise.all([appsView(), isDemo(), searchParams]);
  // Emails about a chat account link here with the service: go on to its page, only if this person has that row.
  if (account && apps.includes(account as ChannelId)) redirect(`/connectors/apps/${account}`);
  // A Practice Workspace keeps its messages in the Inbox; nothing is connected there.
  if (!demo && (await hasInbox(actor))) return <div className="layout-reading space-y-3"><p className="text-sm text-muted-foreground">Messages in a Nordwind Workspace stay here, in your <Link href="/inbox" className={`inline-flex items-center font-medium text-foreground underline underline-offset-4 ${TAP}`}>Inbox</Link>.</p></div>;
  // A Guest has no email row, where this note would otherwise be.
  const optedOut = guest && (await emailOptedOut(actor));
  // The demo has no Access Keys and a Guest creates nothing, so neither is offered an assistant.
  const assistant = !demo && !guest;
  return (
    <div className="layout-reading space-y-3">
      <p className="text-sm text-muted-foreground">Where Ziffr reaches you and your team.</p>
      {optedOut && <OptedOutNote />}
      {apps.length === 0 && <p className="text-sm text-muted-foreground">No chat channel is set up for you here. Messages that Ziffr sends you appear in the Outbox.</p>}
      {apps.length > 0 && (
        <Rows>
          {apps.map((id) => {
            const isSetUp = connected(id);
            return <Row key={id} id={`${id}-h`} href={`/connectors/apps/${id}`} title={APP_LABEL[id]} status={isSetUp ? "Connected" : "Not set up"} action={isSetUp ? "Manage" : "Set up"} />;
          })}
        </Rows>
      )}
      {!demo && !guest && <p className="text-sm text-muted-foreground">Numbers already in Excel or Google Sheets? <Link href="/paste-values" className={`inline-flex items-center font-medium text-foreground underline underline-offset-4 ${TAP}`}>Add your numbers →</Link>{" "}<Link href="/sources/spreadsheet" className={`inline-flex items-center font-medium text-foreground underline underline-offset-4 ${TAP}`}>Or send a whole spreadsheet →</Link></p>}
      {/* An assistant is not a channel: it stands apart, and without any channel too, as the way to the instructions. */}
      {assistant && <p className="text-sm text-muted-foreground">Ask an AI assistant to record numbers: <Link href="/settings/assistants" className={`inline-flex items-center font-medium text-foreground underline underline-offset-4 ${TAP}`}>Connected assistants →</Link></p>}
    </div>
  );
}
