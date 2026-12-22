// Connections → Channels → one app (specs 0021, 0095; GLOSSARY: Connection): the Workspace's setup of the app and the person's own link.
// AI assistants have their own place, Connected assistants. Security: only an app that apps-data.ts gives this person a
// row for opens here; anything else, also a made-up name, goes back to the tab.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SLACK_HOLDER_COOKIE } from "@/lib/slack-holder-cookie";
import { organisationNameForMember } from "@ziffr/core/slack-connection";
import { signedInActor } from "@/lib/installation";
import { isInstallationAdmin } from "@ziffr/core/installation-admins";
import { installationHref } from "@ziffr/core/admin-address";
import { emailOptedOut } from "@ziffr/core/email-opt-out";
import { inboundOn } from "@ziffr/core/mail";
import { mySlackLink, slackOptedOut } from "@ziffr/core/slack-people";
import { myTelegramLink, telegramOptedOut } from "@ziffr/core/telegram-people";
import { teamsOptedOut } from "@ziffr/core/teams-people";
import { getWhatsAppStatus } from "@ziffr/core/whatsapp-connection";
import { refreshWhatsAppTemplatesForPage } from "@ziffr/core/whatsapp-templates";
import { myWhatsAppLink } from "@ziffr/core/whatsapp-people";
import { CONNECTORS } from "@ziffr/core/connectors/index";
import { isDemo } from "@/lib/auth";
import { channelTestsOf } from "@ziffr/core/channel-test";
import { isPracticeWorkspace } from "@ziffr/core/practice";
import { myWorkspaces, viewerId } from "@/lib/viewer";
import { appsView } from "../../apps-data";
import { APP_LABEL, type ChannelId } from "../../channel-row";
import { EmailRow, UnofferedRow } from "../../channels";
import { SubPage } from "../../rows";
import { SlackPanel } from "../../slack-panel";
import { TeamsPanel } from "../../teams-panel";
import { TelegramPanel } from "../../telegram-panel";
import { WhatsAppPanel } from "../../whatsapp-panel";

const SLACK_OUTCOME: Record<string, string> = {
  connected: "Slack is connected.",
  enabled: "Slack is switched on in this Workspace. Your organisation had already connected it.",
  other_team: "Your organisation already has another Slack workspace connected. Disconnect that one first, then add this one.",
  cancelled: "Slack was not connected.",
  refused: "That did not work: start “Add to Slack” again from here.",
  elsewhere: "That Slack workspace is already connected to another Ziffr organisation. Ask an Organisation Admin there, or your Slack admin.",
  org_install: "Connect one Slack workspace, not a whole Enterprise organisation.",
  failed: "Slack did not answer as expected. Try again in a moment.",
};

/** Reads the holder cookie and keeps only what the person is a member of now. */
async function slackHolderFromCookie(mine: { id: string; name: string }[], currentWorkspaceId: string, demo: boolean): Promise<{ holder?: { id: string; name: string }; organisation?: { name: string } }> {
  if (demo) return {};
  const raw = (await cookies()).get(SLACK_HOLDER_COOKIE)?.value;
  if (!raw) return {};
  let v: { w?: unknown; o?: unknown };
  try { v = JSON.parse(decodeURIComponent(raw)); } catch { return {}; }
  if (typeof v.w === "string") {
    const w = mine.find((m) => m.id === v.w && m.id !== currentWorkspaceId);
    return w ? { holder: { id: w.id, name: w.name } } : {};
  }
  if (typeof v.o === "string" && /^[0-9a-f-]{36}$/.test(v.o)) {
    const o = await organisationNameForMember(await viewerId(), v.o);
    return o ? { organisation: { name: o.name } } : {};
  }
  return {};
}

export default async function AppPage({ params, searchParams }: { params: Promise<{ app: string }>; searchParams: Promise<{ slack?: string }> }) {
  const [{ app }, { slack: outcome }, view, demo] = await Promise.all([params, searchParams, appsView(), isDemo()]);
  const { actor, guest, apps, connected, wayOf, slack, teams, teamsLink, telegram, hasSlack, hasTeams } = view;
  const id = apps.find((a) => a === app);
  if (!id) redirect("/connectors");
  // Only whether the person runs the Installation is passed on, for a link.
  const installer = await signedInActor();
  const runsIt = !demo && installer !== null && (await isInstallationAdmin(installer));
  const installation = runsIt ? installationHref("/installation") : null;
  // The name of the Workspace looked at: read from the person's own memberships only. The demo is nobody's.
  const mine = demo ? [] : await myWorkspaces(await viewerId());
  const workspaceName = mine.find((w) => w.id === actor.workspaceId)?.name ?? "this Workspace";
  // The test button is for the person themself: not in the demo (it sends nothing) and not for a Guest. Only their own state is read.
  const tests = demo || guest || (await isPracticeWorkspace(actor.workspaceId)) ? null : await channelTestsOf(actor);
  const testOf = (i: ChannelId) => (tests ? { row: tests.find((t) => t.channel === i) ?? null } : undefined);
  const head = (i: Exclude<ChannelId, "email">) => ({ connected: connected(i), sentence: CONNECTORS[i].blurb, test: testOf(i) });
  // A chat app with nothing to do here: described for the Workspace's people; a Guest has no row for it.
  const unoffered = (i: Exclude<ChannelId, "email">) => <UnofferedRow id={i} label={APP_LABEL[i]} sentence={CONNECTORS[i].blurb} way={wayOf(i)} demo={demo} canTry={Boolean(CONNECTORS[i].sourceId)} installationHref={i === "slack" || i === "telegram" ? installation : null} test={testOf(i)} />;

  const panel = async () => {
    if (id === "email") {
      const [optedOut, inbound] = await Promise.all([emailOptedOut(actor), inboundOn()]);
      return <EmailRow way={wayOf("email")} replies={inbound} optedOut={optedOut} demo={demo} installationHref={wayOf("email")?.state === "simulated" ? installation : null} test={testOf("email")} />;
    }
    if (id === "slack") {
      if (!hasSlack) return unoffered(id);
      const [link, stopped] = await Promise.all([mySlackLink(actor), slackOptedOut(actor)]);
      // Who holds the Slack workspace comes only from the cookie the install callback set from the core's answer, never from
      // the address, and is checked again here: a Workspace must be one of the person's own, an Organisation one the core
      // finds them a member of. A made-up cookie names nothing they are not part of.
      const held = outcome === "elsewhere" ? await slackHolderFromCookie(mine, actor.workspaceId, demo) : {};
      return <SlackPanel connection={slack} link={link} stopped={stopped} notice={outcome ? SLACK_OUTCOME[String(outcome)] : undefined} holder={held.holder} organisation={held.organisation} head={head(id)} />;
    }
    if (id === "teams") return hasTeams ? <TeamsPanel connection={teams.enabled ? teams : null} link={teamsLink} stopped={await teamsOptedOut(actor)} head={head(id)} /> : unoffered(id);
    if (id === "telegram") {
      if (!telegram.configured) return unoffered(id);
      const [link, stopped] = await Promise.all([myTelegramLink(actor), telegramOptedOut(actor)]);
      return <TelegramPanel connection={telegram} linked={Boolean(link)} stopped={stopped} workspaceName={workspaceName} head={head(id)} />;
    }
    // The real WhatsApp connection (spec 0075): its panel shows only where it can be connected here or already is. Meta tells
    // the templates' state when asked (no webhook): once a minute at most, and a failure leaves the old state.
    await refreshWhatsAppTemplatesForPage(actor).catch(() => undefined);
    const whatsapp = await getWhatsAppStatus(actor);
    return whatsapp.available || whatsapp.connected ? <WhatsAppPanel status={whatsapp} linked={Boolean(await myWhatsAppLink(actor))} workspaceName={workspaceName} head={head(id)} /> : unoffered(id);
  };

  // A trial's limit is the same for every way.
  const limit = guest ? null : wayOf("email")?.limit;
  return (
    <SubPage tab="apps">
      <p className="max-w-prose text-sm text-foreground">
        {demo ? wayOf("email")?.reason : guest ? `Your chat links here count for ${workspaceName} only.` : `Each Workspace sets up its own chat apps. This is for ${workspaceName}.`}
        {limit ? ` ${limit}` : ""}
      </p>
      {await panel()}
    </SubPage>
  );
}
