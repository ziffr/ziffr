// Practice Workspaces (spec 0063, spec 0129; GLOSSARY: Practice Workspace, Inbox, Made-up Person): nothing leaves one. Every
// message it would send stays in Ziffr and comes to the Inbox of the person it was made for (practice-inbox.ts). Every place
// that sends, or that would let somebody else in, asks here first. It fails closed: a question that cannot be answered sends
// nothing. The database holds the same rule where it can see it (practice_allows).
// What may leave, and nothing more: View Links, Calendar Links and Spreadsheet Links the person makes. No email, chat message,
// Webhook, connection, Access Key or MCP use.
import { Forbidden } from "./actor";
import { db } from "./db";
import { HELD_REFUSED, holdOf, holdsBack } from "./held-sending";
import { ServerFault } from "./server-fault";
import { showcaseOnly } from "./showcase-switch";

/** Why a Delivery of a Practice Workspace stays in the Outbox, as the Outbox says it. */
export const PRACTICE_HELD = "Nordwind Workspace: nothing is sent.";
/** The refusal of something that would reach somebody else from a Practice Workspace, or let them in. */
export const PRACTICE_REFUSED = "This is a Nordwind Workspace: nothing is sent or connected from it, and nobody can be let in. Its messages come to your Inbox.";
/** The refusal of the same in a Showcase Workspace, where not even a way to oneself exists. */
export const SHOWCASE_REFUSED = "This is a Showcase Workspace: nothing is sent from it or connected to it, and nobody can be let in.";

/** Thrown where a person asks for something a Practice Workspace does not do; its message is for people. */
export class PracticeRefused extends Forbidden {
  constructor(message = PRACTICE_REFUSED) {
    super(message);
    this.name = "PracticeRefused";
  }
}

/** The ways something can leave a Workspace, or somebody can look into it from outside. A new way is added here, so it
 * has to be named by whoever adds it. */
export type WayOut = "email" | "slack" | "telegram" | "teams" | "whatsapp" | "webhook" | "invitation" | "release" | "view_link" | "calendar_link" | "spreadsheet_link" | "billing" | "feedback" | "marketplace_report" | "marketplace_signal" | "marketplace_publish" | "partner_lead" | "ask_ziffr";

/** The chat and email ways a message can go by to a person. */
export const SELF_WAYS = ["email", "slack", "telegram", "teams", "whatsapp"] as const;
/** One of the ways to oneself. */
export type SelfWay = (typeof SELF_WAYS)[number];

/** Who something would reach, where the place that sends knows it. */
export type Reaches = {
  /** The person a message is for, or who made the Webhook. */
  recipientId?: string;
  /** Connecting a chat app, which sends nothing to anyone by itself. */
  setup?: boolean;
  /** Where a message would really go: the email address, "team:user" on Slack, the chat id on Telegram. */
  destination?: string;
};

// Whom a Workspace was made for, and whether it belongs to a Showcase, never change (the database refuses to change either
// mark), so an answer read once holds for as long as the process runs. Only answers about a Workspace that exists are kept.
const known = new Map<string, { madeFor: string | null; showcase: boolean }>();
const KEPT = 10_000;

async function marks(workspaceId: string): Promise<{ madeFor: string | null; showcase: boolean } | undefined> {
  const before = known.get(workspaceId);
  if (before !== undefined) return before;
  const { data, error } = await db().from("workspaces").select("practice_for, showcase_id").eq("id", workspaceId).maybeSingle();
  if (error) throw new ServerFault("Whether this Workspace may send could not be read, so nothing was sent.");
  if (!data) return undefined;
  const marked = { madeFor: (data.practice_for as string | null) ?? null, showcase: ((data.showcase_id as string | null) ?? null) !== null };
  if (known.size >= KEPT) known.clear();
  known.set(workspaceId, marked);
  return marked;
}

/** Whom a Practice Workspace was made for; null for an ordinary Workspace; "" for one that is gone, which counts as
 * made for nobody. Throws when it cannot be read. */
export async function practiceFor(workspaceId: string): Promise<string | null> {
  const m = await marks(workspaceId);
  return m ? m.madeFor : "";
}

/** Whether a Workspace belongs to a Showcase (spec 0098): made up by the Showcase Runner for showing Ziffr, and, unlike a
 * Practice Workspace, nothing at all leaves it or lets anyone in, not even to the Installation Admin who owns it. */
export async function isShowcaseWorkspace(workspaceId: string): Promise<boolean> {
  return (await marks(workspaceId))?.showcase === true;
}

/** Whether a Workspace is a Practice Workspace (one that is gone counts as one: nothing is sent for it). */
export async function isPracticeWorkspace(workspaceId: string): Promise<boolean> {
  return (await practiceFor(workspaceId)) !== null;
}

/** Whether a Workspace is a Practice or a Showcase Workspace (or gone): the places that give no allowance, no banner and no
 * outside address to either ask this. What differs between the two is asked of `heldBack` and `wayOpen`. */
export async function isPracticeOrShowcase(workspaceId: string): Promise<boolean> {
  const m = await marks(workspaceId);
  return !m || m.madeFor !== null || m.showcase;
}

/** An address or account as it is recorded and compared. */
export const asDestination = (value: string): string => value.trim().toLowerCase();

/** The address the sign-in service holds as verified for a person now, or null. Never the one a profile merely says. */
export async function verifiedSignInAddress(personId: string): Promise<string | null> {
  const { data: profile, error } = await db().from("profiles").select("auth_user_id").eq("id", personId).maybeSingle();
  if (error) throw new ServerFault("The sign-in address could not be read, so nothing was sent.");
  if (!profile?.auth_user_id) return null;
  const { data, error: failed } = await db().auth.admin.getUserById(profile.auth_user_id as string);
  if (failed) throw new ServerFault("The sign-in address could not be read, so nothing was sent.");
  const user = data?.user;
  return user?.email && user.email_confirmed_at ? asDestination(user.email) : null;
}

/** Whether a way is open in a Workspace at all: always in an ordinary one, never in a Practice or Showcase Workspace, whose
 * messages stay in its Inbox. What connects or hands out a bot asks this; what sends asks `heldBack`. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- callers still name the way
export async function wayOpen(workspaceId: string, _way: SelfWay): Promise<boolean> {
  if (await isShowcaseWorkspace(workspaceId)) return false;
  return (await practiceFor(workspaceId)) === null;
}

/** What a person is told when a code is used by an account that is not theirs (spec 0063). */
export const PRACTICE_NOT_YOURS = "This account's email is not the address you signed in to Ziffr with, so it was not linked. A Nordwind Workspace only links your own account: make a new code and send it from your own account.";

/** Whether a chat account is the person's own: one of the addresses the chat app names for it is the address they signed
 * in to Ziffr with (verified). A code proves only who typed it, so a Practice Workspace asks this as well. Fails closed. */
export async function accountIsPersons(personId: string, addresses: Array<string | null | undefined>): Promise<boolean> {
  const own = (await verifiedSignInAddress(personId))?.trim().toLowerCase();
  return Boolean(own) && addresses.some((a) => typeof a === "string" && a.trim().toLowerCase() === own);
}

/** Whether a chat way is closed to a person in a Workspace, for the steps before anything is sent (linking an account,
 * answering a link code): the Showcase-only Installation, a Showcase Workspace, or a Practice Workspace where the way is
 * not switched on, or for anyone but its person. Where a message would go is compared again by `heldBack` when it is sent. */
export async function wayClosed(workspaceId: string, way: SelfWay, recipientId?: string): Promise<boolean> {
  if (showcaseOnly()) return true;
  return !(recipientId === undefined ? await wayOpen(workspaceId, way) : await mayQueue(workspaceId, way, recipientId));
}

/** Whether a new message to this person by this way may be queued: in a Practice Workspace it is kept for the Inbox instead. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- callers still name the way and the person
export async function mayQueue(workspaceId: string, _way: SelfWay, _recipientId: string): Promise<boolean> {
  return (await wayOpen(workspaceId, _way));
}

/** Whether a Practice Workspace may do this: only the Links the person makes. Everything else is held back. */
function allowed(way: WayOut, madeFor: string): boolean {
  return Boolean(madeFor) && (way === "view_link" || way === "calendar_link" || way === "spreadsheet_link");
}

/** Whether this must not leave the Workspace by this way. Asked where it would leave, with who and where it would reach.
 * Throws, so nothing leaves, when it cannot be answered. */
export async function heldBack(workspaceId: string, way: WayOut, reaches: Reaches = {}): Promise<boolean> {
  // A Showcase-only Installation allows no way out for any Workspace (spec 0101 decision 30).
  if (showcaseOnly()) return true;
  // A Showcase Workspace allows no way out at all: not a View Link, not a Webhook, not a message to its own owner.
  const m = await marks(workspaceId);
  if (m?.showcase) return true;
  const madeFor = m ? m.madeFor : "";
  if (madeFor !== null && !allowed(way, madeFor)) return true;
  return holdsBack(workspaceId, way, reaches);
}

/** Whether Ziffr may answer a chat that wrote to it: in a Practice Workspace only the account recorded for its person,
 * never whoever else writes to the bot. */
export async function mayAnswer(workspaceId: string, way: "slack" | "telegram" | "teams" | "whatsapp", destination: string): Promise<boolean> {
  if (showcaseOnly()) return false;
  if (await isShowcaseWorkspace(workspaceId)) return false;
  const madeFor = await practiceFor(workspaceId);
  return !(await heldBack(workspaceId, way, madeFor === null ? { destination } : { recipientId: madeFor, destination }));
}

/** Refuses, in plain words, what a Practice Workspace does not do. */
export async function assertMayLeave(workspaceId: string, way: WayOut, reaches: Reaches = {}): Promise<void> {
  if (!(await heldBack(workspaceId, way, reaches))) return;
  if (showcaseOnly() || (await isShowcaseWorkspace(workspaceId))) throw new PracticeRefused(SHOWCASE_REFUSED);
  throw new PracticeRefused((await holdOf(workspaceId)).on ? HELD_REFUSED : PRACTICE_REFUSED);
}

/** Refuses to set up a way a Practice or Showcase Workspace does not have, in plain words. */
export async function assertWayOpen(workspaceId: string, way: SelfWay): Promise<void> {
  if (await isShowcaseWorkspace(workspaceId)) throw new PracticeRefused(SHOWCASE_REFUSED);
  if (!(await wayOpen(workspaceId, way))) throw new PracticeRefused(PRACTICE_REFUSED);
}

/** Whether an address is under the reserved name .invalid, which can never be routed: a made-up person's address. The
 * mail transport takes none, whichever Workspace or none it comes from. */
export function neverRouted(address: string): boolean {
  const domain = String(address).slice(String(address).lastIndexOf("@") + 1).trim().toLowerCase().replace(/[.>\s]+$/, "");
  return domain === "invalid" || domain.endsWith(".invalid");
}
