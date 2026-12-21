// The Current Workspace of a Chat Connection (spec 0112, ticket 2; GLOSSARY: Chat Connection, Current Workspace,
// Organisation). A person who uses a chat app in several Workspaces says which one the next unasked value goes to; the
// choice is remembered per person, chat app and Slack team (`chat_current_workspaces`). Only the choice is stored: the
// list it is chosen from is computed from the person's memberships on every call, so leaving a Workspace removes it at
// once and nothing about who may do what is remembered between messages. Being an Organisation Admin shows nothing
// here: only a person's own memberships count. Nothing in this file says anything of a Workspace the person may not use.
import type { Actor } from "./actor";
import { db } from "./db";
import { personBlockedIn } from "./user-block";
import { DEMO_WORKSPACE_ID } from "./team";
import { wayOpen } from "./practice";
import { practicesUsing } from "./practice-homes";

/** The chat apps that have a Current Workspace. */
export type ChatApp = "slack" | "telegram" | "teams" | "whatsapp";

/** A Workspace as `/workspace` may name it: its id and name, nothing else. */
export type ChatWorkspace = { id: string; name: string };

const TEAM_KEY = /^[A-Z0-9]{3,24}$/;
const isApp = (v: unknown): v is ChatApp => v === "slack" || v === "telegram" || v === "teams" || v === "whatsapp";

/** Where a chat account is: the app, and for Slack its team (Telegram and Teams have none, so no team key). `within`
 * narrows the list to Workspaces the caller has already proven this account for (Teams requires it; Telegram's account
 * is linked per Workspace, so only those can take a value from the chat); it can only remove Workspaces, never add.
 * For WhatsApp `workspaceIds` is what the core read as the Workspaces that use the connection a message came in on (spec
 * 0112, ticket 6) and `teamKey` is `whatsappKeyOf(Organisation id)`: the list is cut to them, and the choice is kept per
 * Organisation. Never from a browser or a message. */
export type ChatPlace = { app: ChatApp; teamKey?: string; within?: readonly string[]; workspaceIds?: string[] };

/** The key under which a person's WhatsApp choice is kept for one Organisation: 24 hex digits of its id, upper case, so
 * a person in two Organisations with a number each keeps a choice for each (it fits the table's `team_key` check). */
export const whatsappKeyOf = (organisationId: string): string => organisationId.replace(/-/g, "").slice(0, 24).toUpperCase();

/** The app and team key as stored, or null when either is not what it should be (untrusted input from a chat message). */
function placeOf(place: ChatPlace): { app: ChatApp; teamKey: string } | null {
  if (!isApp(place.app)) return null;
  if (place.app === "telegram" || place.app === "teams") return place.teamKey ? null : { app: place.app, teamKey: "" };
  if (place.app === "whatsapp") return !place.teamKey ? { app: "whatsapp", teamKey: "" } : TEAM_KEY.test(place.teamKey) ? { app: "whatsapp", teamKey: place.teamKey } : null;
  return typeof place.teamKey === "string" && TEAM_KEY.test(place.teamKey) ? { app: "slack", teamKey: place.teamKey } : null;
}

/** The Workspaces the person may send to from this chat account, now, in a fixed order (first joined first), with
 * nothing but id and name. A Workspace is on the list when the person is a member of it (a Guest too; a Contact has no
 * membership and so none), it is neither importing nor closed, it is not the demo, the app may reach it, and for Slack it
 * belongs to the Organisation that holds the Slack team and uses it (it switched Slack on; on a self-hosted Installation it holds an install on that team itself). An Organisation Admin with no role in a Workspace is offered
 * none of its. Read afresh every time, never cached. */
export async function chatWorkspacesOf(actor: Actor, place: ChatPlace): Promise<ChatWorkspace[]> {
  const at = placeOf(place);
  if (!at || actor.key) return [];
  // Teams has no list without the proof of which Workspaces this chat is linked in.
  if (at.app === "teams" && !place.within) return [];
  let organisationId: string | null = null;
  // Where the Organisation is the Installation's implicit one, each Workspace holds its own install: only those with an active install on this very team use it.
  let installers = new Set<string>();
  // The Practice Workspaces of the person that borrow this Slack team's install (spec 0063): they are offered after the
  // real ones, which keeps the real Workspace the default for a message nobody addressed.
  let practices: string[] = [];
  if (at.app === "slack") {
    // The Organisation that holds this Slack team now: no row, or a revoked one, means nobody may use it.
    // Exactly one holder, else nobody (a team held twice is never guessed at).
    const { data: held } = await db().from("slack_installations").select("organisation_id").eq("team_id", at.teamKey).is("revoked_at", null).limit(2);
    organisationId = held?.length === 1 ? (held[0].organisation_id as string) : null;
    if (!organisationId) return [];
    const { data: own } = await db().from("slack_installations").select("workspace_id").eq("team_id", at.teamKey).is("revoked_at", null);
    installers = new Set((own ?? []).map((r) => r.workspace_id as string));
    const { data: used } = await db().from("workspaces").select("id").eq("organisation_id", organisationId).not("slack_used_at", "is", null);
    practices = await practicesUsing("slack", [...installers, ...(used ?? []).map((r) => r.id as string)]);
  }
  let q = db().from("memberships").select("workspace_id, created_at, workspaces!inner(id, name, organisation_id, slack_used_at, organisations!inner(implicit))").eq("user_id", actor.personId).in("role", ["owner", "admin", "member", "guest"]).is("workspaces.importing_at", null).is("workspaces.closed_by_admin_at", null).neq("workspace_id", DEMO_WORKSPACE_ID);
  if (organisationId) q = q.eq("workspaces.organisation_id", organisationId);
  // WhatsApp: only the Workspaces that use the connection the message came in on (none given, none offered).
  if (at.app === "whatsapp") q = q.in("workspace_id", place.workspaceIds?.length ? place.workspaceIds : ["00000000-0000-0000-0000-000000000000"]);
  const first = await q.order("created_at").order("workspace_id");
  let { data } = first;
  const { error } = first;
  if (error) throw new Error("The Workspaces could not be read.");
  if (practices.length) {
    const more = await db().from("memberships").select("workspace_id, created_at, workspaces!inner(id, name, organisation_id, slack_used_at, organisations!inner(implicit))").eq("user_id", actor.personId).in("role", ["owner", "admin"]).in("workspace_id", practices).is("workspaces.importing_at", null).is("workspaces.closed_by_admin_at", null).order("created_at").order("workspace_id");
    if (more.error) throw new Error("The Workspaces could not be read.");
    // Once each, and after the real Workspaces whatever order they were made in, so a real one stays the default.
    const rows = [...(data ?? []), ...(more.data ?? [])];
    data = [...rows.filter((r) => !practices.includes(r.workspace_id as string)), ...rows.filter((r) => practices.includes(r.workspace_id as string))]
      .filter((r, i, all) => all.findIndex((x) => x.workspace_id === r.workspace_id) === i);
  }
  const out: ChatWorkspace[] = [];
  for (const m of data ?? []) {
    const w = m.workspaces as unknown as { id: string; name: string; slack_used_at: string | null; organisations: { implicit: boolean } | null } | null;
    // Slack is used here only where the Workspace switched it on (hosted), or holds the team itself (self-hosted).
    if (w && at.app === "slack" && !practices.includes(w.id) && !(w.organisations?.implicit ? installers.has(w.id) : Boolean(w.slack_used_at))) continue;
    // A Practice or Showcase Workspace is reached only where its way is open (practice.ts).
    if (!w || (place.within && !place.within.includes(w.id))) continue;
    // An Organisation Block leaves its Workspaces out of the list (the account block cannot reach here: it has no sign-in).
    if (await personBlockedIn(actor.personId, w.id)) continue;
    // Every chat app is a way of a Practice Workspace, offered only while it is switched on (practice.ts).
    if (await wayOpen(w.id, at.app)) out.push({ id: w.id, name: w.name });
  }
  return out;
}

/** The Workspace id a person chose for this place, as stored (not yet checked against any list). For WhatsApp a choice
 * made before it was kept per Organisation sits under the empty key: it is read only when none is kept under the
 * Organisation's own key, and a caller checks it against its list, so a choice from another Organisation is never used. */
export async function storedChoice(personId: string, at: { app: ChatApp; teamKey: string }): Promise<string | null> {
  // Two reads, not one `in`: an empty key does not survive a list filter.
  const read = async (key: string) => (await db().from("chat_current_workspaces").select("current_workspace_id").eq("person_id", personId).eq("app", at.app).eq("team_key", key).maybeSingle()).data;
  const row = (await read(at.teamKey)) ?? (at.app === "whatsapp" && at.teamKey ? await read("") : null);
  return (row?.current_workspace_id as string | undefined) ?? null;
}

/** The Workspace the next unasked value goes to, among those the person may use now: their choice if it is still on the
 * list, else the first Workspace they joined. Null when they have none. The choice is checked against the list on every
 * call, so a Workspace they left or that left Slack is never returned. */
export async function currentChatWorkspace(actor: Actor, place: ChatPlace): Promise<{ workspace: ChatWorkspace; others: ChatWorkspace[] } | null> {
  const at = placeOf(place);
  if (!at) return null;
  const list = await chatWorkspacesOf(actor, place);
  if (!list.length) return null;
  const stored = await storedChoice(actor.personId, at);
  const chosen = list.find((w) => w.id === stored) ?? list[0];
  return { workspace: chosen, others: list.filter((w) => w.id !== chosen.id) };
}

/** What a switch came to. `refused` is the one answer for every cause (never ticked, left, no such Workspace, a chat
 * app that is not used there): it says nothing of whether the Workspace exists. */
export type ChatSwitch = { kind: "switched"; workspace: ChatWorkspace } | { kind: "ambiguous"; numbers: number[] } | { kind: "refused" };

/** Makes one of the person's own Workspaces their Current Workspace. `choice` is a number on the list (1 is the first of
 * `chatWorkspacesOf`) or a Workspace's exact name, case aside; it is matched only among that list, never against any
 * other Workspace. Two with the same name are refused with their numbers. Gives no right: each Workspace checks the
 * person's role again for every value. */
export async function switchChatWorkspace(actor: Actor, place: ChatPlace, choice: unknown): Promise<ChatSwitch> {
  const at = placeOf(place);
  const text = typeof choice === "string" ? choice.trim() : "";
  if (!at || !text || text.length > 200) return { kind: "refused" };
  const list = await chatWorkspacesOf(actor, place);
  let picked: ChatWorkspace | undefined;
  if (/^[1-9][0-9]{0,2}$/.test(text)) picked = list[Number(text) - 1];
  else {
    const same = list.flatMap((w, i) => (w.name.trim().toLowerCase() === text.toLowerCase() ? [i + 1] : []));
    if (same.length > 1) return { kind: "ambiguous", numbers: same };
    picked = same.length ? list[same[0] - 1] : undefined;
  }
  if (!picked) return { kind: "refused" };
  const { error } = await db().from("chat_current_workspaces").upsert({ person_id: actor.personId, app: at.app, team_key: at.teamKey, current_workspace_id: picked.id, set_at: new Date().toISOString() }, { onConflict: "person_id,app,team_key" });
  if (error) throw new Error("The Workspace could not be kept.");
  return { kind: "switched", workspace: picked };
}
