// Favourite Starter Kits (GLOSSARY: Favourite Starter Kit; spec 0140): the Starter Kits a person marked with the heart,
// per person and not per Workspace. Every exported operation takes the Actor first and acts on the acting person's own
// list only. Security: a favourite is only an id; it installs nothing and shows nothing the person may not see. An
// Access Key, a Feed, a Guest and the demo cannot mark one. Not in a Workspace Export (it belongs to no Workspace); in
// the Personal Data Download and the Person Move; erased with the account.
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { signalKit } from "./kit-signals";
import { DEMO_WORKSPACE_ID } from "./team";

/** How many favourites one person keeps at most (the database holds the same number). */
export const MAX_KIT_FAVOURITES = 200;

const KIT_ID = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9][a-z0-9-]{0,59}$/;
const isKitId = (v: unknown): v is string => typeof v === "string" && v.length <= 100 && KIT_ID.test(v);

/** Why a favourite could not be saved, in words for the person. */
export class KitFavouriteRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KitFavouriteRefused";
  }
}

function person(actor: Actor): string {
  if (actor.key || (actor as { feed?: boolean }).feed || typeof actor.personId !== "string") throw new Forbidden();
  return actor.personId;
}

/** The ids the person marked, by id. A Guest and the demo have none. */
export async function listKitFavourites(actor: Actor): Promise<string[]> {
  const personId = person(actor);
  if (actor.role === "guest" || actor.workspaceId === DEMO_WORKSPACE_ID) return [];
  return storedKitFavourites(personId);
}

/** Marks or unmarks one Starter Kit for the acting person. Saying what already is changes nothing. */
export async function setKitFavourite(actor: Actor, kitId: string, favourite: boolean): Promise<void> {
  const personId = person(actor);
  if (actor.role === "guest") throw new Forbidden();
  refuseInDemo(actor);
  if (!isKitId(kitId) || typeof favourite !== "boolean") throw new KitFavouriteRefused("This is not a Starter Kit.");
  if (!favourite) {
    const { data, error } = await db().from("kit_favourites").delete().eq("person_id", personId).eq("kit_id", kitId).select("kit_id");
    if (error) throw new Error("The favourite could not be saved.");
    if (data?.length) void signalKit(actor, kitId, "unfavourited");
    return;
  }
  if (await storeKitFavourite(personId, kitId)) void signalKit(actor, kitId, "favourited");
}

/** The person's stored ids, for their own Person Move; `personId` must be the signed-in person themselves. Not exported from the package. */
export async function storedKitFavourites(personId: string): Promise<string[]> {
  const { data, error } = await db().from("kit_favourites").select("kit_id").eq("person_id", personId).order("kit_id");
  if (error) throw new Error("The favourites could not be read.");
  return (data ?? []).map((r) => r.kit_id as string);
}

/** Writes one mark for the signed-in person themselves (checked by the caller); answers whether it was new. No Signal:
 * a Person Move brings marks that were counted where they were made. */
export async function storeKitFavourite(personId: string, kitId: string): Promise<boolean> {
  if (!isKitId(kitId)) throw new KitFavouriteRefused("This is not a Starter Kit.");
  const { data, error } = await db().from("kit_favourites").upsert({ person_id: personId, kit_id: kitId }, { onConflict: "person_id,kit_id", ignoreDuplicates: true }).select("kit_id");
  if (!error) return Boolean(data?.length);
  if (error.code === "ZF543") throw new KitFavouriteRefused(`You can keep up to ${MAX_KIT_FAVOURITES} favourites. Remove one first.`);
  throw new Error("The favourite could not be saved.");
}
