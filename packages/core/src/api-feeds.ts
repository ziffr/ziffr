// Creating, renaming and deleting Feeds for programs (GLOSSARY: Feed, Feed Key, Access Key; spec 0082, ticket #1733). A key
// with "feeds:write" does what Settings does, through the very functions it uses (feeds.ts): the same rule that only an
// Owner or Admin manages Feeds, the same limits, the same Audit Log. A Feed is an intake point, so the scope is key-only:
// a program's key, never an assistant's, and only while its creator is an Owner or Admin. The Feed's owner is the key's
// creator (`created_by`). A Feed made this way has NO key: a Feed Key is made by a person in the app, because a key must
// never make keys. Deleting is what the app does: the Feed's keys stop at once and its Submitter rows go; its values stay.
import { auditedAsKey } from "./audit-log";
import { assertScope, Forbidden, Refused, type KeyActor } from "./actor";
import { db } from "./db";
import { createFeed, deleteFeed, renameFeed } from "./feeds";

/** What a program is told after making a Feed: it has no key yet, and a key is not made through a key. */
export const FEED_HAS_NO_KEY = "This Feed has no key yet. A person makes one in Ziffr, on the Team page; a key cannot make keys.";

/** Longest Feed name a key may send: more than a Feed's name can be (80 after cleaning), so nothing larger is ever handled. */
const MAX_NAME = 200;
/** A Feed's id as createFeed makes it; anything else is not a Feed's id, said as not found. */
const FEED_ID = /^feed-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Refuses what is not a live program key of an Owner or Admin with the scope (the database also refuses an assistant's row with it). */
async function assertMay(actor: KeyActor): Promise<void> {
  assertScope(actor, "feeds:write");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins create, rename and delete Feeds.");
  const { data: key } = await db().from("access_keys").select("kind, revoked_at").eq("id", Number(actor.key.id)).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!key || key.kind !== "program" || key.revoked_at) throw new Forbidden();
}

/** The key's creator as a signed-in person (no key): the app's own functions refuse a key outright, and act as the person. */
const asCreator = (actor: KeyActor) => ({ personId: actor.personId, workspaceId: actor.workspaceId, role: actor.role });

/** Does the work as the key's creator, and what it records in the Audit Log names the key: a leaked key's actions never look like the person's own. */
const asKey = <T>(actor: KeyActor, work: (creator: ReturnType<typeof asCreator>) => Promise<T>): Promise<T> => auditedAsKey(Number(actor.key.id), () => work(asCreator(actor)));

function feedId(id: unknown): string {
  if (typeof id !== "string" || !FEED_ID.test(id)) throw new Forbidden();
  return id;
}

function feedName(name: unknown): string {
  if (typeof name !== "string" || name.length > MAX_NAME) throw new Refused("Send the Feed's name, at most 200 characters.");
  return name;
}

/** Makes a Feed as the key's creator (scope feeds:write), who owns it. It has no Feed Key: answers its id, its name and
 * that a person makes the key in the app. */
export async function createFeedWithKey(actor: KeyActor, name: unknown): Promise<{ id: string; name: string; note: string }> {
  await assertMay(actor);
  const given = feedName(name);
  const { id } = await asKey(actor, (c) => createFeed(c, given));
  const { data } = await db().from("feeds").select("name").eq("person_id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  return { id, name: (data?.name as string | undefined) ?? given.trim().replace(/\s+/g, " ").slice(0, 80), note: FEED_HAS_NO_KEY };
}

/** Renames a Feed of the Workspace (scope feeds:write); its values show the new name. A Feed that is not there, or is deleted, is not found. */
export async function renameFeedWithKey(actor: KeyActor, id: unknown, name: unknown): Promise<{ id: string; name: string }> {
  await assertMay(actor);
  const feed = feedId(id);
  const given = feedName(name);
  await asKey(actor, (c) => renameFeed(c, feed, given));
  const { data } = await db().from("feeds").select("name").eq("person_id", feed).eq("workspace_id", actor.workspaceId).maybeSingle();
  return { id: feed, name: (data?.name as string | undefined) ?? given };
}

/** Deletes a Feed of the Workspace (scope feeds:write): its keys stop at once, it stops being a Submitter of any Metric, and the
 * values it sent stay with its name. Cannot be undone through the API. Answers the id. */
export async function deleteFeedWithKey(actor: KeyActor, id: unknown): Promise<{ removed: string }> {
  await assertMay(actor);
  const feed = feedId(id);
  await asKey(actor, (c) => deleteFeed(c, feed));
  return { removed: feed };
}
