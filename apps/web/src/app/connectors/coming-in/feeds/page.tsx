// Connections → Coming in → Feeds (specs 0012, 0095; GLOSSARY: Feed, Feed Key). Security: Owners and Admins only, never
// in the demo, as the former Settings page; the core checks again and never returns a key's secret.
import Link from "next/link";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { AUTOMATION_WEBHOOK_URL } from "@/lib/automation";
import { listFeeds } from "@ziffr/core/feeds";
import { accessLog } from "@ziffr/core/access-log";
import { feedSetupMetricChoices } from "@ziffr/core/feed-setup";
import { feedTemplates, makeTemplates } from "@ziffr/core/feed-template-download";
import { workspaceClock } from "@ziffr/core/workspace-clock";
import { Feeds } from "@/app/settings/feeds/feeds";
import { SubPage } from "../../rows";

const note = (text: string) => (
  <SubPage tab="coming-in">
    <p className="text-sm text-muted-foreground">{text}</p>
  </SubPage>
);

export default async function FeedsSubPage() {
  const actor = await currentActor();
  if (await isDemo()) return note("The demo has no Feeds: a Feed Key there would write into a workspace everyone shares.");
  if (actor.role !== "owner" && actor.role !== "admin") return note("Owners and Admins set up Feeds. Ask one of them to connect a system.");
  const [feeds, metrics, clock] = await Promise.all([listFeeds(actor, AUTOMATION_WEBHOOK_URL), feedSetupMetricChoices(actor), workspaceClock(actor)]);
  const logs = Object.fromEntries(await Promise.all(feeds.flatMap((f) => f.keys).map(async (k) => [k.id, await accessLog(actor, k.id, 20)] as const)));
  return (
    <SubPage tab="coming-in" also={{ href: "/connectors/coming-in/send", label: "Send values with a Feed" }}>
      <p className="flex flex-wrap items-center gap-x-4 text-sm">
        <span>Do your numbers live in a spreadsheet?</span>
        <Link href="/connect-google-sheet" className="inline-flex min-h-11 items-center underline underline-offset-4">Connect your Google Sheet</Link>
        <Link href="/connect-excel" className="inline-flex min-h-11 items-center underline underline-offset-4">Connect your Excel workbook</Link>
      </p>
      <Feeds feeds={feeds} logs={logs} metrics={metrics} workspaceZone={clock.timeZone} templates={feedTemplates()} makeTemplates={makeTemplates()} />
    </SubPage>
  );
}
