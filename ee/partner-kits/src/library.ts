// The Partner Library (GLOSSARY: Partner Library, Partner Kit): the Starter Kit files a partner keeps in its own Workspace,
// every version as added, and applying one to a connected client. Visibility: everything here is the partner's own and is read
// by its Workspace alone; a client gets a file only as a Kit Offer. Nothing here reads anything of a client's Workspace.
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { audit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { assertPartnerFeatures, FeatureUnavailable } from "@ziffr/core/feature-access";
import { assertManages, readPackFile } from "@ziffr/core/packs";
import { uuid } from "./connections";
import { offerKit, type KitOfferFacts } from "./offers";

/** The most kits one library holds, and the most versions one kit keeps. */
const MAX_KITS = 50;
const MAX_VERSIONS = 30;

/** One version of a kit, as listed: never its file. */
export type LibraryVersion = { id: string; version: string; addedAt: string };
/** One kit of the library, its versions newest first. */
export type LibraryKit = { id: string; packId: string; name: string; versions: LibraryVersion[] };

/** Whether this Workspace has the partner features, for showing the library at all. The operations check again. */
export async function hasPartnerFeatures(actor: Actor): Promise<boolean> {
  try {
    await assertPartnerFeatures(actor);
    return true;
  } catch (e) {
    if (e instanceof FeatureUnavailable) return false;
    throw e;
  }
}

/** Adds a Starter Kit file to the library: a new kit, or a new version of one. A version once added never changes. */
export async function addKitVersion(actor: Actor, text: unknown): Promise<{ kitId: string; name: string; version: string }> {
  assertManages(actor);
  await assertPartnerFeatures(actor);
  const file = typeof text === "string" ? text : "";
  const read = await readPackFile(actor, file);
  if (!read.ok) throw new Error(`The Starter Kit cannot be added: ${read.problems[0].path ? `${read.problems[0].path} ` : ""}${read.problems[0].message}`);
  const { id: packId, name, version } = read.preview.manifest;
  if (packId.startsWith("ziffr/")) throw new Forbidden("A Starter Kit whose id starts with ziffr/ cannot be added.");
  const find = () => db().from("partner_kits").select("id").eq("workspace_id", actor.workspaceId).eq("pack_id", packId).maybeSingle();
  let kit = await find();
  if (kit.error) throw new Error("The library could not be read.");
  if (!kit.data) {
    const count = await db().from("partner_kits").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId);
    if (count.error) throw new Error("The library could not be read.");
    if ((count.count ?? 0) >= MAX_KITS) throw new Forbidden(`A library holds at most ${MAX_KITS} Starter Kits.`);
    const made = await db().from("partner_kits").insert({ workspace_id: actor.workspaceId, pack_id: packId, name });
    if (made.error?.code === "ZF4P2") throw new Forbidden("A Practice or Showcase Workspace keeps no library.");
    // Another request made it first: theirs stands.
    if (made.error && made.error.code !== "23505") throw new Error("The Starter Kit could not be added.");
    kit = await find();
    if (kit.error || !kit.data) throw new Error("The Starter Kit could not be added.");
  }
  const kitId = kit.data.id as string;
  const versions = await db().from("partner_kit_versions").select("id", { count: "exact", head: true }).eq("kit_id", kitId);
  if (versions.error) throw new Error("The library could not be read.");
  if ((versions.count ?? 0) >= MAX_VERSIONS) throw new Forbidden(`A library keeps at most ${MAX_VERSIONS} versions of a Starter Kit. Remove an old one first.`);
  const added = await db().from("partner_kit_versions").insert({ kit_id: kitId, workspace_id: actor.workspaceId, version, file, added_by: actor.personId }).select("id").single();
  if (added.error?.code === "23505") throw new Forbidden(`Version ${version} is in the library already. A changed Starter Kit needs a new version number.`);
  if (added.error) throw new Error("The Starter Kit could not be added.");
  await db().from("partner_kits").update({ name }).eq("id", kitId);
  await audit(actor, { kind: "partner_kit.added", object: { type: "pack", id: kitId, name }, details: { pack: packId, version } });
  return { kitId, name, version };
}

/** The library's kits by name, each with its versions. */
export async function listKitLibrary(actor: Actor): Promise<LibraryKit[]> {
  assertManages(actor);
  await assertPartnerFeatures(actor);
  const { data, error } = await db().from("partner_kits").select("id, pack_id, name, partner_kit_versions(id, version, added_at)").eq("workspace_id", actor.workspaceId).order("name");
  if (error) throw new Error("The library could not be read.");
  return (data ?? []).map((k) => ({
    id: k.id as string,
    packId: k.pack_id as string,
    name: k.name as string,
    versions: (k.partner_kit_versions as { id: string; version: string; added_at: string }[])
      .map((v) => ({ id: v.id, version: v.version, addedAt: v.added_at })).sort((a, b) => b.addedAt.localeCompare(a.addedAt)),
  }));
}

/** Removes one version; the kit goes with its last one. Offers sent already stand. Needs no partner features: it is the partner's own. */
export async function removeKitVersion(actor: Actor, versionId: unknown): Promise<void> {
  assertManages(actor);
  const found = await db().from("partner_kit_versions").select("id, version, kit_id, partner_kits!inner(name, pack_id)").eq("id", uuid(versionId)).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (found.error) throw new Error("The library could not be read.");
  if (!found.data) throw new Forbidden();
  const { id, version, kit_id: kitId } = found.data as { id: string; version: string; kit_id: string };
  const kit = found.data.partner_kits as unknown as { name: string; pack_id: string };
  const gone = await db().from("partner_kit_versions").delete().eq("id", id);
  const left = await db().from("partner_kit_versions").select("id", { count: "exact", head: true }).eq("kit_id", kitId);
  if (gone.error || left.error) throw new Error("The version could not be removed.");
  if (left.count === 0) {
    const empty = await db().from("partner_kits").delete().eq("id", kitId).eq("workspace_id", actor.workspaceId);
    if (empty.error) throw new Error("The version could not be removed.");
  }
  await audit(actor, { kind: "partner_kit.removed", object: { type: "pack", id: kitId, name: kit.name }, details: { pack: kit.pack_id, version } });
}

/** Applies a version of the library to one connected client: sends it as a Kit Offer, which the client previews and accepts. */
export async function applyKit(actor: Actor, versionId: unknown, connectionId: unknown): Promise<KitOfferFacts> {
  assertManages(actor);
  await assertPartnerFeatures(actor);
  // Only a version of the acting Workspace's own library.
  const found = await db().from("partner_kit_versions").select("file").eq("id", uuid(versionId)).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (found.error) throw new Error("The library could not be read.");
  if (!found.data) throw new Forbidden();
  return offerKit(actor, connectionId, found.data.file);
}
