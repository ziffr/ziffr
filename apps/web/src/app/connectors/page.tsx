// Connections → Channels (specs 0021, 0095; GLOSSARY: Connection, Practice Workspace): one row per channel (Email, Slack,
// Telegram, WhatsApp) with its status; the Workspace's setup and the person's own link are on the page behind the row.
// In a Practice Workspace a set-up channel (Slack, Teams and WhatsApp borrow the connection of the person's own Workspace) also carries the switch for "send my messages here"; one that is not set up
// has none. Which rows exist is decided in apps-data.ts.
import Link from "next/link";
import { redirect } from "next/navigation";
import { emailOptedOut } from "@ziffr/core/email-opt-out";
import { practiceWays } from "@ziffr/core/practice-ways";
import { PracticeChatNotice } from "@/components/practice-chat-notice";
import { isDemo } from "@/lib/auth";
import { appsView } from "./apps-data";
import { APP_LABEL, TAP, type ChannelId } from "./channel-row";
import { OptedOutNote } from "./opted-out";
import { PracticeSwitch } from "./practice-panel";
import { PracticeSamples } from "./practice-samples";
import { Row, Rows } from "./rows";

export default async function ConnectorsPage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const [{ actor, guest, apps, connected }, demo, { account }] = await Promise.all([appsView(), isDemo(), searchParams]);
  // Emails about a chat account link here with the service: go on to its page, only if this person has that row.
  if (account && apps.includes(account as ChannelId)) redirect(`/connectors/apps/${account}`);
  // In a Practice Workspace only (spec 0063), and only for the person it was made for: null otherwise.
  const toYourself = demo ? null : await practiceWays(actor);
  // A Guest has no email row, where this note would otherwise be.
  const optedOut = guest && (await emailOptedOut(actor));
  // The demo has no Access Keys and a Guest creates nothing, so neither is offered an assistant.
  const assistant = !demo && !guest;
  return (
    <div className="layout-reading space-y-3">
      <p className="text-sm text-muted-foreground">Where Ziffr reaches you and your team.</p>
      {toYourself && <p className="max-w-prose text-sm text-muted-foreground">Nothing from a Practice Workspace reaches anyone but you; each way is off until you switch it on.</p>}
      {toYourself && <PracticeChatNotice />}
      {toYourself && <PracticeSamples />}
      {optedOut && <OptedOutNote />}
      {apps.length === 0 && <p className="text-sm text-muted-foreground">No chat channel is set up for you here. Messages that Ziffr sends you appear in the Outbox.</p>}
      {apps.length > 0 && (
        <Rows>
          {apps.map((id) => {
            const isSetUp = connected(id);
            const way = toYourself?.find((w) => w.way === id);
            return <Row key={id} id={`${id}-h`} href={`/connectors/apps/${id}`} title={APP_LABEL[id]} status={isSetUp ? "Connected" : "Not set up"} action={isSetUp ? "Manage" : "Set up"} below={(isSetUp || (way && (way.way === "slack" || way.way === "teams" || way.way === "whatsapp"))) && way ? <PracticeSwitch way={way} /> : undefined} />;
          })}
        </Rows>
      )}
      {/* An assistant is not a channel: it stands apart, and without any channel too, as the way to the instructions. */}
      {assistant && <p className="text-sm text-muted-foreground">Ask an AI assistant to record numbers: <Link href="/settings/assistants" className={`inline-flex items-center font-medium text-foreground underline underline-offset-4 ${TAP}`}>Connected assistants →</Link></p>}
    </div>
  );
}
