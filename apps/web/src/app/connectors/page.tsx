// Connectors → Apps (specs 0021, 0095; GLOSSARY: Connector): one row per app with its status; the Workspace's setup and
// the person's own link are on the page behind the row. Which rows exist is decided in apps-data.ts.
import { redirect } from "next/navigation";
import { emailOptedOut } from "@ziffr/core/email-opt-out";
import { practiceWays } from "@ziffr/core/practice-ways";
import { isDemo } from "@/lib/auth";
import { appsView } from "./apps-data";
import { APP_LABEL, type ChannelId } from "./channel-row";
import { OptedOutNote } from "./opted-out";
import { PracticePanel } from "./practice-panel";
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
      {toYourself && <PracticePanel ways={toYourself} />}
      {optedOut && <OptedOutNote />}
      {apps.length === 0 && <p className="text-sm text-muted-foreground">No chat app is set up for you here. Messages that Ziffr sends you appear in the Outbox.</p>}
      {/* The assistant row stands without any app too: it is the way to the instructions. */}
      {(apps.length > 0 || assistant) && (
        <Rows>
          {apps.map((id) => <Row key={id} id={`${id}-h`} href={`/connectors/apps/${id}`} title={APP_LABEL[id]} status={connected(id) ? "Connected" : "Not set up"} action={connected(id) ? "Manage" : "Set up"} />)}
          {assistant && <Row href="/settings/assistants" title="AI assistants" status="Claude and others" />}
        </Rows>
      )}
    </div>
  );
}
