// Kit Offers sent by a program (GLOSSARY: Kit Offer, Access Key; spec 0005): a Workspace's own repository pushes a
// kit with a key of the scope kits:offer. Nothing is installed or updated: an Owner or Admin accepts it in the app
// (kit-offers.ts). Security: the key lies in another system, so it only offers and reads its own offers; everything it sends is
// untrusted and checked here by the kit check.
import { assertScope, creatorOf, Forbidden, type KeyActor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { checkSolutionOrPack } from "./pack";
import { checkKit } from "@ziffr/pack";
import { checkedFlows } from "./kit-flow-files";
import { tellManagersOfKitOffer } from "./kit-offer-notice";
import { COLUMNS, facts, MAX_OPEN, RESERVED, type KitOfferFacts } from "./kit-offers";

/** The most past and waiting offers a key is told about. */
const LISTED = 100;
/** The most offers the keys of one Workspace may send in 24 hours, so a looping key cannot fill the table and the Audit Log. */
const MAX_PER_DAY = 100;

/** A kits:offer key whose creator is still an Owner or Admin; checked on every call. Offering needs no paid feature. */
export async function assertOfferKey(actor: KeyActor) {
  assertScope(actor, "kits:offer");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("The key's creator is no longer an Owner or Admin, so it offers nothing.");
  refuseInDemo(actor);
}

/** The pack.json of a request body `{ pack, flows? }` as the file's text, and the flows as sent; anything else in the body is
 * refused, not dropped. */
function parts(input: unknown): { file: string; flows: unknown } {
  const body = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : null;
  if (!body || Object.keys(body).some((k) => k !== "pack" && k !== "flows")) throw new Error('Send {"pack": …, "flows": …} with the kit\'s pack.json and its flows, and nothing else.');
  return { file: packText(body.pack), flows: body.flows };
}

function packText(pack: unknown): string {
  if (typeof pack === "string") return pack;
  if (!pack || typeof pack !== "object" || Array.isArray(pack)) throw new Error('"pack" is the kit\'s pack.json, as an object or as text.');
  try {
    return JSON.stringify(pack);
  } catch {
    throw new Error("The pack.json is nested too deeply.");
  }
}

/** Tells the Owners and Admins of a key's offer under the key's name, unless it replaced a waiting offer of the same kit. */
async function tellOfKeyOffer(actor: KeyActor, offer: KitOfferFacts) {
  // offer_kit_by_key replaces and writes in one transaction, so a replaced offer was decided at the very time this one was made.
  const replaced = await db().from("kit_offers").select("id").eq("workspace_id", actor.workspaceId).not("access_key_id", "is", null).eq("pack_id", offer.packId).eq("state", "withdrawn").eq("decided_at", offer.offeredAt).limit(1);
  if (replaced.error || replaced.data.length) return;
  const key = await db().from("access_keys").select("name").eq("id", actor.key.id).eq("workspace_id", actor.workspaceId).maybeSingle();
  await tellManagersOfKitOffer({ workspaceId: actor.workspaceId, keyId: Number(actor.key.id), name: offer.name, version: offer.version, from: (key.data?.name as string | undefined) ?? "" });
}

/** Offers a kit to the key's own Workspace. An offer of the same kit by a key that still waits is replaced. */
export async function offerKitWithKey(actor: KeyActor, input: unknown): Promise<KitOfferFacts> {
  await assertOfferKey(actor);
  const { file, flows: flowsInput } = parts(input);
  const checked = checkKit({ "pack.json": file });
  if (!checked.ok) {
    const p = checked.problems[0];
    throw new Error(`The Starter Kit cannot be offered: ${p.path ? `${p.path} ` : ""}${p.message}`);
  }
  // And what this Ziffr can install: an offer it could not accept would still replace a good one that waits.
  const installable = checkSolutionOrPack(file);
  if (!installable.ok) throw new Error(`The Starter Kit cannot be offered: ${installable.problems[0].path} ${installable.problems[0].message}`);
  const { id: packId, name, version } = checked.pack;
  if (packId.startsWith(RESERVED)) throw new Forbidden("A Starter Kit whose id starts with ziffr/ cannot be offered.");
  const flows = await checkedFlows(file, flowsInput);
  // Counted and written in one database step under a lock, so calls at the same time cannot pass a limit together.
  const made = await db().rpc("offer_kit_by_key", { p_workspace: actor.workspaceId, p_key: Number(actor.key.id), p_pack: packId, p_name: name, p_version: version, p_file: file, p_max_open: MAX_OPEN, p_max_day: MAX_PER_DAY, p_flows: flows });
  if (made.error?.code === "ZF4K2") throw new Forbidden(`At most ${MAX_OPEN} offers from Access Keys may wait.`);
  if (made.error?.code === "ZF4K3") throw new Forbidden(`At most ${MAX_PER_DAY} offers from Access Keys are taken in 24 hours.`);
  if (made.error) throw new Error("The Starter Kit could not be offered.");
  const offer = facts(made.data as Record<string, unknown>);
  await audit(creatorOf(actor), { kind: "kit_offer.sent_by_key", object: { type: "pack", id: offer.id, name }, details: { pack: packId, version }, accessKeyId: Number(actor.key.id) });
  await tellOfKeyOffer(actor, offer);
  return offer;
}

/** What became of the offers this key sent, newest first: the kit's name and version, never its contents or anything installed. */
export async function listKeyKitOffers(actor: KeyActor): Promise<KitOfferFacts[]> {
  await assertOfferKey(actor);
  const { data, error } = await db().from("kit_offers").select(COLUMNS).eq("workspace_id", actor.workspaceId).eq("access_key_id", actor.key.id).order("offered_at", { ascending: false }).limit(LISTED);
  if (error) throw new Error("The offers could not be read.");
  return (data ?? []).map(facts);
}
