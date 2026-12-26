// Held Sending (GLOSSARY: Held Sending, Tester; spec 0136, ticket #3662): a Workspace that holds what goes out sends
// nothing to anyone but its testers. The rule lives in the open code so that it stays on when a plan ends or the paid
// folder is removed: every way out asks here (practice.ts `heldBack`, user-block.ts `sendingHeldBack`).
// A Workspace that holds Demo Data holds what goes out too, so nothing made up leaves; only its View Links are still
// served, with a line that says so.
// This module only reads; the settings are changed in held-sending-settings.ts.
import { db } from "./db";

/** What a person reads beside a message that was kept. */
export const HELD = "Held: this Workspace holds what goes out or demo data, and this person is not one of its testers.";

/** What a person is told when something is refused because the Workspace holds what goes out. */
export const HELD_REFUSED = "This Workspace holds what goes out or demo data, so nothing reaches anyone but its testers. An Owner can turn the hold off, or remove the demo data, under Settings, Workspace.";

/** The ways that are messages to one person or account: a tester may be reached by them. */
const MESSAGES: ReadonlySet<string> = new Set(["email", "slack", "telegram", "teams", "whatsapp"]);
/** Links that are read by the person who made them: a tester may make and read their own. */
const OWN_LINKS: ReadonlySet<string> = new Set(["calendar_link", "spreadsheet_link"]);
/** Not the Workspace's content going out: the person's own dealings with Ziffr, and the Workspace's own model. */
const NOT_OUTWARD: ReadonlySet<string> = new Set(["billing", "feedback", "marketplace_report", "ask_ziffr"]);

/** Who a way out would reach. `setup` marks the connecting of a chat app, which sends nothing to anyone by itself. */
export type HeldReaches = { recipientId?: string; destination?: string; setup?: boolean };

/** Whether a Workspace holds what goes out (`on`), whether an Owner switched that on (`set`; without it Demo Data is why,
 * and there are no testers), whether it holds Demo Data (`demo`), and who its testers are. Throws when it cannot be read, so nothing leaves. */
export async function holdOf(workspaceId: string): Promise<{ on: boolean; set: boolean; demo: boolean; testers: string[] }> {
  const { data, error } = await db().from("workspaces").select("hold_sending, hold_testers, kit_demo_data_at").eq("id", workspaceId).maybeSingle();
  if (error) throw new Error("Whether this Workspace holds what goes out could not be read, so nothing was sent.");
  const set = data?.hold_sending === true;
  const demo = Boolean(data?.kit_demo_data_at);
  return { on: set || demo, set, demo, testers: demo ? [] : ((data?.hold_testers as string[] | null) ?? []) };
}

/** Those of the testers who are still Members: a tester who left is not one. */
async function stillMembers(workspaceId: string, testers: string[]): Promise<Set<string>> {
  if (!testers.length) return new Set();
  const { data, error } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).in("user_id", testers);
  if (error) throw new Error("The testers could not be read, so nothing was sent.");
  return new Set((data ?? []).map((r) => r.user_id as string));
}

const same = (a: unknown, b: string) => String(a ?? "").trim().toLowerCase() === b.trim().toLowerCase();

/** Whether an address or chat account belongs to one of these people. */
async function isAccountOf(workspaceId: string, way: string, destination: string, people: string[]): Promise<boolean> {
  if (way === "email") {
    const { addressIn } = await import("./mail");
    return (await Promise.all(people.map((p) => addressIn(workspaceId, p)))).some((a) => a !== null && same(a, destination));
  }
  const links = async (table: string, columns: string) => {
    const { data, error } = await db().from(table).select(columns).eq("workspace_id", workspaceId).in("person_id", people);
    if (error) throw new Error("The testers' accounts could not be read, so nothing was sent.");
    return (data ?? []) as unknown as Record<string, unknown>[];
  };
  if (way === "telegram") return (await links("telegram_links", "chat_id")).some((l) => same(l.chat_id, destination));
  if (way === "slack") return (await links("slack_links", "team_id, slack_user_id")).some((l) => same(`${l.team_id}:${l.slack_user_id}`, destination));
  if (way === "teams") return (await links("teams_links", "tenant_id, teams_user_id")).some((l) => same(`${l.tenant_id}:${l.teams_user_id}`, destination));
  if (way === "whatsapp") return (await links("whatsapp_links", "wa_index")).some((l) => same(l.wa_index, destination));
  return false;
}

/** Whether a held Workspace keeps this back from leaving by this way. False for a Workspace that holds nothing. */
export async function holdsBack(workspaceId: string, way: string, reaches: HeldReaches = {}): Promise<boolean> {
  if (NOT_OUTWARD.has(way)) return false;
  const hold = await holdOf(workspaceId);
  // A View Link stays while there is Demo Data: its page says that the numbers are made up.
  if (way === "view_link" ? !hold.set : !hold.on) return false;
  const message = MESSAGES.has(way);
  if (message && reaches.setup) return false;
  if (!message && !OWN_LINKS.has(way)) return true;
  const testers = [...(await stillMembers(workspaceId, hold.testers))];
  if (reaches.recipientId) return !testers.includes(reaches.recipientId);
  if (!message || !reaches.destination || !testers.length) return true;
  return !(await isAccountOf(workspaceId, way, reaches.destination, testers));
}

/** Whether a message to this person is kept back because the Workspace holds what goes out. */
export async function holdsPerson(workspaceId: string, personId: string): Promise<boolean> {
  const hold = await holdOf(workspaceId);
  return hold.on && !(await stillMembers(workspaceId, hold.testers)).has(personId);
}
