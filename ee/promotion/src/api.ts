// Promotion for keys (spec 0136; GLOSSARY: Promotion, Access Key): an assistant lists Promotions and previews one so it
// can propose it. No key applies or undoes: a person does that on screen, signed in, so there is no such call here.
//
// What a key is told is what its person may see on screen: names, ids and definition words. The preview's token (which
// only applying needs), lineage ids and journals stay on the server.
import { assertScope, Forbidden, Refused, type Actor, type KeyActor, type Scope } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { paced, promotionEnds } from "./access";
import type { PartRef } from "./kinds";
import { comparison, type PromotionPreview } from "./preview";
import { listPromotions, type PromotionRecord } from "./undo";

/** What a key needs in a Workspace to be told about its Promotions: a preview shows definitions of all of these. */
const NEEDED: Scope[] = ["promotions:propose", "metrics:read", "dashboards:read", "decks:read"];

/** The person behind the key, as an Owner: the key's limits are checked here first, since no key passes the screens' own gate. */
function person(actor: KeyActor): Actor {
  for (const scope of NEEDED) assertScope(actor, scope);
  return { workspaceId: actor.workspaceId, personId: actor.personId, role: actor.role };
}

/** The other Workspaces the same connection reaches with every needed scope. A program's Access Key reaches only its own. */
async function connected(actor: KeyActor): Promise<string[]> {
  const { data: key } = await db().from("access_keys").select("connection_id, created_by").eq("id", Number(actor.key.id)).maybeSingle().throwOnError();
  if (!key?.connection_id || key.created_by !== actor.personId) return [];
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await db().from("access_keys").select("workspace_id, scopes").eq("connection_id", key.connection_id).eq("created_by", actor.personId)
    .eq("kind", "assistant").is("revoked_at", null).gte("expires_on", today).neq("workspace_id", actor.workspaceId).throwOnError();
  return (data ?? []).filter((k) => NEEDED.every((s) => (k.scopes as string[]).includes(s))).map((k) => k.workspace_id as string);
}

/** The key's Workspace's Promotion history and where this connection can preview a Promotion to. */
export async function readPromotionsWithKey(actor: KeyActor): Promise<{ targets: { id: string; name: string }[]; items: PromotionRecord[] }> {
  const owner = person(actor);
  const items = await listPromotions(owner);
  const targets: { id: string; name: string }[] = [];
  for (const id of await connected(actor)) {
    try {
      const ends = await promotionEnds(owner, id);
      targets.push({ id, name: ends.names.target });
    } catch (e) {
      // Not a Workspace this one can promote into: left out, without saying why.
      if (!(e instanceof Forbidden || e instanceof Refused)) throw e;
    }
  }
  return { targets, items };
}

/** A preview as a key is given it: without the token that applying needs. */
export type KeyPreview = Omit<PromotionPreview, "token">;

/** Compares the key's Workspace with another one the same connection reaches. It changes nothing. */
export async function previewPromotionWithKey(actor: KeyActor, input: { target: string; parts?: PartRef[] }): Promise<KeyPreview> {
  const owner = person(actor);
  // The same answer whether the Workspace exists or not.
  if (!(await connected(actor)).includes(input.target)) {
    throw new Forbidden("This connection does not reach that Workspace with Prepare Promotions, Read metrics, Read dashboards and Read decks.");
  }
  const { view } = await paced(owner, () => comparison(owner, { targetWorkspaceId: input.target, parts: input.parts }));
  const { token: _token, ...preview } = view;
  return preview;
}
