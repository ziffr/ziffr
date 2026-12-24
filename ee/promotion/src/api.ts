// Promotion for keys (spec 0136; GLOSSARY: Promotion, Access Key): an assistant lists Promotions and previews one so it
// can propose it. No key applies or undoes: a person does that on screen, signed in, so there is no such call here.
//
// What a key is told is what its person may see on screen: names, ids and definition words. The preview's token (which
// only applying needs), lineage ids and journals stay on the server.
import { actorOfKey, KEY_ROW } from "@ziffr/core/access-keys";
import { admitCall, recordCall } from "@ziffr/core/access-log";
import { assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor, type Scope } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { paced, promotionEnds } from "./access";
import type { PartRef } from "./kinds";
import { comparison, type PromotionPreview } from "./preview";
import { listPromotions, type PromotionRecord } from "./undo";

/** What a key needs in a Workspace to be told about its Promotions: a preview shows definitions of all of these. */
const NEEDED: Scope[] = ["promotions:propose", "metrics:read", "dashboards:read", "decks:read"];

/** The person behind the key, after the key's scopes are checked. `creatorOf` keeps `viaKey`, so the key's limits hold
 * in everything read for it. */
function person(actor: KeyActor): Actor {
  for (const scope of NEEDED) assertScope(actor, scope);
  return creatorOf(actor);
}

type KeyRow = Parameters<typeof actorOfKey>[0];

/** The other Workspaces the same connection reaches with every needed scope, with each one's key row. Every key passes
 * the rules any key follows (`actorOfKey`: ended, Guest, blocked, Practice, trial). A program's Access Key reaches only its own. */
async function connected(actor: KeyActor): Promise<Map<string, KeyRow>> {
  const found = new Map<string, KeyRow>();
  const { data: key } = await db().from("access_keys").select("connection_id, created_by").eq("id", Number(actor.key.id)).maybeSingle().throwOnError();
  if (!key?.connection_id || key.created_by !== actor.personId) return found;
  const { data } = await db().from("access_keys").select(KEY_ROW).eq("connection_id", key.connection_id).eq("created_by", actor.personId)
    .eq("kind", "assistant").neq("workspace_id", actor.workspaceId).throwOnError();
  for (const row of data ?? []) {
    const other = await actorOfKey(row, { touch: false });
    if (other && !("feed" in other) && NEEDED.every((s) => other.key.scopes.includes(s))) found.set(other.workspaceId, row);
  }
  return found;
}

/** The key's Workspace's Promotion history and where this connection can preview a Promotion to. */
export async function readPromotionsWithKey(actor: KeyActor): Promise<{ targets: { id: string; name: string }[]; items: PromotionRecord[] }> {
  const owner = person(actor);
  const reached = await connected(actor);
  const items = await listPromotions(owner, { read: true, named: new Set(reached.keys()) });
  const targets: { id: string; name: string }[] = [];
  for (const id of reached.keys()) {
    try {
      const ends = await promotionEnds(owner, id, { read: true });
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

/** The other Workspace's key has made its calls for this minute. */
export class TargetLimited extends Error {
  constructor(readonly retryAfter: number) {
    super(`Too many calls in the other Workspace; try again in ${retryAfter} seconds.`);
  }
}

/** Compares the key's Workspace with another one the same connection reaches. It changes nothing. */
export async function previewPromotionWithKey(actor: KeyActor, input: { target: string; parts?: PartRef[] }): Promise<KeyPreview> {
  const owner = person(actor);
  // The same answer whether the Workspace exists or not.
  const row = (await connected(actor)).get(input.target);
  if (!row) {
    throw new Forbidden("This connection does not reach that Workspace with Prepare Promotions, Read metrics, Read dashboards and Read decks.");
  }
  // A preview is a use of the target's key too: within its limit, and in that Workspace's Access Log, which is not told
  // where it was compared from.
  const there = await actorOfKey(row);
  if (!there || "feed" in there) throw new Forbidden();
  const admitted = await admitCall(there);
  const log = (status: number) => recordCall(there, { method: "POST", path: "/api/v1/promotions/preview", status });
  if (!admitted.ok) {
    await log(429);
    throw new TargetLimited(admitted.retryAfter);
  }
  let status = 422;
  try {
    const { view } = await paced(owner, () => comparison(owner, { targetWorkspaceId: input.target, parts: input.parts }, { read: true }));
    const { token: _token, ...preview } = view;
    status = 200;
    return preview;
  } finally {
    await log(status);
  }
}
