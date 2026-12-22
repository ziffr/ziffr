// What a person needs between two chat messages when they act on what is waiting for them (GLOSSARY: Ask Ziffr, Chat Connection,
// Approval): the numbered list as it was shown, and the one change waiting for a plain "yes". Kept on the server so that nothing a person
// types holds an id or a code. Table `chat_act_state`, written and read by the core with the service role only.
// Security (AGENTS.md rules 2 to 4): every row is scoped to the person, the Workspace and the chat app it was made in, so one person never
// reads or confirms another's, and a row made in one chat app is not read from another. The words are sealed with the Workspace Key.
// A list lives 30 minutes, a confirm 10; a new one ends the older one of its kind. A confirm is used once, in one statement.
import { createHash, randomUUID } from "node:crypto";
import type { Actor } from "./actor";
import { db } from "./db";
import { workspaceCipher } from "./workspace-keys";

const TABLE = "chat_act_state";
const LIST_MINUTES = 30;
const CONFIRM_MINUTES = 10;
type App = "slack" | "teams" | "telegram" | "whatsapp";
/** One line of a stored list: the number shown, what kind of item it is and the Action behind it. */
export type ListedItem = { n: number; kind: "approval" | "task" | "question" | "answered"; actionId: number };
/** The one change waiting for a yes. */
export type PendingChange = { actionId: number; verb: "done" | "close" | "approve" | "reply" | "send_back"; body: string; language: "en" | "de" };

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
const seal = async (ws: string, id: string, value: unknown) => (await workspaceCipher(ws)).seal({ table: TABLE, column: "args", row: id }, JSON.stringify(value));
async function open<T>(ws: string, id: string, sealed: string): Promise<T | null> {
  const text = (await workspaceCipher(ws)).open({ table: TABLE, column: "args", row: id }, sealed);
  if (text === null) return null;
  try { return JSON.parse(text) as T; } catch { return null; }
}

/** A short hash of what was shown for a change: if what would be shown now hashes differently, the yes is refused. */
export const shownHash = (parts: unknown[]): string => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);

async function put(actor: Actor, app: App, kind: "list" | "confirm", args: unknown, hash: string | null, minutes: number): Promise<void> {
  const id = randomUUID();
  // A failed "end the old one" must not go on: two open rows of one kind would let an old confirm outlive the new one.
  const ended = await db().from(TABLE).update({ state: "ended" }).eq("person_id", actor.personId).eq("app", app).eq("kind", kind).eq("state", "open");
  if (ended.error) throw new Error("The list could not be kept.");
  const { error } = await db().from(TABLE).insert({ id, workspace_id: actor.workspaceId, person_id: actor.personId, app, kind, args: await seal(actor.workspaceId, id, args), shown_hash: hash, expires_at: inMinutes(minutes) });
  if (error) throw new Error("The list could not be kept.");
}

/** Keeps the list as it was shown to this person in this chat app (the numbers and the Actions behind them). */
export const keepList = (actor: Actor, app: App, items: ListedItem[]) => put(actor, app, "list", items, null, LIST_MINUTES);

/** The list this person was last shown in this chat app, or null when none is kept or it ran out. */
export async function shownList(actor: Actor, app: App): Promise<ListedItem[] | null> {
  const { data } = await db().from(TABLE).select("id, args").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("app", app).eq("kind", "list").eq("state", "open").gt("expires_at", new Date().toISOString()).maybeSingle();
  return data ? open<ListedItem[]>(actor.workspaceId, data.id, data.args) : null;
}

/** Keeps the one change that waits for a yes, with the hash of what was shown; it replaces an older one. */
export const keepChange = (actor: Actor, app: App, change: PendingChange, hash: string) => put(actor, app, "confirm", change, hash, CONFIRM_MINUTES);

/** The change waiting for this person's yes in this chat app, or null (none, ended or ran out). It is not used up by reading. */
export async function pendingChange(actor: Actor, app: App): Promise<{ id: string; change: PendingChange; hash: string } | null> {
  const { data } = await db().from(TABLE).select("id, args, shown_hash").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("app", app).eq("kind", "confirm").eq("state", "open").gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!data?.shown_hash) return null;
  const change = await open<PendingChange>(actor.workspaceId, data.id, data.args);
  return change ? { id: data.id, change, hash: data.shown_hash } : null;
}

/** Uses the waiting change up, once: true for the one call that got it, false for any other (two yes at once act once). */
export async function useChange(id: string): Promise<boolean> {
  // An error leaves `data` empty: a yes that cannot be recorded as used confirms nothing (fail closed).
  const { data } = await db().from(TABLE).update({ state: "used" }).eq("id", id).eq("kind", "confirm").eq("state", "open").gt("expires_at", new Date().toISOString()).select("id");
  return (data?.length ?? 0) === 1;
}

/** Cancels this person's waiting change in this chat app (any message that is not a yes does). */
export async function cancelChange(actor: Actor, app: App): Promise<void> {
  const { error } = await db().from(TABLE).update({ state: "ended" }).eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("app", app).eq("kind", "confirm").eq("state", "open");
  if (error) throw new Error("Could not cancel the waiting change");
}
