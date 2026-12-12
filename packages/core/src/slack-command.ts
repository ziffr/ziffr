// The /workspace slash command of Slack (spec 0112, ticket 4; GLOSSARY: Chat Connection, Current Workspace,
// Organisation). Slack sends a signed form; the route checks the signature (lib/slack-request.ts) and hands the fields
// here. Alone, /workspace tells which Workspace the next unasked value goes to, lists the person's others and says how
// to switch; with a number or a name it switches and confirms. Who asks is found from the Slack team (only to find the
// install) and the Slack user id (only to find the person's link): the text after the command is matched only against
// the person's own list (chat-current-workspace.ts) and never decides who they are. Everything said goes to the
// person alone (ephemeral), names only Workspaces they are a member of and that use Slack, and says nothing of any
// other. A reply for a Workspace is never a reason to touch data: a switch changes only the remembered choice.
import type { Actor } from "./actor";
import { chatWorkspacesOf, currentChatWorkspace, switchChatWorkspace, type ChatWorkspace } from "./chat-current-workspace";
import { slackEscape } from "./connectors/slack";
import { db } from "./db";
import { addressIn } from "./mail";
import { slackOn } from "./slack-api";
import { isSlackId } from "./slack-people";

/** Largest /workspace request taken, in bytes: a form of a dozen short fields. */
export const MAX_SLACK_COMMAND_BYTES = 8 * 1024;

/** What became of a command, for logs and tests; never more than the name. */
export type SlackCommandOutcome = "listed" | "switched" | "refused" | "ambiguous" | "not_linked" | "unknown_team" | "not_private" | "ignored";

/** What the person is told, as plain text. */
export type SlackCommandAnswer = { outcome: SlackCommandOutcome; text: string };

const CONNECT_FIRST = "Ziffr does not know you on Slack yet. Make a code on the Connectors page in Ziffr and send it to me here in a direct message, then try again.";
const NOT_HERE = "Ziffr is not connected to this Slack here.";
const PRIVATE_ONLY = "Use /workspace in your direct message with Ziffr.";
const NONE = "You are not in a Workspace that uses Slack here. Ask an Owner or Admin of your Workspace to turn on Slack.";

const field = (form: URLSearchParams, name: string, most: number) => (form.get(name) ?? "").slice(0, most);

/** Whether the person's link still holds: a link made with a code is their own; one found by address holds only while a
 * Workspace they are in still has that address for them (as a reply's sender is checked, slack-people.ts). */
async function holds(link: { matched_by: string; email: string | null }, personId: string, workspaces: ChatWorkspace[]): Promise<boolean> {
  if (link.matched_by === "code") return true;
  if (!link.email) return false;
  for (const w of workspaces) if ((await addressIn(w.id, personId))?.toLowerCase() === link.email) return true;
  return false;
}

const numbered = (list: ChatWorkspace[], skip?: string) => list.flatMap((w, i) => (w.id === skip ? [] : [`${i + 1}. ${w.name}`])).join("\n");

/** Takes one /workspace request, already checked to be signed by Slack and for this app. Never throws for what a person
 * typed; a Slack team or user that is unknown gets a plain answer that names nothing. */
export async function receiveSlackCommand(form: URLSearchParams): Promise<SlackCommandAnswer> {
  const say = (outcome: SlackCommandOutcome, text: string): SlackCommandAnswer => ({ outcome, text });
  if (!(await slackOn()) || form.get("command") !== "/workspace") return say("ignored", "");
  const teamId = field(form, "team_id", 30), userId = field(form, "user_id", 30), channelId = field(form, "channel_id", 30);
  if (!isSlackId(teamId) || !isSlackId(userId) || !isSlackId(channelId)) return say("ignored", "");
  // The Slack team must be held by an Organisation, through this installation's own app; nothing else is looked up by it.
  const { data: held } = await db().from("slack_installations").select("organisation_id, app_id").eq("team_id", teamId).is("revoked_at", null).limit(2);
  if (held?.length !== 1 || held[0].app_id !== field(form, "api_app_id", 30)) return say("unknown_team", NOT_HERE);
  // Private chat only: in a channel or group nothing is shown or switched. Direct message ids begin with D.
  if (!channelId.startsWith("D")) return say("not_private", PRIVATE_ONLY);
  const organisationId = held[0].organisation_id as string;
  const { data: link } = await db().from("slack_account_links").select("person_id, matched_by, email").eq("organisation_id", organisationId).eq("team_id", teamId).eq("slack_user_id", userId).maybeSingle();
  if (!link) return say("not_linked", CONNECT_FIRST);
  // The person's own Workspaces now, never a stored list. The Actor is only the person: no Workspace is acted in.
  const actor: Actor = { personId: link.person_id as string, workspaceId: "", role: "member" };
  const place = { app: "slack", teamKey: teamId } as const;
  const list = await chatWorkspacesOf(actor, place);
  if (!(await holds(link, actor.personId, list))) return say("not_linked", CONNECT_FIRST);
  if (!list.length) return say("refused", NONE);

  const choice = field(form, "text", 250).trim();
  if (choice) {
    const r = await switchChatWorkspace(actor, place, choice);
    if (r.kind === "switched") return say("switched", `Now using ${r.workspace.name}. Send a number to record it there.`);
    // One answer for every cause: never ticked, left, no such Workspace; nothing says whether it exists elsewhere.
    if (r.kind === "ambiguous") return say("ambiguous", `More than one of your Workspaces has that name. Send /workspace and the number:\n${r.numbers.map((n) => `${n}. ${list[n - 1].name}`).join("\n")}`);
    return say("refused", list.length === 1 ? `That is not one of your Workspaces here. You only have one Workspace, ${list[0].name}.` : `That is not one of your Workspaces here. Your Workspaces:\n${numbered(list)}\nSend /workspace and a number or a name to switch.`);
  }
  const now = await currentChatWorkspace(actor, place);
  if (!now) return say("refused", NONE);
  if (!now.others.length) return say("listed", `You only have one Workspace, ${now.workspace.name}.`);
  return say("listed", `You are sending to ${now.workspace.name}.\nYour other Workspaces:\n${numbered(list, now.workspace.id)}\nSend /workspace and a number or a name to switch, for example /workspace ${list.findIndex((w) => w.id === now.others[0].id) + 1}.`);
}

/** The answer as Slack takes it from a slash command: for the person alone, as plain text that formats nothing, so a
 * Workspace's name can mention no one. */
export function slackCommandReply(answer: SlackCommandAnswer) {
  return { response_type: "ephemeral", text: slackEscape(answer.text), blocks: [{ type: "section", text: { type: "plain_text", text: answer.text.slice(0, 3000), emoji: false } }] };
}
