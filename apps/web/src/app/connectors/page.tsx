// Connectors → Channels (spec 0021; GLOSSARY: Connector): one row per channel, each with the Workspace's setup and the person's own link.
// Above the rows, the other tools Ziffr works with (#2290): AI assistants, values coming in and Webhooks.
import { signedInActor } from "@/lib/installation";
import { isInstallationAdmin } from "@ziffr/core/installation-admins";
import { installationHref } from "@ziffr/core/admin-address";
import { emailOptedOut } from "@ziffr/core/email-opt-out";
import { inboundOn } from "@ziffr/core/mail";
import { slackConnection } from "@ziffr/core/slack-connection";
import { mySlackLink, slackOptedOut } from "@ziffr/core/slack-people";
import { telegramConnection } from "@ziffr/core/telegram-connection";
import { myTelegramLink, telegramOptedOut } from "@ziffr/core/telegram-people";
import { isDemo } from "@/lib/auth";
import { CONNECTORS } from "@ziffr/core/connectors/index";
import { currentActor, myWorkspaces, viewerId } from "@/lib/viewer";
import { EmailRow, UnofferedRow } from "./channels";
import { OtherTools } from "./other-tools";
import { webhookRules } from "@ziffr/core/webhook-trial";
import { personalWebhooksAllowed } from "@ziffr/core/personal-webhook-state";
import type { ChannelId } from "./channel-row";
import { OptedOutNote } from "./opted-out";
import { SlackPanel } from "./slack-panel";
import { TeamsPanel } from "./teams-panel";
import { teamsConnection } from "@ziffr/core/teams-connection";
import { myTeamsLink, teamsOptedOut } from "@ziffr/core/teams-people";
import { TelegramPanel } from "./telegram-panel";
import { getWhatsAppStatus } from "@ziffr/core/whatsapp-connection";
import { refreshWhatsAppTemplatesForPage } from "@ziffr/core/whatsapp-templates";
import { myWhatsAppLink } from "@ziffr/core/whatsapp-people";
import { WhatsAppPanel } from "./whatsapp-panel";
import { whatWorksHere } from "@ziffr/core/what-works-here";
import { practiceWays } from "@ziffr/core/practice-ways";
import { PracticePanel } from "./practice-panel";

const SLACK_OUTCOME: Record<string, string> = {
  connected: "Slack is connected.",
  cancelled: "Slack was not connected.",
  refused: "That did not work: start “Add to Slack” again from here.",
  elsewhere: "That Slack workspace is already connected to another Ziffr workspace.",
  org_install: "Connect one Slack workspace, not a whole Enterprise organisation.",
  failed: "Slack did not answer as expected. Try again in a moment.",
};

export default async function ConnectorsPage({ searchParams }: { searchParams: Promise<{ slack?: string }> }) {
  const actor = await currentActor();
  // A Guest links their own Slack, Telegram or Teams account here, so the page stays open to them; the core hands them
  // no Slack workspace name, no Teams connection and nobody's name (slackConnection, teamsConnection).
  // The Slack connection comes as its name only; its token never leaves the core (spec 0007). Telegram's bot comes as
  // its username only; its token stays in the environment (spec 0016). Teams comes as who connected and when. Only whether the person runs the Installation
  // is passed on, for a link.
  const [optedOut, demo, slack, slackLink, slackStopped, telegram, telegramLink, telegramStopped, { slack: outcome }, installer, ways, inbound] = await Promise.all([emailOptedOut(actor), isDemo(), slackConnection(actor), mySlackLink(actor), slackOptedOut(actor), telegramConnection(actor), myTelegramLink(actor), telegramOptedOut(actor), searchParams, signedInActor(), whatWorksHere(actor), inboundOn()]);
  // Nothing of Teams unless it is set up here (spec 0076): connecting for Owners and Admins, and for every member
  // their own link once an organisation is connected.
  const [teams, teamsLink, teamsStopped] = await Promise.all([teamsConnection(actor), myTeamsLink(actor), teamsOptedOut(actor)]);
  const runsIt = !demo && installer !== null && (await isInstallationAdmin(installer));
  // In a Practice Workspace only (spec 0063), and only for the person it was made for: null otherwise.
  const toYourself = demo ? null : await practiceWays(actor);
  // A Guest sees only their own linking panels: the Connector cards describe how the Workspace is set up (Owners' and Admins' business).
  const guest = actor.role === "guest";
  // Webhooks are offered as their own pages decide (specs 0034, 0037): never in the demo or to a Guest, nowhere the
  // core refuses them; an Owner or Admin gets the Workspace's, a Member their own where the Workspace allows it.
  const admin = actor.role === "owner" || actor.role === "admin";
  const webhooks = demo || guest || !(await webhookRules(actor.workspaceId)).allowed ? null : admin ? "workspace" : (await personalWebhooksAllowed(actor.workspaceId)) ? "personal" : null;
  // The real WhatsApp connection (spec 0075): its panel shows only where it can be connected here or already is; the simulated one stays in the Outbox.
  // Meta tells the templates' state when asked (no webhook): once a minute at most, and a failure leaves the old state.
  if (!guest) await refreshWhatsAppTemplatesForPage(actor).catch(() => undefined);
  const whatsapp = guest ? null : await getWhatsAppStatus(actor);
  // The name of the Workspace looked at: read from the person's own memberships only. The demo is nobody's.
  const mine = demo ? [] : await myWorkspaces(await viewerId());
  const workspaceName = mine.find((w) => w.id === actor.workspaceId)?.name ?? "this Workspace";
  const wayOf = (id: string) => ways.find((w) => w.way === id);
  const head = (id: Exclude<ChannelId, "email">) => ({ connected: wayOf(id)?.state === "real" && (id !== "telegram" || telegram.bot !== null), sentence: CONNECTORS[id].blurb });
  const installation = runsIt ? installationHref("/installation") : null;
  // A chat app with nothing to do here: described for the Workspace's people, left out for a Guest.
  const unoffered = (id: Exclude<ChannelId, "email">, label: string) => !guest && <UnofferedRow id={id} label={label} sentence={CONNECTORS[id].blurb} way={wayOf(id)} demo={demo} canTry={Boolean(CONNECTORS[id].sourceId)} installationHref={id === "slack" || id === "telegram" ? installation : null} />;
  const hasSlack = slack.enabled || Boolean(slack.team);
  const hasTeams = teams.enabled || Boolean(teamsLink);
  const nothing = guest && !hasSlack && !hasTeams && !telegram.configured;
  // A trial's limit is the same for every way, so it is said once.
  const limit = guest ? null : wayOf("email")?.limit;
  return (
    <div className="max-w-5xl space-y-3">
      {/* The demo has no Access Keys or Feeds, so it offers no assistant and speaks of no Feed. */}
      {!guest && <OtherTools assistant={!demo} feeds={!demo && admin} webhooks={webhooks} />}
      {!nothing && (
        <p className="max-w-prose pb-1 text-sm text-foreground">
          {demo ? wayOf("email")?.reason : guest ? `Your chat links here count for ${workspaceName} only.` : `Each Workspace sets up its own chat apps. These are for ${workspaceName}.`}
          {limit ? ` ${limit}` : ""}
        </p>
      )}
      {toYourself && <PracticePanel ways={toYourself} />}
      {guest && optedOut && <OptedOutNote />}
      {!guest && <EmailRow way={wayOf("email")} replies={inbound} optedOut={optedOut} demo={demo} installationHref={wayOf("email")?.state === "simulated" ? installation : null} />}
      {hasSlack ? <SlackPanel connection={slack} link={slackLink} stopped={slackStopped} notice={outcome ? SLACK_OUTCOME[String(outcome)] : undefined} head={head("slack")} /> : unoffered("slack", "Slack")}
      {/* Teams has a row only where the server offers it: whatWorksHere then names it (spec 0076). */}
      {hasTeams ? <TeamsPanel connection={teams.enabled ? teams : null} link={teamsLink} stopped={teamsStopped} head={head("teams")} /> : wayOf("teams") && unoffered("teams", "Teams")}
      {telegram.configured ? <TelegramPanel connection={telegram} linked={Boolean(telegramLink)} stopped={telegramStopped} workspaceName={workspaceName} head={head("telegram")} /> : unoffered("telegram", "Telegram")}
      {whatsapp && (whatsapp.available || whatsapp.connected) ? <WhatsAppPanel status={whatsapp} linked={Boolean(await myWhatsAppLink(actor))} workspaceName={workspaceName} head={head("whatsapp")} /> : unoffered("whatsapp", "WhatsApp")}
      {nothing && <p className="text-sm text-muted-foreground">No chat app is set up for you here. Messages that Ziffr sends you appear in the Outbox.</p>}
    </div>
  );
}
