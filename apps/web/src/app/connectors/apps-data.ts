// GLOSSARY: Connection. What the Apps tab and each app's page read, and who sees which app (spec 0095).
// Security: the same core reads as the former Channels screen. A Guest gets only the chat apps they can link their own
// account to; the core hands them no Slack workspace name, no Teams connection and nobody's name. The Slack connection
// comes as its name only, Telegram's bot as its username only; tokens never leave the core (specs 0007, 0016).
import { slackConnection } from "@ziffr/core/slack-connection";
import { teamsConnection } from "@ziffr/core/teams-connection";
import { myTeamsLink } from "@ziffr/core/teams-people";
import { telegramConnection } from "@ziffr/core/telegram-connection";
import { whatWorksHere } from "@ziffr/core/what-works-here";
import { currentActor } from "@/lib/viewer";
import type { ChannelId } from "./channel-row";

/** The apps this person has a row for, in order, and the facts their rows and pages share. */
export async function appsView() {
  const actor = await currentActor();
  const [slack, teams, teamsLink, telegram, ways] = await Promise.all([slackConnection(actor), teamsConnection(actor), myTeamsLink(actor), telegramConnection(actor), whatWorksHere(actor)]);
  const guest = actor.role === "guest";
  const wayOf = (id: string) => ways.find((w) => w.way === id);
  const hasSlack = slack.enabled || Boolean(slack.team);
  const hasTeams = teams.enabled || Boolean(teamsLink);
  const shown: Record<ChannelId, boolean> = {
    email: !guest,
    slack: hasSlack || !guest,
    // Teams has a row only where the server offers it: whatWorksHere then names it (spec 0076).
    teams: hasTeams || (!guest && Boolean(wayOf("teams"))),
    telegram: telegram.configured || !guest,
    whatsapp: !guest,
  };
  const apps = (Object.keys(shown) as ChannelId[]).filter((id) => shown[id]);
  const connected = (id: ChannelId) => wayOf(id)?.state === "real" && (id !== "telegram" || telegram.bot !== null);
  return { actor, guest, apps, connected, wayOf, slack, teams, teamsLink, telegram, hasSlack, hasTeams };
}
