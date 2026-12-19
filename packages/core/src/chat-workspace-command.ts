// The /workspace command of a chat app, said once for the apps that have no slash command of their own: Telegram and
// Teams (spec 0112, ticket 5; GLOSSARY: Chat Connection, Current Workspace). The adapters of each app prove who sent
// the message and which Workspaces the chat is linked in; this file only reads the words, matches them against that
// person's own list (chat-current-workspace.ts) and writes the answer. The Slack command (slack-command.ts) says the
// same things in its own file and can adopt `chatWorkspaceAnswer` later. Visibility: an answer names only Workspaces the
// person is a member of and that use the app; a number or name that fits none of them gets one answer, whatever the
// reason, so nothing says whether a Workspace exists. The text after the command never decides who the person is.
import type { Actor } from "./actor";
import { chatWorkspacesOf, currentChatWorkspace, storedChoice, switchChatWorkspace, type ChatPlace, type ChatWorkspace } from "./chat-current-workspace";

/** What became of a command, for logs and tests. */
export type ChatWorkspaceOutcome = "listed" | "switched" | "refused" | "ambiguous";

/** What the person is told, as plain text. */
export type ChatWorkspaceAnswer = { outcome: ChatWorkspaceOutcome; text: string };

/** The words after `/workspace` (or the word `workspace`, as Teams people type it), or null when the message is no such
 * command. `@botname` after the slash is Telegram's way of naming the bot. The argument is cut to 250 characters. */
export function workspaceCommandOf(text: string): { argument: string } | null {
  const m = /^\/?workspace(?:@\w{1,64})?(?:\s+([\s\S]*))?$/i.exec(text.trim().slice(0, 600));
  return m ? { argument: (m[1] ?? "").trim().slice(0, 250) } : null;
}

const NONE = "You are not in a Workspace that can take a value here. Ask an Owner or Admin of your Workspace to turn this app on.";
const numbered = (list: ChatWorkspace[], skip?: string) => list.flatMap((w, i) => (w.id === skip ? [] : [`${i + 1}. ${w.name}`])).join("\n");

/** Tells the current Workspace and lists the others (no argument), or switches to the one named by number or exact name
 * and confirms (an argument). `place.within` is the Workspaces the adapter proved this chat for. */
export async function chatWorkspaceAnswer(actor: Actor, place: ChatPlace, argument: string): Promise<ChatWorkspaceAnswer> {
  const a = await answerWithSlash(actor, place, argument);
  // Slack takes every message that starts with a slash as a command of its own: there the word alone is the way.
  return place.app === "slack" ? { ...a, text: a.text.replace(/\/workspace/g, "workspace") } : a;
}

async function answerWithSlash(actor: Actor, place: ChatPlace, argument: string): Promise<ChatWorkspaceAnswer> {
  const list = await chatWorkspacesOf(actor, place);
  if (!list.length) return { outcome: "refused", text: NONE };
  if (argument) {
    const r = await switchChatWorkspace(actor, place, argument);
    if (r.kind === "switched") return { outcome: "switched", text: `Now sending to ${r.workspace.name}. Send a number to record it there.` };
    if (r.kind === "ambiguous") return { outcome: "ambiguous", text: `More than one of your Workspaces has that name. Send /workspace and the number:\n${r.numbers.map((n) => `${n}. ${list[n - 1].name}`).join("\n")}` };
    // One answer for every cause: never ticked, left, no such Workspace; nothing says whether it exists elsewhere.
    return { outcome: "refused", text: list.length === 1 ? `That is not one of your Workspaces here. You only have one Workspace, ${list[0].name}.` : `That is not one of your Workspaces here. Your Workspaces:\n${numbered(list)}\nSend /workspace and a number or a name to switch.` };
  }
  const now = await currentChatWorkspace(actor, place);
  if (!now) return { outcome: "refused", text: NONE };
  if (!now.others.length) return { outcome: "listed", text: `You only have one Workspace, ${now.workspace.name}.` };
  const first = list.findIndex((w) => w.id === now.others[0].id) + 1;
  return { outcome: "listed", text: `You are sending to ${now.workspace.name}.\nYour other Workspaces:\n${numbered(list, now.workspace.id)}\nSend /workspace and a number or a name to switch, for example /workspace ${first}.` };
}

/** The Workspace the person chose themselves and may still use, or null: no choice made, or the chosen one left the
 * list. A value sent unasked goes only to such a Workspace when the account has several; with none chosen it is refused
 * and the person is told to send /workspace, so nothing is ever guessed. */
export async function chosenChatWorkspace(actor: Actor, place: ChatPlace): Promise<ChatWorkspace | null> {
  const list = await chatWorkspacesOf(actor, place);
  if (list.length < 2) return null;
  const stored = await storedChoice(actor.personId, { app: place.app, teamKey: place.teamKey ?? "" });
  return list.find((w) => w.id === stored) ?? null;
}

/** The refusal of an unasked value from an account that could send in several Workspaces and has chosen none. */
export const chooseWorkspaceHint = (how: string, app?: ChatPlace["app"]) => {
  const lead = "Nothing was recorded: this account is connected in more than one Workspace, so Ziffr cannot tell which one this is for.";
  // Slack swallows a message that starts with a slash, so there the word alone is named.
  return app === "slack" ? `${lead} ${how.replace(/\.$/, "")}, or send the word workspace to choose.` : `${lead} ${how} Or send /workspace to choose.`;
};

/** Puts the Workspace's name in front of an answer to a value that went to the Current Workspace of a person who has
 * several, so every answer says where it went. */
export const inWorkspace = (name: string, text: string) => `${name}: ${text}`.slice(0, 4000);

/** The senders when they are all one person, else none: an account linked to two different people in two Workspaces is
 * never merged or picked from, the command and the Current Workspace simply do not apply. */
export const ofOnePerson = (senders: Actor[]): Actor[] => (senders.length && senders.every((a) => a.personId === senders[0].personId) ? senders : []);
