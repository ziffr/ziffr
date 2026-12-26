// Kit Offers sent by a program (GLOSSARY: Kit Offer, Access Key; spec 0005, ticket T8): a Workspace's own repository pushes a
// kit with a key of the scope kits:offer. Nothing is installed or updated: an Owner or Admin accepts it in the app
// (offers.ts). Security: the key lies in another system, so it only offers and reads its own offers; everything it sends is
// untrusted and checked here by the kit check.
import { assertScope, creatorOf, Forbidden, type KeyActor } from "@ziffr/core/actor";
import { audit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { refuseInDemo } from "@ziffr/core/demo";
import { assertFeature } from "@ziffr/core/feature-access";
import { checkKit } from "@ziffr/pack";
import { COLUMNS, facts, MAX_OPEN, RESERVED, type KitOfferFacts } from "./offers";

/** The most past and waiting offers a key is told about. */
const LISTED = 100;

/** A kits:offer key whose creator is still an Owner or Admin, in a Workspace that has Kit Tools; checked on every call. */
async function assertOfferKey(actor: KeyActor) {
  assertScope(actor, "kits:offer");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("The key's creator is no longer an Owner or Admin, so it offers nothing.");
  refuseInDemo(actor);
  await assertFeature(creatorOf(actor), "kit_tools");
}

/** The pack.json of a request body `{ pack }`, as the file's text; anything else in the body is refused, not dropped. */
function packText(input: unknown): string {
  const body = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : null;
  if (!body || Object.keys(body).some((k) => k !== "pack")) throw new Error('Send {"pack": …} with the kit\'s pack.json and nothing else.');
  const pack = body.pack;
  if (typeof pack === "string") return pack;
  if (!pack || typeof pack !== "object" || Array.isArray(pack)) throw new Error('"pack" is the kit\'s pack.json, as an object or as text.');
  try {
    return JSON.stringify(pack);
  } catch {
    throw new Error("The pack.json is nested too deeply.");
  }
}

/** Offers a kit to the key's own Workspace. An offer of the same kit by a key that still waits is replaced. */
export async function offerKitWithKey(actor: KeyActor, input: unknown): Promise<KitOfferFacts> {
  await assertOfferKey(actor);
  const file = packText(input);
  const checked = checkKit({ "pack.json": file });
  if (!checked.ok) {
    const p = checked.problems[0];
    throw new Error(`The Starter Kit cannot be offered: ${p.path ? `${p.path} ` : ""}${p.message}`);
  }
  const { id: packId, name, version } = checked.pack;
  if (packId.startsWith(RESERVED)) throw new Forbidden("A Starter Kit whose id starts with ziffr/ cannot be offered.");
  const mine = () => db().from("kit_offers");
  const replaced = await mine().update({ state: "withdrawn", file: null, decided_at: new Date().toISOString() }).eq("workspace_id", actor.workspaceId).not("access_key_id", "is", null).eq("pack_id", packId).eq("state", "open");
  const open = await mine().select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).not("access_key_id", "is", null).eq("state", "open");
  if (replaced.error || open.error) throw new Error("The Starter Kit could not be offered.");
  if ((open.count ?? 0) >= MAX_OPEN) throw new Forbidden(`At most ${MAX_OPEN} offers from Access Keys may wait.`);
  const made = await mine().insert({ access_key_id: actor.key.id, workspace_id: actor.workspaceId, pack_id: packId, name, version, file }).select(COLUMNS).single();
  if (made.error) throw new Error("The Starter Kit could not be offered.");
  await audit(creatorOf(actor), { kind: "kit_offer.sent", object: { type: "pack", id: made.data.id as string, name }, details: { pack: packId, version } });
  return facts(made.data);
}

/** What became of the offers this key sent, newest first: the kit's name and version, never its contents or anything installed. */
export async function listKeyKitOffers(actor: KeyActor): Promise<KitOfferFacts[]> {
  await assertOfferKey(actor);
  const { data, error } = await db().from("kit_offers").select(COLUMNS).eq("workspace_id", actor.workspaceId).eq("access_key_id", actor.key.id).order("offered_at", { ascending: false }).limit(LISTED);
  if (error) throw new Error("The offers could not be read.");
  return (data ?? []).map(facts);
}
