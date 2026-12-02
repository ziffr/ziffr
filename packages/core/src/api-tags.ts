// Renaming and merging Tags for programs (GLOSSARY: Tag, Access Key; spec 0038, spec 0082, ticket #1734). A key with
// "tags:write" does what the Tags page does, through the very functions it uses (tags.ts): the same rules for who may, the
// same limits, the same Audit Log. Only a program's key, and only while its creator is an Owner or Admin: a merge changes
// what several people see under a Tag, so no assistant holds the scope (KEY_ONLY_SCOPES). A key names a Tag by its words,
// as the API lists Tags by name; the Tag is found only among those its creator sees, so a Tag that exists only on Metrics
// they cannot see is not found, the same as one that does not exist. The answer names only Tags the creator sees. Deleting
// a Tag has no function here: it stays on the Tags page.
import { assertScope, Forbidden, Refused, type KeyActor } from "./actor";
import { db } from "./db";
import { mergeTags, renameTag } from "./tags";
import { normaliseTagName, tagKey } from "./tag-names";
import { tagSight, type VisibleTag } from "./tag-sight";

/** Longest Tag word a key may send in a request: more than any Tag can be, so nothing larger is ever compared. */
const MAX_WORD = 100;

/** Refuses what is not a live program key of an Owner or Admin with the scope (the database also refuses an assistant's row with it). */
async function assertMay(actor: KeyActor): Promise<void> {
  assertScope(actor, "tags:write");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins rename and merge Tags.");
  const { data: key } = await db().from("access_keys").select("kind, revoked_at").eq("id", Number(actor.key.id)).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!key || key.kind !== "program" || key.revoked_at) throw new Forbidden();
}

/** The Tag the key's creator sees under these words (capitals and spaces do not matter); Forbidden, said as not found, for none. */
function find(tags: VisibleTag[], words: unknown): VisibleTag {
  if (typeof words !== "string" || !words.trim() || words.length > MAX_WORD) throw new Refused("Send a Tag's words, at most 100 characters.");
  const tag = tags.find((t) => tagKey(t.name) === tagKey(normaliseTagName(words)));
  if (!tag) throw new Forbidden();
  return tag;
}

/** Renames a Tag for the whole Workspace as the key's creator (scope tags:write). A word another Tag they see already has is
 * refused (merge instead); the new name is checked as typed in the app. Answers the name the Tag has now. */
export async function renameTagWithKey(actor: KeyActor, name: unknown, newName: unknown): Promise<{ name: string }> {
  await assertMay(actor);
  const creator = { personId: actor.personId, workspaceId: actor.workspaceId, role: actor.role };
  const tag = find((await tagSight(creator)).tags, name);
  if (typeof newName !== "string" || newName.length > MAX_WORD) throw new Refused("Send the new words, at most 100 characters.");
  return renameTag(creator, tag.id, newName);
}

/** Moves every Metric of one Tag to another and removes the first, as the key's creator (scope tags:write); both must be Tags
 * they see. Answers the two names and how many Metrics they saw on the first Tag: nothing about Metrics they cannot see. */
export async function mergeTagsWithKey(actor: KeyActor, from: unknown, into: unknown): Promise<{ from: string; into: string; metrics: number }> {
  await assertMay(actor);
  const creator = { personId: actor.personId, workspaceId: actor.workspaceId, role: actor.role };
  const seen = (await tagSight(creator)).tags;
  const a = find(seen, from);
  const b = find(seen, into);
  const { metrics } = await mergeTags(creator, a.id, b.id);
  return { from: a.name, into: b.name, metrics };
}
